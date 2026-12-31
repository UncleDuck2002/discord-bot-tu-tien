import { randomUUID } from 'node:crypto';
import { Prisma, type PrismaClient } from '@prisma/client';

// Only the delegates and operations used by this bot are exposed. The D1 path
// never constructs a Prisma engine, opens a database file or sends raw SQL.
type Row = Record<string, unknown>;
type Model = (typeof Prisma.dmmf.datamodel.models)[number];
type Change = { table: string; kind: 'create' | 'update' | 'delete'; key: unknown; row: Row };
type Result = { version: number; lastWrite: string | null; rows: Row[] };
type RequestDB = (body: Row) => Promise<Result>;
interface Args {
  where?: Row;
  data?: Row | Row[];
  create?: Row;
  update?: Row;
  orderBy?: Row | Row[];
  include?: Row;
  select?: Row;
  distinct?: string[];
  skip?: number;
  take?: number;
}
const models = Prisma.dmmf.datamodel.models;
const pk = (m: Model) => m.fields.find((f) => f.isId)!.name;
function related(model: Model, field: string) {
  const link = model.fields.find((f) => f.name === field && f.kind === 'object');
  if (!link) throw Error('Unsupported relation ' + field);
  const target = models.find((m) => m.name === link.type)!;
  const back = target.fields.find((f) => f.relationName === link.relationName)!;
  return {
    target,
    many: link.isList,
    local: link.relationFromFields?.[0] ?? pk(model),
    remote: back.relationFromFields?.[0] ?? pk(target),
  };
}
function decode(model: Model, row: Row) {
  for (const f of model.fields) {
    const v = row[f.name];
    if (v == null) continue;
    if (f.type === 'Boolean') row[f.name] = Boolean(v);
    if (f.type === 'DateTime') row[f.name] = new Date(v as number);
  }
  return row;
}

