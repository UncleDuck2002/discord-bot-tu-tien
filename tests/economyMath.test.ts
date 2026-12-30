import { describe, expect, it } from 'vitest';
import {
  computeRobOutcome,
  computeStreakClaim,
  parseAmountOrAll,
} from '../src/modules/economy/economyMath.js';
import { createSeededRng } from '../src/utils/random.js';

describe('economyMath', () => {
  it('parses numeric amounts and all aliases', () => {
    expect(parseAmountOrAll('500', 1000)).toBe(500);
    expect(parseAmountOrAll('1,200', 2000)).toBe(1200);
    expect(parseAmountOrAll('all', 750)).toBe(750);
    expect(parseAmountOrAll('tatca', 300)).toBe(300);
    expect(parseAmountOrAll('hết', 50)).toBe(50);
    expect(parseAmountOrAll('all', 0)).toBeNull();
    expect(parseAmountOrAll('-10', 100)).toBeNull();
    expect(parseAmountOrAll('0', 100)).toBeNull();
    expect(parseAmountOrAll('abc', 100)).toBeNull();
  });

  it('computes daily streak claim, cooldown, cap, and reset', () => {
    const base = new Date('2026-06-01T00:00:00Z');
    const first = computeStreakClaim({
      lastClaimAt: null,
      currentStreak: 0,
      now: base,
      cycleSec: 86400,
      graceSec: 172800,
      baseAmount: 100,
      streakBonus: 20,
      streakMax: 5,
    });
    expect(first).toEqual({ ok: true, newStreak: 1, reward: 100, streakBroken: false });

    const tooSoon = computeStreakClaim({
      lastClaimAt: base,
      currentStreak: 1,
      now: new Date(base.getTime() + 3600_000),
      cycleSec: 86400,
      graceSec: 172800,
      baseAmount: 100,
      streakBonus: 20,
      streakMax: 5,
    });
    expect(tooSoon.ok).toBe(false);

    const nextDay = computeStreakClaim({
      lastClaimAt: base,
      currentStreak: 6,
      now: new Date(base.getTime() + 86400_000 + 1000),
      cycleSec: 86400,
      graceSec: 172800,
      baseAmount: 100,
      streakBonus: 20,
      streakMax: 5,
    });
    expect(nextDay).toEqual({ ok: true, newStreak: 7, reward: 200, streakBroken: false });

    const broken = computeStreakClaim({
      lastClaimAt: base,
      currentStreak: 6,
      now: new Date(base.getTime() + 172800_000 + 1000),
      cycleSec: 86400,
      graceSec: 172800,
      baseAmount: 100,
      streakBonus: 20,
      streakMax: 5,
    });
    expect(broken).toEqual({ ok: true, newStreak: 1, reward: 100, streakBroken: true });
  });

  it('computes rob outcomes respecting wallet lock, realm difference, and seclusion', () => {
    const cfg = {
      robSuccessRate: 0.4,
      robStealMinPct: 0.1,
      robStealMaxPct: 0.3,
      robFailPenaltyMinPct: 0.1,
      robFailPenaltyMaxPct: 0.2,
      robRealmStep: 0.05,
      robSecludedMultiplier: 0.3,
    };

    const locked = computeRobOutcome({
      robberWallet: 500,
      targetWallet: 1000,
      robberRealmOrder: 5,
      targetRealmOrder: 1,
      targetSecluded: false,
      targetLocked: true,
      cfg,
    });
    expect(locked.outcome).toBe('blocked_lock');

    const higher = computeRobOutcome({
      robberWallet: 500,
      targetWallet: 1000,
      robberRealmOrder: 5,
      targetRealmOrder: 1,
      targetSecluded: false,
      targetLocked: false,
      cfg,
      rng: () => 0.59, // baseRate = 0.4 + 0.2 = 0.6 -> succeeds
    });
    expect(higher.outcome).toBe('success');
    expect(higher.effectiveRate).toBeCloseTo(0.6);
    expect(higher.amount).toBeGreaterThanOrEqual(100);
    expect(higher.amount).toBeLessThanOrEqual(300);

    const secluded = computeRobOutcome({
      robberWallet: 500,
      targetWallet: 1000,
      robberRealmOrder: 1,
      targetRealmOrder: 1,
      targetSecluded: true,
      targetLocked: false,
      cfg,
      rng: () => 0.2, // effectiveRate = 0.4 * 0.3 = 0.12 -> fails
    });
    expect(secluded.outcome).toBe('fail');
    expect(secluded.effectiveRate).toBeCloseTo(0.12);
    expect(secluded.amount).toBeGreaterThanOrEqual(50);
    expect(secluded.amount).toBeLessThanOrEqual(100);

    // Ensure RNG-driven outcome rates match expected probability.
    const rng = createSeededRng(7);
    let wins = 0;
    const trials = 20_000;
    for (let i = 0; i < trials; i++) {
      const r = computeRobOutcome({
        robberWallet: 500,
        targetWallet: 1000,
        robberRealmOrder: 2,
        targetRealmOrder: 2,
        targetSecluded: false,
        targetLocked: false,
        cfg,
        rng,
      });
      if (r.outcome === 'success') wins++;
    }
    expect(wins / trials).toBeGreaterThan(0.38);
    expect(wins / trials).toBeLessThan(0.42);
  });
});
