import { describe, expect, it } from 'vitest';
import {
  DOTPHA_CONFIG_KEYS,
  parseConfigValue,
  TUVI_CONFIG_KEYS,
} from '../src/modules/config/configKeys.js';

describe('configKeys parser', () => {
  it('parses bool, enum, int, and float values with bounds', () => {
    const xpEnabled = TUVI_CONFIG_KEYS.find((k) => k.key === 'xpEnabled')!;
    expect(parseConfigValue(xpEnabled, 'bật')).toEqual({ ok: true, value: true });
    expect(parseConfigValue(xpEnabled, 'false')).toEqual({ ok: true, value: false });
    expect(parseConfigValue(xpEnabled, 'nope').ok).toBe(false);

    const mode = TUVI_CONFIG_KEYS.find((k) => k.key === 'xpMultiplierMode')!;
    expect(parseConfigValue(mode, 'STACK')).toEqual({ ok: true, value: 'stack' });
    expect(parseConfigValue(mode, 'average').ok).toBe(false);

    const cd = TUVI_CONFIG_KEYS.find((k) => k.key === 'messageXpCooldown')!;
    expect(parseConfigValue(cd, '60')).toEqual({ ok: true, value: 60 });
    expect(parseConfigValue(cd, '2').ok).toBe(false);
    expect(parseConfigValue(cd, '12.5').ok).toBe(false);

    const rate = DOTPHA_CONFIG_KEYS.find((k) => k.key === 'severeFailChance')!;
    expect(parseConfigValue(rate, '0.15')).toEqual({ ok: true, value: 0.15 });
    expect(parseConfigValue(rate, '1.5').ok).toBe(false);
  });

  it('keeps Discord choice counts <= 25 per group', () => {
    expect(TUVI_CONFIG_KEYS.length).toBeLessThanOrEqual(25);
    expect(DOTPHA_CONFIG_KEYS.length).toBeLessThanOrEqual(25);
  });
});
