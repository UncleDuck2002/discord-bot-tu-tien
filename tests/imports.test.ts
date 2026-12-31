import { it, expect } from 'vitest';
import { importApi } from '../dashboard/importApi.js';
import { plan, defaults, reduced, type Settings, type Current } from '../dashboard/levelPlan.js';
import { simulateD1 } from './d1Harness.js';
const id = '10000000000000001',
  guild = 'test',
  src = { id, xp: '4675', guild, messages: '10', voice: '2' };
const options: Settings = {
  ...defaults,
  departed: true,
  merge: 'replace',
  messages: true,
  voice: true,
};
it('floors after progressive reduction and derives Cakey level', () => {
  expect(reduced(2000000, { ...options, method: 'tiers' })).toBe(1511000);
  expect(reduced(11, { ...options, method: 'percent', percent: 30 })).toBe(7);
  const preview = (o: Settings) => plan([src], o, new Map(), guild, [], 'mee6')[0]!;
  expect(preview({ ...options, method: 'level', percent: 30 }).after.level).toBe(7);
  expect(preview({ ...options, departed: false }).state).toBe('left');
  expect(preview({ ...options, method: 'level', source: 'JSON' }).state).toContain('error');
  expect(() => preview({ ...options, tiers: [{ from: 1, rate: 10 }] })).toThrow();
});
it('checks duplicates, guild, zero XP, independent fields, max and addition', () => {
  const current: Current = {
    id,
    updated: 2,
    present: 1,
    xp: 5000,
    level: 10,
    messages: 3,
    voice: 8,
  };
  const old = new Map([[id, current]]);
  expect(
    plan([src, src], options, old, guild, [], 'mee6').every((x) => x.state.includes('Trùng')),
  ).toBe(true);
  expect(plan([src], options, old, 'other', [], 'mee6')[0]?.state).toContain('Sai server');
  expect(plan([{ ...src, xp: '0' }], options, old, guild, [], 'mee6')[0]?.state).toBe('zero');
  expect(plan([src], { ...options, merge: 'higher' }, old, guild, [], 'mee6')[0]?.after).toEqual({
    xp: 5000,
    level: 10,
    messages: 10,
    voice: 8,
  });
  expect(
    plan([src], { ...options, xp: false, merge: 'add', voice: false }, old, guild, [], 'mee6')[0]
      ?.after,
  ).toEqual({ xp: 5000, level: 10, messages: 13, voice: 8 });
});
it('previews read-only, imports exactly once, preserves new activity on undo', async () => {
  const f = await simulateD1();
  try {
    const p = f.prisma,
      db = f.binding as unknown as Parameters<typeof importApi>[1];
    await p.guildConfig.create({ data: { id: 1, xpCurvePreset: 'mee6' } });
    const second = '10000000000000002',
      third = '10000000000000003';
    await p.cultivator.create({
      data: { userId: id, cultivationXp: 12, totalMessages: 4, voiceMinutes: 3 },
    });
    await p.cultivator.create({ data: { userId: third, cultivationXp: 99 } });
    await f.directory({ rows: [{ id, profile: '{}', search: '' }], remove: [] });
    const call = async (body?: object, actor = 'owner') =>
      (
        await importApi(
          new Request(
            'https://example.invalid/api/imports',
            body ? { method: 'POST', body: JSON.stringify(body) } : {},
          ),
          db,
          actor,
          'owner',
          guild,
        )
      ).json();
    await expect(call({}, 'admin')).rejects.toMatchObject({ status: 403 });
    const input = [
      src,
      { ...src, id: second },
      { ...src, id: third },
      ...Array.from({ length: 98 }, (_, i) => ({
        ...src,
        id: String(BigInt(id) + 100n + BigInt(i)),
        xp: '0',
      })),
    ];
    const payload = { id: 'session', input, options };
    const { key } = await call({ ...payload, action: 'preview' });
    const read = (userId: string) => p.cultivator.findUnique({ where: { userId } });
    expect((await read(id))?.cultivationXp).toBe(12);
    await expect(call({ ...payload, action: 'start', key: 'bad' })).rejects.toMatchObject({
      status: 409,
    });
    const run = await call({ ...payload, action: 'start', key });
    const step = { action: 'step', id: run.id, cursor: 0, phase: 'apply' };
    expect((await call(step)).cursor).toBe(100);
    expect((await call(step)).cursor).toBe(100);
    expect((await call({ ...step, cursor: 100 })).applied).toBe(3);
    expect(await read(id)).toMatchObject({
      level: 10,
      cultivationXp: 4675,
      totalMessages: 10,
      voiceMinutes: 2,
    });
    expect(await p.transaction.findMany()).toHaveLength(0);
    expect(await p.memberJob.findMany({ where: { status: 'importRole' } })).toHaveLength(1);
    await p.cultivator.update({ where: { userId: third }, data: { cultivationXp: 5000 } });
    await call({ action: 'undo', id: run.id });
    await call({ ...step, phase: 'undo' });
    const result = await call({ ...step, phase: 'undo', cursor: 100 });
    expect(result).toMatchObject({ phase: 'undone', restored: 2, errors: 1 });
    expect(await read(id)).toMatchObject({ cultivationXp: 12, totalMessages: 4, voiceMinutes: 3 });
    expect(await read(second)).toBeNull();
    expect((await read(third))?.cultivationXp).toBe(5000);
  } finally {
    await f.cleanup();
  }
}, 120000);

it('uses separate source and destination curves at Lurkr thresholds', () => {
  const row = { ...src, xp: '11250' };
  const o = { ...options, sourcePreset: 'lurkr' as const, method: 'level' as const };
  expect(plan([row], o, new Map(), guild, [], 'mee6')[0]?.after.xp).toBe(4675);
  expect(plan([row], options, new Map(), guild, [], 'custom:150,-100,50')[0]?.after.level).toBe(10);
  expect(
    plan([{ ...row, xp: '11249' }], options, new Map(), guild, [], 'lurkr')[0]?.after.level,
  ).toBe(9);
});
