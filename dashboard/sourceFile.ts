import Papa from 'papaparse';
import type { Settings, Source } from './levelPlan.js';
export type DataFile = { name: string; columns: string[]; rows: string[][] };
export const columns = {
  id: 'Discord ID',
  guild: 'Server ID',
  xp: 'Tổng XP',
  level: 'Level',
  messages: 'Tin nhắn',
  voice: 'Phút voice',
};
export const keys = Object.keys(columns) as (keyof Source)[];
export type Mapping = Record<keyof Source, string>;
export function detect(headers: string[]): Mapping {
  const match = (...names: string[]) =>
    headers.find((h) => names.includes(h.toLowerCase().replace(/[ _-]/g, ''))) || '';
  return {
    id: match('userid', 'discordid', 'memberid') || match('id'),
    guild: match('guildid', 'serverid'),
    xp: match('xp', 'totalxp', 'experience', 'cultivationxp'),
    level: match('level', 'lvl'),
    messages: match('messages', 'totalmessages', 'messagecount'),
    voice: match('voiceminutes', 'minutes'),
  };
}
export async function readFile(file: File, source: Settings['source']): Promise<DataFile> {
  if (file.size > 5 * 1024 * 1024) throw Error('Tệp tối đa 5 MB.');
  const text = (await file.text()).replace(/^\uFEFF/, '');
  let columns: string[], rows: string[][];
  if (source === 'JSON') {
    const data = JSON.parse(text, (_key: string, v: unknown, ctx?: { source?: string }) => {
      if (typeof v === 'number' && Number.isInteger(v) && !Number.isSafeInteger(v)) {
        if (!ctx?.source) throw Error('Hãy lưu Discord ID dưới dạng chuỗi trong JSON.');
        return ctx.source;
      }
      return v;
    });
    if (
      !Array.isArray(data) ||
      !data.length ||
      data.some((r) => !r || typeof r !== 'object' || Array.isArray(r))
    )
      throw Error('JSON cần là một mảng các đối tượng.');
    columns = Object.keys(data[0]);
    rows = data.map((r) =>
      columns.map((k) => (Object.hasOwn(r, k) ? String(r[k] ?? '').trim() : '')),
    );
  } else {
    const result = Papa.parse<string[]>(text, { skipEmptyLines: 'greedy' });
    if (result.errors.length)
      throw Error('CSV không hợp lệ. Kiểm tra dấu phân cách và dấu ngoặc kép.');
    [columns, ...rows] = result.data;
    if (!columns || rows.some((row) => row.length !== columns.length))
      throw Error('Số cột không đồng nhất.');
    columns = columns.map((s) => s.trim());
  }
  if (
    !rows.length ||
    rows.length > 5000 ||
    columns.length > 100 ||
    columns.some((h) => !h) ||
    new Set(columns).size !== columns.length
  )
    throw Error('Cần 1–5.000 dòng, tối đa 100 cột với tiêu đề riêng biệt.');
  if (source === 'Cakey' && !['UserID', 'GuildID', 'XP'].every((h) => columns.includes(h)))
    throw Error('Thiếu UserID, GuildID hoặc XP của Cakey.');
  return { columns, rows, name: file.name };
}
export function projectFile(file: DataFile, map: Mapping, o: Settings): Source[] {
  const selected = keys.filter(
    (k) =>
      k === 'id' ||
      k === 'xp' ||
      k === 'guild' ||
      (k === 'level' ? o.xp && o.method === 'level' && o.source !== 'Cakey' : o[k]),
  );
  const used = selected.filter((k) => map[k]);
  if (
    !map.id ||
    (!map.xp && (!map.level || !o.xp || o.method !== 'level')) ||
    (o.messages && !map.messages) ||
    (o.voice && !map.voice) ||
    (o.xp && o.method === 'level' && o.source !== 'Cakey' && !map.level)
  )
    throw Error(
      'Thiếu cột cần thiết. Cần tổng XP để bỏ qua hồ sơ 0 XP, hoặc cột Level khi nhập theo cấp.',
    );
  if (new Set(used.map((k) => map[k])).size !== used.length)
    throw Error('Mỗi trường phải dùng một cột riêng.');
  return file.rows.map((row) => {
    const entry: Source = { id: '' };
    for (const k of used) entry[k] = row[file.columns.indexOf(map[k])].trim();
    return entry;
  });
}
