import type { Message } from 'discord.js';
import { getGuildConfig } from '../../../db/configService.js';
import { prisma } from '../../../db/prisma.js';
import { randomInt } from '../../../utils/random.js';
import { grantXp, type XpSource } from '../cultivationService.js';

export const messageXpSource: XpSource = {
  id: 'message',
  applyModifiers: true,
};

export async function handleMessageXp(message: Message): Promise<void> {
  if (!message.guild || message.author.bot || !message.member) return;
  const cfg = await getGuildConfig();
  if (!cfg.xpEnabled) return;

  const existing = await prisma.cultivator.findUnique({
    where: { userId: message.author.id },
    select: { lastMessageXpAt: true },
  });

  const now = Date.now();
  if (
    existing?.lastMessageXpAt &&
    now - existing.lastMessageXpAt.getTime() < cfg.messageXpCooldown * 1000
  ) {
    // Still count message activity without awarding XP.
    await prisma.cultivator.update({
      where: { userId: message.author.id },
      data: { totalMessages: { increment: 1 } },
    });
    return;
  }

  const base = randomInt(cfg.messageXpMin, cfg.messageXpMax);
  const parentChannelId =
    'parentId' in message.channel && message.channel.parentId
      ? message.channel.parentId
      : null;

  await grantXp(message.author.id, base, messageXpSource, {
    guild: message.guild,
    member: message.member,
    channel: message.channel,
    channelId: message.channelId,
    parentChannelId,
    incrementMessages: true,
  });
}
