import type { GuildConfig } from '@prisma/client';
import { prisma } from './prisma.js';

let cachedConfig: GuildConfig | null = null;

export async function getGuildConfig(): Promise<GuildConfig> {
  if (cachedConfig) return cachedConfig;
  const existing = await prisma.guildConfig.findUnique({ where: { id: 1 } });
  if (existing) {
    cachedConfig = existing;
    return existing;
  }
  const created = await prisma.guildConfig.create({ data: { id: 1 } });
  cachedConfig = created;
  return created;
}

export async function updateGuildConfig(
  data: Partial<Omit<GuildConfig, 'id' | 'updatedAt'>>,
): Promise<GuildConfig> {
  const updated = await prisma.guildConfig.upsert({
    where: { id: 1 },
    create: { id: 1, ...data },
    update: data,
  });
  cachedConfig = updated;
  return updated;
}

export function invalidateConfigCache(): void {
  cachedConfig = null;
}
