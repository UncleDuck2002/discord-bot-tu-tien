import {
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  ComponentType,
  EmbedBuilder,
  MessageFlags,
  ModalBuilder,
  TextInputBuilder,
  TextInputStyle,
  type Message,
} from 'discord.js';
import { defineCommand } from '../../../core/command.js';
import { getGuildConfig } from '../../../db/configService.js';
import { formatMoney } from '../../../utils/format.js';
import { randomInt } from '../../../utils/random.js';
import { creditWallet } from '../../economy/economyService.js';
import { ensureCanPlayGame, lockGameSession, unlockGameSession } from '../gameGuard.js';

const MAX_ATTEMPTS = 7;

export const doanSoCommand = defineCommand({
  name: 'doanso',
  description: 'Đoán số bí mật từ 1 đến 100 (7 lượt) để nhận linh thạch',
  category: 'games',
  aliases: ['guess'],
  cooldownSec: 15,
  async execute(ctx) {
    await ensureCanPlayGame(ctx.user.id);
    const cfg = await getGuildConfig();
    lockGameSession(ctx.user.id);
    const secret = randomInt(1, 100);
    let attemptsLeft = MAX_ATTEMPTS;
    const history: string[] = [];
    let finished = false;

    const buildEmbed = (status?: string, color: number = 0x5865f2) =>
      new EmbedBuilder()
        .setColor(color)
        .setTitle('🔮 Đoán Số Linh Bảo (1–100)')
        .setDescription(
          [
            status ?? `Ta đã giấu một con số từ **1 đến 100**. Đạo hữu còn **${attemptsLeft}/${MAX_ATTEMPTS}** lượt đoán!`,
            history.length > 0 ? `\n**Lịch sử đoán:**\n${history.join('\n')}` : '',
          ]
            .filter(Boolean)
            .join('\n'),
        )
        .setFooter({ text: `Phần thưởng: ${cfg.guessNumberReward} ${cfg.currencyName} • Hết hạn sau 90 giây` });

    const buildRow = (disabled: boolean = false) =>
      new ActionRowBuilder<ButtonBuilder>().addComponents(
        new ButtonBuilder()
          .setCustomId('guess:open')
          .setLabel('Đoán số')
          .setEmoji('🔢')
          .setStyle(ButtonStyle.Primary)
          .setDisabled(disabled),
        new ButtonBuilder()
          .setCustomId('guess:quit')
          .setLabel('Bỏ cuộc')
          .setStyle(ButtonStyle.Danger)
          .setDisabled(disabled),
      );

    const reply = await ctx.reply({
      embeds: [buildEmbed()],
      components: [buildRow(false)],
    }).catch(err=>{unlockGameSession(ctx.user.id);throw err;});

    if (!reply || !('createMessageComponentCollector' in reply)) {
      unlockGameSession(ctx.user.id);
      return;
    }

    const msg = reply as Message;
    const collector = msg.createMessageComponentCollector({
      componentType: ComponentType.Button,
      time: 90_000,
    });

    collector.on('collect', async (i) => {
      if (i.user.id !== ctx.user.id) {
        await i.reply({
          content: 'Hãy tự gọi `/doanso` để thử vận may của riêng mình!',
          flags: MessageFlags.Ephemeral,
        });
        return;
      }

      if (i.customId === 'guess:quit') {
        finished = true;
        collector.stop('quit');
        unlockGameSession(ctx.user.id);
        await i.update({
          embeds: [buildEmbed(`🏳️ Đạo hữu đã bỏ cuộc. Con số bí mật là **${secret}**.`, 0x99aab5)],
          components: [buildRow(true)],
        });
        return;
      }

      if (i.customId === 'guess:open') {
        const modalId = `guessmodal:${msg.id}:${Date.now()}`;
        const modal = new ModalBuilder()
          .setCustomId(modalId)
          .setTitle(`Đoán số (còn ${attemptsLeft} lượt)`)
          .addComponents(
            new ActionRowBuilder<TextInputBuilder>().addComponents(
              new TextInputBuilder()
                .setCustomId('number')
                .setLabel('Nhập số nguyên từ 1 đến 100')
                .setStyle(TextInputStyle.Short)
                .setRequired(true)
                .setMaxLength(3)
                .setPlaceholder('Ví dụ: 50'),
            ),
          );

        await i.showModal(modal);
        const submitted = await i
          .awaitModalSubmit({
            time: 30_000,
            filter: (m) => m.customId === modalId && m.user.id === ctx.user.id,
          })
          .catch(() => null);

        if (!submitted || finished) return;

        const raw = submitted.fields.getTextInputValue('number').trim();
        const guess = /^\d+$/.test(raw) ? Number.parseInt(raw, 10) : NaN;
        if (!Number.isInteger(guess) || guess < 1 || guess > 100) {
          await submitted.reply({
            content: 'Vui lòng nhập một số nguyên hợp lệ từ **1** đến **100**!',
            flags: MessageFlags.Ephemeral,
          });
          return;
        }

        attemptsLeft--;

        if (guess === secret) {
          finished = true;
          collector.stop('won');
          unlockGameSession(ctx.user.id);
          history.push(`• **${guess}** — Chính xác! 🎯`);
          if (cfg.guessNumberReward > 0) {
            await creditWallet(ctx.user.id, cfg.guessNumberReward, 'GAME', 'Thắng Đoán Số');
          }
          await submitted.reply({
            content: `🎯 Chính xác! Số bí mật là **${secret}**. Nhận ${formatMoney(cfg.guessNumberReward, cfg.currencyEmoji, cfg.currencyName)}!`,
            flags: MessageFlags.Ephemeral,
          });
          await msg
            .edit({
              embeds: [
                buildEmbed(
                  `🎯 **Thành công!** Đạo hữu đã đoán trúng **${secret}** và nhận ${formatMoney(cfg.guessNumberReward, cfg.currencyEmoji, cfg.currencyName)}!`,
                  0x57f287,
                ),
              ],
              components: [buildRow(true)],
            })
            .catch(() => undefined);
          return;
        }

        const hint = guess < secret ? 'nhỏ hơn số bí mật ⬆️' : 'lớn hơn số bí mật ⬇️';
        history.push(`• **${guess}** — ${hint}`);

        if (attemptsLeft <= 0) {
          finished = true;
          collector.stop('lost');
          unlockGameSession(ctx.user.id);
          await submitted.reply({
            content: `💔 Hết lượt! Số bí mật là **${secret}**.`,
            flags: MessageFlags.Ephemeral,
          });
          await msg
            .edit({
              embeds: [
                buildEmbed(`💔 Hết lượt đoán! Con số bí mật là **${secret}**.`, 0xed4245),
              ],
              components: [buildRow(true)],
            })
            .catch(() => undefined);
          return;
        }

        await submitted.reply({
          content: `**${guess}** ${hint} — còn **${attemptsLeft}** lượt.`,
          flags: MessageFlags.Ephemeral,
        });
        await msg
          .edit({
            embeds: [buildEmbed()],
            components: [buildRow(false)],
          })
          .catch(() => undefined);
      }
    });

    collector.on('end', async () => {
      unlockGameSession(ctx.user.id);
      if (!finished) {
        finished = true;
        await msg
          .edit({
            embeds: [buildEmbed(`⌛ Hết thời gian! Con số bí mật là **${secret}**.`, 0x99aab5)],
            components: [buildRow(true)],
          })
          .catch(() => undefined);
      }
    });
  },
});
