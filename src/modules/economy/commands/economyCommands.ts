import { EmbedBuilder } from 'discord.js';
import { defineCommand } from '../../../core/command.js';
import { getGuildConfig } from '../../../db/configService.js';
import { prisma } from '../../../db/prisma.js';
import { formatMoney, formatNumber } from '../../../utils/format.js';
import { formatTimestamp } from '../../../utils/time.js';
import {
  attemptRob,
  claimDaily,
  claimWeekly,
  depositToBank,
  getOrCreateWallet,
  performWork,
  transferMoney,
  withdrawFromBank,
} from '../economyService.js';

export const tuiCommand = defineCommand({
  name: 'tui',
  description: 'Xem số linh thạch trong Túi linh thạch, Động phủ và hiệu ứng đang kích hoạt',
  category: 'economy',
  aliases: ['balance', 'bal', 'linhthach'],
  dmAllowed: true,
  cooldownSec: 3,
  options: [
    {
      name: 'user',
      description: 'Đạo hữu muốn xem (mặc định là bạn)',
      type: 'user',
    },
  ],
  async execute(ctx) {
    const target = ctx.options.getUser('user', false) ?? ctx.user;
    const cfg = await getGuildConfig();
    const now = new Date();
    const [wallet, effects] = await Promise.all([
      getOrCreateWallet(target.id),
      prisma.activeEffect.findMany({
        where: { userId: target.id, expiresAt: { gt: now } },
        orderBy: { expiresAt: 'asc' },
      }),
    ]);

    const total = wallet.wallet + wallet.bank;
    const embed = new EmbedBuilder()
      .setColor(0x38bdf8)
      .setTitle(`💼 Tài sản — ${target.displayName}`)
      .setThumbnail(target.displayAvatarURL({ size: 128 }))
      .addFields(
        {
          name: 'Túi linh thạch',
          value: formatMoney(wallet.wallet, cfg.currencyEmoji, cfg.currencyName),
          inline: true,
        },
        {
          name: 'Động phủ (an toàn)',
          value: formatMoney(wallet.bank, cfg.currencyEmoji, cfg.currencyName),
          inline: true,
        },
        {
          name: 'Tổng tài sản',
          value: formatMoney(total, cfg.currencyEmoji, cfg.currencyName),
          inline: false,
        },
        {
          name: 'Chuỗi điểm danh',
          value: `Ngày: **${wallet.dailyStreak}** • Tuần: **${wallet.weeklyStreak}**`,
          inline: false,
        },
      );

    if (effects.length > 0) {
      const effectLines = effects.map((e) => {
        const label =
          e.effectType === 'XP_BOOST'
            ? `⚡ Đan tu vi **×${e.value}**`
            : e.effectType === 'WALLET_LOCK'
              ? '🛡️ Hộ thân trận (chống cướp)'
              : e.effectType;
        return `• ${label} — hết hạn ${formatTimestamp(e.expiresAt, 'R')}`;
      });
      embed.addFields({ name: 'Hiệu ứng đang kích hoạt', value: effectLines.join('\n') });
    }

    await ctx.reply({ embeds: [embed] });
  },
});

export const guiDongPhuCommand = defineCommand({
  name: 'guidongphu',
  description: 'Cất linh thạch từ Túi linh thạch vào Động phủ cho an toàn',
  category: 'economy',
  aliases: ['dep', 'deposit'],
  cooldownSec: 2,
  options: [
    {
      name: 'soluong',
      description: 'Số lượng cần gửi hoặc "all"',
      type: 'string',
      required: true,
    },
  ],
  async execute(ctx) {
    const raw = ctx.options.getString('soluong', true) ?? '';
    const cfg = await getGuildConfig();
    const { wallet, amount } = await depositToBank(ctx.user.id, raw);
    await ctx.reply({
      content: `Đã cất ${formatMoney(amount, cfg.currencyEmoji, cfg.currencyName)} vào Động phủ!\nTúi linh thạch: **${formatNumber(wallet.wallet)}** • Động phủ: **${formatNumber(wallet.bank)}**`,
    });
  },
});

export const rutDongPhuCommand = defineCommand({
  name: 'rutdongphu',
  description: 'Rút linh thạch từ Động phủ ra Túi linh thạch',
  category: 'economy',
  aliases: ['with', 'withdraw'],
  cooldownSec: 2,
  options: [
    {
      name: 'soluong',
      description: 'Số lượng cần rút hoặc "all"',
      type: 'string',
      required: true,
    },
  ],
  async execute(ctx) {
    const raw = ctx.options.getString('soluong', true) ?? '';
    const cfg = await getGuildConfig();
    const { wallet, amount } = await withdrawFromBank(ctx.user.id, raw);
    await ctx.reply({
      content: `Đã rút ${formatMoney(amount, cfg.currencyEmoji, cfg.currencyName)} từ Động phủ!\nTúi linh thạch: **${formatNumber(wallet.wallet)}** • Động phủ: **${formatNumber(wallet.bank)}**`,
    });
  },
});

export const chuyenCommand = defineCommand({
  name: 'chuyen',
  description: 'Chuyển linh thạch cho đạo hữu khác',
  category: 'economy',
  aliases: ['pay'],
  cooldownSec: 3,
  options: [
    { name: 'user', description: 'Người nhận', type: 'user', required: true },
    {
      name: 'soluong',
      description: 'Số lượng linh thạch chuyển',
      type: 'integer',
      required: true,
      minValue: 1,
    },
  ],
  async execute(ctx) {
    const target = ctx.options.getUser('user', true);
    const amount = ctx.options.getInteger('soluong', true);
    if (!target || !amount) return;
    if (target.bot) {
      await ctx.reply({ content: 'Không thể chuyển linh thạch cho linh khôi (bot).', ephemeral: true });
      return;
    }

    const cfg = await getGuildConfig();
    await transferMoney(ctx.user.id, target.id, amount);
    await ctx.reply({
      content: `<@${ctx.user.id}> đã trao ${formatMoney(amount, cfg.currencyEmoji, cfg.currencyName)} cho <@${target.id}>!`,
    });
  },
});

