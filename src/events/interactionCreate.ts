import { Events, MessageFlags, type Client } from 'discord.js';
import { componentRouter } from '../core/componentRouter.js';
import { createSlashContext } from '../core/context.js';
import { dispatchCommand } from '../core/dispatcher.js';
import { fetchAllowedGuildMember, isAllowedGuild } from '../core/guildGuard.js';
import { commandRegistry } from '../core/registry.js';
import { vi } from '../i18n/vi.js';

export function registerInteractionCreateEvent(client: Client): void {
  client.on(Events.InteractionCreate, async (interaction) => {
    // Ignore all interactions from unauthorized guilds.
    if (interaction.guildId && !isAllowedGuild(interaction.guildId)) {
      return;
    }

    if (interaction.isChatInputCommand()) {
      const cmd = commandRegistry.get(interaction.commandName);
      if (!cmd) return;

      // DM interaction guard: allow only commands marked dmAllowed AND only for guild members.
      if (!interaction.guildId) {
        if (!cmd.dmAllowed) {
          await interaction.reply({ content: vi.common.serverOnly, flags: MessageFlags.Ephemeral });
          return;
        }
        const member = await fetchAllowedGuildMember(client, interaction.user.id);
        if (!member) {
          await interaction.reply({ content: vi.common.notMember, flags: MessageFlags.Ephemeral });
          return;
        }
      }

      const ctx = createSlashContext(interaction);
      await dispatchCommand(cmd, ctx);
      return;
    }

    if (interaction.isButton()) {
      await componentRouter.handleButton(interaction);
      return;
    }

    if (interaction.isAnySelectMenu()) {
      await componentRouter.handleSelect(interaction);
      return;
    }

    if (interaction.isModalSubmit()) {
      await componentRouter.handleModal(interaction);
    }
  });
}
