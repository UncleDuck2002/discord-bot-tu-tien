import { Events, type Client } from 'discord.js';
import { enforceSingleGuild } from '../core/guildGuard.js';
import { scheduler } from '../core/scheduler.js';
import { deployGuildCommands } from '../deployCommands.js';
import { loadEnv } from '../env.js';
import { logger } from '../logger.js';

export function registerReadyEvent(client: Client): void {
  client.once(Events.ClientReady, async (readyClient) => {
    logger.info(
      { tag: readyClient.user.tag, id: readyClient.user.id, guilds: readyClient.guilds.cache.size },
      'Bot is ready',
    );

    await enforceSingleGuild(readyClient);

    try {
      await deployGuildCommands();
    } catch (err) {
      logger.error({ err }, 'Auto-deploy of guild slash commands failed on startup');
    }

    const env = loadEnv();
    if (!readyClient.guilds.cache.has(env.GUILD_ID)) {
      logger.warn(
        { guildId: env.GUILD_ID },
        'Bot is not currently in the configured GUILD_ID — invite it using the link in README.md',
      );
    }

    if (process.env.DB_BACKEND === 'd1') {
      const { syncDashboard } = await import('../db/dashboard.js');
      const { startMemberService } = await import('../db/memberService.js');
      const guild = readyClient.guilds.cache.get(env.GUILD_ID);
      if (guild) startMemberService(guild);
      let running = false;
      const sync = async () => {
        if (running || !client.isReady()) return;
        running = true;
        try {
          await syncDashboard(readyClient.guilds.cache.get(env.GUILD_ID));
        } catch (err) {
          logger.warn({ err }, 'Dashboard sync failed');
        } finally {
          running = false;
        }
      };
      void sync();
      setInterval(sync, 30000).unref();
    }
    scheduler.start(15_000);
  });
}
