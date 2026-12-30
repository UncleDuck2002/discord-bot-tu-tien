import { EmbedBuilder, type Client } from 'discord.js';
import { getGuildConfig } from '../../../db/configService.js';
import { prisma } from '../../../db/prisma.js';
import { logger } from '../../../logger.js';
import { formatNumber } from '../../../utils/format.js';
import { getActiveXpBoostMultiplier, grantXp, type XpSource } from '../cultivationService.js';

export const seclusionXpSource: XpSource = {
  id: 'seclusion',
  applyModifiers: false, // Boost is applied explicitly inside seclusion reward calculation.
};

export const protectorXpSource: XpSource = {
  id: 'protector',
  applyModifiers: false,
};

/** Complete overdue seclusion sessions and reward accumulated cultivation XP. */
export async function processDueSeclusions(client: Client): Promise<void> {
  const now = new Date();
  const due = await prisma.cultivator.findMany({
    where: {
      secludedUntil: { not: null, lte: now },
    },
    take: 50,
  });

  if (due.length === 0) return;
  const cfg = await getGuildConfig();

  for (const c of due) {
    const hours = c.seclusionHours ?? 1;
    const boost = await getActiveXpBoostMultiplier(c.userId, now);
    const baseReward = Math.round(cfg.seclusionXpPerHour * hours * boost);

    // Clear seclusion first so grantXp accepts the reward normally.
    await prisma.cultivator.update({
      where: { userId: c.userId },
      data: {
        secludedUntil: null,
        seclusionStartedAt: null,
        seclusionHours: null,
      },
    });

    const guild = client.guilds.cache.first() ?? null;
    const member = guild ? await guild.members.fetch(c.userId).catch(() => null) : null;

    const result = await grantXp(c.userId, baseReward, seclusionXpSource, {
      guild,
      member,
      allowSecluded: true,
    });

    if (!cfg.notifySeclusionDm) continue;

    try {
      const user = await client.users.fetch(c.userId);
      const embed = new EmbedBuilder()
        .setColor(0x57f287)
        .setTitle('🧘 Xuất quan thành công!')
        .setDescription(
          [
            `Đạo hữu đã hoàn thành **${hours} giờ** bế quan tu luyện.`,
            `Tu vi nhận được: **+${formatNumber(result.amountGranted)}**${boost > 1 ? ` (boost ×${boost})` : ''}`,
            result.bottlenecked
              ? '\n⚠️ *Đạo hữu đã chạm bình cảnh — hãy dùng `/dotpha` để đột phá đại cảnh giới!*'
              : '',
          ]
            .filter(Boolean)
            .join('\n'),
        );
      await user.send({ embeds: [embed] });
    } catch (err) {
      logger.debug({ err, userId: c.userId }, 'Could not DM seclusion completion notice');
    }
  }
}
