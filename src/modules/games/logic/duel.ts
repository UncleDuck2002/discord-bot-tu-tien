import type { Rng } from '../../../utils/random.js';

export type DuelMove = 'kiem' | 'an' | 'phu';

export const DUEL_MOVES: Record<DuelMove, { label: string; emoji: string }> = {
  kiem: { label: 'Kiếm', emoji: '🗡️' },
  an: { label: 'Ấn', emoji: '🛡️' },
  phu: { label: 'Phù', emoji: '📜' },
};

export interface DuelResult {
  winner: 'a' | 'b' | 'draw';
  realmAdvantageTriggered: boolean;
}

/**
 * Rock-paper-scissors with cultivation flavor:
 * kiem (scissors) > phu (paper), an (rock) > kiem (scissors), phu (paper) > an (rock).
 * On draw, higher realm order gets a slight pressure edge: min(0.3, 0.1 * realmDiff).
 */
export function resolveDuel(
  moveA: DuelMove,
  moveB: DuelMove,
  realmOrderA: number,
  realmOrderB: number,
  rng: Rng = Math.random,
): DuelResult {
  if (moveA !== moveB) {
    const aWins =
      (moveA === 'kiem' && moveB === 'phu') ||
      (moveA === 'an' && moveB === 'kiem') ||
      (moveA === 'phu' && moveB === 'an');
    return { winner: aWins ? 'a' : 'b', realmAdvantageTriggered: false };
  }

  const diff = Math.abs(realmOrderA - realmOrderB);
  if (diff > 0) {
    const edgeChance = Math.min(0.3, 0.1 * diff);
    if (rng() < edgeChance) {
      return {
        winner: realmOrderA > realmOrderB ? 'a' : 'b',
        realmAdvantageTriggered: true,
      };
    }
  }

  return { winner: 'draw', realmAdvantageTriggered: false };
}
