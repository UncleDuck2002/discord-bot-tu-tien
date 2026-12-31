import { totalXpForLevel, resolveXpCurve, xpForSingleLevel, type XpCurve } from './xpCurve.js';

export interface RealmInput {
  id: number;
  name: string;
  order: number;
  roleId: string | null;
  xpMultiplier: number;
  baseBreakthroughRate: number;
  breakthroughCost: number;
  tribulationRequired: boolean;
  tribulationBolts: number;
  stages?: Array<{ stageIndex: number; name: string; startLevel: number; roleId: string | null }>;
}

export interface LadderStep {
  level: number; // global level at which this sub-stage begins
  realmId: number;
  realmName: string;
  realmOrder: number;
  realmRoleId: string | null;
  stageIndex: number; // 0-based order within the realm
  stageName: string;
  stageRoleId: string | null;
  startLevel: number;
  nextStartLevel: number | null; // level at which the next sub-stage begins
  isFirstStageOfRealm: boolean;
  isLastStageOfRealm: boolean;
  xpMultiplier: number;
}

export interface RealmLevelRange {
  realm: RealmInput;
  minLevel: number;
  maxLevel: number | null; // start of the next realm minus 1, or null for the last realm
}

/**
 * Build the global level ladder from realms whose sub-stages carry explicit
 * start levels. Levels between two sub-stages belong to the earlier stage, so
 * a gap (e.g. Sơ Kỳ:10 → Trung Kỳ:14) simply means Trung Kỳ begins at level 14.
 */
export function buildLadder(realms: readonly RealmInput[]): LadderStep[] {
  const sorted = realms
    .map(r=>({...r,stages:r.stages?.slice().sort((a,b)=>a.stageIndex-b.stageIndex)}))
    .sort((a, b) => a.order - b.order)
    .filter((r) => (r.stages ?? []).length > 0);

  const steps: LadderStep[] = [];

  for (let ri = 0; ri < sorted.length; ri++) {
    const realm = sorted[ri]!;
    const stages = realm.stages ?? [];

    for (let si = 0; si < stages.length; si++) {
      const stage = stages[si]!;
      const nextStage = stages[si + 1];
      const nextRealm = sorted[ri + 1];
      const nextRealmFirstStage = nextRealm?.stages?.[0];

      // The stage ends where the next sub-stage (or the next realm's first
      // sub-stage) begins. The final stage of the final realm has no end.
      const nextStartLevel =
        nextStage?.startLevel ??
        (nextRealmFirstStage && nextRealmFirstStage.startLevel > stage.startLevel
          ? nextRealmFirstStage.startLevel
          : null);

      steps.push({
        level: stage.startLevel,
        realmId: realm.id,
        realmName: realm.name,
        realmOrder: realm.order,
        realmRoleId: realm.roleId,
        stageIndex: si,
        stageName: stage.name,
        stageRoleId: stage.roleId,
        startLevel: stage.startLevel,
        nextStartLevel,
        isFirstStageOfRealm: si === 0,
        isLastStageOfRealm: si === stages.length - 1,
        xpMultiplier: realm.xpMultiplier > 0 ? realm.xpMultiplier : 1,
      });
    }
  }

  // Guard against duplicate start levels from misconfigured data.
  const seen = new Set<number>();
  for (const step of steps) {
    if (seen.has(step.level)) {
      throw new Error(`Duplicate realm stage start level: ${step.level}`);
    }
    seen.add(step.level);
  }

  return steps.sort((a, b) => a.level - b.level);
}

export function getRealmLevelRanges(realms: readonly RealmInput[]): RealmLevelRange[] {
  const sorted = realms
    .slice()
    .sort((a, b) => a.order - b.order)
    .filter((r) => (r.stages ?? []).length > 0);

  return sorted.map((realm, idx) => {
    const stages = (realm.stages ?? []).slice().sort((a, b) => a.stageIndex - b.stageIndex);
    const minLevel = Math.min(...stages.map((s) => s.startLevel));
    const nextRealm = sorted[idx + 1];
    const nextFirst = nextRealm?.stages?.[0];
    const maxLevel = nextFirst ? nextFirst.startLevel - 1 : null;
    return { realm, minLevel, maxLevel };
  });
}

/**
 * XP required to advance from (level - 1) to level.
 * Uses the configured polynomial XP curve (MEE6 by default) multiplied by the
 * realm's xpMultiplier of the level being entered.
 */
