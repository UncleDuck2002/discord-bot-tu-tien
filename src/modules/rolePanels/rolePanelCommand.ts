import {canWriteRoles} from '../../db/roleGuard.js';
import {locked} from '../../core/rolePolicy.js';
import type { RolePanel, RolePanelOption } from '@prisma/client';
import {
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  ChannelType,
  EmbedBuilder,
  MessageFlags,
  ModalBuilder,
  PermissionsBitField,
  StringSelectMenuBuilder,
  TextInputBuilder,
  TextInputStyle,
  type AnySelectMenuInteraction,
  type ButtonInteraction,
  type Client,
  type GuildMember,
  type ModalSubmitInteraction,
} from 'discord.js';
import { defineCommand } from '../../core/command.js';
import { componentRouter } from '../../core/componentRouter.js';
import { isBotAdmin } from '../../core/permissions.js';
import { prisma } from '../../db/prisma.js';
import { logger } from '../../logger.js';
import { truncate } from '../../utils/format.js';
import { getOrCreateCultivator, getRealmsAndLadder } from '../cultivation/cultivationService.js';
import { describeLevel } from '../cultivation/ladder.js';

type PanelWithOptions = RolePanel & { options: RolePanelOption[] };

const HEX_COLOR_REGEX = /^#?([0-9a-fA-F]{6})$/;

function parseHexColor(raw: string): string | null {
  const match = HEX_COLOR_REGEX.exec(raw.trim());
  return match ? `#${match[1]!.toUpperCase()}` : null;
}

function modeLabel(mode: string): string {
  if (mode === 'SINGLE') return 'Chỉ chọn 1 (đổi role khi chọn mục khác)';
  if (mode === 'ADD_ONLY') return 'Chỉ thêm (không gỡ khi bấm lại)';
  return 'Chọn nhiều (bật/tắt tự do)';
}

function buildPanelEmbed(panel: PanelWithOptions, requiredLevelLabel: string | null): EmbedBuilder {
  const colorNum = Number.parseInt(panel.color.replace('#', ''), 16) || 0x5865f2;
  const reqs: string[] = [];
  if (panel.requiredRoleId) reqs.push(`Cần role <@&${panel.requiredRoleId}>`);
  if (panel.requiredLevel && panel.requiredLevel > 0) {
    reqs.push(
      requiredLevelLabel
        ? `Cần cảnh giới tối thiểu **${requiredLevelLabel}** (Cấp ${panel.requiredLevel})`
        : `Cần cấp tối thiểu **${panel.requiredLevel}**`,
    );
  }

  const lines = [
    panel.description,
    '',
    `**Chế độ:** ${modeLabel(panel.mode)}`,
    reqs.length > 0 ? `**Điều kiện:** ${reqs.join(' • ')}` : '',
  ].filter((l) => l !== undefined && !(l === '' && reqs.length === 0));

  const embed = new EmbedBuilder()
    .setColor(colorNum)
    .setTitle(truncate(panel.title, 250))
    .setDescription(lines.join('\n'))
    .setFooter({ text: `Bảng role #${panel.id}` });

  return embed;
}

function buildPanelComponents(
  panel: PanelWithOptions,
): Array<ActionRowBuilder<ButtonBuilder> | ActionRowBuilder<StringSelectMenuBuilder>> {
  const sorted = panel.options.slice().sort((a, b) => a.position - b.position).slice(0, 25);
  if (sorted.length === 0) return [];

  if (panel.componentType === 'SELECT') {
    const menu = new StringSelectMenuBuilder()
      .setCustomId(`rpsel:${panel.id}`)
      .setPlaceholder('Chọn danh hiệu / role muốn nhận...')
      .setMinValues(panel.mode === 'MULTI' ? 0 : 1)
      .setMaxValues(panel.mode === 'SINGLE' ? 1 : sorted.length);

    for (const opt of sorted) {
      const option: { label: string; value: string; description?: string; emoji?: string } = {
        label: truncate(opt.label, 100),
        value: opt.roleId,
      };
      if (opt.description) option.description = truncate(opt.description, 100);
      if (opt.emoji) option.emoji = opt.emoji;
      menu.addOptions(option);
    }

    return [new ActionRowBuilder<StringSelectMenuBuilder>().addComponents(menu)];
  }

  // BUTTON layout (max 5 buttons per row, max 5 rows = 25 options)
  const rows: ActionRowBuilder<ButtonBuilder>[] = [];
  let row = new ActionRowBuilder<ButtonBuilder>();
  for (const opt of sorted) {
    if (row.components.length >= 5) {
      rows.push(row);
      row = new ActionRowBuilder<ButtonBuilder>();
    }
    const btn = new ButtonBuilder()
      .setCustomId(`rpbtn:${panel.id}:${opt.roleId}`)
      .setLabel(truncate(opt.label, 80))
      .setStyle(ButtonStyle.Secondary);
    if (opt.emoji) {
      try {
        btn.setEmoji(opt.emoji);
      } catch {
        // Skip invalid emoji strings safely.
      }
    }
    row.addComponents(btn);
  }
  if (row.components.length > 0) rows.push(row);
  return rows;
}

