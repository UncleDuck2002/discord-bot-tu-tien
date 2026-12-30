import { describe, expect, it } from 'vitest';
import {
  describeXpCurve,
  detectPreset,
  resolveXpCurve,
  totalXpForLevel,
  xpForSingleLevel,
  XP_CURVE_PRESETS,
} from '../src/modules/cultivation/xpCurve.js';

describe('Lurkr-compatible XP curves', () => {
  it('matches the official Lurkr preset coefficients (50n² − 100n + 150)', () => {
    expect(XP_CURVE_PRESETS.lurkr).toEqual([150, -100, 50]);
    expect(describeXpCurve(XP_CURVE_PRESETS.lurkr)).toBe('50n² − 100n + 150');
  });

  it('computes Lurkr total XP thresholds correctly', () => {
    const curve = XP_CURVE_PRESETS.lurkr;
    expect(totalXpForLevel(curve, 0)).toBe(0);
    expect(totalXpForLevel(curve, 1)).toBe(100); // 50 - 100 + 150
    expect(totalXpForLevel(curve, 2)).toBe(150); // 200 - 200 + 150
    expect(totalXpForLevel(curve, 3)).toBe(300); // 450 - 300 + 150
    expect(totalXpForLevel(curve, 5)).toBe(900); // 1250 - 500 + 150
    expect(totalXpForLevel(curve, 10)).toBe(4150); // 5000 - 1000 + 150
    expect(totalXpForLevel(curve, 50)).toBe(120_150);
  });

  it('derives the per-level cost as the difference between consecutive totals', () => {
    const curve = XP_CURVE_PRESETS.lurkr;
    expect(xpForSingleLevel(curve, 1)).toBe(100);
    expect(xpForSingleLevel(curve, 2)).toBe(50); // 150 - 100
    expect(xpForSingleLevel(curve, 3)).toBe(150); // 300 - 150
    expect(xpForSingleLevel(curve, 10)).toBe(850); // 4150 - 3300
    expect(xpForSingleLevel(curve, 0)).toBe(0);
  });

  it('keeps every preset strictly increasing across many levels', () => {
    for (const curve of Object.values(XP_CURVE_PRESETS)) {
      let previous = 0;
      for (let level = 1; level <= 200; level++) {
        const total = totalXpForLevel(curve, level);
        expect(total).toBeGreaterThan(previous);
        previous = total;
      }
    }
  });

  it('resolves presets by name and falls back to MEE6 for unknown values', () => {
    expect(resolveXpCurve('lurkr')).toEqual(XP_CURVE_PRESETS.lurkr);
    expect(resolveXpCurve('amari')).toEqual(XP_CURVE_PRESETS.amari);
    expect(resolveXpCurve('mee6')).toEqual(XP_CURVE_PRESETS.mee6);
    expect(resolveXpCurve(null)).toEqual(XP_CURVE_PRESETS.mee6);
    expect(resolveXpCurve('does-not-exist')).toEqual(XP_CURVE_PRESETS.mee6);
    expect(resolveXpCurve('constructor')).toEqual(XP_CURVE_PRESETS.mee6);
  });

  it('detects which preset a coefficient list belongs to', () => {
    expect(detectPreset([150, -100, 50])).toBe('lurkr');
    expect(detectPreset([55, -40, 20])).toBe('amari');
    expect(detectPreset([1, 2, 3])).toBe('custom');
  });

  it('reproduces the Amari and MEE6 reference values', () => {
    // Amari: 20n² − 40n + 55
    expect(totalXpForLevel(XP_CURVE_PRESETS.amari, 1)).toBe(35);
    expect(totalXpForLevel(XP_CURVE_PRESETS.amari, 10)).toBe(1655);
    // MEE6: cumulative total to reach level 1 is 100, level 10 is 15_300 (classic MEE6 table)
    expect(totalXpForLevel(XP_CURVE_PRESETS.mee6, 1)).toBe(100);
    expect(totalXpForLevel(XP_CURVE_PRESETS.mee6, 10)).toBe(4675);
  });
});
