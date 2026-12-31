import { randomUUID } from 'node:crypto';
import type { Prisma, GuildConfig } from '@prisma/client';
import { prisma } from './prisma.js';

let cachedConfig: Promise<GuildConfig> | null = null;

export async function getGuildConfig(): Promise<GuildConfig> {
  // An in-flight read must not repopulate the cache after a panel write.
  if (!cachedConfig) {
    const pending = readConfig();
    cachedConfig = pending;
    pending.catch(() => {
      if (cachedConfig === pending) invalidateConfigCache();
    });
  }
  return cachedConfig;
}

async function readConfig(): Promise<GuildConfig> {
  const existing = await prisma.guildConfig.findUnique({ where: { id: 1 } });
  return existing ?? prisma.guildConfig.create({ data: { id: 1 } });
}

export async function recordConfig(
  tx: Prisma.TransactionClient,
  actor: string,
  before: GuildConfig,
  after: GuildConfig,
) {
  const changes = Object.entries(after)
    .filter(
      ([key, value]) =>
        key !== 'updatedAt' &&
        JSON.stringify(before[key as keyof GuildConfig]) !== JSON.stringify(value),
    )
    .map(([key, value]) => [key, before[key as keyof GuildConfig], value]);
  if (changes.length)
    await tx.dashboardAudit.create({
      data: {
        id: randomUUID(),
        actor,
        changes: JSON.stringify(changes),
        source: 'Discord',
        stamp: Date.now(),
      },
    });
}

export async function updateGuildConfig(
  data: Partial<Omit<GuildConfig, 'id' | 'updatedAt'>>,
  actor?: string,
): Promise<GuildConfig> {
  const updated = actor
    ? await prisma.$transaction(async (tx) => {
        const before =
          (await tx.guildConfig.findUnique({ where: { id: 1 } })) ??
          (await tx.guildConfig.create({ data: { id: 1 } }));
        const after = await tx.guildConfig.update({ where: { id: 1 }, data });
        await recordConfig(tx, actor, before, after);
        return after;
      })
    : await prisma.guildConfig.upsert({
        where: { id: 1 },
        create: { id: 1, ...data },
        update: data,
      });
  cachedConfig = Promise.resolve(updated);
  return updated;
}

export function invalidateConfigCache(): void {
  cachedConfig = null;
}
