import dayjs from 'dayjs';
import utc from 'dayjs/plugin/utc.js';
import timezone from 'dayjs/plugin/timezone.js';
import customParseFormat from 'dayjs/plugin/customParseFormat.js';

dayjs.extend(utc);
dayjs.extend(timezone);
dayjs.extend(customParseFormat);

export const DEFAULT_TIMEZONE = 'Asia/Ho_Chi_Minh';

const DURATION_TOKEN_REGEX = /(\d+)\s*(w|tuần|tuan|d|ngày|ngay|h|giờ|gio|m|p|phút|phut|s|giây|giay)/gi;

const UNIT_SECONDS: Record<string, number> = {
  w: 604800,
  tuần: 604800,
  tuan: 604800,
  d: 86400,
  ngày: 86400,
  ngay: 86400,
  h: 3600,
  giờ: 3600,
  gio: 3600,
  m: 60,
  p: 60,
  phút: 60,
  phut: 60,
  s: 1,
  giây: 1,
  giay: 1,
};

/**
 * Parse a duration string like "10m", "2h30m", "1d 12h", "1w" into seconds.
 * Returns null if invalid or non-positive.
 */
export function parseDurationSeconds(input: string): number | null {
  const trimmed = input.trim();
  if (!trimmed) return null;

  let total = 0;
  let consumed = '';
  for (const match of trimmed.matchAll(DURATION_TOKEN_REGEX)) {
    const rawValue = match[1];
    const rawUnit = match[2];
    if (!rawValue || !rawUnit) return null;
    const value = Number.parseInt(rawValue, 10);
    const multiplier = UNIT_SECONDS[rawUnit.toLowerCase()];
    if (!Number.isFinite(value) || value < 0 || !multiplier) return null;
    total += value * multiplier;
    consumed += match[0];
  }

  // Ensure no unrecognized leftover characters exist (ignoring whitespace).
  if (consumed.replace(/\s+/g, '') !== trimmed.replace(/\s+/g, '')) {
    return null;
  }

  return total > 0 ? total : null;
}

/**
 * Parse a reminder time input as either a relative duration ("10m", "2h30m")
 * or an absolute date/time in the configured timezone:
 *   - "31/12/2026 20:00"
 *   - "31/12 20:00"
 *   - "2026-12-31 20:00"
 *   - "20:00"
 * Returns a Date in the future, or null if invalid or in the past.
 */
export function parseTimeInput(
  input: string,
  now: Date = new Date(),
  tz: string = DEFAULT_TIMEZONE,
): Date | null {
  const trimmed = input.trim();
  if (!trimmed) return null;

  // 1. Try relative duration first.
  const durationSec = parseDurationSeconds(trimmed);
  if (durationSec !== null) {
    return new Date(now.getTime() + durationSec * 1000);
  }

  const nowTz = dayjs(now).tz(tz);

  // 2. Full ISO-like date/time: YYYY-MM-DD HH:mm
  const isoMatch = /^(\d{4})-(\d{1,2})-(\d{1,2})\s+(\d{1,2}):(\d{2})$/.exec(trimmed);
  if (isoMatch) {
    const candidate = dayjs.tz(
      `${isoMatch[1]}-${isoMatch[2]!.padStart(2, '0')}-${isoMatch[3]!.padStart(2, '0')} ${isoMatch[4]!.padStart(2, '0')}:${isoMatch[5]}`,
      'YYYY-MM-DD HH:mm',
      tz,
    );
    if (!candidate.isValid()) return null;
    const date = candidate.toDate();
    return date.getTime() > now.getTime() ? date : null;
  }

  // 3. Vietnamese date/time with year: DD/MM/YYYY HH:mm
  const vnFullMatch = /^(\d{1,2})\/(\d{1,2})\/(\d{4})\s+(\d{1,2}):(\d{2})$/.exec(trimmed);
  if (vnFullMatch) {
    const day = Number(vnFullMatch[1]);
    const month = Number(vnFullMatch[2]);
    const year = Number(vnFullMatch[3]);
    const hour = Number(vnFullMatch[4]);
    const minute = Number(vnFullMatch[5]);
    const candidate = dayjs.tz(
      `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')} ${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')}`,
      'YYYY-MM-DD HH:mm',
      tz,
    );
    if (
      !candidate.isValid() ||
      candidate.date() !== day ||
      candidate.month() + 1 !== month ||
      candidate.hour() !== hour ||
      candidate.minute() !== minute
    ) {
      return null;
    }
    const date = candidate.toDate();
    return date.getTime() > now.getTime() ? date : null;
  }

  // 4. Vietnamese date/time without year: DD/MM HH:mm (rolls over to next year if past)
  const vnShortMatch = /^(\d{1,2})\/(\d{1,2})\s+(\d{1,2}):(\d{2})$/.exec(trimmed);
  if (vnShortMatch) {
    const day = Number(vnShortMatch[1]);
    const month = Number(vnShortMatch[2]);
    const hour = Number(vnShortMatch[3]);
    const minute = Number(vnShortMatch[4]);
    let candidate = dayjs.tz(
      `${nowTz.year()}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')} ${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')}`,
      'YYYY-MM-DD HH:mm',
      tz,
    );
    if (
      !candidate.isValid() ||
      candidate.date() !== day ||
      candidate.month() + 1 !== month ||
      candidate.hour() !== hour ||
      candidate.minute() !== minute
    ) {
      return null;
    }
    if (candidate.valueOf() <= now.getTime()) {
      candidate = candidate.add(1, 'year');
    }
    return candidate.toDate();
  }

  // 5. Time only: HH:mm (today if future, else tomorrow)
  const timeOnlyMatch = /^(\d{1,2}):(\d{2})$/.exec(trimmed);
  if (timeOnlyMatch) {
    const hour = Number(timeOnlyMatch[1]);
    const minute = Number(timeOnlyMatch[2]);
    if (hour < 0 || hour > 23 || minute < 0 || minute > 59) return null;
    let candidate = nowTz.hour(hour).minute(minute).second(0).millisecond(0);
    if (candidate.valueOf() <= now.getTime()) {
      candidate = candidate.add(1, 'day');
    }
    return candidate.toDate();
  }

  return null;
}

export function formatDurationVi(totalSeconds: number): string {
  const s = Math.max(0, Math.floor(totalSeconds));
  const days = Math.floor(s / 86400);
  const hours = Math.floor((s % 86400) / 3600);
  const minutes = Math.floor((s % 3600) / 60);
  const seconds = s % 60;

  const parts: string[] = [];
  if (days > 0) parts.push(`${days} ngày`);
  if (hours > 0) parts.push(`${hours} giờ`);
  if (minutes > 0) parts.push(`${minutes} phút`);
  if (seconds > 0 || parts.length === 0) parts.push(`${seconds} giây`);
  return parts.join(' ');
}

export function formatTimestamp(date: Date, style: 'f' | 'F' | 'R' | 't' | 'd' = 'f'): string {
  return `<t:${Math.floor(date.getTime() / 1000)}:${style}>`;
}

export function formatDateTimeVi(date: Date, tz: string = DEFAULT_TIMEZONE): string {
  return dayjs(date).tz(tz).format('DD/MM/YYYY HH:mm');
}
