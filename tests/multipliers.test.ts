import { describe, expect, it } from 'vitest';
import {
  collectApplicableMultipliers,
  combineMultipliers,
  computeFinalXp,
  isExcludedFromXp,
} from '../src/modules/cultivation/multipliers.js';

describe('XP exclusions and multipliers', () => {
  it('checks channel, parent category, and role exclusions', () => {
    const exclusions = [
      { targetId: 'ch-spam', type: 'CHANNEL' },
      { targetId: 'cat-bot', type: 'CHANNEL' },
      { targetId: 'role-muted', type: 'ROLE' },
    ];
    expect(isExcludedFromXp('ch-spam', null, [], exclusions)).toBe(true);
    expect(isExcludedFromXp('ch-child', 'cat-bot', [], exclusions)).toBe(true);
    expect(isExcludedFromXp('ch-ok', null, ['role-a', 'role-muted'], exclusions)).toBe(true);
    expect(isExcludedFromXp('ch-ok', 'cat-ok', ['role-a'], exclusions)).toBe(false);
  });

  it('collects applicable multipliers from both channels and roles', () => {
    const entries = [
      { targetId: 'ch-1', type: 'CHANNEL', multiplier: 1.5 },
      { targetId: 'role-1', type: 'ROLE', multiplier: 1.2 },
      { targetId: 'role-2', type: 'ROLE', multiplier: 2.0 },
    ];
    expect(collectApplicableMultipliers('ch-1', null, ['role-1'], entries)).toEqual([1.5, 1.2]);
    expect(collectApplicableMultipliers('ch-x', null, [], entries)).toEqual([]);
  });

  it('combines multipliers using highest and stack modes', () => {
    expect(combineMultipliers([], 'highest')).toBe(1);
    expect(combineMultipliers([], 'stack')).toBe(1);
    expect(combineMultipliers([1.5, 1.2], 'highest')).toBe(1.5);
    expect(combineMultipliers([1.5, 1.2], 'stack')).toBe(1.7);
    expect(combineMultipliers([0.5, 0.5], 'stack')).toBe(0.1);
  });

  it('applies item XP boost after combined multiplier', () => {
    expect(computeFinalXp(20, 1.5, 2)).toBe(60);
    expect(computeFinalXp(20, 1.7, 1)).toBe(34);
  });
});
