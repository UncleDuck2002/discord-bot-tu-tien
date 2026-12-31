import { allowed, mortal, locked } from '../core/rolePolicy.js';
import { canWriteRoles } from './roleGuard.js';
import type { MemberJob, Prisma } from '@prisma/client';
import type { Guild, GuildMember } from 'discord.js';
import { randomUUID } from 'node:crypto';
import { adjust, EditError, labels, token, validEdit, type Edit } from '../core/memberEdit.js';
import {
  buildLadder,
  cumulativeXp,
  getStepForLevel,
  resolveAdvance,
} from '../modules/cultivation/ladder.js';
import { resolveXpCurve } from '../modules/cultivation/xpCurve.js';
import { prisma } from './prisma.js';
import { loadEnv } from '../env.js';
import { protectedRole, profile } from './memberRoles.js';
import { logger } from '../logger.js';

type Tx = Prisma.TransactionClient;
type Plan = { add: string[]; remove: string[] };
const reject = (msg: string): never => {
  throw new EditError(msg);
};
function checkRole(member: GuildMember, id: string, owner: boolean, admins: Set<string>) {
  const role = member.guild.roles.cache.get(id);
  if (
    !role ||
    role.managed ||
    !role.editable ||
    id === member.guild.id ||
    (!owner && protectedRole(role, admins))
  )
    reject('Role được bảo vệ hoặc vượt quyền bot.');
}
export async function applyMemberEdit(
  tx: Tx,
  job: MemberJob,
  member: GuildMember,
  owner: boolean,
  admins: Set<string>,
) {
  const e = JSON.parse(job.payload) as Edit;
  const userId = job.target,
    where = { userId };
  if (!validEdit(e, userId, owner) || member.id !== userId) reject('Yêu cầu không hợp lệ.');
  const roles = profile(member).roles;
  const c = await tx.cultivator.findUnique({ where }),
    w = await tx.wallet.findUnique({ where }),
    items = await tx.inventoryItem.findMany({ where });
  if (token(e.kind, e.ref, c, w, items, roles) !== e.expected)
    reject('Dữ liệu đã thay đổi. Hãy tải lại hồ sơ.');
  const plan: Plan = { add: [], remove: [] };
  let before: unknown, after: unknown;
  const id = Number(e.ref);
  const money = async (amount: number, account: string) => {
    if (amount)
      await tx.transaction.create({
        data: {
          userId,
          amount,
          type: 'ADMIN',
          reason: 'Dashboard · ' + account + ' · ' + job.actor,
        },
      });
  };
  if (e.kind === 'role') {
    if (
      !allowed(
        (await tx.guildConfig.findUnique({ where: { id: 1 } }))?.rolePolicy,
        'member',
        job.stamp,
      )
    )
      reject(locked);
    checkRole(member, e.ref, owner, admins);
    before = roles.includes(e.ref);
    after = e.mode === 'add';
    if (before === after) reject('Role đã ở trạng thái yêu cầu.');
    plan[after ? 'add' : 'remove'].push(e.ref);
  } else if (e.kind === 'wallet' || e.kind === 'bank') {
    const key = e.kind,
      old = w?.[key] ?? 0,
      value = adjust(old, e);
    before = old;
    after = value;
    await tx.wallet.upsert({ where, create: { userId, [key]: value }, update: { [key]: value } });
    await money(value - old, labels[key]);
  } else if (e.kind === 'item') {
    const item = await tx.shopItem.findUnique({ where: { id } });
    if (!item || item.type === 'ROLE') reject('Vật phẩm không hợp lệ.');
    const old = items.find((x) => x.itemId === id)?.quantity ?? 0,
      value = adjust(old, e);
    before = old;
    after = value;
    const key = { userId, itemId: id };
    if (!value) await tx.inventoryItem.deleteMany({ where: key });
    else
      await tx.inventoryItem.upsert({
        where: { userId_itemId: key },
        create: { ...key, quantity: value },
        update: { quantity: value },
      });
  } else if (e.kind === 'injury' || e.kind === 'seclusion') {
    const now = Date.now(),
      until = e.amount ? new Date(now + 3600000 * e.amount) : null;
    if (e.kind === 'seclusion' && e.amount) {
      const cfg = await tx.guildConfig.findUniqueOrThrow({ where: { id: 1 } });
      if (e.amount < cfg.seclusionMinHours || e.amount > cfg.seclusionMaxHours)
        reject('Thời gian bế quan ngoài giới hạn cấu hình.');
    }
    const data =
      e.kind === 'injury'
        ? { injuredUntil: until }
        : {
            secludedUntil: until,
            seclusionStartedAt: until ? new Date(now) : null,
            seclusionHours: e.amount || null,
          };
    before = e.kind === 'injury' ? c?.injuredUntil : c?.secludedUntil;
    after = until;
    await tx.cultivator.upsert({ where, create: { userId, ...data }, update: data });
  } else {
    const realms = await tx.realm.findMany({
      include: { stages: { orderBy: { stageIndex: 'asc' } } },
    });
    const ladder = buildLadder(realms);
    const managed = new Set(
      realms
        .flatMap((r) => [r.roleId, ...r.stages.map((s) => s.roleId)])
        .filter((r): r is string => !!r),
    );
    const keep = new Set<string>();
    const cfg = await tx.guildConfig.findUniqueOrThrow({ where: { id: 1 } });
    const human = mortal(cfg.realmSettings);
    if (human) managed.add(human);
    if (e.kind === 'reset') {
      if (!owner) reject('Chỉ chủ bot được reset.');
      if (
        (await tx.gameStake.findUnique({ where })) ||
        (await tx.pendingRolePurchase.findFirst({ where }))
      )
        reject('Thành viên đang có cược hoặc đơn role chưa hoàn tất.');
      const timed = await tx.timedRole.findMany({ where }),
        purchased = await tx.purchasedRole.findMany({ where }),
        effects = await tx.activeEffect.findMany({ where });
      for (const r of [...timed, ...purchased]) managed.add(r.roleId);
      before = { c, w, items, effects, timed, purchased };
      after = 'Đã xóa hồ sơ trò chơi';
      await tx.inventoryItem.deleteMany({ where });
      await tx.activeEffect.deleteMany({ where });
      await tx.timedRole.deleteMany({ where });
      await tx.purchasedRole.deleteMany({ where });
      await tx.cultivator.deleteMany({ where });
      await tx.wallet.deleteMany({ where });
      await money(-(w?.wallet ?? 0), 'Reset ví');
      await money(-(w?.bank ?? 0), 'Reset ngân hàng');
    } else {
      const curve = resolveXpCurve(cfg.xpCurvePreset);
      let level = c?.level ?? 0,
        xp = c?.cultivationXp ?? 0;
      before = { level, xp, pity: c?.breakthroughPity ?? 0 };
      if (e.kind === 'level') {
        level = adjust(level, e);
        if (level > 100000) reject('Cấp quá lớn.');
        xp = cumulativeXp(level, ladder, curve);
      } else if (e.kind === 'xp') {
        xp = adjust(xp, e);
        level = resolveAdvance(
          xp,
          xp < cumulativeXp(level, ladder, curve) ? 0 : level,
          ladder,
          curve,
        ).newLevel;
      } else {
        if (e.mode === 'remove') {
          if (!resolveAdvance(xp, level, ladder, curve).bottlenecked)
            reject('Thành viên chưa ở bình cảnh.');
          level = resolveAdvance(xp, level + 1, ladder, curve).newLevel;
        } else {
          const gate = ladder.find(
            (s) =>
              s.nextStartLevel !== null &&
              s.nextStartLevel > level &&
              s.isLastStageOfRealm &&
              ladder.some((t) => t.realmOrder > s.realmOrder),
          );
          if (!gate) throw new EditError('Không còn bình cảnh tiếp theo.');
          level = gate.nextStartLevel! - 1;
          xp = Math.max(xp, cumulativeXp(level + 1, ladder, curve));
        }
      }
      if (xp > 2147483647) reject('XP vượt giới hạn lưu trữ.');
      const data = {
        level,
        cultivationXp: xp,
        ...(e.kind === 'gate' ? { breakthroughPity: 0 } : {}),
      };
      after = data;
      await tx.cultivator.upsert({ where, create: { userId, ...data }, update: data });
      const step = getStepForLevel(level, ladder);
      if (!step && human) keep.add(human);
      if (step?.realmRoleId) keep.add(step.realmRoleId);
      if (step?.stageRoleId) keep.add(step.stageRoleId);
    }
    if (
      e.kind === 'reset' &&
      roles.some((r) => managed.has(r)) &&
      (!allowed(cfg.rolePolicy, 'member', job.stamp) ||
        !allowed(cfg.rolePolicy, 'shop', job.stamp) ||
        !allowed(cfg.rolePolicy, 'cultivation', job.stamp))
    )
      reject(locked);
    if (!allowed(cfg.rolePolicy, 'cultivation', job.stamp)) {
      managed.clear();
      keep.clear();
    }
    plan.remove = roles.filter((r) => managed.has(r) && !keep.has(r));
    plan.add = [...keep].filter((r) => !roles.includes(r));
    for (const rid of [...plan.add, ...plan.remove]) checkRole(member, rid, owner, admins);
  }
  const title =
    userId +
    ' · ' +
    labels[e.kind] +
    (e.ref ? ' #' + e.ref : '') +
    (e.reason ? ' · ' + e.reason : '');
  const needsRoles = plan.add.length + plan.remove.length > 0;
  const show = (v: unknown) => (typeof v === 'object' ? JSON.stringify(v) : v);
  await tx.dashboardAudit.create({
    data: {
      id: randomUUID(),
      actor: job.actor,
      stamp: Date.now(),
      source: 'Dashboard',
      changes: JSON.stringify([
        [title, show(before), needsRoles && e.kind === 'role' ? 'Chờ Discord' : show(after)],
      ]),
    },
  });
  await tx.memberJob.update({
    where: { id: job.id },
    data: needsRoles
      ? { status: 'roles', result: JSON.stringify(plan) }
      : { status: 'done', result: 'Đã lưu thay đổi.' },
  });
  return plan;
}

