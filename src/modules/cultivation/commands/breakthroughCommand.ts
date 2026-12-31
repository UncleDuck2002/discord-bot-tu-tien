import {
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  EmbedBuilder,
  MessageFlags,
  type ButtonInteraction,
  type Guild,
  type Message,
  type TextBasedChannel,
} from 'discord.js';
import { defineCommand } from '../../../core/command.js';
import { componentRouter } from '../../../core/componentRouter.js';
import { getGuildConfig } from '../../../db/configService.js';
import { prisma } from '../../../db/prisma.js';
import { UserError } from '../../../core/errors.js';
import { logger } from '../../../logger.js';
import { formatMoney, formatNumber } from '../../../utils/format.js';
import { formatTimestamp } from '../../../utils/time.js';
import {
  creditWallet,
  debitInTransaction,
  getOrCreateWallet,
} from '../../economy/economyService.js';
import { consumeBreakthroughPill } from '../../economy/shopService.js';
import {
  computeBreakthroughRate,
  computeFailurePenalty,
  computeProtectorBonus,
  resolveBreakthrough,
  rollRandomEvent,
} from '../breakthrough.js';
import {
  findBreakthroughPill,
  getOrCreateCultivator,
  getRealmsAndLadder,
  grantXp,
  isInjured,
  isSecluded,
  syncCultivationRoles,
} from '../cultivationService.js';
import { announceCultivationEvent } from '../notifications.js';
import { loadBreakthroughEvents } from '../eventsLoader.js';
import {
  cumulativeXp,
  describeLevel,
  resolveAdvance,
  xpForLevel,
  type RealmInput,
} from '../ladder.js';
import { resolveXpCurve } from '../xpCurve.js';
import { protectorXpSource } from '../sources/seclusionXpSource.js';

interface ActiveBreakthroughSession {
  realmSettings: string;
  userId: string;
  targetRealm: RealmInput;
  currentLevel: number;
  baseRate: number;
  pity: number;
  pillItemId: number | null;
  pillBonus: number;
  pillName: string | null;
  cost: number;
  protectors: Map<string, number>; // protectorUserId -> bonusRate
  maxProtectors: number;
  expiresAt: Date;
  channel: TextBasedChannel;
  guild: Guild | null;
  message: Message | null;
  timer: NodeJS.Timeout | null;
  resolved: boolean;
}

const activeSessions = new Map<string, ActiveBreakthroughSession>();

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function pct(value: number): string {
  return `${Math.round(value * 1000) / 10}%`;
}

function buildPreparationEmbed(
  session: ActiveBreakthroughSession,
  currencyEmoji: string,
  currencyName: string,
): EmbedBuilder {
  const bonuses = Array.from(session.protectors.values());
  const breakdown = computeBreakthroughRate({
    baseRate: session.baseRate,
    pity: session.pity,
    pillBonus: session.pillBonus,
    protectorBonuses: bonuses,
    eventModifier: 0,
  });

  const protectorLines =
    session.protectors.size === 0
      ? 'Chưa có đạo hữu nào hộ pháp.'
      : Array.from(session.protectors.entries())
          .map(([uid, bonus]) => `• <@${uid}> (+${pct(bonus)})`)
          .join('\n');

  return new EmbedBuilder()
    .setColor(0x9b59b6)
    .setTitle(`⚡ Chuẩn bị đột phá — ${session.targetRealm.name}`)
    .setDescription(
      [
        `<@${session.userId}> đang chuẩn bị trùng kích cảnh giới **${session.targetRealm.name}**!`,
        `Tự động bắt đầu: ${formatTimestamp(session.expiresAt, 'R')}`,
        session.cost > 0
          ? `Chi phí đột phá: ${formatMoney(session.cost, currencyEmoji, currencyName)}`
          : '',
        session.targetRealm.tribulationRequired
          ? `🌩️ *Cảnh giới này **bắt buộc vượt Thiên Kiếp (${session.targetRealm.tribulationBolts} đạo lôi)**!*`
          : '',
      ]
        .filter(Boolean)
        .join('\n'),
    )
    .addFields(
      {
        name: 'Tỉ lệ thành công hiện tại',
        value: [
          `Cơ bản: **${pct(breakdown.baseRate)}**`,
          breakdown.pity > 0 ? `Tích lũy thất bại: **+${pct(breakdown.pity)}**` : '',
          breakdown.pillBonus > 0
            ? `Đan dược (${session.pillName}): **+${pct(breakdown.pillBonus)}**`
            : '',
          breakdown.protectorTotal > 0 ? `Hộ pháp: **+${pct(breakdown.protectorTotal)}**` : '',
          `Tổng dự kiến: **${pct(breakdown.finalRate)}** (chưa tính biến cố ngẫu nhiên)`,
        ]
          .filter(Boolean)
          .join('\n'),
        inline: true,
      },
      {
        name: `Đạo hữu hộ pháp (${session.protectors.size}/${session.maxProtectors})`,
        value: protectorLines,
        inline: true,
      },
    );
}

