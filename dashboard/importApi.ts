import type { D1Database } from '@cloudflare/workers-types';
import { buildLadder, type RealmInput } from '../src/modules/cultivation/ladder.js';
import { plan, validate, type Current, type Settings, type Source, type Run } from './levelPlan.js';

function fail(message: string, status = 400): never {
  throw new Response(message, { status });
}
async function digest(data: unknown) {
  const bytes = await crypto.subtle.digest(
    'SHA-256',
    new TextEncoder().encode(JSON.stringify(data)),
  );
  return Array.from(new Uint8Array(bytes), (b) => b.toString(16).padStart(2, '0')).join('');
}
async function rules(db: D1Database) {
  const [realms, stages, cfg] = await db.batch<Record<string, number | string>>([
    db.prepare('SELECT * FROM Realm ORDER BY id'),
    db.prepare('SELECT * FROM RealmStage ORDER BY stageIndex,id'),
    db.prepare('SELECT xpCurvePreset FROM GuildConfig WHERE id=1'),
  ]);
  if (!cfg.results.length) fail('Chưa có cấu hình bot.');
  const ladder = buildLadder(
    realms.results.map((r) => ({
      ...r,
      stages: stages.results.filter((s) => s.realmId === r.id),
    })) as unknown as RealmInput[],
  );
  const preset = String(cfg.results[0].xpCurvePreset);
  return { ladder, preset, signature: await digest({ preset, ladder }) };
}
const report = `SELECT i.*,
 (SELECT count(*) FROM LevelImportRow WHERE run=i.id AND written IS NOT NULL) applied,
 (SELECT count(*) FROM LevelImportRow WHERE run=i.id AND state IN ('left','zero','same')) skipped,
 (SELECT count(*) FROM LevelImportRow WHERE run=i.id AND (state LIKE 'error:%' OR state IN ('conflict','undoConflict'))) errors,
 (SELECT count(*) FROM LevelImportRow WHERE run=i.id AND state='restored') restored,
 (SELECT count(*) FROM MemberJob WHERE payload=i.id AND status='importRole') pendingRoles,
 (SELECT count(*) FROM MemberJob WHERE payload=i.id AND status='failed') failedRoles
 FROM LevelImport i`;
const getRun = (db: D1Database, id: string) =>
  db
    .prepare(report + ' WHERE i.id=?')
    .bind(id)
    .first<Run>();
