import { parseCustomCurve, XP_CURVE_PRESETS } from '../cultivation/xpCurve.js';
import type { GuildConfig } from '@prisma/client';

export type ConfigFieldType = 'int' | 'float' | 'bool' | 'enum';

export interface ConfigKeyDef {
  key: keyof GuildConfig;
  label: string;
  type: ConfigFieldType;
  min?: number;
  max?: number;
  choices?: readonly string[];
}

export const TUVI_CONFIG_KEYS: readonly ConfigKeyDef[] = [
  { key: 'xpEnabled', label: 'Bật hệ thống tu vi', type: 'bool' },
  { key: 'messageXpMin', label: 'Tu vi chat tối thiểu', type: 'int', min: 1, max: 10000 },
  { key: 'messageXpMax', label: 'Tu vi chat tối đa', type: 'int', min: 1, max: 10000 },
  { key: 'messageXpCooldown', label: 'Cooldown tu vi chat (giây)', type: 'int', min: 5, max: 3600 },
  { key: 'voiceXpEnabled', label: 'Bật tu vi voice', type: 'bool' },
  { key: 'voiceXpPerMinute', label: 'Tu vi voice mỗi phút', type: 'int', min: 1, max: 1000 },
  { key: 'voiceCountMuted', label: 'Tính voice khi tắt mic/loa', type: 'bool' },
  { key: 'xpMultiplierMode', label: 'Chế độ kết hợp hệ số', type: 'enum', choices: ['highest', 'stack'] },
  { key: 'xpCurvePreset', label: 'Đường cong tu vi', type: 'enum', choices: Object.keys(XP_CURVE_PRESETS) },
  { key: 'bottleneckXpRate', label: 'Tốc độ nhận tu vi khi bình cảnh (0-1)', type: 'float', min: 0, max: 1 },
  { key: 'stageUpMoneyReward', label: 'Thưởng linh thạch lên tiểu cảnh (× cấp)', type: 'int', min: 0, max: 1000000 },
  { key: 'seclusionXpPerHour', label: 'Tu vi bế quan mỗi giờ', type: 'int', min: 1, max: 100000 },
  { key: 'seclusionMinHours', label: 'Giờ bế quan tối thiểu', type: 'int', min: 1, max: 24 },
  { key: 'seclusionMaxHours', label: 'Giờ bế quan tối đa', type: 'int', min: 1, max: 72 },
  { key: 'seclusionEarlyExitRatio', label: 'Tỉ lệ giữ tu vi khi xuất quan sớm', type: 'float', min: 0, max: 1 },
];

export const DOTPHA_CONFIG_KEYS: readonly ConfigKeyDef[] = [
  { key: 'breakthroughMoneyReward', label: 'Thưởng đột phá (× thứ tự)', type: 'int', min: 0, max: 10000000 },
  { key: 'breakthroughFailXpLossMin', label: 'Tỉ lệ mất tu vi tối thiểu khi bại', type: 'float', min: 0, max: 1 },
  { key: 'breakthroughFailXpLossMax', label: 'Tỉ lệ mất tu vi tối đa khi bại', type: 'float', min: 0, max: 1 },
  { key: 'injuryCooldownSec', label: 'Thời gian dưỡng thương (giây)', type: 'int', min: 0, max: 86400 * 7 },
  { key: 'pityStep', label: 'Cộng tỉ lệ mỗi lần bại', type: 'float', min: 0, max: 0.5 },
  { key: 'pityMax', label: 'Trần cộng tỉ lệ thất bại', type: 'float', min: 0, max: 0.9 },
  { key: 'severeFailChance', label: 'Tỉ lệ thất bại nặng', type: 'float', min: 0, max: 1 },
  { key: 'severeFailLevelLossMin', label: 'Số cấp tụt tối thiểu khi bại nặng', type: 'int', min: 1, max: 10 },
  { key: 'severeFailLevelLossMax', label: 'Số cấp tụt tối đa khi bại nặng', type: 'int', min: 1, max: 10 },
  { key: 'randomEventChance', label: 'Tỉ lệ biến cố ngẫu nhiên', type: 'float', min: 0, max: 1 },
  { key: 'randomTribulationChance', label: 'Tỉ lệ thiên kiếp ngẫu nhiên', type: 'float', min: 0, max: 1 },
  { key: 'tribulationBoltBaseRate', label: 'Tỉ lệ cơ bản mỗi đạo lôi', type: 'float', min: 0.1, max: 0.99 },
  { key: 'tribulationRewardMultiplier', label: 'Hệ số thưởng vượt kiếp', type: 'float', min: 1, max: 10 },
  { key: 'protectorWindowSec', label: 'Thời gian chờ hộ pháp (giây)', type: 'int', min: 10, max: 600 },
  { key: 'protectorMaxCount', label: 'Số đạo hữu hộ pháp tối đa', type: 'int', min: 0, max: 10 },
  { key: 'protectorBonusMin', label: 'Tăng tỉ lệ hộ pháp tối thiểu', type: 'float', min: 0, max: 0.5 },
  { key: 'protectorBonusMax', label: 'Tăng tỉ lệ hộ pháp tối đa', type: 'float', min: 0, max: 0.5 },
  { key: 'protectorHigherRealmFactor', label: 'Hệ số hộ pháp cảnh giới cao hơn', type: 'float', min: 1, max: 5 },
  { key: 'protectorXpReward', label: 'Tu vi thưởng cho người hộ pháp', type: 'int', min: 0, max: 100000 },
  { key: 'protectorCooldownSec', label: 'Cooldown hộ pháp (giây)', type: 'int', min: 0, max: 86400 * 7 },
];

