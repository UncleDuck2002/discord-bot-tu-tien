import { InteractionContextType } from 'discord.js';
import { describe, expect, it } from 'vitest';
import { buildSlashCommandJSON } from '../src/core/command.js';
import { commandRegistry } from '../src/core/registry.js';
import {
  buildHelpCategoryEmbed,
  buildHelpOverviewEmbed,
  helpCommand,
} from '../src/modules/utility/utilityCommands.js';
import { registerCommands } from '../src/registerAll.js';

function assertEmbedWithinDiscordLimits(embedJson: {
  title?: string;
  description?: string;
  fields?: Array<{ name: string; value: string }>;
}): void {
  let total = (embedJson.title?.length ?? 0) + (embedJson.description?.length ?? 0);
  expect(embedJson.fields?.length ?? 0).toBeLessThanOrEqual(25);
  for (const field of embedJson.fields ?? []) {
    expect(field.name.length).toBeLessThanOrEqual(256);
    expect(field.value.length).toBeLessThanOrEqual(1024);
    total += field.name.length + field.value.length;
  }
  expect(total).toBeLessThanOrEqual(6000);
}

describe('slash command DM context serialization', () => {
  it('sets contexts to BotDM only when dmOnly is true', () => {
    const guildPayload = buildSlashCommandJSON(helpCommand);
    expect(guildPayload.contexts).toBeUndefined();

    const dmPayload = buildSlashCommandJSON(helpCommand, { dmOnly: true });
    expect(dmPayload.contexts).toEqual([InteractionContextType.BotDM]);
  });
});

describe('help embed Discord length limits', () => {
  it('builds overview and every category embed for OWNER without overflowing limits', () => {
    if (commandRegistry.all().length === 0) {
      registerCommands();
    }
    const all = commandRegistry.all();
    expect(all.length).toBeGreaterThanOrEqual(41);

    const { embed, visibleCategories } = buildHelpOverviewEmbed(all, '!', true, true);
    assertEmbedWithinDiscordLimits(embed.toJSON());

    for (const cat of visibleCategories) {
      const catEmbed = buildHelpCategoryEmbed(all, cat, '!', true, true);
      assertEmbedWithinDiscordLimits(catEmbed.toJSON());
    }
  });
});