class RevisionConflict extends Error {}
class Unit {
  private version?: number;
  private changes: Change[] = [];
  private overlay = new Map<string, Map<unknown, Change>>();
  private sequences = new Map<string, number>();
  // Scoped to one operation. The revision guard still protects the final batch.
  private byKey = new Map<string, Row>();
  private key(model: Model, value: unknown) {
    return JSON.stringify([model.name, value]);
  }
  constructor(private send: RequestDB) {}
  private async read(model: Model, query: Row) {
    const r = await this.send({
      read: {
        table: model.name,
        ...query,
        pending: [...(this.overlay.get(model.name)?.values() ?? [])],
      },
    });
    this.version ??= r.version;
    if (this.version !== r.version)
      throw new RevisionConflict('D1: dữ liệu đã thay đổi, hãy thử lại.');
    return r.rows;
  }
  private async where(model: Model, where: Row = {}) {
    const out: Row = {};
    for (const [key, value] of Object.entries(where)) {
      if (value === undefined) continue;
      if (model.uniqueFields.some((u) => u.length > 1 && u.join('_') === key))
        Object.assign(out, value);
      else if (model.fields.some((f) => f.name === key && f.kind === 'object')) {
        const { target, local, remote } = related(model, key);
        const rows = await this.find(target, { where: value as Row });
        out[local] = { in: rows.map((r) => r[remote]) };
      } else out[key] = value;
    }
    return out;
  }
  private async project(model: Model, rows: Row[], args: Args) {
    if (!rows.length) return rows;
    for (const [key, spec] of Object.entries(args.include ?? args.select ?? {})) {
      if (!spec || !model.fields.some((f) => f.name === key && f.kind === 'object')) continue;
      const { target, local, remote, many } = related(model, key);
      const ids = [...new Set(rows.map((r) => r[local]))];
      const joined = await this.find(target, {
        where: { [remote]: { in: ids } },
        orderBy: (spec as Args).orderBy,
      });
      for (const row of rows) {
        const matches = joined.filter((r) => r[remote] === row[local]);
        row[key] = many ? matches : (matches[0] ?? null);
      }
    }
    if (args.distinct) {
      const seen = new Set<string>();
      rows = rows.filter((r) => {
        const key = JSON.stringify(args.distinct!.map((k) => r[k]));
        if (seen.has(key)) return false;
        seen.add(key);
        return true;
      });
    }
    return args.select
      ? rows.map((r) =>
          Object.fromEntries(
            Object.keys(args.select!)
              .filter((k) => args.select![k])
              .map((k) => [k, r[k]]),
          ),
        )
      : rows;
  }
  private async find(model: Model, args: Args) {
    const { skip, take, orderBy } = args;
    const id = args.where?.[pk(model)];
    const exact =
      id != null &&
      typeof id !== 'object' &&
      Object.keys(args.where!).length === 1 &&
      !skip &&
      (take === undefined || take > 0);
    const cached = exact && this.byKey.get(this.key(model, id));
    if (cached) return this.project(model, [structuredClone(cached)], args);
    const rows = await this.read(model, {
      skip,
      take,
      where: await this.where(model, args.where),
      orderBy: orderBy ? (Array.isArray(orderBy) ? orderBy : [orderBy]) : [],
    });
    const decoded = rows.map((r) => decode(model, r));
    if (exact && decoded[0]) this.byKey.set(this.key(model, id), structuredClone(decoded[0]));
    return this.project(model, decoded, args);
  }
  private record(model: Model, kind: Change['kind'], row: Row, patch = row) {
    const key = row[pk(model)];
    if (key == null) throw Error('Missing key: ' + model.name);
    if (kind === 'delete')
      this.byKey.clear(); // A foreign key may cascade.
    else this.byKey.set(this.key(model, key), structuredClone(row));
    const change = { table: model.name, kind, key, row: { ...patch } };
    this.changes.push(change);
    if (!this.overlay.has(model.name)) this.overlay.set(model.name, new Map());
    this.overlay.get(model.name)!.set(key, { ...change, row: { ...row } });
  }
  private async insert(model: Model, data: Row) {
    const row: Row = {};
    for (const field of model.fields) {
      if (field.kind === 'object') continue;
      const d = field.default;
      let value = data[field.name];
      if (value === undefined) {
        if (field.isUpdatedAt || (typeof d === 'object' && d && 'name' in d && d.name === 'now'))
          value = new Date();
        else if (field.isId && typeof d === 'object') {
          let seq = this.sequences.get(model.name);
          if (seq === undefined)
            seq = Number((await this.read(model, { mode: 'sequence' }))[0]?.seq ?? 0);
          value = seq + 1;
          this.sequences.set(model.name, seq + 1);
        } else value = d ?? null;
      }
      row[field.name] = value;
    }
    this.record(model, 'create', row);
    for (const field of model.fields.filter((f) => f.kind === 'object' && data[f.name])) {
      const { target, remote, local } = related(model, field.name);
      const { create } = data[field.name] as { create: Row | Row[] };
      for (const child of Array.isArray(create) ? create : [create])
        await this.insert(target, { ...child, [remote]: row[local] });
    }
    return row;
  }
  async run(m: Model, op: string, args: Args = {}): Promise<unknown> {
    if (op === 'count')
      return (await this.read(m, { mode: 'count', where: await this.where(m, args.where) }))[0]!.n;
    if (op === 'findMany') return this.find(m, args);
    if (['findFirst', 'findUnique', 'findUniqueOrThrow'].includes(op)) {
      const row = (await this.find(m, { ...args, take: 1 }))[0];
      if (!row && op === 'findUniqueOrThrow') throw Error('Missing ' + m.name);
      return row ?? null;
    }
    if (op === 'createMany') {
      const all = Array.isArray(args.data) ? args.data : [args.data!];
      for (const data of all) await this.insert(m, data);
      return { count: all.length };
    }
    if (op === 'create')
      return (await this.project(m, [await this.insert(m, args.data as Row)], args))[0];
    if (!['update', 'updateMany', 'delete', 'deleteMany', 'upsert'].includes(op))
      throw Error('Unsupported D1 operation: ' + op);
    const many = op.endsWith('Many');
    const rows = await this.find(m, { where: args.where, take: many ? undefined : 2 });
    if (!rows.length && op === 'upsert') return this.insert(m, args.create!);
    if (!many && rows.length !== 1) throw Error('Expected one ' + m.name);
    for (const row of rows) {
      if (op.startsWith('delete')) {
        this.record(m, 'delete', row, {});
        continue;
      }
      const patch: Row = {};
      for (const [k, v] of Object.entries((op === 'upsert' ? args.update : args.data) as Row)) {
        if (v === undefined) continue;
        if (v && typeof v === 'object' && !(v instanceof Date)) {
          if ('increment' in v) patch[k] = Number(row[k]) + Number(v.increment);
          else if ('decrement' in v) patch[k] = Number(row[k]) - Number(v.decrement);
          else throw Error('Unsupported D1 mutation: ' + k);
        } else patch[k] = v;
      }
      if (!Object.keys(patch).length) continue;
      for (const f of m.fields) if (f.isUpdatedAt) patch[f.name] = new Date();
      Object.assign(row, patch);
      this.record(m, 'update', { ...row }, patch);
    }
    return many ? { count: rows.length } : rows[0];
  }
  async commit(invalidate: (table: string) => void) {
    if (!this.changes.length) return;
    const version = this.version ?? (await this.send({})).version;
    const id = randomUUID();
    try {
      await this.send({ version, id, changes: this.changes });
    } catch (error) {
      // A dropped response can hide a successful commit. Never replay the debit.
      const status = await this.send({});
      if (status.lastWrite !== id) throw error;
    } finally {
      for (const change of this.changes) invalidate(change.table);
    }
  }
}
export function d1Client(endpoint: string, secret: string, request = fetch): PrismaClient {
  const url = new URL(endpoint);
  if (
    (url.protocol !== 'https:' && !['localhost', '127.0.0.1'].includes(url.hostname)) ||
    secret.length < 32
  )
    throw Error('Invalid D1 endpoint or secret');
  const send: RequestDB = async (body) => {
    const response = await request(new URL('/v1', url), {
      method: 'POST',
      redirect: 'error',
      signal: AbortSignal.timeout(15000),
      headers: { authorization: 'Bearer ' + secret, 'content-type': 'application/json' },
      body: JSON.stringify(body, function (k, v) {
        if (this[k] instanceof Date) return this[k].getTime();
        return typeof v === 'boolean' ? Number(v) : v;
      }),
    });
    if (!response.ok) throw Error('D1 Worker HTTP ' + response.status);
    const result = (await response.json()) as Result;
    if (!Number.isSafeInteger(result.version)) throw Error('Invalid D1 revision');
    return result;
  };
  let tail = Promise.resolve();
  // Only complete server-wide XP rules. Never share user data across requests.
  const rules = new Map<string, { until: number; result: Promise<unknown> }>();
  function readRules(m: Model) {
    const current = rules.get(m.name);
    if (current && current.until > Date.now())
      return current.result.then((v) => structuredClone(v));
    const result = new Unit(send).run(m, 'findMany');
    rules.set(m.name, { until: Date.now() + 30_000, result });
    return result.then(
      (v) => structuredClone(v),
      (err) => {
        if (rules.get(m.name)?.result === result) rules.delete(m.name);
        throw err;
      },
    );
  }
  function write<T>(fn: (unit: Unit) => Promise<T>) {
    const task = tail.then(async () => {
      const unit = new Unit(send);
      const result = await fn(unit);
      await unit.commit((table) => rules.delete(table));
      return result;
    });
    tail = task.then(
      () => {},
      () => {},
    );
    return task;
  }
  function delegates(unit?: Unit) {
    return Object.fromEntries(
      models.map((m) => [
        m.name[0]!.toLowerCase() + m.name.slice(1),
        new Proxy(
          {},
          {
            get: (_, op: string) => (args: Args) => {
              if (unit) return unit.run(m, op, args);
              if (
                op === 'findMany' &&
                !args &&
                (m.name === 'XpExclusion' || m.name === 'XpMultiplier')
              )
                return readRules(m);
              if (op.startsWith('find') || op === 'count')
                return new Unit(send).run(m, op, args).catch((err) => {
                  if (err instanceof RevisionConflict) return new Unit(send).run(m, op, args);
                  throw err;
                });
              return write((u) => u.run(m, op, args));
            },
          },
        ),
      ]),
    );
  }
  return {
    ...delegates(),
    $transaction: (callback: (tx: unknown) => Promise<unknown>) =>
      write((u) => callback(delegates(u))),
    $connect: async () => {
      await send({});
    },
    $disconnect: async () => {
      await tail;
    },
    $queryRaw: async (sql: TemplateStringsArray, take: number, skip: number) => {
      if (!sql.join('?').includes('FROM Wallet ORDER BY total DESC LIMIT ? OFFSET ?'))
        throw Error('Unsupported D1 query');
      return (await send({ read: { table: 'Wallet', mode: 'richest', take, skip } })).rows;
    },
  } as unknown as PrismaClient;
}
