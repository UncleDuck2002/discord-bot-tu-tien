import {
  ActionRowBuilder,
  ComponentType,
  EmbedBuilder,
  MessageFlags,
  PermissionsBitField,
  StringSelectMenuBuilder,
  type Message,
} from 'discord.js';
import {
  defineCommand,
  type CommandCategory,
  type CommandContext,
  type CommandDef,
} from '../../core/command.js';
import { isBotAdmin, isBotOwner } from '../../core/permissions.js';
import { commandRegistry } from '../../core/registry.js';
import { disabledCommands, manageable } from '../../core/commandState.js';
import { getGuildConfig } from '../../db/configService.js';
import { vi } from '../../i18n/vi.js';
import { formatTimestamp } from '../../utils/time.js';

export const pingCommand = defineCommand({
  name: 'ping',
  description: 'Kiểm tra độ trễ kết nối của bot',
  category: 'utility',
  dmAllowed: true,
  cooldownSec: 3,
  async execute(ctx) {
    const start = Date.now();
    const wsPing = ctx.interaction?.client.ws.ping ?? ctx.message?.client.ws.ping ?? -1;
    const embed = new EmbedBuilder()
      .setColor(0x57f287)
      .setTitle(vi.utility.pingTitle)
      .addFields(
        { name: vi.utility.pingWs, value: `\`${wsPing}ms\``, inline: true },
        { name: vi.utility.pingRoundTrip, value: '`...`', inline: true },
      );

    await ctx.reply({ embeds: [embed] });
    const roundTrip = Date.now() - start;
    embed.spliceFields(1, 1, {
      name: vi.utility.pingRoundTrip,
      value: `\`${roundTrip}ms\``,
      inline: true,
    });
    await ctx.editReply({ embeds: [embed] });
  },
});

const PUBLIC_CATEGORY_ORDER: readonly CommandCategory[] = [
  'utility',
  'reminders',
  'polls',
  'leveling',
  'economy',
  'shop',
  'games',
];

const ADMIN_CATEGORY_ORDER: readonly CommandCategory[] = [
  'rolePanels',
  'config',
  'adminCultivation',
  'adminEconomy',
  'adminGames',
  'admin',
];

/**
 * Split lines across one or more embed fields so each field stays within Discord's 1024-char limit.
 */
export function addChunkedField(
  embed: EmbedBuilder,
  fieldName: string,
  lines: readonly string[],
  maxLen: number = 950,
): void {
  if (lines.length === 0) {
    embed.addFields({ name: fieldName, value: vi.common.none, inline: false });
    return;
  }

  const chunks: string[] = [];
  let current = '';

  for (const rawLine of lines) {
    const line = rawLine.length > maxLen ? `${rawLine.slice(0, maxLen - 3)}...` : rawLine;
    const candidate = current ? `${current}\n${line}` : line;
    if (candidate.length > maxLen) {
      chunks.push(current);
      current = line;
    } else {
      current = candidate;
    }
  }
  if (current) chunks.push(current);

  chunks.forEach((value, idx) => {
    embed.addFields({
      name: idx === 0 ? fieldName : `${fieldName} (tiếp)`,
      value,
      inline: false,
    });
  });
}

function formatCompactCommandUsage(cmd: CommandDef, prefix: string): string {
  if (cmd.subcommands && cmd.subcommands.length > 0) {
    return `\`/${cmd.name}\` *(${cmd.subcommands.length} lệnh con)* — ${cmd.description}`;
  }
  const opts = (cmd.options ?? [])
    .map((o) => (o.required ? `<${o.name}>` : `[${o.name}]`))
    .join(' ');
  const usage = opts ? `/${cmd.name} ${opts}` : `/${cmd.name}`;
  return `\`${usage}\` (hoặc \`${prefix}${cmd.name}\`) — ${cmd.description}`;
}

