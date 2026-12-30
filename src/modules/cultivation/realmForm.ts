/**
 * Pure parsers for the `/canhgioi panel` modal inputs.
 *
 * Discord modals only accept free-form text inputs (max 5 rows), so several
 * related realm settings are packed into single fields with a simple
 * pipe-separated syntax. These helpers validate and decode those fields.
 */

export interface RealmFormInput {
  name: string;
  order: string;
  subStages: string;
  progression: string;
  tribulation: string;
}

export interface RealmFormValues {
  name: string;
  order: number;
  subStageCount: number;
  subStageNames: string | null;
  xpMultiplier: number;
  baseBreakthroughRate: number;
  breakthroughCost: number;
  tribulationRequired: boolean;
  tribulationBolts: number;
}

export type RealmFormResult =
  | { ok: true; values: RealmFormValues }
  | { ok: false; errors: string[] };

export const MIN_SUB_STAGE_COUNT = 1;
export const MAX_SUB_STAGE_COUNT = 20;
export const MIN_BREAKTHROUGH_RATE = 0.05;
export const MAX_BREAKTHROUGH_RATE = 0.95;
export const MIN_TRIBULATION_BOLTS = 3;
export const MAX_TRIBULATION_BOLTS = 9;

const TRUE_WORDS = new Set(['co', 'có', 'yes', 'y', 'true', '1', 'bat', 'bật', 'on']);
const FALSE_WORDS = new Set(['khong', 'không', 'no', 'n', 'false', '0', 'tat', 'tắt', 'off']);

function splitPipe(raw: string): string[] {
  return raw
    .split('|')
    .map((part) => part.trim())
    .filter((part) => part.length > 0);
}

function parseIntegerField(raw: string): number | null {
  if (!/^-?\d+$/.test(raw)) return null;
  const value = Number.parseInt(raw, 10);
  return Number.isSafeInteger(value) ? value : null;
}

function parseNumberField(raw: string): number | null {
  const normalized = raw.replace(',', '.');
  if (!/^-?\d+(\.\d+)?$/.test(normalized)) return null;
  const value = Number(normalized);
  return Number.isFinite(value) ? value : null;
}

/**
 * Decode the five modal fields into realm settings.
 * `defaults` supplies fallbacks so the edit flow can leave fields blank.
 */
