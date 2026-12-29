import type { GuildMember } from 'discord.js';
import { loadEnv } from '../env.js';
import { prisma } from '../db/prisma.js';

let cachedAdminRoleIds: Set<string> | null = null;

export async function getAdminRoleIds(): Promise<Set<string>> {
  if (cachedAdminRoleIds) return cachedAdminRoleIds;
  const rows = await prisma.adminRole.findMany({ select: { roleId: true } });
  cachedAdminRoleIds = new Set(rows.map((r) => r.roleId));
  return cachedAdminRoleIds;
}

export function invalidateAdminRoleCache(): void {
  cachedAdminRoleIds = null;
}

export function isBotOwner(userId: string): boolean {
  return userId === loadEnv().OWNER_ID;
}

/**
 * Check if a user is a bot admin.
 * Strictly ONLY OWNER_ID or a member possessing a configured AdminRole.
 * Guild owner / Administrator / ManageGuild permissions do NOT grant access.
 */
export async function isBotAdmin(
  userId: string,
  member: GuildMember | null,
): Promise<boolean> {
  if (isBotOwner(userId)) return true;
  if (!member) return false;
  const adminRoles = await getAdminRoleIds();
  if (adminRoles.size === 0) return false;
  return member.roles.cache.some((role) => adminRoles.has(role.id));
}
