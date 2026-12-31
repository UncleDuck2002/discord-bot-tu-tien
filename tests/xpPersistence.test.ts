import {
  PermissionsBitField,
  type Client,
  type Guild,
  type GuildMember,
  type ButtonInteraction,
} from 'discord.js';
import { buyShopItem, processExpiredShopEffects } from '../src/modules/economy/shopService.js';
import {
  doubleStake,
  placeStakes,
  settleStakes,
  refundInterruptedGames,
} from '../src/modules/games/stakes.js';
import { componentRouter } from '../src/core/componentRouter.js';
import {
  dotPhaCommand,
  registerBreakthroughComponents,
} from '../src/modules/cultivation/commands/breakthroughCommand.js';
import { invalidateLadderCache } from '../src/modules/cultivation/cultivationService.js';
import { updateGuildConfig } from '../src/db/configService.js';
import { disabledCommands, setCommandsEnabled } from '../src/core/commandState.js';
import { helpCommand, pingCommand } from '../src/modules/utility/utilityCommands.js';
vi.mock('../src/logger.js', () => ({
  logger: { warn: vi.fn(), error: vi.fn(), info: vi.fn(), debug: vi.fn() },
}));
vi.mock('../src/env.js', () => ({ loadEnv: () => ({ GUILD_ID: 'guild' }) }));
import { afterAll, beforeAll, expect, it, vi } from 'vitest';
import { prisma } from '../src/db/prisma.js';
import { grantXp } from '../src/modules/cultivation/cultivationService.js';
import { processDueReminders } from '../src/modules/reminders/remindCommand.js';

const temp = vi.hoisted(() => ({
  cleanup: () => {
    /* initialized by the DB mock */
  },
}));

vi.mock('../src/db/prisma.js', async () => {
  if (process.env.TEST_D1 === '1') {
    const { simulateD1 } = await import('./d1Harness.js');
    const fixture = await simulateD1();
    temp.cleanup = fixture.cleanup;
    return { prisma: fixture.prisma };
  }
  const { mkdtempSync, readFileSync, readdirSync, rmSync } = await import('node:fs');
  const { tmpdir } = await import('node:os');
  const { join } = await import('node:path');
  const { PrismaClient } = await import('@prisma/client');
  const dir = mkdtempSync(join(tmpdir(), 'bot-xp-'));
  temp.cleanup = () => rmSync(dir, { recursive: true, force: true });
  const file = join(dir, 'test.db');
  const { DatabaseSync } = await import('node:sqlite');
  const db = new DatabaseSync(file);
  try {
    for (const name of readdirSync('prisma/migrations')
      .filter((n) => /^\d/.test(n))
      .sort()) {
      db.exec(readFileSync(join('prisma/migrations', name, 'migration.sql'), 'utf8'));
    }
  } finally {
    db.close();
  }
  const client = new PrismaClient({ datasourceUrl: 'file:' + file.replaceAll('\\', '/') });
  return { prisma: client };
});

beforeAll(async () => {
  await prisma.guildConfig.create({ data: { id: 1 } });
  await prisma.realm.create({
    data: {
      name: 'Test',
      order: 1,
      stages: { create: { name: 'First', stageIndex: 0, startLevel: 1 } },
    },
  });
});

afterAll(async () => {
  await prisma.$disconnect();
  await temp.cleanup();
});

const chat = { id: 'message', applyModifiers: true };
const voice = { id: 'voice', applyModifiers: true };

it('persists independent command edits and restores a group in a single update', async () => {
  expect(await disabledCommands()).toEqual(new Set());
  await Promise.all([
    setCommandsEnabled([helpCommand], false),
    setCommandsEnabled([pingCommand], false),
  ]);
  expect(await disabledCommands()).toEqual(new Set(['help', 'ping']));
  const saved = await prisma.guildConfig.findUniqueOrThrow({ where: { id: 1 } });
  expect(JSON.parse(saved.disabledCommands)).toEqual(['help', 'ping']);
  await setCommandsEnabled([helpCommand, pingCommand], true, 'test-admin');
  expect(await prisma.dashboardAudit.findMany({ where: { actor: 'test-admin' } })).toHaveLength(1);
  expect(await disabledCommands()).toEqual(new Set());
});

