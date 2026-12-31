export const systems = {
  cultivation: 'Tu vi và cảnh giới',
  member: 'Chỉnh role thành viên',
  shop: 'Cửa hàng và role hết hạn',
  panel: 'Bảng tự nhận role',
};
export type System = keyof typeof systems;
export type Policy = Record<System | 'master', boolean>;
export function policy(raw?: string): Policy {
  let obj: Partial<Policy> = {};
  try {
    obj = JSON.parse(raw || '{}') ?? {};
  } catch {
    /* invalid configuration stays locked */
  }
  return {
    master: obj.master === true,
    cultivation: obj.cultivation === true,
    member: obj.member === true,
    shop: obj.shop === true,
    panel: obj.panel === true,
  };
}
export function allowed(raw: string | undefined, key: System, stamp?: number) {
  const p = policy(raw);
  if (!p.master || !p[key]) return false;
  return stamp === undefined || stamp >= Number(JSON.parse(raw!).since ?? 0);
}
export const locked = 'Đang khóa thay đổi role Discord. Chủ bot có thể mở trong Tu vi & Role.';
export function mortal(raw?: string): string | null {
  const id = JSON.parse(raw || '{}')?.mortal;
  return typeof id === 'string' && id ? id : null;
}
