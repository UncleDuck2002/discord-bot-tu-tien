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
import { sendPaginatedEmbed } from '../../../core/pagination.js';
import { getGuildConfig } from '../../../db/configService.js';
import { prisma } from '../../../db/prisma.js';
import { formatMoney } from '../../../utils/format.js';
import { creditWallet } from '../../economy/economyService.js';
import { ensureCanPlayGame, lockGameSession, unlockGameSession } from '../gameGuard.js';
import { ensureTriviaSeeded, getRandomTriviaQuestion } from '../triviaService.js';

const LETTERS = ['A', 'B', 'C', 'D'] as const;

export const vanDaoCommand = defineCommand({
  name: 'vandao',
  description: 'Trả lời câu hỏi Vấn Đạo để nhận thưởng linh thạch',
  category: 'games',
  aliases: ['trivia', 'dovui'],
  cooldownSec: 15,
  async execute(ctx) {
    await ensureCanPlayGame(ctx.user.id);
    const question = await getRandomTriviaQuestion();
    if (!question) {
      await ctx.reply({
        content: 'Hiện chưa có câu hỏi Vấn Đạo nào trong kho.',
        ephemeral: true,
      });
      return;
    }

    const cfg = await getGuildConfig();
    lockGameSession(ctx.user.id);
    const options = [question.optionA, question.optionB, question.optionC, question.optionD];

    const buildEmbed = (statusText?: string, color: number = 0x5865f2) =>
      new EmbedBuilder()
        .setColor(color)
        .setTitle(`📖 Vấn Đạo — ${question.category}`)
        .setDescription(
          [
            `**${question.question}**`,
            '',
            ...options.map((opt, idx) => `**${LETTERS[idx]}.** ${opt}`),
            statusText ? `\n${statusText}` : '',
          ]
            .filter((line) => line !== undefined)
            .join('\n'),
        )
        .setFooter({
          text: statusText
            ? `Câu hỏi #${question.id}`
            : `Phần thưởng: ${cfg.triviaReward} ${cfg.currencyName} • Có 20 giây để trả lời`,
        });

    const buildRow = (disabled: boolean, selectedIdx?: number) =>
      new ActionRowBuilder<ButtonBuilder>().addComponents(
        ...LETTERS.map((letter, idx) => {
          let style = ButtonStyle.Primary;
          if (disabled) {
            if (idx === question.correctIndex) style = ButtonStyle.Success;
            else if (idx === selectedIdx) style = ButtonStyle.Danger;
            else style = ButtonStyle.Secondary;
          }
          return new ButtonBuilder()
            .setCustomId(`vd:${idx}`)
            .setLabel(letter)
            .setStyle(style)
            .setDisabled(disabled);
        }),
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
      time: 20_000,
    });

    let answered = false;

    collector.on('collect', async (i) => {
      if (i.user.id !== ctx.user.id) {
        await i.reply({
          content: 'Hãy tự gọi `/vandao` để thử tài của mình!',
          flags: MessageFlags.Ephemeral,
        });
        return;
      }
      if (answered || collector.ended) return;
      answered = true;
      const chosen = Number.parseInt(i.customId.split(':')[1] ?? '-1', 10);
      collector.stop('answered');
      unlockGameSession(ctx.user.id);

      if (chosen === question.correctIndex) {
        if (cfg.triviaReward > 0) {
          await creditWallet(ctx.user.id, cfg.triviaReward, 'GAME', `Đáp đúng Vấn Đạo #${question.id}`);
        }
        await i.update({
          embeds: [
            buildEmbed(
              `✅ Chính xác! Nhận ${formatMoney(cfg.triviaReward, cfg.currencyEmoji, cfg.currencyName)}!`,
              0x57f287,
            ),
          ],
          components: [buildRow(true, chosen)],
        });
      } else {
        await i.update({
          embeds: [
            buildEmbed(
              `❌ Chưa đúng! Đáp án chính xác là **${LETTERS[question.correctIndex]}**.`,
              0xed4245,
            ),
          ],
          components: [buildRow(true, chosen)],
        });
      }
    });

    collector.on('end', async () => {
      unlockGameSession(ctx.user.id);
      if (!answered) {
        await msg
          .edit({
            embeds: [
              buildEmbed(
                `⌛ Hết giờ! Đáp án đúng là **${LETTERS[question.correctIndex]}**.`,
                0x99aab5,
              ),
            ],
            components: [buildRow(true)],
          })
          .catch(() => undefined);
      }
    });
  },
});

