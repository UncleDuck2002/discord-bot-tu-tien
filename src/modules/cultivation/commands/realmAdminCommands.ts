import { ChannelType, EmbedBuilder } from 'discord.js';
import { defineCommand } from '../../../core/command.js';
import { getGuildConfig } from '../../../db/configService.js';
import { prisma } from '../../../db/prisma.js';
import { formatNumber } from '../../../utils/format.js';
import {
  adminSetLevel,
  adminSetXp,
  getOrCreateCultivator,
  getRealmsAndLadder,
  invalidateLadderCache,
} from '../cultivationService.js';
import { describeLevel, getRealmLevelRanges, parseSubStageNames } from '../ladder.js';
import { buildRealmPanel } from './realmPanel.js';
import { buildNotificationPanel } from './notificationPanel.js';
import {
  describeXpCurve,
  resolveXpCurve,
  XP_CURVE_PRESET_LABELS,
  type XpCurvePresetName,
} from '../xpCurve.js';

export const canhGioiCommand = defineCommand({
  name: 'canhgioi',
  description: 'Quản lý danh sách đại cảnh giới và role tương ứng',
  category: 'adminCultivation',
  adminOnly: true,
  subcommands: [
    {
      name: 'panel',
      description: 'Mở bảng quản lý cảnh giới bằng nút bấm và biểu mẫu',
    },
    {
      name: 'thongbao',
      description: 'Mở bảng cài đặt thông báo cảnh giới và tu vi',
    },
    {
      name: 'them',
      description: 'Thêm một đại cảnh giới mới',
      options: [
        { name: 'ten', description: 'Tên đại cảnh giới (vd: Luyện Khí)', type: 'string', required: true },
        { name: 'thu_tu', description: 'Thứ tự tăng dần (1, 2, 3...)', type: 'integer', required: true, minValue: 1 },
        { name: 'role', description: 'Role Discord đại diện cho đại cảnh giới', type: 'role' },
        { name: 'so_tieu_canh', description: 'Số tiểu cảnh giới (mặc định 4)', type: 'integer', minValue: 1, maxValue: 20 },
        { name: 'ten_tieu_canh', description: 'Tên tiểu cảnh giới phân cách bằng |', type: 'string' },
        { name: 'he_so_tuvi', description: 'Hệ số tu vi cần (mặc định 1)', type: 'number', minValue: 0.1, maxValue: 100 },
        { name: 'ti_le', description: 'Tỉ lệ đột phá cơ bản (0.05-0.95)', type: 'number', minValue: 0.05, maxValue: 0.95 },
        { name: 'chi_phi', description: 'Chi phí linh thạch khi đột phá vào cảnh giới này', type: 'integer', minValue: 0 },
        { name: 'thien_kiep', description: 'Bắt buộc vượt thiên kiếp?', type: 'boolean' },
        { name: 'so_dao_loi', description: 'Số đạo lôi khi thiên kiếp (3-9)', type: 'integer', minValue: 3, maxValue: 9 },
      ],
    },
    {
      name: 'sua',
      description: 'Chỉnh sửa thông tin một đại cảnh giới',
      options: [
        { name: 'ten', description: 'Tên đại cảnh giới hiện tại', type: 'string', required: true },
        { name: 'ten_moi', description: 'Tên mới', type: 'string' },
        { name: 'thu_tu', description: 'Thứ tự mới', type: 'integer', minValue: 1 },
        { name: 'role', description: 'Role Discord đại diện', type: 'role' },
        { name: 'so_tieu_canh', description: 'Số tiểu cảnh giới', type: 'integer', minValue: 1, maxValue: 20 },
        { name: 'ten_tieu_canh', description: 'Tên tiểu cảnh giới phân cách bằng |', type: 'string' },
        { name: 'he_so_tuvi', description: 'Hệ số tu vi cần', type: 'number', minValue: 0.1, maxValue: 100 },
        { name: 'ti_le', description: 'Tỉ lệ đột phá cơ bản (0.05-0.95)', type: 'number', minValue: 0.05, maxValue: 0.95 },
        { name: 'chi_phi', description: 'Chi phí linh thạch đột phá', type: 'integer', minValue: 0 },
        { name: 'thien_kiep', description: 'Bắt buộc vượt thiên kiếp?', type: 'boolean' },
        { name: 'so_dao_loi', description: 'Số đạo lôi (3-9)', type: 'integer', minValue: 3, maxValue: 9 },
      ],
    },
    {
      name: 'xoa',
      description: 'Xóa một đại cảnh giới theo tên',
      options: [
        { name: 'ten', description: 'Tên đại cảnh giới cần xóa', type: 'string', required: true },
      ],
    },
    {
      name: 'danhsach',
      description: 'Xem toàn bộ đại cảnh giới và khoảng level',
    },
    {
      name: 'role-tieucanh',
      description: 'Gắn hoặc gỡ role cho một tiểu cảnh giới cụ thể',
      options: [
        { name: 'ten', description: 'Tên đại cảnh giới', type: 'string', required: true },
        { name: 'tieu_canh', description: 'Số thứ tự tiểu cảnh giới (bắt đầu từ 1)', type: 'integer', required: true, minValue: 1 },
        { name: 'role', description: 'Role Discord (để trống để gỡ)', type: 'role' },
      ],
    },
  ],
  async execute(ctx) {
    const sub = ctx.options.getSubcommand(true);

    if (sub === 'panel') {
      if (!ctx.interaction) {
        await ctx.reply({
          content:
            'Bảng quản lý dùng biểu mẫu (modal) nên chỉ hoạt động với slash command. Hãy dùng `/canhgioi panel`.',
          ephemeral: true,
        });
        return;
      }
      const panel = await buildRealmPanel(null);
      await ctx.reply({ ...panel, ephemeral: true });
      return;
    }

    if (sub === 'thongbao') {
      if (!ctx.interaction) {
        await ctx.reply({
          content:
            'Bảng cài đặt thông báo dùng nút bấm nên chỉ hoạt động với slash command. Hãy dùng `/canhgioi thongbao`.',
          ephemeral: true,
        });
        return;
      }
      const cfg = await getGuildConfig();
      await ctx.reply({ ...buildNotificationPanel(cfg), ephemeral: true });
      return;
    }

    if (sub === 'danhsach') {
      const { realms } = await getRealmsAndLadder();
      if (realms.length === 0) {
        await ctx.reply({
          content: 'Chưa có đại cảnh giới nào được tạo. Dùng `/canhgioi them` để bắt đầu thiết lập!',
          ephemeral: true,
        });
        return;
      }

      const ranges = getRealmLevelRanges(realms);
      const lines = ranges.map(({ realm, minLevel, maxLevel }) => {
        const names = parseSubStageNames(realm.subStageCount, realm.subStageNames);
        const roleText = realm.roleId ? `<@&${realm.roleId}>` : 'Không có';
        const trib = realm.tribulationRequired ? ` • 🌩️ ${realm.tribulationBolts} đạo lôi` : '';
        return [
          `**#${realm.order} ${realm.name}** — Cấp \`${minLevel}–${maxLevel}\` (${realm.subStageCount} bậc)`,
          `↳ Role: ${roleText} • Hệ số tu vi: \`×${realm.xpMultiplier}\` • Tỉ lệ đột phá: \`${Math.round(realm.baseBreakthroughRate * 100)}%\` • Chi phí: \`${formatNumber(realm.breakthroughCost)}\`${trib}`,
          `↳ Tiểu cảnh: ${names.join(' → ')}`,
        ].join('\n');
      });

      const embed = new EmbedBuilder()
        .setColor(0x14b8a6)
        .setTitle('Danh sách Đại Cảnh Giới')
        .setDescription(lines.join('\n\n'));

      await ctx.reply({ embeds: [embed], ephemeral: true });
      return;
    }

    if (sub === 'them') {
      const name = (ctx.options.getString('ten', true) ?? '').trim();
      const order = ctx.options.getInteger('thu_tu', true) ?? 1;
      const role = ctx.options.getRole('role', false);
      const subStageCount = ctx.options.getInteger('so_tieu_canh', false) ?? 4;
      const rawStageNames = ctx.options.getString('ten_tieu_canh', false);
      const xpMultiplier = ctx.options.getNumber('he_so_tuvi', false) ?? 1;
      const baseBreakthroughRate = ctx.options.getNumber('ti_le', false) ?? 0.6;
      const breakthroughCost = ctx.options.getInteger('chi_phi', false) ?? 0;
      const tribulationRequired = ctx.options.getBoolean('thien_kiep', false) ?? false;
      const tribulationBolts = ctx.options.getInteger('so_dao_loi', false) ?? 3;

      const conflict = await prisma.realm.findFirst({
        where: { OR: [{ name }, { order }] },
      });
      if (conflict) {
        await ctx.reply({
          content: `Đã tồn tại cảnh giới có tên \`${name}\` hoặc thứ tự \`${order}\`.`,
          ephemeral: true,
        });
        return;
      }

      let subStageNames: string | null = null;
      if (rawStageNames) {
        const list = rawStageNames
          .split('|')
          .map((s) => s.trim())
          .filter(Boolean);
        if (list.length !== subStageCount) {
          await ctx.reply({
            content: `Số tên tiểu cảnh giới (${list.length}) phải khớp \`so_tieu_canh\` (${subStageCount}).`,
            ephemeral: true,
          });
          return;
        }
        subStageNames = JSON.stringify(list);
      }

      await prisma.realm.create({
        data: {
          name,
          order,
          roleId: role?.id ?? null,
          subStageCount,
          subStageNames,
          xpMultiplier,
          baseBreakthroughRate,
          breakthroughCost,
          tribulationRequired,
          tribulationBolts,
        },
      });
      invalidateLadderCache();
      await ctx.reply({
        content: `Đã thêm đại cảnh giới **${name}** (thứ tự #${order}, ${subStageCount} tiểu cảnh giới).`,
        ephemeral: true,
      });
      return;
    }

    if (sub === 'sua') {
      const name = (ctx.options.getString('ten', true) ?? '').trim();
      const existing = await prisma.realm.findUnique({ where: { name } });
      if (!existing) {
        await ctx.reply({ content: `Không tìm thấy cảnh giới \`${name}\`.`, ephemeral: true });
        return;
      }

      const newName = ctx.options.getString('ten_moi', false)?.trim();
      const order = ctx.options.getInteger('thu_tu', false);
      const role = ctx.options.getRole('role', false);
      const subStageCount = ctx.options.getInteger('so_tieu_canh', false);
      const rawStageNames = ctx.options.getString('ten_tieu_canh', false);
      const xpMultiplier = ctx.options.getNumber('he_so_tuvi', false);
      const baseBreakthroughRate = ctx.options.getNumber('ti_le', false);
      const breakthroughCost = ctx.options.getInteger('chi_phi', false);
      const tribulationRequired = ctx.options.getBoolean('thien_kiep', false);
      const tribulationBolts = ctx.options.getInteger('so_dao_loi', false);

      const finalCount = subStageCount ?? existing.subStageCount;
      let subStageNames: string | null | undefined;
      if (rawStageNames !== null) {
        const list = rawStageNames
          .split('|')
          .map((s) => s.trim())
          .filter(Boolean);
        if (list.length !== finalCount) {
          await ctx.reply({
            content: `Số tên tiểu cảnh giới (${list.length}) phải khớp số tiểu cảnh (${finalCount}).`,
            ephemeral: true,
          });
          return;
        }
        subStageNames = JSON.stringify(list);
      }

      await prisma.realm.update({
        where: { id: existing.id },
        data: {
          ...(newName ? { name: newName } : {}),
          ...(order !== null ? { order } : {}),
          ...(role ? { roleId: role.id } : {}),
          ...(subStageCount !== null ? { subStageCount } : {}),
          ...(subStageNames !== undefined ? { subStageNames } : {}),
          ...(xpMultiplier !== null ? { xpMultiplier } : {}),
          ...(baseBreakthroughRate !== null ? { baseBreakthroughRate } : {}),
          ...(breakthroughCost !== null ? { breakthroughCost } : {}),
          ...(tribulationRequired !== null ? { tribulationRequired } : {}),
          ...(tribulationBolts !== null ? { tribulationBolts } : {}),
        },
      });
      invalidateLadderCache();
      await ctx.reply({
        content: `Đã cập nhật đại cảnh giới **${newName ?? name}**.`,
        ephemeral: true,
      });
      return;
    }

    if (sub === 'xoa') {
      const name = (ctx.options.getString('ten', true) ?? '').trim();
      const existing = await prisma.realm.findUnique({ where: { name } });
      if (!existing) {
        await ctx.reply({ content: `Không tìm thấy cảnh giới \`${name}\`.`, ephemeral: true });
        return;
      }
      await prisma.realm.delete({ where: { id: existing.id } });
      invalidateLadderCache();
      await ctx.reply({ content: `Đã xóa đại cảnh giới **${name}**.`, ephemeral: true });
      return;
    }

    if (sub === 'role-tieucanh') {
      const name = (ctx.options.getString('ten', true) ?? '').trim();
      const stageOneBased = ctx.options.getInteger('tieu_canh', true) ?? 1;
      const role = ctx.options.getRole('role', false);

      const realm = await prisma.realm.findUnique({ where: { name } });
      if (!realm) {
        await ctx.reply({ content: `Không tìm thấy cảnh giới \`${name}\`.`, ephemeral: true });
        return;
      }
      if (stageOneBased < 1 || stageOneBased > realm.subStageCount) {
        await ctx.reply({
          content: `Tiểu cảnh giới phải nằm trong khoảng **1–${realm.subStageCount}**.`,
          ephemeral: true,
        });
        return;
      }

      const stageIndex = stageOneBased - 1;
      if (!role) {
        await prisma.realmStageRole.deleteMany({ where: { realmId: realm.id, stageIndex } });
        invalidateLadderCache();
        await ctx.reply({
          content: `Đã gỡ role tiểu cảnh giới ${stageOneBased} của **${realm.name}**.`,
          ephemeral: true,
        });
        return;
      }

      await prisma.realmStageRole.upsert({
        where: { realmId_stageIndex: { realmId: realm.id, stageIndex } },
        create: { realmId: realm.id, stageIndex, roleId: role.id },
        update: { roleId: role.id },
      });
      invalidateLadderCache();
      await ctx.reply({
        content: `Đã gắn <@&${role.id}> cho tiểu cảnh giới ${stageOneBased} của **${realm.name}**.`,
        ephemeral: true,
      });
    }
  },
});

