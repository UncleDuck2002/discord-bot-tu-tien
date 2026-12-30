import { EmbedBuilder } from 'discord.js';
import { defineCommand } from '../../../core/command.js';
import { sendPaginatedEmbed } from '../../../core/pagination.js';
import { getGuildConfig } from '../../../db/configService.js';
import { prisma } from '../../../db/prisma.js';
import { formatMoney, formatNumber } from '../../../utils/format.js';
import { formatTimestamp } from '../../../utils/time.js';
import { adminGiveMoney, adminResetWallet, adminTakeMoney } from '../economyService.js';

export const quanLyShopCommand = defineCommand({
  name: 'quanlyshop',
  description: 'Quản lý vật phẩm bày bán trong Tàng Bảo Các',
  category: 'adminEconomy',
  adminOnly: true,
  subcommands: [
    {
      name: 'them-role',
      description: 'Thêm vật phẩm danh hiệu (role)',
      options: [
        { name: 'ten', description: 'Tên vật phẩm', type: 'string', required: true },
        { name: 'gia', description: 'Giá bán (linh thạch)', type: 'integer', required: true, minValue: 1 },
        { name: 'role', description: 'Role Discord', type: 'role', required: true },
        { name: 'mota', description: 'Mô tả vật phẩm', type: 'string', required: true },
        { name: 'thoihan_phut', description: 'Thời hạn (phút; bỏ trống = vĩnh viễn)', type: 'integer', minValue: 1 },
      ],
    },
    {
      name: 'them-danduoc',
      description: 'Thêm vật phẩm tiêu hao (XP boost, Hộ thân trận, Đan đột phá)',
      options: [
        { name: 'ten', description: 'Tên vật phẩm', type: 'string', required: true },
        { name: 'gia', description: 'Giá bán (linh thạch)', type: 'integer', required: true, minValue: 1 },
        {
          name: 'loai_hieu_ung',
          description: 'Loại hiệu ứng',
          type: 'string',
          required: true,
          choices: [
            { name: 'Đan tăng tu vi (XP_BOOST)', value: 'XP_BOOST' },
            { name: 'Hộ thân trận (WALLET_LOCK)', value: 'WALLET_LOCK' },
            { name: 'Đan đột phá (BREAKTHROUGH_PILL)', value: 'BREAKTHROUGH_PILL' },
          ],
        },
        { name: 'mota', description: 'Mô tả vật phẩm', type: 'string', required: true },
        { name: 'gia_tri', description: 'XP_BOOST: hệ số (vd 2); Đan đột phá: +tỉ lệ (vd 0.15)', type: 'number', minValue: 0.01, maxValue: 20 },
        { name: 'thoihan_phut', description: 'Thời hạn hiệu lực tính bằng phút', type: 'integer', minValue: 1 },
        { name: 'canh_gioi', description: 'Tên đại cảnh giới áp dụng (chỉ cho đan đột phá)', type: 'string' },
      ],
    },
    {
      name: 'them-suutam',
      description: 'Thêm bảo vật sưu tầm',
      options: [
        { name: 'ten', description: 'Tên bảo vật', type: 'string', required: true },
        { name: 'gia', description: 'Giá bán (linh thạch)', type: 'integer', required: true, minValue: 1 },
        { name: 'mota', description: 'Mô tả bảo vật', type: 'string', required: true },
      ],
    },
    {
      name: 'sua',
      description: 'Sửa thông tin hoặc bật/tắt vật phẩm',
      options: [
        { name: 'id', description: 'ID vật phẩm', type: 'integer', required: true, minValue: 1 },
        { name: 'ten_moi', description: 'Tên mới', type: 'string' },
        { name: 'gia', description: 'Giá mới', type: 'integer', minValue: 1 },
        { name: 'mota', description: 'Mô tả mới', type: 'string' },
        { name: 'bat', description: 'Bật bày bán?', type: 'boolean' },
      ],
    },
    {
      name: 'xoa',
      description: 'Xóa vĩnh viễn vật phẩm theo ID',
      options: [{ name: 'id', description: 'ID vật phẩm', type: 'integer', required: true, minValue: 1 }],
    },
    {
      name: 'danhsach',
      description: 'Xem toàn bộ vật phẩm (kể cả đã ẩn)',
    },
  ],
  async execute(ctx) {
    const sub = ctx.options.getSubcommand(true);

    if (sub === 'them-role') {
      const name = (ctx.options.getString('ten', true) ?? '').trim();
      const price = ctx.options.getInteger('gia', true) ?? 1;
      const role = ctx.options.getRole('role', true);
      const description = (ctx.options.getString('mota', true) ?? '').trim();
      const durationMinutes = ctx.options.getInteger('thoihan_phut', false);
      if (!role) return;

      const exists = await prisma.shopItem.findUnique({ where: { name } });
      if (exists) {
        await ctx.reply({ content: `Vật phẩm \`${name}\` đã tồn tại.`, ephemeral: true });
        return;
      }

      const item = await prisma.shopItem.create({
        data: {
          name,
          price,
          description,
          type: 'ROLE',
          roleId: role.id,
          durationMinutes: durationMinutes ?? null,
        },
      });
      await ctx.reply({
        content: `Đã thêm danh hiệu **#${item.id} ${item.name}** (<@&${role.id}>, giá ${formatNumber(price)}).`,
        ephemeral: true,
      });
      return;
    }

    if (sub === 'them-danduoc') {
      const name = (ctx.options.getString('ten', true) ?? '').trim();
      const price = ctx.options.getInteger('gia', true) ?? 1;
      const effectType = ctx.options.getString('loai_hieu_ung', true) ?? '';
      const description = (ctx.options.getString('mota', true) ?? '').trim();
      const effectValue = ctx.options.getNumber('gia_tri', false);
      const durationMinutes = ctx.options.getInteger('thoihan_phut', false);
      const realmName = ctx.options.getString('canh_gioi', false)?.trim();

      const exists = await prisma.shopItem.findUnique({ where: { name } });
      if (exists) {
        await ctx.reply({ content: `Vật phẩm \`${name}\` đã tồn tại.`, ephemeral: true });
        return;
      }

      if ((effectType === 'XP_BOOST' || effectType === 'WALLET_LOCK') && !durationMinutes) {
        await ctx.reply({
          content: 'Loại `XP_BOOST` và `WALLET_LOCK` bắt buộc phải có `thoihan_phut`.',
          ephemeral: true,
        });
        return;
      }
      if ((effectType === 'XP_BOOST' || effectType === 'BREAKTHROUGH_PILL') && !effectValue) {
        await ctx.reply({
          content: 'Loại `XP_BOOST` và `BREAKTHROUGH_PILL` bắt buộc phải có `gia_tri`.',
          ephemeral: true,
        });
        return;
      }

      let targetRealmId: number | null = null;
      if (effectType === 'BREAKTHROUGH_PILL' && realmName) {
        const realm = await prisma.realm.findUnique({ where: { name: realmName } });
        if (!realm) {
          await ctx.reply({
            content: `Không tìm thấy đại cảnh giới \`${realmName}\`.`,
            ephemeral: true,
          });
          return;
        }
        targetRealmId = realm.id;
      }

      const item = await prisma.shopItem.create({
        data: {
          name,
          price,
          description,
          type: 'CONSUMABLE',
          effectType,
          effectValue: effectValue ?? 1,
          durationMinutes: durationMinutes ?? null,
          targetRealmId,
        },
      });
      await ctx.reply({
        content: `Đã thêm đan dược/pháp bảo **#${item.id} ${item.name}** (${effectType}, giá ${formatNumber(price)}).`,
        ephemeral: true,
      });
      return;
    }

    if (sub === 'them-suutam') {
      const name = (ctx.options.getString('ten', true) ?? '').trim();
      const price = ctx.options.getInteger('gia', true) ?? 1;
      const description = (ctx.options.getString('mota', true) ?? '').trim();

      const exists = await prisma.shopItem.findUnique({ where: { name } });
      if (exists) {
        await ctx.reply({ content: `Vật phẩm \`${name}\` đã tồn tại.`, ephemeral: true });
        return;
      }

      const item = await prisma.shopItem.create({
        data: { name, price, description, type: 'COLLECTIBLE' },
      });
      await ctx.reply({
        content: `Đã thêm bảo vật sưu tầm **#${item.id} ${item.name}** (giá ${formatNumber(price)}).`,
        ephemeral: true,
      });
      return;
    }

    if (sub === 'sua') {
      const id = ctx.options.getInteger('id', true) ?? 0;
      const existing = await prisma.shopItem.findUnique({ where: { id } });
      if (!existing) {
        await ctx.reply({ content: `Không tìm thấy vật phẩm **#${id}**.`, ephemeral: true });
        return;
      }

      const newName = ctx.options.getString('ten_moi', false)?.trim();
      const price = ctx.options.getInteger('gia', false);
      const description = ctx.options.getString('mota', false)?.trim();
      const enabled = ctx.options.getBoolean('bat', false);

      await prisma.shopItem.update({
        where: { id },
        data: {
          ...(newName ? { name: newName } : {}),
          ...(price !== null ? { price } : {}),
          ...(description ? { description } : {}),
          ...(enabled !== null ? { enabled } : {}),
        },
      });
      await ctx.reply({ content: `Đã cập nhật vật phẩm **#${id}**.`, ephemeral: true });
      return;
    }

    if (sub === 'xoa') {
      const id = ctx.options.getInteger('id', true) ?? 0;
      const existing = await prisma.shopItem.findUnique({ where: { id } });
      if (!existing) {
        await ctx.reply({ content: `Không tìm thấy vật phẩm **#${id}**.`, ephemeral: true });
        return;
      }
      await prisma.shopItem.delete({ where: { id } });
      await ctx.reply({
        content: `Đã xóa vật phẩm **#${id} ${existing.name}** khỏi Tàng Bảo Các.`,
        ephemeral: true,
      });
      return;
    }

    if (sub === 'danhsach') {
      const items = await prisma.shopItem.findMany({ orderBy: { id: 'asc' } });
      if (items.length === 0) {
        await ctx.reply({ content: 'Chưa có vật phẩm nào trong Tàng Bảo Các.', ephemeral: true });
        return;
      }
      const pageSize = 10;
      await sendPaginatedEmbed({
        ctx,
        totalItems: items.length,
        pageSize,
        buildEmbed(page, totalPages) {
          const slice = items.slice(page * pageSize, (page + 1) * pageSize);
          const lines = slice.map(
            (it) =>
              `**#${it.id} ${it.name}** — ${formatNumber(it.price)} • \`${it.type}${it.effectType ? `/${it.effectType}` : ''}\` • ${it.enabled ? '✅ Đang bán' : '🚫 Đã ẩn'}`,
          );
          return new EmbedBuilder()
            .setColor(0xf59e0b)
            .setTitle('Danh sách quản trị Tàng Bảo Các')
            .setDescription(lines.join('\n'))
            .setFooter({ text: `Trang ${page + 1}/${totalPages}` });
        },
      });
    }
  },
});

