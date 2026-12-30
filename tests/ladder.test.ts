import { describe, expect, it } from 'vitest';
import {
  buildLadder,
  cumulativeXp,
  describeLevel,
  getRealmLevelRanges,
  resolveAdvance,
  xpForLevel,
  type RealmInput,
} from '../src/modules/cultivation/ladder.js';

const sampleRealms: RealmInput[] = [
  {
    id: 1,
    name: 'Luyện Khí',
    order: 1,
    roleId: 'r1',
    subStageCount: 3,
    subStageNames: null,
    xpMultiplier: 1,
    baseBreakthroughRate: 0.8,
    breakthroughCost: 0,
    tribulationRequired: false,
    tribulationBolts: 3,
  },
  {
    id: 2,
    name: 'Trúc Cơ',
    order: 2,
    roleId: 'r2',
    subStageCount: 4,
    subStageNames: null,
    xpMultiplier: 2,
    baseBreakthroughRate: 0.6,
    breakthroughCost: 500,
    tribulationRequired: false,
    tribulationBolts: 3,
  },
  {
    id: 3,
    name: 'Kim Đan',
    order: 3,
    roleId: 'r3',
    subStageCount: 2,
    subStageNames: JSON.stringify(['Nhất Chuyển', 'Cửu Chuyển']),
    xpMultiplier: 3,
    baseBreakthroughRate: 0.4,
    breakthroughCost: 2000,
    tribulationRequired: true,
    tribulationBolts: 5,
  },
];

describe('cultivation ladder', () => {
  it('builds default and custom sub-stage names and level ranges', () => {
    const ladder = buildLadder(sampleRealms);
    expect(ladder).toHaveLength(9);
    expect(ladder[0]?.stageName).toBe('Tầng 1');
    expect(ladder[2]?.isLastStageOfRealm).toBe(true);
    expect(ladder[3]?.stageName).toBe('Sơ Kỳ');
    expect(ladder[6]?.stageName).toBe('Đại Viên Mãn');
    expect(ladder[7]?.stageName).toBe('Nhất Chuyển');
    expect(ladder[8]?.stageName).toBe('Cửu Chuyển');

    const ranges = getRealmLevelRanges(sampleRealms);
    expect(ranges.map((r) => [r.realm.name, r.minLevel, r.maxLevel])).toEqual([
      ['Luyện Khí', 1, 3],
      ['Trúc Cơ', 4, 7],
      ['Kim Đan', 8, 9],
    ]);

    expect(describeLevel(0, ladder)).toBe('Phàm Nhân');
    expect(describeLevel(5, ladder)).toBe('Trúc Cơ Trung Kỳ');
    expect(describeLevel(0, [])).toBe('Level 0');
    expect(describeLevel(12, [])).toBe('Level 12');
  });

  it('handles classic uncapped leveling when ladder is empty', () => {
    const res = resolveAdvance(1000, 0, []);
    expect(res.bottlenecked).toBe(false);
    expect(res.newLevel).toBeGreaterThan(2);
    expect(res.cappedXp).toBe(1000);
  });

  it('enters first realm automatically and bottlenecks at the end of a realm', () => {
    const ladder = buildLadder(sampleRealms);
    const l3Threshold = cumulativeXp(3, ladder);
    const l4Threshold = cumulativeXp(4, ladder);

    // Massive XP from level 0 should advance through Luyện Khí and stop at Luyện Khí Tầng 3 bottleneck.
    const res = resolveAdvance(l4Threshold + 9999, 0, ladder);
    expect(res.newLevel).toBe(3);
    expect(res.stageUps).toEqual([1, 2, 3]);
    expect(res.bottlenecked).toBe(true);
    expect(res.cappedXp).toBe(l4Threshold);

    // Right at level 3 floor, not bottlenecked yet.
    const notFull = resolveAdvance(l3Threshold + 10, 3, ladder);
    expect(notFull.newLevel).toBe(3);
    expect(notFull.bottlenecked).toBe(false);
  });

  it('does not cap XP at the final stage of the final realm', () => {
    const ladder = buildLadder(sampleRealms);
    const maxLevel = ladder.length;
    const hugeXp = cumulativeXp(maxLevel, ladder) + 50_000;
    const res = resolveAdvance(hugeXp, maxLevel - 1, ladder);
    expect(res.newLevel).toBe(maxLevel);
    expect(res.bottlenecked).toBe(false);
    expect(res.cappedXp).toBe(hugeXp);
  });

  it('clamps saved level when realms are deleted', () => {
    const ladder = buildLadder(sampleRealms.slice(0, 1)); // length 3
    const res = resolveAdvance(5000, 7, ladder);
    expect(res.newLevel).toBe(3);
  });

  it('applies realm xpMultiplier in xpForLevel using the Lurkr curve', () => {
    const ladder = buildLadder(sampleRealms);
    // Lurkr total XP = 50n² − 100n + 150.
    // Level 1 cost = total(1) − total(0) = 100 − 0 = 100, realm multiplier ×1.
    const lvl1 = xpForLevel(1, ladder);
    // Level 4 cost = total(4) − total(3) = 550 − 300 = 250, Trúc Cơ multiplier ×2 → 500.
    const lvl4 = xpForLevel(4, ladder);
    expect(lvl1).toBe(100);
    expect(lvl4).toBe(500);
  });
});