function formatDetailedCategoryLines(
  cmd: CommandDef,
  prefix: string,
  isOwner: boolean,
  isAdmin: boolean,
): string[] {
  if (cmd.subcommands && cmd.subcommands.length > 0) {
    const visibleSubs = cmd.subcommands.filter(
      (s) => (!s.ownerOnly || isOwner) && (!s.adminOnly || isAdmin),
    );
    const subLines = visibleSubs.map((s) => {
      const opts = (s.options ?? [])
        .map((o) => (o.required ? `<${o.name}>` : `[${o.name}]`))
        .join(' ');
      return `• \`/${cmd.name} ${s.name}${opts ? ` ${opts}` : ''}\` — ${s.description}`;
    });
    return [`**/${cmd.name}** — ${cmd.description}`, ...subLines];
  }
  return [formatCompactCommandUsage(cmd, prefix)];
}

export function buildHelpOverviewEmbed(
  allCommands: readonly CommandDef[],
  prefix: string,
  isOwner: boolean,
  isAdmin: boolean,
  scope: 'public' | 'admin' = 'public',
): { embed: EmbedBuilder; visibleCategories: CommandCategory[] } {
  const isAdminScope = scope === 'admin';
  const categoryOrder = isAdminScope ? ADMIN_CATEGORY_ORDER : PUBLIC_CATEGORY_ORDER;

  const embed = new EmbedBuilder()
    .setColor(isAdminScope ? 0xed4245 : 0x5865f2)
    .setTitle(isAdminScope ? vi.utility.helpAdminTitle : vi.utility.helpTitle)
    .setDescription(
      isAdminScope
        ? vi.utility.helpAdminDescription(prefix)
        : vi.utility.helpDescription(prefix),
    );

  const visibleCategories: CommandCategory[] = [];
  for (const category of categoryOrder) {
    const cmds = allCommands.filter(
      (c) => c.category === category && (!c.ownerOnly || isOwner) && (!c.adminOnly || isAdmin),
    );
    if (cmds.length === 0) continue;
    visibleCategories.push(category);
    addChunkedField(
      embed,
      vi.utility.categories[category],
      cmds.map((c) => formatCompactCommandUsage(c, prefix)),
    );
  }

  if (!isAdminScope && isAdmin) {
    embed.setFooter({ text: vi.utility.helpAdminHint });
  }

  return { embed, visibleCategories };
}

export function buildHelpCategoryEmbed(
  allCommands: readonly CommandDef[],
  category: CommandCategory,
  prefix: string,
  isOwner: boolean,
  isAdmin: boolean,
): EmbedBuilder {
  const cmds = allCommands.filter(
    (c) => c.category === category && (!c.ownerOnly || isOwner) && (!c.adminOnly || isAdmin),
  );
  const isAdminCategory = ADMIN_CATEGORY_ORDER.includes(category);
  const embed = new EmbedBuilder()
    .setColor(isAdminCategory ? 0xed4245 : 0x5865f2)
    .setTitle(
      `${isAdminCategory ? vi.utility.helpAdminTitle : vi.utility.helpTitle} — ${vi.utility.categories[category]}`,
    )
    .setDescription(`Dùng \`/help command:<tên>\` để xem tham số chi tiết của từng lệnh.`);

  const lines: string[] = [];
  for (const cmd of cmds) {
    lines.push(...formatDetailedCategoryLines(cmd, prefix, isOwner, isAdmin));
  }
  addChunkedField(embed, 'Danh sách lệnh', lines);
  return embed;
}

