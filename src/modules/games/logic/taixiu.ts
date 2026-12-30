import { randomInt, type Rng } from '../../../utils/random.js';

export type TaiXiuChoice = 'tai' | 'xiu';

export interface TaiXiuResult {
  dice: [number, number, number];
  sum: number;
  isTriple: boolean;
  outcome: 'tai' | 'xiu' | 'triple';
  won: boolean;
  payout: number;
}

/**
 * 3 dice. Triple (bão) = house wins (6/216).
 * Otherwise 4..10 = xiu, 11..17 = tai. Theoretical RTP = 210/216 ≈ 97.22%.
 */
export function playTaiXiu(
  choice: TaiXiuChoice,
  bet: number,
  rng: Rng = Math.random,
): TaiXiuResult {
  const d1 = randomInt(1, 6, rng);
  const d2 = randomInt(1, 6, rng);
  const d3 = randomInt(1, 6, rng);
  const sum = d1 + d2 + d3;
  const isTriple = d1 === d2 && d2 === d3;
  const outcome: TaiXiuResult['outcome'] = isTriple ? 'triple' : sum >= 11 ? 'tai' : 'xiu';
  const won = !isTriple && outcome === choice;

  return {
    dice: [d1, d2, d3],
    sum,
    isTriple,
    outcome,
    won,
    payout: won ? bet * 2 : 0,
  };
}
