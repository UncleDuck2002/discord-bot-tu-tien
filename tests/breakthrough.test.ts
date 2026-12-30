import { describe, expect, it } from 'vitest';
import {
  computeBreakthroughRate,
  computeFailurePenalty,
  computeProtectorBonus,
  resolveBreakthrough,
  rollRandomEvent,
  type BreakthroughEvent,
} from '../src/modules/cultivation/breakthrough.js';
import { buildLadder, cumulativeXp, getStepForLevel, type RealmInput } from '../src/modules/cultivation/ladder.js';
import { XP_CURVE_PRESETS } from '../src/modules/cultivation/xpCurve.js';
import { createSeededRng } from '../src/utils/random.js';

const curve = XP_CURVE_PRESETS.mee6;

function stage(stageIndex: number, name: string, startLevel: number) {
  return { stageIndex, name, startLevel, roleId: null };
}

const realms: RealmInput[] = [
  {
    id: 1,
    name: 'Luyện Khí',
    order: 1,
    roleId: null,
    xpMultiplier: 1,
    baseBreakthroughRate: 0.7,
    breakthroughCost: 0,
    tribulationRequired: false,
    tribulationBolts: 3,
    stages: [
      stage(0, 'Sơ Kỳ', 1),
      stage(1, 'Trung Kỳ', 4),
      stage(2, 'Hậu Kỳ', 7),
    ],
  },
  {
    id: 2,
    name: 'Trúc Cơ',
    order: 2,
    roleId: null,
    xpMultiplier: 1,
    baseBreakthroughRate: 0.5,
    breakthroughCost: 0,
    tribulationRequired: false,
    tribulationBolts: 3,
    // Single stage realm: severe fail must never drop into Luyện Khí.
    stages: [stage(0, 'Đại Viên Mãn', 10)],
  },
  {
    id: 3,
    name: 'Kim Đan',
    order: 3,
    roleId: null,
    xpMultiplier: 1,
    baseBreakthroughRate: 0.4,
    breakthroughCost: 0,
    tribulationRequired: true,
    tribulationBolts: 5,
    stages: [
      stage(0, 'Sơ Kỳ', 20),
      stage(1, 'Trung Kỳ', 24),
      stage(2, 'Hậu Kỳ', 28),
      stage(3, 'Đại Viên Mãn', 32),
    ],
  },
];

const penaltyCfg = {
  breakthroughFailXpLossMin: 0.1,
  breakthroughFailXpLossMax: 0.3,
  injuryCooldownSec: 3600,
  pityStep: 0.05,
  pityMax: 0.25,
  severeFailLevelLossMin: 1,
  severeFailLevelLossMax: 3,
};