/** Shared interactive renderer for both `/help` and `/helpadmin`. */
async function renderHelpOverview(
  ctx: CommandContext,
  scope: 'public' | 'admin',
  prefix: string,
  isOwner: boolean,
  isAdmin: boolean,
): Promise<void> {
  const visible = async () => {
    const all = commandRegistry.all();
    if (scope === 'admin') return all;
    const off = await disabledCommands();
    return all.filter(c => !manageable(c) || !off.has(c.name));
  };
  let all = await visible();
  let { embed: overviewEmbed, visibleCategories } = buildHelpOverviewEmbed(
    all,
    prefix,
    isOwner,
    isAdmin,
    scope,
  );

  const menuId = scope === 'admin' ? 'helpadmincat:select' : 'helpcat:select';
  const makeMenu = (disabled = false) =>
    new ActionRowBuilder<StringSelectMenuBuilder>().addComponents(
      new StringSelectMenuBuilder()
        .setCustomId(menuId)
        .setPlaceholder('Chọn nhóm lệnh để xem chi tiết...')
        .setDisabled(disabled)
        .addOptions(
          { label: 'Tổng quan tất cả lệnh', value: 'overview' },
          ...visibleCategories.map((cat) => ({
            label: vi.utility.categories[cat],
            value: cat,
          })),
        ),
    );

  const reply = await ctx.reply({
    embeds: [overviewEmbed],
    components: visibleCategories.length > 0 ? [makeMenu(false)] : [],
    ephemeral: scope === 'admin',
  });

  if (
    visibleCategories.length === 0 ||
    !reply ||
    typeof (reply as Message).createMessageComponentCollector !== 'function'
  ) {
    return;
  }

  const msg = reply as Message;
  let lastEmbed = overviewEmbed;
  const collector = msg.createMessageComponentCollector({
    componentType: ComponentType.StringSelect,
    time: 120_000,
  });

  collector.on('collect', async (i) => {
    if (i.user.id !== ctx.user.id) {
      await i.reply({
        content: vi.common.onlyInvokerCanUseButtons,
        flags: MessageFlags.Ephemeral,
      });
      return;
    }
    const chosen = i.values[0];
    all = await visible();
    ({embed:overviewEmbed,visibleCategories}=buildHelpOverviewEmbed(all,prefix,isOwner,isAdmin,scope));
    if (chosen === 'overview' || !visibleCategories.includes(chosen as CommandCategory)) {
      lastEmbed = overviewEmbed;
    } else {
      lastEmbed = buildHelpCategoryEmbed(all, chosen as CommandCategory, prefix, isOwner, isAdmin);
    }
    await i.update({ embeds: [lastEmbed], components: visibleCategories.length ? [makeMenu(false)] : [] });
  });

  collector.on('end', async () => {
    await msg.edit({ embeds: [lastEmbed], components: visibleCategories.length ? [makeMenu(true)] : [] }).catch(() => undefined);
  });
}

export const helpCommand = defineCommand({
  name: 'help',
  description: 'Hiển thị danh sách lệnh và hướng dẫn sử dụng',
  category: 'utility',
  aliases: ['h', 'commands'],
  dmAllowed: true,
  cooldownSec: 3,
  options: [
    {
      name: 'command',
      description: 'Tên lệnh muốn xem chi tiết',
      type: 'string',
    },
  ],
  async execute(ctx) {
    const cfg = await getGuildConfig();
    const isAdmin = await isBotAdmin(ctx.user.id, ctx.member);
    const isOwner = isBotOwner(ctx.user.id);
    const target = ctx.options.getString('command', false)?.trim().toLowerCase();

    if (target) {
      const cmd = commandRegistry.get(target);
      if (!cmd || (cmd.ownerOnly && !isOwner) || (cmd.adminOnly && !isAdmin) ||
        (manageable(cmd) && (await disabledCommands()).has(cmd.name))) {
        await ctx.reply({ content: vi.utility.helpCommandNotFound(target), ephemeral: true });
        return;
      }

      const badges: string[] = [];
      if (cmd.ownerOnly) badges.push(vi.utility.helpOwnerBadge);
      else if (cmd.adminOnly) badges.push(vi.utility.helpAdminBadge);
      if (cmd.dmAllowed) badges.push(vi.utility.helpDmBadge);

      const embed = new EmbedBuilder()
        .setColor(0x5865f2)
        .setTitle(`${vi.utility.helpCommandDetail(cmd.name)} ${badges.join(' ')}`.trim())
        .setDescription(cmd.description);

      if (cmd.aliases && cmd.aliases.length > 0) {
        embed.addFields({
          name: 'Bí danh (prefix)',
          value: cmd.aliases.map((a) => `\`${cfg.prefix}${a}\``).join(', '),
          inline: true,
        });
      }

      if (cmd.subcommands && cmd.subcommands.length > 0) {
        const lines = cmd.subcommands
          .filter((s) => (!s.ownerOnly || isOwner) && (!s.adminOnly || isAdmin))
          .map((s) => {
            const opts = (s.options ?? [])
              .map((o) => (o.required ? `<${o.name}>` : `[${o.name}]`))
              .join(' ');
            return `• \`/${cmd.name} ${s.name}${opts ? ` ${opts}` : ''}\` — ${s.description}`;
          });
        addChunkedField(embed, 'Lệnh con', lines);
      } else if (cmd.options && cmd.options.length > 0) {
        const lines = cmd.options.map(
          (o) => `• \`${o.name}\` (${o.required ? 'bắt buộc' : 'tùy chọn'}) — ${o.description}`,
        );
        addChunkedField(embed, 'Tham số', lines);
      }

      await ctx.reply({ embeds: [embed] });
      return;
    }

    await renderHelpOverview(ctx, 'public', cfg.prefix, isOwner, isAdmin);
  },
});

