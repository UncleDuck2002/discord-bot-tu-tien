import {
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  EmbedBuilder,
  MessageFlags,
  StringSelectMenuBuilder,
  type ButtonInteraction,
  type AnySelectMenuInteraction,
} from 'discord.js';
import { defineCommand } from '../../core/command.js';
import { disabledCommands, manageable, setCommandsEnabled } from '../../core/commandState.js';
import { componentRouter } from '../../core/componentRouter.js';
import { isBotAdmin } from '../../core/permissions.js';
import { commandRegistry } from '../../core/registry.js';
import { UserError } from '../../core/errors.js';
import { vi } from '../../i18n/vi.js';
import { getGuildConfig } from '../../db/configService.js';

const prefix = 'cmdpanel';
const label = vi.utility.categories;
function selection(category?: string, name = '*') {
  const all = commandRegistry.all().filter(manageable);
  const groups = [...new Set(all.map((c) => c.category))];
  const group = groups.find((g) => g === (category ?? groups[0]));
  if (!group) throw new UserError('Nhóm lệnh không còn tồn tại. Hãy mở lại /quanlylenh.');
  const commands = all.filter((c) => c.category === group);
  const targets = name === '*' ? commands : commands.filter((c) => c.name === name);
  if (!targets.length) throw new UserError('Lệnh không thuộc nhóm này hoặc được bảo vệ.');
  return { groups, group, commands, targets, name };
}

async function panel(category?: string, selected?: string) {
  const { groups, group, commands, targets, name } = selection(category, selected);
  const off = await disabledCommands();
  const icon = (n: string) => (off.has(n) ? '🔴' : '🟢');
  const scope = name === '*' ? 'cả nhóm' : '/' + name;
  const ready = (await getGuildConfig()).disabledCommands !== undefined;
  const embed = new EmbedBuilder()
    .setTitle('Quản lý lệnh • ' + label[group])
    .setColor(0x5865f2)
    .setDescription(
      commands.map((c) => `${icon(c.name)} \`/${c.name}\` — ${c.description}`).join('\n'),
    )
    .addFields({
      name: 'Phạm vi thao tác',
      value: ready
        ? `**${scope}** • Áp dụng trong server và DM, kể cả bí danh. Các phiên đang chạy vẫn tiếp tục.`
        : 'Cần cập nhật D1 và Worker rồi khởi động lại bot để lưu thay đổi.',
    })
    .setFooter({ text: '🟢 Đang bật   🔴 Đang tắt   •   Lệnh quản trị luôn hoạt động' });
  const categories = new StringSelectMenuBuilder()
    .setCustomId(prefix + ':category')
    .addOptions(groups.map((g) => ({ label: label[g], value: g, default: g === group })));
  const choices = new StringSelectMenuBuilder()
    .setCustomId(prefix + ':command:' + group)
    .addOptions(
      { label: 'Cả nhóm ' + label[group], value: '*', default: name === '*' },
      ...commands.map((c) => ({
        label: '/' + c.name,
        emoji: icon(c.name),
        value: c.name,
        default: c.name === name,
      })),
    );
  const btn = (action: string, text: string, style: ButtonStyle, disabled = false) =>
    new ButtonBuilder()
      .setCustomId(`${prefix}:${action}:${group}:${name}`)
      .setLabel(text)
      .setStyle(style)
      .setDisabled(disabled);
  return {
    embeds: [embed],
    components: [
      new ActionRowBuilder<StringSelectMenuBuilder>().addComponents(categories),
      new ActionRowBuilder<StringSelectMenuBuilder>().addComponents(choices),
      new ActionRowBuilder<ButtonBuilder>().addComponents(
        btn(
          'on',
          'Bật ' + scope,
          ButtonStyle.Success,
          !ready || targets.every((c) => !off.has(c.name)),
        ),
        btn(
          'off',
          'Tắt ' + scope,
          ButtonStyle.Danger,
          !ready || targets.every((c) => off.has(c.name)),
        ),
        btn('refresh', 'Làm mới', ButtonStyle.Secondary),
      ),
    ],
  };
}

export const commandPanelCommand = defineCommand({
  name: 'quanlylenh',
  description: 'Bật hoặc tắt lệnh thành viên theo từng lệnh hoặc cả nhóm',
  adminOnly: true,
  category: 'admin',
  async execute(ctx) {
    if (ctx.isSlash) {
      await ctx.defer(true);
      await ctx.editReply(await panel());
      return;
    }
    const open = new ButtonBuilder()
      .setLabel('Mở bảng quản lý lệnh')
      .setCustomId(prefix + ':open')
      .setStyle(ButtonStyle.Primary);
    await ctx.reply({ components: [new ActionRowBuilder<ButtonBuilder>().addComponents(open)] });
  },
});

async function allowed(i: ButtonInteraction | AnySelectMenuInteraction) {
  if (i.inCachedGuild() && (await isBotAdmin(i.user.id, i.member))) return true;
  await i.reply({ content: vi.common.adminOnly, flags: MessageFlags.Ephemeral });
  return false;
}

export function registerCommandPanel() {
  componentRouter.registerSelect(prefix, async (i) => {
    if (!i.isStringSelectMenu() || !(await allowed(i))) return;
    await i.deferUpdate();
    const [, action, group] = i.customId.split(':');
    const value = i.values[0];
    if (!value) return;
    if (action === 'category') await i.editReply(await panel(value));
    else if (action === 'command' && group) await i.editReply(await panel(group, value));
  });
  componentRouter.registerButton(prefix, async (i) => {
    if (!(await allowed(i))) return;
    if (i.customId === prefix + ':open') {
      await i.deferReply({ flags: MessageFlags.Ephemeral });
      await i.editReply(await panel());
      return;
    }
    const [, action, group, name] = i.customId.split(':');
    if (!group || !name) throw new UserError('Hãy mở lại /quanlylenh.');
    await i.deferUpdate();
    if (action === 'on' || action === 'off') {
      const { targets } = selection(group, name);
      await setCommandsEnabled(targets, action === 'on',i.user.id);
    }
    await i.editReply(await panel(group, name));
  });
}