export async function processJob(guild: Guild, job: MemberJob) {
  const owner = loadEnv().OWNER_ID === job.actor;
  let stage = job.status;
  try {
    if (stage === 'importRole' && !owner) reject('Chỉ chủ bot được nhập.');
    if (stage !== 'importRole' && Date.now() - job.stamp > 300000)
      reject('Yêu cầu quá 5 phút. Hãy kiểm tra lại hồ sơ.');
    const kind = stage === 'importRole' ? 'import' : (JSON.parse(job.payload) as Edit).kind;
    const system = kind === 'role' || kind === 'reset' ? 'member' : 'cultivation';
    if (stage === 'importRole' && !(await canWriteRoles(system, job.stamp))) {
      await prisma.memberJob.updateMany({
        where: { id: job.id, status: stage },
        data: { status: 'done', result: locked },
      });
      return;
    }
    const actor = owner ? null : await guild.members.fetch({ user: job.actor, force: true });
    const member = await guild.members.fetch({ user: job.target, force: true });
    await guild.roles.fetch();
    const plan = await prisma.$transaction(async (tx) => {
      const live = await tx.memberJob.findUniqueOrThrow({ where: { id: job.id } });
      if (live.status !== stage) return null;
      const admins = new Set((await tx.adminRole.findMany()).map((r) => r.roleId));
      if (!owner && !actor?.roles.cache.some((r) => admins.has(r.id)))
        reject('Người yêu cầu không còn quyền quản trị.');
      if (stage === 'importRole') {
        // Derive roles from the latest level even when an undo was queued while offline.
        const c = await tx.cultivator.findUnique({ where: { userId: live.target } });
        const realms = await tx.realm.findMany({
          include: { stages: { orderBy: { stageIndex: 'asc' } } },
        });
        const step = getStepForLevel(c?.level ?? 0, buildLadder(realms));
        const managed = new Set(
          realms.flatMap((r) => [r.roleId, ...r.stages.map((s) => s.roleId)]),
        );
        const keep = [
          ...new Set([step?.realmRoleId, step?.stageRoleId].filter((id): id is string => !!id)),
        ];
        const human = mortal(
          (await tx.guildConfig.findUnique({ where: { id: 1 } }))?.realmSettings,
        );
        if (human) {
          managed.add(human);
          if (!step) keep.push(human);
        }
        const roles = profile(member).roles;
        const proposed = {
          add: keep.filter((id) => !roles.includes(id)),
          remove: roles.filter((id) => managed.has(id) && !keep.includes(id)),
        };
        if (
          live.payload.startsWith('realm:') &&
          JSON.stringify({ id: live.target, ...proposed }) !== live.payload.slice(6)
        )
          reject('Role đã thay đổi sau khi xem trước. Hãy kiểm tra lại.');
        return proposed;
      }
      if (stage === 'roles') return JSON.parse(live.result) as Plan;
      return applyMemberEdit(tx, live, member, owner, admins);
    });
    if (!plan || (stage !== 'importRole' && !plan.add.length && !plan.remove.length)) return;
    if (stage !== 'importRole') stage = 'roles';
    const admins = new Set((await prisma.adminRole.findMany()).map((r) => r.roleId));
    for (const op of ['remove', 'add'] as const)
      for (const id of plan[op]) {
        if (!(await canWriteRoles(system, job.stamp))) reject(locked);
        if (
          kind === 'reset' &&
          (!(await canWriteRoles('cultivation', job.stamp)) ||
            !(await canWriteRoles('shop', job.stamp)))
        )
          reject(locked);
        checkRole(member, id, owner && system === 'member', admins);
        if (member.roles.cache.has(id) !== (op === 'add'))
          await member.roles[op](id, 'Dashboard ' + job.actor);
      }
    await prisma.$transaction(async (tx) => {
      const active = await tx.memberJob.updateMany({
        where: { id: job.id, status: stage },
        data: { status: 'done', result: 'Đã đồng bộ role Discord.' },
      });
      if (active.count && (plan.add.length || plan.remove.length))
        await tx.dashboardAudit.create({
          data: {
            id: randomUUID(),
            actor: job.actor,
            stamp: Date.now(),
            source: 'Discord',
            changes: JSON.stringify([
              [
                job.target + ' · Role Discord',
                plan.remove.join(', ') || '—',
                plan.add.join(', ') || '—',
              ],
            ]),
          },
        });
    });
  } catch (error) {
    const missing = (error as { code?: number }).code === 10007;
    if (!(error instanceof EditError) && !missing && Date.now() - job.stamp < 60000) {
      logger.warn({ error }, 'Retry member edit');
      return;
    }
    const message =
      error instanceof EditError
        ? error.message
        : missing
          ? 'Tài khoản đã rời server.'
          : 'Không thể hoàn thành yêu cầu.';
    await prisma.memberJob.updateMany({
      where: { id: job.id, status: stage },
      data: {
        status: 'failed',
        result:
          (stage === 'roles' ? 'Dữ liệu đã xử lý, cần kiểm tra role Discord. ' : '') + message,
      },
    });
  }
}
