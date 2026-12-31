import type { RoleInfo } from '../src/core/memberEdit.js';
import type { Policy } from '../src/core/rolePolicy.js';
import { buildLadder, getStepForLevel } from '../src/modules/cultivation/ladder.js';

export type Rank = { name: string; roleId: string | null };
export type Major = Rank & {
  id: number;
  from: number;
  to: number;
  cuts: number[];
  xpMultiplier: number;
  baseBreakthroughRate: number;
  breakthroughCost: number;
  tribulationRequired: boolean;
  tribulationBolts: number;
};
export type Setup = { mortal: string | null; stages: Rank[]; realms: Major[] };
export type Player = { id: string; name: string; level: number; xp: number; roles: string[] };
export type Overview = {
  policy: Policy;
  setup: Setup;
  version: number;
  catalog: RoleInfo[];
  players: Player[];
  preset: string;
  pending: number;
  failed: number;
  legacy: boolean;
};
export const standard = ['Sơ kỳ', 'Trung kỳ', 'Hậu kỳ', 'Đại viên mãn'];
export function divide(from: number, to: number) {
  const size = to - from + 1;
  return [1, 2, 3].map((n) => from + n * Math.floor(size / 4) + Math.min(n, size % 4));
}
export function makeRealm(from: number): Major {
  return {
    id: 0,
    name: '',
    roleId: null,
    from,
    to: from + 9,
    cuts: divide(from, from + 9),
    xpMultiplier: 1,
    baseBreakthroughRate: 0.6,
    breakthroughCost: 0,
    tribulationRequired: false,
    tribulationBolts: 3,
  };
}
export function validateSetup(s: Setup, catalog: RoleInfo[]) {
  const int = (n: number, min: number, max: number) => Number.isInteger(n) && n >= min && n <= max;
  if (
    !s ||
    !Array.isArray(s.stages) ||
    s.stages.length !== 4 ||
    !Array.isArray(s.realms) ||
    s.realms.length > 100
  )
    return 'Cần 4 tiểu cảnh giới và tối đa 100 đại cảnh giới.';
  for (const list of [s.stages, s.realms]) {
    const names = new Set<string>();
    for (const r of list) {
      if (
        !r ||
        typeof r.name !== 'string' ||
        !r.name.trim() ||
        r.name.length > 50 ||
        names.has(r.name.trim().toLowerCase())
      )
        return 'Tên phải có 1–50 ký tự và không trùng trong cùng nhóm.';
      names.add(r.name.trim().toLowerCase());
    }
  }
  const roles = [
    s.mortal,
    ...s.stages.map((r) => r.roleId),
    ...s.realms.map((r) => r.roleId),
  ].filter((id) => id !== null);
  if (new Set(roles).size !== roles.length)
    return 'Mỗi role chỉ được gắn vào một bậc hoặc một đại cảnh giới.';
  if (roles.some((id) => !catalog.some((r) => r.id === id && r.editable && !r.protected)))
    return 'Hãy bỏ role bị bảo vệ, không còn tồn tại hoặc vượt quyền bot.';
  for (const [i, r] of s.realms.entries()) {
    if (!int(r.id, 0, 2147483647) || !int(r.from, 0, 99997) || !int(r.to, r.from + 3, 100000))
      return 'Mỗi cảnh giới cần ít nhất 4 cấp liên tiếp trong khoảng 0–100.000.';
    if (i > 0 && s.realms[i - 1].to + 1 !== r.from)
      return 'Có khoảng trống hoặc chồng lấn trước ' + r.name + '. Hãy chỉnh hai khoảng liền kề.';
    if (
      !Array.isArray(r.cuts) ||
      r.cuts.length !== 3 ||
      r.cuts.some((n, j) => !int(n, (j ? r.cuts[j - 1] : r.from) + 1, r.to))
    )
      return 'Ba mốc phải tăng dần, mỗi bậc cần ít nhất 1 cấp.';
    if (
      !Number.isFinite(r.xpMultiplier) ||
      r.xpMultiplier <= 0 ||
      r.xpMultiplier > 100 ||
      !Number.isFinite(r.baseBreakthroughRate) ||
      r.baseBreakthroughRate < 0 ||
      r.baseBreakthroughRate > 1 ||
      !int(r.breakthroughCost, 0, 2147483647) ||
      typeof r.tribulationRequired !== 'boolean' ||
      !int(r.tribulationBolts, 3, 9)
    )
      return 'Kiểm tra hệ số XP, tỷ lệ, chi phí và số đạo lôi (3–9).';
  }
  return '';
}
export function ladderFor(s: Setup) {
  return buildLadder(
    s.realms.map((r, i) => ({
      ...r,
      id: r.id || -i - 1,
      order: i + 1,
      stages: s.stages.map((t, j) => ({
        ...t,
        stageIndex: j,
        startLevel: j ? r.cuts[j - 1] : r.from,
      })),
    })),
  );
}
export function preview(s: Setup, players: Player[]) {
  const ladder = ladderFor(s);
  const managed = new Set([
    s.mortal,
    ...s.realms.map((r) => r.roleId),
    ...s.stages.map((t) => t.roleId),
  ]);
  return players.map((p) => {
    const step = getStepForLevel(p.level, ladder);
    const keep = (step ? [step.realmRoleId, step.stageRoleId] : [s.mortal]).filter(
      (id): id is string => !!id,
    );
    return {
      ...p,
      major: step?.realmOrder,
      minor: step?.stageIndex,
      title: step ? step.realmName + ' ' + step.stageName : 'Phàm Nhân',
      keep,
      add: keep.filter((id) => !p.roles.includes(id)),
      remove: p.roles.filter((id) => managed.has(id) && !keep.includes(id)),
    };
  });
}
