import type { Realm } from '@prisma/client';
import {
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  EmbedBuilder,
  MessageFlags,
  ModalBuilder,
  RoleSelectMenuBuilder,
  StringSelectMenuBuilder,
  TextInputBuilder,
  TextInputStyle,
  type AnySelectMenuInteraction,
  type ButtonInteraction,
  type GuildMember,
  type ModalSubmitInteraction,
} from 'discord.js';
import { componentRouter } from '../../../core/componentRouter.js';
import { isBotAdmin } from '../../../core/permissions.js';
import { prisma } from '../../../db/prisma.js';
import { formatNumber, truncate } from '../../../utils/format.js';
import { getRealmsAndLadder, invalidateLadderCache } from '../cultivationService.js';
import { getRealmLevelRanges } from '../ladder.js';
import {
  formatProgressionField,
  formatStagesField,
  formatTribulationField,
  parseRealmForm,
} from '../realmForm.js';

/**
 * Interactive realm management panel for `/canhgioi panel`.
 *
 * All state lives in SQLite and every custom ID carries the realm ID, so the
 * panel keeps working after a bot restart. Component IDs are never treated as
 * authorization: each handler re-checks bot-admin permission.
 */

const PANEL_COLOR = 0x14b8a6;

// Custom ID prefixes routed through componentRouter.
const SELECT_REALM_ID = 'cgpanel:select';
const SELECT_STAGE_ROLE_ID = 'cgstagerole';
const BUTTON_PREFIX = 'cgpanel';
const MODAL_PREFIX = 'cgmodal';

async function assertPanelAdmin(
  interaction: ButtonInteraction | AnySelectMenuInteraction | ModalSubmitInteraction,
): Promise<boolean> {
  const member = (interaction.member as GuildMember | null) ?? null;
  if (await isBotAdmin(interaction.user.id, member)) {
    if(!(await prisma.guildConfig.findUnique({where:{id:1}}))?.realmSettings?.includes('"stages"'))return true;
    await interaction.reply({content:'Hãy chỉnh cảnh giới tại Dashboard → Tu vi & Role.',flags:MessageFlags.Ephemeral});
    return false;
  }
  await interaction.reply({
    content: 'Bạn không có quyền quản lý cảnh giới.',
    flags: MessageFlags.Ephemeral,
  });
  return false;
}

