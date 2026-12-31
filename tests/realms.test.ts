import { it, expect } from 'vitest';
import { realmApi } from '../dashboard/realmApi.js';
import {
  divide,
  makeRealm,
  standard,
  preview,
  validateSetup,
  ladderFor,
  type Overview,
  type Setup,
} from '../dashboard/realmPlan.js';
import { allowed, policy, systems } from '../src/core/rolePolicy.js';
import { resolveAdvance, cumulativeXp, describeLevel } from '../src/modules/cultivation/ladder.js';
import { simulateD1 } from './d1Harness.js';

const sample = (): Setup => ({
  mortal: null,
  stages: standard.map((name) => ({ name, roleId: null })),
  realms: [
    { ...makeRealm(0), name: 'Luyện Khí', to: 10, cuts: divide(0, 10) },
    { ...makeRealm(11), name: 'Trúc Cơ' },
  ],
});
it('denies absent, invalid, locked and stale role writes', () => {
  for (const system of Object.keys(systems) as (keyof typeof systems)[]) {
    for (const raw of [
      undefined,
      'null',
      '{',
      '{}',
      '{"master":true}',
      JSON.stringify({ [system]: true }),
      JSON.stringify({ master: 'true', [system]: true }),
    ])
      expect(allowed(raw, system)).toBe(false);
    const raw = JSON.stringify({ master: true, [system]: true, since: 4 });
    expect(allowed(raw, system, 3)).toBe(false);
    expect(allowed(raw, system, 5)).toBe(true);
  }
});
it('splits inclusive ranges and gates only on the final level', () => {
  const s = sample(),
    ladder = ladderFor(s);
  expect(divide(0, 10)).toEqual([3, 6, 9]);
  expect(divide(11, 14)).toEqual([12, 13, 14]);
  expect(describeLevel(0, ladder)).toBe('Luyện Khí Sơ kỳ');
  expect(resolveAdvance(cumulativeXp(10, ladder), 9, ladder)).toMatchObject({
    newLevel: 10,
    bottlenecked: false,
  });
  expect(resolveAdvance(cumulativeXp(20, ladder), 9, ladder)).toMatchObject({
    newLevel: 10,
    bottlenecked: true,
  });
  expect(resolveAdvance(cumulativeXp(90, ladder), 11, ladder).newLevel).toBe(90);
  expect(describeLevel(90, ladder)).toBe('Trúc Cơ Đại viên mãn');
  s.realms[0]!.from = 1;
  expect(describeLevel(0, ladderFor(s))).toBe('Phàm Nhân');
  for (const invalid of [9, 11]) {
    s.realms[0]!.to = invalid;
    expect(validateSetup(s, [])).toBeTruthy();
  }
});
it('persists shared stages, keeps levels intact and requires separate owner confirmation', async () => {
  const f = await simulateD1();
  try {
    const db = f.binding as unknown as Parameters<typeof realmApi>[1],
      p = f.prisma;
    const id = '10000000000000001',
      rid = '20000000000000002',
      roleId = '20000000000000003';
    await p.guildConfig.create({ data: { id: 1 } });
    await p.cultivator.create({ data: { userId: id, level: 11, cultivationXp: 9999 } });
    await f.directory({
      rows: [
        { id, profile: JSON.stringify({ id, name: 'A', roles: [rid], bot: false }), search: 'a' },
      ],
      remove: [],
      catalog: JSON.stringify(
        [rid, roleId].map((id) => ({ id, name: id, protected: false, editable: true })),
      ),
    });
    const call = async (body?: object, owner = true) =>
      realmApi(
        new Request(
          'https://example.invalid/api/realms',
          body ? { method: 'POST', body: JSON.stringify(body) } : {},
        ),
        db,
        'test',
        owner,
      );
    const get = async () => (await (await call()).json()) as Overview;
    const base = await get(),
      setup = sample();
    setup.stages[0]!.roleId = roleId;
    setup.realms[0]!.roleId = rid;
    expect(base.policy.master).toBe(false);
    const save = { version: base.version, action: 'save', setup };
    await call(save, false);
    await expect(call(save)).rejects.toMatchObject({ status: 409 });
    const first = await get();
    const invalid = structuredClone(first.setup);
    invalid.realms[0]!.to = 11;
    await expect(call({ ...save, version: first.version, setup: invalid })).rejects.toMatchObject({
      status: 400,
    });
    first.setup.stages[1]!.name = 'Trung';
    await call({ ...save, version: first.version, setup: first.setup });
    const saved = await get();
    expect(saved.setup.stages[1]?.name).toBe('Trung');
    expect(saved.setup.realms[0]?.id).toBe(first.setup.realms[0]?.id);
    expect(saved.setup.realms[0]?.to).toBe(10);
    expect(saved.setup.realms[1]?.to).toBe(20);
    expect(await p.realmStage.count({ where: { roleId } })).toBe(2);
    expect(await p.cultivator.findUnique({ where: { userId: id } })).toMatchObject({
      level: 11,
      cultivationXp: 9999,
    });
    const plan = preview(saved.setup, saved.players)[0]!;
    expect(plan).toMatchObject({ add: [roleId], remove: [rid] });
    const enable = {
      version: saved.version,
      action: 'policy',
      policy: { ...policy(), master: true, cultivation: true },
    };
    await expect(call(enable, false)).rejects.toMatchObject({ status: 403 });
    await expect(call({ action: 'sync', version: saved.version })).rejects.toMatchObject({
      status: 409,
    });
    await call(enable);
    expect(await p.memberJob.count()).toBe(0);
    const live = await get();
    const sync = {
      action: 'sync',
      changes: [{ id, add: [roleId], remove: [rid] }],
      version: live.version,
    };
    await expect(call({ ...sync, changes: [] })).rejects.toMatchObject({ status: 409 });
    await call(sync);
    expect(await p.memberJob.count()).toBe(1);
    expect(await p.dashboardAudit.count()).toBe(4);
    const job = await p.memberJob.findFirst();
    expect(job?.payload).toBe('realm:' + JSON.stringify(sync.changes[0]));
  } finally {
    await f.cleanup();
  }
}, 90000);
