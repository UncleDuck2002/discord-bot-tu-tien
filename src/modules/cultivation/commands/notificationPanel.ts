import type { GuildConfig } from '@prisma/client';
import {
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  ChannelType,
  ChannelSelectMenuBuilder,
  EmbedBuilder,
  MessageFlags,
  ModalBuilder,
  TextInputBuilder,
  TextInputStyle,
  type AnySelectMenuInteraction,
  type ButtonInteraction,
  type GuildMember,
  type ModalSubmitInteraction,
} from 'discord.js';
import { componentRouter } from '../../../core/componentRouter.js';
import { isBotAdmin } from '../../../core/permissions.js';
import { getGuildConfig, updateGuildConfig } from '../../../db/configService.js';

/**
 * Interactive notification settings panel for `/canhgioi thongbao`.
 *
 * Every toggle writes straight to GuildConfig, so the panel survives restarts
 * and simply re-reads current state when refreshed.
 */

const PANEL_COLOR = 0x8b5cf6;
const BUTTON_PREFIX = 'cgnotify';
const CHANNEL_SELECT_PREFIX = 'cgnotifych';
const MODAL_PREFIX = 'cgnotifymodal';

type ToggleKey =
  | 'notifyStageUp'
  | 'notifyBottleneck'
  | 'notifyBreakthroughSuccess'
  | 'notifyBreakthroughFail'
  | 'notifyTribulation'
  | 'notifySeclusionDm'
  | 'notifyMentionUser';

interface ToggleDef {
  key: ToggleKey;
  label: string;
  emoji: string;
  description: string;
}

const TOGGLES: readonly ToggleDef[] = [
  {
    key: 'notifyStageUp',
    label: 'Lên tiểu cảnh giới',
    emoji: '✨',
    description: 'Thông báo khi đạo hữu tinh tiến lên tiểu cảnh giới mới',
  },
  {
    key: 'notifyBottleneck',
    label: 'Đạt bình cảnh',
    emoji: '⚡',
    description: 'Nhắc khi tu vi đã viên mãn và cần dùng `/dotpha`',
  },
  {
    key: 'notifyBreakthroughSuccess',
    label: 'Đột phá thành công',
    emoji: '🌟',
    description: 'Công bố khi vượt qua bình cảnh, tiến nhập đại cảnh giới mới',
  },
  {
    key: 'notifyBreakthroughFail',
    label: 'Đột phá thất bại',
    emoji: '💔',
    description: 'Công bố khi đột phá thất bại (kể cả bị trọng thương)',
  },
  {
    key: 'notifyTribulation',
    label: 'Thiên kiếp',
    emoji: '🌩️',
    description: 'Công bố kết quả độ kiếp (ghi đè 2 mục đột phá ở trên)',
  },
  {
    key: 'notifySeclusionDm',
    label: 'Tin nhắn riêng xuất quan',
    emoji: '🧘',
    description: 'Gửi tin nhắn riêng báo kết quả sau khi bế quan xong',
  },
  {
    key: 'notifyMentionUser',
    label: 'Nhắc tên (@) trong thông báo',
    emoji: '🔔',
    description: 'Gắn thẻ đạo hữu để họ nhận được thông báo đẩy',
  },
];

async function assertNotifyAdmin(
  interaction: ButtonInteraction | AnySelectMenuInteraction | ModalSubmitInteraction,
): Promise<boolean> {
  const member = (interaction.member as GuildMember | null) ?? null;
  if (await isBotAdmin(interaction.user.id, member)) return true;
  await interaction.reply({
    content: 'Bạn không có quyền chỉnh cài đặt thông báo.',
    flags: MessageFlags.Ephemeral,
  });
  return false;
}

function onOff(value: boolean): string {
  return value ? '🟢 Bật' : '🔴 Tắt';
}