async function loadPanel(panelId: number): Promise<PanelWithOptions | null> {
  return await prisma.rolePanel.findUnique({
    where: { id: panelId },
    include: { options: { orderBy: { position: 'asc' } } },
  });
}

async function refreshPublishedPanel(client: Client, panelId: number): Promise<void> {
  const panel = await loadPanel(panelId);
  if (!panel || !panel.channelId || !panel.messageId) return;

  try {
    const channel = await client.channels.fetch(panel.channelId);
    if (!channel || !channel.isTextBased()) return;
    const msg = await channel.messages.fetch(panel.messageId);
    const { ladder } = await getRealmsAndLadder();
    const levelLabel = panel.requiredLevel ? describeLevel(panel.requiredLevel, ladder) : null;
    await msg.edit({
      embeds: [buildPanelEmbed(panel, levelLabel)],
      components: buildPanelComponents(panel),
    });
  } catch (err) {
    logger.warn({ err, panelId }, 'Failed to refresh published role panel message');
  }
}

async function changePanelRoles(member:GuildMember,op:'add'|'remove',ids:string|string[],reason:string){
 for(const id of typeof ids==='string'?[ids]:ids){
 if(!(await canWriteRoles('panel')))throw new Error(locked);
 await member.roles[op](id,reason);
 }
}

async function checkRequirementsAndBotPerms(
  member: GuildMember,
  panel: PanelWithOptions,
  targetRoleIds: readonly string[],
): Promise<string | null> {
  if(!(await canWriteRoles('panel')))return locked;
  if (panel.requiredRoleId && !member.roles.cache.has(panel.requiredRoleId)) {
    return `Đạo hữu cần có role <@&${panel.requiredRoleId}> mới có thể sử dụng bảng role này.`;
  }

  if (panel.requiredLevel && panel.requiredLevel > 0) {
    const [cult, { ladder }] = await Promise.all([
      getOrCreateCultivator(member.id),
      getRealmsAndLadder(),
    ]);
    if (cult.level < panel.requiredLevel) {
      return `Đạo hữu cần đạt tối thiểu **${describeLevel(panel.requiredLevel, ladder)}** (Cấp **${panel.requiredLevel}**) mới có thể nhận role tại đây.`;
    }
  }

  const me = member.guild.members.me;
  if (!me || !me.permissions.has(PermissionsBitField.Flags.ManageRoles)) {
    return 'Bot không có quyền `Manage Roles` để thay đổi danh hiệu.';
  }

  const botHighest = me.roles.highest.position;
  for (const rid of targetRoleIds) {
    const role = member.guild.roles.cache.get(rid);
    if (!role) return `Role \`${rid}\` không còn tồn tại trong server.`;
    if (role.position >= botHighest) {
      return `Role của bot phải nằm cao hơn <@&${rid}> mới có thể trao hoặc thu hồi.`;
    }
  }

  return null;
}

