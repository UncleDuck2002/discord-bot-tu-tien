import {canWriteRoles} from '../../db/roleGuard.js';
import {protectedRole} from '../../db/memberRoles.js';
import {mortal} from '../../core/rolePolicy.js';
import type { Cultivator } from '@prisma/client';
import type { Guild, GuildMember, TextBasedChannel } from 'discord.js';
import { EmbedBuilder, PermissionsBitField } from 'discord.js';
import { UserError } from '../../core/errors.js';
import { getGuildConfig } from '../../db/configService.js';
import { prisma } from '../../db/prisma.js';
import { logger } from '../../logger.js';
import { formatMoney, formatNumber } from '../../utils/format.js';
import { creditWallet } from '../economy/economyService.js';
import { findBestBreakthroughPill } from '../economy/shopService.js';
import {
  buildLadder,
  cumulativeXp,
  describeLevel,
  getStepForLevel,
  resolveAdvance,
  type LadderStep,
  type RealmInput,
} from './ladder.js';
import {
  collectApplicableMultipliers,
  combineMultipliers,
  computeFinalXp,
  isExcludedFromXp,
  type MultiplierMode,
} from './multipliers.js';
import { announceCultivationEvent } from './notifications.js';
import { resolveXpCurve } from './xpCurve.js';

export interface XpSource {
  readonly id: string;
  readonly applyModifiers: boolean;
}

export interface GrantXpContext {
  guild?: Guild | null;
  member?: GuildMember | null;
  channel?: TextBasedChannel | null;
  channelId?: string | null;
  parentChannelId?: string | null;
  roleIds?: readonly string[];
  allowSecluded?: boolean;
  finishSeclusionAt?: Date;
  incrementMessages?: boolean;
  incrementVoiceMinutes?: number;
}

export interface GrantXpResult {
  granted: boolean;
  amountGranted: number;
  oldLevel: number;
  newLevel: number;
  newXp: number;
  bottlenecked: boolean;
  stageUps: number[];
}

let cachedRealms: RealmInput[] | null = null;
let cachedLadder: LadderStep[] | null = null;

export async function getRealmsAndLadder(): Promise<{
  realms: RealmInput[];
  ladder: LadderStep[];
}> {
  if (cachedRealms && cachedLadder) {
    return { realms: cachedRealms, ladder: cachedLadder };
  }
  const rows = await prisma.realm.findMany({
    orderBy: { order: 'asc' },
    include: { stages: { orderBy: { stageIndex: 'asc' } } },
  });
  cachedRealms = rows;
  cachedLadder = buildLadder(rows);
  return { realms: cachedRealms, ladder: cachedLadder };
}

export function invalidateLadderCache(): void {
  cachedRealms = null;
  cachedLadder = null;
}

export async function getOrCreateCultivator(userId: string): Promise<Cultivator> {
  return await prisma.cultivator.upsert({
    where: { userId },
    create: { userId },
    update: {},
  });
}

export function isSecluded(c: Pick<Cultivator, 'secludedUntil'>, now: Date = new Date()): boolean {
  return Boolean(c.secludedUntil && c.secludedUntil.getTime() > now.getTime());
}

export function isInjured(c: Pick<Cultivator, 'injuredUntil'>, now: Date = new Date()): boolean {
  return Boolean(c.injuredUntil && c.injuredUntil.getTime() > now.getTime());
}

/** Guard shared by commands blocked during seclusion (e.g. breakthrough, mini-games). */
export async function assertNotSecluded(userId: string): Promise<void> {
  const c = await prisma.cultivator.findUnique({ where: { userId } });
  if (c && isSecluded(c)) {
    const ts = Math.floor(c.secludedUntil!.getTime() / 1000);
    throw new UserError(
      `Đạo hữu đang bế quan tu luyện (kết thúc <t:${ts}:R>). Không thể thực hiện hành động này!`,
    );
  }
}

export async function getActiveXpBoostMultiplier(
  userId: string,
  now: Date = new Date(),
): Promise<number> {
  const effects = await prisma.activeEffect.findMany({
    where: {
      userId,
      effectType: 'XP_BOOST',
      expiresAt: { gt: now },
    },
    select: { value: true },
  });
  if (effects.length === 0) return 1;
  return Math.max(1, ...effects.map((e) => e.value));
}