export function parseRealmForm(
  input: RealmFormInput,
  defaults?: Partial<RealmFormValues>,
): RealmFormResult {
  const errors: string[] = [];

  // --- Field 1: name ---
  const name = input.name.trim();
  if (!name) {
    errors.push('Tên đại cảnh giới không được để trống.');
  } else if (name.length > 100) {
    errors.push('Tên đại cảnh giới tối đa 100 ký tự.');
  }

  // --- Field 2: order ---
  const rawOrder = input.order.trim();
  let order = defaults?.order ?? 1;
  if (rawOrder) {
    const parsed = parseIntegerField(rawOrder);
    if (parsed === null || parsed < 1) {
      errors.push('Thứ tự phải là số nguyên lớn hơn hoặc bằng 1 (vd: `1`).');
    } else {
      order = parsed;
    }
  } else if (defaults?.order === undefined) {
    errors.push('Thứ tự không được để trống.');
  }

  // --- Field 3: sub-stages — "4" or "4 | Sơ Kỳ | Trung Kỳ | Hậu Kỳ | Đại Viên Mãn" ---
  const rawSubStages = input.subStages.trim();
  let subStageCount = defaults?.subStageCount ?? 4;
  let subStageNames: string | null = defaults?.subStageNames ?? null;

  if (rawSubStages) {
    const parts = splitPipe(rawSubStages);
    const countPart = parts[0] ?? '';
    const parsedCount = parseIntegerField(countPart);

    if (
      parsedCount === null ||
      parsedCount < MIN_SUB_STAGE_COUNT ||
      parsedCount > MAX_SUB_STAGE_COUNT
    ) {
      errors.push(
        `Số tiểu cảnh giới phải nằm trong khoảng ${MIN_SUB_STAGE_COUNT}–${MAX_SUB_STAGE_COUNT} (vd: \`4\`).`,
      );
    } else {
      subStageCount = parsedCount;
      const names = parts.slice(1);
      if (names.length === 0) {
        // Only a count was supplied: fall back to auto-generated stage names.
        subStageNames = null;
      } else if (names.length !== parsedCount) {
        errors.push(
          `Đã nhập ${names.length} tên tiểu cảnh giới nhưng số lượng khai báo là ${parsedCount}. Hãy nhập đủ hoặc chỉ ghi mỗi con số.`,
        );
      } else {
        subStageNames = JSON.stringify(names);
      }
    }
  }

  // --- Field 4: progression — "1 | 0.6 | 500" ---
  const rawProgression = input.progression.trim();
  let xpMultiplier = defaults?.xpMultiplier ?? 1;
  let baseBreakthroughRate = defaults?.baseBreakthroughRate ?? 0.6;
  let breakthroughCost = defaults?.breakthroughCost ?? 0;

  if (rawProgression) {
    const parts = splitPipe(rawProgression);

    if (parts[0] !== undefined) {
      const parsed = parseNumberField(parts[0]);
      if (parsed === null || parsed < 0.1 || parsed > 100) {
        errors.push('Hệ số tu vi phải nằm trong khoảng 0.1–100 (vd: `1.5`).');
      } else {
        xpMultiplier = parsed;
      }
    }

    if (parts[1] !== undefined) {
      const parsed = parseNumberField(parts[1]);
      if (
        parsed === null ||
        parsed < MIN_BREAKTHROUGH_RATE ||
        parsed > MAX_BREAKTHROUGH_RATE
      ) {
        errors.push(
          `Tỉ lệ đột phá phải nằm trong khoảng ${MIN_BREAKTHROUGH_RATE}–${MAX_BREAKTHROUGH_RATE} (vd: \`0.6\`).`,
        );
      } else {
        baseBreakthroughRate = parsed;
      }
    }

    if (parts[2] !== undefined) {
      const parsed = parseIntegerField(parts[2]);
      if (parsed === null || parsed < 0) {
        errors.push('Chi phí linh thạch phải là số nguyên không âm (vd: `500`).');
      } else {
        breakthroughCost = parsed;
      }
    }
  }

  // --- Field 5: tribulation — "co | 5" ---
  const rawTribulation = input.tribulation.trim();
  let tribulationRequired = defaults?.tribulationRequired ?? false;
  let tribulationBolts = defaults?.tribulationBolts ?? MIN_TRIBULATION_BOLTS;

  if (rawTribulation) {
    const parts = splitPipe(rawTribulation);

    if (parts[0] !== undefined) {
      const lower = parts[0].toLowerCase();
      if (TRUE_WORDS.has(lower)) {
        tribulationRequired = true;
      } else if (FALSE_WORDS.has(lower)) {
        tribulationRequired = false;
      } else {
        errors.push('Thiên kiếp chỉ nhận `co` hoặc `khong`.');
      }
    }

    if (parts[1] !== undefined) {
      const parsed = parseIntegerField(parts[1]);
      if (
        parsed === null ||
        parsed < MIN_TRIBULATION_BOLTS ||
        parsed > MAX_TRIBULATION_BOLTS
      ) {
        errors.push(
          `Số đạo lôi phải nằm trong khoảng ${MIN_TRIBULATION_BOLTS}–${MAX_TRIBULATION_BOLTS} (vd: \`5\`).`,
        );
      } else {
        tribulationBolts = parsed;
      }
    }
  }

  if (errors.length > 0) {
    return { ok: false, errors };
  }

  return {
    ok: true,
    values: {
      name,
      order,
      subStageCount,
      subStageNames,
      xpMultiplier,
      baseBreakthroughRate,
      breakthroughCost,
      tribulationRequired,
      tribulationBolts,
    },
  };
}

/** Render current realm settings back into the pipe syntax for modal pre-fill. */
export function formatSubStagesField(
  subStageCount: number,
  subStageNamesJson: string | null,
): string {
  if (!subStageNamesJson) return String(subStageCount);
  try {
    const parsed: unknown = JSON.parse(subStageNamesJson);
    if (Array.isArray(parsed) && parsed.every((v) => typeof v === 'string')) {
      return [String(subStageCount), ...parsed].join(' | ');
    }
  } catch {
    // Malformed JSON: fall back to the count alone.
  }
  return String(subStageCount);
}

export function formatProgressionField(
  xpMultiplier: number,
  baseBreakthroughRate: number,
  breakthroughCost: number,
): string {
  return `${xpMultiplier} | ${baseBreakthroughRate} | ${breakthroughCost}`;
}

export function formatTribulationField(
  tribulationRequired: boolean,
  tribulationBolts: number,
): string {
  return `${tribulationRequired ? 'co' : 'khong'} | ${tribulationBolts}`;
}