async function handlePanelModal(interaction: ModalSubmitInteraction): Promise<void> {
  const member = interaction.member as GuildMember | null;
  if (!(await isBotAdmin(interaction.user.id, member))) {
    await interaction.reply({
      content: 'Bạn không có quyền quản lý bảng role.',
      flags: MessageFlags.Ephemeral,
    });
    return;
  }

  const parts = interaction.customId.split(':');
  const mode = parts[1] ?? '';
  const title = interaction.fields.getTextInputValue('title').trim();
  const description = interaction.fields.getTextInputValue('description').trim();
  const rawColor = interaction.fields.getTextInputValue('color').trim();
  const color = parseHexColor(rawColor || '#5865F2');

  if (!color) {
    await interaction.reply({
      content: 'Mã màu hex không hợp lệ! Ví dụ hợp lệ: `#5865F2`, `#14B8A6`.',
      flags: MessageFlags.Ephemeral,
    });
    return;
  }

  if (mode === 'create') {
    const created = await prisma.rolePanel.create({
      data: { title, description, color },
    });
    await interaction.reply({
      content: `✅ Đã tạo bảng role **#${created.id} — ${created.title}**!\nTiếp theo hãy dùng \`/bangrole them-role panel_id:${created.id} ...\` rồi \`/bangrole dang panel_id:${created.id}\`.`,
      flags: MessageFlags.Ephemeral,
    });
    return;
  }

  if (mode === 'edit') {
    const panelId = Number.parseInt(parts[2] ?? '', 10);
    const existing = await prisma.rolePanel.findUnique({ where: { id: panelId } });
    if (!existing) {
      await interaction.reply({
        content: `Không tìm thấy bảng role **#${panelId}**.`,
        flags: MessageFlags.Ephemeral,
      });
      return;
    }

    await prisma.rolePanel.update({
      where: { id: panelId },
      data: { title, description, color },
    });
    await refreshPublishedPanel(interaction.client, panelId);
    await interaction.reply({
      content: `✅ Đã cập nhật bảng role **#${panelId}**.`,
      flags: MessageFlags.Ephemeral,
    });
  }
}

async function handlePanelButton(interaction: ButtonInteraction): Promise<void> {
  if (!interaction.guild) return;
  const parts = interaction.customId.split(':');
  const panelId = Number.parseInt(parts[1] ?? '', 10);
  const roleId = parts[2] ?? '';
  if (!Number.isInteger(panelId) || !roleId) return;

  const panel = await loadPanel(panelId);
  if (!panel || !panel.options.some((o) => o.roleId === roleId)) {
    await interaction.reply({
      content: 'Bảng role hoặc lựa chọn này không còn tồn tại.',
      flags: MessageFlags.Ephemeral,
    });
    return;
  }

  const member = await interaction.guild.members.fetch(interaction.user.id).catch(() => null);
  if (!member) return;

  const allPanelRoleIds = panel.options.map((o) => o.roleId);
  const toCheck = panel.mode === 'SINGLE' ? allPanelRoleIds : [roleId];
  const errMsg = await checkRequirementsAndBotPerms(member, panel, toCheck);
  if (errMsg) {
    await interaction.reply({ content: errMsg, flags: MessageFlags.Ephemeral });
    return;
  }

  const hasRole = member.roles.cache.has(roleId);

  if (panel.mode === 'ADD_ONLY') {
    if (hasRole) {
      await interaction.reply({
        content: `Đạo hữu đã sở hữu <@&${roleId}> rồi (chế độ chỉ thêm).`,
        flags: MessageFlags.Ephemeral,
      });
      return;
    }
    await changePanelRoles(member,'add',roleId,`Role panel #${panel.id}`);
    await interaction.reply({ content: `✅ Đã nhận <@&${roleId}>!`, flags: MessageFlags.Ephemeral });
    return;
  }

  if (panel.mode === 'SINGLE') {
    if (hasRole) {
      await changePanelRoles(member,'remove',roleId,`Role panel #${panel.id}`);
      await interaction.reply({ content: `🗑️ Đã gỡ <@&${roleId}>.`, flags: MessageFlags.Ephemeral });
      return;
    }
    const removeIds = allPanelRoleIds.filter((rid) => rid !== roleId && member.roles.cache.has(rid));
    if (removeIds.length > 0) {
      await changePanelRoles(member,'remove',removeIds,`Role panel #${panel.id} (single switch)`);
    }
    await changePanelRoles(member,'add',roleId,`Role panel #${panel.id}`);
    await interaction.reply({
      content:
        removeIds.length > 0
          ? `🔄 Đã chuyển sang <@&${roleId}>!`
          : `✅ Đã nhận <@&${roleId}>!`,
      flags: MessageFlags.Ephemeral,
    });
    return;
  }

  // MULTI
  if (hasRole) {
    await changePanelRoles(member,'remove',roleId,`Role panel #${panel.id}`);
    await interaction.reply({ content: `🗑️ Đã gỡ <@&${roleId}>.`, flags: MessageFlags.Ephemeral });
  } else {
    await changePanelRoles(member,'add',roleId,`Role panel #${panel.id}`);
    await interaction.reply({ content: `✅ Đã nhận <@&${roleId}>!`, flags: MessageFlags.Ephemeral });
  }
}