function buildPreparationComponents(
  session: ActiveBreakthroughSession,
): ActionRowBuilder<ButtonBuilder>[] {
  return [
    new ActionRowBuilder<ButtonBuilder>().addComponents(
      new ButtonBuilder()
        .setCustomId(`dotpha:${session.userId}:protect`)
        .setLabel('Hộ pháp')
        .setEmoji('🛡️')
        .setStyle(ButtonStyle.Primary)
        .setDisabled(session.resolved || session.protectors.size >= session.maxProtectors),
      new ButtonBuilder()
        .setCustomId(`dotpha:${session.userId}:start`)
        .setLabel('Bắt đầu ngay')
        .setEmoji('⚡')
        .setStyle(ButtonStyle.Success)
        .setDisabled(session.resolved),
    ),
  ];
}

async function resolveSession(userId: string): Promise<void> {
  const session = activeSessions.get(userId);
  if (!session || session.resolved) return;
  session.resolved = true;
  if (session.timer) {
    clearTimeout(session.timer);
    session.timer = null;
  }
  try {
    await finishSession(session);
  } finally {
    activeSessions.delete(userId);
  }
}

async function finishSession(session: ActiveBreakthroughSession) {
  const { userId } = session;
  const cfg = await getGuildConfig();
  const { ladder } = await getRealmsAndLadder();
  const msg = session.message;
  const updateMsg = async (
    embed: EmbedBuilder,
    components: ActionRowBuilder<ButtonBuilder>[] = [],
  ) => {
    if (!msg) return;
    try {
      await msg.edit({ embeds: [embed], components });
    } catch (err) {
      logger.warn({ err, userId }, 'Failed to update breakthrough message');
    }
  };

  const events = loadBreakthroughEvents();
  // Commit every gameplay effect together, before displaying the tribulation.
  const settled = await prisma
    .$transaction(async (tx) => {
      const cultivator = await tx.cultivator.findUniqueOrThrow({ where: { userId } });
      const curve = resolveXpCurve(cfg.xpCurvePreset);
      const advance = resolveAdvance(cultivator.cultivationXp, cultivator.level, ladder, curve);
      if (
        (await tx.guildConfig.findUniqueOrThrow({where:{id:1}})).realmSettings!==session.realmSettings ||
        !advance.bottlenecked ||
        advance.newLevel !== session.currentLevel ||
        ladder.find((step) => step.level > advance.newLevel)?.realmId !== session.targetRealm.id ||
        isSecluded(cultivator) ||
        isInjured(cultivator)
      ) {
        throw new UserError('Trạng thái tu luyện đã thay đổi. Hãy mở lại phiên đột phá.');
      }
      if (session.cost > 0) {
        await debitInTransaction(
          tx,
          userId,
          session.cost,
          'BREAKTHROUGH',
          'Chi phí đột phá ' + session.targetRealm.name,
        );
      }
      // Consume breakthrough pill atomically if one was reserved for this session.
      let activePillBonus = session.pillBonus;
      let activePillName = session.pillName;
      if (session.pillItemId !== null) {
        const consumed = await consumeBreakthroughPill(tx, userId, session.pillItemId);
        if (!consumed) {
          activePillBonus = 0;
          activePillName = null;
        }
      }

      // Roll random event.

      const event = rollRandomEvent(events, cfg.randomEventChance);
      const eventModifier = event?.rateModifier ?? 0;

      if (cfg.xpEnabled && event?.xpRewardPct && event.xpRewardPct > 0) {
        const bonus = Math.round(
          xpForLevel(session.currentLevel, ladder, curve) * event.xpRewardPct,
        );
        if (bonus > 0)
          cultivator.cultivationXp += Math.max(
            1,
            Math.round(bonus * Math.max(0, cfg.bottleneckXpRate)),
          );
      }
      const breakdown = computeBreakthroughRate({
        baseRate: session.baseRate,
        pity: session.pity,
        pillBonus: activePillBonus,
        protectorBonuses: Array.from(session.protectors.values()),
        eventModifier,
      });

      const result = resolveBreakthrough({
        finalRate: breakdown.finalRate,
        baseRate: breakdown.baseRate,
        tribulationRequired: session.targetRealm.tribulationRequired,
        tribulationBolts: session.targetRealm.tribulationBolts,
        randomTribulationChance: cfg.randomTribulationChance,
        tribulationBoltBaseRate: cfg.tribulationBoltBaseRate,
        severeFailChance: cfg.severeFailChance,
        event,
      });

      const details = { result, event, eventModifier, breakdown, activePillName, activePillBonus };
      if (result.outcome === 'success') {
        const newLevel = session.currentLevel + 1;
        const newFloorXp = Math.max(
          cultivator.cultivationXp,
          cumulativeXp(newLevel, ladder, resolveXpCurve(cfg.xpCurvePreset)),
        );
        await tx.cultivator.update({
          where: { userId },
          data: {
            level: newLevel,
            cultivationXp: newFloorXp,
            breakthroughPity: 0,
            injuredUntil: null,
          },
        });

        const baseReward = cfg.breakthroughMoneyReward * session.targetRealm.order;
        const finalReward = result.triggeredTribulation
          ? Math.round(baseReward * cfg.tribulationRewardMultiplier)
          : baseReward;

        if (finalReward > 0) {
          await creditWallet(
            userId,
            finalReward,
            result.triggeredTribulation ? 'TRIBULATION' : 'BREAKTHROUGH',
            `Đột phá thành công ${session.targetRealm.name}`,
            tx,
          );
        }

        return { ...details, newLevel, finalReward, penalty: null };
      }
      // Handle normal fail or severe fail.
      const penalty = computeFailurePenalty(
        result.outcome,
        session.currentLevel,
        cultivator.cultivationXp,
        cultivator.breakthroughPity,
        ladder,
        cfg,
        new Date(),
        Math.random,
        resolveXpCurve(cfg.xpCurvePreset),
      );

      await tx.cultivator.update({
        where: { userId },
        data: {
          level: penalty.newLevel,
          cultivationXp: penalty.newXp,
          breakthroughPity: penalty.newPity,
          injuredUntil: penalty.injuredUntil,
        },
      });

      return { ...details, penalty };
    })
    .catch(async (err: unknown) => {
      await updateMsg(
        new EmbedBuilder()
          .setColor(0xed4245)
          .setTitle('Đột phá bị hủy')
          .setDescription(
            err instanceof UserError ? err.message : 'Không thể lưu kết quả đột phá.',
          ),
      );
      if (!(err instanceof UserError)) throw err;
      return null;
    });
  if (!settled) return;
  const { result, event, eventModifier, breakdown, activePillName, activePillBonus, penalty } =
    settled;
  // Dramatic step-by-step Heavenly Tribulation rendering.
  if (result.triggeredTribulation && result.tribulation) {
    const trib = result.tribulation;
    const shown: string[] = [];
    for (let i = 0; i < trib.bolts.length; i++) {
      const ok = trib.bolts[i]!;
      shown.push(
        ok
          ? `⚡ Đạo lôi ${i + 1}/${trib.totalBolts}: **Chống đỡ thành công!**`
          : `💥 Đạo lôi ${i + 1}/${trib.totalBolts}: **Bị đánh gục!**`,
      );
      const tribEmbed = new EmbedBuilder()
        .setColor(0xf1c40f)
        .setTitle(`🌩️ Thiên Kiếp giáng lâm — <@${userId}>`)
        .setDescription(
          [
            `Cảnh giới mục tiêu: **${session.targetRealm.name}** (${trib.totalBolts} đạo lôi, tỉ lệ mỗi đạo: **${pct(trib.boltRate)}**)`,
            event ? `\n🎲 Biến cố: **${event.name}** — ${event.description}` : '',
            '',
            shown.join('\n'),
          ]
            .filter(Boolean)
            .join('\n'),
        );
      await updateMsg(tribEmbed);
      await sleep(1500);
    }
  }

  const member = session.guild ? await session.guild.members.fetch(userId).catch(() => null) : null;

  if (penalty === null) {
    const { newLevel, finalReward } = settled;
    if (member) await syncCultivationRoles(member, (await getOrCreateCultivator(userId)).level);
    const newLabel = describeLevel(newLevel, ladder);
    const successEmbed = new EmbedBuilder()
      .setColor(0x57f287)
      .setTitle(
        result.triggeredTribulation
          ? '🌟 Độ kiếp thành công! Thiên địa đồng chúc!'
          : '✨ Đột phá đại cảnh giới thành công!',
      )
      .setDescription(
        [
          `Chúc mừng <@${userId}> đã tiến nhập **${newLabel}** (Cấp **${newLevel}**)!`,
          event
            ? `🎲 Biến cố: **${event.name}** (${eventModifier >= 0 ? '+' : ''}${pct(eventModifier)}) — ${event.description}`
            : '',
          `Tỉ lệ cuối cùng: **${pct(breakdown.finalRate)}**`,
          activePillName ? `💊 Đã tiêu thụ: **${activePillName}** (+${pct(activePillBonus)})` : '',
          finalReward > 0
            ? `Thưởng đột phá: ${formatMoney(finalReward, cfg.currencyEmoji, cfg.currencyName)}${result.triggeredTribulation ? ' *(đã nhân thưởng vượt kiếp)*' : ''}`
            : '',
        ]
          .filter(Boolean)
          .join('\n'),
      );

    await updateMsg(successEmbed);
    await announceCultivationEvent({
      kind: result.triggeredTribulation ? 'tribulation' : 'breakthroughSuccess',
      guild: session.guild,
      requireConfiguredChannel: true,
      embed: successEmbed,
      mentionUserId: userId,
      level: newLevel,
    });
    return;
  }

  if (penalty.droppedStage && member) {
    await syncCultivationRoles(member, (await getOrCreateCultivator(userId)).level);
  }

  const isSevere = result.outcome === 'severe_fail';
  const failEmbed = new EmbedBuilder()
    .setColor(isSevere ? 0x992d22 : 0xed4245)
    .setTitle(
      isSevere
        ? result.triggeredTribulation
          ? '💀 Độ kiếp thất bại! Trọng thương!'
          : '🩸 Đột phá thất bại thảm khốc!'
        : '💔 Đột phá thất bại!',
    )
    .setDescription(
      [
        `<@${userId}> đột phá **${session.targetRealm.name}** không thành công.`,
        event
          ? `🎲 Biến cố: **${event.name}** (${eventModifier >= 0 ? '+' : ''}${pct(eventModifier)}) — ${event.description}`
          : '',
        result.triggeredTribulation ? '' : `Tỉ lệ cuối cùng: **${pct(breakdown.finalRate)}**`,
        `Tu vi tổn thất: **-${formatNumber(penalty.xpLost)}**`,
        penalty.droppedStage
          ? `⚠️ **Tụt ${penalty.levelsDropped} cấp** xuống **${describeLevel(penalty.newLevel, ladder)}**!`
          : '',
        `Dưỡng thương đến: ${formatTimestamp(penalty.injuredUntil, 'R')}`,
        `Tích lũy tỉ lệ lần sau: **+${pct(penalty.newPity)}**`,
      ]
        .filter(Boolean)
        .join('\n'),
    );

  await updateMsg(failEmbed);
  await announceCultivationEvent({
    kind: result.triggeredTribulation ? 'tribulation' : 'breakthroughFail',
    guild: session.guild,
    requireConfiguredChannel: true,
    embed: failEmbed,
    mentionUserId: userId,
    level: penalty.newLevel,
  });
}

