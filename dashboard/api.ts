import type { D1Database } from '@cloudflare/workers-types';
import { fields, parse } from './fields.js';
type Env = {
  DB: D1Database;
  CLIENT_ID: string;
  CLIENT_SECRET: string;
  OWNER_ID: string;
  GUILD_ID: string;
  ORIGIN: string;
};
type Row = Record<string, string | number | null>;
const api = 'https://discord.com/api/v10';
function fail(status: number, message: string): never {
  throw new Response(message, { status });
}
function cookie(name: string, value: string, seconds: number) {
  return (
    '__Host-' + name + '=' + value + '; Path=/; Secure; HttpOnly; SameSite=Lax; Max-Age=' + seconds
  );
}
function redirect(location: string, ...cookies: string[]) {
  const headers = new Headers({ location });
  for (const c of cookies) headers.append('set-cookie', c);
  return new Response(null, { status: 302, headers });
}
async function authorize(env: Env, token: string) {
  const get = async (path: string) => {
    const r = await fetch(api + path, { headers: { authorization: 'Bearer ' + token } });
    if (!r.ok)
      fail(
        r.status === 401 ? 401 : r.status === 404 ? 403 : 503,
        'Không xác minh được quyền Discord.',
      );
    return r.json();
  };
  const user = (await get('/users/@me')) as { id: string; username: string };
  if (!user.id) fail(403, 'Thiếu tài khoản Discord.');
  if (user.id !== env.OWNER_ID) {
    const member = (await get('/users/@me/guilds/' + env.GUILD_ID + '/member')) as {
      roles: string[];
    };
    const roles = await env.DB.prepare('SELECT roleId FROM AdminRole').all<{ roleId: string }>();
    if (!roles.results.some((r) => member.roles.includes(r.roleId)))
      fail(403, 'Bạn chưa được cấp quyền quản trị bot.');
  }
  return user;
}
// Only the HttpOnly cookie holds the per-session key. D1 stores its digest and ciphertext.
const encode = (bytes: Uint8Array) => btoa(String.fromCharCode(...bytes));
const decode = (s: string) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));
async function sessionKey(secret: string) {
  const raw = decode(secret);
  const id = encode(new Uint8Array(await crypto.subtle.digest('SHA-256', raw)));
  const key = await crypto.subtle.importKey('raw', raw, 'AES-GCM', false, ['encrypt', 'decrypt']);
  return { id, key };
}
async function handle(req: Request, env: Env) {
  const url = new URL(req.url),
    path = url.pathname,
    db = env.DB;
  if (url.origin !== env.ORIGIN) fail(403, 'Tên miền không hợp lệ.');
  const read = (name: string) =>
    req.headers
      .get('cookie')
      ?.split(/; */)
      .find((v) => v.startsWith('__Host-' + name + '='))
      ?.slice(('__Host-' + name + '=').length) || '';
  const secret = read('sid');
  const active = /^[A-Za-z0-9+/]{43}=$/.test(secret) ? await sessionKey(secret) : null;
  const sid = active?.id ?? '';
  const redirect_uri = url.origin + '/api/callback';
  if (req.method === 'GET' && path === '/api/login') {
    const state = crypto.randomUUID();
    const query = new URLSearchParams({
      client_id: env.CLIENT_ID,
      redirect_uri,
      response_type: 'code',
      scope: 'identify guilds.members.read',
      state,
    });
    return redirect('https://discord.com/oauth2/authorize?' + query, cookie('state', state, 300));
  }
  if (req.method === 'GET' && path === '/api/callback') {
    const code = url.searchParams.get('code');
    if (!code || !read('state') || read('state') !== url.searchParams.get('state'))
      fail(400, 'Phiên đăng nhập không hợp lệ. Hãy quay lại trang chủ.');
    const r = await fetch(api + '/oauth2/token', {
      method: 'POST',
      body: new URLSearchParams({
        client_id: env.CLIENT_ID,
        client_secret: env.CLIENT_SECRET,
        grant_type: 'authorization_code',
        code,
        redirect_uri,
      }),
    });
    if (!r.ok) fail(401, 'Không thể đăng nhập Discord.');
    const { access_token } = (await r.json()) as { access_token: string };
    await authorize(env, access_token);
    const fresh = encode(crypto.getRandomValues(new Uint8Array(32)));
    const { id, key } = await sessionKey(fresh);
    const iv = crypto.getRandomValues(new Uint8Array(12));
    const sealed = await crypto.subtle.encrypt(
      { name: 'AES-GCM', iv },
      key,
      new TextEncoder().encode(access_token),
    );
    const token = encode(iv) + encode(new Uint8Array(sealed));
    await db.batch([
      db.prepare('DELETE FROM DashboardSession WHERE expires<=? OR id=?').bind(Date.now(), sid),
      db
        .prepare('INSERT INTO DashboardSession VALUES(?,?,?)')
        .bind(id, token, Date.now() + 3600000),
    ]);
    return redirect('/', cookie('state', '', 0), cookie('sid', fresh, 3600));
  }
  if (req.method !== 'GET' && (req.method !== 'POST' || req.headers.get('origin') !== url.origin))
    fail(403, 'Yêu cầu không hợp lệ.');
  if (path === '/api/logout' && req.method === 'POST') {
    await db.prepare('DELETE FROM DashboardSession WHERE id=?').bind(sid).run();
    return redirect('/', cookie('sid', '', 0));
  }
  const session =
    sid &&
    (await db
      .prepare('SELECT token FROM DashboardSession WHERE id=? AND expires>?')
      .bind(sid, Date.now())
      .first<{ token: string }>());
  if (!session || !active) fail(401, 'Đăng nhập để tiếp tục.');
  const bytes = decode(session.token);
  const plain = await crypto.subtle.decrypt(
    { name: 'AES-GCM', iv: bytes.slice(0, 12) },
    active.key,
    bytes.slice(12),
  );
  const user = await authorize(env, new TextDecoder().decode(plain));
  if (path === '/api/save' && req.method === 'POST')
    return save(db, user.id, (await req.json()) as Edit);
  if (req.method !== 'GET') fail(405, 'Sai phương thức.');
  if (path === '/api/member') {
    const id = url.searchParams.get('id');
    if (!id || !/^\d{17,20}$/.test(id)) fail(400, 'Nhập Discord ID gồm 17–20 chữ số.');
    return Response.json(
      await db
        .prepare(
          `SELECT u.userId,c.level,c.cultivationXp,c.voiceMinutes,w.wallet,w.bank,
 (SELECT r.name || ' · ' || s.name FROM RealmStage s JOIN Realm r ON r.id=s.realmId WHERE s.startLevel<=c.level ORDER BY s.startLevel DESC LIMIT 1) realm
 FROM (SELECT ? userId) u LEFT JOIN Cultivator c USING(userId) LEFT JOIN Wallet w USING(userId)
 WHERE c.userId IS NOT NULL OR w.userId IS NOT NULL`,
        )
        .bind(id)
        .first(),
    );
  }
  if (path === '/api/history') {
    const q = url.searchParams;
    return Response.json(
      (
        await db
          .prepare(
            'SELECT * FROM DashboardAudit WHERE actor LIKE ? AND changes LIKE ? AND stamp BETWEEN ? AND ? ORDER BY stamp DESC,id LIMIT 51 OFFSET ?',
          )
          .bind(
            '%' + (q.get('actor') || '') + '%',
            '%' + (q.get('key') || '') + '%',
            Number(q.get('from') || 0),
            Number(q.get('to') || Date.now()),
            Math.max(0, Number(q.get('page') || 0)) * 50,
          )
          .all()
      ).results,
    );
  }
  if (path !== '/api/state') fail(404, 'Không tìm thấy.');
  const [config, status, stats, recent] = await db.batch<Row>([
    db.prepare(
      'SELECT updatedAt,disabledCommands,' +
        fields.map((f) => f.key).join(',') +
        ' FROM GuildConfig WHERE id=1',
    ),
    db.prepare('SELECT * FROM DashboardStatus WHERE id=1'),
    db.prepare(
      'SELECT (SELECT count(*) FROM Cultivator) members,coalesce(sum(wallet),0) coins FROM Wallet',
    ),
    db.prepare('SELECT * FROM DashboardAudit ORDER BY stamp DESC,id LIMIT 5'),
  ]);
  if (!config.results.length) fail(503, 'Cần khởi tạo cấu hình bot trước.');
  return Response.json({
    user,
    config: config.results[0],
    status: status.results[0],
    stats: stats.results[0],
    recent: recent.results,
  });
}
type Edit = { version: number; key: string; value: string; command?: string };
export async function save(db: D1Database, actor: string, edit: Edit) {
  const { key, value, version, command } = edit;
  if (typeof value !== 'string' || typeof key !== 'string' || value.length > 128)
    fail(400, 'Sai dữ liệu.');
  const cfg = await db.prepare('SELECT * FROM GuildConfig WHERE id=1').first<Row>();
  const conflict = () => fail(409, 'Cấu hình đã thay đổi. Hãy tải lại và kiểm tra trước khi lưu.');
  if (!cfg || cfg.updatedAt !== version) return conflict();
  let next: string | number | null;
  if (key === 'disabledCommands') {
    const status = await db
      .prepare('SELECT commands FROM DashboardStatus WHERE id=1')
      .first<{ commands: string }>();
    if (
      !command ||
      !status ||
      !JSON.parse(status.commands).some((c: { name: string }) => c.name === command) ||
      !['on', 'off'].includes(value)
    )
      fail(400, 'Không được đổi lệnh này.');
    const disabled = new Set<string>(JSON.parse(String(cfg[key])));
    if (value === 'on') disabled.delete(command);
    else disabled.add(command);
    next = JSON.stringify([...disabled].sort());
  } else {
    next = parse(key, value);
    if (next && fields.find((f) => f.key === key)?.type === 'channel') {
      const row = await db
        .prepare('SELECT channels FROM DashboardStatus WHERE id=1')
        .first<{ channels: string }>();
      if (!row || !JSON.parse(row.channels).some((c: { id: string }) => c.id === next))
        fail(400, 'Kênh không có trong danh sách của bot.');
    }
  }
  if (cfg[key] === next) return Response.json({ changed: false });
  const stamp = Math.max(Date.now(), version + 1),
    id = crypto.randomUUID();
  // Each subsequent statement depends on the preceding conditional write in this atomic batch.
  const result = await db.batch([
    db
      .prepare('UPDATE GuildConfig SET ' + key + '=?, updatedAt=? WHERE id=1 AND updatedAt=?')
      .bind(next, stamp, version),
    db
      .prepare("INSERT INTO DashboardAudit SELECT ?,?,'Dashboard',?,? WHERE changes()=1")
      .bind(id, actor, JSON.stringify([[key, cfg[key], next]]), stamp),
    db
      .prepare('UPDATE BotRevision SET version=version+1,lastWrite=? WHERE id=1 AND changes()=1')
      .bind(id),
  ]);
  if (!result[0].meta.changes) return conflict();
  return Response.json({ changed: true });
}
export default {
  async fetch(req: Request, env: Env) {
    let res: Response;
    try {
      res = await handle(req, env);
    } catch (e) {
      res = e instanceof Response ? e : new Response('Không thể xử lý yêu cầu.', { status: 500 });
    }
    res.headers.set('Cache-Control', 'no-store');
    res.headers.set('Referrer-Policy', 'no-referrer');
    res.headers.set('X-Content-Type-Options', 'nosniff');
    return res;
  },
};
