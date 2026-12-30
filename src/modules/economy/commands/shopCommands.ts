import type { ShopItem } from '@prisma/client';
import { EmbedBuilder } from 'discord.js';
import { defineCommand } from '../../../core/command.js';
import { sendPaginatedEmbed } from '../../../core/pagination.js';
import { getGuildConfig } from '../../../db/configService.js';
import { prisma } from '../../../db/prisma.js';
import { formatMoney, formatNumber } from '../../../utils/format.js';
import { formatDurationVi, formatTimestamp } from '../../../utils/time.js';
import { buyShopItem, useInventoryItem } from '../shopService.js';

function formatItemBadge(item: ShopItem, realmMap: Map<number, string>): string {
  if (item.type === 'ROLE') {
    const dur = item.durationMinutes
      ? `có hạn ${formatDurationVi(item.durationMinutes * 60)}`
      : 'vĩnh viễn';
    return `🏷️ Danh hiệu (<@&${item.roleId}>, ${dur})`;
  }
  if (item.type === 'COLLECTIBLE') {
    return '🏺 Bảo vật sưu tầm';
  }
  if (item.effectType === 'XP_BOOST') {
    const dur = item.durationMinutes ? formatDurationVi(item.durationMinutes * 60) : '?';
    return `⚡ Đan tu vi **×${item.effectValue ?? 1}** (${dur})`;
  }
  if (item.effectType === 'WALLET_LOCK') {
    const dur = item.durationMinutes ? formatDurationVi(item.durationMinutes * 60) : '?';
    return `🛡️ Hộ thân trận (${dur})`;
  }
  if (item.effectType === 'BREAKTHROUGH_PILL') {
    const pct = Math.round((item.effectValue ?? 0) * 100);
    const targetName = item.targetRealmId
      ? realmMap.get(item.targetRealmId) ?? `Realm #${item.targetRealmId}`
      : 'mọi cảnh giới';
    return `💊 Đan đột phá **+${pct}%** (${targetName})`;
  }
  return '📦 Vật phẩm tiêu hao';
}

export const tangBaoCacCommand = defineCommand({
  name: 'tangbaocac',
  description: 'Xem các kỳ trân dị bảo đang bày bán tại Tàng Bảo Các',
  category: 'economy',
  aliases: ['shop', 'store'],
  cooldownSec: 3,
  async execute(ctx) {
    const cfg = await getGuildConfig();
    const [items, realms] = await Promise.all([
      prisma.shopItem.findMany({ where: { enabled: true }, orderBy: [{ price: 'asc' }, { id: 'asc' }] }),
      prisma.realm.findMany({ select: { id: true, name: true } }),
    ]);

    if (items.length === 0) {
      await ctx.reply({
        content: 'Tàng Bảo Các hiện chưa bày bán vật phẩm nào.',
        ephemeral: true,
      });
      return;
    }

    const realmMap = new Map(realms.map((r) => [r.id, r.name]));
    const pageSize = 6;

    await sendPaginatedEmbed({
      ctx,
      totalItems: items.length,
      pageSize,
      buildEmbed(page, totalPages) {
        const slice = items.slice(page * pageSize, (page + 1) * pageSize);
        const lines = slice.map((item) =>
          [
            `**#${item.id} ${item.name}** — ${formatMoney(item.price, cfg.currencyEmoji, cfg.currencyName)}`,
            `↳ ${formatItemBadge(item, realmMap)}`,
            `↳ ${item.description}`,
          ].join('\n'),
        );
        return new EmbedBuilder()
          .setColor(0xf59e0b)
          .setTitle('🏛️ Tàng Bảo Các')
          .setDescription(lines.join('\n\n'))
          .setFooter({
            text: `Dùng /mua <id hoặc tên> [số lượng] • Trang ${page + 1}/${totalPages}`,
          });
      },
    });
  },
});

