/**
 * Pure parsers for the `/canhgioi` modal inputs.
 *
 * Discord modals only accept free-form text inputs (max 5 rows), so several
 * related realm settings are packed into single fields with a simple
 * pipe-separated syntax. These helpers validate and decode those fields.
 */

export interface RealmFormInput {
  name: string;
  order: string;
  stages: string;
  progression: string;
  tribulation: string;
}

export interface RealmStageValues {
  stageIndex: number;
  name: string;
  startLevel: number;
}

export interface RealmFormValues {
  name: string;
  order: number;
  stages: RealmStageValues[];
  xpMultiplier: number;
  baseBreakthroughRate: number;
  breakthroughCost: number;
  tribulationRequired: boolean;
  tribulationBolts: number;
}

export type RealmFormResult =
  | { ok: true; values: RealmFormValues }
  | { ok: false; errors: string[] };

export const MIN_STAGES = 1;
export const MAX_STAGES = 20;
export const MIN_LEVEL = 1;
export const MAX_LEVEL = 1000;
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
 * Decode the "Tiểu cảnh giới" field.
 * Syntax: `Sơ Kỳ:1 | Trung Kỳ:4 | Hậu Kỳ:7 | Đại Viên Mãn:9`
 * Each entry is `name:startLevel`; names may not repeat within the field.
 */
export function parseStageList(raw: string): {
  stages: RealmStageValues[];
  errors: string[];
} {
  const errors: string[] = [];
  const stages: RealmStageValues[] = [];

  const entries = splitPipe(raw);
  if (entries.length === 0) {
    errors.push(
      'Danh sách tiểu cảnh giới không được để trống. Ví dụ: `Sơ Kỳ:1 | Trung Kỳ:4 | Hậu Kỳ:7 | Đại Viên Mãn:9`.',
    );
    return { stages, errors };
  }
  if (entries.length > MAX_STAGES) {
    errors.push(`Tối đa ${MAX_STAGES} tiểu cảnh giới mỗi đại cảnh giới.`);
  }

  const seenNames = new Set<string>();

  for (const entry of entries) {
    const separator = entry.lastIndexOf(':');
    if (separator <= 0) {
      errors.push(`Mục \`${entry}\` sai cú pháp — cần \`Tên:Cấp\` (vd: \`Sơ Kỳ:10\`).`);
      continue;
    }

    const name = entry.slice(0, separator).trim();
    const levelRaw = entry.slice(separator + 1).trim();

    if (!name) {
      errors.push('Tên tiểu cảnh giới không được để trống.');
      continue;
    }
    if (name.length > 50) {
      errors.push(`Tên tiểu cảnh giới \`${name}\` tối đa 50 ký tự.`);
      continue;
    }
    if (seenNames.has(name.toLowerCase())) {
      errors.push(`Tên tiểu cảnh giới \`${name}\` bị trùng trong danh sách.`);
      continue;
    }

    const startLevel = parseIntegerField(levelRaw);
    if (startLevel === null || startLevel < MIN_LEVEL || startLevel > MAX_LEVEL) {
      errors.push(
        `Cấp bắt đầu của \`${name}\` phải là số nguyên từ ${MIN_LEVEL}–${MAX_LEVEL} (nhận được: \`${levelRaw}\`).`,
      );
      continue;
    }

    seenNames.add(name.toLowerCase());
    stages.push({ stageIndex: stages.length, name, startLevel });
  }

  return { stages, errors };
}

export interface StageDefaults {
  stageIndex: number;
  name: string;
  startLevel: number;
}

/**
 * When editing, merge the parsed list onto existing stages so that entries left
 * blank can inherit prior values. Currently every entry must be provided
 * explicitly (the modal pre-fills them), so this only validates ordering.
 */
function sortAndIndexStages(stages: RealmStageValues[]): RealmStageValues[] {
  return stages
    .slice()
    .sort((a, b) => a.startLevel - b.startLevel)
    .map((s, idx) => ({ ...s, stageIndex: idx }));
}

/**
 * Decode the five modal fields into realm settings.
 */
export function parseRealmForm(input: RealmFormInput): RealmFormResult {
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
  let order = 1;
  const parsedOrder = parseIntegerField(rawOrder);
  if (parsedOrder === null || parsedOrder < 1) {
    errors.push('Thứ tự phải là số nguyên lớn hơn hoặc bằng 1 (vd: `1`).');
  } else {
    order = parsedOrder;
  }

  // --- Field 3: sub-stages with explicit start levels ---
  const { stages: parsedStages, errors: stageErrors } = parseStageList(input.stages);
  errors.push(...stageErrors);

  // Duplicates in start level (names are already unique-checked) are invalid
  // regardless of input order; ordering itself is normalized later.
  const seenLevels = new Set<number>();
  for (const stage of parsedStages) {
    if (seenLevels.has(stage.startLevel)) {
      errors.push(`Cấp bắt đầu \`${stage.startLevel}\` bị trùng giữa các tiểu cảnh giới.`);
    }
    seenLevels.add(stage.startLevel);
  }

  // --- Field 4: progression — "1 | 0.6 | 500" ---
  const rawProgression = input.progression.trim();
  let xpMultiplier = 1;
  let baseBreakthroughRate = 0.6;
  let breakthroughCost = 0;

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
  let tribulationRequired = false;
  let tribulationBolts = MIN_TRIBULATION_BOLTS;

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
      stages: sortAndIndexStages(parsedStages),
      xpMultiplier,
      baseBreakthroughRate,
      breakthroughCost,
      tribulationRequired,
      tribulationBolts,
    },
  };
}

/** Render current stages back into the `Tên:Cấp` syntax for modal pre-fill. */
export function formatStagesField(
  stages: readonly { name: string; startLevel: number }[],
): string {
  return stages.map((s) => `${s.name}:${s.startLevel}`).join(' | ');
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
