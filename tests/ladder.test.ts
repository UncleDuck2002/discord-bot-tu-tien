import { describe, expect, it } from 'vitest';
import {
  buildLadder,
  cumulativeXp,
  describeLevel,
  getRealmLevelRanges,
  getStepForLevel,
  resolveAdvance,
  xpForLevel,
  type RealmInput,
} from '../src/modules/cultivation/ladder.js';
import { XP_CURVE_PRESETS, type XpCurve } from '../src/modules/cultivation/xpCurve.js';

const curve: XpCurve = XP_CURVE_PRESETS.mee6;

function makeStage(stageIndex: number, name: string, startLevel: number) {
  return { stageIndex, name, startLevel, roleId: null };
}

function makeRealm(
  id: number,
  order: number,
  stages: Array<[string, number]>,
  overrides: Partial<RealmInput> = {},
): RealmInput {
  return {
    id,
    name: `Realm${id}`,
    order,
    roleId: `r${id}`,
    xpMultiplier: 1,
    baseBreakthroughRate: 0.6,
    breakthroughCost: 0,
    tribulationRequired: false,
    tribulationBolts: 3,
    stages: stages.map(([name, startLevel], idx) => makeStage(idx, name, startLevel)),
    ...overrides,
  };
}

// Matches the plan example: Luyện Khí 1–9 (4 stages), Trúc Cơ 10–24 (4 stages).
const sampleRealms: RealmInput[] = [
  makeRealm(1, 1, [
    ['Sơ Kỳ', 1],
    ['Trung Kỳ', 4],
    ['Hậu Kỳ', 7],
    ['Đại Viên Mãn', 9],
  ]),
  makeRealm(2, 2, [
    ['Sơ Kỳ', 10],
    ['Trung Kỳ', 14],
    ['Hậu Kỳ', 18],
    ['Đại Viên Mãn', 22],
  ]),
];

