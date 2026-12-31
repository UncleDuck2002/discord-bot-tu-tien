import { allowed, locked } from '../src/core/rolePolicy.js';
import type { D1Database } from '@cloudflare/workers-types';
import { fold, validEdit, type Edit, type Profile } from '../src/core/memberEdit.js';
import {
  buildLadder,
  cumulativeXp,
  describeLevel,
  resolveAdvance,
  type RealmInput,
} from '../src/modules/cultivation/ladder.js';
import { resolveXpCurve } from '../src/modules/cultivation/xpCurve.js';
export async function memberApi(req: Request, db: D1Database, actor: string, owner: boolean) {
  const url = new URL(req.url),
    q = url.searchParams,
    path = url.pathname;
  const error = (status: number, message: string) => new Response(message, { status });
  if (req.method === 'GET' && path === '/api/members') {
    const type = q.get('type'),
      bot = type === 'bot' ? 1 : type === 'human' ? 0 : -1;
    const page = Number(q.get('page') || 0);
    if (!Number.isSafeInteger(page) || page < 0 || page > 100000)
      return error(400, 'Trang không hợp lệ.');
    const order =
      q.get('sort') === 'level'
        ? 'coalesce(c.level,0) DESC'
        : q.get('sort') === 'joined'
          ? "json_extract(profile,'$.joined') DESC"
          : 'search';
    const filter =
      " FROM MemberDirectory m LEFT JOIN Cultivator c ON m.id=c.userId WHERE instr(search,?)>0 AND (?=-1 OR json_extract(profile,'$.bot')=?)";
    const args = [fold((q.get('q') || '').trim().slice(0, 100)), bot, bot];
    const [count, list] = await db.batch<{ total: number; profile: string; level: number | null }>([
      db.prepare('SELECT count(*) total' + filter).bind(...args),
      db
        .prepare(
          'SELECT profile,c.level' + filter + ' ORDER BY ' + order + ',m.id LIMIT 25 OFFSET ?',
        )
        .bind(...args, page * 25),
    ]);
    return Response.json({
      total: count.results[0].total,
      rows: list.results.map((x) => ({ ...JSON.parse(x.profile), level: x.level })),
    });
  }
  if (path === '/api/member-job' && req.method === 'GET') {
    const job = await db
      .prepare(
        "SELECT status,CASE WHEN status IN ('done','failed') THEN result ELSE '' END result FROM MemberJob WHERE id=? AND actor=?",
      )
      .bind(q.get('job') || '', actor)
      .first();
    return job ? Response.json(job) : error(404, 'Không tìm thấy thao tác.');
  }
  const id = q.get('id');
  if (!id || !/^\d{17,20}$/.test(id)) return error(400, 'ID không hợp lệ.');
  const row = await db
    .prepare('SELECT profile FROM MemberDirectory WHERE id=?')
    .bind(id)
    .first<{ profile: string }>();
  if (!row)
    return req.method === 'GET'
      ? Response.json(null)
      : error(404, 'Không còn thành viên trong danh sách.');
  if (path === '/api/member' && req.method === 'POST') {
    const edit = (await req.json()) as Edit;
    if (!validEdit(edit, id, owner))
      return error(400, 'Thao tác không hợp lệ hoặc không đủ quyền.');
    if (edit.kind === 'role') {
      const found = await db
        .prepare(
          "SELECT 1 FROM DirectoryRoles,json_each(catalog) WHERE json_extract(value,'$.id')=? AND json_extract(value,'$.editable')=1 AND (?=1 OR json_extract(value,'$.protected')=0)",
        )
        .bind(edit.ref, Number(owner))
        .first();
      if (!found) return error(400, 'Không thể chỉnh role này.');
      if (
        !allowed(
          (await db
            .prepare('SELECT rolePolicy FROM GuildConfig WHERE id=1')
            .first<string>('rolePolicy')) ?? undefined,
          'member',
        )
      )
        return error(409, locked);
    }
    const job = crypto.randomUUID(),
      stamp = Date.now();
    const r = await db
      .prepare(
        'INSERT OR IGNORE INTO MemberJob(id,actor,target,payload,stamp) SELECT ?,?,?,?,? FROM DashboardStatus WHERE id=1 AND stamp>?',
      )
      .bind(job, actor, id, JSON.stringify(edit), stamp, stamp - 90000)
      .run();
    if (!r.meta.changes)
      return error(409, 'Bot chưa kết nối hoặc đang xử lý một thay đổi cho thành viên này.');
    return Response.json({ job });
  }
  if (path !== '/api/member' || req.method !== 'GET') return error(405, 'Sai phương thức.');
  const profile = JSON.parse(row.profile) as Profile;
  const [cult, wallet, items, effects, shop, transactions, catalog, realms, stages, config, jobs] =
    await db.batch<Record<string, string | number>>([
      ...['Cultivator', 'Wallet', 'InventoryItem', 'ActiveEffect'].map((t) =>
        db.prepare('SELECT * FROM ' + t + ' WHERE userId=?').bind(id),
      ),
      db.prepare("SELECT id,name FROM ShopItem WHERE type!='ROLE' ORDER BY name"),
      db
        .prepare(
          'SELECT amount,type,reason,createdAt FROM "Transaction" WHERE userId=? ORDER BY createdAt DESC,id DESC LIMIT 30',
        )
        .bind(id),
      db.prepare('SELECT catalog FROM DirectoryRoles'),
      db.prepare('SELECT * FROM Realm'),
      db.prepare('SELECT * FROM RealmStage ORDER BY stageIndex'),
      db.prepare(
        'SELECT rolePolicy,xpCurvePreset,seclusionMinHours,seclusionMaxHours FROM GuildConfig WHERE id=1',
      ),
      db
        .prepare(
          "SELECT id,status,CASE WHEN status IN ('done','failed') THEN result ELSE '' END result,stamp FROM MemberJob WHERE actor=? AND target=? AND status!='importRole' ORDER BY stamp DESC LIMIT 1",
        )
        .bind(actor, id),
    ]);
  const c = cult.results[0] || null,
    w = wallet.results[0] || null;
  const ladder = buildLadder(
    realms.results.map((r) => ({
      ...r,
      stages: stages.results.filter((s) => s.realmId === r.id),
    })) as unknown as RealmInput[],
  );
  const cfg = config.results[0],
    curve = resolveXpCurve(String(cfg?.xpCurvePreset)),
    level = Number(c?.level || 0),
    xp = Number(c?.cultivationXp || 0);
  return Response.json({
    profile,
    roleEnabled: allowed(String(cfg?.rolePolicy), 'member'),
    owner,
    c,
    w,
    items: items.results,
    effects: effects.results.filter((e) => Number(e.expiresAt) > Date.now()),
    shop: shop.results,
    transactions: transactions.results,
    roles: JSON.parse(String(catalog.results[0]?.catalog || '[]')),
    realm: describeLevel(level, ladder),
    floor: cumulativeXp(level, ladder, curve),
    next: cumulativeXp(level + 1, ladder, curve),
    gate: resolveAdvance(xp, level, ladder, curve).bottlenecked,
    job: jobs.results[0],
    cfg,
  });
}
