import { EmbedBuilder, type Client } from 'discord.js';
import { defineCommand } from '../../core/command.js';
import { getGuildConfig } from '../../db/configService.js';
import { prisma } from '../../db/prisma.js';
import { vi } from '../../i18n/vi.js';
import { logger } from '../../logger.js';
import {
  formatDurationVi,
  formatTimestamp,
  parseDurationSeconds,
  parseTimeInput,
} from '../../utils/time.js';

const MIN_REPEAT_SECONDS = 300; // 5 minutes
const RETRY_DELAY_MS = 5 * 60_000;

export const remindCommand = defineCommand({
  name: 'remind',
  description: 'Đặt, xem và xóa nhắc nhở cá nhân',
  category: 'reminders',
  dmAllowed: true,
  cooldownSec: 2,
  subcommands: [
    {
      name: 'set',
      description: 'Tạo một nhắc nhở mới',
      options: [
        {
          name: 'time',
          description: 'Thời gian (vd: 10m, 2h30m, 1d, 20:00, 31/12 20:00)',
          type: 'string',
          required: true,
        },
        {
          name: 'content',
          description: 'Nội dung cần nhắc',
          type: 'string',
          required: true,
        },
        {
          name: 'repeat',
          description: 'Chu kỳ lặp lại (tùy chọn, tối thiểu 5m, vd: 1d, 1w)',
          type: 'string',
        },
      ],
    },
    {
      name: 'list',
      description: 'Xem danh sách nhắc nhở đang chờ',
    },
    {
      name: 'delete',
      description: 'Xóa một nhắc nhở theo ID',
      options: [
        {
          name: 'id',
          description: 'ID của nhắc nhở',
          type: 'integer',
          required: true,
          minValue: 1,
        },
      ],
    },
  ],
  async execute(ctx) {
    const sub = ctx.options.getSubcommand(true);

    if (sub === 'set') {
      const cfg = await getGuildConfig();
      const timeRaw = ctx.options.getString('time', true) ?? '';
      const content = (ctx.options.getString('content', true) ?? '').trim();
      const repeatRaw = ctx.options.getString('repeat', false);

      const remindAt = parseTimeInput(timeRaw, new Date(), cfg.timezone);
      if (!remindAt) {
        await ctx.reply({ content: vi.reminders.invalidTime, ephemeral: true });
        return;
      }

      let intervalSeconds: number | null = null;
      if (repeatRaw) {
        const parsedRepeat = parseDurationSeconds(repeatRaw);
        if (!parsedRepeat || parsedRepeat < MIN_REPEAT_SECONDS) {
          await ctx.reply({ content: vi.reminders.invalidRepeat, ephemeral: true });
          return;
        }
        intervalSeconds = parsedRepeat;
      }

      const created = await prisma.reminder.create({
        data: {
          userId: ctx.user.id,
          channelId: ctx.guild ? ctx.channel?.id ?? null : null,
          content: content.slice(0, 500),
          remindAt,
          intervalSeconds,
        },
      });

      const repeatText = intervalSeconds
        ? vi.reminders.repeatSuffix(formatDurationVi(intervalSeconds))
        : '';

      await ctx.reply({
        content: vi.reminders.created(
          created.id,
          created.content,
          formatTimestamp(remindAt, 'F'),
          repeatText,
        ),
        ephemeral: true,
      });
      return;
    }

    if (sub === 'list') {
      const rows = await prisma.reminder.findMany({
        where: { userId: ctx.user.id, delivered: false },
        orderBy: { remindAt: 'asc' },
        take: 25,
      });

      if (rows.length === 0) {
        await ctx.reply({ content: vi.reminders.listEmpty, ephemeral: true });
        return;
      }

      const lines = rows.map((r) => {
        const repeat = r.intervalSeconds
          ? ` (lặp mỗi ${formatDurationVi(r.intervalSeconds)})`
          : '';
        return `**#${r.id}** — ${formatTimestamp(r.remindAt, 'f')} (${formatTimestamp(r.remindAt, 'R')})${repeat}\n> ${r.content}`;
      });

      const embed = new EmbedBuilder()
        .setColor(0x5865f2)
        .setTitle(vi.reminders.listTitle)
        .setDescription(lines.join('\n\n'));

      await ctx.reply({ embeds: [embed], ephemeral: true });
      return;
    }

    if (sub === 'delete') {
      const id = ctx.options.getInteger('id', true);
      if (!id) return;

      const existing = await prisma.reminder.findFirst({
        where: { id, userId: ctx.user.id, delivered: false },
      });
      if (!existing) {
        await ctx.reply({ content: vi.reminders.notFound(id), ephemeral: true });
        return;
      }

      await prisma.reminder.delete({ where: { id: existing.id } });
      await ctx.reply({ content: vi.reminders.deleted(id), ephemeral: true });
    }
  },
});

/** Deliver all overdue reminders (tries DM first, falls back to origin channel with mention). */
export async function processDueReminders(client: Client): Promise<void> {
  const now = new Date();
  const due = await prisma.reminder.findMany({
    where: {
      delivered: false,
      remindAt: { lte: now },
      OR: [{ retryAt: null }, { retryAt: { lte: now } }],
    },
    orderBy: { remindAt: 'asc' },
    take: 50,
  });

  for (const reminder of due) {
    const nextRemindAt = reminder.intervalSeconds
      ? computeNextOccurrence(reminder.remindAt, reminder.intervalSeconds, now)
      : null;

    const embed = new EmbedBuilder()
      .setColor(0xfee75c)
      .setTitle(vi.reminders.dmTitle)
      .setDescription(reminder.content)
      .setTimestamp(reminder.remindAt);

    if (nextRemindAt) {
      embed.setFooter({
        text: `Nhắc lặp mỗi ${formatDurationVi(reminder.intervalSeconds!)}`,
      });
    }

    let delivered = false;
    try {
      const user = await client.users.fetch(reminder.userId);
      await user.send({
        embeds: [embed],
        content: nextRemindAt
          ? vi.reminders.nextRepeatFooter(formatTimestamp(nextRemindAt, 'f'))
          : undefined,
      });
      delivered = true;
    } catch {
      // DM blocked or closed — fall back to the channel where it was created.
    }

    if (!delivered && reminder.channelId) {
      try {
        const ch = await client.channels.fetch(reminder.channelId);
        if (ch && ch.isTextBased() && 'send' in ch) {
          await ch.send({
            content: vi.reminders.fallbackNotice(reminder.userId),
            embeds: [embed],
          });
          delivered = true;
        }
      } catch (err) {
        logger.warn({ err, reminderId: reminder.id }, 'Failed fallback reminder delivery');
      }
    }

    // A user may delete the reminder while a Discord request is in flight.
    await prisma.reminder.updateMany({
      where: { id: reminder.id, delivered: false, remindAt: reminder.remindAt },
      data: !delivered
        ? { retryAt: new Date(Date.now() + RETRY_DELAY_MS) }
        : nextRemindAt
          ? { remindAt: nextRemindAt, retryAt: null }
          : { delivered: true, retryAt: null },
    });
  }
}

function computeNextOccurrence(current: Date, intervalSec: number, now: Date): Date {
  const stepMs = intervalSec * 1000;
  const elapsed = now.getTime() - current.getTime();
  return new Date(current.getTime() + (Math.floor(elapsed / stepMs) + 1) * stepMs);
}
