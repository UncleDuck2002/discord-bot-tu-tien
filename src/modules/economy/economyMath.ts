import { randomFloat, type Rng } from '../../utils/random.js';

const ALL_ALIASES = new Set(['all', 'tatca', 'tấtcả', 'het', 'hết', 'toanbo', 'toànbộ']);

/**
 * Parse a positive integer amount or an "all" alias against maxAvailable.
 * Returns null if invalid or when maxAvailable <= 0 for an "all" request.
 */
export function parseAmountOrAll(raw: string, maxAvailable: number): number | null {
  const normalized = raw.trim().toLowerCase().replace(/\s+/g, '');
  if (!normalized) return null;

  if (ALL_ALIASES.has(normalized)) {
    const safeMax = Math.floor(maxAvailable);
    return safeMax > 0 ? safeMax : null;
  }

  // Strip optional thousand separators (comma or dot) before checking digits.
  const digitsOnly = normalized.replace(/[.,_]/g, '');
  if (!/^\d+$/.test(digitsOnly)) return null;

  const value = Number.parseInt(digitsOnly, 10);
  if (!Number.isSafeInteger(value) || value <= 0) return null;
  return value;
}

export interface StreakClaimInput {
  lastClaimAt: Date | null;
  currentStreak: number;
  now: Date;
  cycleSec: number;
  graceSec: number;
  baseAmount: number;
  streakBonus: number;
  streakMax: number;
}

export type StreakClaimResult =
  | { ok: false; nextAvailableAt: Date }
  | { ok: true; newStreak: number; reward: number; streakBroken: boolean };

export function computeStreakClaim(input: StreakClaimInput): StreakClaimResult {
  const nowMs = input.now.getTime();
  const cycleMs = input.cycleSec * 1000;
  const graceMs = input.graceSec * 1000;

  if (input.lastClaimAt) {
    const elapsed = nowMs - input.lastClaimAt.getTime();
    if (elapsed < cycleMs) {
      return {
        ok: false,
        nextAvailableAt: new Date(input.lastClaimAt.getTime() + cycleMs),
      };
    }

    const streakBroken = elapsed > graceMs;
    const newStreak = streakBroken ? 1 : Math.max(0, input.currentStreak) + 1;
    const bonusSteps = Math.min(Math.max(0, newStreak - 1), Math.max(0, input.streakMax));
    const reward = Math.max(0, input.baseAmount + bonusSteps * input.streakBonus);
    return { ok: true, newStreak, reward, streakBroken };
  }

  return {
    ok: true,
    newStreak: 1,
    reward: Math.max(0, input.baseAmount),
    streakBroken: false,
  };
}

export interface RobConfig {
  robSuccessRate: number;
  robStealMinPct: number;
  robStealMaxPct: number;
  robFailPenaltyMinPct: number;
  robFailPenaltyMaxPct: number;
  robRealmStep: number;
  robSecludedMultiplier: number;
}

export interface RobOutcomeInput {
  robberWallet: number;
  targetWallet: number;
  robberRealmOrder: number;
  targetRealmOrder: number;
  targetSecluded: boolean;
  targetLocked: boolean;
  cfg: RobConfig;
  rng?: Rng;
}

export interface RobOutcomeResult {
  outcome: 'blocked_lock' | 'success' | 'fail';
  effectiveRate: number;
  amount: number;
}

function clamp(val: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, val));
}

export function computeRobOutcome(input: RobOutcomeInput): RobOutcomeResult {
  if (input.targetLocked) {
    return { outcome: 'blocked_lock', effectiveRate: 0, amount: 0 };
  }

  const rng = input.rng ?? Math.random;
  const realmDiff = input.robberRealmOrder - input.targetRealmOrder;
  const baseRate = clamp(input.cfg.robSuccessRate + input.cfg.robRealmStep * realmDiff, 0.1, 0.7);
  const effectiveRate = input.targetSecluded
    ? clamp(baseRate * input.cfg.robSecludedMultiplier, 0.03, 0.7)
    : baseRate;

  if (rng() < effectiveRate) {
    const pct = randomFloat(input.cfg.robStealMinPct, input.cfg.robStealMaxPct, rng);
    const stolen = Math.max(1, Math.min(input.targetWallet, Math.round(input.targetWallet * pct)));
    return { outcome: 'success', effectiveRate, amount: stolen };
  }

  const pct = randomFloat(input.cfg.robFailPenaltyMinPct, input.cfg.robFailPenaltyMaxPct, rng);
  const penalty =
    input.robberWallet > 0
      ? Math.max(1, Math.min(input.robberWallet, Math.round(input.robberWallet * pct)))
      : 0;
  return { outcome: 'fail', effectiveRate, amount: penalty };
}
