import type { D1Database } from '@cloudflare/workers-types';
import { allowed, policy, locked, systems, type Policy } from '../src/core/rolePolicy.js';
import {
  standard,
  divide,
  preview,
  validateSetup,
  type Setup,
  type Overview,
  type Major,
} from './realmPlan.js';

function fail(message: string, status = 400): never {
  throw new Response(message, { status });
}
export async function realmApi(req: Request, db: D1Database, actor: string, owner: boolean) {
  const q = (sql: string, ...args: (number | string)[]) =>
    args.length ? db.prepare(sql).bind(...args) : db.prepare(sql);
  const [config, major, minor, roles, people, jobs] = await db.batch<
    Record<string, string | number>
  >([
    q(
      "SELECT updatedAt,rolePolicy,realmSettings,xpCurvePreset,coalesce((SELECT seq FROM sqlite_sequence WHERE name='Realm'),0) seq FROM GuildConfig WHERE id=1",
    ),
    q('SELECT * FROM Realm ORDER BY [order]'),
    q('SELECT * FROM RealmStage ORDER BY stageIndex'),
    q('SELECT catalog FROM DirectoryRoles WHERE id=1'),
    q(
      "SELECT m.id,json_extract(profile,'$.name') name,json_extract(profile,'$.roles') roles,coalesce(c.level,0) level,coalesce(c.cultivationXp,0) xp FROM MemberDirectory m LEFT JOIN Cultivator c ON m.id=c.userId WHERE coalesce(json_extract(profile,'$.bot'),0)=0 ORDER BY level DESC,xp DESC,m.id",
    ),
    q(
      "SELECT count(*) FILTER(WHERE status='importRole') pending,count(*) FILTER(WHERE status='failed') failed FROM MemberJob WHERE payload LIKE 'realm:%'",
    ),
  ]);
  const cfg = config.results[0];
  if (!cfg) fail('Chưa có cấu hình bot.');
  const raw = String(cfg.rolePolicy);
  const version = Number(cfg.updatedAt);
  const settings = JSON.parse(String(cfg.realmSettings));
  const legacy = !settings.stages && major.results.length > 0;
  const stages =
    settings.stages ??
    standard.map((name, i) => ({
      name:
        minor.results.find((t) => t.realmId === major.results[0]?.id && t.stageIndex === i)?.name ??
        name,
      roleId:
        minor.results.find((t) => t.realmId === major.results[0]?.id && t.stageIndex === i)
          ?.roleId ?? null,
    }));
  const starts = major.results.map((r) =>
    minor.results.filter((t) => t.realmId === r.id).map((t) => Number(t.startLevel)),
  );
  const realms = major.results.map((r, i) => {
    const a = starts[i],
      from = a[0] ?? 0,
      to = (starts[i + 1]?.[0] ?? (settings.end ?? Math.max(from + 9, a.at(-1) ?? 0)) + 1) - 1;
    return {
      id: r.id,
      name: r.name,
      roleId: r.roleId,
      xpMultiplier: r.xpMultiplier,
      baseBreakthroughRate: r.baseBreakthroughRate,
      breakthroughCost: r.breakthroughCost,
      tribulationRequired: !!r.tribulationRequired,
      tribulationBolts: r.tribulationBolts,
      from,
      to,
      cuts: a.length === 4 ? a.slice(1) : divide(from, to),
    } as Major;
  });
  const setup: Setup = { stages, realms, mortal: settings.mortal ?? null };
  const data: Overview = {
    version,
    setup,
    legacy,
    policy: policy(raw),
    preset: String(cfg.xpCurvePreset),
    catalog: JSON.parse(String(roles.results[0]?.catalog ?? '[]')),
    players: people.results.map((r) => ({
      id: String(r.id),
      name: String(r.name),
      roles: JSON.parse(String(r.roles ?? '[]')),
      xp: Number(r.xp),
      level: Number(r.level),
    })),
    pending: Number(jobs.results[0].pending),
    failed: Number(jobs.results[0].failed),
  };
  if (req.method === 'GET') return Response.json(data);
  const b = (await req.json()) as {
    action: string;
    version: number;
    setup: Setup;
    policy: Policy;
    changes: unknown;
  };
  if (!b || version !== b.version) fail('Cấu hình đã thay đổi. Hãy tải lại.', 409);
  const stamp = Math.max(Date.now(), version + 1),
    id = crypto.randomUUID();
  const changes: unknown[] = [];
  const batch = [];
  // Trigger the revision CHECK constraint on a stale write so the whole batch rolls back.
  batch.push(
    q(
      'UPDATE BotRevision SET version=CASE WHEN (SELECT updatedAt FROM GuildConfig WHERE id=1)=? THEN version+1 ELSE -1 END,lastWrite=? WHERE id=1',
      version,
      id,
    ),
  );
  if (b.action === 'policy') {
    if (!owner) fail('Chỉ chủ bot được đổi khóa role.', 403);
    if (
      !b.policy ||
      ['master', ...Object.keys(systems)].some(
        (k) => typeof b.policy[k as keyof Policy] !== 'boolean',
      )
    )
      fail('Thiếu trạng thái khóa.');
    const next = policy(JSON.stringify(b.policy));
    changes.push(['Khóa role', JSON.stringify(data.policy), JSON.stringify(next)]);
    batch.push(
      q(
        'UPDATE GuildConfig SET rolePolicy=?,updatedAt=? WHERE id=1',
        JSON.stringify({ ...next, since: stamp }),
        stamp,
      ),
    );
  } else if (b.action === 'save') {
    const s = b.setup;
    const error = validateSetup(s, data.catalog);
    if (error) fail(error);
    let seq = Number(cfg.seq);
    const ids = new Set(realms.map((r) => r.id));
    for (const r of s.realms) {
      if (r.id !== 0 && !ids.delete(r.id)) fail('Mã cảnh giới không hợp lệ.');
      if (!r.id) r.id = ++seq;
    }
    const meta = JSON.stringify({
      revision: id,
      stages: s.stages,
      mortal: s.mortal,
      end: s.realms.at(-1)?.to ?? null,
    });
    const rows = JSON.stringify(
      s.realms.map((r, i) => ({
        ...r,
        order: i + 1,
        createdAt: major.results.find((m) => m.id === r.id)?.createdAt ?? stamp,
      })),
    );
    const steps = JSON.stringify(
      s.realms.flatMap((r) =>
        s.stages.map((t, j) => ({ ...t, realm: r.id, idx: j, start: j ? r.cuts[j - 1] : r.from })),
      ),
    );
    if ([rows, steps, meta].some((v) => v.length > 80000)) fail('Cấu hình quá lớn.');
    const old = JSON.stringify(major.results.map((r) => [r.id, r.updatedAt]));
    batch.push(
      q(
        "UPDATE BotRevision SET version=-1 WHERE id=1 AND (?<>(SELECT json_group_array(json_array(id,updatedAt)) FROM (SELECT id,updatedAt FROM Realm ORDER BY [order])) OR EXISTS(SELECT 1 FROM LevelImport WHERE phase IN ('apply','undo')))",
        old,
      ),
    );
    batch.push(
      q(
        'UPDATE BotRevision SET version=-1 WHERE id=1 AND EXISTS(SELECT 1 FROM ShopItem WHERE targetRealmId IN (SELECT value FROM json_each(?)))',
        JSON.stringify([...ids]),
      ),
    );
    batch.push(
      q('DELETE FROM RealmStage'),
      q('DELETE FROM Realm'),
      q(
        `INSERT INTO Realm(id,name,[order],roleId,xpMultiplier,baseBreakthroughRate,breakthroughCost,tribulationRequired,tribulationBolts,createdAt,updatedAt)
 SELECT value->>'id',value->>'name',value->>'order',value->>'roleId',value->>'xpMultiplier',value->>'baseBreakthroughRate',value->>'breakthroughCost',value->>'tribulationRequired',value->>'tribulationBolts',coalesce(value->>'createdAt',?),? FROM json_each(?)`,
        stamp,
        stamp,
        rows,
      ),
      q(
        `INSERT INTO RealmStage(realmId,stageIndex,name,startLevel,roleId) SELECT value->>'realm',value->>'idx',value->>'name',value->>'start',value->>'roleId' FROM json_each(?)`,
        steps,
      ),
      q('UPDATE GuildConfig SET realmSettings=?,updatedAt=? WHERE id=1', meta, stamp),
    );
    changes.push(['Cảnh giới', JSON.stringify(setup), JSON.stringify(s)]);
  } else if (b.action === 'sync') {
    if (!owner) fail('Chỉ chủ bot được đồng bộ.', 403);
    if (!allowed(raw, 'cultivation')) fail(locked, 409);
    if (legacy || validateSetup(setup, data.catalog) || data.pending)
      fail('Kiểm tra cấu hình và hàng đợi trước khi đồng bộ.', 409);
    const plans = syncPlans(data);
    if (!plans.length || JSON.stringify(plans) !== JSON.stringify(b.changes))
      fail('Danh sách đã thay đổi. Hãy xem trước lại.', 409);
    batch.push(
      q(
        "UPDATE BotRevision SET version=-1 WHERE id=1 AND EXISTS(SELECT 1 FROM MemberJob WHERE status='importRole')",
      ),
    );
    for (let i = 0; i < plans.length; i += 200)
      batch.push(
        q(
          `INSERT INTO MemberJob(id,actor,target,payload,stamp,status)
 SELECT ?||':'||(value->>'id'),?,value->>'id','realm:'||value,?,'importRole' FROM json_each(?)`,
          id,
          actor,
          stamp,
          JSON.stringify(plans.slice(i, i + 200)),
        ),
      );
    changes.push(['Đồng bộ role cảnh giới', 0, plans.length]);
  } else fail('Thao tác không hợp lệ.');
  batch.push(
    q(
      "INSERT INTO DashboardAudit VALUES(?,?,'Dashboard',?,?)",
      id,
      actor,
      JSON.stringify(changes),
      stamp,
    ),
  );
  try {
    await db.batch(batch);
  } catch {
    fail(
      'Không thể lưu. Tải lại và kiểm tra xung đột, vật phẩm gắn cảnh giới hoặc tác vụ đang chạy.',
      409,
    );
  }
  return Response.json({ ok: true });
}
function syncPlans(data: Overview) {
  return preview(data.setup, data.players)
    .filter((p) => p.add.length || p.remove.length)
    .map(({ id, add, remove }) => ({ id, add, remove }))
    .sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
}
