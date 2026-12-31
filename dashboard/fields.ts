import {
  TUVI_CONFIG_KEYS,
  DOTPHA_CONFIG_KEYS,
  ECONOMY_CONFIG_KEYS,
  parseConfigValue,
} from '../src/modules/config/configKeys.js';
export type Field = {
  key: string;
  label: string;
  type: string;
  min?: number;
  max?: number;
  choices?: readonly string[];
};
export const groups: Record<string, readonly Field[]> = {
  Chung: [
    { key: 'prefix', label: 'Tiền tố', type: 'text', max: 5 },
    { key: 'logChannelId', label: 'ID kênh nhật ký', type: 'channel' },
    { key: 'levelUpChannelId', label: 'ID kênh Thiên Đạo', type: 'channel' },
    { key: 'currencyName', label: 'Tên tiền tệ', type: 'text', max: 20 },
    { key: 'currencyEmoji', label: 'Emoji tiền tệ', type: 'text', max: 64 },
  ],
  'Tu vi': TUVI_CONFIG_KEYS,
  'Đột phá': DOTPHA_CONFIG_KEYS,
  'Kinh tế': ECONOMY_CONFIG_KEYS,
};
const defs = [...TUVI_CONFIG_KEYS, ...DOTPHA_CONFIG_KEYS, ...ECONOMY_CONFIG_KEYS];
export const fields = Object.values(groups).flat();
export function parse(key: string, value: string) {
  const raw = value.trim();
  const def = defs.find((d) => d.key === key);
  if (def && raw) {
    const result = parseConfigValue(def, raw);
    if (result.ok) return typeof result.value === 'boolean' ? Number(result.value) : result.value;
  }
  const f = groups.Chung.find((d) => d.key === key);
  if (f?.type === 'channel' && (!raw || /^\d{17,20}$/.test(raw))) return raw || null;
  if (f?.max && raw && raw.length <= f.max && !(key === 'prefix' && /\s/.test(raw))) return raw;
  throw new Response('Giá trị không hợp lệ.', { status: 400 });
}
