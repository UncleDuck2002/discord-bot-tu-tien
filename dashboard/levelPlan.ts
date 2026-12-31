import { xpForLevel, type LadderStep } from '../src/modules/cultivation/ladder.js';
import {
  XP_CURVE_PRESETS,
  type XpCurvePresetName,
  resolveXpCurve,
  totalXpForLevel,
} from '../src/modules/cultivation/xpCurve.js';
export const limit = 2147483647;
export type Source = {
  id: string;
  guild?: string;
  xp?: string;
  level?: string;
  messages?: string;
  voice?: string;
};
export type Settings = {
  sourcePreset?: XpCurvePresetName;
  source: 'Cakey' | 'CSV' | 'JSON';
  xp: boolean;
  messages: boolean;
  voice: boolean;
  departed: boolean;
  method: 'raw' | 'percent' | 'level' | 'tiers';
  percent: number;
  tiers: { from: number; rate: number }[];
  merge: 'replace' | 'higher' | 'add';
};
export const defaults: Settings = {
  source: 'Cakey',
  xp: true,
  messages: false,
  voice: false,
  departed: false,
  method: 'raw',
  percent: 0,
  tiers: [
    { from: 0, rate: 0 },
    { from: 10000, rate: 10 },
    { from: 100000, rate: 20 },
    { from: 1000000, rate: 30 },
  ],
  merge: 'higher',
};
export type Stats = { xp: number; level: number; messages: number; voice: number };
export type Current = Stats & { id: string; updated: number | null; present: number };
export type Planned = {
  id: string;
  before: Stats;
  after: Stats;
  present: boolean;
  updated: number | null;
  state: string;
  name?: string;
  sourceLevel?: number;
  sourceXp?: number;
};
export type Preview = { rows: Planned[]; key: string; preset: string };
export type Run = {
  id: string;
  actor: string;
  stamp: number;
  options: string;
  total: number;
  cursor: number;
  phase: 'apply' | 'done' | 'undo' | 'undone';
  undoStamp?: number;
  applied: number;
  skipped: number;
  errors: number;
  restored: number;
  pendingRoles: number;
  failedRoles: number;
};
function percent(n: number) {
  return Number.isInteger(n) && n >= 0 && n <= 100;
}
export function validate(o: Settings) {
  if (
    !o ||
    (o.sourcePreset !== undefined &&
      (typeof o.sourcePreset !== 'string' || !Object.hasOwn(XP_CURVE_PRESETS, o.sourcePreset))) ||
    !['Cakey', 'JSON', 'CSV'].includes(o.source) ||
    !['raw', 'percent', 'level', 'tiers'].includes(o.method) ||
    !['higher', 'replace', 'add'].includes(o.merge) ||
    ![o.xp, o.messages, o.voice, o.departed].every((x) => typeof x === 'boolean') ||
    !(o.xp || o.messages || o.voice) ||
    !percent(o.percent)
  )
    throw Error('Chọn ít nhất một trường và nhập tỷ lệ nguyên từ 0 đến 100%.');
  if (
    !Array.isArray(o.tiers) ||
    o.tiers.length > 30 ||
    o.tiers[0]?.from !== 0 ||
    o.tiers.some(
      (t, i) =>
        !Number.isInteger(t.from) ||
        t.from > limit ||
        !percent(t.rate) ||
        (i > 0 && t.from <= o.tiers[i - 1].from),
    )
  )
    throw Error('Các mốc XP phải tăng dần từ 0. Tỷ lệ giảm từ 0 đến 100%.');
}
export function reduced(x: number, o: Settings) {
  if (o.method === 'raw') return x;
  if (o.method !== 'tiers') return Math.floor((x * (100 - o.percent)) / 100);
  let sum = 0;
  for (const [i, t] of o.tiers.entries())
    sum += Math.max(0, Math.min(x, o.tiers[i + 1]?.from ?? x) - t.from) * (100 - t.rate);
  return Math.floor(sum / 100);
}
function natural(v?: string) {
  if (v == null || !/^\d+$/.test(v) || Number(v) > limit) throw Error('Thiếu hoặc sai dữ liệu số');
  return Number(v);
}
function cakeyLevel(xp: number, preset: XpCurvePresetName) {
  const curve = resolveXpCurve(preset);
  let lo = 0,
    hi = 1 + Math.floor(limit / 2000);
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1;
    if (totalXpForLevel(curve, mid) <= xp) lo = mid;
    else hi = mid;
  }
  return lo;
}
export function plan(
  input: Source[],
  o: Settings,
  current: Map<string, Current>,
  guild: string,
  ladder: LadderStep[],
  preset: string,
) {
  validate(o);
  const counts = new Map<string, number>();
  for (const s of input) counts.set(s.id, (counts.get(s.id) ?? 0) + 1);
  const curve = resolveXpCurve(preset),
    floors = [0];
  function extend() {
    if (floors.length > 100000) throw Error('Vượt giới hạn cấp');
    floors.push(floors[floors.length - 1] + xpForLevel(floors.length, ladder, curve));
  }
  function levelFor(x: number) {
    while (floors[floors.length - 1] <= x) extend();
    let lo = 0,
      hi = floors.length;
    while (hi - lo > 1) {
      const mid = (hi + lo) >> 1;
      if (floors[mid] <= x) lo = mid;
      else hi = mid;
    }
    return lo;
  }
  function merge(a: number, b: number) {
    const n = o.merge === 'add' ? a + b : o.merge === 'higher' ? Math.max(a, b) : b;
    if (n > limit) throw Error('Vượt giới hạn số');
    return n;
  }
  return input.map((s) => {
    const c = current.get(s.id);
    const before = {
      xp: c?.xp ?? 0,
      level: c?.level ?? 0,
      messages: c?.messages ?? 0,
      voice: c?.voice ?? 0,
    };
    const row: Planned = {
      id: s.id,
      before,
      after: { ...before },
      present: !!c?.present,
      updated: c?.updated ?? null,
      state: 'ready',
    };
    try {
      if (!/^[1-9]\d{16,19}$/.test(s.id) || BigInt(s.id) > 18446744073709551615n)
        throw Error('Discord ID sai');
      if (counts.get(s.id)! > 1) throw Error('Trùng ID');
      if ((s.guild || o.source === 'Cakey') && s.guild !== guild) throw Error('Sai server');
      const x = s.xp !== undefined ? natural(s.xp) : undefined;
      row.sourceXp = x;
      if (x === undefined && !(o.xp && o.method === 'level' && o.source !== 'Cakey'))
        throw Error('Thiếu XP');
      if (x === 0 || (x === undefined && natural(s.level) === 0)) return { ...row, state: 'zero' };
      if (!row.present && !o.departed) return { ...row, state: 'left' };
      const a = row.after;
      if (o.xp) {
        let converted: number;
        if (o.method === 'level') {
          const level =
            o.source === 'Cakey'
              ? cakeyLevel(natural(s.xp), o.sourcePreset ?? 'mee6')
              : natural(s.level);
          row.sourceLevel = level;
          const target = reduced(level, o);
          if (target > 100000) throw Error('Vượt giới hạn cấp');
          while (floors.length <= target) extend();
          converted = floors[target];
        } else converted = reduced(natural(s.xp), o);
        a.xp = merge(before.xp, converted);
        if (o.merge === 'replace' || a.xp > before.xp) {
          a.level = levelFor(a.xp);
          if (o.merge !== 'replace' && a.level < before.level)
            throw Error('Cấp sẽ giảm theo cấu hình hiện tại');
        }
      }
      if (o.messages) a.messages = merge(before.messages, natural(s.messages));
      if (o.voice) a.voice = merge(before.voice, natural(s.voice));
      if (JSON.stringify(a) === JSON.stringify(before)) row.state = 'same';
    } catch (e) {
      row.state = 'error: ' + (e as Error).message;
      row.after = { ...before };
    }
    return row;
  });
}
