import { REST, Routes } from 'discord.js';
import { buildSlashCommandJSON } from './core/command.js';
import { commandRegistry } from './core/registry.js';
import { loadEnv } from './env.js';
import { logger } from './logger.js';
import { registerCommands } from './registerAll.js';

/** Register all slash commands specifically to the single configured guild (instant updates). */
export async function deployGuildCommands(): Promise<void> {
  const env = loadEnv();
  const rest = new REST({ version: '10' }).setToken(env.DISCORD_TOKEN);
  const body = commandRegistry.all().map((cmd) => buildSlashCommandJSON(cmd));

  logger.info({ count: body.length, guildId: env.GUILD_ID }, 'Deploying guild slash commands');
  await rest.put(Routes.applicationGuildCommands(env.CLIENT_ID, env.GUILD_ID), { body });
  logger.info({ count: body.length }, 'Guild slash commands deployed');
}

// Allow running directly via `npm run deploy`.
const isMain =
  process.argv[1] &&
  (process.argv[1].endsWith('deployCommands.ts') ||
    process.argv[1].endsWith('deployCommands.js'));

if (isMain) {
  registerCommands();
  deployGuildCommands()
    .then(() => process.exit(0))
    .catch((err) => {
      logger.error({ err }, 'Failed to deploy guild slash commands');
      process.exit(1);
    });
}