async function handlePanelSelect(interaction: AnySelectMenuInteraction): Promise<void> {
  if (!interaction.guild || !interaction.isStringSelectMenu()) return;
  const panelId = Number.parseInt(interaction.customId.split(':')[1] ?? '', 10);
  if (!Number.isInteger(panelId)) return;

  const panel = await loadPanel(panelId);
  if (!panel) {
    await interaction.reply({
      content: 'Bảng role này không còn tồn tại.',
      flags: MessageFlags.Ephemeral,
    });
    return;
  }

  const member = await interaction.guild.members.fetch(interaction.user.id).catch(() => null);
  if (!member) return;

  const allPanelRoleIds = panel.options.map((o) => o.roleId);
  const selected = interaction.values.filter((rid) => allPanelRoleIds.includes(rid));
  const errMsg = await checkRequirementsAndBotPerms(member, panel, allPanelRoleIds);
  if (errMsg) {
    await interaction.reply({ content: errMsg, flags: MessageFlags.Ephemeral });
    return;
  }

  if (panel.mode === 'ADD_ONLY') {
    const toAdd = selected.filter((rid) => !member.roles.cache.has(rid));
    if (toAdd.length === 0) {
      await interaction.reply({
        content: 'Đạo hữu đã sở hữu tất cả các role đã chọn.',
        flags: MessageFlags.Ephemeral,
      });
      return;
    }
    await changePanelRoles(member,'add',toAdd,`Role panel #${panel.id}`);
    await interaction.reply({
      content: `✅ Đã nhận: ${toAdd.map((r) => `<@&${r}>`).join(', ')}`,
      flags: MessageFlags.Ephemeral,
    });
    return;
  }

  if (panel.mode === 'SINGLE') {
    const targetRoleId = selected[0];
    if (!targetRoleId) return;
    if (member.roles.cache.has(targetRoleId)) {
      await changePanelRoles(member,'remove',targetRoleId,`Role panel #${panel.id}`);
      await interaction.reply({
        content: `🗑️ Đã gỡ <@&${targetRoleId}>.`,
        flags: MessageFlags.Ephemeral,
      });
      return;
    }
    const toRemove = allPanelRoleIds.filter(
      (rid) => rid !== targetRoleId && member.roles.cache.has(rid),
    );
    if (toRemove.length > 0) {
      await changePanelRoles(member,'remove',toRemove,`Role panel #${panel.id}`);
    }
    await changePanelRoles(member,'add',targetRoleId,`Role panel #${panel.id}`);
    await interaction.reply({
      content: `✅ Đã chọn <@&${targetRoleId}>!`,
      flags: MessageFlags.Ephemeral,
    });
    return;
  }

  // MULTI: synchronize the panel's roles to exactly match the selected set.
  const selectedSet = new Set(selected);
  const toAdd = selected.filter((rid) => !member.roles.cache.has(rid));
  const toRemove = allPanelRoleIds.filter(
    (rid) => !selectedSet.has(rid) && member.roles.cache.has(rid),
  );

  if (toRemove.length > 0) await changePanelRoles(member,'remove',toRemove,`Role panel #${panel.id}`);
  if (toAdd.length > 0) await changePanelRoles(member,'add',toAdd,`Role panel #${panel.id}`);

  const summary: string[] = [];
  if (toAdd.length > 0) summary.push(`✅ Đã thêm: ${toAdd.map((r) => `<@&${r}>`).join(', ')}`);
  if (toRemove.length > 0) summary.push(`🗑️ Đã gỡ: ${toRemove.map((r) => `<@&${r}>`).join(', ')}`);

  await interaction.reply({
    content: summary.join('\n') || 'Không có thay đổi role nào.',
    flags: MessageFlags.Ephemeral,
  });
}

