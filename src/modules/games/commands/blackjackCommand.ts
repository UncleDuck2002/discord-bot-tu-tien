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
import { formatMoney } from '../../../utils/format.js';
import { doubleStake, placeStakes, settleStakes } from '../stakes.js';
import {
  ensureCanPlayGame,
  lockGameSession,
  unlockGameSession,
  validateBetAmount,
} from '../gameGuard.js';
import {
  createDeck,
  drawDealerHand,
  formatHand,
  handValue,
  isNaturalBlackjack,
  resolveBlackjackOutcome,
  type BlackjackOutcome,
  type Card,
} from '../logic/blackjack.js';

function outcomeTitle(outcome: BlackjackOutcome): string {
  switch (outcome) {
    case 'player_bj':
      return '🌟 Blackjack Tự Nhiên! (3:2)';
    case 'player_win':
      return '🎉 Đạo hữu chiến thắng!';
    case 'dealer_win':
      return '💔 Nhà cái chiến thắng!';
    case 'bust':
      return '💥 Quắc (>21)! Thua rồi!';
    case 'push':
      return '🤝 Hòa! Hoàn lại tiền cược.';
  }
}

export const blackjackCommand = defineCommand({
  name: 'blackjack',
  description: 'Chơi Xì Dách / Blackjack với nhà cái (Hit / Stand / Double)',
  category: 'games',
  aliases: ['bj'],
  cooldownSec: 5,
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
    const { bet: initialBet, emoji, currencyName } = await validateBetAmount(rawBet);

    lockGameSession(ctx.user.id);
    let currentBet = initialBet;
    let settled = false;

    let sessionId: string;
    try {
      sessionId = await placeStakes([ctx.user.id], currentBet, 'Cược Blackjack');
    } catch (err) {
      unlockGameSession(ctx.user.id);
      throw err;
    }

    const deck = createDeck();
    const playerCards: Card[] = [deck.pop()!, deck.pop()!];
    const dealerCards: Card[] = [deck.pop()!, deck.pop()!];

    const buildEmbed = (hideDealer: boolean, finalOutcome?: BlackjackOutcome, payout?: number) => {
      const pVal = handValue(playerCards).total;
      const dVal = hideDealer ? '?' : String(handValue(dealerCards).total);
      const color =
        finalOutcome === undefined
          ? 0x5865f2
          : finalOutcome === 'player_bj' || finalOutcome === 'player_win'
            ? 0x57f287
            : finalOutcome === 'push'
              ? 0xfee75c
              : 0xed4245;

      const embed = new EmbedBuilder()
        .setColor(color)
        .setTitle(finalOutcome ? `🃏 Blackjack — ${outcomeTitle(finalOutcome)}` : '🃏 Blackjack')
        .addFields(
          {
            name: `Bài của ${ctx.user.displayName} (${pVal})`,
            value: formatHand(playerCards),
            inline: false,
          },
          {
            name: `Bài của nhà cái (${dVal})`,
            value: formatHand(dealerCards, hideDealer),
            inline: false,
          },
        )
        .setFooter({ text: `Cược hiện tại: ${currentBet} ${currencyName}` });

      if (finalOutcome !== undefined && payout !== undefined) {
        const net = payout - currentBet;
        embed.setDescription(
          payout > 0
            ? `Nhận lại: ${formatMoney(payout, emoji, currencyName)} (${net >= 0 ? '+' : ''}${net})`
            : `Mất: ${formatMoney(currentBet, emoji, currencyName)}`,
        );
      }
      return embed;
    };

    const buildRow = (canDouble: boolean, disabled: boolean = false) =>
      new ActionRowBuilder<ButtonBuilder>().addComponents(
        new ButtonBuilder()
          .setCustomId('bj:hit')
          .setLabel('Rút bài (Hit)')
          .setStyle(ButtonStyle.Primary)
          .setDisabled(disabled),
        new ButtonBuilder()
          .setCustomId('bj:stand')
          .setLabel('Dừng (Stand)')
          .setStyle(ButtonStyle.Success)
          .setDisabled(disabled),
        new ButtonBuilder()
          .setCustomId('bj:double')
          .setLabel('Nhân đôi (Double)')
          .setStyle(ButtonStyle.Secondary)
          .setDisabled(disabled || !canDouble),
      );

    const finalize = async (target?: Message) => {
      if (settled) return;
      settled = true;
      if (handValue(playerCards).total <= 21 && !isNaturalBlackjack(playerCards)) {
        drawDealerHand(dealerCards, deck);
      }
      const { outcome, payout } = resolveBlackjackOutcome(playerCards, dealerCards, currentBet);
      try {
        await settleStakes(sessionId, {
          userId: ctx.user.id,
          amount: payout,
          reason: `Blackjack (${outcome})`,
        });
      } catch (err) {
        await settleStakes(sessionId);
        throw err;
      } finally {
        unlockGameSession(ctx.user.id);
      }
      if (target) {
        await target
          .edit({
            embeds: [buildEmbed(false, outcome, payout)],
            components: [buildRow(false, true)],
          })
          .catch(() => undefined);
      } else {
        await ctx.reply({
          embeds: [buildEmbed(false, outcome, payout)],
          components: [],
        });
      }
    };

    // Immediate resolution if either side has a natural blackjack.
    if (isNaturalBlackjack(playerCards) || isNaturalBlackjack(dealerCards)) {
      await finalize();
      return;
    }

    const reply = await ctx
      .reply({
        embeds: [buildEmbed(true)],
        components: [buildRow(true)],
      })
      .catch(async (err) => {
        try {
          await settleStakes(sessionId);
        } finally {
          unlockGameSession(ctx.user.id);
        }
        throw err;
      });

    if (!reply || !('createMessageComponentCollector' in reply)) {
      await finalize();
      return;
    }

    const msg = reply as Message;
    const collector = msg.createMessageComponentCollector({
      componentType: ComponentType.Button,
      time: 60_000,
    });

    let busy = false;
    collector.on('collect', async (i) => {
      if (i.user.id !== ctx.user.id) {
        await i.reply({
          content: 'Đây không phải ván bài của đạo hữu!',
          flags: MessageFlags.Ephemeral,
        });
        return;
      }

      if (busy || settled || collector.ended) {
        await i.deferUpdate();
        return;
      }
      busy = true;
      try {
        if (i.customId === 'bj:hit') {
          playerCards.push(deck.pop()!);
          if (handValue(playerCards).total >= 21) {
            await i.deferUpdate().catch(() => undefined);
            collector.stop('done');
            await finalize(msg);
            return;
          }
          await i.update({
            embeds: [buildEmbed(true)],
            components: [buildRow(false)],
          });
          return;
        }

        if (i.customId === 'bj:stand') {
          await i.deferUpdate().catch(() => undefined);
          collector.stop('done');
          await finalize(msg);
          return;
        }

        if (i.customId === 'bj:double') {
          if (playerCards.length !== 2) {
            await i.reply({
              content: 'Chỉ được nhân đôi ở 2 lá đầu!',
              flags: MessageFlags.Ephemeral,
            });
            return;
          }
          try {
            await doubleStake(sessionId, ctx.user.id, initialBet);
            currentBet += initialBet;
          } catch (err) {
            await i.reply({
              content: err instanceof Error ? err.message : 'Không đủ linh thạch để nhân đôi!',
              flags: MessageFlags.Ephemeral,
            });
            return;
          }
          playerCards.push(deck.pop()!);
          await i.deferUpdate().catch(() => undefined);
          collector.stop('done');
          await finalize(msg);
        }
      } finally {
        busy = false;
        if (collector.ended && !settled) await finalize(msg);
      }
    });

    collector.on('end', async () => {
      if (!busy && !settled) await finalize(msg);
    });
  },
});