export async function buildRealmPanel(selectedRealmId?: number | null): Promise<{
  embeds: EmbedBuilder[];
  components: Array<
    | ActionRowBuilder<StringSelectMenuBuilder>
    | ActionRowBuilder<RoleSelectMenuBuilder>
    | ActionRowBuilder<ButtonBuilder>
  >;
}> {
  const { realms } = await getRealmsAndLadder();
  const ranges = getRealmLevelRanges(realms);
  const selected = selectedRealmId
    ? (realms.find((r) => r.id === selectedRealmId) ?? null)
    : null;

  const embed = new EmbedBuilder()
    .setColor(PANEL_COLOR)
    .setTitle('⚙️ Bảng Quản Lý Đại Cảnh Giới');

  if (realms.length === 0) {
    embed.setDescription(
      'Chưa có đại cảnh giới nào.\nBấm **Thêm cảnh giới** để tạo cảnh giới đầu tiên.',
    );
  } else if (!selected) {
    const lines = ranges.map(({ realm, minLevel, maxLevel }) => {
      const trib = realm.tribulationRequired ? ` • 🌩️${realm.tribulationBolts}` : '';
      const maxText = maxLevel === null ? '∞' : String(maxLevel);
      return `**#${realm.order} ${realm.name}** — Cấp \`${minLevel}–${maxText}\` (${(realm.stages ?? []).length} bậc)${trib}`;
    });
    embed
      .setDescription(
        `Tổng **${realms.length}** đại cảnh giới.\nChọn một cảnh giới bên dưới để xem và chỉnh sửa chi tiết.`,
      )
      .addFields({ name: 'Danh sách', value: truncate(lines.join('\n'), 1000) });
  } else {
    const range = ranges.find((r) => r.realm.id === selected.id);
    const stages = (selected.stages ?? [])
      .slice()
      .sort((a, b) => a.stageIndex - b.stageIndex);
    const maxText = range?.maxLevel === null || range?.maxLevel === undefined ? '∞' : String(range.maxLevel);

    embed
      .setDescription(`Đang chỉnh sửa: **#${selected.order} ${selected.name}**`)
      .addFields(
        {
          name: 'Thông tin chung',
          value: [
            `Khoảng cấp: \`${range?.minLevel ?? '?'}–${maxText}\``,
            `Role đại cảnh giới: ${selected.roleId ? `<@&${selected.roleId}>` : 'Chưa gắn'}`,
            `Hệ số tu vi: \`×${selected.xpMultiplier}\``,
          ].join('\n'),
          inline: true,
        },
        {
          name: 'Đột phá',
          value: [
            `Tỉ lệ cơ bản: \`${Math.round(selected.baseBreakthroughRate * 100)}%\``,
            `Chi phí: \`${formatNumber(selected.breakthroughCost)}\``,
            `Thiên kiếp: ${selected.tribulationRequired ? `Bắt buộc (🌩️ ${selected.tribulationBolts} đạo lôi)` : 'Không bắt buộc'}`,
          ].join('\n'),
          inline: true,
        },
        {
          name: `Tiểu cảnh giới (${stages.length})`,
          value: truncate(
            stages
              .map(
                (s) =>
                  `\`${s.startLevel}.\` ${s.name}${s.roleId ? ` — <@&${s.roleId}>` : ''}`,
              )
              .join('\n'),
            1000,
          ),
          inline: false,
        },
      );
  }

  const components: Array<
    | ActionRowBuilder<StringSelectMenuBuilder>
    | ActionRowBuilder<RoleSelectMenuBuilder>
    | ActionRowBuilder<ButtonBuilder>
  > = [];

  if (realms.length > 0) {
    const menu = new StringSelectMenuBuilder()
      .setCustomId(SELECT_REALM_ID)
      .setPlaceholder('Chọn đại cảnh giới để chỉnh sửa...')
      .addOptions(
        ranges.slice(0, 25).map(({ realm, minLevel, maxLevel }) => {
          const maxText = maxLevel === null ? '∞' : String(maxLevel);
          const stageCount = (realm.stages ?? []).length;
          return {
            label: truncate(`#${realm.order} ${realm.name}`, 100),
            description: truncate(`Cấp ${minLevel}–${maxText} • ${stageCount} tiểu cảnh`, 100),
            value: String(realm.id),
            default: selected?.id === realm.id,
          };
        }),
      );
    components.push(new ActionRowBuilder<StringSelectMenuBuilder>().addComponents(menu));
  }

  // Role picker for the selected realm's major role.
  if (selected) {
    components.push(
      new ActionRowBuilder<RoleSelectMenuBuilder>().addComponents(
        new RoleSelectMenuBuilder()
          .setCustomId(`${BUTTON_PREFIX}:role:${selected.id}`)
          .setPlaceholder('Gắn role đại cảnh giới (chọn để thay đổi)...')
          .setMinValues(0)
          .setMaxValues(1),
      ),
    );
  }

  const actionRow = new ActionRowBuilder<ButtonBuilder>().addComponents(
    new ButtonBuilder()
      .setCustomId(`${BUTTON_PREFIX}:add`)
      .setLabel('Thêm cảnh giới')
      .setEmoji('➕')
      .setStyle(ButtonStyle.Success),
    new ButtonBuilder()
      .setCustomId(`${BUTTON_PREFIX}:edit:${selected?.id ?? 0}`)
      .setLabel('Sửa')
      .setEmoji('✏️')
      .setStyle(ButtonStyle.Primary)
      .setDisabled(!selected),
    new ButtonBuilder()
      .setCustomId(`${BUTTON_PREFIX}:stages:${selected?.id ?? 0}`)
      .setLabel('Role tiểu cảnh')
      .setEmoji('🏷️')
      .setStyle(ButtonStyle.Secondary)
      .setDisabled(!selected),
    new ButtonBuilder()
      .setCustomId(`${BUTTON_PREFIX}:delete:${selected?.id ?? 0}`)
      .setLabel('Xóa')
      .setEmoji('🗑️')
      .setStyle(ButtonStyle.Danger)
      .setDisabled(!selected),
    new ButtonBuilder()
      .setCustomId(`${BUTTON_PREFIX}:refresh:${selected?.id ?? 0}`)
      .setLabel('Làm mới')
      .setEmoji('🔄')
      .setStyle(ButtonStyle.Secondary),
  );
  components.push(actionRow);

  return { embeds: [embed], components };
}