describe('cultivation ladder with explicit start levels', () => {
  it('builds the ladder honoring start levels, including gaps', () => {
    const ladder = buildLadder(sampleRealms);
    expect(ladder.map((s) => s.level)).toEqual([1, 4, 7, 9, 10, 14, 18, 22]);
    expect(ladder[0]?.stageName).toBe('Sơ Kỳ');
    expect(ladder[3]?.stageName).toBe('Đại Viên Mãn');
    expect(ladder[3]?.isLastStageOfRealm).toBe(true);
    expect(ladder[4]?.realmName).toBe('Realm2');
    expect(ladder[4]?.isFirstStageOfRealm).toBe(true);
  });

  it('resolves the stage for any level inside a gap', () => {
    const ladder = buildLadder(sampleRealms);
    // Stages: Sơ Kỳ 1–3, Trung Kỳ 4–6, Hậu Kỳ 7–8, Đại Viên Mãn 9.
    expect(getStepForLevel(2, ladder)?.stageName).toBe('Sơ Kỳ');
    expect(getStepForLevel(6, ladder)?.stageName).toBe('Trung Kỳ');
    expect(getStepForLevel(8, ladder)?.stageName).toBe('Hậu Kỳ');
    // Level 12 → Trúc Cơ Sơ Kỳ (10–13).
    expect(getStepForLevel(12, ladder)?.stageName).toBe('Sơ Kỳ');
    expect(getStepForLevel(12, ladder)?.realmName).toBe('Realm2');
  });

  it('describes levels as realm + stage names', () => {
    const ladder = buildLadder(sampleRealms);
    expect(describeLevel(0, ladder)).toBe('Phàm Nhân');
    expect(describeLevel(1, ladder)).toBe('Realm1 Sơ Kỳ');
    expect(describeLevel(8, ladder)).toBe('Realm1 Hậu Kỳ');
    expect(describeLevel(9, ladder)).toBe('Realm1 Đại Viên Mãn');
    expect(describeLevel(16, ladder)).toBe('Realm2 Trung Kỳ');
    // Above the last stage start, still reports the final stage.
    expect(describeLevel(500, ladder)).toBe('Realm2 Đại Viên Mãn');
  });

  it('reports level ranges per realm (last realm unbounded)', () => {
    const ranges = getRealmLevelRanges(sampleRealms);
    expect(ranges.map((r) => [r.minLevel, r.maxLevel])).toEqual([
      [1, 9],
      [10, null],
    ]);
  });

  it('handles classic uncapped leveling when ladder is empty', () => {
    const res = resolveAdvance(1000, 0, [], curve);
    expect(res.bottlenecked).toBe(false);
    expect(res.newLevel).toBeGreaterThan(2);
    expect(res.cappedXp).toBe(1000);
  });

  it('advances automatically through sub-stages and bottlenecks at realm end', () => {
    const ladder = buildLadder(sampleRealms);
    const l14Threshold = cumulativeXp(14, ladder, curve);

    // Massive XP from level 0 should stop at Luyện Khí Đại Viên Mãn (level 9,
    // the last stage of the first realm) because Trúc Cơ starts at level 10.
    const res = resolveAdvance(l14Threshold + 9999, 0, ladder, curve);
    expect(res.newLevel).toBe(9);
    expect(res.stageUps).toEqual([1, 4, 7, 9]);
    expect(res.bottlenecked).toBe(true);
    // XP is NEVER lost at the bottleneck.
    expect(res.cappedXp).toBe(l14Threshold + 9999);
  });

  it('never loses accumulated XP at the bottleneck (P0 regression test)', () => {
    const ladder = buildLadder(sampleRealms);
    const l10Threshold = cumulativeXp(10, ladder, curve);
    const hugeXp = l10Threshold + 50_000;

    const res = resolveAdvance(hugeXp, 9, ladder, curve);
    expect(res.newLevel).toBe(9);
    expect(res.bottlenecked).toBe(true);
    expect(res.cappedXp).toBe(hugeXp); // full XP preserved
  });

  it('keeps leveling and accumulating XP past the final realm', () => {
    const ladder = buildLadder(sampleRealms);
    const maxStart = ladder[ladder.length - 1]!.level; // 22
    const hugeXp = cumulativeXp(maxStart + 5, ladder, curve) + 1000;
    const res = resolveAdvance(hugeXp, maxStart, ladder, curve);
    expect(res.newLevel).toBeGreaterThanOrEqual(maxStart + 5);
    expect(res.bottlenecked).toBe(false);
    expect(res.cappedXp).toBe(hugeXp);
  });

  it('applies realm xpMultiplier to the level being entered', () => {
    const custom = [
      makeRealm(1, 1, [['Sơ Kỳ', 1]], { xpMultiplier: 1 }),
      makeRealm(2, 2, [['Sơ Kỳ', 10]], { xpMultiplier: 2 }),
    ];
    const ladder = buildLadder(custom);
    // Level 1 (Realm1, ×1) base MEE6 cost = 100.
    expect(xpForLevel(1, ladder, curve)).toBe(100);
    // Level 10 (Realm2, ×2): MEE6 total(10)−total(9) = 4675−3720 = 955 → ×2 = 1910.
    expect(xpForLevel(10, ladder, curve)).toBe(1910);
  });

  it('throws on duplicate start levels', () => {
    const bad = [
      makeRealm(1, 1, [['Sơ Kỳ', 1]]),
      makeRealm(2, 2, [['Sơ Kỳ', 1]]),
    ];
    expect(() => buildLadder(bad)).toThrow(/Duplicate realm stage start level/);
  });

  it('ignores realms without stages', () => {
    const mixed = [...sampleRealms, makeRealm(3, 3, [])];
    const ladder = buildLadder(mixed);
    expect(ladder.map((s) => s.level)).toEqual([1, 4, 7, 9, 10, 14, 18, 22]);
  });
});
