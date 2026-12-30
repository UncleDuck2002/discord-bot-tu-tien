import { AttachmentBuilder, EmbedBuilder } from 'discord.js';
import { defineCommand } from '../../../core/command.js';
import { sendPaginatedEmbed } from '../../../core/pagination.js';
import { getGuildConfig } from '../../../db/configService.js';
import { prisma } from '../../../db/prisma.js';
import { formatNumber } from '../../../utils/format.js';
import { formatTimestamp } from '../../../utils/time.js';
import {
  getOrCreateCultivator,
  getRealmsAndLadder,
  getXpRank,
  grantXp,
  isInjured,
  isSecluded,
} from '../cultivationService.js';
import { cumulativeXp, describeLevel, resolveAdvance, xpForLevel } from '../ladder.js';
import { renderRankCard } from '../rankCard.js';
import { seclusionXpSource } from '../sources/seclusionXpSource.js';
import { resolveXpCurve } from '../xpCurve.js';

export const tuviCommand = defineCommand({
  name: 'tuvi',
  description: 'Xem thẻ tu vi, cảnh giới và hạng tu luyện',
  category: 'leveling',
  aliases: ['rank', 'tv'],
  dmAllowed: true,
  cooldownSec: 5,
  options: [
    {
      name: 'user',
      description: 'Đạo hữu muốn xem (mặc định là bạn)',
      type: 'user',
    },
  ],
  async execute(ctx) {
    await ctx.defer();
    const target = ctx.options.getUser('user', false) ?? ctx.user;
    const member = ctx.guild
      ? await ctx.guild.members.fetch(target.id).catch(() => null)
      : null;

    const [cultivator, { ladder }, cfgCurve] = await Promise.all([
      getOrCreateCultivator(target.id),
      getRealmsAndLadder(),
      getGuildConfig(),
    ]);
    const curve = resolveXpCurve(cfgCurve.xpCurvePreset);

    const now = new Date();
    const advance = resolveAdvance(cultivator.cultivationXp, cultivator.level, ladder, curve);
    const displayLevel = advance.newLevel;
    const rank = await getXpRank(target.id, displayLevel, cultivator.cultivationXp);
    const isMaxRealm = false;

    const currentFloor = cumulativeXp(displayLevel, ladder, curve);
    const neededStageXp = xpForLevel(displayLevel + 1, ladder, curve);
    const currentStageXp = Math.max(0, cultivator.cultivationXp - currentFloor);
    const progressPct =
      isMaxRealm || advance.bottlenecked
        ? 100
        : neededStageXp > 0
          ? (currentStageXp / neededStageXp) * 100
          : 0;

    let statusText: string | null = null;
    if (isSecluded(cultivator, now)) {
      const remainingMin = Math.max(
        1,
        Math.ceil((cultivator.secludedUntil!.getTime() - now.getTime()) / 60_000),
      );
      statusText = `Đang bế quan (còn ~${remainingMin} phút)`;
    } else if (isInjured(cultivator, now)) {
      const remainingMin = Math.max(
        1,
        Math.ceil((cultivator.injuredUntil!.getTime() - now.getTime()) / 60_000),
      );
      statusText = `Đang dưỡng thương (còn ~${remainingMin} phút)`;
    }

    const buffer = await renderRankCard({
      displayName: member?.displayName ?? target.displayName,
      username: target.username,
      avatarUrl: target.displayAvatarURL({ extension: 'png', size: 256 }),
      realmLabel: describeLevel(displayLevel, ladder),
      level: displayLevel,
      rank,
      currentStageXp,
      neededStageXp,
      totalXp: cultivator.cultivationXp,
      progressPct,
      bottlenecked: advance.bottlenecked,
      isMaxRealm,
      statusText,
    });

    const attachment = new AttachmentBuilder(buffer, { name: 'tuvi.png' });
    await ctx.editReply({ files: [attachment] });
  },
});

