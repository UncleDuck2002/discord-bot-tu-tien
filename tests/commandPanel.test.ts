import { beforeEach, expect, it, vi } from 'vitest';
import { MessageFlags, type ButtonInteraction, type StringSelectMenuInteraction } from 'discord.js';
import type { CommandContext } from '../src/core/command.js';
import { componentRouter } from '../src/core/componentRouter.js';
import { commandRegistry } from '../src/core/registry.js';
import { commandCooldowns, dispatchCommand } from '../src/core/dispatcher.js';
import { disabledCommands, manageable, setCommandsEnabled } from '../src/core/commandState.js';
import { invalidateConfigCache } from '../src/db/configService.js';
import { registerCommands, registerComponents } from '../src/registerAll.js';
import { helpCommand } from '../src/modules/utility/utilityCommands.js';

const cfg = vi.hoisted(() => ({ prefix: '!', disabledCommands: '[]' as string | undefined }));
vi.mock('../src/env.js', () => ({ loadEnv: () => ({ OWNER_ID: 'owner' }) }));
vi.mock('../src/logger.js', () => ({ logger: { error: vi.fn() } }));
vi.mock('../src/db/prisma.js', () => {
  const guildConfig = {
    findUnique: async () => ({ ...cfg }),
    findUniqueOrThrow: async () => ({ ...cfg }),
    update: async ({ data }: { data: typeof cfg }) => Object.assign(cfg, data),
  };
  return {
    usingD1: true,
    prisma: {
      guildConfig,
      adminRole: { findMany: async () => [{ roleId: 'mod' }] },
      $transaction: (fn: (tx: unknown) => unknown) =>
        fn({ guildConfig, dashboardAudit: { create: vi.fn() } }),
    },
  };
});
registerCommands();
registerComponents();
beforeEach(() => {
  cfg.disabledCommands = '[]';
  invalidateConfigCache();
});
function ctx(id = 'owner') {
  return {
    guild: {},
    isSlash: true,
    user: { id },
    member: { roles: { cache: id === 'admin' ? [{ id: 'mod' }] : [] } },
    options: { getString: () => null },
    defer: vi.fn(),
    reply: vi.fn(),
    editReply: vi.fn(),
    deferReply: vi.fn(),
    deferUpdate: vi.fn(),
    inCachedGuild: () => true,
    isStringSelectMenu: () => true,
  };
}
async function button(action: string, id = 'owner') {
  const i = { ...ctx(id), customId: 'cmdpanel:' + action };
  await componentRouter.handleButton(i as unknown as ButtonInteraction);
  return i;
}
async function select(action: string, value: string, id = 'admin') {
  const i = { ...ctx(id), customId: 'cmdpanel:' + action, values: [value] };
  await componentRouter.handleSelect(i as unknown as StringSelectMenuInteraction);
  return i;
}
const run = (cmd: string, c: unknown) =>
  dispatchCommand(commandRegistry.get(cmd)!, c as CommandContext);
it('opens privately, renders valid member groups and updates only selected commands', async () => {
  const admin = ctx('admin');
  await run('quanlylenh', admin);
  expect(admin.defer).toHaveBeenCalledWith(true);
  const groups = admin.editReply.mock.calls[0]![0].components[0].toJSON().components[0].options;
  expect(groups).toHaveLength(7);
  for (const group of groups) {
    const i = await select('category', group.value);
    const p = i.editReply.mock.calls[0]![0];
    expect(p.embeds[0].toJSON().description.length).toBeLessThanOrEqual(4096);
    expect(p.components[1].toJSON().components[0].options.length).toBeLessThanOrEqual(25);
  }
  const single = await select('command:utility', 'ping');
  const toggle = single.editReply.mock.calls[0]![0].components[2].toJSON().components[1];
  expect(toggle.custom_id).toBe('cmdpanel:off:utility:ping');
  await button('off:utility:ping', 'admin');
  expect(await disabledCommands()).toEqual(new Set(['ping']));
  await button('off:games:*');
  invalidateConfigCache();
  const games = commandRegistry
    .all()
    .filter((c) => c.category === 'games')
    .map((c) => c.name);
  expect(await disabledCommands()).toEqual(new Set(['ping', ...games]));
  await button('on:games:*');
  expect(await disabledCommands()).toEqual(new Set(['ping']));
  await button('on:utility:ping');
  expect(await disabledCommands()).toEqual(new Set());
});
it('checks every interaction and protects admin commands even with forged IDs', async () => {
  const prefix = { ...ctx(), isSlash: false };
  await run('quanlylenh', prefix);
  expect(Object.keys(prefix.reply.mock.calls[0]![0])).toEqual(['components']);
  expect((await button('open')).deferReply).toHaveBeenCalledWith({ flags: MessageFlags.Ephemeral });
  expect((await select('category', 'games', 'member')).editReply).not.toHaveBeenCalled();
  expect((await button('off:games:*', 'member')).editReply).not.toHaveBeenCalled();
  for (const cmd of commandRegistry.all().filter((c) => c.adminOnly || c.ownerOnly)) {
    expect(manageable(cmd)).toBe(false);
    await expect(setCommandsEnabled([cmd], false)).rejects.toThrow();
  }
  await button('off:admin:*');
  await button('off:utility:quanlylenh');
  expect(cfg.disabledCommands).toBe('[]');
});
it('blocks disabled commands before cooldown in guild and DM, including aliases', async () => {
  cfg.disabledCommands = '["help","ping"]';
  for (const name of ['h', 'commands', 'help', 'ping']) {
    const c = {
      ...ctx('member'),
      guild: name === 'ping' ? {} : null,
      isSlash: name === 'ping' || name === 'help',
    };
    await run(name, c);
    expect(c.reply).toHaveBeenCalledWith(
      expect.objectContaining({ content: expect.stringContaining('tắt') }),
    );
  }
  expect(commandCooldowns.checkAndSet('ping:member', 3)).toBe(0);
});
it('hides disabled commands in the help index and alias lookup', async () => {
  cfg.disabledCommands = '["avatar"]';
  const member = ctx('member');
  await helpCommand.execute(member as unknown as CommandContext);
  const text = JSON.stringify(member.reply.mock.calls[0]![0].embeds);
  expect(text).toContain('/ping');
  expect(text).not.toContain('/avatar');
  const detail = { ...ctx('member'), options: { getString: () => 'av' } };
  await helpCommand.execute(detail as unknown as CommandContext);
  expect(detail.reply.mock.calls[0]![0].embeds).toBeUndefined();
});
it('keeps pre-migration deployments usable without accepting writes', async () => {
  cfg.disabledCommands = undefined;
  expect(await disabledCommands()).toEqual(new Set());
  await expect(setCommandsEnabled([helpCommand], false)).rejects.toThrow('D1');
});
