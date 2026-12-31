export type Profile = {
  id: string;
  name: string;
  username: string;
  color?: string;
  secondary?: string;
  tertiary?: string;
  avatar: string;
  bot: boolean;
  created: number;
  joined: number | null;
  roles: string[];
};
export type RoleInfo = { id: string; name: string; color?:string; editable: boolean; protected: boolean };
export const labels = {
  xp: 'XP',
  level: 'Cấp',
  wallet: 'Ví',
  bank: 'Ngân hàng',
  item: 'Vật phẩm',
  injury: 'Trọng thương (giờ)',
  seclusion: 'Bế quan (giờ)',
  gate: 'Bình cảnh',
  role: 'Role Discord',
  reset: 'Reset toàn bộ dữ liệu cá nhân',
};
export type Kind = keyof typeof labels;
export type Edit = {
  kind: Kind;
  mode: 'add' | 'remove' | 'set';
  amount: number;
  ref: string;
  reason: string;
  expected: string;
  confirm?: string;
};
export function validEdit(e: Edit, id: string, owner: boolean) {
  if (
    !e ||
    typeof e.kind !== 'string' ||
    !Object.hasOwn(labels, e.kind) ||
    !['add', 'remove', 'set'].includes(e.mode) ||
    typeof e.reason !== 'string' ||
    e.reason.length > 300 ||
    typeof e.expected !== 'string' ||
    e.expected.length > 30000 ||
    typeof e.ref !== 'string' ||
    e.ref.length > 20 ||
    !Number.isSafeInteger(e.amount) ||
    e.amount < 0 ||
    e.amount > 2147483647
  )
    return false;
  if (e.kind === 'reset') return owner && e.confirm === id && e.mode === 'set';
  if (e.kind === 'role') return /^\d{17,20}$/.test(e.ref) && e.mode !== 'set';
  if (e.kind === 'item') return /^[1-9]\d{0,8}$/.test(e.ref);
  if (e.kind === 'gate') return e.mode !== 'set';
  if (e.kind === 'injury' || e.kind === 'seclusion') return e.mode === 'set' && e.amount <= 8760;
  return true;
}
export function adjust(current: number, e: Edit) {
  const n = e.mode === 'set' ? e.amount : current + (e.mode === 'add' ? e.amount : -e.amount);
  if (!Number.isSafeInteger(n) || n < 0 || n > 2147483647)
    throw new EditError('Giá trị sau khi sửa phải từ 0 đến 2.147.483.647.');
  return n;
}
export class EditError extends Error {}
export function fold(s: string) {
  return s.toLowerCase().normalize('NFD').replace(/\p{M}/gu, '').replaceAll('đ', 'd');
}
export function token(
  kind: Kind,
  ref: string,
  c: { updatedAt: number | Date } | null,
  w: { updatedAt: number | Date } | null,
  items: { itemId: number; quantity: number }[],
  roles: string[],
) {
  const cv = Number(c?.updatedAt || 0),
    wv = Number(w?.updatedAt || 0);
  if (kind === 'role') return String(roles.includes(ref));
  if (kind === 'item') return String(items.find((x) => x.itemId === Number(ref))?.quantity ?? 0);
  if (kind === 'wallet' || kind === 'bank') return String(wv);
  if (kind === 'reset')
    return JSON.stringify([
      cv,
      wv,
      items.map((x) => [x.itemId, x.quantity]).sort(),
      [...roles].sort(),
    ]);
  return String(cv);
}