export const bangXepHangCommand = defineCommand({
  name: 'bangxephang',
  description: 'Xem bảng xếp hạng tu vi hoặc linh thạch',
  category: 'leveling',
  aliases: ['bxh', 'leaderboard', 'lb'],
  cooldownSec: 5,
  options: [
    {
      name: 'loai',
      description: 'Loại bảng xếp hạng',
      type: 'string',
      choices: [
        { name: 'Tu vi & Cảnh giới', value: 'tuvi' },
        { name: 'Linh thạch (Túi + Động phủ)', value: 'linhthach' },
      ],
    },
  ],
  async execute(ctx) {
    const loai = ctx.options.getString('loai', false) ?? 'tuvi';
    const pageSize = 10;

    if (loai === 'linhthach') {
      const cfg = await getGuildConfig();
      const totalItems = await prisma.wallet.count();
      if (totalItems === 0) {
        await ctx.reply({
          content: 'Chưa có đạo hữu nào trên bảng xếp hạng linh thạch.',
          ephemeral: true,
        });
        return;
      }

      await sendPaginatedEmbed({
        ctx,
        totalItems,
        pageSize,
        async buildEmbed(page, totalPages) {
          const offset = page * pageSize;
          const rows = await prisma.$queryRaw<
            Array<{ userId: string; wallet: number; bank: number; total: bigint | number }>
          >`SELECT userId, wallet, bank, (wallet + bank) AS total FROM Wallet ORDER BY total DESC LIMIT ${pageSize} OFFSET ${offset}`;

          const lines = rows.map((row, idx) => {
            const rank = offset + idx + 1;
            const medal = rank === 1 ? '🥇' : rank === 2 ? '🥈' : rank === 3 ? '🥉' : `**#${rank}**`;
            const total = Number(row.total);
            return `${medal} <@${row.userId}> — ${cfg.currencyEmoji} **${formatNumber(total)}** ${cfg.currencyName} *(túi: ${formatNumber(Number(row.wallet))} • động phủ: ${formatNumber(Number(row.bank))})*`;
          });

          return new EmbedBuilder()
            .setColor(0xf59e0b)
            .setTitle('💰 Bảng Xếp Hạng Linh Thạch')
            .setDescription(lines.join('\n'))
            .setFooter({ text: `Trang ${page + 1}/${totalPages} • Tổng ${totalItems} đạo hữu` });
        },
      });
      return;
    }

    const totalItems = await prisma.cultivator.count();
    if (totalItems === 0) {
      await ctx.reply({ content: 'Chưa có đạo hữu nào trên bảng xếp hạng tu vi.', ephemeral: true });
      return;
    }

    const { ladder } = await getRealmsAndLadder();

    await sendPaginatedEmbed({
      ctx,
      totalItems,
      pageSize,
      async buildEmbed(page, totalPages) {
        const rows = await prisma.cultivator.findMany({
          orderBy: [{ level: 'desc' }, { cultivationXp: 'desc' }],
          skip: page * pageSize,
          take: pageSize,
        });

        const lines = rows.map((row, idx) => {
          const rank = page * pageSize + idx + 1;
          const medal = rank === 1 ? '🥇' : rank === 2 ? '🥈' : rank === 3 ? '🥉' : `**#${rank}**`;
          const realmLabel = describeLevel(row.level, ladder);
          return `${medal} <@${row.userId}> — **${realmLabel}** (Cấp ${row.level}) • ${formatNumber(row.cultivationXp)} tu vi`;
        });

        return new EmbedBuilder()
          .setColor(0x14b8a6)
          .setTitle('📜 Bảng Xếp Hạng Tu Vi')
          .setDescription(lines.join('\n'))
          .setFooter({ text: `Trang ${page + 1}/${totalPages} • Tổng ${totalItems} đạo hữu` });
      },
    });
  },
});

