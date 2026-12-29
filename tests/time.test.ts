import { describe, expect, it } from 'vitest';
import {
  DEFAULT_TIMEZONE,
  formatDurationVi,
  parseDurationSeconds,
  parseTimeInput,
} from '../src/utils/time.js';

describe('parseDurationSeconds', () => {
  it('parses single and compound durations', () => {
    expect(parseDurationSeconds('10m')).toBe(600);
    expect(parseDurationSeconds('2h30m')).toBe(9000);
    expect(parseDurationSeconds('1d 2h 3m 4s')).toBe(93784);
    expect(parseDurationSeconds('1w')).toBe(604800);
    expect(parseDurationSeconds('15p')).toBe(900);
  });

  it('rejects invalid or zero durations', () => {
    expect(parseDurationSeconds('')).toBeNull();
    expect(parseDurationSeconds('0m')).toBeNull();
    expect(parseDurationSeconds('10x')).toBeNull();
    expect(parseDurationSeconds('10m abc')).toBeNull();
    expect(parseDurationSeconds('-5m')).toBeNull();
  });
});

describe('parseTimeInput', () => {
  // 2026-06-15 10:00 in Asia/Ho_Chi_Minh (UTC+7) = 2026-06-15T03:00:00Z
  const now = new Date('2026-06-15T03:00:00.000Z');

  it('parses relative durations', () => {
    const result = parseTimeInput('1h30m', now, DEFAULT_TIMEZONE);
    expect(result?.toISOString()).toBe('2026-06-15T04:30:00.000Z');
  });

  it('parses HH:mm later today and rolls over to tomorrow if passed', () => {
    const laterToday = parseTimeInput('20:00', now, DEFAULT_TIMEZONE);
    expect(laterToday?.toISOString()).toBe('2026-06-15T13:00:00.000Z');

    const tomorrow = parseTimeInput('08:30', now, DEFAULT_TIMEZONE);
    expect(tomorrow?.toISOString()).toBe('2026-06-16T01:30:00.000Z');
  });

  it('parses DD/MM HH:mm and rolls over year if past', () => {
    const sameYear = parseTimeInput('31/12 20:00', now, DEFAULT_TIMEZONE);
    expect(sameYear?.toISOString()).toBe('2026-12-31T13:00:00.000Z');

    const nextYear = parseTimeInput('01/01 08:00', now, DEFAULT_TIMEZONE);
    expect(nextYear?.toISOString()).toBe('2027-01-01T01:00:00.000Z');
  });

  it('parses full DD/MM/YYYY HH:mm and YYYY-MM-DD HH:mm', () => {
    const vn = parseTimeInput('31/12/2026 20:00', now, DEFAULT_TIMEZONE);
    expect(vn?.toISOString()).toBe('2026-12-31T13:00:00.000Z');

    const iso = parseTimeInput('2026-12-31 20:00', now, DEFAULT_TIMEZONE);
    expect(iso?.toISOString()).toBe('2026-12-31T13:00:00.000Z');
  });

  it('rejects impossible calendar dates and past full dates', () => {
    expect(parseTimeInput('31/02/2027 10:00', now, DEFAULT_TIMEZONE)).toBeNull();
    expect(parseTimeInput('01/01/2026 10:00', now, DEFAULT_TIMEZONE)).toBeNull();
    expect(parseTimeInput('25:00', now, DEFAULT_TIMEZONE)).toBeNull();
  });
});

describe('formatDurationVi', () => {
  it('formats durations readably in Vietnamese', () => {
    expect(formatDurationVi(0)).toBe('0 giây');
    expect(formatDurationVi(90)).toBe('1 phút 30 giây');
    expect(formatDurationVi(90061)).toBe('1 ngày 1 giờ 1 phút 1 giây');
  });
});
