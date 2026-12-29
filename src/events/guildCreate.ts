import { Events, type Client } from 'discord.js';
import { isAllowedGuild } from '../core/guildGuard.js';
import { logger } from '../logger.js';

export function registerGuildCreateEvent(client: Client): void {
  client.on(Events.GuildCreate, async (guild) => {
    if (isAllowedGuild(guild.id)) {
      logger.info({ guildId: guild.id, name: guild.name }, 'Joined configured guild');
      return;
    }

    logger.warn(
      { guildId: guild.id, name: guild.name },
      'Joined unauthorized guild — leaving immediately',
    );
    try {
      await guild.leave();
    } catch (err) {
      logger.error({ err, guildId: guild.id }, 'Failed to leave unauthorized guild');
    }
  });
}