export const helpAdminCommand = defineCommand({
  name: 'helpadmin',
  description: 'Hiển thị danh sách lệnh quản trị (chỉ dành cho admin bot)',
  category: 'admin',
  aliases: ['ha', 'adminhelp'],
  adminOnly: true,
  cooldownSec: 3,
  async execute(ctx) {
    const cfg = await getGuildConfig();
    const isAdmin = await isBotAdmin(ctx.user.id, ctx.member);
    const isOwner = isBotOwner(ctx.user.id);
    await renderHelpOverview(ctx, 'admin', cfg.prefix, isOwner, isAdmin);
  },
});

export const userInfoCommand = defineCommand({
  name: 'userinfo',
  description: 'Xem thông tin của một thành viên',
  category: 'utility',
  aliases: ['ui', 'whois'],
  cooldownSec: 3,
  options: [
    {
      name: 'user',
      description: 'Thành viên muốn xem (mặc định là bạn)',
      type: 'user',
    },
  ],
  async execute(ctx) {
    const targetUser = ctx.options.getUser('user', false) ?? ctx.user;
    const member = ctx.guild ? await ctx.guild.members.fetch(targetUser.id).catch(() => null) : null;

    const embed = new EmbedBuilder()
      .setColor(member?.displayColor || 0x5865f2)
      .setTitle(vi.utility.userinfoTitle(targetUser.tag))
      .setThumbnail(targetUser.displayAvatarURL({ size: 256 }))
      .addFields(
        { name: 'ID', value: `\`${targetUser.id}\``, inline: true },
        { name: 'Bot', value: targetUser.bot ? vi.common.yes : vi.common.no, inline: true },
        {
          name: 'Tạo tài khoản',
          value: `${formatTimestamp(targetUser.createdAt, 'f')}\n(${formatTimestamp(targetUser.createdAt, 'R')})`,
          inline: false,
        },
      );

    if (member) {
      if (member.joinedAt) {
        embed.addFields({
          name: 'Tham gia server',
          value: `${formatTimestamp(member.joinedAt, 'f')}\n(${formatTimestamp(member.joinedAt, 'R')})`,
          inline: false,
        });
      }
      const roles = member.roles.cache
        .filter((r) => r.id !== ctx.guild?.id)
        .sort((a, b) => b.position - a.position)
        .map((r) => `<@&${r.id}>`);
      embed.addFields({
        name: `Roles (${roles.length})`,
        value: roles.length > 0 ? roles.slice(0, 20).join(' ') : vi.common.none,
        inline: false,
      });
    }

    await ctx.reply({ embeds: [embed] });
  },
});

