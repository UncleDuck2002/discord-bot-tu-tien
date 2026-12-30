import type { Rng } from '../../../utils/random.js';

export interface SlotSymbol {
  id: string;
  emoji: string;
  name: string;
  weight: number;
  tripleMultiplier: number;
  pairMultiplier: number;
}

// Total weight = 20. Theoretical RTP ≈ 0.9607 (96.07%).
export const SLOT_SYMBOLS: readonly SlotSymbol[] = [
  { id: 'herb', emoji: '🌿', name: 'Linh Thảo', weight: 8, tripleMultiplier: 3, pairMultiplier: 0 },
  { id: 'pill', emoji: '💊', name: 'Linh Đan', weight: 5, tripleMultiplier: 6, pairMultiplier: 1.7 },
  { id: 'sword', emoji: '🗡️', name: 'Phi Kiếm', weight: 4, tripleMultiplier: 12, pairMultiplier: 2 },
  { id: 'relic', emoji: '📿', name: 'Pháp Bảo', weight: 2, tripleMultiplier: 25, pairMultiplier: 3 },
  { id: 'dragon', emoji: '🐉', name: 'Chân Long', weight: 1, tripleMultiplier: 50, pairMultiplier: 5 },
];

const TOTAL_WEIGHT = SLOT_SYMBOLS.reduce((sum, s) => sum + s.weight, 0);

function pickWeightedSymbol(rng: Rng): SlotSymbol {
  let roll = rng() * TOTAL_WEIGHT;
  for (const sym of SLOT_SYMBOLS) {
    roll -= sym.weight;
    if (roll < 0) return sym;
  }
  return SLOT_SYMBOLS[SLOT_SYMBOLS.length - 1]!;
}

export interface SlotsResult {
  reels: [SlotSymbol, SlotSymbol, SlotSymbol];
  multiplier: number;
  payout: number;
  matchType: 'triple' | 'pair' | 'none';
}

export function playSlots(bet: number, rng: Rng = Math.random): SlotsResult {
  const a = pickWeightedSymbol(rng);
  const b = pickWeightedSymbol(rng);
  const c = pickWeightedSymbol(rng);
  const reels: [SlotSymbol, SlotSymbol, SlotSymbol] = [a, b, c];

  let multiplier = 0;
  let matchType: SlotsResult['matchType'] = 'none';

  if (a.id === b.id && b.id === c.id) {
    multiplier = a.tripleMultiplier;
    matchType = 'triple';
  } else {
    let paired: SlotSymbol | null = null;
    if (a.id === b.id || a.id === c.id) paired = a;
    else if (b.id === c.id) paired = b;

    if (paired && paired.pairMultiplier > 0) {
      multiplier = paired.pairMultiplier;
      matchType = 'pair';
    }
  }

  return {
    reels,
    multiplier,
    payout: Math.floor(bet * multiplier),
    matchType,
  };
}
