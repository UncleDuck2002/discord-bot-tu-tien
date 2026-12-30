import { describe, expect, it } from 'vitest';
import {
  formatProgressionField,
  formatSubStagesField,
  formatTribulationField,
  parseRealmForm,
  type RealmFormInput,
} from '../src/modules/cultivation/realmForm.js';

function makeInput(overrides: Partial<RealmFormInput> = {}): RealmFormInput {
  return {
    name: 'Luyện Khí',
    order: '1',
    subStages: '',
    progression: '',
    tribulation: '',
    ...overrides,
  };
}

describe('parseRealmForm — creation flow', () => {
  it('accepts only name and order, applying sensible defaults', () => {
    const result = parseRealmForm(makeInput());
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.values).toEqual({
      name: 'Luyện Khí',
      order: 1,
      subStageCount: 4,
      subStageNames: null,
      xpMultiplier: 1,
      baseBreakthroughRate: 0.6,
      breakthroughCost: 0,
      tribulationRequired: false,
      tribulationBolts: 3,
    });
  });

  it('parses a count-only sub-stage field and keeps auto-generated names', () => {
    const result = parseRealmForm(makeInput({ subStages: '9' }));
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.values.subStageCount).toBe(9);
    expect(result.values.subStageNames).toBeNull();
  });

  it('parses custom sub-stage names into a JSON array', () => {
    const result = parseRealmForm(
      makeInput({ subStages: '4 | Sơ Kỳ | Trung Kỳ | Hậu Kỳ | Đại Viên Mãn' }),
    );
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.values.subStageCount).toBe(4);
    expect(JSON.parse(result.values.subStageNames!)).toEqual([
      'Sơ Kỳ',
      'Trung Kỳ',
      'Hậu Kỳ',
      'Đại Viên Mãn',
    ]);
  });

  it('parses progression and tribulation fields', () => {
    const result = parseRealmForm(
      makeInput({ progression: '2.5 | 0.45 | 1500', tribulation: 'co | 7' }),
    );
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.values.xpMultiplier).toBe(2.5);
    expect(result.values.baseBreakthroughRate).toBe(0.45);
    expect(result.values.breakthroughCost).toBe(1500);
    expect(result.values.tribulationRequired).toBe(true);
    expect(result.values.tribulationBolts).toBe(7);
  });

  it('accepts a comma as decimal separator and Vietnamese booleans', () => {
    const result = parseRealmForm(
      makeInput({ progression: '1,5 | 0,8 | 100', tribulation: 'không' }),
    );
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.values.xpMultiplier).toBe(1.5);
    expect(result.values.baseBreakthroughRate).toBe(0.8);
    expect(result.values.tribulationRequired).toBe(false);
  });
});

describe('parseRealmForm — validation', () => {
  it('rejects an empty name', () => {
    const result = parseRealmForm(makeInput({ name: '   ' }));
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.errors.some((e) => e.includes('Tên đại cảnh giới'))).toBe(true);
  });

  it('rejects a non-numeric or zero order', () => {
    expect(parseRealmForm(makeInput({ order: 'abc' })).ok).toBe(false);
    expect(parseRealmForm(makeInput({ order: '0' })).ok).toBe(false);
  });

  it('rejects a sub-stage count outside 1-20', () => {
    expect(parseRealmForm(makeInput({ subStages: '0' })).ok).toBe(false);
    expect(parseRealmForm(makeInput({ subStages: '21' })).ok).toBe(false);
  });

  it('rejects a mismatch between declared count and supplied names', () => {
    const result = parseRealmForm(makeInput({ subStages: '4 | A | B' }));
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.errors.some((e) => e.includes('nhưng số lượng khai báo'))).toBe(true);
  });

  it('rejects breakthrough rates outside 0.05-0.95', () => {
    expect(parseRealmForm(makeInput({ progression: '1 | 0.01 | 0' })).ok).toBe(false);
    expect(parseRealmForm(makeInput({ progression: '1 | 0.99 | 0' })).ok).toBe(false);
  });

  it('rejects tribulation bolts outside 3-9 and unknown booleans', () => {
    expect(parseRealmForm(makeInput({ tribulation: 'co | 2' })).ok).toBe(false);
    expect(parseRealmForm(makeInput({ tribulation: 'co | 10' })).ok).toBe(false);
    expect(parseRealmForm(makeInput({ tribulation: 'maybe' })).ok).toBe(false);
  });

  it('collects multiple errors at once', () => {
    const result = parseRealmForm(
      makeInput({ name: '', order: 'x', subStages: '99', tribulation: 'nope' }),
    );
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.errors.length).toBeGreaterThanOrEqual(4);
  });
});

describe('parseRealmForm — edit flow with defaults', () => {
  const defaults = {
    order: 3,
    subStageCount: 9,
    subStageNames: JSON.stringify(['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H', 'I']),
    xpMultiplier: 4,
    baseBreakthroughRate: 0.35,
    breakthroughCost: 9000,
    tribulationRequired: true,
    tribulationBolts: 9,
  };

  it('keeps every existing value when optional fields are left blank', () => {
    const result = parseRealmForm(makeInput({ name: 'Kim Đan', order: '' }), defaults);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.values).toEqual({ ...defaults, name: 'Kim Đan' });
  });

  it('overrides only the fields that were filled in', () => {
    const result = parseRealmForm(
      makeInput({ name: 'Kim Đan', order: '5', progression: '6' }),
      defaults,
    );
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.values.order).toBe(5);
    expect(result.values.xpMultiplier).toBe(6);
    // Untouched parts of the progression field keep their defaults.
    expect(result.values.baseBreakthroughRate).toBe(0.35);
    expect(result.values.breakthroughCost).toBe(9000);
  });
});

describe('modal pre-fill formatters round-trip through the parser', () => {
  it('re-parses formatted fields back into identical values', () => {
    const original = {
      subStageCount: 4,
      subStageNames: JSON.stringify(['Sơ Kỳ', 'Trung Kỳ', 'Hậu Kỳ', 'Đại Viên Mãn']),
      xpMultiplier: 2,
      baseBreakthroughRate: 0.5,
      breakthroughCost: 800,
      tribulationRequired: true,
      tribulationBolts: 6,
    };

    const result = parseRealmForm({
      name: 'Trúc Cơ',
      order: '2',
      subStages: formatSubStagesField(original.subStageCount, original.subStageNames),
      progression: formatProgressionField(
        original.xpMultiplier,
        original.baseBreakthroughRate,
        original.breakthroughCost,
      ),
      tribulation: formatTribulationField(
        original.tribulationRequired,
        original.tribulationBolts,
      ),
    });

    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.values).toEqual({ name: 'Trúc Cơ', order: 2, ...original });
  });

  it('formats a realm without custom stage names as just the count', () => {
    expect(formatSubStagesField(9, null)).toBe('9');
    expect(formatSubStagesField(4, 'not-json')).toBe('4');
  });
});
