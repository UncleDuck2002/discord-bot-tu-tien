import type { Rng } from '../../../utils/random.js';

export type CoinSide = 'am' | 'duong';

export interface CoinflipResult {
  choice: CoinSide;
  landed: CoinSide;
  won: boolean;
  payout: number;
}

/** Win probability = 0.48 with 2x gross payout -> theoretical RTP = 96.0%. */
export const COINFLIP_WIN_RATE = 0.48;

export function playCoinflip(
  choice: CoinSide,
  bet: number,
  rng: Rng = Math.random,
): CoinflipResult {
  const won = rng() < COINFLIP_WIN_RATE;
  const landed: CoinSide = won ? choice : choice === 'am' ? 'duong' : 'am';
  return {
    choice,
    landed,
    won,
    payout: won ? bet * 2 : 0,
  };
}