it('keeps both XP grants and rewards a crossed stage once', async () => {
  const userId = 'concurrent';
  await prisma.cultivator.create({ data: { userId, cultivationXp: 95 } });
  await Promise.all([
    grantXp(userId, 20, chat, { incrementMessages: true }),
    grantXp(userId, 10, voice, { incrementVoiceMinutes: 1 }),
  ]);
  expect(await prisma.cultivator.findUnique({ where: { userId } })).toMatchObject({
    cultivationXp: 125,
    level: 1,
    totalMessages: 1,
    voiceMinutes: 1,
  });
  expect(await prisma.wallet.findUnique({ where: { userId } })).toMatchObject({ wallet: 50 });
  expect(await prisma.transaction.count({ where: { userId, type: 'STAGE_UP' } })).toBe(1);
});

it('counts simultaneous messages but awards XP only once per cooldown', async () => {
  const userId = 'chat';
  await Promise.all([1, 2].map(() => grantXp(userId, 15, chat, { incrementMessages: true })));
  expect(await prisma.cultivator.findUnique({ where: { userId } })).toMatchObject({
    cultivationXp: 15,
    totalMessages: 2,
  });
});

it('rolls back XP and wallet changes if the reward ledger fails', async () => {
  const userId = 'rollback';
  await prisma.cultivator.create({ data: { userId, cultivationXp: 95 } });
  await prisma.$executeRawUnsafe(`CREATE TRIGGER reject_reward BEFORE INSERT ON "Transaction"
    WHEN NEW.userId = 'rollback' BEGIN SELECT RAISE(ABORT, 'test failure'); END`);
  await expect(grantXp(userId, 15, voice)).rejects.toThrow();
  expect(await prisma.cultivator.findUnique({ where: { userId } })).toMatchObject({
    cultivationXp: 95,
    level: 0,
  });
  expect(await prisma.wallet.findUnique({ where: { userId } })).toBeNull();
});

it('uses MEE6 for a new database', async () => {
  expect(await prisma.guildConfig.findUnique({ where: { id: 1 } })).toMatchObject({
    xpCurvePreset: 'mee6',
  });
});

it.each([null, 600])(
  'retries without shifting the schedule (interval %s)',
  async (intervalSeconds) => {
    const origin = new Date('2026-01-01T12:00:00Z');
    const start = origin.getTime() + 60_000;
    const send = vi.fn().mockRejectedValueOnce(new Error('offline')).mockResolvedValue(undefined);
    const client = {
      users: { fetch: async () => ({ send }) },
      channels: { fetch: async () => null },
    } as unknown as Client;
    const { id } = await prisma.reminder.create({
      data: {
        userId: 'test',
        content: 'test',
        remindAt: origin,
        intervalSeconds,
        channelId: 'channel',
      },
    });
    const read = () => prisma.reminder.findUniqueOrThrow({ where: { id } });
    vi.useFakeTimers({ toFake: ['Date'] });
    try {
      vi.setSystemTime(start);
      await processDueReminders(client);
      expect(await read()).toMatchObject({
        delivered: false,
        remindAt: origin,
        retryAt: new Date(start + 300_000),
      });
      vi.setSystemTime(start + 299_999);
      await processDueReminders(client);
      expect(send).toHaveBeenCalledTimes(1);
      vi.setSystemTime(start + 300_000);
      await processDueReminders(client);
      expect(send).toHaveBeenCalledTimes(2);
      expect(await read()).toMatchObject({
        delivered: intervalSeconds === null,
        retryAt: null,
        remindAt: intervalSeconds ? new Date(origin.getTime() + 600_000) : origin,
      });
    } finally {
      vi.useRealTimers();
      await prisma.reminder.delete({ where: { id } });
    }
  },
);