export const diemDanhCommand = defineCommand({
  name: 'diemdanh',
  description: 'Điểm danh tông môn hằng ngày để nhận linh thạch (có thưởng chuỗi)',
  category: 'economy',
  aliases: ['daily'],
  cooldownSec: 3,
  async execute(ctx) {
    const cfg = await getGuildConfig();
    const res = await claimDaily(ctx.user.id);
    const streakNote = res.streakBroken
      ? '\n*(Chuỗi ngày trước đã bị đứt, bắt đầu lại từ ngày 1)*'
      : '';
    await ctx.reply({
      content: `🌅 Điểm danh tông môn thành công! Nhận ${formatMoney(res.reward, cfg.currencyEmoji, cfg.currencyName)}.\nChuỗi điểm danh: **${res.streak} ngày**${streakNote}`,
    });
  },
});

export const diemDanhTuanCommand = defineCommand({
  name: 'diemdanhtuan',
  description: 'Nhận bổng lộc tông môn hằng tuần (có thưởng chuỗi)',
  category: 'economy',
  aliases: ['weekly'],
  cooldownSec: 3,
  async execute(ctx) {
    const cfg = await getGuildConfig();
    const res = await claimWeekly(ctx.user.id);
    const streakNote = res.streakBroken
      ? '\n*(Chuỗi tuần trước đã bị đứt, bắt đầu lại từ tuần 1)*'
      : '';
    await ctx.reply({
      content: `📜 Đã nhận bổng lộc tuần! Nhận ${formatMoney(res.reward, cfg.currencyEmoji, cfg.currencyName)}.\nChuỗi tuần: **${res.streak} tuần**${streakNote}`,
    });
  },
});

export const lamNhiemVuCommand = defineCommand({
  name: 'lamnhiemvu',
  description: 'Nhận và hoàn thành nhiệm vụ tông môn để kiếm linh thạch',
  category: 'economy',
  aliases: ['work', 'nv'],
  cooldownSec: 3,
  async execute(ctx) {
    const cfg = await getGuildConfig();
    const res = await performWork(ctx.user.id);
    const embed = new EmbedBuilder()
      .setColor(0x57f287)
      .setTitle('⚔️ Hoàn thành nhiệm vụ tông môn')
      .setDescription(
        `${res.task}.\n\nThù lao: ${formatMoney(res.reward, cfg.currencyEmoji, cfg.currencyName)}`,
      );
    await ctx.reply({ embeds: [embed] });
  },
});

export const cuopDoatCommand = defineCommand({
  name: 'cuopdoat',
  description: 'Mạo hiểm cướp linh thạch trong túi đạo hữu khác',
  category: 'economy',
  aliases: ['rob'],
  cooldownSec: 3,
  options: [
    { name: 'user', description: 'Mục tiêu muốn cướp đoạt', type: 'user', required: true },
  ],
  async execute(ctx) {
    const target = ctx.options.getUser('user', true);
    if (!target) return;
    if (target.bot) {
      await ctx.reply({ content: 'Không thể cướp đoạt linh khôi (bot)!', ephemeral: true });
      return;
    }

    const cfg = await getGuildConfig();
    const res = await attemptRob(ctx.user.id, target.id);
    const ratePct = `${Math.round(res.effectiveRate * 100)}%`;

    if (res.outcome === 'blocked_lock') {
      await ctx.reply({
        embeds: [
          new EmbedBuilder()
            .setColor(0x3498db)
            .setTitle('🛡️ Bị Hộ Thân Trận chặn đứng!')
            .setDescription(
              `<@${ctx.user.id}> định đánh lén <@${target.id}> nhưng bị **Hộ thân trận** phản chấn đẩy lùi! Không lấy được linh thạch nào.`,
            ),
        ],
      });
      return;
    }

    if (res.outcome === 'success') {
      const notes: string[] = [`Tỉ lệ thành công: **${ratePct}**`];
      if (res.targetSecluded) notes.push('*(đột nhập động phủ khi đối phương đang bế quan)*');
      await ctx.reply({
        embeds: [
          new EmbedBuilder()
            .setColor(0xf1c40f)
            .setTitle('💰 Cướp đoạt thành công!')
            .setDescription(
              `<@${ctx.user.id}> đã cướp được ${formatMoney(res.amount, cfg.currencyEmoji, cfg.currencyName)} từ túi của <@${target.id}>!\n${notes.join(' ')}`,
            ),
        ],
      });
      return;
    }

    await ctx.reply({
      embeds: [
        new EmbedBuilder()
          .setColor(0xed4245)
          .setTitle('💥 Cướp đoạt thất bại!')
          .setDescription(
            `<@${ctx.user.id}> hành tung bại lộ khi đánh lén <@${target.id}>, phải bồi thường ${formatMoney(res.amount, cfg.currencyEmoji, cfg.currencyName)}!\nTỉ lệ thành công: **${ratePct}**${res.targetSecluded ? ' *(trận pháp bế quan bảo hộ)*' : ''}`,
          ),
      ],
    });
  },
});

export const economyCommands = [
  tuiCommand,
  guiDongPhuCommand,
  rutDongPhuCommand,
  chuyenCommand,
  diemDanhCommand,
  diemDanhTuanCommand,
  lamNhiemVuCommand,
  cuopDoatCommand,
];