export const quanLyVanDaoCommand = defineCommand({
  name: 'quanlyvandao',
  description: 'Quản lý kho câu hỏi Vấn Đạo',
  category: 'adminGames',
  adminOnly: true,
  subcommands: [
    {
      name: 'them',
      description: 'Thêm câu hỏi Vấn Đạo mới',
      options: [
        { name: 'cauhoi', description: 'Nội dung câu hỏi', type: 'string', required: true },
        { name: 'a', description: 'Đáp án A', type: 'string', required: true },
        { name: 'b', description: 'Đáp án B', type: 'string', required: true },
        { name: 'c', description: 'Đáp án C', type: 'string', required: true },
        { name: 'd', description: 'Đáp án D', type: 'string', required: true },
        {
          name: 'dapan',
          description: 'Đáp án đúng',
          type: 'string',
          required: true,
          choices: [
            { name: 'A', value: '0' },
            { name: 'B', value: '1' },
            { name: 'C', value: '2' },
            { name: 'D', value: '3' },
          ],
        },
        { name: 'chude', description: 'Chủ đề (mặc định: Chung)', type: 'string' },
      ],
    },
    {
      name: 'xoa',
      description: 'Xóa câu hỏi theo ID',
      options: [{ name: 'id', description: 'ID câu hỏi', type: 'integer', required: true, minValue: 1 }],
    },
    {
      name: 'danhsach',
      description: 'Xem danh sách câu hỏi hiện có',
    },
  ],
  async execute(ctx) {
    const sub = ctx.options.getSubcommand(true);

    if (sub === 'them') {
      const q = await prisma.triviaQuestion.create({
        data: {
          question: (ctx.options.getString('cauhoi', true) ?? '').trim(),
          optionA: (ctx.options.getString('a', true) ?? '').trim(),
          optionB: (ctx.options.getString('b', true) ?? '').trim(),
          optionC: (ctx.options.getString('c', true) ?? '').trim(),
          optionD: (ctx.options.getString('d', true) ?? '').trim(),
          correctIndex: Number.parseInt(ctx.options.getString('dapan', true) ?? '0', 10),
          category: ctx.options.getString('chude', false)?.trim() || 'Chung',
          createdBy: ctx.user.id,
        },
      });
      await ctx.reply({
        content: `Đã thêm câu hỏi Vấn Đạo **#${q.id}** (${q.category}).`,
        ephemeral: true,
      });
      return;
    }

    if (sub === 'xoa') {
      const id = ctx.options.getInteger('id', true) ?? 0;
      const existing = await prisma.triviaQuestion.findUnique({ where: { id } });
      if (!existing) {
        await ctx.reply({ content: `Không tìm thấy câu hỏi **#${id}**.`, ephemeral: true });
        return;
      }
      await prisma.triviaQuestion.delete({ where: { id } });
      await ctx.reply({ content: `Đã xóa câu hỏi **#${id}**.`, ephemeral: true });
      return;
    }

    if (sub === 'danhsach') {
      await ensureTriviaSeeded();
      const rows = await prisma.triviaQuestion.findMany({ orderBy: { id: 'asc' } });
      if (rows.length === 0) {
        await ctx.reply({ content: 'Kho câu hỏi đang trống.', ephemeral: true });
        return;
      }
      const pageSize = 8;
      await sendPaginatedEmbed({
        ctx,
        totalItems: rows.length,
        pageSize,
        buildEmbed(page, totalPages) {
          const slice = rows.slice(page * pageSize, (page + 1) * pageSize);
          const lines = slice.map(
            (r) => `**#${r.id}** [${r.category}] ${r.question} *(đáp: ${LETTERS[r.correctIndex]})*`,
          );
          return new EmbedBuilder()
            .setColor(0x5865f2)
            .setTitle(`Kho câu hỏi Vấn Đạo (${rows.length})`)
            .setDescription(lines.join('\n'))
            .setFooter({ text: `Trang ${page + 1}/${totalPages}` });
        },
      });
    }
  },
});