it('finishes once when the channel fallback succeeds', async () => {
  const { id } = await prisma.reminder.create({
    data: { userId: 'fallback', content: 'test', remindAt: new Date(0), channelId: 'channel' },
  });
  const send = vi.fn().mockResolvedValue(undefined);
  const client = {
    users: {
      fetch: async () => {
        throw new Error('blocked');
      },
    },
    channels: { fetch: async () => ({ isTextBased: () => true, send }) },
  } as unknown as Client;
  await processDueReminders(client);
  await processDueReminders(client);
  expect(send).toHaveBeenCalledTimes(1);
  expect(await prisma.reminder.findUnique({ where: { id } })).toMatchObject({
    delivered: true,
    retryAt: null,
  });
});

it.skipIf(process.env.TEST_D1 === '1')(
  'preserves existing presets and restores a pre-upgrade backup in isolation',
  async () => {
    const { DatabaseSync } = await import('node:sqlite');
    const { mkdtempSync, readFileSync, readdirSync, rmSync } = await import('node:fs');
    const { tmpdir } = await import('node:os');
    const { join } = await import('node:path');
    const dir = mkdtempSync(join(tmpdir(), 'bot-restore-'));
    const db = new DatabaseSync(join(dir, 'original.db'));
    try {
      db.exec('PRAGMA journal_mode=WAL');
      const upgrade = '20261231010000_reminder_retry_and_xp_default';
      const sql = (name: string) =>
        readFileSync(join('prisma/migrations', name, 'migration.sql'), 'utf8');
      for (const name of readdirSync('prisma/migrations')
        .filter((n) => /^\d/.test(n) && n < upgrade)
        .sort())
        db.exec(sql(name));
      db.exec(`INSERT INTO GuildConfig(id,updatedAt,xpCurvePreset) VALUES (1,0,'lurkr'),(2,0,'amari'),(3,0,'mee6');
      INSERT INTO Reminder(userId,content,remindAt) VALUES ('test','test',1);`);
      const read = (conn: InstanceType<typeof DatabaseSync>) =>
        conn.prepare('SELECT * FROM GuildConfig ORDER BY id').all();
      const before = read(db);
      const file = join(dir, 'backup.db');
      db.prepare('VACUUM INTO ?').run(file);
      db.exec(sql(upgrade));
      expect(read(db)).toEqual(before);
      expect(db.prepare('SELECT retryAt FROM Reminder').get()).toEqual({ retryAt: null });
      const restored = new DatabaseSync(file, { readOnly: true });
      try {
        expect(restored.prepare('PRAGMA integrity_check').get()).toEqual({ integrity_check: 'ok' });
        expect(restored.prepare('PRAGMA foreign_key_check').all()).toEqual([]);
        expect(read(restored)).toEqual(before);
        expect(restored.prepare('SELECT count(*) AS n FROM Reminder').get()).toEqual({ n: 1 });
      } finally {
        restored.close();
      }
    } finally {
      db.close();
      rmSync(dir, { recursive: true, force: true });
    }
  },
);

it('keeps an overdue seclusion on failure and pays only once on retry', async () => {
  const userId = 'rest';
  const end = new Date(100);
  await prisma.cultivator.create({ data: { userId, secludedUntil: end, seclusionHours: 1 } });
  const claim = () =>
    grantXp(
      userId,
      300,
      { id: 'seclusion', applyModifiers: false },
      { allowSecluded: true, finishSeclusionAt: end },
    );
  await prisma.$executeRawUnsafe(
    `CREATE TRIGGER fail_rest BEFORE INSERT ON "Transaction" WHEN NEW.userId='rest' BEGIN SELECT RAISE(ABORT,'test'); END`,
  );
  await expect(claim()).rejects.toThrow();
  expect((await prisma.cultivator.findUniqueOrThrow({ where: { userId } })).secludedUntil).toEqual(
    end,
  );
  await prisma.$executeRawUnsafe('DROP TRIGGER fail_rest');
  await Promise.all([claim(), claim()]);
  expect(await prisma.cultivator.findUnique({ where: { userId } })).toMatchObject({
    cultivationXp: 300,
    secludedUntil: null,
  });
});

async function balance(userId: string) {
  return (await prisma.wallet.findUniqueOrThrow({ where: { userId } })).wallet;
}

