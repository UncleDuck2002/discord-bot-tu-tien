export type Rng = () => number;

export function randomInt(min: number, max: number, rng: Rng = Math.random): number {
  const lo = Math.ceil(Math.min(min, max));
  const hi = Math.floor(Math.max(min, max));
  return lo + Math.floor(rng() * (hi - lo + 1));
}

export function randomFloat(min: number, max: number, rng: Rng = Math.random): number {
  return min + rng() * (max - min);
}

export function pickOne<T>(items: readonly T[], rng: Rng = Math.random): T {
  if (items.length === 0) {
    throw new Error('Cannot pick from an empty array');
  }
  const index = Math.floor(rng() * items.length);
  return items[index]!;
}

/** Deterministic PRNG (Mulberry32) useful for tests and simulations. */
export function createSeededRng(seed: number): Rng {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
