import { EmbedBuilder } from 'discord.js';
import { defineCommand } from '../../../core/command.js';
import { formatMoney } from '../../../utils/format.js';
import { prisma } from '../../../db/prisma.js';
import { creditWallet, debitInTransaction } from '../../economy/economyService.js';
import { ensureCanPlayGame, validateBetAmount } from '../gameGuard.js';
import { BAU_CUA_FACES, parseBauCuaFaces, playBauCua } from '../logic/baucua.js';
import { playCoinflip, type CoinSide } from '../logic/coinflip.js';
import { playSlots } from '../logic/slots.js';
import { playTaiXiu, type TaiXiuChoice } from '../logic/taixiu.js';

export const amDuongCommand = defineCommand({
  name: 'amduong',
  description: 'Gieo đồng tiền Âm Dương (cược linh thạch)',
  category: 'games',
  aliases: ['cf', 'coinflip'],
  cooldownSec: 3,
  options: [
    {
      name: 'mat',
      description: 'Chọn Âm hoặc Dương',
      type: 'string',
      required: true,
      choices: [
        { name: '🌑 Âm', value: 'am' },
        { name: '☀️ Dương', value: 'duong' },
      ],
    },
    {
      name: 'cuoc',
      description: 'Số linh thạch đặt cược',
      type: 'integer',
      required: true,
      minValue: 1,
    },
  ],
  async execute(ctx) {
    await ensureCanPlayGame(ctx.user.id);
    const side = (ctx.options.getString('mat', true) ?? 'duong') as CoinSide;
    const rawBet = ctx.options.getInteger('cuoc', true) ?? 0;
    const { bet, emoji, currencyName } = await validateBetAmount(rawBet);

    const res = await prisma.$transaction(async (tx) => {
      await debitInTransaction(tx, ctx.user.id, bet, 'GAME', `Cược Âm Dương (${side})`);
      const outcome = playCoinflip(side, bet);
      if (outcome.payout > 0) {
        await creditWallet(ctx.user.id, outcome.payout, 'GAME', 'Thắng Âm Dương', tx);
      }
      return outcome;
    });

    const landedLabel = res.landed === 'am' ? '🌑 **Âm**' : '☀️ **Dương**';
    const choiceLabel = res.choice === 'am' ? 'Âm' : 'Dương';
    const embed = new EmbedBuilder()
      .setColor(res.won ? 0x57f287 : 0xed4245)
      .setTitle('☯️ Âm Dương')
      .setDescription(
        [
          `Đạo hữu chọn **${choiceLabel}** — kết quả: ${landedLabel}`,
          res.won
            ? `🎉 Thắng! Nhận ${formatMoney(res.payout, emoji, currencyName)} *(lãi +${bet})*`
            : `💔 Thua! Mất ${formatMoney(bet, emoji, currencyName)}`,
        ].join('\n'),
      );
    await ctx.reply({ embeds: [embed] });
  },
});

export const coQuanCommand = defineCommand({
  name: 'coquan',
  description: 'Quay Linh Thạch Cơ Quan (Slots)',
  category: 'games',
  aliases: ['slots', 'slot'],
  cooldownSec: 3,
  options: [
    {
      name: 'cuoc',
      description: 'Số linh thạch đặt cược',
      type: 'integer',
      required: true,
      minValue: 1,
    },
  ],
  async execute(ctx) {
    await ensureCanPlayGame(ctx.user.id);
    const rawBet = ctx.options.getInteger('cuoc', true) ?? 0;
    const { bet, emoji, currencyName } = await validateBetAmount(rawBet);

    const res = await prisma.$transaction(async (tx) => {
      await debitInTransaction(tx, ctx.user.id, bet, 'GAME', 'Cược Linh Thạch Cơ Quan');
      const outcome = playSlots(bet);
      if (outcome.payout > 0) {
        await creditWallet(ctx.user.id, outcome.payout, 'GAME', 'Thắng Linh Thạch Cơ Quan', tx);
      }
      return outcome;
    });

    const display = `[ ${res.reels.map((r) => r.emoji).join(' | ')} ]`;
    const net = res.payout - bet;
    const summary =
      res.matchType === 'triple'
        ? `🌟 **Tam Liên Đồng Tâm (×${res.multiplier})!** Nhận ${formatMoney(res.payout, emoji, currencyName)}`
        : res.matchType === 'pair'
          ? `✨ **Song Trùng (×${res.multiplier})!** Nhận ${formatMoney(res.payout, emoji, currencyName)} *(chênh lệch ${net >= 0 ? '+' : ''}${net})*`
          : `💨 Không trúng! Mất ${formatMoney(bet, emoji, currencyName)}`;

    const embed = new EmbedBuilder()
      .setColor(res.payout >= bet ? 0x57f287 : 0xed4245)
      .setTitle('🎰 Linh Thạch Cơ Quan')
      .setDescription(`# ${display}\n${summary}`);
    await ctx.reply({ embeds: [embed] });
  },
});