function buildRealmModal(
  realm: (Realm & { stages?: Array<{ stageIndex: number; name: string; startLevel: number }> }) | null,
): ModalBuilder {
  const isEdit = realm !== null;
  const modal = new ModalBuilder()
    .setCustomId(isEdit ? `${MODAL_PREFIX}:edit:${realm.id}` : `${MODAL_PREFIX}:add`)
    .setTitle(isEdit ? `Sửa: ${truncate(realm.name, 30)}` : 'Thêm đại cảnh giới');

  const nameInput = new TextInputBuilder()
    .setCustomId('name')
    .setLabel('Tên đại cảnh giới')
    .setStyle(TextInputStyle.Short)
    .setRequired(true)
    .setMaxLength(100)
    .setPlaceholder('Luyện Khí');

  const orderInput = new TextInputBuilder()
    .setCustomId('order')
    .setLabel('Thứ tự (1, 2, 3...)')
    .setStyle(TextInputStyle.Short)
    .setRequired(true)
    .setMaxLength(4)
    .setPlaceholder('1');

  const stagesInput = new TextInputBuilder()
    .setCustomId('stages')
    .setLabel('Tiểu cảnh giới: Tên:Cấp | Tên:Cấp | ...')
    .setStyle(TextInputStyle.Paragraph)
    .setRequired(true)
    .setMaxLength(1000)
    .setPlaceholder('Sơ Kỳ:1 | Trung Kỳ:4 | Hậu Kỳ:7 | Đại Viên Mãn:9');

  const progressionInput = new TextInputBuilder()
    .setCustomId('progression')
    .setLabel('Hệ số tu vi | Tỉ lệ đột phá | Chi phí')
    .setStyle(TextInputStyle.Short)
    .setRequired(false)
    .setMaxLength(60)
    .setPlaceholder('1 | 0.6 | 500');

  const tribulationInput = new TextInputBuilder()
    .setCustomId('tribulation')
    .setLabel('Thiên kiếp (co/khong) | Số đạo lôi')
    .setStyle(TextInputStyle.Short)
    .setRequired(false)
    .setMaxLength(30)
    .setPlaceholder('khong | 3');

  if (isEdit) {
    const stages = (realm.stages ?? []).slice().sort((a, b) => a.stageIndex - b.stageIndex);
    nameInput.setValue(realm.name);
    orderInput.setValue(String(realm.order));
    stagesInput.setValue(formatStagesField(stages));
    progressionInput.setValue(
      formatProgressionField(
        realm.xpMultiplier,
        realm.baseBreakthroughRate,
        realm.breakthroughCost,
      ),
    );
    tribulationInput.setValue(
      formatTribulationField(realm.tribulationRequired, realm.tribulationBolts),
    );
  }

  modal.addComponents(
    new ActionRowBuilder<TextInputBuilder>().addComponents(nameInput),
    new ActionRowBuilder<TextInputBuilder>().addComponents(orderInput),
    new ActionRowBuilder<TextInputBuilder>().addComponents(stagesInput),
    new ActionRowBuilder<TextInputBuilder>().addComponents(progressionInput),
    new ActionRowBuilder<TextInputBuilder>().addComponents(tribulationInput),
  );

  return modal;
}

function buildStageRoleComponents(
  realm: Realm & { stages: Array<{ stageIndex: number; name: string; startLevel: number }> },
): ActionRowBuilder<RoleSelectMenuBuilder>[] {
  // Discord allows at most 5 action rows per message.
  return realm.stages.slice(0, 5).map((stage) =>
    new ActionRowBuilder<RoleSelectMenuBuilder>().addComponents(
      new RoleSelectMenuBuilder()
        .setCustomId(`${SELECT_STAGE_ROLE_ID}:${realm.id}:${stage.stageIndex}`)
        .setPlaceholder(
          truncate(`${stage.startLevel}. ${stage.name} — chọn role (bỏ chọn để gỡ)`, 100),
        )
        .setMinValues(0)
        .setMaxValues(1),
    ),
  );
}