export const serverInfoCommand = defineCommand({
  name: 'serverinfo',
  description: 'Xem thông tin tổng quan của server',
  category: 'utility',
  aliases: ['si'],
  cooldownSec: 5,
  async execute(ctx) {
    const guild = ctx.guild;
    if (!guild) return;

    const textChannels = guild.channels.cache.filter((c) => c.isTextBased() && !c.isThread()).size;
    const voiceChannels = guild.channels.cache.filter((c) => c.isVoiceBased()).size;
    const rolesCount = guild.roles.cache.size - 1;

    const embed = new EmbedBuilder()
      .setColor(0x5865f2)
      .setTitle(vi.utility.serverinfoTitle(guild.name))
      .setThumbnail(guild.iconURL({ size: 256 }))
      .addFields(
        { name: 'ID', value: `\`${guild.id}\``, inline: true },
        { name: 'Chủ server', value: `<@${guild.ownerId}>`, inline: true },
        { name: 'Thành viên', value: `**${guild.memberCount}**`, inline: true },
        { name: 'Kênh văn bản', value: `**${textChannels}**`, inline: true },
        { name: 'Kênh thoại', value: `**${voiceChannels}**`, inline: true },
        { name: 'Roles', value: `**${rolesCount}**`, inline: true },
        { name: 'Boost', value: `Cấp **${guild.premiumTier}** (${guild.premiumSubscriptionCount ?? 0} boosts)`, inline: true },
        { name: 'Emoji', value: `**${guild.emojis.cache.size}**`, inline: true },
        {
          name: 'Ngày tạo',
          value: `${formatTimestamp(guild.createdAt, 'f')} (${formatTimestamp(guild.createdAt, 'R')})`,
          inline: false,
        },
      );

    await ctx.reply({ embeds: [embed] });
  },
});

export const avatarCommand = defineCommand({
  name: 'avatar',
  description: 'Hiển thị ảnh đại diện cỡ lớn của một người dùng',
  category: 'utility',
  aliases: ['av'],
  cooldownSec: 3,
  options: [
    {
      name: 'user',
      description: 'Người dùng muốn xem ảnh đại diện (mặc định là bạn)',
      type: 'user',
    },
  ],
  async execute(ctx) {
    const target = ctx.options.getUser('user', false) ?? ctx.user;
    const url = target.displayAvatarURL({ size: 1024 });
    const embed = new EmbedBuilder()
      .setColor(0x5865f2)
      .setTitle(vi.utility.avatarTitle(target.tag))
      .setDescription(`[Mở ảnh gốc](${url})`)
      .setImage(url);
    await ctx.reply({ embeds: [embed] });
  },
});

export const roleInfoCommand = defineCommand({
  name: 'roleinfo',
  description: 'Xem thông tin chi tiết của một role',
  category: 'utility',
  aliases: ['ri'],
  cooldownSec: 3,
  options: [
    {
      name: 'role',
      description: 'Role muốn xem',
      type: 'role',
      required: true,
    },
  ],
  async execute(ctx) {
    const role = ctx.options.getRole('role', true);
    if (!role) return;

    const perms = new PermissionsBitField(role.permissions).toArray();
    const embed = new EmbedBuilder()
      .setColor(role.color || 0x99aab5)
      .setTitle(vi.utility.roleinfoTitle(role.name))
      .addFields(
        { name: 'ID', value: `\`${role.id}\``, inline: true },
        { name: 'Màu', value: `\`${role.hexColor}\``, inline: true },
        { name: 'Số thành viên', value: `**${role.members.size}**`, inline: true },
        { name: 'Hiển thị riêng', value: role.hoist ? vi.common.yes : vi.common.no, inline: true },
        { name: 'Có thể mention', value: role.mentionable ? vi.common.yes : vi.common.no, inline: true },
        { name: 'Vị trí', value: `**${role.position}**`, inline: true },
        { name: 'Tạo lúc', value: formatTimestamp(role.createdAt, 'f'), inline: false },
        {
          name: `Quyền nổi bật (${perms.length})`,
          value: perms.length > 0 ? perms.slice(0, 15).map((p) => `\`${p}\``).join(', ') : vi.common.none,
          inline: false,
        },
      );

    await ctx.reply({ embeds: [embed] });
  },
});

export const utilityCommands = [
  pingCommand,
  helpCommand,
  helpAdminCommand,
  userInfoCommand,
  serverInfoCommand,
  avatarCommand,
  roleInfoCommand,
];
