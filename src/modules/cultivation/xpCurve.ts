/** Coefficients of the XP cost from current level n to n + 1. */
export type XpCurve = readonly number[];

export const XP_CURVE_PRESETS = {
  /** Lurkr default: 50n² − 100n + 150 */
  lurkr: [150, -100, 50],
  /** Amari: 20n² − 40n + 55 */
  amari: [55, -40, 20],
  mee6: [100, 50, 5],
  linear: [2000, 0],
  squared: [100, 200], // 100(n+1)² − 100n²
} as const satisfies Record<string, number[]>;

export type XpCurvePresetName = keyof typeof XP_CURVE_PRESETS;

export const XP_CURVE_PRESET_LABELS: Record<XpCurvePresetName, string> = {
  lurkr: 'Lurkr',
  amari: 'Amari',
  mee6: 'MEE6',
  linear: 'Linear',
  squared: 'Level Squared',
};

export const DEFAULT_XP_CURVE_PRESET: XpCurvePresetName = 'mee6';

export const MIN_XP_CURVE_COEFFICIENTS = 2;
export const MAX_XP_CURVE_COEFFICIENTS = 5;

/** Once all forward differences are nonnegative, every later cost stays positive. */
export function parseCustomCurve(value: string): XpCurve | null {
  if (!/^custom:-?\d{1,7}(,-?\d{1,7}){1,4}$/.test(value)) return null;
  const curve = value.slice(7).split(',').map(Number);
  const differences = curve.map((_, n) =>
    curve.reduceRight((sum, c) => sum * BigInt(n) + BigInt(c), 0n),
  );
  for (let k = 1; k < curve.length; k++) {
    for (let j = curve.length - 1; j >= k; j--)
      differences[j] = differences[j]! - differences[j - 1]!;
  }
  for (let n = 0; n <= 1000; n++) {
    if (differences[0]! <= 0n) return null;
    if (differences.every((d) => d >= 0n)) return curve;
    for (let i = 0; i < differences.length - 1; i++)
      differences[i] = differences[i]! + differences[i + 1]!;
  }
  return null;
}

/** Resolve a stored preset name into its coefficients, falling back to the default preset. */
export function resolveXpCurve(presetName: string | null | undefined): XpCurve {
  if (presetName && Object.hasOwn(XP_CURVE_PRESETS, presetName)) {
    return XP_CURVE_PRESETS[presetName as XpCurvePresetName];
  }
  return parseCustomCurve(presetName ?? '') ?? XP_CURVE_PRESETS[DEFAULT_XP_CURVE_PRESET];
}

/** Identify which preset a curve matches, or `"custom"` when it matches none. */
export function detectPreset(coefficients: XpCurve): XpCurvePresetName | 'custom' {
  for (const [name, preset] of Object.entries(XP_CURVE_PRESETS)) {
    if (coefficients.length !== preset.length) continue;
    if (coefficients.every((coeff, i) => Math.abs(coeff - preset[i]!) < 0.0001)) {
      return name as XpCurvePresetName;
    }
  }
  return 'custom';
}

/**
 * Total cumulative XP required to reach `level` (level 0 requires 0 XP).
 */
export function totalXpForLevel(curve: XpCurve, level: number): number {
  if (level <= 0) return 0;
  // Sum n^k for n = 0 ... level - 1.
  const n = level - 1;
  const triangular = (n * level) / 2;
  const sums = [
    level,
    triangular,
    (triangular * (2 * n + 1)) / 3,
    triangular ** 2,
    (triangular * (2 * n + 1) * (3 * n * n + 3 * n - 1)) / 15,
  ];
  return Math.round(curve.reduce((sum, c, i) => sum + c * sums[i]!, 0));
}

export function xpForSingleLevel(curve: XpCurve, level: number): number {
  if (level <= 0) return 0;
  return Math.max(1, Math.round(curve.reduceRight((sum, c) => sum * (level - 1) + c, 0)));
}

const POWERS = ['', 'n', 'n²', 'n³', 'n⁴'] as const;

/** Render the curve as a human readable formula, e.g. `50n² − 100n + 150`. */
export function describeXpCurve(curve: XpCurve): string {
  let isRounded = false;
  let formula = '';

  for (let exponent = curve.length - 1; exponent >= 0; exponent--) {
    const coefficient = curve[exponent] ?? 0;
    const magnitude = Math.round(Math.abs(coefficient) * 100) / 100;
    isRounded ||= magnitude !== Math.abs(coefficient);
    if (magnitude === 0) continue;

    const sign = coefficient < 0 ? '−' : '+';
    formula += formula ? ` ${sign} ` : sign === '−' ? '−' : '';
    formula += `${magnitude === 1 && exponent > 0 ? '' : magnitude}${POWERS[exponent] ?? ''}`;
  }

  return `${isRounded ? '≈' : ''}${formula || '0'}`;
}
