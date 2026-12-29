import {
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  EmbedBuilder,
  MessageFlags,
  type ButtonInteraction,
  type Client,
} from 'discord.js';
import { defineCommand } from '../../core/command.js';
import { componentRouter } from '../../core/componentRouter.js';
import { isBotAdmin } from '../../core/permissions.js';
import { prisma } from '../../db/prisma.js';
import { vi } from '../../i18n/vi.js';
import { logger } from '../../logger.js';
import { renderProgressBar, truncate } from '../../utils/format.js';
import { formatTimestamp, parseDurationSeconds } from '../../utils/time.js';

const NUMBER_EMOJIS = ['1️⃣', '2️⃣', '3️⃣', '4️⃣', '5️⃣', '6️⃣', '7️⃣', '8️⃣', '9️⃣', '🔟'];

interface PollWithDetails {
  id: number;
  question: string;
  channelId: string;
  messageId: string | null;
  creatorId: string;
  anonymous: boolean;
  closed: boolean;
  endsAt: Date | null;
  options: Array<{ id: number; label: string; position: number }>;
  votes: Array<{ optionId: number; userId: string }>;
}

function buildPollEmbed(poll: PollWithDetails): EmbedBuilder {
  const totalVotes = poll.votes.length;
  const lines = poll.options
    .slice()
    .sort((a, b) => a.position - b.position)
    .map((opt) => {
      const voters = poll.votes.filter((v) => v.optionId === opt.id);
      const count = voters.length;
      const pct = totalVotes > 0 ? Math.round((count / totalVotes) * 100) : 0;
      const emoji = NUMBER_EMOJIS[opt.position] ?? `${opt.position + 1}.`;
      const bar = renderProgressBar(pct, 10);
      let line = `${emoji} **${opt.label}**\n${bar} **${pct}%** (${count} phiếu)`;
      if (!poll.anonymous && count > 0) {
        const mentionList = voters.slice(0, 10).map((v) => `<@${v.userId}>`).join(', ');
        const extra = count > 10 ? ` +${count - 10}` : '';
        line += `\n↳ ${mentionList}${extra}`;
      }
      return line;
    });

  const meta: string[] = [
    poll.anonymous ? vi.polls.anonymousBadge : vi.polls.publicBadge,
    vi.polls.totalVotes(totalVotes),
  ];
  if (poll.endsAt) {
    meta.push(
      poll.closed
        ? vi.polls.endedAt(formatTimestamp(poll.endsAt, 'f'))
        : vi.polls.endsAt(formatTimestamp(poll.endsAt, 'R')),
    );
  }

  return new EmbedBuilder()
    .setColor(poll.closed ? 0x99aab5 : 0x5865f2)
    .setTitle(
      `${poll.closed ? vi.polls.closedTitlePrefix : vi.polls.titlePrefix}${truncate(poll.question, 220)}`,
    )
    .setDescription(`${lines.join('\n\n')}\n\n${meta.join(' • ')}`)
    .setFooter({ text: `Poll #${poll.id}` });
}

function buildPollComponents(poll: PollWithDetails): ActionRowBuilder<ButtonBuilder>[] {
  const rows: ActionRowBuilder<ButtonBuilder>[] = [];
  const sorted = poll.options.slice().sort((a, b) => a.position - b.position);

  let currentRow = new ActionRowBuilder<ButtonBuilder>();
  for (const opt of sorted) {
    if (currentRow.components.length >= 5) {
      rows.push(currentRow);
      currentRow = new ActionRowBuilder<ButtonBuilder>();
    }
    const emoji = NUMBER_EMOJIS[opt.position];
    const btn = new ButtonBuilder()
      .setCustomId(`poll:${poll.id}:${opt.id}`)
      .setLabel(truncate(opt.label, 70))
      .setStyle(ButtonStyle.Primary)
      .setDisabled(poll.closed);
    if (emoji) btn.setEmoji(emoji);
    currentRow.addComponents(btn);
  }

  if (currentRow.components.length > 0) {
    rows.push(currentRow);
  }

  if (!poll.closed) {
    const closeBtn = new ButtonBuilder()
      .setCustomId(`poll:${poll.id}:close`)
      .setLabel(vi.polls.closeButtonLabel)
      .setStyle(ButtonStyle.Danger);
    // Discord allows at most 5 action rows and 5 buttons per row.
    const lastRow = rows[rows.length - 1];
    if (lastRow && lastRow.components.length < 5) {
      lastRow.addComponents(closeBtn);
    } else if (rows.length < 5) {
      rows.push(new ActionRowBuilder<ButtonBuilder>().addComponents(closeBtn));
    }
  }

  return rows;
}

