import { randomInt, randomFloat, pickOne, type Rng } from '../../utils/random.js';
import { cumulativeXp, getStepForLevel, xpForLevel, type LadderStep } from './ladder.js';
import { resolveXpCurve, type XpCurve } from './xpCurve.js';

export interface BreakthroughEvent {
  id: string;
  name: string;
  description: string;
  type: 'positive' | 'negative';
  rateModifier: number;
  xpRewardPct?: number;
  forceSevere?: boolean;
}

export interface RateBreakdownInput {
  baseRate: number;
  pity: number;
  pillBonus: number;
  protectorBonuses: readonly number[];
  eventModifier: number;
}

export interface RateBreakdown {
  baseRate: number;
  pity: number;
  pillBonus: number;
  protectorTotal: number;
  eventModifier: number;
  rawTotal: number;
  finalRate: number;
}

export const MIN_BREAKTHROUGH_RATE = 0.05;
export const MAX_BREAKTHROUGH_RATE = 0.95;

export function clamp(val: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, val));
}

export function computeBreakthroughRate(input: RateBreakdownInput): RateBreakdown {
  const protectorTotal = input.protectorBonuses.reduce((sum, v) => sum + v, 0);
  const rawTotal =
    input.baseRate + input.pity + input.pillBonus + protectorTotal + input.eventModifier;
  const finalRate = clamp(rawTotal, MIN_BREAKTHROUGH_RATE, MAX_BREAKTHROUGH_RATE);

  return {
    baseRate: input.baseRate,
    pity: input.pity,
    pillBonus: input.pillBonus,
    protectorTotal,
    eventModifier: input.eventModifier,
    rawTotal,
    finalRate,
  };
}

export function rollRandomEvent(
  events: readonly BreakthroughEvent[],
  chance: number,
  rng: Rng = Math.random,
): BreakthroughEvent | null {
  if (events.length === 0 || chance <= 0) return null;
  if (rng() >= chance) return null;
  return pickOne(events, rng);
}

export interface ProtectorBonusConfig {
  protectorBonusMin: number;
  protectorBonusMax: number;
  protectorHigherRealmFactor: number;
}

export function computeProtectorBonus(
  protectorLevel: number,
  targetLevel: number,
  cfg: ProtectorBonusConfig,
  rng: Rng = Math.random,
): number {
  const base = randomFloat(cfg.protectorBonusMin, cfg.protectorBonusMax, rng);
  const factor = protectorLevel >= targetLevel ? cfg.protectorHigherRealmFactor : 1;
  return Number((base * factor).toFixed(4));
}

export interface ResolveBreakthroughInput {
  finalRate: number;
  baseRate: number;
  tribulationRequired: boolean;
  tribulationBolts: number;
  randomTribulationChance: number;
  tribulationBoltBaseRate: number;
  severeFailChance: number;
  event: BreakthroughEvent | null;
}

export interface ResolveBreakthroughResult {
  outcome: 'success' | 'fail' | 'severe_fail';
  triggeredTribulation: boolean;
  tribulation?: {
    totalBolts: number;
    boltRate: number;
    bolts: boolean[]; // true = survived, false = struck down (stops at first false)
  };
}

export function resolveBreakthrough(
  input: ResolveBreakthroughInput,
  rng: Rng = Math.random,
): ResolveBreakthroughResult {
  const hasTribulation =
    input.tribulationRequired || rng() < input.randomTribulationChance;

  if (hasTribulation) {
    const totalBolts = clamp(Math.floor(input.tribulationBolts), 3, 9);
    const boltRate = clamp(
      input.tribulationBoltBaseRate + (input.finalRate - input.baseRate),
      0.5,
      0.98,
    );
    const bolts: boolean[] = [];
    for (let i = 0; i < totalBolts; i++) {
      const survived = rng() < boltRate;
      bolts.push(survived);
      if (!survived) {
        return {
          outcome: 'severe_fail',
          triggeredTribulation: true,
          tribulation: { totalBolts, boltRate, bolts },
        };
      }
    }
    return {
      outcome: 'success',
      triggeredTribulation: true,
      tribulation: { totalBolts, boltRate, bolts },
    };
  }

  // Normal breakthrough roll (no tribulation).
  if (rng() < input.finalRate) {
    return { outcome: 'success', triggeredTribulation: false };
  }

  const isSevere = Boolean(input.event?.forceSevere) || rng() < input.severeFailChance;
  return {
    outcome: isSevere ? 'severe_fail' : 'fail',
    triggeredTribulation: false,
  };
}

