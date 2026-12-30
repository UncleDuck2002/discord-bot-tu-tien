/**
 * Polynomial XP curves compatible with Lurkr's leveling system.
 *
 * A curve is a list of coefficients where `coefficients[i]` multiplies `level^i`.
 * The polynomial yields the TOTAL cumulative XP required to reach a given level.
 *
 * Reference: https://github.com/almeidx/lurkr-website (dash/src/modules/xp/xp-curve.ts)
 */

export type XpCurve = readonly number[];

export const XP_CURVE_PRESETS = {
  /** Lurkr default: 50n² − 100n + 150 */
  lurkr: [150, -100, 50],
  /** Amari: 20n² − 40n + 55 */
  amari: [55, -40, 20],
  /** MEE6: (5/3)n³ + 22.5n² + (455/6)n */
  mee6: [0, 455 / 6, 45 / 2, 5 / 3],
} as const satisfies Record<string, number[]>;

export type XpCurvePresetName = keyof typeof XP_CURVE_PRESETS;

export const XP_CURVE_PRESET_LABELS: Record<XpCurvePresetName, string> = {
  lurkr: 'Lurkr',
  amari: 'Amari',
  mee6: 'MEE6',
};

export const DEFAULT_XP_CURVE_PRESET: XpCurvePresetName = 'mee6';

export const MIN_XP_CURVE_COEFFICIENTS = 2;
export const MAX_XP_CURVE_COEFFICIENTS = 5;

/** Resolve a stored preset name into its coefficients, falling back to the default preset. */
export function resolveXpCurve(presetName: string | null | undefined): XpCurve {
  if (presetName && Object.hasOwn(XP_CURVE_PRESETS, presetName)) {
    return XP_CURVE_PRESETS[presetName as XpCurvePresetName];
  }
  return XP_CURVE_PRESETS[DEFAULT_XP_CURVE_PRESET];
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
  return Math.round(
    curve.reduce((sum, coefficient, exponent) => sum + coefficient * level ** exponent, 0),
  );
}

/**
 * XP required to advance from `level - 1` to `level` (the "stage cost" of a single level).
 */
export function xpForSingleLevel(curve: XpCurve, level: number): number {
  if (level <= 0) return 0;
  return Math.max(1, totalXpForLevel(curve, level) - totalXpForLevel(curve, level - 1));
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