export function buildNotificationPanel(cfg: GuildConfig): {
  embeds: EmbedBuilder[];
  components: Array<ActionRowBuilder<ButtonBuilder> | ActionRowBuilder<ChannelSelectMenuBuilder>>;
} {
  const embed = new EmbedBuilder()
    .setColor(PANEL_COLOR)
    .setTitle('🔔 Cài Đặt Thông Báo Tu Luyện')
    .setDescription('Bật/tắt từng loại thông báo và chọn kênh công bố bên dưới.')
    .addFields(
      {
        name: 'Kênh công bố',
        value: [
          `Thiên Đạo (mặc định): ${cfg.levelUpChannelId ? `<#${cfg.levelUpChannelId}>` : '*Kênh vừa chat*'}`,
          `Đột phá & Thiên kiếp: ${cfg.breakthroughChannelId ? `<#${cfg.breakthroughChannelId}>` : '*Dùng chung kênh Thiên Đạo*'}`,
        ].join('\n'),
        inline: false,
      },
      {
        name: 'Trạng thái từng loại',
        value: TOGGLES.map((t) => `${t.emoji} ${t.label}: ${onOff(Boolean(cfg[t.key]))}`).join(
          '\n',
        ),
        inline: false,
      },
      {
        name: 'Bộ lọc',
        value:
          cfg.notifyStageUpMinLevel > 0
            ? `Chỉ báo lên tiểu cảnh giới từ **cấp ${cfg.notifyStageUpMinLevel}** trở lên`
            : 'Báo mọi lần lên tiểu cảnh giới (không lọc theo cấp)',
        inline: false,
      },
    )
    .setFooter({ text: 'Thay đổi được lưu ngay lập tức.' });

  const components: Array<
    ActionRowBuilder<ButtonBuilder> | ActionRowBuilder<ChannelSelectMenuBuilder>
  > = [];

  // Two button rows covering all seven toggles (max 5 per row).
  for (let i = 0; i < TOGGLES.length; i += 4) {
    const slice = TOGGLES.slice(i, i + 4);
    components.push(
      new ActionRowBuilder<ButtonBuilder>().addComponents(
        ...slice.map((t) =>
          new ButtonBuilder()
            .setCustomId(`${BUTTON_PREFIX}:toggle:${t.key}`)
            .setLabel(t.label)
            .setEmoji(t.emoji)
            .setStyle(cfg[t.key] ? ButtonStyle.Success : ButtonStyle.Secondary),
        ),
      ),
    );
  }

  components.push(
    new ActionRowBuilder<ChannelSelectMenuBuilder>().addComponents(
      new ChannelSelectMenuBuilder()
        .setCustomId(`${CHANNEL_SELECT_PREFIX}:thiendao`)
        .setPlaceholder('Kênh Thiên Đạo (bỏ chọn để dùng kênh vừa chat)...')
        .setChannelTypes(ChannelType.GuildText, ChannelType.GuildAnnouncement)
        .setMinValues(0)
        .setMaxValues(1),
    ),
  );

  components.push(
    new ActionRowBuilder<ChannelSelectMenuBuilder>().addComponents(
      new ChannelSelectMenuBuilder()
        .setCustomId(`${CHANNEL_SELECT_PREFIX}:dotpha`)
        .setPlaceholder('Kênh riêng cho Đột phá & Thiên kiếp (bỏ chọn để dùng chung)...')
        .setChannelTypes(ChannelType.GuildText, ChannelType.GuildAnnouncement)
        .setMinValues(0)
        .setMaxValues(1),
    ),
  );

  components.push(
    new ActionRowBuilder<ButtonBuilder>().addComponents(
      new ButtonBuilder()
        .setCustomId(`${BUTTON_PREFIX}:minlevel`)
        .setLabel('Đặt cấp tối thiểu')
        .setEmoji('🎚️')
        .setStyle(ButtonStyle.Primary),
      new ButtonBuilder()
        .setCustomId(`${BUTTON_PREFIX}:allon`)
        .setLabel('Bật tất cả')
        .setStyle(ButtonStyle.Secondary),
      new ButtonBuilder()
        .setCustomId(`${BUTTON_PREFIX}:alloff`)
        .setLabel('Tắt tất cả')
        .setStyle(ButtonStyle.Danger),
      new ButtonBuilder()
        .setCustomId(`${BUTTON_PREFIX}:refresh`)
        .setLabel('Làm mới')
        .setEmoji('🔄')
        .setStyle(ButtonStyle.Secondary),
    ),
  );

  return { embeds: [embed], components };
}