it('rejects an unfunded duel and settles a funded duel only once', async () => {
  await prisma.wallet.create({ data: { userId: 'a', wallet: 100 } });
  await expect(placeStakes(['a', 'b'], 30, 'duel')).rejects.toThrow();
  expect(await balance('a')).toBe(100);
  await prisma.wallet.create({ data: { userId: 'b', wallet: 100 } });
  const id = await placeStakes(['a', 'b'], 30, 'duel');
  await settleStakes(id, { userId: 'a', amount: 60, reason: 'win' });
  expect(await settleStakes(id)).toBe(false);
  expect(await balance('a')).toBe(130);
  expect(await balance('b')).toBe(70);
});

it('reserves both blackjack stakes and never debits the double twice', async () => {
  await prisma.wallet.create({ data: { userId: 'bj', wallet: 100 } });
  const id = await placeStakes(['bj'], 20, 'blackjack');
  await doubleStake(id, 'bj', 20);
  await expect(doubleStake(id, 'bj', 20)).rejects.toThrow();
  expect(await balance('bj')).toBe(60);
  await prisma.wallet.createMany({
    data: [
      { userId: 'aborted-a', wallet: 130 },
      { userId: 'aborted-b', wallet: 70 },
    ],
  });
  await placeStakes(['aborted-a', 'aborted-b'], 20, 'interrupted duel');
  await prisma.$disconnect();
  expect(await refundInterruptedGames()).toBe(2);
  expect(await refundInterruptedGames()).toBe(0);
  expect(await balance('aborted-a')).toBe(130);
  expect(await balance('aborted-b')).toBe(70);
  expect(await balance('bj')).toBe(100);
});

it('reconciles an uncertain role grant after reconnect and retries failed removal', async () => {
  const userId = 'buyer',
    roleId = 'role';
  await prisma.wallet.create({ data: { userId, wallet: 100 } });
  await prisma.shopItem.create({
    data: {
      name: 'role',
      description: 'test',
      price: 25,
      type: 'ROLE',
      roleId,
      durationMinutes: 10,
    },
  });
  const roles = {
    cache: new Map(),
    add: vi.fn().mockRejectedValue(new Error('network')),
    remove: vi.fn().mockRejectedValueOnce(new Error('offline')).mockResolvedValue(undefined),
  };
  const fetch = vi
    .fn()
    .mockResolvedValueOnce({ roles })
    .mockRejectedValueOnce(new Error('unknown'))
    .mockResolvedValue({ roles });
  const guild = {
    members: {
      fetch,
      me: {
        permissions: new PermissionsBitField(PermissionsBitField.Flags.ManageRoles),
        roles: { highest: { position: 5 } },
      },
    },
    roles: { cache: new Map([[roleId, { position: 2 }]]) },
  };
  const member = { roles, guild } as unknown as GuildMember;
  const client = { guilds: { cache: new Map([['guild', guild]]) } } as unknown as Client;
  await expect(buyShopItem(userId, member, 'role', 1)).rejects.toThrow('khóa');
  expect(await balance(userId)).toBe(100);
  await updateGuildConfig({rolePolicy:JSON.stringify({master:true,shop:true})});
  await expect(buyShopItem(userId, member, 'role', 1)).rejects.toThrow('kiểm tra');
  expect(await balance(userId)).toBe(75);
  await processExpiredShopEffects(client);
  await processExpiredShopEffects(client);
  expect(await balance(userId)).toBe(100);
  expect(await prisma.pendingRolePurchase.count()).toBe(0);
  roles.add.mockResolvedValueOnce(undefined);
  await buyShopItem(userId, member, 'role', 1);
  roles.cache.set(roleId, true);
  await prisma.timedRole.updateMany({ data: { expiresAt: new Date(0) } });
  await updateGuildConfig({rolePolicy:'{}'});
  await processExpiredShopEffects(client);
  expect(roles.remove).not.toHaveBeenCalled();
  expect(await prisma.timedRole.count()).toBe(1);
  await updateGuildConfig({rolePolicy:JSON.stringify({master:true,shop:true})});
  await processExpiredShopEffects(client);
  expect(await prisma.timedRole.count()).toBe(1);
  await processExpiredShopEffects(client);
  expect(await prisma.timedRole.count()).toBe(0);
});

