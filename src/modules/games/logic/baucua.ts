import { pickOne, type Rng } from '../../../utils/random.js';

export type BauCuaFace = 'bau' | 'cua' | 'tom' | 'ca' | 'ga' | 'nai';

export interface BauCuaMeta {
  id: BauCuaFace;
  label: string;
  emoji: string;
}

export const BAU_CUA_FACES: readonly BauCuaMeta[] = [
  { id: 'bau', label: 'Bầu', emoji: '🎃' },
  { id: 'cua', label: 'Cua', emoji: '🦀' },
  { id: 'tom', label: 'Tôm', emoji: '🦐' },
  { id: 'ca', label: 'Cá', emoji: '🐟' },
  { id: 'ga', label: 'Gà', emoji: '🐓' },
  { id: 'nai', label: 'Nai', emoji: '🦌' },
];

const ALIAS_MAP: Record<string, BauCuaFace> = {
  bau: 'bau',
  bầu: 'bau',
  cua: 'cua',
  tom: 'tom',
  tôm: 'tom',
  ca: 'ca',
  cá: 'ca',
  ga: 'ga',
  gà: 'ga',
  nai: 'nai',
};

export function parseBauCuaFaces(raw: string): BauCuaFace[] | null {
  const parts = raw
    .trim()
    .toLowerCase()
    .split(/[\s,|]+/)
    .filter(Boolean);
  if (parts.length === 0 || parts.length > 6) return null;

  const unique = new Set<BauCuaFace>();
  for (const part of parts) {
    const face = ALIAS_MAP[part];
    if (!face) return null;
    unique.add(face);
  }
  return Array.from(unique);
}

export interface BauCuaResult {
  dice: [BauCuaFace, BauCuaFace, BauCuaFace];
  hits: Array<{ face: BauCuaFace; count: number; payout: number }>;
  totalBet: number;
  totalPayout: number;
}

/**
 * Payout per face: 0 matches -> 0, 1 match -> 2x, 2 matches -> 3x, 3 matches -> 13x.
 * Expected return per face: (75*2 + 15*3 + 1*13) / 216 = 208/216 ≈ 96.30%.
 */
export function playBauCua(
  selectedFaces: readonly BauCuaFace[],
  betPerFace: number,
  rng: Rng = Math.random,
): BauCuaResult {
  const faceIds = BAU_CUA_FACES.map((f) => f.id);
  const dice: [BauCuaFace, BauCuaFace, BauCuaFace] = [
    pickOne(faceIds, rng),
    pickOne(faceIds, rng),
    pickOne(faceIds, rng),
  ];

  let totalPayout = 0;
  const hits = selectedFaces.map((face) => {
    const count = dice.filter((d) => d === face).length;
    const mult = count === 0 ? 0 : count === 1 ? 2 : count === 2 ? 3 : 13;
    const payout = betPerFace * mult;
    totalPayout += payout;
    return { face, count, payout };
  });

  return {
    dice,
    hits,
    totalBet: betPerFace * selectedFaces.length,
    totalPayout,
  };
}