export const ECONOMY_CONFIG_KEYS: readonly ConfigKeyDef[] = [
  { key: 'dailyBaseAmount', label: 'Linh thạch điểm danh cơ bản', type: 'int', min: 1, max: 1000000 },
  { key: 'dailyStreakBonus', label: 'Thưởng chuỗi điểm danh ngày', type: 'int', min: 0, max: 100000 },
  { key: 'dailyStreakMax', label: 'Trần chuỗi điểm danh ngày', type: 'int', min: 0, max: 365 },
  { key: 'weeklyBaseAmount', label: 'Bổng lộc tuần cơ bản', type: 'int', min: 1, max: 5000000 },
  { key: 'weeklyStreakBonus', label: 'Thưởng chuỗi tuần', type: 'int', min: 0, max: 500000 },
  { key: 'weeklyStreakMax', label: 'Trần chuỗi tuần', type: 'int', min: 0, max: 52 },
  { key: 'workMinAmount', label: 'Thù lao nhiệm vụ tối thiểu', type: 'int', min: 1, max: 1000000 },
  { key: 'workMaxAmount', label: 'Thù lao nhiệm vụ tối đa', type: 'int', min: 1, max: 1000000 },
  { key: 'workCooldownSec', label: 'Cooldown nhiệm vụ (giây)', type: 'int', min: 10, max: 86400 },
  { key: 'robSuccessRate', label: 'Tỉ lệ cướp đoạt cơ bản', type: 'float', min: 0.05, max: 0.95 },
  { key: 'robStealMinPct', label: 'Tỉ lệ cướp tối thiểu', type: 'float', min: 0.01, max: 0.9 },
  { key: 'robStealMaxPct', label: 'Tỉ lệ cướp tối đa', type: 'float', min: 0.01, max: 0.9 },
  { key: 'robFailPenaltyMinPct', label: 'Tỉ lệ phạt cướp tối thiểu', type: 'float', min: 0.01, max: 0.9 },
  { key: 'robFailPenaltyMaxPct', label: 'Tỉ lệ phạt cướp tối đa', type: 'float', min: 0.01, max: 0.9 },
  { key: 'robCooldownSec', label: 'Cooldown cướp đoạt (giây)', type: 'int', min: 10, max: 86400 * 7 },
  { key: 'robMinTargetWallet', label: 'Túi tối thiểu để bị cướp', type: 'int', min: 1, max: 10000000 },
  { key: 'robRealmStep', label: 'Điều chỉnh tỉ lệ mỗi bậc cảnh giới', type: 'float', min: 0, max: 0.3 },
  { key: 'robSecludedMultiplier', label: 'Hệ số cướp người đang bế quan', type: 'float', min: 0.05, max: 1 },
  { key: 'betMin', label: 'Cược mini-game tối thiểu', type: 'int', min: 1, max: 1000000 },
  { key: 'betMax', label: 'Cược mini-game tối đa', type: 'int', min: 1, max: 100000000 },
  { key: 'triviaReward', label: 'Thưởng Vấn Đạo', type: 'int', min: 0, max: 1000000 },
  { key: 'guessNumberReward', label: 'Thưởng Đoán Số', type: 'int', min: 0, max: 1000000 },
];

export type ParseConfigResult =
  | { ok: true; value: string | number | boolean }
  | { ok: false; error: string };

const TRUE_STR = new Set(['true', '1', 'yes', 'on', 'bat', 'bật', 'co', 'có']);
const FALSE_STR = new Set(['false', '0', 'no', 'off', 'tat', 'tắt', 'khong', 'không']);

export function parseConfigValue(def: ConfigKeyDef, raw: string): ParseConfigResult {
  const trimmed = raw.trim();

  if (def.type === 'bool') {
    const lower = trimmed.toLowerCase();
    if (TRUE_STR.has(lower)) return { ok: true, value: true };
    if (FALSE_STR.has(lower)) return { ok: true, value: false };
    return { ok: false, error: 'Cần giá trị boolean (`true`/`false` hoặc `bật`/`tắt`).' };
  }

  if (def.type === 'enum') {
    if (def.key === 'xpCurvePreset' && trimmed.startsWith('custom:')) {
      const curve = parseCustomCurve(trimmed);
      return curve ? { ok: true, value: 'custom:' + curve.join(',') }
        : { ok: false, error: 'Dùng 2–5 hệ số nguyên, tối đa 7 chữ số, XP luôn dương. Ví dụ `custom:150,-100,50`.' };
    }
    const match = def.choices?.find((c) => c.toLowerCase() === trimmed.toLowerCase());
    if (!match) {
      return { ok: false, error: `Giá trị phải là một trong: ${def.choices?.join(', ')}.` };
    }
    return { ok: true, value: match };
  }

  if (def.type === 'int') {
    if (!/^-?\d+$/.test(trimmed)) {
      return { ok: false, error: 'Cần một số nguyên hợp lệ.' };
    }
    const n = Number.parseInt(trimmed, 10);
    if (
      !Number.isSafeInteger(n) ||
      (def.min !== undefined && n < def.min) ||
      (def.max !== undefined && n > def.max)
    ) {
      return { ok: false, error: `Giá trị phải nằm trong khoảng ${def.min}–${def.max}.` };
    }
    return { ok: true, value: n };
  }

  // float
  const n = Number(trimmed);
  if (
    !Number.isFinite(n) ||
    (def.min !== undefined && n < def.min) ||
    (def.max !== undefined && n > def.max)
  ) {
    return { ok: false, error: `Giá trị phải nằm trong khoảng ${def.min}–${def.max}.` };
  }
  return { ok: true, value: n };
}