export function xpForLevel(
  level: number,
  ladder: readonly LadderStep[],
  curve: XpCurve = resolveXpCurve(null),
): number {
  if (level <= 0) return 0;
  const base = xpForSingleLevel(curve, level);
  const step = ladder.length > 0 ? findStepForLevel(level, ladder) : null;
  const mult = step ? step.xpMultiplier : 1;
  return Math.max(1, Math.round(base * mult));
}

/** Total cumulative XP required to reach `level` starting from level 0. */
export function cumulativeXp(
  level: number,
  ladder: readonly LadderStep[],
  curve: XpCurve = resolveXpCurve(null),
): number {
  if (level <= 0) return 0;
  if (!ladder.length) return totalXpForLevel(curve, level);
  let total = 0;
  for (let l = 1; l <= level; l++) {
    total += xpForLevel(l, ladder, curve);
  }
  return total;
}

export interface AdvanceResult {
  newLevel: number;
  cappedXp: number;
  bottlenecked: boolean;
  stageUps: number[];
}

/** Stage whose range contains `level`; null before the first stage or an empty ladder. */
function findStepForLevel(level: number, ladder: readonly LadderStep[]): LadderStep | null {
  if (ladder.length === 0 || level < 0) return null;
  let current: LadderStep | null = null;
  for (const step of ladder) {
    if (step.level <= level) {
      current = step;
    } else {
      break;
    }
  }
  return current;
}

/** Whether a later major realm exists after the given stage. */
function hasLaterRealm(step: LadderStep, ladder: readonly LadderStep[]): boolean {
  return ladder.some((s) => s.realmOrder > step.realmOrder);
}

/**
 * Resolve automatic level progression from total XP and current saved level.
 *
 * Levels increase continuously (1, 2, 3, …) like any standard XP bot; the
 * realm stage is derived from the level (e.g. level 16 → Trúc Cơ Trung Kỳ).
 *
 * - Empty ladder: classic uncapped numeric leveling.
 * - Reaching the last sub-stage of a realm (when a later realm exists) stops
 *   progression: the level holds and XP is NEVER discarded — the surplus is
 *   spent automatically right after a successful breakthrough.
 * - The final stage of the final realm keeps leveling forever for the leaderboard.
 */
export function resolveAdvance(
  totalXp: number,
  currentLevel: number,
  ladder: readonly LadderStep[],
  curve: XpCurve = resolveXpCurve(null),
): AdvanceResult {
  const safeXp = Math.max(0, Math.floor(totalXp));
  let level = Math.max(0, Math.floor(currentLevel));
  const stageUps: number[] = [];

  if (ladder.length === 0) {
    while (stageUps.length < 100_000 && safeXp >= cumulativeXp(level + 1, ladder, curve)) {
      level++;
      stageUps.push(level);
    }
    return { newLevel: level, cappedXp: safeXp, bottlenecked: false, stageUps };
  }

  const stageStartLevels = new Set(ladder.map((s) => s.level));
  let bottlenecked = false;

  let threshold = cumulativeXp(level, ladder, curve);
  // Guard against pathological ladders; a valid ladder has <= MAX_LEVEL stages.
  for (let guard = 0; guard < 100_000; guard++) {
    threshold += xpForLevel(level + 1, ladder, curve);
    if (safeXp < threshold) break;

    const currentStep = findStepForLevel(level, ladder);
    if (
      currentStep &&
      currentStep.isLastStageOfRealm &&
      currentStep.nextStartLevel === level + 1 &&
      hasLaterRealm(currentStep, ladder)
    ) {
      // Bottleneck: hold the level, keep ALL accumulated XP (no data loss).
      bottlenecked = true;
      break;
    }

    level++;
    if (stageStartLevels.has(level)) {
      stageUps.push(level);
    }
  }

  return { newLevel: level, cappedXp: safeXp, bottlenecked, stageUps };
}

/** Stage whose range contains `level`, or the closest stage at/below it. */
export function getStepForLevel(
  level: number,
  ladder: readonly LadderStep[],
): LadderStep | null {
  return findStepForLevel(level, ladder);
}

export function describeLevel(level: number, ladder: readonly LadderStep[]): string {
  if (ladder.length === 0) {
    return `Level ${Math.max(0, level)}`;
  }

  const step = getStepForLevel(level, ladder);
  if (!step) return 'Phàm Nhân';
  return `${step.realmName} ${step.stageName}`;
}