export const betQuanCommand = defineCommand({
  name: 'betquan',
  description: 'Bế quan tu luyện để nhận tu vi theo thời gian',
  category: 'leveling',
  aliases: ['bq', 'seclude'],
  cooldownSec: 3,
  subcommands: [
    {
      name: 'batdau',
      description: 'Bắt đầu bế quan (không nhận tu vi chat/voice và không chơi mini-game)',
      options: [
        {
          name: 'gio',
          description: 'Số giờ bế quan',
          type: 'integer',
          required: true,
          minValue: 1,
          maxValue: 24,
        },
      ],
    },
    {
      name: 'xuatquan',
      description: 'Xuất quan sớm (mặc định mất phần thưởng bế quan)',
    },
    {
      name: 'trangthai',
      description: 'Kiểm tra trạng thái bế quan hiện tại',
    },
  ],
  async execute(ctx) {
    const sub = ctx.options.getSubcommand(true);
    const cfg = await getGuildConfig();
    const cultivator = await getOrCreateCultivator(ctx.user.id);
    const now = new Date();

    if (sub === 'trangthai') {
      if (!isSecluded(cultivator, now)) {
        await ctx.reply({
          content: `Đạo hữu hiện không bế quan.\nDùng \`/betquan batdau <gio>\` (${cfg.seclusionMinHours}–${cfg.seclusionMaxHours} giờ, mỗi giờ **${formatNumber(cfg.seclusionXpPerHour)}** tu vi).`,
          ephemeral: true,
        });
        return;
      }
      const total = cultivator.seclusionHours ?? 1;
      await ctx.reply({
        content: `🧘 Đạo hữu đang bế quan **${total} giờ**.\nDự kiến xuất quan: ${formatTimestamp(cultivator.secludedUntil!, 'F')} (${formatTimestamp(cultivator.secludedUntil!, 'R')}).`,
        ephemeral: true,
      });
      return;
    }

    if (sub === 'batdau') {
      if (cultivator.secludedUntil && !isSecluded(cultivator, now)) {
        await ctx.reply({ content: 'Đang xử lý phần thưởng bế quan trước. Hãy thử lại sau ít giây.', ephemeral: true });
        return;
      }
      if (isSecluded(cultivator, now)) {
        await ctx.reply({
          content: `Đạo hữu đang bế quan rồi! Kết thúc: ${formatTimestamp(cultivator.secludedUntil!, 'R')}.`,
          ephemeral: true,
        });
        return;
      }
      const hours = ctx.options.getInteger('gio', true) ?? 0;
      if (hours < cfg.seclusionMinHours || hours > cfg.seclusionMaxHours) {
        await ctx.reply({
          content: `Số giờ bế quan phải từ **${cfg.seclusionMinHours}** đến **${cfg.seclusionMaxHours}** giờ.`,
          ephemeral: true,
        });
        return;
      }

      const endAt = new Date(now.getTime() + hours * 3600 * 1000);
      await prisma.cultivator.update({
        where: { userId: ctx.user.id, secludedUntil: null },
        data: {
          seclusionStartedAt: now,
          secludedUntil: endAt,
          seclusionHours: hours,
        },
      });

      const estimated = cfg.seclusionXpPerHour * hours;
      const embed = new EmbedBuilder()
        .setColor(0x14b8a6)
        .setTitle('🧘 Bắt đầu bế quan!')
        .setDescription(
          [
            `Đạo hữu đã đóng cửa động phủ bế quan trong **${hours} giờ**.`,
            `Dự kiến xuất quan: ${formatTimestamp(endAt, 'F')} (${formatTimestamp(endAt, 'R')})`,
            `Tu vi cơ bản dự kiến: **+${formatNumber(estimated)}** (được nhân thêm nếu có đan/buff XP boost)`,
            '',
            '*Lưu ý: Trong khi bế quan sẽ không nhận tu vi chat/voice, không thể đột phá hay chơi mini-game. Xuất quan sớm sẽ mất phần thưởng!*',
          ].join('\n'),
        );

      await ctx.reply({ embeds: [embed] });
      return;
    }

    if (sub === 'xuatquan') {
      if (!isSecluded(cultivator, now)) {
        await ctx.reply({ content: 'Đạo hữu hiện không ở trong trạng thái bế quan.', ephemeral: true });
        return;
      }

      const started = cultivator.seclusionStartedAt ?? now;
      const elapsedHours = Math.max(0, (now.getTime() - started.getTime()) / 3_600_000);
      const reward = Math.round(elapsedHours * cfg.seclusionXpPerHour * cfg.seclusionEarlyExitRatio);

      const res = await grantXp(ctx.user.id, reward, seclusionXpSource, {
        guild: ctx.guild,
        member: ctx.member,
        allowSecluded: true,
        finishSeclusionAt: cultivator.secludedUntil!,
      });
      if (reward > 0 && res.granted) {
        await ctx.reply({
          content: `Đạo hữu đã cưỡng ép xuất quan sớm và giữ lại được **+${formatNumber(res.amountGranted)}** tu vi.`,
        });
      } else {
        await ctx.reply({
          content: 'Đạo hữu đã cưỡng ép xuất quan sớm! Công lực tan biến, không nhận được tu vi.',
        });
      }
    }
  },
});
