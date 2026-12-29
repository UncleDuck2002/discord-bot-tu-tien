import { EmbedBuilder } from 'discord.js';
import { defineCommand } from '../../core/command.js';
import { invalidateAdminRoleCache } from '../../core/permissions.js';
import { prisma } from '../../db/prisma.js';
import { vi } from '../../i18n/vi.js';

export const adminCommand = defineCommand({
  name: 'admin',
  description: 'Quản lý danh sách role admin của bot (chỉ OWNER_ID)',
  category: 'admin',
  ownerOnly: true,
  subcommands: [
    {
      name: 'role-add',
      description: 'Thêm một role vào danh sách admin của bot',
      options: [
        {
          name: 'role',
          description: 'Role muốn cấp quyền admin bot',
          type: 'role',
          required: true,
        },
      ],
    },
    {
      name: 'role-remove',
      description: 'Gỡ một role khỏi danh sách admin của bot',
      options: [
        {
          name: 'role',
          description: 'Role muốn gỡ quyền admin bot',
          type: 'role',
          required: true,
        },
      ],
    },
    {
      name: 'role-list',
      description: 'Xem danh sách các role admin hiện tại của bot',
    },
  ],
  async execute(ctx) {
    const sub = ctx.options.getSubcommand(true);

    if (sub === 'role-add') {
      const role = ctx.options.getRole('role', true);
      if (!role) return;

      const existing = await prisma.adminRole.findUnique({ where: { roleId: role.id } });
      if (existing) {
        await ctx.reply({ content: vi.admin.roleAlreadyExists(role.id), ephemeral: true });
        return;
      }

      await prisma.adminRole.create({
        data: { roleId: role.id, addedBy: ctx.user.id },
      });
      invalidateAdminRoleCache();
      await ctx.reply({ content: vi.admin.roleAdded(role.id), ephemeral: true });
      return;
    }

    if (sub === 'role-remove') {
      const role = ctx.options.getRole('role', true);
      if (!role) return;

      const existing = await prisma.adminRole.findUnique({ where: { roleId: role.id } });
      if (!existing) {
        await ctx.reply({ content: vi.admin.roleNotFound(role.id), ephemeral: true });
        return;
      }

      await prisma.adminRole.delete({ where: { roleId: role.id } });
      invalidateAdminRoleCache();
      await ctx.reply({ content: vi.admin.roleRemoved(role.id), ephemeral: true });
      return;
    }

    if (sub === 'role-list') {
      const roles = await prisma.adminRole.findMany({ orderBy: { createdAt: 'asc' } });
      const embed = new EmbedBuilder()
        .setColor(0x5865f2)
        .setTitle(vi.admin.roleListTitle)
        .setDescription(
          roles.length === 0
            ? vi.admin.roleListEmpty
            : roles.map((r, idx) => `${idx + 1}. <@&${r.roleId}> (\`${r.roleId}\`)`).join('\n'),
        )
        .setFooter({ text: vi.admin.roleListFooter });

      await ctx.reply({ embeds: [embed], ephemeral: true });
    }
  },
});