export const taiXiuCommand = defineCommand({
  name: 'taixiu',
  description: 'Đổ xúc xắc Tài Xỉu (bộ ba đồng nhất = nhà cái thắng)',
  category: 'games',
  aliases: ['tx'],
  cooldownSec: 3,
  options: [
    {
      name: 'chon',
      description: 'Chọn Tài (11–17) hoặc Xỉu (4–10)',
      type: 'string',
      required: true,
      choices: [
        { name: 'Tài (11–17)', value: 'tai' },
        { name: 'Xỉu (4–10)', value: 'xiu' },
      ],
    },
    {
      name: 'cuoc',
      description: 'Số linh thạch đặt cược',
      type: 'integer',
      required: true,
      minValue: 1,
    },
  ],
  async execute(ctx) {
    await ensureCanPlayGame(ctx.user.id);
    const choice = (ctx.options.getString('chon', true) ?? 'tai') as TaiXiuChoice;
    const rawBet = ctx.options.getInteger('cuoc', true) ?? 0;
    const { bet, emoji, currencyName } = await validateBetAmount(rawBet);

    const res = await prisma.$transaction(async (tx) => {
      await debitInTransaction(tx, ctx.user.id, bet, 'GAME', `Cược Tài Xỉu (${choice})`);
      const outcome = playTaiXiu(choice, bet);
      if (outcome.payout > 0) {
        await creditWallet(ctx.user.id, outcome.payout, 'GAME', 'Thắng Tài Xỉu', tx);
      }
      return outcome;
    });

    const diceText = res.dice.map((d) => `🎲 **${d}**`).join('  ');
    const outcomeText = res.isTriple
      ? `**BÃO (${res.sum})** — nhà cái ăn!`
      : res.outcome === 'tai'
        ? `**TÀI (${res.sum})**`
        : `**XỈU (${res.sum})**`;

    const embed = new EmbedBuilder()
      .setColor(res.won ? 0x57f287 : 0xed4245)
      .setTitle('🎲 Tài Xỉu')
      .setDescription(
        [
          `${diceText}\nKết quả: ${outcomeText}`,
          `Đạo hữu đặt: **${choice === 'tai' ? 'Tài' : 'Xỉu'}**`,
          res.won
            ? `🎉 Thắng! Nhận ${formatMoney(res.payout, emoji, currencyName)} *(lãi +${bet})*`
            : `💔 Thua! Mất ${formatMoney(bet, emoji, currencyName)}`,
        ].join('\n'),
      );
    await ctx.reply({ embeds: [embed] });
  },
});

export const bauCuaCommand = defineCommand({
  name: 'baucua',
  description: 'Lắc Bầu Cua (đặt 1 hoặc nhiều mặt, phân cách bằng dấu cách/phẩy)',
  category: 'games',
  aliases: ['bc'],
  cooldownSec: 3,
  options: [
    {
      name: 'mat',
      description: 'Mặt đặt cược: bau, cua, tom, ca, ga, nai',
      type: 'string',
      required: true,
    },
    {
      name: 'cuoc',
      description: 'Số linh thạch đặt CHO MỖI mặt',
      type: 'integer',
      required: true,
      minValue: 1,
    },
  ],
  async execute(ctx) {
    await ensureCanPlayGame(ctx.user.id);
    const rawFaces = ctx.options.getString('mat', true) ?? '';
    const faces = parseBauCuaFaces(rawFaces);
    if (!faces) {
      await ctx.reply({
        content:
          'Mặt đặt cược không hợp lệ! Dùng: `bau`, `cua`, `tom`, `ca`, `ga`, `nai` (vd: `bau cua`).',
        ephemeral: true,
      });
      return;
    }

    const rawBet = ctx.options.getInteger('cuoc', true) ?? 0;
    const { bet, emoji, currencyName } = await validateBetAmount(rawBet);
    const totalBet = bet * faces.length;

    const res = await prisma.$transaction(async (tx) => {
      await debitInTransaction(
        tx,
        ctx.user.id,
        totalBet,
        'GAME',
        `Cược Bầu Cua (${faces.join(', ')})`,
      );
      const outcome = playBauCua(faces, bet);
      if (outcome.totalPayout > 0) {
        await creditWallet(ctx.user.id, outcome.totalPayout, 'GAME', 'Thắng Bầu Cua', tx);
      }
      return outcome;
    });

    const metaMap = new Map(BAU_CUA_FACES.map((f) => [f.id, f]));
    const diceLine = res.dice
      .map((d) => {
        const m = metaMap.get(d)!;
        return `${m.emoji} **${m.label}**`;
      })
      .join('  |  ');

    const hitLines = res.hits.map((h) => {
      const m = metaMap.get(h.face)!;
      const multNote =
        h.count === 3 ? ' *(Tam Linh Hội Tụ ×13!)*' : h.count > 0 ? ` (×${h.count + 1})` : '';
      return `• ${m.emoji} ${m.label}: xuất hiện **${h.count}** lần → nhận **${h.payout}**${multNote}`;
    });

    const net = res.totalPayout - totalBet;
    const embed = new EmbedBuilder()
      .setColor(net > 0 ? 0x57f287 : net === 0 ? 0xfee75c : 0xed4245)
      .setTitle('🏮 Bầu Cua')
      .setDescription(
        [
          diceLine,
          '',
          hitLines.join('\n'),
          '',
          `Tổng cược: ${formatMoney(totalBet, emoji, currencyName)} • Tổng nhận: ${formatMoney(res.totalPayout, emoji, currencyName)} (${net >= 0 ? '+' : ''}${net})`,
        ].join('\n'),
      );
    await ctx.reply({ embeds: [embed] });
  },
});