export const quanLyLinhThachCommand = defineCommand({
  name: 'quanlylinhthach',
  description: 'Quản trị linh thạch và xem sổ giao dịch',
  category: 'adminEconomy',
  aliases: ['eco'],
  adminOnly: true,
  subcommands: [
    {
      name: 'give',
      description: 'Cộng linh thạch cho thành viên',
      options: [
        { name: 'user', description: 'Thành viên', type: 'user', required: true },
        { name: 'amount', description: 'Số lượng', type: 'integer', required: true, minValue: 1 },
      ],
    },
    {
      name: 'take',
      description: 'Trừ linh thạch của thành viên (ưu tiên túi trước, sau đó động phủ)',
      options: [
        { name: 'user', description: 'Thành viên', type: 'user', required: true },
        { name: 'amount', description: 'Số lượng', type: 'integer', required: true, minValue: 1 },
      ],
    },
    {
      name: 'reset',
      description: 'Đặt lại cả túi linh thạch và động phủ về 0',
      options: [{ name: 'user', description: 'Thành viên', type: 'user', required: true }],
    },
    {
      name: 'lichsu',
      description: 'Xem 15 giao dịch gần nhất của một thành viên',
      options: [{ name: 'user', description: 'Thành viên', type: 'user', required: true }],
    },
  ],
  async execute(ctx) {
    const sub = ctx.options.getSubcommand(true);
    const target = ctx.options.getUser('user', true);
    if (!target) return;
    const cfg = await getGuildConfig();

    if (sub === 'give') {
      const amount = ctx.options.getInteger('amount', true) ?? 0;
      const wallet = await adminGiveMoney(target.id, amount, ctx.user.id);
      await ctx.reply({
        content: `Đã cộng ${formatMoney(amount, cfg.currencyEmoji, cfg.currencyName)} cho <@${target.id}>. Túi hiện tại: **${formatNumber(wallet.wallet)}**.`,
        ephemeral: true,
      });
      return;
    }

    if (sub === 'take') {
      const amount = ctx.options.getInteger('amount', true) ?? 0;
      const res = await adminTakeMoney(target.id, amount, ctx.user.id);
      await ctx.reply({
        content: `Đã trừ **${formatNumber(res.takenFromWallet + res.takenFromBank)}** ${cfg.currencyName} của <@${target.id}> (túi: ${formatNumber(res.takenFromWallet)}, động phủ: ${formatNumber(res.takenFromBank)}).`,
        ephemeral: true,
      });
      return;
    }

    if (sub === 'reset') {
      await adminResetWallet(target.id, ctx.user.id);
      await ctx.reply({
        content: `Đã đặt lại toàn bộ tài sản của <@${target.id}> về **0**.`,
        ephemeral: true,
      });
      return;
    }

    if (sub === 'lichsu') {
      const rows = await prisma.transaction.findMany({
        where: { userId: target.id },
        orderBy: { createdAt: 'desc' },
        take: 15,
      });
      if (rows.length === 0) {
        await ctx.reply({ content: `<@${target.id}> chưa có giao dịch nào.`, ephemeral: true });
        return;
      }
      const lines = rows.map((r) => {
        const sign = r.amount >= 0 ? '+' : '';
        return `${formatTimestamp(r.createdAt, 't')} \`[${r.type}]\` **${sign}${formatNumber(r.amount)}** — ${r.reason}`;
      });
      const embed = new EmbedBuilder()
        .setColor(0x38bdf8)
        .setTitle(`📒 Sổ giao dịch — ${target.displayName}`)
        .setDescription(lines.join('\n'));
      await ctx.reply({ embeds: [embed], ephemeral: true });
    }
  },
});

export const economyAdminCommands = [quanLyShopCommand, quanLyLinhThachCommand];
