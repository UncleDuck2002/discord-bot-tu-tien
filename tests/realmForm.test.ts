import { describe, expect, it } from 'vitest';
import {
  formatProgressionField,
  formatStagesField,
  formatTribulationField,
  parseRealmForm,
  parseStageList,
  type RealmFormInput,
} from '../src/modules/cultivation/realmForm.js';

function makeInput(overrides: Partial<RealmFormInput> = {}): RealmFormInput {
  return {
    name: 'Luyện Khí',
    order: '1',
    stages: 'Sơ Kỳ:1 | Trung Kỳ:4 | Hậu Kỳ:7 | Đại Viên Mãn:9',
    progression: '',
    tribulation: '',
    ...overrides,
  };
}

describe('parseStageList', () => {
  it('parses name:level pairs', () => {
    const res = parseStageList('Sơ Kỳ:1 | Trung Kỳ:4 | Đại Viên Mãn:9');
    expect(res.errors).toEqual([]);
    expect(res.stages.map((s) => [s.name, s.startLevel])).toEqual([
      ['Sơ Kỳ', 1],
      ['Trung Kỳ', 4],
      ['Đại Viên Mãn', 9],
    ]);
  });

  it('supports names containing colons via the last separator', () => {
    const res = parseStageList('Tầng Ba:3');
    expect(res.errors).toEqual([]);
    expect(res.stages[0]?.name).toBe('Tầng Ba');
  });

  it('rejects malformed entries', () => {
    expect(parseStageList('no separator').errors.length).toBeGreaterThan(0);
    expect(parseStageList(':5').errors.length).toBeGreaterThan(0);
    expect(parseStageList('Sơ Kỳ:abc').errors.length).toBeGreaterThan(0);
    expect(parseStageList('').errors.length).toBeGreaterThan(0);
  });

  it('rejects duplicate names and out-of-range levels', () => {
    expect(parseStageList('A:1 | a:2').errors.some((e) => e.includes('trùng'))).toBe(true);
    expect(parseStageList('A:0').errors.length).toBeGreaterThan(0);
    expect(parseStageList('A:1001').errors.length).toBeGreaterThan(0);
  });
});

describe('parseRealmForm — creation flow', () => {
  it('accepts the full form and reindexes stages by start level', () => {
    const result = parseRealmForm(
      makeInput({
        progression: '2.5 | 0.45 | 1500',
        tribulation: 'co | 7',
      }),
    );
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.values.name).toBe('Luyện Khí');
    expect(result.values.order).toBe(1);
    expect(result.values.stages.map((s) => [s.name, s.startLevel])).toEqual([
      ['Sơ Kỳ', 1],
      ['Trung Kỳ', 4],
      ['Hậu Kỳ', 7],
      ['Đại Viên Mãn', 9],
    ]);
    expect(result.values.xpMultiplier).toBe(2.5);
    expect(result.values.baseBreakthroughRate).toBe(0.45);
    expect(result.values.breakthroughCost).toBe(1500);
    expect(result.values.tribulationRequired).toBe(true);
    expect(result.values.tribulationBolts).toBe(7);
  });

  it('sorts stages by start level regardless of input order', () => {
    const result = parseRealmForm(
      makeInput({ stages: 'Hậu Kỳ:7 | Sơ Kỳ:1 | Trung Kỳ:4' }),
    );
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.values.stages.map((s) => s.name)).toEqual(['Sơ Kỳ', 'Trung Kỳ', 'Hậu Kỳ']);
    expect(result.values.stages.map((s) => s.stageIndex)).toEqual([0, 1, 2]);
  });

  it('accepts comma decimals and Vietnamese booleans', () => {
    const result = parseRealmForm(
      makeInput({ progression: '1,5 | 0,8 | 100', tribulation: 'không' }),
    );
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.values.xpMultiplier).toBe(1.5);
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

  it('rejects duplicate start levels regardless of input order', () => {
    const result = parseRealmForm(
      makeInput({ stages: 'Sơ Kỳ:5 | Trung Kỳ:5 | Hậu Kỳ:3' }),
    );
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.errors.some((e) => e.includes('bị trùng'))).toBe(true);
  });

  it('rejects breakthrough rates outside 0.05-0.95', () => {
    expect(parseRealmForm(makeInput({ progression: '1 | 0.01 | 0' })).ok).toBe(false);
    expect(parseRealmForm(makeInput({ progression: '1 | 0.99 | 0' })).ok).toBe(false);
  });

  it('rejects tribulation bolts outside 3-9 and unknown booleans', () => {
    expect(parseRealmForm(makeInput({ tribulation: 'co | 2' })).ok).toBe(false);
    expect(parseRealmForm(makeInput({ tribulation: 'nope' })).ok).toBe(false);
  });

  it('collects multiple errors at once', () => {
    const result = parseRealmForm(
      makeInput({ name: '', order: 'x', stages: 'A:0', tribulation: 'nope' }),
    );
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.errors.length).toBeGreaterThanOrEqual(4);
  });
});

describe('modal pre-fill formatters round-trip through the parser', () => {
  it('re-parses formatted fields back into identical values', () => {
    const stages = [
      { stageIndex: 0, name: 'Sơ Kỳ', startLevel: 10 },
      { stageIndex: 1, name: 'Trung Kỳ', startLevel: 14 },
      { stageIndex: 2, name: 'Hậu Kỳ', startLevel: 18 },
      { stageIndex: 3, name: 'Đại Viên Mãn', startLevel: 22 },
    ];

    const result = parseRealmForm({
      name: 'Trúc Cơ',
      order: '2',
      stages: formatStagesField(stages),
      progression: formatProgressionField(2, 0.5, 800),
      tribulation: formatTribulationField(true, 6),
    });

    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.values.stages.map((s) => [s.name, s.startLevel])).toEqual(
      stages.map((s) => [s.name, s.startLevel]),
    );
    expect(result.values.xpMultiplier).toBe(2);
    expect(result.values.baseBreakthroughRate).toBe(0.5);
    expect(result.values.breakthroughCost).toBe(800);
    expect(result.values.tribulationRequired).toBe(true);
    expect(result.values.tribulationBolts).toBe(6);
  });
});
