export type MultiplierMode = 'highest' | 'stack';

export interface ExclusionEntry {
  targetId: string;
  type: string; // "CHANNEL" | "ROLE"
}

export interface MultiplierEntry {
  targetId: string;
  type: string; // "CHANNEL" | "ROLE"
  multiplier: number;
}

export function isExcludedFromXp(
  channelId: string | null,
  parentChannelId: string | null,
  roleIds: readonly string[],
  exclusions: readonly ExclusionEntry[],
): boolean {
  if (exclusions.length === 0) return false;
  const channelSet = new Set<string>();
  const roleSet = new Set<string>();

  for (const e of exclusions) {
    if (e.type === 'CHANNEL') channelSet.add(e.targetId);
    else if (e.type === 'ROLE') roleSet.add(e.targetId);
  }

  if (channelId && channelSet.has(channelId)) return true;
  if (parentChannelId && channelSet.has(parentChannelId)) return true;
  return roleIds.some((rid) => roleSet.has(rid));
}

export function collectApplicableMultipliers(
  channelId: string | null,
  parentChannelId: string | null,
  roleIds: readonly string[],
  entries: readonly MultiplierEntry[],
): number[] {
  const values: number[] = [];
  const roleSet = new Set(roleIds);

  for (const entry of entries) {
    if (entry.type === 'CHANNEL') {
      if (
        (channelId && entry.targetId === channelId) ||
        (parentChannelId && entry.targetId === parentChannelId)
      ) {
        values.push(entry.multiplier);
      }
    } else if (entry.type === 'ROLE') {
      if (roleSet.has(entry.targetId)) {
        values.push(entry.multiplier);
      }
    }
  }

  return values;
}

/**
 * Combine channel & role XP multipliers:
 * - "highest": max(1, ...values)
 * - "stack": 1 + sum(m - 1), floored at 0.1
 */
export function combineMultipliers(
  values: readonly number[],
  mode: MultiplierMode,
): number {
  if (values.length === 0) return 1;

  if (mode === 'stack') {
    const bonusSum = values.reduce((acc, m) => acc + (m - 1), 0);
    return Math.max(0.1, Number((1 + bonusSum).toFixed(4)));
  }

  // "highest"
  const maxVal = Math.max(...values);
  return Math.max(0.1, maxVal);
}

/**
 * Final XP calculation applying channel/role multipliers first and active item boost last.
 */
export function computeFinalXp(
  baseAmount: number,
  combinedMultiplier: number,
  boostMultiplier: number = 1,
): number {
  const safeBoost = boostMultiplier > 0 ? boostMultiplier : 1;
  return Math.max(1, Math.round(baseAmount * combinedMultiplier * safeBoost));
}