export async function getXpRank(userId: string, level: number, xp: number): Promise<number> {
  const higher = await prisma.cultivator.count({
    where: {
      OR: [{ level: { gt: level } }, { level, cultivationXp: { gt: xp } }],
    },
  });
  return higher + 1;
}

/**
 * Sync Discord roles so the member holds ONLY their current major realm role
 * and current sub-stage role (if configured), removing all other realm/stage roles.
 */
export async function syncCultivationRoles(
  member: GuildMember,
  newLevel?: number,
): Promise<void> {
  const me = member.guild.members.me;
  if (!me || !me.permissions.has(PermissionsBitField.Flags.ManageRoles)) {
    return;
  }

  if (member.user.bot || !(await canWriteRoles('cultivation'))) return;
  if(newLevel===undefined)newLevel=(await prisma.cultivator.findUnique({where:{userId:member.id}}))?.level??0;
  const cfg=await prisma.guildConfig.findUniqueOrThrow({where:{id:1}});
  const human=mortal(cfg.realmSettings);
  const admins=new Set((await prisma.adminRole.findMany()).map(a=>a.roleId));
  const realms=await prisma.realm.findMany({include:{stages:{orderBy:{stageIndex:'asc'}}}});
  const ladder=buildLadder(realms);
  const managedRoleIds = new Set<string>();
  for (const r of realms) {
    if (r.roleId) managedRoleIds.add(r.roleId);
    for (const st of r.stages ?? []) {
      if (st.roleId) managedRoleIds.add(st.roleId);
    }
  }
  if(human) managedRoleIds.add(human);
  if (managedRoleIds.size === 0) return;

  const targetStep = getStepForLevel(newLevel, ladder);
  const keepRoleIds = new Set<string>();
  if(!targetStep && human) keepRoleIds.add(human);
  if (targetStep?.realmRoleId) keepRoleIds.add(targetStep.realmRoleId);
  if (targetStep?.stageRoleId) keepRoleIds.add(targetStep.stageRoleId);

  const botHighest = me.roles.highest.position;

  const rolesToRemove = member.roles.cache
    .filter((role) => role.editable && !protectedRole(role,admins) && managedRoleIds.has(role.id) && !keepRoleIds.has(role.id) && role.position < botHighest)
    .map((role) => role.id);

  const rolesToAdd = Array.from(keepRoleIds).filter((rid) => {
    const role = member.guild.roles.cache.get(rid);
    return role && role.editable && !protectedRole(role,admins) && role.position < botHighest && !member.roles.cache.has(rid);
  });

  try {
    if (rolesToRemove.length > 0) {
      for (const id of rolesToRemove) if(await canWriteRoles('cultivation')) await member.roles.remove(id, 'Cultivation realm role sync');
    }
    if (rolesToAdd.length > 0) {
      for (const id of rolesToAdd) if(await canWriteRoles('cultivation')) await member.roles.add(id, 'Cultivation realm role sync');
    }
  } catch (err) {
    logger.warn(
      { err, userId: member.id, newLevel, rolesToAdd, rolesToRemove },
      'Failed to sync cultivation roles',
    );
  }
}

/**
 * Grant cultivation XP from any pluggable XpSource, applying exclusions,
 * channel/role multipliers (highest/stack), active XP boosts, bottleneck caps,
 * stage-up rewards, role sync, and announcements.
 */