async function handlePanelSelect(interaction: AnySelectMenuInteraction): Promise<void> {
  if (!(await assertPanelAdmin(interaction))) return;

  // Realm picker (string select).
  if (interaction.customId === SELECT_REALM_ID && interaction.isStringSelectMenu()) {
    const realmId = Number.parseInt(interaction.values[0] ?? '', 10);
    const panel = await buildRealmPanel(Number.isInteger(realmId) ? realmId : null);
    await interaction.update(panel);
    return;
  }

  // Major realm role picker (role select).
  const parts = interaction.customId.split(':');
  if (parts[1] === 'role' && interaction.isRoleSelectMenu()) {
    const realmId = Number.parseInt(parts[2] ?? '', 10);
    const realm = await prisma.realm.findUnique({ where: { id: realmId } });
    if (!realm) {
      await interaction.reply({
        content: 'Cảnh giới này không còn tồn tại.',
        flags: MessageFlags.Ephemeral,
      });
      return;
    }

    const roleId = interaction.values[0] ?? null;
    await prisma.realm.update({ where: { id: realmId }, data: { roleId } });
    invalidateLadderCache();

    const panel = await buildRealmPanel(realmId);
    await interaction.update(panel);
    await interaction.followUp({
      content: roleId
        ? `✅ Đã gắn <@&${roleId}> cho **${realm.name}**.`
        : `🗑️ Đã gỡ role đại cảnh giới của **${realm.name}**.`,
      flags: MessageFlags.Ephemeral,
    });
  }
}

async function handleStageRoleSelect(interaction: AnySelectMenuInteraction): Promise<void> {
  if (!(await assertPanelAdmin(interaction))) return;
  if (!interaction.isRoleSelectMenu()) return;

  const parts = interaction.customId.split(':');
  const realmId = Number.parseInt(parts[1] ?? '', 10);
  const stageIndex = Number.parseInt(parts[2] ?? '', 10);
  if (!Number.isInteger(realmId) || !Number.isInteger(stageIndex)) return;

  const realm = await prisma.realm.findUnique({
    where: { id: realmId },
    include: { stages: true },
  });
  if (!realm) {
    await interaction.reply({
      content: 'Cảnh giới này không còn tồn tại.',
      flags: MessageFlags.Ephemeral,
    });
    return;
  }

  const stage = realm.stages.find((s) => s.stageIndex === stageIndex);
  if (!stage) {
    await interaction.reply({
      content: 'Tiểu cảnh giới này không còn tồn tại (danh sách đã thay đổi).',
      flags: MessageFlags.Ephemeral,
    });
    return;
  }

  const roleId = interaction.values[0] ?? null;

  if (roleId) {
    await prisma.realmStage.update({
      where: { id: stage.id },
      data: { roleId },
    });
  } else {
    await prisma.realmStage.update({
      where: { id: stage.id },
      data: { roleId: null },
    });
  }
  invalidateLadderCache();

  await interaction.reply({
    content: roleId
      ? `✅ Đã gắn <@&${roleId}> cho tiểu cảnh giới **${stage.name}** (cấp ${stage.startLevel}) của **${realm.name}**.`
      : `🗑️ Đã gỡ role tiểu cảnh giới **${stage.name}** của **${realm.name}**.`,
    flags: MessageFlags.Ephemeral,
  });
}