export interface FailurePenaltyConfig {
  breakthroughFailXpLossMin: number;
  breakthroughFailXpLossMax: number;
  injuryCooldownSec: number;
  pityStep: number;
  pityMax: number;
}

export interface FailurePenaltyResult {
  newLevel: number;
  newXp: number;
  xpLost: number;
  droppedStage: boolean;
  levelsDropped: number;
  newPity: number;
  injuredUntil: Date;
}

/**
 * Resolve the level floor after a severe failure: never below the FIRST stage
 * of the current realm, so a Trúc Cơ Sơ Kỳ cultivator can never be pushed back
 * into Luyện Khí.
 */
function resolveRealmFloor(
  ladder: readonly LadderStep[],
  currentLevel: number,
): number | null {
  const realmId = getStepForLevel(currentLevel, ladder)?.realmId;
  if (realmId === undefined) return null;

  const realmStages = ladder
    .filter((s) => s.realmId === realmId)
    .map((s) => s.level)
    .sort((a, b) => a - b);
  return realmStages[0] ?? null;
}

export function computeFailurePenalty(
  outcome: 'fail' | 'severe_fail',
  currentLevel: number,
  currentXp: number,
  currentPity: number,
  ladder: readonly LadderStep[],
  cfg: FailurePenaltyConfig & {
    severeFailLevelLossMin: number;
    severeFailLevelLossMax: number;
  },
  now: Date = new Date(),
  rng: Rng = Math.random,
  curve: XpCurve = resolveXpCurve(null),
): FailurePenaltyResult {
  const newPity = clamp(Number((currentPity + cfg.pityStep).toFixed(4)), 0, cfg.pityMax);
  const injuredUntil = new Date(now.getTime() + cfg.injuryCooldownSec * 1000);

  const currentStep = getStepForLevel(currentLevel, ladder);
  const realmFloor = currentStep ? resolveRealmFloor(ladder, currentLevel) : null;

  const minLoss = Math.max(1, Math.floor(cfg.severeFailLevelLossMin));
  const maxLoss = Math.max(minLoss, Math.floor(cfg.severeFailLevelLossMax));
  const requestedLoss = randomInt(minLoss, maxLoss, rng);

  // The floor is the start level of the current realm (stays inside the realm)
  // and, while dropping, always lands on a real stage start level.
  const canDropLevel =
    outcome === 'severe_fail' && realmFloor !== null && currentLevel > realmFloor;

  if (canDropLevel) {
    // Drop exactly the rolled number of levels, never below the realm floor.
    const newLevel = Math.max(realmFloor!, currentLevel - requestedLoss);
    const newXp = cumulativeXp(newLevel, ladder, curve);

    return {
      newLevel,
      newXp,
      xpLost: Math.max(0, currentXp - newXp),
      droppedStage: true,
      levelsDropped: currentLevel - newLevel,
      newPity,
      injuredUntil,
    };
  }

  // Normal fail (or severe fail already at the realm floor): lose % of the
  // current stage's XP without changing level.
  const floorXp = cumulativeXp(currentLevel, ladder, curve);
  const stageXp = xpForLevel(currentLevel, ladder, curve);
  const lossPct = randomFloat(cfg.breakthroughFailXpLossMin, cfg.breakthroughFailXpLossMax, rng);
  const rawLoss = Math.round(stageXp * lossPct);
  const newXp = Math.max(floorXp, currentXp - rawLoss);

  return {
    newLevel: currentLevel,
    newXp,
    xpLost: Math.max(0, currentXp - newXp),
    droppedStage: false,
    levelsDropped: 0,
    newPity,
    injuredUntil,
  };
}