export async function grantXp(
  userId: string,
  baseAmount: number,
  source: XpSource,
  context: GrantXpContext = {},
): Promise<GrantXpResult> {
  const cfg = await getGuildConfig();
  const now = new Date();
  let excluded = false;
  let amount = Math.max(0, Math.round(baseAmount));

  if (cfg.xpEnabled && source.applyModifiers) {
    const channelId = context.channelId ?? context.channel?.id ?? null;
    const parentChannelId = context.parentChannelId ?? null;
    const roleIds =
      context.roleIds ??
      (context.member ? Array.from(context.member.roles.cache.keys()) : []);

    const [exclusions, multiplierEntries, boostMult] = await Promise.all([
      prisma.xpExclusion.findMany(),
      prisma.xpMultiplier.findMany(),
      getActiveXpBoostMultiplier(userId, now),
    ]);

    excluded = isExcludedFromXp(channelId, parentChannelId, roleIds, exclusions);
    const applicable = collectApplicableMultipliers(
      channelId,
      parentChannelId,
      roleIds,
      multiplierEntries,
    );
    const mode: MultiplierMode = cfg.xpMultiplierMode === 'stack' ? 'stack' : 'highest';
    const combined = combineMultipliers(applicable, mode);
    amount = computeFinalXp(baseAmount, combined, boostMult);
  }

  const { ladder } = await getRealmsAndLadder();
  const curve = resolveXpCurve(cfg.xpCurvePreset);

  // Re-read progress under SQLite's write transaction, including the chat cooldown.
  const result = await prisma.$transaction(async (tx) => {
    const current = await tx.cultivator.upsert({
      where: { userId }, create: { userId }, update: {},
    });
    const skipped: GrantXpResult = {
      granted: false, amountGranted: 0, oldLevel: current.level, newLevel: current.level,
      newXp: current.cultivationXp, bottlenecked: false, stageUps: [],
    };
    // Claim only the session that was read by this command or scheduler tick.
    if (context.finishSeclusionAt) {
      if (current.secludedUntil?.getTime() !== context.finishSeclusionAt.getTime()) {
        return { skipped };
      }
      await tx.cultivator.update({
        where: { userId },
        data: { secludedUntil: null, seclusionStartedAt: null, seclusionHours: null },
      });
      if (amount <= 0) return { skipped };
    }
    if (!cfg.xpEnabled || excluded || (!context.allowSecluded && isSecluded(current, now))) {
      return { skipped };
    }
    if (context.incrementMessages && current.lastMessageXpAt &&
        now.getTime() - current.lastMessageXpAt.getTime() < cfg.messageXpCooldown * 1000) {
      await tx.cultivator.update({
        where: { userId }, data: { totalMessages: { increment: 1 } },
      });
      return { skipped };
    }

    const prevAdvance = resolveAdvance(current.cultivationXp, current.level, ladder, curve);

    // While bottlenecked, newly earned XP is throttled by bottleneckXpRate
    // (default 30%) to reward patience without ever discarding accumulated XP.
    const effectiveAmount = prevAdvance.bottlenecked
      ? Math.max(1, Math.round(amount * Math.max(0, cfg.bottleneckXpRate)))
      : amount;

    const advance = resolveAdvance(current.cultivationXp + effectiveAmount, current.level, ladder, curve);

    const dataToUpdate: {
      cultivationXp: number;
      level: number;
      lastMessageXpAt?: Date;
      totalMessages?: { increment: number };
      voiceMinutes?: { increment: number };
    } = {
      cultivationXp: advance.cappedXp,
      level: advance.newLevel,
    };

    if (context.incrementMessages) {
      dataToUpdate.lastMessageXpAt = now;
      dataToUpdate.totalMessages = { increment: 1 };
    }
    if (context.incrementVoiceMinutes && context.incrementVoiceMinutes > 0) {
      dataToUpdate.voiceMinutes = { increment: context.incrementVoiceMinutes };
    }

    await tx.cultivator.update({
      where: { userId },
      data: dataToUpdate,
    });

    const totalMoney = advance.stageUps.reduce((sum, lvl) => sum + cfg.stageUpMoneyReward * lvl, 0);
    if (totalMoney > 0) {
      await creditWallet(userId, totalMoney, 'STAGE_UP',
        `Lên cảnh giới ${describeLevel(advance.newLevel, ladder)}`, tx);
    }
    return { current, advance, prevAdvance, totalMoney };
  });
  if (result.skipped) return result.skipped;
  const { current, advance, prevAdvance, totalMoney } = result;

  // Discord calls must never hold a database transaction open.
  if (advance.stageUps.length > 0) {
    if (context.member) {
      await syncCultivationRoles(context.member, advance.newLevel);
    }

    const newLabel = describeLevel(advance.newLevel, ladder);
    const embed = new EmbedBuilder()
      .setColor(0xfee75c)
      .setTitle('✨ Tu vi tinh tiến!')
      .setDescription(
        [
          `Chúc mừng <@${userId}> đã đột phá tiểu cảnh giới, tiến nhập **${newLabel}** (Cấp **${advance.newLevel}**)!`,
          totalMoney > 0
            ? `Thưởng: ${formatMoney(totalMoney, cfg.currencyEmoji, cfg.currencyName)}`
            : '',
          advance.bottlenecked
            ? '\n⚠️ *Đạo hữu đã chạm bình cảnh đại cảnh giới — hãy dùng `/dotpha` để tiếp tục con đường tu tiên!*'
            : '',
        ]
          .filter(Boolean)
          .join('\n'),
      );

    await announceCultivationEvent({
      kind: 'stageUp',
      guild: context.guild,
      fallbackChannel: context.channel,
      requireConfiguredChannel: source.id !== 'message',
      embed,
      mentionUserId: userId,
      level: advance.newLevel,
    });
  } else if (advance.bottlenecked && !prevAdvance.bottlenecked && source.id === 'message') {
    // Notify once when newly hitting a bottleneck via chat.
    const embed = new EmbedBuilder()
      .setColor(0xe67e22)
      .setTitle('⚡ Đạt bình cảnh!')
      .setDescription(
        `<@${userId}> đã viên mãn tại **${describeLevel(advance.newLevel, ladder)}**!\nHãy dùng \`/dotpha\` để vượt qua bình cảnh bước sang đại cảnh giới mới.`,
      );
    await announceCultivationEvent({
      kind: 'bottleneck',
      guild: context.guild,
      fallbackChannel: context.channel,
      embed,
      mentionUserId: userId,
      level: advance.newLevel,
    });
  }

  return {
    granted: true,
    amountGranted: Math.max(0, advance.cappedXp - current.cultivationXp),
    oldLevel: current.level,
    newLevel: advance.newLevel,
    newXp: advance.cappedXp,
    bottlenecked: advance.bottlenecked,
    stageUps: advance.stageUps,
  };
}

