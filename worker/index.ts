import { tables } from './tables.js';

type Scalar = string | number | null;
type Row = Record<string, Scalar>;
interface Statement {
  bind(...args: Scalar[]): Statement;
}
interface Database {
  prepare(sql: string): Statement;
  batch(stmts: Statement[]): Promise<{ results: Row[] }[]>;
}
type Change = { table: string; key: Scalar; kind: 'create' | 'update' | 'delete'; row: Row };
type Read = {
  table: string;
  where?: Record<string, unknown>;
  orderBy?: Record<string, string>[];
  skip?: number;
  take?: number;
  mode?: string;
  pending?: Change[];
};
class Invalid extends Error {}
function schema(name: string) {
  if (typeof name !== 'string' || !Object.hasOwn(tables, name)) throw new Invalid();
  return tables[name as keyof typeof tables];
}
function prepare(db: Database, sql: string, values: Scalar[]) {
  const st = db.prepare(sql);
  return values.length ? st.bind(...values) : st;
}
function read(db: Database, q: Read) {
  const { columns, pk } = schema(q.table);
  const column = (name: string) => {
    if (!columns.includes(name)) throw new Invalid();
    return '"' + name + '"';
  };
  if (q.mode === 'sequence')
    return db.prepare('SELECT seq FROM sqlite_sequence WHERE name=?').bind(q.table);
  const args: Scalar[] = [];
  const param = (v: unknown) => {
    if (v !== null && typeof v !== 'string' && typeof v !== 'number') throw new Invalid();
    args.push(v);
    return '?';
  };
  const filter = (where: Record<string, unknown>): string =>
    Object.entries(where)
      .map(([key, v]) => {
        if (key === 'OR' && Array.isArray(v))
          return '(' + (v.map(filter).join(' OR ') || '0') + ')';
        if (key === 'NOT' && v && typeof v === 'object')
          return 'NOT (' + filter(v as Record<string, unknown>) + ')';
        const c = column(key);
        if (v === null) return c + ' IS NULL';
        if (typeof v !== 'object') return c + ' = ' + param(v);
        return Object.entries(v)
          .map(([op, val]) => {
            if (op === 'not' && val === null) return c + ' IS NOT NULL';
            const ops = { gt: '>', gte: '>=', lt: '<', lte: '<=', in: 'IN' };
            if (!Object.hasOwn(ops, op)) throw new Invalid();
            if (op === 'in' && Array.isArray(val))
              return c + ' IN (SELECT value FROM json_each(' + param(JSON.stringify(val)) + '))';
            return c + ' ' + ops[op as keyof typeof ops] + ' ' + param(val);
          })
          .join(' AND ');
      })
      .join(' AND ') || '1';
  // Only rows changed within this callback are overlaid on current D1 reads.
  let prefix = '',
    source = '"' + q.table + '"';
  if (q.pending?.length) {
    const fields = columns.map(column).join(',');
    const values = columns.map((c) => "json_extract(value,'$.row." + c + "')").join(',');
    prefix =
      'WITH delta AS (SELECT value FROM json_each(' +
      param(JSON.stringify(q.pending)) +
      ')), current_rows AS (SELECT ' +
      fields +
      ' FROM ' +
      source +
      ' WHERE ' +
      column(pk) +
      " NOT IN (SELECT json_extract(value,'$.key') FROM delta) UNION ALL SELECT " +
      values +
      " FROM delta WHERE json_extract(value,'$.kind') != 'delete') ";
    source = 'current_rows';
  }
  let select = '*';
  if (q.mode === 'count') select = 'COUNT(*) AS n';
  if (q.mode === 'richest' && q.table === 'Wallet')
    select = 'userId, wallet, bank, wallet+bank AS total';
  const conditions = filter(q.where ?? {});
  const order =
    q.mode === 'richest'
      ? ['total DESC']
      : (q.orderBy ?? []).flatMap((o) =>
          Object.entries(o).map(([c, dir]) => column(c) + (dir === 'desc' ? ' DESC' : ' ASC')),
        );
  let sql = prefix + 'SELECT ' + select + ' FROM ' + source + ' WHERE ' + conditions;
  if (order.length) sql += ' ORDER BY ' + order.join(',');
  if (q.take !== undefined || q.skip !== undefined)
    sql += ' LIMIT ' + param(q.take ?? -1) + ' OFFSET ' + param(q.skip ?? 0);
  return prepare(db, sql, args);
}
function write(db: Database, c: Change) {
  const { columns, pk } = schema(c.table);
  const table = '"' + c.table + '"';
  const keys = Object.keys(c.row);
  if (!keys.every((k) => columns.includes(k))) throw new Invalid();
  const cols = keys.map((k) => '"' + k + '"');
  const values = keys.map((k) => c.row[k]!);
  if (c.kind === 'create')
    return prepare(
      db,
      'INSERT INTO ' +
        table +
        ' (' +
        cols.join(',') +
        ') VALUES (' +
        cols.map(() => '?').join(',') +
        ')',
      values,
    );
  const target = table + ' WHERE "' + pk + '"=?';
  if (c.kind === 'delete') return prepare(db, 'DELETE FROM ' + target, [c.key]);
  if (c.kind !== 'update' || keys.includes(pk)) throw new Invalid();
  return prepare(
    db,
    'UPDATE ' + table + ' SET ' + cols.map((k) => k + '=?').join(',') + ' WHERE "' + pk + '"=?',
    [...values, c.key],
  );
}
const state = 'SELECT version,lastWrite FROM BotRevision WHERE id=1';
export default {
  async fetch(request: Request, env: { DB: Database; BOT_SECRET?: string }) {
    if (request.method !== 'POST' || new URL(request.url).pathname !== '/v1')
      return new Response(null, { status: 404 });
    const token = env.BOT_SECRET;
    if (!token || token.length < 32 || request.headers.get('authorization') !== 'Bearer ' + token)
      return new Response(null, { status: 401 });
    const db = env.DB;
    try {
      const body = (await request.json()) as {
        directory?: { rows: unknown[]; remove: string[]; catalog?: string; keep?: string[] };
        read?: Read;
        changes?: Change[];
        version?: number;
        id?: string;
      };
      if (body.directory) {
        const { rows, remove, catalog, keep } = body.directory;
        const writes = [
          db
            .prepare(
              "INSERT OR REPLACE INTO MemberDirectory(id,profile,search) SELECT json_extract(value,'$.id'),json_extract(value,'$.profile'),json_extract(value,'$.search') FROM json_each(?)",
            )
            .bind(JSON.stringify(rows)),
        ];
        if (remove.length)
          writes.push(
            db
              .prepare('DELETE FROM MemberDirectory WHERE id IN (SELECT value FROM json_each(?))')
              .bind(JSON.stringify(remove)),
          );
        if (keep)
          writes.push(
            db
              .prepare(
                'DELETE FROM MemberDirectory WHERE id NOT IN (SELECT value FROM json_each(?))',
              )
              .bind(JSON.stringify(keep)),
          );
        if (catalog)
          writes.push(
            db.prepare('INSERT OR REPLACE INTO DirectoryRoles VALUES (1,?)').bind(catalog),
          );
        await db.batch(writes);
        return Response.json({ ok: true });
      }
      if (body.changes) {
        if (!body.id || !Number.isSafeInteger(body.version) || !body.changes.length)
          throw new Invalid();
        const guard = db
          .prepare(
            'INSERT INTO BotRevision (id,version,lastWrite) VALUES (1,COALESCE((SELECT CASE WHEN version=? THEN version+1 ELSE -1 END FROM BotRevision WHERE id=1),-1),?) ON CONFLICT(id) DO UPDATE SET version=excluded.version,lastWrite=excluded.lastWrite',
          )
          .bind(body.version!, body.id);
        await db.batch([guard, ...body.changes.map((c) => write(db, c))]);
        return Response.json({ version: body.version! + 1, lastWrite: body.id });
      }
      const results = await db.batch([
        db.prepare(state),
        ...(body.read ? [read(db, body.read)] : []),
      ]);
      const revision = results[0]?.results[0];
      if (!revision) throw new Error('Uninitialized');
      return Response.json({ ...revision, rows: results[1]?.results ?? [] });
    } catch (e) {
      return new Response(null, { status: e instanceof Invalid ? 400 : 500 });
    }
  },
};
