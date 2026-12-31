import { allowed, type System } from '../core/rolePolicy.js';
import { prisma } from './prisma.js';

// Always read the current switch, never the 30-second dashboard cache.
export async function canWriteRoles(system: System, stamp?: number) {
  const cfg = await prisma.guildConfig.findUnique({ where: { id: 1 } });
  return allowed(cfg?.rolePolicy, system, stamp);
}
