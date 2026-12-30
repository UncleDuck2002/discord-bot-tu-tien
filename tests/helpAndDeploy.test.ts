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
    expect(all.length).toBeGreaterThanOrEqual(42);

    for (const scope of ['public', 'admin'] as const) {
      const { embed, visibleCategories } = buildHelpOverviewEmbed(all, '!', true, true, scope);
      assertEmbedWithinDiscordLimits(embed.toJSON());

      for (const cat of visibleCategories) {
        const catEmbed = buildHelpCategoryEmbed(all, cat, '!', true, true);
        assertEmbedWithinDiscordLimits(catEmbed.toJSON());
      }
    }
  });

  it('hides every admin category from the public /help overview', () => {
    if (commandRegistry.all().length === 0) {
      registerCommands();
    }
    const all = commandRegistry.all();

    // Admin viewing public scope still only sees public categories.
    const adminViewingPublic = buildHelpOverviewEmbed(all, '!', true, true, 'public');
    expect(adminViewingPublic.visibleCategories).toEqual([
      'utility',
      'reminders',
      'polls',
      'leveling',
      'economy',
      'shop',
      'games',
    ]);

    // No admin-only or owner-only command may leak into the public overview text.
    const publicText = JSON.stringify(adminViewingPublic.embed.toJSON().fields ?? []);
    for (const cmd of all.filter((c) => c.adminOnly || c.ownerOnly)) {
      expect(publicText).not.toContain(`/${cmd.name}`);
    }
  });

  it('shows admin categories only to privileged users in /helpadmin', () => {
    if (commandRegistry.all().length === 0) {
      registerCommands();
    }
    const all = commandRegistry.all();

    const ownerView = buildHelpOverviewEmbed(all, '!', true, true, 'admin');
    expect(ownerView.visibleCategories).toContain('adminCultivation');
    expect(ownerView.visibleCategories).toContain('adminEconomy');
    expect(ownerView.visibleCategories).toContain('admin');

    // A plain member (no admin, no owner) must see nothing in the admin scope.
    const memberView = buildHelpOverviewEmbed(all, '!', false, false, 'admin');
    expect(memberView.visibleCategories).toEqual([]);
    expect(memberView.embed.toJSON().fields ?? []).toHaveLength(0);
  });
});
