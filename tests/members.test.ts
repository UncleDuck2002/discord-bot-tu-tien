import { expect, it, vi } from 'vitest';
import type { Guild, GuildMember, Role } from 'discord.js';
import { PermissionsBitField } from 'discord.js';
import { simulateD1 } from './d1Harness.js';
import { memberApi } from '../dashboard/memberApi.js';
import { prisma } from '../src/db/prisma.js';
import { applyMemberEdit, processJob } from '../src/db/memberJobs.js';
import { profile, protectedRole } from '../src/db/memberRoles.js';
import { token, fold, type Edit } from '../src/core/memberEdit.js';
vi.mock('../src/db/prisma.js', () => ({ prisma: {} }));
vi.mock('../src/env.js', () => ({ loadEnv: () => ({ OWNER_ID: 'owner' }) }));
vi.mock('../src/logger.js', () => ({ logger: { warn: vi.fn() } }));
const target = '10000000000000000';
const member = {
  id: target,
  user: { username: 'test' },
  roles: { cache: [] },
  displayAvatarURL: () => '',
} as unknown as GuildMember;
it('syncs the Discord display color and leaves uncolored names to the theme', () => {
  const colored = Object.assign({}, member, { displayColor: 0xeab456, displayHexColor: '#eab456' });
  expect(profile(colored).color).toBe('#eab456');
  expect(
    profile(Object.assign({}, member, { displayColor: 0, displayHexColor: '#000000' })).color,
  ).toBeUndefined();
});
it('keeps Discord gradient and holographic stops including leading zeroes', () => {
  const data = (tertiaryColor: number | null) =>
    profile({
      ...member,
      displayColor: 0x123456,
      displayHexColor: '#123456',
      roles: { ...member.roles, color: { colors: { secondaryColor: 0x0033ff, tertiaryColor } } },
    } as unknown as GuildMember);
  expect(data(null).secondary).toBe('#0033ff');
  expect(data(null).tertiary).toBeUndefined();
  expect(data(0xff00ff).tertiary).toBe('#ff00ff');
});
it('protects admin and moderation roles', () => {
  const role = {
    id: 'r',
    permissions: new PermissionsBitField(),
    guild: { channels: { cache: [] } },
  } as unknown as Role;
  expect(protectedRole(role, new Set())).toBe(false);
  expect(protectedRole(role, new Set(['r']))).toBe(true);
  role.permissions.add(PermissionsBitField.Flags.ManageRoles);
  expect(protectedRole(role, new Set())).toBe(true);
});
it('syncs current members including bots, paginates, checks rights and preserves audit records', async () => {
  const f = await simulateD1();
  try {
    const { prisma: p, binding: db } = f;
    const list = Array.from({ length: 27 }, (_, i) => {
      const id = String(BigInt(target) + BigInt(i)),
        name = i ? 'Test ' + i : 'Đức';
      return {
        id,
        profile: JSON.stringify({ id, name, bot: i === 1, roles: [], joined: i }),
        search: fold(name + ' ' + id),
      };
    });
    await f.directory({ rows: list, remove: [], catalog: '[]' });
    const call = (url: string, edit?: Edit, owner = false) =>
      memberApi(
        new Request('https://example.invalid/api/' + url, {
          method: edit ? 'POST' : 'GET',
          body: JSON.stringify(edit),
        }),
        db as unknown as Parameters<typeof memberApi>[1],
        owner ? 'owner' : 'admin',
        owner,
      );
    expect((await (await call('members')).json()).rows).toHaveLength(25);
    expect((await (await call('members?page=1')).json()).rows).toHaveLength(2);
    expect((await (await call('members?type=bot')).json()).total).toBe(1);
    expect((await (await call('members?q=duc')).json()).total).toBe(1);
    await f.directory({ rows: [], remove: [list[1]!.id] });
    expect((await (await call('members?type=bot')).json()).total).toBe(0);
    await f.directory({ rows: [], remove: [], keep: [target] });
    expect((await (await call('members')).json()).total).toBe(1);
    await p.guildConfig.create({ data: { id: 1 } });
    await p.dashboardStatus.create({
      data: { id: 1, stamp: Date.now(), commands: '[]', applied: '0' },
    });
    const url = 'member?id=' + target;
    const detail = async () => (await call(url)).json();
    const init = await detail();
    expect(init.c).toBeNull();
    const base: Edit = {
      kind: 'wallet',
      mode: 'add',
      amount: 10,
      reason: 'test',
      expected: '0',
      ref: '',
    };
    expect((await call(url, { ...base, kind: 'reset', mode: 'set', confirm: target })).status).toBe(
      400,
    );
    expect((await call(url, { ...base, kind: 'role', ref: target })).status).toBe(400);
    async function apply(edit: Edit, owner = false) {
      const response = await call(url, edit, owner);
      expect(response.status).toBe(200);
      const { job: id } = await response.json();
      expect((await call(url, edit, owner)).status).toBe(409);
      const job = await p.memberJob.findUniqueOrThrow({ where: { id } });
      return p.$transaction((tx) => applyMemberEdit(tx, job, member, owner, new Set()));
    }
    await apply(base);
    expect((await detail()).w.wallet).toBe(10);
    await expect(apply(base)).rejects.toThrow('đã thay đổi');
    await p.memberJob.deleteMany({ where: { status: 'pending' } });
    await apply({ ...base, kind: 'level', amount: 2 });
    expect((await detail()).c.level).toBe(2);
    const item = await p.shopItem.create({
      data: { name: 'Test', type: 'CONSUMABLE', price: 2, description: 'test' },
    });
    await apply({ ...base, kind: 'item', ref: String(item.id) });
    const d = await detail();
    expect(d.items[0].quantity).toBe(10);
    const reset: Edit = {
      ...base,
      kind: 'reset',
      mode: 'set',
      confirm: target,
      expected: token('reset', '', d.c, d.w, d.items, []),
    };
    await p.gameStake.create({ data: { userId: target, sessionId: 'fake', amount: 1 } });
    await expect(apply(reset, true)).rejects.toThrow('cược');
    await p.memberJob.deleteMany({ where: { status: 'pending' } });
    await p.gameStake.deleteMany({ where: { userId: target } });
    await apply(reset, true);
    const clean = await detail();
    expect(clean.w).toBeNull();
    expect(clean.c).toBeNull();
    expect(clean.items).toHaveLength(0);
    expect(clean.transactions).toHaveLength(2);
    expect(await p.dashboardAudit.findMany()).toHaveLength(4);
    Object.assign(prisma, p);
    const rid = '20000000000000000';
    const add = vi.fn();
    let permitted = false;
    const guild = {
      id: 'server',
      channels: { cache: [] },
      roles: { fetch: vi.fn(), cache: new Map() },
      members: {
        fetch: async ({ user }: { user: string }) =>
          user === 'admin'
            ? { roles: { cache: permitted ? [{ id: 'mod' }] : [] } }
            : { ...member, guild, roles: { cache: { map: () => [], has: () => false }, add } },
      },
    };
    guild.roles.cache.set(rid, {
      guild,
      id: rid,
      editable: true,
      permissions: new PermissionsBitField(),
    });
    await p.adminRole.create({ data: { roleId: 'mod', addedBy: 'owner' } });
    await f.directory({
      rows: [],
      remove: [],
      catalog: JSON.stringify([{ id: rid, editable: true, protected: false }]),
    });
    expect((await call(url, { ...base, kind: 'role', ref: rid, expected: 'false' })).status).toBe(
      409,
    );
    await p.guildConfig.update({
      where: { id: 1 },
      data: { rolePolicy: JSON.stringify({ master: true, member: true }) },
    });
    async function attempt() {
      const reply = await call(url, { ...base, kind: 'role', ref: rid, expected: 'false' });
      expect(reply.status).toBe(200);
      const { job: id } = await reply.json();
      const job = await p.memberJob.findUniqueOrThrow({ where: { id } });
      await processJob(guild as unknown as Guild, job);
      return (await p.memberJob.findUniqueOrThrow({ where: { id } })).status;
    }
    expect(await attempt()).toBe('failed');
    expect(add).not.toHaveBeenCalled();
    permitted = true;
    expect(await attempt()).toBe('done');
    expect(add).toHaveBeenCalledOnce();
    await p.adminRole.create({ data: { roleId: rid, addedBy: 'owner' } });
    expect(await attempt()).toBe('failed');
    expect(add).toHaveBeenCalledOnce();
    const sync = await p.memberJob.create({
      data: {
        id: 'import-sync',
        actor: 'owner',
        target,
        payload: 'run',
        stamp: Date.now() - 600000,
        status: 'importRole',
      },
    });
    await processJob(guild as unknown as Guild, sync);
    expect((await p.memberJob.findUniqueOrThrow({ where: { id: sync.id } })).status).toBe('done');
  } finally {
    await f.cleanup();
  }
}, 60000);
