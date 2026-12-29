import { describe, expect, it } from 'vitest';
import {
  computeBreakthroughRate,
  computeFailurePenalty,
  computeProtectorBonus,
  resolveBreakthrough,
  rollRandomEvent,
  type BreakthroughEvent,
} from '../src/modules/cultivation/breakthrough.js';
import { buildLadder, cumulativeXp, type RealmInput } from '../src/modules/cultivation/ladder.js';
import { createSeededRng } from '../src/utils/random.js';

const realms: RealmInput[] = [
  {
    id: 1,
    name: 'Luyện Khí',
    order: 1,
    roleId: null,
    subStageCount: 3,
    subStageNames: null,
    xpMultiplier: 1,
    baseBreakthroughRate: 0.7,
    breakthroughCost: 0,
    tribulationRequired: false,
    tribulationBolts: 3,
  },
  {
    id: 2,
    name: 'Trúc Cơ',
    order: 2,
    roleId: null,
    subStageCount: 1, // Single stage realm to verify severe fail never drops major realm
    subStageNames: null,
    xpMultiplier: 1,
    baseBreakthroughRate: 0.5,
    breakthroughCost: 0,
    tribulationRequired: false,
    tribulationBolts: 3,
  },
  {
    id: 3,
    name: 'Kim Đan',
    order: 3,
    roleId: null,
    subStageCount: 4,
    subStageNames: null,
    xpMultiplier: 1,
    baseBreakthroughRate: 0.4,
    breakthroughCost: 0,
    tribulationRequired: true,
    tribulationBolts: 5,
  },
];

const penaltyCfg = {
  breakthroughFailXpLossMin: 0.1,
  breakthroughFailXpLossMax: 0.3,
  injuryCooldownSec: 3600,
  pityStep: 0.05,
  pityMax: 0.25,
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

  it('normal fail loses XP without dropping stage; severe fail drops 1 sub-stage only within same realm', () => {
    const ladder = buildLadder(realms);
    const level3Floor = cumulativeXp(3, ladder);
    const level4Threshold = cumulativeXp(4, ladder);

    // Normal fail at level 3
    const normal = computeFailurePenalty(
      'fail',
      3,
      level4Threshold,
      0.05,
      ladder,
      penaltyCfg,
      new Date(0),
      createSeededRng(1),
    );
    expect(normal.newLevel).toBe(3);
    expect(normal.droppedStage).toBe(false);
    expect(normal.newXp).toBeGreaterThanOrEqual(level3Floor);
    expect(normal.newXp).toBeLessThan(level4Threshold);
    expect(normal.newPity).toBe(0.1);

    // Severe fail at level 3 (inside 3-stage Luyện Khí) drops to level 2
    const severe = computeFailurePenalty(
      'severe_fail',
      3,
      level4Threshold,
      0.24,
      ladder,
      penaltyCfg,
      new Date(0),
      createSeededRng(1),
    );
    expect(severe.newLevel).toBe(2);
    expect(severe.droppedStage).toBe(true);
    expect(severe.newXp).toBe(cumulativeXp(2, ladder));
    expect(severe.newPity).toBe(0.25); // clamped at pityMax

    // Severe fail at level 4 (1-stage Trúc Cơ realm) must NEVER drop into Luyện Khí
    const singleStageRealm = computeFailurePenalty(
      'severe_fail',
      4,
      cumulativeXp(5, ladder),
      0,
      ladder,
      penaltyCfg,
      new Date(0),
      createSeededRng(1),
    );
    expect(singleStageRealm.newLevel).toBe(4);
    expect(singleStageRealm.droppedStage).toBe(false);
  });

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
