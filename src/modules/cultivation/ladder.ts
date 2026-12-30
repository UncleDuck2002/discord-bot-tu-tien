import { resolveXpCurve, xpForSingleLevel, type XpCurve } from './xpCurve.js';

export interface RealmInput {
  id: number;
  name: string;
  order: number;
  roleId: string | null;
  subStageCount: number;
  subStageNames: string | null; // JSON array string
  xpMultiplier: number;
  baseBreakthroughRate: number;
  breakthroughCost: number;
  tribulationRequired: boolean;
  tribulationBolts: number;
  stageRoles?: Array<{ stageIndex: number; roleId: string }>;
}

export interface LadderStep {
  level: number; // 1-based global level
  realmId: number;
  realmName: string;
  realmOrder: number;
  realmRoleId: string | null;
  stageIndex: number; // 0-based
  stageName: string;
  stageRoleId: string | null;
  isFirstStageOfRealm: boolean;
  isLastStageOfRealm: boolean;
  xpMultiplier: number;
}

export interface RealmLevelRange {
  realm: RealmInput;
  minLevel: number;
  maxLevel: number;
}

const DEFAULT_FOUR_STAGE_NAMES = ['Sơ Kỳ', 'Trung Kỳ', 'Hậu Kỳ', 'Đại Viên Mãn'] as const;

export function parseSubStageNames(
  subStageCount: number,
  rawJson: string | null,
): string[] {
  const count = Math.max(1, Math.floor(subStageCount));
  if (rawJson) {
    try {
      const parsed: unknown = JSON.parse(rawJson);
      if (
        Array.isArray(parsed) &&
        parsed.length >= count &&
        parsed.every((item) => typeof item === 'string' && item.trim().length > 0)
      ) {
        return parsed.slice(0, count).map((s) => s.trim());
      }
    } catch {
      // Fallback to defaults if stored JSON is malformed.
    }
  }

  if (count === 4) {
    return [...DEFAULT_FOUR_STAGE_NAMES];
  }
  return Array.from({ length: count }, (_, idx) => `Tầng ${idx + 1}`);
}

export function buildLadder(realms: readonly RealmInput[]): LadderStep[] {
  const sorted = realms.slice().sort((a, b) => a.order - b.order);
  const steps: LadderStep[] = [];

  for (const realm of sorted) {
    const count = Math.max(1, Math.floor(realm.subStageCount));
    const names = parseSubStageNames(count, realm.subStageNames);
    const stageRoleMap = new Map<number, string>();
    for (const sr of realm.stageRoles ?? []) {
      stageRoleMap.set(sr.stageIndex, sr.roleId);
    }

    for (let i = 0; i < count; i++) {
      steps.push({
        level: steps.length + 1,
        realmId: realm.id,
        realmName: realm.name,
        realmOrder: realm.order,
        realmRoleId: realm.roleId,
        stageIndex: i,
        stageName: names[i] ?? `Tầng ${i + 1}`,
        stageRoleId: stageRoleMap.get(i) ?? null,
        isFirstStageOfRealm: i === 0,
        isLastStageOfRealm: i === count - 1,
        xpMultiplier: realm.xpMultiplier > 0 ? realm.xpMultiplier : 1,
      });
    }
  }

  return steps;
}

export function getRealmLevelRanges(realms: readonly RealmInput[]): RealmLevelRange[] {
  const sorted = realms.slice().sort((a, b) => a.order - b.order);
  const ranges: RealmLevelRange[] = [];
  let cursor = 1;
  for (const realm of sorted) {
    const count = Math.max(1, Math.floor(realm.subStageCount));
    ranges.push({
      realm,
      minLevel: cursor,
      maxLevel: cursor + count - 1,
    });
    cursor += count;
  }
  return ranges;
}

/**
 * XP required to advance from (level - 1) to level.
 * Uses the configured polynomial XP curve (Lurkr by default) multiplied by the
 * realm's xpMultiplier (1 if ladder is empty or level is out of bounds).
 */
export function xpForLevel(
  level: number,
  ladder: readonly LadderStep[],
  curve: XpCurve = resolveXpCurve(null),
): number {
  if (level <= 0) return 0;
  const base = xpForSingleLevel(curve, level);
  const step = ladder[level - 1];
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

/**
 * Resolve automatic level progression from total XP and current saved level.
 * - Empty ladder: classic uncapped numeric leveling.
 * - Level 0 (Phàm Nhân): automatically enters level 1 once XP suffices.
 * - Within the same realm: advances automatically.
 * - At the last stage of a realm with a next realm: bottlenecks and caps XP at the next threshold.
 * - At the final stage of the final realm: stops leveling but does NOT cap XP (for leaderboard).
 * - Saved level exceeding ladder length (e.g., admin deleted a realm): clamped to max ladder level.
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
    // Classic uncapped leveling when no realms are configured yet.
    while (safeXp >= cumulativeXp(level + 1, ladder, curve)) {
      level++;
      stageUps.push(level);
    }
    return { newLevel: level, cappedXp: safeXp, bottlenecked: false, stageUps };
  }

  // Clamp if saved level exceeds current ladder length (e.g. realm deleted by admin).
  if (level > ladder.length) {
    level = ladder.length;
  }

  let xp = safeXp;
  let bottlenecked = false;

  while (true) {
    const currentStep = level > 0 ? ladder[level - 1] : undefined;
    const nextStep = ladder[level]; // level + 1

    if (!nextStep) {
      // Reached the final stage of the final realm — keep accumulating XP for ranking.
      break;
    }

    const threshold = cumulativeXp(level + 1, ladder, curve);
    const needsBreakthrough = Boolean(currentStep && currentStep.isLastStageOfRealm);

    if (needsBreakthrough) {
      if (xp >= threshold) {
        xp = threshold;
        bottlenecked = true;
      }
      break;
    }

    if (xp >= threshold) {
      level++;
      stageUps.push(level);
    } else {
      break;
    }
  }

  return { newLevel: level, cappedXp: xp, bottlenecked, stageUps };
}

export function getStepForLevel(
  level: number,
  ladder: readonly LadderStep[],
): LadderStep | null {
  if (level <= 0 || level > ladder.length) return null;
  return ladder[level - 1] ?? null;
}

export function describeLevel(level: number, ladder: readonly LadderStep[]): string {
  if (level <= 0) {
    return ladder.length > 0 ? 'Phàm Nhân' : 'Level 0';
  }
  const step = ladder[level - 1];
  if (!step) {
    return `Level ${level}`;
  }
  return `${step.realmName} ${step.stageName}`;
}