export function registerRolePanelComponents(): void {
  componentRouter.registerModal('rpmodal', handlePanelModal);
  componentRouter.registerButton('rpbtn', handlePanelButton);
  componentRouter.registerSelect('rpsel', handlePanelSelect);
}

export const bangRoleCommand = defineCommand({
  name: 'bangrole',
  description: 'Tạo và quản lý bảng tự chọn role bằng nút / select menu',
  category: 'rolePanels',
  adminOnly: true,
  subcommands: [
    { name: 'tao', description: 'Tạo bảng role mới qua biểu mẫu Modal (chỉ slash command)' },
    {
      name: 'sua',
      description: 'Chỉnh sửa tiêu đề/mô tả/màu bảng role qua Modal',
      options: [{ name: 'panel_id', description: 'ID bảng role', type: 'integer', required: true, minValue: 1 }],
    },
    {
      name: 'them-role',
      description: 'Thêm hoặc cập nhật một role trong bảng',
      options: [
        { name: 'panel_id', description: 'ID bảng role', type: 'integer', required: true, minValue: 1 },
        { name: 'role', description: 'Role Discord', type: 'role', required: true },
        { name: 'nhan', description: 'Tên hiển thị trên nút / menu', type: 'string', required: true },
        { name: 'emoji', description: 'Emoji tùy chọn', type: 'string' },
        { name: 'mota', description: 'Mô tả ngắn (dùng cho select menu)', type: 'string' },
      ],
    },
    {
      name: 'go-role',
      description: 'Gỡ một role khỏi bảng',
      options: [
        { name: 'panel_id', description: 'ID bảng role', type: 'integer', required: true, minValue: 1 },
        { name: 'role', description: 'Role cần gỡ', type: 'role', required: true },
      ],
    },
    {
      name: 'che-do',
      description: 'Đổi chế độ hoạt động và kiểu hiển thị của bảng',
      options: [
        { name: 'panel_id', description: 'ID bảng role', type: 'integer', required: true, minValue: 1 },
        {
          name: 'che_do',
          description: 'Chế độ chọn role',
          type: 'string',
          required: true,
          choices: [
            { name: 'Chọn nhiều (bật/tắt)', value: 'MULTI' },
            { name: 'Chỉ chọn 1', value: 'SINGLE' },
            { name: 'Chỉ thêm (không gỡ)', value: 'ADD_ONLY' },
          ],
        },
        {
          name: 'kieu',
          description: 'Kiểu giao diện',
          type: 'string',
          choices: [
            { name: 'Nút bấm (Button)', value: 'BUTTON' },
            { name: 'Danh sách thả xuống (Select Menu)', value: 'SELECT' },
          ],
        },
      ],
    },
    {
      name: 'yeu-cau',
      description: 'Đặt hoặc xóa điều kiện role/cảnh giới tối thiểu',
      options: [
        { name: 'panel_id', description: 'ID bảng role', type: 'integer', required: true, minValue: 1 },
        { name: 'role_yeu_cau', description: 'Role yêu cầu (bỏ trống để xóa)', type: 'role' },
        { name: 'cap_toi_thieu', description: 'Cấp độ/cảnh giới tối thiểu (0 để xóa)', type: 'integer', minValue: 0 },
      ],
    },
    {
      name: 'dang',
      description: 'Đăng bảng role lên một kênh',
      options: [
        { name: 'panel_id', description: 'ID bảng role', type: 'integer', required: true, minValue: 1 },
        {
          name: 'kenh',
          description: 'Kênh đăng bảng (mặc định là kênh hiện tại)',
          type: 'channel',
          channelTypes: [ChannelType.GuildText, ChannelType.GuildAnnouncement],
        },
      ],
    },
    {
      name: 'xoa',
      description: 'Xóa bảng role theo ID',
      options: [{ name: 'panel_id', description: 'ID bảng role', type: 'integer', required: true, minValue: 1 }],
    },
    { name: 'danhsach', description: 'Xem danh sách các bảng role hiện có' },
  ],
  async execute(ctx) {
    const sub = ctx.options.getSubcommand(true);

    if (sub === 'tao' || sub === 'sua') {
      if (!ctx.interaction) {
        await ctx.reply({
          content: `Vui lòng dùng slash command \`/bangrole ${sub}\` để mở biểu mẫu nhập liệu Modal.`,
          ephemeral: true,
        });
        return;
      }

      let existing: RolePanel | null = null;
      if (sub === 'sua') {
        const panelId = ctx.options.getInteger('panel_id', true) ?? 0;
        existing = await prisma.rolePanel.findUnique({ where: { id: panelId } });
        if (!existing) {
          await ctx.reply({ content: `Không tìm thấy bảng role **#${panelId}**.`, ephemeral: true });
          return;
        }
      }

      const modal = new ModalBuilder()
        .setCustomId(sub === 'tao' ? 'rpmodal:create' : `rpmodal:edit:${existing!.id}`)
        .setTitle(sub === 'tao' ? 'Tạo bảng role mới' : `Sửa bảng role #${existing!.id}`)
        .addComponents(
          new ActionRowBuilder<TextInputBuilder>().addComponents(
            new TextInputBuilder()
              .setCustomId('title')
              .setLabel('Tiêu đề bảng role')
              .setStyle(TextInputStyle.Short)
              .setRequired(true)
              .setMaxLength(150)
              .setValue(existing?.title ?? ''),
          ),
          new ActionRowBuilder<TextInputBuilder>().addComponents(
            new TextInputBuilder()
              .setCustomId('description')
              .setLabel('Mô tả / hướng dẫn')
              .setStyle(TextInputStyle.Paragraph)
              .setRequired(true)
              .setMaxLength(1500)
              .setValue(existing?.description ?? ''),
          ),
          new ActionRowBuilder<TextInputBuilder>().addComponents(
            new TextInputBuilder()
              .setCustomId('color')
              .setLabel('Màu hex (vd: #5865F2, #14B8A6)')
              .setStyle(TextInputStyle.Short)
              .setRequired(false)
              .setMaxLength(7)
              .setValue(existing?.color ?? '#5865F2'),
          ),
        );

      await ctx.interaction.showModal(modal);
      return;
    }

    if (sub === 'danhsach') {
      const panels = await prisma.rolePanel.findMany({
        include: { options: true },
        orderBy: { id: 'asc' },
      });
      if (panels.length === 0) {
        await ctx.reply({ content: 'Chưa có bảng role nào. Dùng `/bangrole tao` để tạo mới.', ephemeral: true });
        return;
      }
      const lines = panels.map(
        (p) =>
          `**#${p.id} ${p.title}** — \`${p.componentType}\` / \`${p.mode}\` • **${p.options.length}** role${p.channelId ? ` • <#${p.channelId}>` : ' • *(chưa đăng)*'}`,
      );
      await ctx.reply({
        embeds: [
          new EmbedBuilder()
            .setColor(0x5865f2)
            .setTitle('Danh sách bảng role')
            .setDescription(lines.join('\n')),
        ],
        ephemeral: true,
      });
      return;
    }

    const panelId = ctx.options.getInteger('panel_id', true) ?? 0;
    const panel = await loadPanel(panelId);
    if (!panel) {
      await ctx.reply({ content: `Không tìm thấy bảng role **#${panelId}**.`, ephemeral: true });
      return;
    }

    const client = ctx.interaction?.client ?? ctx.message?.client;

    if (sub === 'them-role') {
      const role = ctx.options.getRole('role', true);
      const label = (ctx.options.getString('nhan', true) ?? '').trim();
      const emoji = ctx.options.getString('emoji', false)?.trim() || null;
      const description = ctx.options.getString('mota', false)?.trim() || null;
      if (!role || !ctx.guild) return;

      if (role.id === ctx.guild.id || role.managed) {
        await ctx.reply({
          content: 'Không thể thêm `@everyone` hoặc role do bot/tích hợp quản lý.',
          ephemeral: true,
        });
        return;
      }

      const existingOpt = panel.options.find((o) => o.roleId === role.id);
      if (!existingOpt && panel.options.length >= 25) {
        await ctx.reply({
          content: 'Mỗi bảng role chỉ hỗ trợ tối đa **25** role.',
          ephemeral: true,
        });
        return;
      }

      await prisma.rolePanelOption.upsert({
        where: { panelId_roleId: { panelId, roleId: role.id } },
        create: {
          panelId,
          roleId: role.id,
          label: truncate(label, 80),
          emoji,
          description: description ? truncate(description, 100) : null,
          position: panel.options.length,
        },
        update: {
          label: truncate(label, 80),
          emoji,
          description: description ? truncate(description, 100) : null,
        },
      });
      if (client) await refreshPublishedPanel(client, panelId);
      await ctx.reply({
        content: `Đã thêm/cập nhật <@&${role.id}> (**${label}**) vào bảng **#${panelId}**.`,
        ephemeral: true,
      });
      return;
    }

    if (sub === 'go-role') {
      const role = ctx.options.getRole('role', true);
      if (!role) return;
      await prisma.rolePanelOption.deleteMany({ where: { panelId, roleId: role.id } });
      if (client) await refreshPublishedPanel(client, panelId);
      await ctx.reply({
        content: `Đã gỡ <@&${role.id}> khỏi bảng **#${panelId}**.`,
        ephemeral: true,
      });
      return;
    }

    if (sub === 'che-do') {
      const mode = ctx.options.getString('che_do', true) ?? 'MULTI';
      const componentType = ctx.options.getString('kieu', false);
      await prisma.rolePanel.update({
        where: { id: panelId },
        data: {
          mode,
          ...(componentType ? { componentType } : {}),
        },
      });
      if (client) await refreshPublishedPanel(client, panelId);
      await ctx.reply({
        content: `Đã cập nhật bảng **#${panelId}**: chế độ \`${mode}\`${componentType ? `, kiểu \`${componentType}\`` : ''}.`,
        ephemeral: true,
      });
      return;
    }

    if (sub === 'yeu-cau') {
      const reqRole = ctx.options.getRole('role_yeu_cau', false);
      const reqLevel = ctx.options.getInteger('cap_toi_thieu', false);
      await prisma.rolePanel.update({
        where: { id: panelId },
        data: {
          requiredRoleId: reqRole?.id ?? null,
          requiredLevel: reqLevel && reqLevel > 0 ? reqLevel : null,
        },
      });
      if (client) await refreshPublishedPanel(client, panelId);
      await ctx.reply({
        content: `Đã cập nhật điều kiện cho bảng **#${panelId}**.`,
        ephemeral: true,
      });
      return;
    }

    if (sub === 'dang') {
      if (panel.options.length === 0) {
        await ctx.reply({
          content: 'Bảng role chưa có role nào! Hãy dùng `/bangrole them-role` trước.',
          ephemeral: true,
        });
        return;
      }
      const targetChannel = ctx.options.getChannel('kenh', false) ?? ctx.channel;
      if (!targetChannel || !('send' in targetChannel)) return;

      const { ladder } = await getRealmsAndLadder();
      const levelLabel = panel.requiredLevel ? describeLevel(panel.requiredLevel, ladder) : null;

      const sent = await targetChannel.send({
        embeds: [buildPanelEmbed(panel, levelLabel)],
        components: buildPanelComponents(panel),
      });
      await prisma.rolePanel.update({
        where: { id: panelId },
        data: { channelId: targetChannel.id, messageId: sent.id },
      });
      await ctx.reply({
        content: `✅ Đã đăng bảng role **#${panelId}** vào <#${targetChannel.id}>!`,
        ephemeral: true,
      });
      return;
    }

    if (sub === 'xoa') {
      if (panel.channelId && panel.messageId && client) {
        try {
          const ch = await client.channels.fetch(panel.channelId);
          if (ch && ch.isTextBased()) {
            const msg = await ch.messages.fetch(panel.messageId);
            await msg.delete();
          }
        } catch {
          // Message might already be deleted.
        }
      }
      await prisma.rolePanel.delete({ where: { id: panelId } });
      await ctx.reply({ content: `Đã xóa bảng role **#${panelId}**.`, ephemeral: true });
    }
  },
});