async function handlePanelButton(interaction: ButtonInteraction): Promise<void> {
  const parts = interaction.customId.split(':');
  const action = parts[1] ?? '';
  const realmId = Number.parseInt(parts[2] ?? '', 10);

  // Modals must be the very first response — show it before any slow work.
  if (action === 'add' || action === 'edit') {
    if (!(await assertPanelAdmin(interaction))) return;

    if (action === 'add') {
      await interaction.showModal(buildRealmModal(null));
      return;
    }

    const realm = Number.isInteger(realmId)
      ? await prisma.realm.findUnique({ where: { id: realmId }, include: { stages: true } })
      : null;
    if (!realm) {
      await interaction.reply({
        content: 'Hãy chọn một đại cảnh giới hợp lệ trước khi sửa.',
        flags: MessageFlags.Ephemeral,
      });
      return;
    }
    await interaction.showModal(buildRealmModal(realm));
    return;
  }

  if (!(await assertPanelAdmin(interaction))) return;

  if (action === 'refresh') {
    const panel = await buildRealmPanel(Number.isInteger(realmId) && realmId > 0 ? realmId : null);
    await interaction.update(panel);
    return;
  }

  if (action === 'stages') {
    const realm = Number.isInteger(realmId)
      ? await prisma.realm.findUnique({ where: { id: realmId }, include: { stages: { orderBy: { stageIndex: 'asc' } } } })
      : null;
    if (!realm) {
      await interaction.reply({
        content: 'Hãy chọn một đại cảnh giới hợp lệ trước.',
        flags: MessageFlags.Ephemeral,
      });
      return;
    }

    const note =
      realm.stages.length > 5
        ? `\n\n*Lưu ý: Discord chỉ cho phép 5 ô chọn mỗi tin nhắn. Hiển thị 5 tiểu cảnh đầu; dùng \`/canhgioi role-tieucanh\` cho các bậc còn lại.*`
        : '';

    await interaction.reply({
      embeds: [
        new EmbedBuilder()
          .setColor(PANEL_COLOR)
          .setTitle(`🏷️ Role tiểu cảnh giới — ${realm.name}`)
          .setDescription(
            `Chọn role cho từng tiểu cảnh giới (bỏ chọn để gỡ role).${note}`,
          )
          .addFields({
            name: 'Các bậc',
            value: truncate(
              realm.stages
                .map((s) => `\`${s.startLevel}.\` ${s.name}`)
                .join('\n'),
              1000,
            ),
          }),
      ],
      components: buildStageRoleComponents(realm),
      flags: MessageFlags.Ephemeral,
    });
    return;
  }

  if (action === 'delete') {
    const realm = Number.isInteger(realmId)
      ? await prisma.realm.findUnique({ where: { id: realmId } })
      : null;
    if (!realm) {
      await interaction.reply({
        content: 'Hãy chọn một đại cảnh giới hợp lệ trước khi xóa.',
        flags: MessageFlags.Ephemeral,
      });
      return;
    }

    await interaction.reply({
      content: `⚠️ Xác nhận xóa vĩnh viễn đại cảnh giới **#${realm.order} ${realm.name}**?\nThao tác này cũng xóa toàn bộ tiểu cảnh giới và role đã gắn.`,
      components: [
        new ActionRowBuilder<ButtonBuilder>().addComponents(
          new ButtonBuilder()
            .setCustomId(`${BUTTON_PREFIX}:confirmdelete:${realm.id}`)
            .setLabel('Xác nhận xóa')
            .setEmoji('🗑️')
            .setStyle(ButtonStyle.Danger),
        ),
      ],
      flags: MessageFlags.Ephemeral,
    });
    return;
  }

  if (action === 'confirmdelete') {
    const realm = Number.isInteger(realmId)
      ? await prisma.realm.findUnique({ where: { id: realmId } })
      : null;
    if (!realm) {
      await interaction.update({
        content: 'Cảnh giới này đã bị xóa trước đó.',
        components: [],
      });
      return;
    }

    await prisma.realm.delete({ where: { id: realm.id } });
    invalidateLadderCache();
    await interaction.update({
      content: `🗑️ Đã xóa đại cảnh giới **#${realm.order} ${realm.name}**.\nDùng nút **Làm mới** trên bảng quản lý để cập nhật danh sách.`,
      components: [],
    });
  }
}

