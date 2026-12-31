import { expect, it, vi } from 'vitest';
import { simulateD1 } from './d1Harness.js';
import api from '../dashboard/api.js';
import { parse } from '../dashboard/fields.js';

it('limits configuration fields to the bot settings', () => {
  expect(parse('prefix', '?')).toBe('?');
  expect(parse('xpEnabled', 'bật')).toBe(1);
  expect(parse('logChannelId', '')).toBeNull();
  for (const key of [
    'updatedAt',
    'disabledCommands',
    'constructor',
    'messageXpMin',
    'logChannelId',
  ])
    expect(() => parse(key, '-3')).toThrow();
});
it('checks live roles and serializes concurrent writes with the audit and bot revision', async () => {
  const fixture = await simulateD1();
  const { binding: db, prisma } = fixture;
  try {
    const config = await prisma.guildConfig.create({ data: { id: 1 } });
    await prisma.dashboardStatus.create({
      data: { id: 1, commands: '[{"name":"ping"}]', applied: '0', stamp: 1 },
    });
    await prisma.adminRole.create({ data: { roleId: 'admin', addedBy: 'owner' } });
    let cookie = '__Host-state=example';
    const origin = 'https://example.invalid';
    const env = {
      ORIGIN: origin,
      DB: db,
      OWNER_ID: 'owner',
      GUILD_ID: 'guild',
      CLIENT_ID: 'test',
      CLIENT_SECRET: 'test',
    } as unknown as Parameters<typeof api.fetch>[1];
    const call = (path: string, body?: object, from = origin) =>
      api.fetch(
        new Request(origin + '/api/' + path, {
          headers: { origin: from, cookie },
          method: body ? 'POST' : 'GET',
          body: JSON.stringify(body),
        }),
        env,
      );
    let roles = ['admin'];
    vi.stubGlobal('fetch', async (url: string) =>
      Response.json(
        url.endsWith('token')
          ? { access_token: 'test-token' }
          : url.endsWith('member')
            ? { roles }
            : { id: 'mod', username: 'test' },
      ),
    );
    expect((await call('state')).status).toBe(401);
    expect((await call('callback?code=test&state=invalid')).status).toBe(400);
    const auth = await call('callback?code=test&state=example');
    expect(auth.status).toBe(302);
    cookie = auth.headers
      .getSetCookie()
      .find((c) => c.startsWith('__Host-sid='))!
      .split(';')[0];
    expect(await db.prepare('SELECT token FROM DashboardSession').first('token')).not.toBe(
      'test-token',
    );
    const version = config.updatedAt.getTime();
    const edit = { version, key: 'prefix', value: '?' };
    expect((await call('state')).status).toBe(200);
    expect((await call('save', edit, 'https://other.invalid')).status).toBe(403);
    expect(
      (await call('save', { version, key: 'disabledCommands', value: 'off', command: 'admin' }))
        .status,
    ).toBe(400);
    const revision = async () =>
      Number(await db.prepare('SELECT version FROM BotRevision').first('version'));
    const start = await revision();
    const replies = await Promise.all([call('save', edit), call('save', { ...edit, value: '~' })]);
    expect(replies.map((r) => r.status).sort()).toEqual([200, 409]);
    expect(await revision()).toBe(start + 1);
    const after = await prisma.guildConfig.findUniqueOrThrow({ where: { id: 1 } });
    expect(
      (
        await call('save', {
          version: after.updatedAt.getTime(),
          key: 'disabledCommands',
          command: 'ping',
          value: 'off',
        })
      ).status,
    ).toBe(200);
    expect(await prisma.dashboardAudit.findMany()).toHaveLength(2);
    expect(await (await call('history?key=prefix')).json()).toHaveLength(1);
    expect(await (await call('member?id=10000000000000000')).json()).toBeNull();
    expect(
      (
        await call('save', {
          version: (
            await prisma.guildConfig.findUniqueOrThrow({ where: { id: 1 } })
          ).updatedAt.getTime(),
          key: 'logChannelId',
          value: '10000000000000000',
        })
      ).status,
    ).toBe(400);
    roles = [];
    expect((await call('save', edit)).status).toBe(403);
    expect((await call('logout', {})).status).toBe(302);
    expect((await call('state')).status).toBe(401);
  } finally {
    vi.unstubAllGlobals();
    await fixture.cleanup();
  }
}, 20000);
