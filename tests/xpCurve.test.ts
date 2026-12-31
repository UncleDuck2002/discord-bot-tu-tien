import { parse } from '../dashboard/fields.js';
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
    expect(totalXpForLevel(curve, 1)).toBe(150);
    expect(totalXpForLevel(curve, 2)).toBe(250);
    expect(totalXpForLevel(curve, 3)).toBe(400);
    expect(totalXpForLevel(curve, 5)).toBe(1250);
    expect(totalXpForLevel(curve, 10)).toBe(11250);
    expect(totalXpForLevel(curve, 61)).toBe(3516650);
    expect(totalXpForLevel(curve, 62)).toBe(3696750);
    expect(xpForSingleLevel(curve, 2)).toBe(100);
    expect(xpForSingleLevel(curve, 11)).toBe(4150);
    expect(xpForSingleLevel(curve, 0)).toBe(0);
  });

  it('sums each polynomial including quartic costs', () => {
    for (const curve of [
      ...Object.values(XP_CURVE_PRESETS),
      resolveXpCurve('custom:100,-2,1,3,4'),
    ]) {
      let sum = 0;
      for (let n = 0; n < 150; n++) {
        sum += xpForSingleLevel(curve, n + 1);
        expect(totalXpForLevel(curve, n + 1)).toBe(sum);
      }
    }
    expect(totalXpForLevel(XP_CURVE_PRESETS.squared, 50)).toBe(250000);
    expect(totalXpForLevel(XP_CURVE_PRESETS.linear, 50)).toBe(100000);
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
    expect(totalXpForLevel(XP_CURVE_PRESETS.amari, 1)).toBe(55);
    expect(totalXpForLevel(XP_CURVE_PRESETS.amari, 10)).toBe(4450);
    // MEE6: cumulative total to reach level 1 is 100, level 10 is 4_675 (classic MEE6 table)
    expect(totalXpForLevel(XP_CURVE_PRESETS.mee6, 1)).toBe(100);
    expect(totalXpForLevel(XP_CURVE_PRESETS.mee6, 10)).toBe(4675);
  });
});

it('validates custom settings before saving', () => {
  expect(parse('xpCurvePreset', 'custom:150,-100,50')).toBe('custom:150,-100,50');
  expect(resolveXpCurve('custom:1,2,3,4,5')).toEqual([1, 2, 3, 4, 5]);
  for (const invalid of [
    '1',
    '1,2,3,4,5,6',
    '0,2',
    '10,-1',
    '111,-25,1',
    '1,0.5',
    '2,NaN',
    '10000000,0',
  ]) {
    expect(() => parse('xpCurvePreset', 'custom:' + invalid)).toThrow();
  }
});
