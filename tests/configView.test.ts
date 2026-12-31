import { Prisma } from '@prisma/client';
import { MessageFlags, type ButtonInteraction, type StringSelectMenuInteraction } from 'discord.js';
import { expect, it, vi } from 'vitest';
import type { CommandContext } from '../src/core/command.js';
import { componentRouter } from '../src/core/componentRouter.js';
import { dispatchCommand } from '../src/core/dispatcher.js';
import { configCommand } from '../src/modules/config/configCommand.js';
import { registerConfigViewComponents } from '../src/modules/config/configView.js';

vi.mock('../src/env.js', () => ({ loadEnv: () => ({ OWNER_ID: 'owner' }) }));
vi.mock('../src/logger.js', () => ({ logger: { error: vi.fn() } }));
vi.mock('../src/db/prisma.js', () => ({
  usingD1: true,
  prisma: {
    guildConfig: {
      findUnique: async () =>
        Object.fromEntries(
          Prisma.dmmf.datamodel.models
            .find((m) => m.name === 'GuildConfig')!
            .fields.map((f) => [f.name, f.default ?? null]),
        ),
    },
    adminRole: { findMany: async () => [{ roleId: 'admin' }] },
    xpExclusion: {
      findMany: async () =>
        Array.from({ length: 60 }, (_, i) => ({ type: 'CHANNEL', targetId: String(i) })),
    },
    xpMultiplier: { findMany: async () => [{ type: 'ROLE', targetId: 'boost', multiplier: 1.5 }] },
  },
}));
registerConfigViewComponents();

function context(id: string, role = false) {
  return {
    user: { id },
    guild: {},
    member: { roles: { cache: role ? [{ id: 'admin' }] : [] } },
    isSlash: true,
    options: { getSubcommand: () => 'view' },
    defer: vi.fn(),
    reply: vi.fn(),
    editReply: vi.fn(),
    inCachedGuild: () => true,
    isStringSelectMenu: () => true,
    deferReply: vi.fn(),
    deferUpdate: vi.fn(),
  };
}
const run = (ctx: ReturnType<typeof context>) =>
  dispatchCommand(configCommand, ctx as unknown as CommandContext);

it('opens privately for the owner and renders six bounded groups for an admin', async () => {
  const ctx = context('owner');
  await run(ctx);
  expect(ctx.defer).toHaveBeenCalledWith(true);
  const panel = ctx.editReply.mock.calls[0]![0];
  expect(JSON.stringify(panel)).toContain('<@&admin>');
  const menu = panel.components[0].toJSON().components[0];
  expect(menu.options).toHaveLength(6);
  for (const option of menu.options) {
    const select = { ...context('member', true), customId: menu.custom_id, values: [option.value] };
    await componentRouter.handleSelect(select as unknown as StringSelectMenuInteraction);
    expect(select.deferUpdate).toHaveBeenCalled();
    const embed = select.editReply.mock.calls[0]![0].embeds[0];
    expect(embed.length).toBeLessThanOrEqual(6000);
    const data = embed.toJSON();
    expect(data.title).toContain(option.label);
    for (const field of data.fields) expect(field.value.length).toBeLessThanOrEqual(1024);
    if (option.value === 'xp') {
      expect(JSON.stringify(data)).toContain('<@&boost> ×1,5');
      expect(JSON.stringify(data)).toContain('40 mục khác');
    }
  }
});

it('shares only a button in the channel and checks permissions again on each interaction', async () => {
  const ctx = { ...context('member', true), isSlash: false };
  await run(ctx);
  const payload = ctx.reply.mock.calls[0]![0];
  expect(Object.keys(payload)).toEqual(['components']);
  const button = { ...ctx, customId: payload.components[0].toJSON().components[0].custom_id };
  await componentRouter.handleButton(button as unknown as ButtonInteraction);
  expect(button.deferReply).toHaveBeenCalledWith({ flags: MessageFlags.Ephemeral });
  expect(button.editReply).toHaveBeenCalledOnce();
  const denied = { ...context('member'), customId: button.customId };
  await componentRouter.handleButton(denied as unknown as ButtonInteraction);
  await componentRouter.handleSelect({
    ...denied,
    customId: 'configview:group',
    values: ['xp'],
  } as unknown as StringSelectMenuInteraction);
  expect(denied.reply).toHaveBeenCalledTimes(2);
  expect(denied.editReply).not.toHaveBeenCalled();
});

it('rejects ordinary members and DMs before displaying settings', async () => {
  for (const ctx of [context('member'), { ...context('owner'), guild: null }]) {
    await dispatchCommand(configCommand, ctx as unknown as CommandContext);
    expect(ctx.reply).toHaveBeenCalledWith(expect.objectContaining({ ephemeral: true }));
    expect(ctx.editReply).not.toHaveBeenCalled();
  }
});
