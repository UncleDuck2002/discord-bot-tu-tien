import type { Client, GuildMember } from 'discord.js';
import { loadEnv } from '../env.js';
import { logger } from '../logger.js';

export function isAllowedGuild(guildId: string | null | undefined): boolean {
  if (!guildId) return false;
  return guildId === loadEnv().GUILD_ID;
}

/** Leave any guild that is not the configured single GUILD_ID. */
export async function enforceSingleGuild(client: Client): Promise<void> {
  const targetGuildId = loadEnv().GUILD_ID;
  for (const guild of client.guilds.cache.values()) {
    if (guild.id !== targetGuildId) {
      logger.warn(
        { guildId: guild.id, guildName: guild.name },
        'Leaving unauthorized guild (bot is locked to a single guild)',
      );
      try {
        await guild.leave();
      } catch (err) {
        logger.error({ err, guildId: guild.id }, 'Failed to leave unauthorized guild');
      }
    }
  }
}

/** Verify whether a user is a member of the single allowed guild (used for DM commands). */
export async function fetchAllowedGuildMember(
  client: Client,
  userId: string,
): Promise<GuildMember | null> {
  const guild = client.guilds.cache.get(loadEnv().GUILD_ID);
  if (!guild) return null;
  try {
    return await guild.members.fetch(userId);
  } catch {
    return null;
  }
}