async function loadPoll(pollId: number): Promise<PollWithDetails | null> {
  return await prisma.poll.findUnique({
    where: { id: pollId },
    include: {
      options: { orderBy: { position: 'asc' } },
      votes: true,
    },
  });
}

async function updatePollMessage(client: Client, poll: PollWithDetails): Promise<void> {
  if (!poll.messageId) return;
  try {
    const channel = await client.channels.fetch(poll.channelId);
    if (!channel || !channel.isTextBased()) return;
    const msg = await channel.messages.fetch(poll.messageId);
    await msg.edit({
      embeds: [buildPollEmbed(poll)],
      components: buildPollComponents(poll),
    });
  } catch (err) {
    logger.warn({ err, pollId: poll.id }, 'Failed to update poll message');
  }
}

export async function closePollById(client: Client, pollId: number): Promise<boolean> {
  const poll = await prisma.poll.findUnique({ where: { id: pollId } });
  if (!poll || poll.closed) return false;

  await prisma.poll.update({
    where: { id: pollId },
    data: { closed: true, endsAt: poll.endsAt ?? new Date() },
  });
  const refreshed = await loadPoll(pollId);
  if (refreshed) {
    await updatePollMessage(client, refreshed);
  }
  return true;
}

async function handlePollButton(interaction: ButtonInteraction): Promise<void> {
  const parts = interaction.customId.split(':');
  const pollId = Number.parseInt(parts[1] ?? '', 10);
  const action = parts[2] ?? '';
  if (!Number.isInteger(pollId)) return;

  const poll = await loadPoll(pollId);
  if (!poll) {
    await interaction.reply({ content: vi.polls.notFound, flags: MessageFlags.Ephemeral });
    return;
  }

  if (action === 'close') {
    const member =
      interaction.guild && interaction.user
        ? await interaction.guild.members.fetch(interaction.user.id).catch(() => null)
        : null;
    const admin = await isBotAdmin(interaction.user.id, member);
    if (interaction.user.id !== poll.creatorId && !admin) {
      await interaction.reply({ content: vi.polls.noPermissionClose, flags: MessageFlags.Ephemeral });
      return;
    }
    if (poll.closed) {
      await interaction.reply({ content: vi.polls.alreadyClosed, flags: MessageFlags.Ephemeral });
      return;
    }
    await closePollById(interaction.client, pollId);
    await interaction.reply({ content: vi.polls.closedOk(pollId), flags: MessageFlags.Ephemeral });
    return;
  }

  if (poll.closed) {
    await interaction.reply({ content: vi.polls.voteClosed, flags: MessageFlags.Ephemeral });
    return;
  }

  const optionId = Number.parseInt(action, 10);
  const opt = poll.options.find((o) => o.id === optionId);
  if (!opt) {
    await interaction.reply({ content: vi.polls.notFound, flags: MessageFlags.Ephemeral });
    return;
  }

  const existingVote = await prisma.pollVote.findUnique({
    where: { pollId_userId: { pollId, userId: interaction.user.id } },
  });

  if (existingVote) {
    await prisma.pollVote.update({
      where: { id: existingVote.id },
      data: { optionId },
    });
  } else {
    await prisma.pollVote.create({
      data: { pollId, optionId, userId: interaction.user.id },
    });
  }

  const refreshed = await loadPoll(pollId);
  if (refreshed) {
    await interaction.update({
      embeds: [buildPollEmbed(refreshed)],
      components: buildPollComponents(refreshed),
    });
    await interaction.followUp({
      content: existingVote
        ? vi.polls.voteChanged(opt.label)
        : vi.polls.voteRecorded(opt.label),
      flags: MessageFlags.Ephemeral,
    });
  }
}

export function registerPollComponents(): void {
  componentRouter.registerButton('poll', handlePollButton);
}