async function handleBreakthroughButton(interaction: ButtonInteraction): Promise<void> {
  const parts = interaction.customId.split(':');
  const ownerId = parts[1] ?? '';
  const action = parts[2] ?? '';
  const session = activeSessions.get(ownerId);

  if (
    !session ||
    session.resolved ||
    (session.message && interaction.message.id !== session.message.id)
  ) {
    await interaction.reply({
      content: 'Phiên đột phá này đã kết thúc.',
      flags: MessageFlags.Ephemeral,
    });
    return;
  }

  const cfg = await getGuildConfig();

  if (action === 'start') {
    if (interaction.user.id !== ownerId) {
      await interaction.reply({
        content: 'Chỉ người đang đột phá mới có thể bắt đầu ngay!',
        flags: MessageFlags.Ephemeral,
      });
      return;
    }
    await interaction.deferUpdate();
    if (activeSessions.get(ownerId) === session) await resolveSession(ownerId);
    return;
  }

  if (action === 'protect') {
    if (interaction.user.id === ownerId) {
      await interaction.reply({
        content: 'Đạo hữu không thể tự hộ pháp cho chính mình!',
        flags: MessageFlags.Ephemeral,
      });
      return;
    }
    if (session.protectors.has(interaction.user.id)) {
      await interaction.reply({
        content: 'Đạo hữu đã hộ pháp cho phiên đột phá này rồi!',
        flags: MessageFlags.Ephemeral,
      });
      return;
    }
    if (session.protectors.size >= session.maxProtectors) {
      await interaction.reply({
        content: 'Đã đủ số đạo hữu hộ pháp tối đa.',
        flags: MessageFlags.Ephemeral,
      });
      return;
    }

    const protector = await getOrCreateCultivator(interaction.user.id);
    const now = new Date();
    if (
      protector.lastProtectAt &&
      now.getTime() - protector.lastProtectAt.getTime() < cfg.protectorCooldownSec * 1000
    ) {
      const readyAt = new Date(protector.lastProtectAt.getTime() + cfg.protectorCooldownSec * 1000);
      await interaction.reply({
        content: `Linh lực đạo hữu chưa hồi phục để hộ pháp. Thử lại ${formatTimestamp(readyAt, 'R')}.`,
        flags: MessageFlags.Ephemeral,
      });
      return;
    }

    if (
      session.resolved ||
      session.protectors.has(interaction.user.id) ||
      session.protectors.size >= session.maxProtectors
    ) {
      await interaction.reply({
        content: 'Phiên đã kết thúc hoặc không thể nhận thêm hộ pháp.',
        flags: MessageFlags.Ephemeral,
      });
      return;
    }
    const bonus = computeProtectorBonus(protector.level, session.currentLevel, cfg);
    session.protectors.set(interaction.user.id, bonus);

    await prisma.cultivator.update({
      where: { userId: interaction.user.id },
      data: { lastProtectAt: now },
    });

    if (cfg.protectorXpReward > 0) {
      await grantXp(interaction.user.id, cfg.protectorXpReward, protectorXpSource, {
        guild: interaction.guild,
        member: null,
        allowSecluded: true,
      });
    }

    await interaction.update({
      embeds: [buildPreparationEmbed(session, cfg.currencyEmoji, cfg.currencyName)],
      components: buildPreparationComponents(session),
    });
    await interaction.followUp({
      content: `🛡️ Đạo hữu đã hộ pháp thành công (+${pct(bonus)} tỉ lệ đột phá) và nhận **+${formatNumber(cfg.protectorXpReward)}** tu vi!`,
      flags: MessageFlags.Ephemeral,
    });
  }
}