describe('breakthrough logic', () => {
  it('computes and clamps breakthrough rate breakdown', () => {
    const high = computeBreakthroughRate({
      baseRate: 0.7,
      pity: 0.2,
      pillBonus: 0.2,
      protectorBonuses: [0.05, 0.05],
      eventModifier: 0.1,
    });
    expect(high.finalRate).toBe(0.95);

    const low = computeBreakthroughRate({
      baseRate: 0.1,
      pity: 0,
      pillBonus: 0,
      protectorBonuses: [],
      eventModifier: -0.2,
    });
    expect(low.finalRate).toBe(0.05);
  });

  it('normal fail loses XP without dropping level', () => {
    const ladder = buildLadder(realms);
    const level7Floor = cumulativeXp(7, ladder, curve);
    const level10Threshold = cumulativeXp(10, ladder, curve);

    // Normal fail at level 7 (Luyện Khí Hậu Kỳ).
    const normal = computeFailurePenalty(
      'fail',
      7,
      level10Threshold,
      0.05,
      ladder,
      penaltyCfg,
      new Date(0),
      createSeededRng(1),
      curve,
    );
    expect(normal.newLevel).toBe(7);
    expect(normal.droppedStage).toBe(false);
    expect(normal.levelsDropped).toBe(0);
    expect(normal.newXp).toBeGreaterThanOrEqual(level7Floor);
    expect(normal.newXp).toBeLessThan(level10Threshold);
    expect(normal.newPity).toBe(0.1);
  });

  it('severe fail drops levels but never below the current realm floor', () => {
    const ladder = buildLadder(realms);

    // Severe fail at level 7 (Hậu Kỳ) with requested loss up to 3:
    // floor is Luyện Khí's first stage start = level 1, so it CAN drop.
    const severe = computeFailurePenalty(
      'severe_fail',
      7,
      cumulativeXp(10, ladder, curve),
      0.24,
      ladder,
      penaltyCfg,
      new Date(0),
      createSeededRng(1),
      curve,
    );
    expect(severe.droppedStage).toBe(true);
    expect(severe.levelsDropped).toBeGreaterThanOrEqual(1);
    expect(severe.levelsDropped).toBeLessThanOrEqual(3);
    expect(severe.newLevel).toBeGreaterThanOrEqual(1);
    expect(severe.newLevel).toBeLessThan(7);
    // New XP equals exactly the floor of the new level.
    expect(severe.newXp).toBe(cumulativeXp(severe.newLevel, ladder, curve));
    expect(severe.newPity).toBe(0.25); // clamped at pityMax
  });

  it('severe fail drops exactly a rolled number of levels within config bounds', () => {
    const ladder = buildLadder(realms);

    const res = computeFailurePenalty(
      'severe_fail',
      32,
      cumulativeXp(32, ladder, curve) + 500,
      0,
      ladder,
      penaltyCfg,
      new Date(0),
      createSeededRng(5),
      curve,
    );
    expect(res.droppedStage).toBe(true);
    expect(res.levelsDropped).toBeGreaterThanOrEqual(penaltyCfg.severeFailLevelLossMin);
    expect(res.levelsDropped).toBeLessThanOrEqual(penaltyCfg.severeFailLevelLossMax);
    expect(res.newLevel).toBe(32 - res.levelsDropped);
    expect(res.newXp).toBe(cumulativeXp(res.newLevel, ladder, curve));
  });

  it('severe fail at the realm floor keeps the level (never drops major realm)', () => {
    const ladder = buildLadder(realms);

    // Trúc Cơ has only one stage starting at level 10. Any severe fail there
    // must NOT push the cultivator back into Luyện Khí.
    const res = computeFailurePenalty(
      'severe_fail',
      10,
      cumulativeXp(20, ladder, curve),
      0,
      ladder,
      penaltyCfg,
      new Date(0),
      createSeededRng(1),
      curve,
    );
    expect(res.newLevel).toBe(10);
    expect(res.droppedStage).toBe(false);
    expect(getStepForLevel(res.newLevel, ladder)?.realmName).toBe('Trúc Cơ');
  });
});

describe('breakthrough rolls', () => {
  it('stops tribulation on first failed bolt', () => {
    let call = 0;
    const seq = [0.2, 0.2, 0.99, 0.1, 0.1]; // bolt 3 fails
    const rng = () => seq[call++] ?? 0;

    const res = resolveBreakthrough(
      {
        finalRate: 0.6,
        baseRate: 0.6,
        tribulationRequired: true,
        tribulationBolts: 5,
        randomTribulationChance: 0,
        tribulationBoltBaseRate: 0.8,
        severeFailChance: 0.1,
        event: null,
      },
      rng,
    );
    expect(res.triggeredTribulation).toBe(true);
    expect(res.outcome).toBe('severe_fail');
    expect(res.tribulation?.bolts).toEqual([true, true, false]);
  });

  it('matches target breakthrough rate statistically across many trials', () => {
    const rng = createSeededRng(42);
    const targetRate = 0.62;
    const trials = 50_000;
    let wins = 0;
    for (let i = 0; i < trials; i++) {
      const r = resolveBreakthrough(
        {
          finalRate: targetRate,
          baseRate: targetRate,
          tribulationRequired: false,
          tribulationBolts: 3,
          randomTribulationChance: 0,
          tribulationBoltBaseRate: 0.85,
          severeFailChance: 0.1,
          event: null,
        },
        rng,
      );
      if (r.outcome === 'success') wins++;
    }
    const observed = wins / trials;
    expect(observed).toBeGreaterThan(targetRate - 0.015);
    expect(observed).toBeLessThan(targetRate + 0.015);
  });

  it('scales protector bonus when protector realm level >= target level', () => {
    const cfg = {
      protectorBonusMin: 0.04,
      protectorBonusMax: 0.04,
      protectorHigherRealmFactor: 1.5,
    };
    expect(computeProtectorBonus(2, 5, cfg, createSeededRng(1))).toBe(0.04);
    expect(computeProtectorBonus(5, 5, cfg, createSeededRng(1))).toBe(0.06);
  });

  it('rolls random events according to chance', () => {
    const events: BreakthroughEvent[] = [
      { id: 'e1', name: 'Test', description: 'd', type: 'positive', rateModifier: 0.1 },
    ];
    expect(rollRandomEvent(events, 1, () => 0)).toEqual(events[0]);
    expect(rollRandomEvent(events, 0.15, () => 0.5)).toBeNull();
  });
});