export const muaCommand = defineCommand({
  name: 'mua',
  description: 'Mua vật phẩm từ Tàng Bảo Các',
  category: 'economy',
  aliases: ['buy'],
  cooldownSec: 2,
  options: [
    {
      name: 'vatpham',
      description: 'ID hoặc tên vật phẩm',
      type: 'string',
      required: true,
    },
    {
      name: 'soluong',
      description: 'Số lượng cần mua (mặc định 1)',
      type: 'integer',
      minValue: 1,
      maxValue: 100,
    },
  ],
  async execute(ctx) {
    const idOrName = ctx.options.getString('vatpham', true) ?? '';
    const quantity = ctx.options.getInteger('soluong', false) ?? 1;
    const cfg = await getGuildConfig();
    const res = await buyShopItem(ctx.user.id, ctx.member, idOrName, quantity);

    const extra =
      res.item.type === 'ROLE'
        ? res.expiresAt
          ? `\nĐã trao danh hiệu <@&${res.item.roleId}> (hết hạn ${formatTimestamp(res.expiresAt, 'R')}).`
          : `\nĐã trao danh hiệu vĩnh viễn <@&${res.item.roleId}>!`
        : '\nVật phẩm đã được cất vào **Túi trữ vật** (`/tuitruvat`).';

    await ctx.reply({
      content: `🛍️ Mua thành công **${res.quantity}× ${res.item.name}** với giá ${formatMoney(res.totalCost, cfg.currencyEmoji, cfg.currencyName)}!${extra}`,
    });
  },
});

export const tuiTruVatCommand = defineCommand({
  name: 'tuitruvat',
  description: 'Xem vật phẩm trong Túi trữ vật',
  category: 'economy',
  aliases: ['inv', 'inventory', 'kho'],
  cooldownSec: 3,
  options: [
    {
      name: 'user',
      description: 'Đạo hữu muốn xem (mặc định là bạn)',
      type: 'user',
    },
  ],
  async execute(ctx) {
    const target = ctx.options.getUser('user', false) ?? ctx.user;
    const [rows, realms] = await Promise.all([
      prisma.inventoryItem.findMany({
        where: { userId: target.id, quantity: { gt: 0 } },
        include: { item: true },
        orderBy: { itemId: 'asc' },
      }),
      prisma.realm.findMany({ select: { id: true, name: true } }),
    ]);

    if (rows.length === 0) {
      await ctx.reply({
        content:
          target.id === ctx.user.id
            ? 'Túi trữ vật của đạo hữu đang trống.'
            : `Túi trữ vật của **${target.displayName}** đang trống.`,
        ephemeral: true,
      });
      return;
    }

    const realmMap = new Map(realms.map((r) => [r.id, r.name]));
    const pageSize = 8;

    await sendPaginatedEmbed({
      ctx,
      totalItems: rows.length,
      pageSize,
      buildEmbed(page, totalPages) {
        const slice = rows.slice(page * pageSize, (page + 1) * pageSize);
        const lines = slice.map(
          (r) =>
            `**#${r.item.id} ${r.item.name}** × **${formatNumber(r.quantity)}**\n↳ ${formatItemBadge(r.item, realmMap)}`,
        );
        return new EmbedBuilder()
          .setColor(0xa855f7)
          .setTitle(`🎒 Túi trữ vật — ${target.displayName}`)
          .setDescription(lines.join('\n\n'))
          .setFooter({
            text: `Dùng /dung <id hoặc tên> • Trang ${page + 1}/${totalPages}`,
          });
      },
    });
  },
});

export const dungCommand = defineCommand({
  name: 'dung',
  description: 'Sử dụng đan dược hoặc pháp bảo trong Túi trữ vật',
  category: 'economy',
  aliases: ['use'],
  cooldownSec: 2,
  options: [
    {
      name: 'vatpham',
      description: 'ID hoặc tên vật phẩm',
      type: 'string',
      required: true,
    },
  ],
  async execute(ctx) {
    const idOrName = ctx.options.getString('vatpham', true) ?? '';
    const { item, expiresAt } = await useInventoryItem(ctx.user.id, idOrName);

    const desc =
      item.effectType === 'XP_BOOST'
        ? `⚡ Đã kích hoạt **${item.name}** (nhân tu vi **×${item.effectValue ?? 1}**), hết hạn ${formatTimestamp(expiresAt, 'R')}!`
        : `🛡️ Đã kích hoạt **${item.name}** (Hộ thân trận chống cướp đoạt), hết hạn ${formatTimestamp(expiresAt, 'R')}!`;

    await ctx.reply({ content: desc });
  },
});

export const shopCommands = [tangBaoCacCommand, muaCommand, tuiTruVatCommand, dungCommand];