type Command = {
  action: string;
  id: string;
  cursor: number;
  phase: string;
  options: Settings;
  input: Source[];
  key: string;
};
async function prepare(db: D1Database, b: Command, guild: string, actor: string) {
  const { input, options: o } = b;
  if (
    !Array.isArray(input) ||
    !input.length ||
    input.length > 5000 ||
    input.some(
      (s) =>
        !s ||
        typeof s.id !== 'string' ||
        Object.values(s).some((v) => typeof v !== 'string' || v.length > 100),
    )
  )
    fail('Cần 1–5.000 dòng. Mỗi trường tối đa 100 ký tự.');
  try {
    validate(o);
  } catch (e) {
    fail((e as Error).message);
  }
  const { preset, signature, ladder } = await rules(db);
  const current = await db
    .prepare(
      `SELECT j.value id,json_extract(m.profile,'$.name') name,c.updatedAt updated,coalesce(c.cultivationXp,0) xp,coalesce(c.level,0) level,coalesce(c.totalMessages,0) messages,coalesce(c.voiceMinutes,0) voice,m.id IS NOT NULL present
 FROM json_each(?) j LEFT JOIN Cultivator c ON c.userId=j.value LEFT JOIN MemberDirectory m ON m.id=j.value`,
    )
    .bind(JSON.stringify(input.map((s) => s.id)))
    .all<Current & { name?: string }>();
  const rows = plan(
    input,
    o,
    new Map(current.results.map((c) => [c.id, c])),
    guild,
    ladder,
    preset,
  );
  const key = await digest({ rows, o, signature, actor, guild, nonce: b.id });
  if (b.action === 'preview') {
    const names = new Map(current.results.map((c) => [c.id, c.name]));
    return Response.json({ rows: rows.map((r) => ({ ...r, name: names.get(r.id) })), key, preset });
  }
  if (key !== b.key || !rows.some((r) => r.state === 'ready'))
    fail('Dữ liệu đã đổi hoặc không có dòng cần nhập. Xem trước lại.', 409);
  const id = key,
    stamp = Date.now();
  const batch = [
    db
      .prepare(
        "INSERT INTO LevelImport(id,actor,stamp,options,phase,total) VALUES(?,?,?,?,'apply',?)",
      )
      .bind(id, actor, stamp, JSON.stringify({ ...o, preset, signature }), rows.length),
  ];
  for (let i = 0; i < rows.length; i += 250) {
    batch.push(
      db
        .prepare(
          `INSERT INTO LevelImportRow(run,n,userId,snapshot,state)
 SELECT ?,key+?,json_extract(value,'$.id'),value,json_extract(value,'$.state') FROM json_each(?)`,
        )
        .bind(id, i, JSON.stringify(rows.slice(i, i + 250))),
    );
  }
  try {
    await db.batch(batch);
  } catch {
    fail('Không tạo được đợt nhập. Kiểm tra lịch sử và tiếp tục đợt đang chạy trước.', 409);
  }
  return Response.json(await getRun(db, id));
}
async function step(db: D1Database, run: Run, b: Command) {
  const { id, cursor, phase, total } = run;
  if (b.phase !== phase || cursor !== b.cursor || !['apply', 'undo'].includes(phase))
    return Response.json(run);
  const undo = phase === 'undo',
    end = Math.min(cursor + 100, total);
  const options = JSON.parse(run.options) as Settings & { signature: string };
  const changed = !undo && options.xp && (await rules(db)).signature !== options.signature;
  // The cursor check and every row in the chunk commit together. A stale retry rolls back.
  const batch = [
    db
      .prepare(
        `UPDATE LevelImport SET cursor=CASE WHEN cursor=? AND phase=? THEN ? ELSE -1 END,phase=? WHERE id=?`,
      )
      .bind(cursor, phase, end, end === total ? (undo ? 'undone' : 'done') : phase, id),
  ];
  const scope = 'run=? AND n>=? AND n<?';
  const args = [id, cursor, end];
  const matching = `EXISTS(SELECT 1 FROM Cultivator c WHERE c.userId=LevelImportRow.userId AND c.updatedAt=${undo ? 'written' : "json_extract(snapshot,'$.updated')"} AND c.cultivationXp=json_extract(snapshot,'$.${undo ? 'after' : 'before'}.xp') AND c.level=json_extract(snapshot,'$.${undo ? 'after' : 'before'}.level') AND c.totalMessages=json_extract(snapshot,'$.${undo ? 'after' : 'before'}.messages') AND c.voiceMinutes=json_extract(snapshot,'$.${undo ? 'after' : 'before'}.voice'))`;
  const valid = undo
    ? matching
    : `( ${matching} OR (json_extract(snapshot,'$.updated') IS NULL AND NOT EXISTS(SELECT 1 FROM Cultivator c WHERE c.userId=LevelImportRow.userId))) AND (? OR EXISTS(SELECT 1 FROM MemberDirectory m WHERE m.id=LevelImportRow.userId)) AND ?`;
  const stamp = Date.now();
  batch.push(
    db
      .prepare(
        `UPDATE LevelImportRow SET state=CASE WHEN ${valid} AND NOT EXISTS(SELECT 1 FROM MemberJob j WHERE j.target=LevelImportRow.userId AND j.status IN ('pending','roles')) THEN 'writing' ELSE ? END WHERE ${scope} AND state=?`,
      )
      .bind(
        ...(undo ? [] : [Number(options.departed), Number(!changed)]),
        undo ? 'undoConflict' : 'conflict',
        ...args,
        undo ? 'applied' : 'ready',
      ),
  );
  const selected = `FROM LevelImportRow WHERE ${scope} AND state='writing'`;
  if (undo)
    batch.push(
      db
        .prepare(
          `DELETE FROM Cultivator WHERE userId IN (SELECT userId ${selected} AND json_extract(snapshot,'$.updated') IS NULL)`,
        )
        .bind(...args),
    );
  const root = undo ? 'before' : 'after';
  batch.push(
    db
      .prepare(
        `INSERT INTO Cultivator(userId,cultivationXp,level,totalMessages,voiceMinutes,createdAt,updatedAt)
 SELECT userId,json_extract(snapshot,'$.${root}.xp'),json_extract(snapshot,'$.${root}.level'),json_extract(snapshot,'$.${root}.messages'),json_extract(snapshot,'$.${root}.voice'),?,max(?,coalesce(${undo ? 'written' : "json_extract(snapshot,'$.updated')"},0)+1)
 ${selected} ${undo ? "AND json_extract(snapshot,'$.updated') IS NOT NULL" : ''}
 ON CONFLICT(userId) DO UPDATE SET cultivationXp=excluded.cultivationXp,level=excluded.level,totalMessages=excluded.totalMessages,voiceMinutes=excluded.voiceMinutes,updatedAt=excluded.updatedAt`,
      )
      .bind(stamp, stamp, ...args),
  );
  if (options.xp)
    batch.push(
      db
        .prepare(
          `INSERT INTO MemberJob(id,actor,target,payload,stamp,status)
 SELECT ?||':'||n,?,userId,run,?,'importRole' ${selected} AND json_extract(snapshot,'$.before.level')!=json_extract(snapshot,'$.after.level') AND EXISTS(SELECT 1 FROM MemberDirectory m WHERE m.id=LevelImportRow.userId) AND EXISTS(SELECT 1 FROM GuildConfig WHERE id=1 AND json_extract(rolePolicy,'$.master')=1 AND json_extract(rolePolicy,'$.cultivation')=1)`,
        )
        .bind(id + phase, run.actor, stamp, ...args),
    );
  batch.push(
    db
      .prepare(
        `UPDATE LevelImportRow SET state=?,written=${undo ? 'written' : '(SELECT updatedAt FROM Cultivator c WHERE c.userId=LevelImportRow.userId)'} WHERE ${scope} AND state='writing'`,
      )
      .bind(undo ? 'restored' : 'applied', ...args),
  );
  batch.push(
    db
      .prepare('UPDATE BotRevision SET version=version+1,lastWrite=? WHERE id=1')
      .bind(crypto.randomUUID()),
  );
  try {
    await db.batch(batch);
  } catch {
    fail('Lô chưa được xác nhận. Tải lại lịch sử để tiếp tục an toàn.', 409);
  }
  return Response.json(await getRun(db, id));
}
export async function importApi(
  req: Request,
  db: D1Database,
  actor: string,
  owner: string,
  guild: string,
) {
  if (actor !== owner) fail('Chỉ chủ bot được sử dụng.', 403);
  if (req.method === 'GET') {
    const q = new URL(req.url).searchParams,
      id = q.get('id');
    if (id)
      return Response.json({
        run: await getRun(db, id),
        rows: (
          await db
            .prepare('SELECT snapshot,state FROM LevelImportRow WHERE run=? ORDER BY n')
            .bind(id)
            .all<{ snapshot: string; state: string }>()
        ).results.map((r) => ({ ...JSON.parse(r.snapshot), state: r.state })),
        failedRoles: (
          await db
            .prepare("SELECT target,result FROM MemberJob WHERE payload=? AND status='failed'")
            .bind(id)
            .all()
        ).results,
      });
    return Response.json(
      (
        await db
          .prepare(report + ' ORDER BY stamp DESC LIMIT 30 OFFSET ?')
          .bind(Math.max(0, Number(q.get('page') || 0)) * 30)
          .all()
      ).results,
    );
  }
  if (req.method !== 'POST') fail('Sai phương thức.', 405);
  const b = (await req.json()) as Command;
  if (!b || typeof b.id !== 'string' || !b.id || b.id.length > 64) fail('Thiếu mã phiên.');
  if (b.action === 'preview' || b.action === 'start') return prepare(db, b, guild, actor);
  const run = await getRun(db, b.id);
  if (!run || run.actor !== actor) fail('Không tìm thấy đợt nhập.', 404);
  if (b.action === 'step') return step(db, run, b);
  if (b.action === 'undo' && run.phase === 'done' && run.applied) {
    try {
      await db
        .prepare(
          "UPDATE LevelImport SET phase='undo',cursor=0,undoStamp=? WHERE id=? AND phase='done'",
        )
        .bind(Date.now(), run.id)
        .run();
    } catch {
      fail('Còn đợt khác đang chạy.', 409);
    }
    return Response.json(await getRun(db, run.id));
  }
  fail('Thao tác không hợp lệ.');
}