export function registerBreakthroughComponents(): void {
  componentRouter.registerButton('dotpha', handleBreakthroughButton);
}

export const dotPhaCommand = defineCommand({
  name: 'dotpha',
  description: 'Trùng kích bình cảnh để đột phá lên đại cảnh giới tiếp theo',
  category: 'leveling',
  aliases: ['dp', 'breakthrough'],
  cooldownSec: 5,
  options: [
    {
      name: 'dung_dan',
      description: 'Tự động dùng đan dược đột phá nếu có trong túi trữ vật',
      type: 'boolean',
    },
  ],
  async execute(ctx) {
    if (!ctx.channel) return;
    if (activeSessions.has(ctx.user.id)) {
      await ctx.reply({
        content: 'Đạo hữu đang có một phiên đột phá chưa kết thúc!',
        ephemeral: true,
      });
      return;
    }

    const cfg = await getGuildConfig();
    const [{ realms, ladder }, cultivator, wallet] = await Promise.all([
      getRealmsAndLadder(),
      getOrCreateCultivator(ctx.user.id),
      getOrCreateWallet(ctx.user.id),
    ]);

    const now = new Date();
    if (isSecluded(cultivator, now)) {
      await ctx.reply({
        content: `Đạo hữu đang bế quan! Kết thúc: ${formatTimestamp(cultivator.secludedUntil!, 'R')}.`,
        ephemeral: true,
      });
      return;
    }
    if (isInjured(cultivator, now)) {
      await ctx.reply({
        content: `Đạo hữu đang dưỡng thương, chưa thể đột phá! Hồi phục: ${formatTimestamp(cultivator.injuredUntil!, 'R')}.`,
        ephemeral: true,
      });
      return;
    }

    const advance = resolveAdvance(
      cultivator.cultivationXp,
      cultivator.level,
      ladder,
      resolveXpCurve(cfg.xpCurvePreset),
    );
    if (!advance.bottlenecked) {
      await ctx.reply({
        content:
          ladder.length === 0
            ? 'Server chưa cấu hình đại cảnh giới nào để đột phá.'
            : `Đạo hữu chưa chạm bình cảnh tại **${describeLevel(advance.newLevel, ladder)}**. Hãy tích lũy thêm tu vi!`,
        ephemeral: true,
      });
      return;
    }

    const nextStep = ladder.find((s) => s.level > advance.newLevel);
    const targetRealm = nextStep ? realms.find((r) => r.id === nextStep.realmId) : undefined;
    if (!targetRealm) {
      await ctx.reply({ content: 'Không tìm thấy cảnh giới tiếp theo.', ephemeral: true });
      return;
    }

    if (targetRealm.breakthroughCost > 0 && wallet.wallet < targetRealm.breakthroughCost) {
      await ctx.reply({
        content: `Không đủ linh thạch trong túi! Đột phá **${targetRealm.name}** cần ${formatMoney(targetRealm.breakthroughCost, cfg.currencyEmoji, cfg.currencyName)}, hiện có ${formatMoney(wallet.wallet, cfg.currencyEmoji, cfg.currencyName)}.`,
        ephemeral: true,
      });
      return;
    }

    const usePill = ctx.options.getBoolean('dung_dan', false) ?? true;
    const pill = usePill ? await findBreakthroughPill(ctx.user.id, targetRealm.id) : null;

    const session: ActiveBreakthroughSession = {
      realmSettings:cfg.realmSettings,
      userId: ctx.user.id,
      targetRealm,
      currentLevel: advance.newLevel,
      baseRate: targetRealm.baseBreakthroughRate,
      pity: cultivator.breakthroughPity,
      pillItemId: pill?.itemId ?? null,
      pillBonus: pill?.bonusRate ?? 0,
      pillName: pill?.name ?? null,
      cost: targetRealm.breakthroughCost,
      protectors: new Map(),
      maxProtectors: cfg.protectorMaxCount,
      expiresAt: new Date(now.getTime() + cfg.protectorWindowSec * 1000),
      channel: ctx.channel,
      guild: ctx.guild,
      message: null,
      timer: null,
      resolved: false,
    };

    if (activeSessions.has(ctx.user.id)) throw new UserError('Đã có phiên đột phá đang diễn ra.');
    activeSessions.set(ctx.user.id, session);
    const sent = await ctx
      .reply({
        embeds: [buildPreparationEmbed(session, cfg.currencyEmoji, cfg.currencyName)],
        components: buildPreparationComponents(session),
      })
      .catch((err) => {
        activeSessions.delete(ctx.user.id);
        throw err;
      });

    if (sent && 'edit' in sent) {
      session.message = sent as Message;
    }

    if (session.resolved) return;
    session.timer = setTimeout(() => {
      void resolveSession(ctx.user.id).catch((err) =>
        logger.error({ err }, 'Breakthrough settlement failed'),
      );
    }, cfg.protectorWindowSec * 1000);
  },
});
