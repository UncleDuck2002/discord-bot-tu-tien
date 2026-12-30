import { afterAll, beforeAll, expect, it } from 'vitest';
import { simulateD1 } from './d1Harness.js';
import { Prisma } from '@prisma/client';
import { tables } from '../worker/tables.js';

let fixture: Awaited<ReturnType<typeof simulateD1>>;
beforeAll(async () => {
  fixture = await simulateD1();
}, 30000);
afterAll(async () => {
  await fixture?.cleanup();
});

it('exposes precisely the current model columns', async () => {
  for (const m of Prisma.dmmf.datamodel.models) {
    const cols = m.fields.filter((f) => f.kind === 'scalar').map((f) => f.name);
    expect(tables[m.name as keyof typeof tables].columns).toEqual(cols);
    const info = await fixture.binding.prepare('PRAGMA table_info("' + m.name + '")').all();
    expect(info.results.map((r) => r.name)).toEqual(cols);
  }
});
it('denies unauthenticated calls', async () => {
  const res = await fixture.mf.dispatchFetch('http://localhost/v1', { method: 'POST', body: '{}' });
  expect(res.status).toBe(401);
});
it('does not replay a wallet increment after a lost response', async () => {
  const { prisma } = fixture;
  await prisma.wallet.create({ data: { userId: 'lost', wallet: 10 } });
  fixture.dropNextCommit();
  await prisma.wallet.update({ where: { userId: 'lost' }, data: { wallet: { increment: 5 } } });
  expect((await prisma.wallet.findUniqueOrThrow({ where: { userId: 'lost' } })).wallet).toBe(15);
});
it('rejects the whole batch if another writer advances the revision', async () => {
  const { prisma, binding } = fixture;
  await expect(
    prisma.$transaction(async (tx) => {
      await tx.wallet.update({ where: { userId: 'lost' }, data: { wallet: 50 } });
      await binding.prepare('UPDATE BotRevision SET version=version+1').run();
    }),
  ).rejects.toThrow();
  expect((await prisma.wallet.findUniqueOrThrow({ where: { userId: 'lost' } })).wallet).toBe(15);
});
it('supports nested poll creation, unique votes and relations', async () => {
  const { prisma } = fixture;
  const poll = await prisma.poll.create({
    data: {
      question: 'test',
      channelId: 'c',
      creatorId: 'u',
      options: {
        create: [
          { label: 'second', position: 2 },
          { label: 'first', position: 1 },
        ],
      },
    },
    include: { options: { orderBy: { position: 'asc' } }, votes: true },
  });
  expect(poll.options.map((o) => o.label)).toEqual(['first', 'second']);
  expect(poll.closed).toBe(false);
  expect(poll.createdAt).toBeInstanceOf(Date);
  const pollId = poll.id,
    userId = 'voter';
  await prisma.pollVote.create({ data: { userId, pollId, optionId: poll.options[0]!.id } });
  expect(
    await prisma.pollVote.findUnique({ where: { pollId_userId: { pollId, userId } } }),
  ).toMatchObject({ userId, pollId });
  expect(
    (await prisma.poll.findUniqueOrThrow({ where: { id: pollId }, include: { votes: true } }))
      .votes,
  ).toHaveLength(1);
});
it('keeps role choices and rank filters scoped to their owners', async () => {
  const { prisma } = fixture;
  const panel = await prisma.rolePanel.create({ data: { title: 'test', description: 'test' } });
  const key = { panelId: panel.id, roleId: 'role' };
  await prisma.rolePanelOption.upsert({
    where: { panelId_roleId: key },
    create: { ...key, label: 'test' },
    update: {},
  });
  const saved = await prisma.rolePanel.findUniqueOrThrow({
    where: { id: panel.id },
    include: { options: true },
  });
  expect(saved.options).toHaveLength(1);
  await prisma.cultivator.createMany({
    data: [
      { userId: 'u1', level: 2 },
      { userId: 'u2', level: 1 },
    ],
  });
  expect(
    await prisma.cultivator.count({
      where: { OR: [{ level: { gt: 1 } }, { level: 1, cultivationXp: { gt: 0 } }] },
    }),
  ).toBe(1);
});
