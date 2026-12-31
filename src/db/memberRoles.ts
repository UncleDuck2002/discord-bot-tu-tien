import { PermissionsBitField, type GuildMember, type Role } from 'discord.js';
import type { Profile } from '../core/memberEdit.js';
const P = PermissionsBitField.Flags;
const elevated = [
  P.Administrator,
  P.ManageGuild,
  P.ManageNicknames,
  P.ManageRoles,
  P.ManageChannels,
  P.ManageWebhooks,
  P.ManageMessages,
  P.ManageThreads,
  P.ManageEvents,
  P.ManageGuildExpressions,
  P.KickMembers,
  P.BanMembers,
  P.ModerateMembers,
  P.MuteMembers,
  P.DeafenMembers,
  P.MoveMembers,
  P.ViewAuditLog,
  P.MentionEveryone,
];
export function protectedRole(role: Role, admins: Set<string>) {
  return (
    admins.has(role.id) ||
    role.permissions.any(elevated) ||
    role.guild.channels.cache.some(
      (c) =>
        'permissionOverwrites' in c &&
        !!c.permissionOverwrites.cache.get(role.id)?.allow.any(elevated),
    )
  );
}
function hex(value: number | null | undefined) {
  return value == null ? undefined : '#' + value.toString(16).padStart(6, '0');
}
export function profile(m: GuildMember): Profile {
  const colors = m.roles.color?.colors;
  return {
    id: m.id,
    name: m.displayName,
    color: m.displayColor ? m.displayHexColor : undefined,
    secondary: hex(colors?.secondaryColor),
    tertiary: hex(colors?.tertiaryColor),
    username: m.user.username,
    bot: m.user.bot,
    avatar: m.displayAvatarURL({ size: 128 }),
    joined: m.joinedTimestamp,
    created: m.user.createdTimestamp,
    roles: m.roles.cache
      .map((r) => r.id)
      .filter((id) => id !== m.guild.id)
      .sort(),
  };
}
