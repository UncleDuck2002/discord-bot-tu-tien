import type { GuildConfig } from '@prisma/client';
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

export async function updateGuildConfig(
  data: Partial<Omit<GuildConfig, 'id' | 'updatedAt'>>,
): Promise<GuildConfig> {
  const updated = await prisma.guildConfig.upsert({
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