export async function processDuePolls(client: Client): Promise<void> {
  const now = new Date();
  const due = await prisma.poll.findMany({
    where: { closed: false, endsAt: { lte: now } },
    select: { id: true },
    take: 25,
  });

  for (const row of due) {
    await closePollById(client, row.id);
  }
}

export const pollCommand = defineCommand({
  name: 'poll',
  description: 'Tạo và quản lý bình chọn bằng nút bấm',
  category: 'polls',
  cooldownSec: 5,
  subcommands: [
    {
      name: 'create',
      description: 'Tạo một bình chọn mới (2-10 lựa chọn, phân cách bằng dấu |)',
      options: [
        {
          name: 'question',
          description: 'Câu hỏi bình chọn',
          type: 'string',
          required: true,
        },
        {
          name: 'options',
          description: 'Các lựa chọn phân cách bằng dấu | (vd: Phở | Bún bò | Cơm tấm)',
          type: 'string',
          required: true,
        },
        {
          name: 'duration',
          description: 'Thời lượng tự đóng (vd: 30m, 2h, 1d)',
          type: 'string',
        },
        {
          name: 'anonymous',
          description: 'Ẩn danh sách người bình chọn?',
          type: 'boolean',
        },
      ],
    },
    {
      name: 'close',
      description: 'Đóng sớm một bình chọn theo ID',
      options: [
        {
          name: 'id',
          description: 'ID của bình chọn',
          type: 'integer',
          required: true,
          minValue: 1,
        },
      ],
    },
  ],
  async execute(ctx) {
    const sub = ctx.options.getSubcommand(true);

    if (sub === 'create') {
      if (!ctx.channel) return;
      const question = (ctx.options.getString('question', true) ?? '').trim();
      const rawOptions = ctx.options.getString('options', true) ?? '';
      const durationRaw = ctx.options.getString('duration', false);
      const anonymous = ctx.options.getBoolean('anonymous', false) ?? false;

      const parsedOptions = rawOptions
        .split('|')
        .map((s) => s.trim())
        .filter((s) => s.length > 0);

      if (parsedOptions.length < 2 || parsedOptions.length > 10) {
        await ctx.reply({ content: vi.polls.invalidOptions, ephemeral: true });
        return;
      }

      let endsAt: Date | null = null;
      if (durationRaw) {
        const sec = parseDurationSeconds(durationRaw);
        if (!sec || sec < 60) {
          await ctx.reply({ content: vi.polls.invalidDuration, ephemeral: true });
          return;
        }
        endsAt = new Date(Date.now() + sec * 1000);
      }

      const created = await prisma.poll.create({
        data: {
          question: truncate(question, 250),
          channelId: ctx.channel.id,
          creatorId: ctx.user.id,
          anonymous,
          endsAt,
          options: {
            create: parsedOptions.map((label, idx) => ({
              label: truncate(label, 100),
              position: idx,
            })),
          },
        },
        include: {
          options: { orderBy: { position: 'asc' } },
          votes: true,
        },
      });

      const sent = await ctx.reply({
        embeds: [buildPollEmbed(created)],
        components: buildPollComponents(created),
      });

      if (sent && 'id' in sent) {
        await prisma.poll.update({
          where: { id: created.id },
          data: { messageId: sent.id },
        });
      }
      return;
    }

    if (sub === 'close') {
      const id = ctx.options.getInteger('id', true);
      if (!id) return;

      const poll = await prisma.poll.findUnique({ where: { id } });
      if (!poll) {
        await ctx.reply({ content: vi.polls.notFound, ephemeral: true });
        return;
      }
      const admin = await isBotAdmin(ctx.user.id, ctx.member);
      if (poll.creatorId !== ctx.user.id && !admin) {
        await ctx.reply({ content: vi.polls.noPermissionClose, ephemeral: true });
        return;
      }
      if (poll.closed) {
        await ctx.reply({ content: vi.polls.alreadyClosed, ephemeral: true });
        return;
      }

      const client = ctx.interaction?.client ?? ctx.message?.client;
      if (client) {
        await closePollById(client, id);
      }
      await ctx.reply({ content: vi.polls.closedOk(id), ephemeral: true });
    }
  },
});