async function handleNotifyButton(interaction: ButtonInteraction): Promise<void> {
  const parts = interaction.customId.split(':');
  const action = parts[1] ?? '';

  // A modal must be the very first response to the interaction.
  if (action === 'minlevel') {
    if (!(await assertNotifyAdmin(interaction))) return;
    const cfg = await getGuildConfig();
    const modal = new ModalBuilder()
      .setCustomId(`${MODAL_PREFIX}:minlevel`)
      .setTitle('Cấp tối thiểu để báo lên cảnh giới')
      .addComponents(
        new ActionRowBuilder<TextInputBuilder>().addComponents(
          new TextInputBuilder()
            .setCustomId('minlevel')
            .setLabel('Nhập 0 để báo mọi cấp')
            .setStyle(TextInputStyle.Short)
            .setRequired(true)
            .setMaxLength(4)
            .setPlaceholder('0')
            .setValue(String(cfg.notifyStageUpMinLevel)),
        ),
      );
    await interaction.showModal(modal);
    return;
  }

  if (!(await assertNotifyAdmin(interaction))) return;

  if (action === 'toggle') {
    const key = parts[2] as ToggleKey | undefined;
    const def = TOGGLES.find((t) => t.key === key);
    if (!def) return;

    const cfg = await getGuildConfig();
    const next = !cfg[def.key];
    const updated = await updateGuildConfig(
      { [def.key]: next } as Partial<Omit<GuildConfig, 'id' | 'updatedAt'>>,
      interaction.user.id,
    );

    await interaction.update(buildNotificationPanel(updated));
    await interaction.followUp({
      content: `${def.emoji} **${def.label}** → ${onOff(next)}\n*${def.description}*`,
      flags: MessageFlags.Ephemeral,
    });
    return;
  }

  if (action === 'allon' || action === 'alloff') {
    const value = action === 'allon';
    const patch: Record<string, boolean> = {};
    for (const t of TOGGLES) patch[t.key] = value;
    const updated = await updateGuildConfig(
      patch as Partial<Omit<GuildConfig, 'id' | 'updatedAt'>>,
      interaction.user.id,
    );
    await interaction.update(buildNotificationPanel(updated));
    await interaction.followUp({
      content: value
        ? '🟢 Đã bật toàn bộ thông báo tu luyện.'
        : '🔴 Đã tắt toàn bộ thông báo tu luyện.',
      flags: MessageFlags.Ephemeral,
    });
    return;
  }

  if (action === 'refresh') {
    const cfg = await getGuildConfig();
    await interaction.update(buildNotificationPanel(cfg));
  }
}

async function handleNotifyChannelSelect(interaction: AnySelectMenuInteraction): Promise<void> {
  if (!(await assertNotifyAdmin(interaction))) return;
  if (!interaction.isChannelSelectMenu()) return;

  const which = interaction.customId.split(':')[1] ?? '';
  const channelId = interaction.values[0] ?? null;

  const updated =
    which === 'dotpha'
      ? await updateGuildConfig({ breakthroughChannelId: channelId }, interaction.user.id)
      : await updateGuildConfig({ levelUpChannelId: channelId }, interaction.user.id);

  await interaction.update(buildNotificationPanel(updated));
  await interaction.followUp({
    content: channelId
      ? `✅ Đã đặt kênh ${which === 'dotpha' ? 'Đột phá & Thiên kiếp' : 'Thiên Đạo'}: <#${channelId}>`
      : which === 'dotpha'
        ? '🗑️ Đã bỏ kênh riêng — đột phá sẽ công bố ở kênh Thiên Đạo.'
        : '🗑️ Đã bỏ kênh Thiên Đạo — thông báo sẽ gửi tại kênh vừa chat.',
    flags: MessageFlags.Ephemeral,
  });
}

async function handleNotifyModal(interaction: ModalSubmitInteraction): Promise<void> {
  if (!(await assertNotifyAdmin(interaction))) return;

  const raw = interaction.fields.getTextInputValue('minlevel').trim();
  if (!/^\d+$/.test(raw)) {
    await interaction.reply({
      content: '❌ Cấp tối thiểu phải là số nguyên không âm (nhập `0` để báo mọi cấp).',
      flags: MessageFlags.Ephemeral,
    });
    return;
  }

  const value = Number.parseInt(raw, 10);
  if (!Number.isSafeInteger(value) || value < 0 || value > 1000) {
    await interaction.reply({
      content: '❌ Cấp tối thiểu phải nằm trong khoảng 0–1000.',
      flags: MessageFlags.Ephemeral,
    });
    return;
  }

  await updateGuildConfig({ notifyStageUpMinLevel: value }, interaction.user.id);
  await interaction.reply({
    content:
      value > 0
        ? `✅ Chỉ thông báo lên tiểu cảnh giới từ **cấp ${value}** trở lên.\nBấm **Làm mới** để cập nhật bảng.`
        : '✅ Đã bỏ lọc — sẽ thông báo mọi lần lên tiểu cảnh giới.\nBấm **Làm mới** để cập nhật bảng.',
    flags: MessageFlags.Ephemeral,
  });
}

export function registerNotificationPanelComponents(): void {
  componentRouter.registerButton(BUTTON_PREFIX, handleNotifyButton);
  componentRouter.registerSelect(CHANNEL_SELECT_PREFIX, handleNotifyChannelSelect);
  componentRouter.registerModal(MODAL_PREFIX, handleNotifyModal);
}
