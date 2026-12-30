import { refundInterruptedGames } from './modules/games/stakes.js';
import { createDiscordClient } from './client.js';
import { reportCriticalError, setErrorReporterClient } from './core/errorReporter.js';
import { scheduler } from './core/scheduler.js';
import { closeDatabase, initDatabase } from './db/prisma.js';
import { loadEnv } from './env.js';
import { registerGuildCreateEvent } from './events/guildCreate.js';
import { registerInteractionCreateEvent } from './events/interactionCreate.js';
import { registerMessageCreateEvent } from './events/messageCreate.js';
import { registerReadyEvent } from './events/ready.js';
import { logger } from './logger.js';
import { registerCommands, registerComponents, registerScheduledTasks } from './registerAll.js';

async function bootstrap(): Promise<void> {
  // Validate environment variables immediately on startup.
  const env = loadEnv();

  await initDatabase();
  const refunded = await refundInterruptedGames();
  if (refunded) logger.info({ refunded }, 'Refunded interrupted game sessions');

  registerCommands();
  registerComponents();

  const client = createDiscordClient();
  setErrorReporterClient(client);

  registerReadyEvent(client);
  registerGuildCreateEvent(client);
  registerInteractionCreateEvent(client);
  registerMessageCreateEvent(client);
  registerScheduledTasks(client);

  process.on('unhandledRejection', (reason) => {
    void reportCriticalError('unhandledRejection', reason);
  });

  process.on('uncaughtException', (err) => {
    void reportCriticalError('uncaughtException', err).finally(() => {
      process.exit(1);
    });
  });

  const shutdown = async (signal: string) => {
    logger.info({ signal }, 'Shutting down gracefully');
    scheduler.stop();
    client.destroy();
    await closeDatabase();
    process.exit(0);
  };

  process.on('SIGINT', () => void shutdown('SIGINT'));
  process.on('SIGTERM', () => void shutdown('SIGTERM'));

  await client.login(env.DISCORD_TOKEN);
}

bootstrap().catch((err) => {
  logger.fatal({ err }, 'Fatal error during bot startup');
  process.exit(1);
});