/**
 * Find the strongest applicable breakthrough pill in the user's inventory.
 */
export async function findBreakthroughPill(
  userId: string,
  targetRealmId: number,
): Promise<{ itemId: number; name: string; bonusRate: number } | null> {
  return await findBestBreakthroughPill(userId, targetRealmId);
}

export async function adminSetXp(
  userId: string,
  xp: number,
  member: GuildMember | null,
): Promise<{ level: number; xp: number }> {
  const [{ ladder }, cfg] = await Promise.all([getRealmsAndLadder(), getGuildConfig()]);
  const curve = resolveXpCurve(cfg.xpCurvePreset);
  const safeXp = Math.max(0, Math.floor(xp));
  const previous=await prisma.cultivator.findUnique({where:{userId}});
  const current=previous?.level??0;
  const resolved = resolveAdvance(safeXp, safeXp>=cumulativeXp(current,ladder,curve)?current:0, ladder, curve);
  const level = resolved.newLevel;
  await prisma.cultivator.upsert({
    where: { userId },
    create: { userId, cultivationXp: safeXp, level },
    update: { cultivationXp: safeXp, level },
  });
  if (member) await syncCultivationRoles(member, level);
  return { level, xp: safeXp };
}

export async function adminSetLevel(
  userId: string,
  targetLevel: number,
  member: GuildMember | null,
): Promise<{ level: number; xp: number }> {
  const [{ ladder }, cfg] = await Promise.all([getRealmsAndLadder(), getGuildConfig()]);
  const curve = resolveXpCurve(cfg.xpCurvePreset);
  const clamped = Math.max(0, Math.floor(targetLevel));
  const xp = cumulativeXp(clamped, ladder, curve);
  const resolved = resolveAdvance(xp, clamped, ladder, curve);
  const level = resolved.newLevel;

  await prisma.cultivator.upsert({
    where: { userId },
    create: { userId, cultivationXp: xp, level },
    update: { cultivationXp: xp, level },
  });
  if (member) await syncCultivationRoles(member, level);
  return { level, xp };
}

export function formatRealmSummary(label: string, level: number, xp: number): string {
  return `**${label}** (Cấp ${level}) — ${formatNumber(xp)} tu vi`;
}
