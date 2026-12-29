import { EmbedBuilder, type Client } from 'discord.js';
import { getGuildConfig } from '../db/configService.js';
import { logger } from '../logger.js';
import { truncate } from '../utils/format.js';

let clientRef: Client | null = null;

export function setErrorReporterClient(client: Client): void {
  clientRef = client;
}

export async function reportCriticalError(context: string, err: unknown): Promise<void> {
  logger.error({ err, context }, 'Critical error');
  if (!clientRef || !clientRef.isReady()) return;

  try {
    const config = await getGuildConfig();
    if (!config.logChannelId) return;

    const channel = await clientRef.channels.fetch(config.logChannelId);
    if (!channel || !channel.isTextBased() || !('send' in channel)) return;

    const message = err instanceof Error ? `${err.name}: ${err.message}` : String(err);
    const stack = err instanceof Error && err.stack ? err.stack : '';

    const embed = new EmbedBuilder()
      .setColor(0xed4245)
      .setTitle(`Lỗi nghiêm trọng — ${truncate(context, 180)}`)
      .setDescription(`\`\`\`\n${truncate(message, 1000)}\n\`\`\``)
      .setTimestamp();

    if (stack) {
      embed.addFields({
        name: 'Stack trace',
        value: `\`\`\`\n${truncate(stack, 950)}\n\`\`\``,
      });
    }

    await channel.send({ embeds: [embed] });
  } catch (reportErr) {
    logger.error({ err: reportErr }, 'Failed to report error to Discord log channel');
  }
}
