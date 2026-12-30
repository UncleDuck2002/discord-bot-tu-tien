import { REST, Routes } from 'discord.js';
import { buildSlashCommandJSON } from './core/command.js';
import { commandRegistry } from './core/registry.js';
import { loadEnv } from './env.js';
import { logger } from './logger.js';
import { registerCommands } from './registerAll.js';

/**
 * Register all slash commands specifically to the single configured guild (instant updates),
 * and register `dmAllowed` commands globally with `BotDM` context only so they appear in DMs
 * without duplicating in the guild or exposing commands in other servers.
 */
export async function deployGuildCommands(): Promise<void> {
  const env = loadEnv();
  const rest = new REST({ version: '10' }).setToken(env.DISCORD_TOKEN);
  const allCommands = commandRegistry.all();
  const guildBody = allCommands.map((cmd) => buildSlashCommandJSON(cmd));

  logger.info({ count: guildBody.length, guildId: env.GUILD_ID }, 'Deploying guild slash commands');
  const guildResult = (await rest.put(
    Routes.applicationGuildCommands(env.CLIENT_ID, env.GUILD_ID),
    { body: guildBody },
  )) as Array<{ name: string }>;

  const hasHelp = Array.isArray(guildResult) && guildResult.some((c) => c.name === 'help');
  logger.info(
    {
      deployedCount: Array.isArray(guildResult) ? guildResult.length : guildBody.length,
      hasHelp,
    },
    'Guild slash commands deployed',
  );

  // Register dmAllowed commands for BotDM context only.
  const dmBody = allCommands
    .filter((cmd) => cmd.dmAllowed)
    .map((cmd) => buildSlashCommandJSON(cmd, { dmOnly: true }));

  if (dmBody.length > 0) {
    try {
      const dmResult = (await rest.put(Routes.applicationCommands(env.CLIENT_ID), {
        body: dmBody,
      })) as Array<{ name: string }>;
      logger.info(
        {
          deployedCount: Array.isArray(dmResult) ? dmResult.length : dmBody.length,
          commands: dmBody.map((c) => c.name),
        },
        'BotDM slash commands deployed',
      );
    } catch (err) {
      logger.error({ err }, 'Failed to deploy BotDM slash commands');
    }
  }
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
