import {invalidateLadderCache} from '../modules/cultivation/cultivationService.js';
import { ChannelType, type Guild } from 'discord.js';
import { commandRegistry } from '../core/registry.js';
import { manageable } from '../core/commandState.js';
import { getGuildConfig, invalidateConfigCache } from './configService.js';
import { prisma } from './prisma.js';

export async function syncDashboard(guild: Guild | undefined) {
  if (!guild) return;
  const channels = guild.channels.cache
    .filter((c) => c.type === ChannelType.GuildText || c.type === ChannelType.GuildAnnouncement)
    .map((c) => ({ id: c.id, name: c.name }));
  invalidateConfigCache();
  invalidateLadderCache();
  const config = await getGuildConfig();
  const commands = commandRegistry
    .all()
    .filter(manageable)
    .map(({ name, description }) => ({ name, description }));
  const data = {
    channels: JSON.stringify(channels),
    stamp: Date.now(),
    applied: String(config.updatedAt.getTime()),
    commands: JSON.stringify(commands),
  };
  await prisma.dashboardStatus.upsert({
    where: { id: 1 },
    create: { id: 1, ...data },
    update: data,
  });
}