export const quanLyTuViCommand = defineCommand({
  name: 'quanlytuvi',
  description: 'Quản trị tu vi, loại trừ và hệ số nhân theo kênh/role',
  category: 'adminCultivation',
  adminOnly: true,
  subcommands: [
    {
      name: 'set',
      description: 'Đặt tổng tu vi cho thành viên',
      options: [
        { name: 'user', description: 'Thành viên', type: 'user', required: true },
        { name: 'amount', description: 'Tổng tu vi mới', type: 'integer', required: true, minValue: 0 },
      ],
    },
    {
      name: 'add',
      description: 'Cộng tu vi cho thành viên',
      options: [
        { name: 'user', description: 'Thành viên', type: 'user', required: true },
        { name: 'amount', description: 'Lượng tu vi cộng', type: 'integer', required: true, minValue: 1 },
      ],
    },
    {
      name: 'remove',
      description: 'Trừ tu vi của thành viên',
      options: [
        { name: 'user', description: 'Thành viên', type: 'user', required: true },
        { name: 'amount', description: 'Lượng tu vi trừ', type: 'integer', required: true, minValue: 1 },
      ],
    },
    {
      name: 'reset',
      description: 'Đặt lại toàn bộ tu vi và cảnh giới về 0',
      options: [{ name: 'user', description: 'Thành viên', type: 'user', required: true }],
    },
    {
      name: 'setlevel',
      description: 'Đặt cấp độ (level) trực tiếp và đồng bộ role',
      options: [
        { name: 'user', description: 'Thành viên', type: 'user', required: true },
        { name: 'level', description: 'Cấp độ mới', type: 'integer', required: true, minValue: 0 },
      ],
    },
    {
      name: 'loaitru-kenh',
      description: 'Loại trừ một kênh khỏi việc nhận tu vi',
      options: [
        {
          name: 'channel',
          description: 'Kênh cần loại trừ',
          type: 'channel',
          required: true,
          channelTypes: [ChannelType.GuildText, ChannelType.GuildVoice, ChannelType.GuildCategory],
        },
      ],
    },
    {
      name: 'boloaitru-kenh',
      description: 'Bỏ loại trừ một kênh',
      options: [
        {
          name: 'channel',
          description: 'Kênh cần bỏ loại trừ',
          type: 'channel',
          required: true,
          channelTypes: [ChannelType.GuildText, ChannelType.GuildVoice, ChannelType.GuildCategory],
        },
      ],
    },
    {
      name: 'loaitru-role',
      description: 'Loại trừ một role khỏi việc nhận tu vi',
      options: [{ name: 'role', description: 'Role cần loại trừ', type: 'role', required: true }],
    },
    {
      name: 'boloaitru-role',
      description: 'Bỏ loại trừ một role',
      options: [{ name: 'role', description: 'Role cần bỏ loại trừ', type: 'role', required: true }],
    },
    {
      name: 'heso-kenh',
      description: 'Đặt hệ số nhân tu vi cho kênh (đặt 1 để xóa)',
      options: [
        {
          name: 'channel',
          description: 'Kênh áp dụng',
          type: 'channel',
          required: true,
          channelTypes: [ChannelType.GuildText, ChannelType.GuildVoice, ChannelType.GuildCategory],
        },
        { name: 'value', description: 'Hệ số nhân (0.1 - 10, đặt 1 để xóa)', type: 'number', required: true, minValue: 0.1, maxValue: 10 },
      ],
    },
    {
      name: 'heso-role',
      description: 'Đặt hệ số nhân tu vi cho role (đặt 1 để xóa)',
      options: [
        { name: 'role', description: 'Role áp dụng', type: 'role', required: true },
        { name: 'value', description: 'Hệ số nhân (0.1 - 10, đặt 1 để xóa)', type: 'number', required: true, minValue: 0.1, maxValue: 10 },
      ],
    },
    {
      name: 'danhsach',
      description: 'Xem danh sách loại trừ và hệ số nhân tu vi',
    },
    {
      name: 'resetall',
      description: 'Đặt lại tu vi và cảnh giới của TOÀN BỘ thành viên về 0',
      options: [
        {
          name: 'xacnhan',
          description: 'Gõ chính xác XAC NHAN RESET để xác nhận hành động không thể hoàn tác',
          type: 'string',
          required: true,
        },
      ],
    },
  ],
  async execute(ctx) {
    const sub = ctx.options.getSubcommand(true);

    if (sub === 'set' || sub === 'add' || sub === 'remove' || sub === 'reset' || sub === 'setlevel') {
      const target = ctx.options.getUser('user', true);
      if (!target) return;
      const member = ctx.guild
        ? await ctx.guild.members.fetch(target.id).catch(() => null)
        : null;
      const { ladder } = await getRealmsAndLadder();

      if (sub === 'setlevel') {
        const level = ctx.options.getInteger('level', true) ?? 0;
        const res = await adminSetLevel(target.id, level, member);
        await ctx.reply({
          content: `Đã đặt <@${target.id}> thành **${describeLevel(res.level, ladder)}** (Cấp ${res.level}, ${formatNumber(res.xp)} tu vi).`,
          ephemeral: true,
        });
        return;
      }

      const current = await getOrCreateCultivator(target.id);
      let nextXp = 0;
      if (sub === 'set') nextXp = ctx.options.getInteger('amount', true) ?? 0;
      if (sub === 'add') nextXp = current.cultivationXp + (ctx.options.getInteger('amount', true) ?? 0);
      if (sub === 'remove') nextXp = Math.max(0, current.cultivationXp - (ctx.options.getInteger('amount', true) ?? 0));
      if (sub === 'reset') nextXp = 0;

      const res = await adminSetXp(target.id, nextXp, member);
      await ctx.reply({
        content: `Đã cập nhật <@${target.id}>: **${describeLevel(res.level, ladder)}** (Cấp ${res.level}, ${formatNumber(res.xp)} tu vi).`,
        ephemeral: true,
      });
      return;
    }

    if (sub === 'loaitru-kenh' || sub === 'boloaitru-kenh') {
      const ch = ctx.options.getChannel('channel', true);
      if (!ch) return;
      if (sub === 'loaitru-kenh') {
        await prisma.xpExclusion.upsert({
          where: { targetId_type: { targetId: ch.id, type: 'CHANNEL' } },
          create: { targetId: ch.id, type: 'CHANNEL' },
          update: {},
        });
        await ctx.reply({ content: `Đã loại trừ <#${ch.id}> khỏi nhận tu vi.`, ephemeral: true });
      } else {
        await prisma.xpExclusion.deleteMany({ where: { targetId: ch.id, type: 'CHANNEL' } });
        await ctx.reply({ content: `Đã bỏ loại trừ <#${ch.id}>.`, ephemeral: true });
      }
      return;
    }

    if (sub === 'loaitru-role' || sub === 'boloaitru-role') {
      const role = ctx.options.getRole('role', true);
      if (!role) return;
      if (sub === 'loaitru-role') {
        await prisma.xpExclusion.upsert({
          where: { targetId_type: { targetId: role.id, type: 'ROLE' } },
          create: { targetId: role.id, type: 'ROLE' },
          update: {},
        });
        await ctx.reply({ content: `Đã loại trừ <@&${role.id}> khỏi nhận tu vi.`, ephemeral: true });
      } else {
        await prisma.xpExclusion.deleteMany({ where: { targetId: role.id, type: 'ROLE' } });
        await ctx.reply({ content: `Đã bỏ loại trừ <@&${role.id}>.`, ephemeral: true });
      }
      return;
    }

    if (sub === 'heso-kenh' || sub === 'heso-role') {
      const isChannel = sub === 'heso-kenh';
      const targetId = isChannel
        ? ctx.options.getChannel('channel', true)?.id
        : ctx.options.getRole('role', true)?.id;
      const value = ctx.options.getNumber('value', true);
      if (!targetId || value === null) return;

      const type = isChannel ? 'CHANNEL' : 'ROLE';
      const mention = isChannel ? `<#${targetId}>` : `<@&${targetId}>`;

      if (Math.abs(value - 1) < 1e-6) {
        await prisma.xpMultiplier.deleteMany({ where: { targetId, type } });
        await ctx.reply({ content: `Đã xóa hệ số nhân tu vi của ${mention}.`, ephemeral: true });
        return;
      }

      await prisma.xpMultiplier.upsert({
        where: { targetId_type: { targetId, type } },
        create: { targetId, type, multiplier: value },
        update: { multiplier: value },
      });
      await ctx.reply({
        content: `Đã đặt hệ số nhân tu vi cho ${mention}: **×${value}**.`,
        ephemeral: true,
      });
      return;
    }

    if (sub === 'danhsach') {
      const [cfg, exclusions, multipliers] = await Promise.all([
        getGuildConfig(),
        prisma.xpExclusion.findMany(),
        prisma.xpMultiplier.findMany(),
      ]);

      const exCh = exclusions.filter((e) => e.type === 'CHANNEL').map((e) => `<#${e.targetId}>`);
      const exRole = exclusions.filter((e) => e.type === 'ROLE').map((e) => `<@&${e.targetId}>`);
      const mulCh = multipliers
        .filter((m) => m.type === 'CHANNEL')
        .map((m) => `<#${m.targetId}>: **×${m.multiplier}**`);
      const mulRole = multipliers
        .filter((m) => m.type === 'ROLE')
        .map((m) => `<@&${m.targetId}>: **×${m.multiplier}**`);

      const embed = new EmbedBuilder()
        .setColor(0x14b8a6)
        .setTitle('Cấu hình loại trừ & hệ số nhân tu vi')
        .addFields(
          {
            name: 'Đường cong tu vi',
            value: `**${XP_CURVE_PRESET_LABELS[(cfg.xpCurvePreset as XpCurvePresetName) ?? 'lurkr'] ?? cfg.xpCurvePreset}** — \`${describeXpCurve(resolveXpCurve(cfg.xpCurvePreset))}\``,
            inline: false,
          },
          {
            name: 'Chế độ kết hợp hệ số',
            value: cfg.xpMultiplierMode === 'stack' ? 'Cộng dồn (`stack`)' : 'Cao nhất (`highest`)',
            inline: false,
          },
          { name: 'Kênh loại trừ', value: exCh.join(', ') || 'Không có', inline: true },
          { name: 'Role loại trừ', value: exRole.join(', ') || 'Không có', inline: true },
          { name: 'Hệ số kênh', value: mulCh.join('\n') || 'Không có', inline: false },
          { name: 'Hệ số role', value: mulRole.join('\n') || 'Không có', inline: false },
        );

      await ctx.reply({ embeds: [embed], ephemeral: true });
      return;
    }

    if (sub === 'resetall') {
      const confirmation = (ctx.options.getString('xacnhan', true) ?? '').trim();
      if (confirmation !== 'XAC NHAN RESET') {
        await ctx.reply({
          content:
            'Hành động bị hủy. Để đặt lại tu vi của **toàn bộ** thành viên, hãy gõ chính xác `XAC NHAN RESET` vào tham số `xacnhan`.',
          ephemeral: true,
        });
        return;
      }

      const result = await prisma.cultivator.updateMany({
        data: {
          cultivationXp: 0,
          level: 0,
          breakthroughPity: 0,
          injuredUntil: null,
        },
      });

      await ctx.reply({
        content: `♻️ Đã đặt lại tu vi và cảnh giới của **${result.count}** đạo hữu về 0.\n*Lưu ý: role cảnh giới cũ sẽ được đồng bộ lại khi mỗi người nhận tu vi lần tới, hoặc dùng \`/quanlytuvi setlevel <user> 0\` để gỡ ngay.*`,
        ephemeral: true,
      });
    }
  },
});
