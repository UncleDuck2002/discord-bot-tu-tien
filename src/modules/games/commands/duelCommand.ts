import { placeStakes, settleStakes } from '../stakes.js';
import {
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  ComponentType,
  EmbedBuilder,
  MessageFlags,
  type Message,
} from 'discord.js';
import { defineCommand } from '../../../core/command.js';
import { UserError } from '../../../core/errors.js';
import { prisma } from '../../../db/prisma.js';
import { formatMoney } from '../../../utils/format.js';
import { getRealmsAndLadder } from '../../cultivation/cultivationService.js';
import { getStepForLevel } from '../../cultivation/ladder.js';
import { getOrCreateWallet } from '../../economy/economyService.js';
import {
  ensureCanPlayGame,
  isUserInGame,
  lockGameSession,
  unlockGameSession,
  validateBetAmount,
} from '../gameGuard.js';
import { DUEL_MOVES, resolveDuel, type DuelMove } from '../logic/duel.js';

export const tyThiCommand = defineCommand({
  name: 'tythi',
  description: 'Thách đấu Tỷ thí (Oẳn tù tì tu tiên) có đặt cược linh thạch',
  category: 'games',
  aliases: ['duel', 'rps'],
  cooldownSec: 5,
  options: [
    { name: 'user', description: 'Đạo hữu muốn thách đấu', type: 'user', required: true },
    {
      name: 'cuoc',
      description: 'Số linh thạch đặt cược mỗi bên',
      type: 'integer',
      required: true,
      minValue: 1,
    },
  ],
  async execute(ctx) {
    const opponent = ctx.options.getUser('user', true);
    const rawBet = ctx.options.getInteger('cuoc', true) ?? 0;
    if (!opponent) return;

    if (opponent.id === ctx.user.id) {
      await ctx.reply({ content: 'Đạo hữu không thể tự tỷ thí với chính mình!', ephemeral: true });
      return;
    }
    if (opponent.bot) {
      await ctx.reply({ content: 'Không thể thách đấu linh khôi (bot)!', ephemeral: true });
      return;
    }

    await ensureCanPlayGame(ctx.user.id);
    await ensureCanPlayGame(opponent.id);

    if (isUserInGame(ctx.user.id)) {
      throw new UserError('Đạo hữu đang bận trong một ván chơi khác!');
    }
    if (isUserInGame(opponent.id)) {
      throw new UserError(`<@${opponent.id}> đang bận trong một ván chơi khác!`);
    }

    const { bet, emoji, currencyName } = await validateBetAmount(rawBet);
    const [walletA, walletB] = await Promise.all([
      getOrCreateWallet(ctx.user.id),
      getOrCreateWallet(opponent.id),
    ]);

    if (walletA.wallet < bet) {
      throw new UserError(
        `Túi linh thạch của bạn không đủ ${formatMoney(bet, emoji, currencyName)}!`,
      );
    }
    if (walletB.wallet < bet) {
      throw new UserError(
        `Túi linh thạch của <@${opponent.id}> không đủ ${formatMoney(bet, emoji, currencyName)}!`,
      );
    }

    const inviteRow = (disabled = false) =>
      new ActionRowBuilder<ButtonBuilder>().addComponents(
        new ButtonBuilder()
          .setCustomId('duel:accept')
          .setLabel('Chấp nhận')
          .setEmoji('⚔️')
          .setStyle(ButtonStyle.Success)
          .setDisabled(disabled),
        new ButtonBuilder()
          .setCustomId('duel:decline')
          .setLabel('Từ chối')
          .setStyle(ButtonStyle.Danger)
          .setDisabled(disabled),
      );

    const reply = await ctx.reply({
      content: `<@${opponent.id}>`,
      embeds: [
        new EmbedBuilder()
          .setColor(0xf59e0b)
          .setTitle('⚔️ Chiến thư Tỷ thí!')
          .setDescription(
            `<@${ctx.user.id}> thách đấu <@${opponent.id}>!\nMức cược: ${formatMoney(bet, emoji, currencyName)} mỗi bên (Tổng thưởng: **${bet * 2}**).\n\n*Chiêu thức: 🗡️ Kiếm > 📜 Phù > 🛡️ Ấn > 🗡️ Kiếm.*\n*Khi hòa chiêu, người cảnh giới cao hơn có tỉ lệ nhỏ thắng nhờ uy áp cảnh giới!*`,
          )
          .setFooter({ text: 'Có 60 giây để chấp nhận chiến thư' }),
      ],
      components: [inviteRow(false)],
    });

    if (!reply || !('createMessageComponentCollector' in reply)) return;
    const msg = reply as Message;

    const inviteCollector = msg.createMessageComponentCollector({
      componentType: ComponentType.Button,
      time: 60_000,
    });

    let accepted = false;

    inviteCollector.on('collect', async (i) => {
      if (i.user.id !== opponent.id) {
        await i.reply({
          content: 'Chỉ người được thách đấu mới có thể trả lời chiến thư!',
          flags: MessageFlags.Ephemeral,
        });
        return;
      }

      if (accepted || inviteCollector.ended) {
        await i.deferUpdate();
        return;
      }
      if (i.customId === 'duel:decline') {
        inviteCollector.stop('declined');
        await i.update({
          embeds: [
            new EmbedBuilder()
              .setColor(0x99aab5)
              .setTitle('Tỷ thí bị từ chối')
              .setDescription(`<@${opponent.id}> đã từ chối lời thách đấu của <@${ctx.user.id}>.`),
          ],
          components: [inviteRow(true)],
        });
        return;
      }

      if (i.customId === 'duel:accept') {
        // Lock both sessions and escrow bets atomically in one transaction.
        try {
          lockGameSession(ctx.user.id, opponent.id);
        } catch (err) {
          await i.reply({
            content: err instanceof Error ? err.message : 'Một trong hai bên đang bận!',
            flags: MessageFlags.Ephemeral,
          });
          return;
        }

        accepted = true;
        let sessionId: string;
        try {
          sessionId = await placeStakes([ctx.user.id, opponent.id], bet, 'Cược tỷ thí');
        } catch (err) {
          accepted = false;
          unlockGameSession(ctx.user.id, opponent.id);
          await i.reply({
            content: err instanceof Error ? err.message : 'Không thể bắt đầu trận tỷ thí.',
            flags: MessageFlags.Ephemeral,
          });
          return;
        }

        inviteCollector.stop('accepted');

        const moveRow = (disabled = false) =>
          new ActionRowBuilder<ButtonBuilder>().addComponents(
            new ButtonBuilder()
              .setCustomId('duelmove:kiem')
              .setLabel(DUEL_MOVES.kiem.label)
              .setEmoji(DUEL_MOVES.kiem.emoji)
              .setStyle(ButtonStyle.Primary)
              .setDisabled(disabled),
            new ButtonBuilder()
              .setCustomId('duelmove:an')
              .setLabel(DUEL_MOVES.an.label)
              .setEmoji(DUEL_MOVES.an.emoji)
              .setStyle(ButtonStyle.Primary)
              .setDisabled(disabled),
            new ButtonBuilder()
              .setCustomId('duelmove:phu')
              .setLabel(DUEL_MOVES.phu.label)
              .setEmoji(DUEL_MOVES.phu.emoji)
              .setStyle(ButtonStyle.Primary)
              .setDisabled(disabled),
          );

        const moves = new Map<string, DuelMove>();
        const matchEmbed = () =>
          new EmbedBuilder()
            .setColor(0x9b59b6)
            .setTitle('⚔️ Tỷ thí bắt đầu!')
            .setDescription(
              [
                `<@${ctx.user.id}>: ${moves.has(ctx.user.id) ? '✅ Đã xuất chiêu' : '⏳ Đang suy nghĩ...'}`,
                `<@${opponent.id}>: ${moves.has(opponent.id) ? '✅ Đã xuất chiêu' : '⏳ Đang suy nghĩ...'}`,
                '',
                `Hãy bấm nút chọn chiêu thức bí mật! (Tổng thưởng: ${formatMoney(bet * 2, emoji, currencyName)})`,
              ].join('\n'),
            );

        try {
          await i.update({ embeds: [matchEmbed()], components: [moveRow(false)] });
        } catch (err) {
          try {
            await settleStakes(sessionId);
          } finally {
            unlockGameSession(ctx.user.id, opponent.id);
          }
          throw err;
        }

        const moveCollector = msg.createMessageComponentCollector({
          componentType: ComponentType.Button,
          time: 60_000,
        });

        let resolved = false;

        moveCollector.on('collect', async (mi) => {
          if (mi.user.id !== ctx.user.id && mi.user.id !== opponent.id) {
            await mi.reply({
              content: 'Đây không phải trận tỷ thí của đạo hữu!',
              flags: MessageFlags.Ephemeral,
            });
            return;
          }
          if (moves.has(mi.user.id)) {
            await mi.reply({
              content: 'Đạo hữu đã chọn chiêu rồi, hãy chờ đối phương!',
              flags: MessageFlags.Ephemeral,
            });
            return;
          }
          const chosen = mi.customId.split(':')[1] as DuelMove;
          if (!DUEL_MOVES[chosen]) return;
          moves.set(mi.user.id, chosen);

          await mi.reply({
            content: `Đã chọn chiêu: ${DUEL_MOVES[chosen].emoji} **${DUEL_MOVES[chosen].label}**`,
            flags: MessageFlags.Ephemeral,
          });

          if (resolved) return;
          if (moves.size < 2) {
            await msg
              .edit({ embeds: [matchEmbed()], components: [moveRow(false)] })
              .catch(() => undefined);
            return;
          }

          resolved = true;
          moveCollector.stop('resolved');
          try {
            const moveA = moves.get(ctx.user.id)!;
            const moveB = moves.get(opponent.id)!;

            const [{ ladder }, cultA, cultB] = await Promise.all([
              getRealmsAndLadder(),
              prisma.cultivator.findUnique({ where: { userId: ctx.user.id } }),
              prisma.cultivator.findUnique({ where: { userId: opponent.id } }),
            ]);
            const orderA = cultA ? (getStepForLevel(cultA.level, ladder)?.realmOrder ?? 0) : 0;
            const orderB = cultB ? (getStepForLevel(cultB.level, ladder)?.realmOrder ?? 0) : 0;

            const result = resolveDuel(moveA, moveB, orderA, orderB);

            const winner = result.winner === 'a' ? ctx.user.id : opponent.id;
            await settleStakes(
              sessionId,
              result.winner === 'draw'
                ? undefined
                : { userId: winner, amount: bet * 2, reason: 'Thắng tỷ thí' },
            );

            const lines = [
              `<@${ctx.user.id}>: ${DUEL_MOVES[moveA].emoji} **${DUEL_MOVES[moveA].label}**`,
              `<@${opponent.id}>: ${DUEL_MOVES[moveB].emoji} **${DUEL_MOVES[moveB].label}**`,
              '',
            ];
            if (result.winner === 'draw') {
              lines.push(
                `🤝 **Hòa!** Đã hoàn trả ${formatMoney(bet, emoji, currencyName)} cho mỗi bên.`,
              );
            } else {
              const winnerId = result.winner === 'a' ? ctx.user.id : opponent.id;
              const advNote = result.realmAdvantageTriggered
                ? '\n⚡ *Uy áp cảnh giới áp đảo trong khoảnh khắc giao thủ ngang tài!*'
                : '';
              lines.push(
                `🏆 <@${winnerId}> chiến thắng và nhận ${formatMoney(bet * 2, emoji, currencyName)}!${advNote}`,
              );
            }

            await msg
              .edit({
                embeds: [
                  new EmbedBuilder()
                    .setColor(result.winner === 'draw' ? 0xfee75c : 0x57f287)
                    .setTitle('⚔️ Kết quả Tỷ thí')
                    .setDescription(lines.join('\n')),
                ],
                components: [moveRow(true)],
              })
              .catch(() => undefined);
          } catch (err) {
            await settleStakes(sessionId);
            throw err;
          } finally {
            unlockGameSession(ctx.user.id, opponent.id);
          }
        });

        moveCollector.on('end', async () => {
          if (resolved) return;
          resolved = true;
          try {
            await settleStakes(sessionId);
          } finally {
            unlockGameSession(ctx.user.id, opponent.id);
          }
          await msg
            .edit({
              embeds: [
                new EmbedBuilder()
                  .setColor(0x99aab5)
                  .setTitle('⌛ Tỷ thí bị hủy do hết giờ')
                  .setDescription(
                    `Đã hoàn lại ${formatMoney(bet, emoji, currencyName)} cho cả hai đạo hữu.`,
                  ),
              ],
              components: [moveRow(true)],
            })
            .catch(() => undefined);
        });
      }
    });

    inviteCollector.on('end', async (_collected, reason) => {
      if (!accepted && reason !== 'declined') {
        await msg
          .edit({
            embeds: [
              new EmbedBuilder()
                .setColor(0x99aab5)
                .setTitle('⌛ Chiến thư đã hết hạn')
                .setDescription(`<@${opponent.id}> không kịp phản hồi lời thách đấu.`),
            ],
            components: [inviteRow(true)],
          })
          .catch(() => undefined);
      }
    });
  },
});
