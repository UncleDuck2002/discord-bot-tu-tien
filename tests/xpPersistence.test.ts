import type { Client } from 'discord.js';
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
  temp.cleanup();
});

const chat = { id: 'message', applyModifiers: true };
const voice = { id: 'voice', applyModifiers: true };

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

it('preserves existing presets and restores a pre-upgrade backup in isolation', async () => {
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
});