it('commits breakthrough fee, pill and result together even on duplicate start clicks', async () => {
  const userId = 'cult';
  const realm = await prisma.realm.create({
    data: {
      name: 'second',
      order: 2,
      breakthroughCost: 10,
      stages: { create: { name: 'new', stageIndex: 0, startLevel: 2 } },
    },
  });
  invalidateLadderCache();
  await updateGuildConfig({ randomEventChance: 0, randomTribulationChance: 0 });
  await prisma.cultivator.create({ data: { userId, level: 1, cultivationXp: 300 } });
  await prisma.wallet.create({ data: { userId, wallet: 100 } });
  const pill = await prisma.shopItem.create({
    data: {
      name: 'pill',
      description: 'test',
      type: 'CONSUMABLE',
      effectType: 'BREAKTHROUGH_PILL',
      effectValue: 0.1,
      targetRealmId: realm.id,
      price: 5,
    },
  });
  await prisma.inventoryItem.create({ data: { userId, itemId: pill.id, quantity: 2 } });
  const message = { id: 'message', edit: vi.fn().mockResolvedValue(undefined) };
  const ctx = {
    user: { id: userId },
    channel: {},
    guild: null,
    options: { getBoolean: () => true },
    reply: vi.fn().mockResolvedValue(message),
  };
  registerBreakthroughComponents();
  await dotPhaCommand.execute(ctx as unknown as Parameters<typeof dotPhaCommand.execute>[0]);
  expect(await balance(userId)).toBe(100);
  const click = () =>
    componentRouter.handleButton({
      customId: 'dotpha:cult:start',
      message,
      user: ctx.user,
      deferUpdate: async () => {},
      reply: async () => {},
    } as unknown as ButtonInteraction);
  const rng = vi.spyOn(Math, 'random').mockReturnValue(0.01);
  try {
    await prisma.$executeRawUnsafe(
      `CREATE TRIGGER cancel_breakthrough BEFORE UPDATE ON "Cultivator" WHEN NEW.userId='cult' AND NEW.level=2 BEGIN SELECT RAISE(ABORT,'test'); END`,
    );
    await click();
    expect(message.edit).toHaveBeenCalledTimes(1);
    expect(await balance(userId)).toBe(100);
    expect(await prisma.inventoryItem.findFirst({ where: { userId } })).toMatchObject({
      quantity: 2,
    });
    expect(await prisma.transaction.count({ where: { userId } })).toBe(0);
    await prisma.$executeRawUnsafe('DROP TRIGGER cancel_breakthrough');
    await dotPhaCommand.execute(ctx as unknown as Parameters<typeof dotPhaCommand.execute>[0]);
    await Promise.all([click(), click()]);
  } finally {
    rng.mockRestore();
  }
  expect(await balance(userId)).toBe(2090);
  expect(await prisma.inventoryItem.findFirst({ where: { userId } })).toMatchObject({
    quantity: 1,
  });
  expect(await prisma.cultivator.findUnique({ where: { userId } })).toMatchObject({
    level: 2,
    cultivationXp: 300,
  });
});
it('refreshes cached settings and records the applied version and Discord actor', async () => {
  const { syncDashboard } = await import('../src/db/dashboard.js');
  const { getGuildConfig } = await import('../src/db/configService.js');
  const before = await getGuildConfig();
  const next = await prisma.guildConfig.update({ where: { id: 1 }, data: { prefix: '??' } });
  expect((await getGuildConfig()).prefix).toBe(before.prefix);
  await syncDashboard({ channels: { cache: [] } } as unknown as Guild);
  expect((await getGuildConfig()).prefix).toBe('??');
  expect((await prisma.dashboardStatus.findUniqueOrThrow({ where: { id: 1 } })).applied).toBe(
    String(next.updatedAt.getTime()),
  );
  await updateGuildConfig({ prefix: before.prefix }, 'config-admin');
  const logs = await prisma.dashboardAudit.findMany({ where: { actor: 'config-admin' } });
  expect(JSON.parse(logs[0]!.changes)).toEqual([['prefix', '??', before.prefix]]);
});