async function handleRealmModal(interaction: ModalSubmitInteraction): Promise<void> {
  if (!(await assertPanelAdmin(interaction))) return;

  const parts = interaction.customId.split(':');
  const mode = parts[1] ?? '';
  const realmId = Number.parseInt(parts[2] ?? '', 10);

  const existing =
    mode === 'edit' && Number.isInteger(realmId)
      ? await prisma.realm.findUnique({
          where: { id: realmId },
          include: { stages: { orderBy: { stageIndex: 'asc' } } },
        })
      : null;

  if (mode === 'edit' && !existing) {
    await interaction.reply({
      content: 'Cảnh giới này không còn tồn tại.',
      flags: MessageFlags.Ephemeral,
    });
    return;
  }

  const parsed = parseRealmForm({
    name: interaction.fields.getTextInputValue('name'),
    order: interaction.fields.getTextInputValue('order'),
    stages: interaction.fields.getTextInputValue('stages'),
    progression: interaction.fields.getTextInputValue('progression'),
    tribulation: interaction.fields.getTextInputValue('tribulation'),
  });

  if (!parsed.ok) {
    await interaction.reply({
      content: `❌ Dữ liệu chưa hợp lệ:\n${parsed.errors.map((e) => `• ${e}`).join('\n')}`,
      flags: MessageFlags.Ephemeral,
    });
    return;
  }

  const values = parsed.values;

  // Enforce unique name and order across realms.
  const conflict = await prisma.realm.findFirst({
    where: {
      OR: [{ name: values.name }, { order: values.order }],
      ...(existing ? { NOT: { id: existing.id } } : {}),
    },
  });
  if (conflict) {
    await interaction.reply({
      content: `❌ Đã tồn tại cảnh giới **${conflict.name}** dùng tên \`${values.name}\` hoặc thứ tự \`${values.order}\`.`,
      flags: MessageFlags.Ephemeral,
    });
    return;
  }

  // Enforce globally unique start levels across all realms.
  const ownStages = existing?.stages ?? [];
  const foreignStartLevels = await prisma.realmStage.findMany({
    where: existing ? { realm: { NOT: { id: existing.id } } } : {},
    select: { startLevel: true, realm: { select: { name: true } } },
  });
  const foreignMap = new Map(foreignStartLevels.map((s) => [s.startLevel, s.realm.name]));
  for (const stage of values.stages) {
    const clash = foreignMap.get(stage.startLevel);
    if (clash) {
      await interaction.reply({
        content: `❌ Cấp \`${stage.startLevel}\` đã thuộc tiểu cảnh giới của cảnh giới **${clash}**. Mỗi cấp chỉ có thể thuộc một tiểu cảnh giới.`,
        flags: MessageFlags.Ephemeral,
      });
      return;
    }
  }
  void ownStages;

  if (existing) {
    await prisma.$transaction(async (tx) => {
      await tx.realm.update({
        where: { id: existing.id },
        data: {
          name: values.name,
          order: values.order,
          xpMultiplier: values.xpMultiplier,
          baseBreakthroughRate: values.baseBreakthroughRate,
          breakthroughCost: values.breakthroughCost,
          tribulationRequired: values.tribulationRequired,
          tribulationBolts: values.tribulationBolts,
        },
      });

      // Replace the stage list wholesale, preserving stage role IDs where the
      // stage index still exists.
      const previousRoles = new Map(
        existing.stages
          .filter((s) => s.roleId)
          .map((s) => [s.stageIndex, s.roleId as string]),
      );

      await tx.realmStage.deleteMany({ where: { realmId: existing.id } });
      await tx.realmStage.createMany({
        data: values.stages.map((s) => ({
          realmId: existing.id,
          stageIndex: s.stageIndex,
          name: s.name,
          startLevel: s.startLevel,
          roleId: previousRoles.get(s.stageIndex) ?? null,
        })),
      });
    });
    invalidateLadderCache();

    await interaction.reply({
      content: `✅ Đã cập nhật **#${values.order} ${values.name}** (${values.stages.length} tiểu cảnh giới).\nBấm **Làm mới** trên bảng quản lý để xem thay đổi.`,
      flags: MessageFlags.Ephemeral,
    });
    return;
  }

  const created = await prisma.realm.create({
    data: {
      name: values.name,
      order: values.order,
      xpMultiplier: values.xpMultiplier,
      baseBreakthroughRate: values.baseBreakthroughRate,
      breakthroughCost: values.breakthroughCost,
      tribulationRequired: values.tribulationRequired,
      tribulationBolts: values.tribulationBolts,
      stages: {
        create: values.stages.map((s) => ({
          stageIndex: s.stageIndex,
          name: s.name,
          startLevel: s.startLevel,
        })),
      },
    },
  });
  invalidateLadderCache();

  await interaction.reply({
    content: `✅ Đã thêm đại cảnh giới **#${created.order} ${created.name}** (${values.stages.length} tiểu cảnh giới).\nBấm **Làm mới** trên bảng quản lý để xem danh sách mới.`,
    flags: MessageFlags.Ephemeral,
  });
}

export function registerRealmPanelComponents(): void {
  componentRouter.registerSelect('cgpanel', handlePanelSelect);
  componentRouter.registerSelect(SELECT_STAGE_ROLE_ID, handleStageRoleSelect);
  componentRouter.registerButton(BUTTON_PREFIX, handlePanelButton);
  componentRouter.registerModal(MODAL_PREFIX, handleRealmModal);
}
