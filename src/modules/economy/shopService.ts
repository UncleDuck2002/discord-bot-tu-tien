import {canWriteRoles} from '../../db/roleGuard.js';
import {locked} from '../../core/rolePolicy.js';
import type { ShopItem, Prisma, PendingRolePurchase } from '@prisma/client';
import { PermissionsBitField, type Client, type GuildMember } from 'discord.js';
import { UserError } from '../../core/errors.js';
import { getGuildConfig } from '../../db/configService.js';
import { prisma } from '../../db/prisma.js';
import { loadEnv } from '../../env.js';
import { logger } from '../../logger.js';
import { creditWallet, debitInTransaction } from './economyService.js';
import { formatMoney } from '../../utils/format.js';

export type ShopItemType = 'ROLE' | 'CONSUMABLE' | 'COLLECTIBLE';
export type ConsumableEffectType = 'XP_BOOST' | 'WALLET_LOCK' | 'BREAKTHROUGH_PILL';

export async function findShopItem(idOrName: string): Promise<ShopItem | null> {
  const trimmed = idOrName.trim();
  if (/^\d+$/.test(trimmed)) {
    const byId = await prisma.shopItem.findUnique({ where: { id: Number.parseInt(trimmed, 10) } });
    if (byId) return byId;
  }
  const all = await prisma.shopItem.findMany();
  const lower = trimmed.toLowerCase();
  return all.find((item) => item.name.toLowerCase() === lower) ?? null;
}

export async function buyShopItem(
  userId: string,
  member: GuildMember | null,
  idOrName: string,
  quantity: number,
): Promise<{ item: ShopItem; quantity: number; totalCost: number; expiresAt: Date | null }> {
  const safeQty = Math.floor(quantity);
  if (!Number.isSafeInteger(safeQty) || safeQty <= 0) {
    throw new UserError('Số lượng mua phải là số nguyên dương.');
  }

  const item = await findShopItem(idOrName);
  if (!item || !item.enabled) {
    throw new UserError(`Không tìm thấy vật phẩm \`${idOrName}\` trong Tàng Bảo Các.`);
  }

  const cfg = await getGuildConfig();
  const totalCost = item.price * safeQty;

  if (item.type === 'ROLE') {
    if (safeQty !== 1) {
      throw new UserError('Vật phẩm danh hiệu (role) chỉ có thể mua 1 lần mỗi lượt.');
    }
    if(!(await canWriteRoles('shop'))) throw new UserError(locked);
    if (!item.roleId || !member) {
      throw new UserError('Không thể gán role ngoài server hoặc vật phẩm thiếu cấu hình role.');
    }

    const me = member.guild.members.me;
    if (!me || !me.permissions.has(PermissionsBitField.Flags.ManageRoles)) {
      throw new UserError('Bot không có quyền `Manage Roles` để trao danh hiệu này.');
    }
    const role = member.guild.roles.cache.get(item.roleId);
    if (!role) {
      throw new UserError('Role gắn với vật phẩm này không còn tồn tại trong server.');
    }
    if (role.position >= me.roles.highest.position) {
      throw new UserError('Role của bot phải nằm cao hơn role vật phẩm thì mới có thể trao được.');
    }

    const roleId = item.roleId;
    const key = { userId, roleId };
    const lock = userId + ':' + roleId;
    if (roleLocks.has(lock)) throw new UserError('Đang xử lý danh hiệu này, hãy thử lại sau.');
    roleLocks.add(lock);
    try {
      const currentMember = await member.guild.members.fetch({ user: userId, force: true });
      const owned = currentMember.roles.cache.has(roleId);
      const order = await prisma.$transaction(async (tx) => {
        const where = { userId_roleId: key };
        if (await tx.pendingRolePurchase.findUnique({ where }))
          throw new UserError('Đơn trước đang được đối soát.');
        const timed = await tx.timedRole.findUnique({ where });
        if (owned && (!timed || !item.durationMinutes))
          throw new UserError('Đạo hữu đã có danh hiệu này.');
        const expiresAt =
          item.durationMinutes && item.durationMinutes > 0
            ? new Date(
                Math.max(Date.now(), timed?.expiresAt.getTime() ?? 0) +
                  item.durationMinutes * 60000,
              )
            : null;
        await debitInTransaction(tx, userId, totalCost, 'SHOP', 'Mua role: ' + item.name);
        if (owned) {
          await saveRoleExpiry(tx, key, expiresAt);
          return { expiresAt, pending: null };
        }
        const pending = await tx.pendingRolePurchase.create({
          data: { ...key, amount: totalCost, expiresAt },
        });
        return { expiresAt, pending };
      });
      if (order.pending) {
        if(!(await canWriteRoles('shop'))){
          await finishRolePurchase(order.pending,false);
          throw new UserError(locked);
        }
        try {
          await currentMember.roles.add(roleId, 'Purchased shop item: ' + item.name);
        } catch (err) {
          logger.warn({ err, orderId: order.pending.id }, 'Role grant failed, checking Discord');
          const confirmed = await checkRoleDelivery(member.guild, order.pending);
          if (confirmed === null)
            throw new UserError('Đơn đang được kiểm tra lại. Vui lòng không mua lại.');
          if (!confirmed) throw new UserError('Không thể cấp danh hiệu. Đã hoàn linh thạch.');
          return { item, quantity: 1, totalCost, expiresAt: order.expiresAt };
        }
        await finishRolePurchase(order.pending, true);
      }
      return { item, quantity: 1, totalCost, expiresAt: order.expiresAt };
    } finally {
      roleLocks.delete(lock);
    }
  }

  // CONSUMABLE or COLLECTIBLE -> add to inventory atomically.
  await prisma.$transaction(async (tx) => {
    const wallet = await tx.wallet.upsert({
      where: { userId },
      create: { userId },
      update: {},
    });
    if (wallet.wallet < totalCost) {
      throw new UserError(
        `Không đủ linh thạch! Cần ${formatMoney(totalCost, cfg.currencyEmoji, cfg.currencyName)}, hiện có ${formatMoney(wallet.wallet, cfg.currencyEmoji, cfg.currencyName)}.`,
      );
    }

    await tx.wallet.update({
      where: { userId },
      data: { wallet: { decrement: totalCost } },
    });
    await tx.inventoryItem.upsert({
      where: { userId_itemId: { userId, itemId: item.id } },
      create: { userId, itemId: item.id, quantity: safeQty },
      update: { quantity: { increment: safeQty } },
    });
    await tx.transaction.create({
      data: {
        userId,
        amount: -totalCost,
        type: 'SHOP',
        reason: `Mua ${safeQty}x ${item.name}`,
      },
    });
  });

  return { item, quantity: safeQty, totalCost, expiresAt: null };
}

export async function useInventoryItem(
  userId: string,
  idOrName: string,
): Promise<{ item: ShopItem; expiresAt: Date }> {
  const trimmed = idOrName.trim();
  const invRows = await prisma.inventoryItem.findMany({
    where: { userId, quantity: { gt: 0 } },
    include: { item: true },
  });

  const match = /^\d+$/.test(trimmed)
    ? invRows.find((r) => r.itemId === Number.parseInt(trimmed, 10))
    : invRows.find((r) => r.item.name.toLowerCase() === trimmed.toLowerCase());

  if (!match) {
    throw new UserError(`Không tìm thấy vật phẩm \`${idOrName}\` trong Túi trữ vật của bạn.`);
  }

  const item = match.item;
  if (item.type === 'COLLECTIBLE') {
    throw new UserError(`**${item.name}** là bảo vật sưu tầm, không thể sử dụng trực tiếp.`);
  }
  if (item.type === 'ROLE') {
    throw new UserError(`**${item.name}** là danh hiệu, được kích hoạt ngay khi mua.`);
  }
  if (item.effectType === 'BREAKTHROUGH_PILL') {
    throw new UserError(
      `**${item.name}** là đan dược đột phá! Nó sẽ tự động được tiêu thụ khi đạo hữu dùng \`/dotpha\`.`,
    );
  }
  if (item.effectType !== 'XP_BOOST' && item.effectType !== 'WALLET_LOCK') {
    throw new UserError('Vật phẩm này chưa được cấu hình hiệu ứng hợp lệ.');
  }

  const durationMinutes =
    item.durationMinutes && item.durationMinutes > 0 ? item.durationMinutes : 60;
  const effectValue = item.effectValue && item.effectValue > 0 ? item.effectValue : 1;
  const now = new Date();

  const expiresAt = await prisma.$transaction(async (tx) => {
    const fresh = await tx.inventoryItem.findUnique({
      where: { userId_itemId: { userId, itemId: item.id } },
    });
    if (!fresh || fresh.quantity <= 0) {
      throw new UserError('Vật phẩm không còn trong Túi trữ vật.');
    }

    if (fresh.quantity === 1) {
      await tx.inventoryItem.delete({ where: { id: fresh.id } });
    } else {
      await tx.inventoryItem.update({
        where: { id: fresh.id },
        data: { quantity: { decrement: 1 } },
      });
    }

    const existingEffect = await tx.activeEffect.findFirst({
      where: {
        userId,
        effectType: item.effectType!,
        value: effectValue,
        expiresAt: { gt: now },
      },
      orderBy: { expiresAt: 'desc' },
    });

    if (existingEffect) {
      const nextExpires = new Date(existingEffect.expiresAt.getTime() + durationMinutes * 60_000);
      await tx.activeEffect.update({
        where: { id: existingEffect.id },
        data: { expiresAt: nextExpires },
      });
      return nextExpires;
    }

    const nextExpires = new Date(now.getTime() + durationMinutes * 60_000);
    await tx.activeEffect.create({
      data: {
        userId,
        effectType: item.effectType!,
        value: effectValue,
        expiresAt: nextExpires,
      },
    });
    return nextExpires;
  });

  return { item, expiresAt };
}

/** Find the strongest applicable breakthrough pill in the user's inventory. */
export async function findBestBreakthroughPill(
  userId: string,
  targetRealmId: number,
): Promise<{ itemId: number; name: string; bonusRate: number } | null> {
  const rows = await prisma.inventoryItem.findMany({
    where: {
      userId,
      quantity: { gt: 0 },
      item: {
        type: 'CONSUMABLE',
        effectType: 'BREAKTHROUGH_PILL',
        OR: [{ targetRealmId: null }, { targetRealmId }],
      },
    },
    include: { item: true },
  });

  if (rows.length === 0) return null;
  rows.sort((a, b) => (b.item.effectValue ?? 0) - (a.item.effectValue ?? 0));
  const best = rows[0]!;
  return {
    itemId: best.itemId,
    name: best.item.name,
    bonusRate: Math.max(0, best.item.effectValue ?? 0),
  };
}

/** Atomically consume 1 breakthrough pill from inventory. Returns false if unavailable. */
export async function consumeBreakthroughPill(
  tx: Prisma.TransactionClient,
  userId: string,
  itemId: number,
): Promise<boolean> {
  const inv = await tx.inventoryItem.findUnique({
    where: { userId_itemId: { userId, itemId } },
  });
  if (!inv || inv.quantity <= 0) return false;
  if (inv.quantity === 1) {
    await tx.inventoryItem.delete({ where: { id: inv.id } });
  } else {
    await tx.inventoryItem.update({
      where: { id: inv.id },
      data: { quantity: { decrement: 1 } },
    });
  }
  return true;
}

// Serialize Discord changes per member/role in the single bot process.
const roleLocks = new Set<string>();

async function saveRoleExpiry(
  tx: Prisma.TransactionClient,
  key: { userId: string; roleId: string },
  expiresAt: Date | null,
) {
  const id = key.userId + ':' + key.roleId;
  if (!expiresAt) {
    await tx.purchasedRole.upsert({ where: { id }, create: { id, ...key }, update: {} });
    await tx.timedRole.deleteMany({ where: key });
    return;
  }
  await tx.purchasedRole.deleteMany({ where: { id } });
  await tx.timedRole.upsert({
    where: { userId_roleId: key },
    create: { ...key, expiresAt },
    update: { expiresAt },
  });
}

async function finishRolePurchase(order: PendingRolePurchase, delivered: boolean) {
  await prisma.$transaction(async (tx) => {
    const claimed = await tx.pendingRolePurchase.deleteMany({ where: { id: order.id } });
    if (!claimed.count) return;
    const { userId, roleId, amount, expiresAt } = order;
    if (delivered) await saveRoleExpiry(tx, { userId, roleId }, expiresAt);
    else if (amount > 0)
      await creditWallet(userId, amount, 'SHOP', 'Hoàn tiền do chưa cấp được danh hiệu', tx);
  });
}

async function checkRoleDelivery(guild: GuildMember['guild'], order: PendingRolePurchase) {
  let delivered: boolean;
  try {
    const member = await guild.members.fetch({ user: order.userId, force: true });
    delivered = member.roles.cache.has(order.roleId);
  } catch (err) {
    // Unknown Member means the buyer left. Other failures are inconclusive.
    if ((err as { code?: number })?.code !== 10007) return null;
    delivered = false;
  }
  await finishRolePurchase(order, delivered);
  return delivered;
}

/** Clean up expired ActiveEffect entries and remove expired TimedRole roles from Discord. */
export async function processExpiredShopEffects(client: Client): Promise<void> {
  const now = new Date();

  await prisma.activeEffect.deleteMany({
    where: { expiresAt: { lte: now } },
  });

  const guild = client.guilds.cache.get(loadEnv().GUILD_ID);
  if (!guild) return;
  const pending = await prisma.pendingRolePurchase.findMany();
  for (const order of pending) {
    const lock = order.userId + ':' + order.roleId;
    if (roleLocks.has(lock)) continue;
    roleLocks.add(lock);
    try {
      await checkRoleDelivery(guild, order);
    } catch (err) {
      logger.warn({ err, orderId: order.id }, 'Role reconciliation failed');
    } finally {
      roleLocks.delete(lock);
    }
  }
  if(!(await canWriteRoles('shop'))) return;
  const expiredRoles = await prisma.timedRole.findMany({ where: { expiresAt: { lte: now } } });
  for (const row of expiredRoles) {
    const lock = row.userId + ':' + row.roleId;
    if (roleLocks.has(lock)) continue;
    roleLocks.add(lock);
    try {
      const key = { userId: row.userId, roleId: row.roleId };
      if (await prisma.pendingRolePurchase.findUnique({ where: { userId_roleId: key } })) continue;
      const where = { id: row.id, expiresAt: row.expiresAt };
      if (!(await prisma.timedRole.findFirst({ where }))) continue;
      const member = await guild.members.fetch({ user: row.userId, force: true }).catch((err) => {
        if (err?.code === 10007) return null;
        throw err;
      });
      if(!(await canWriteRoles('shop'))) return;
      if (member?.roles.cache.has(row.roleId))
        await member.roles.remove(row.roleId, 'Temporary shop role expired');
      await prisma.timedRole.deleteMany({ where });
    } catch (err) {
      logger.warn({ err, roleId: row.roleId }, 'Will retry expired role removal');
    } finally {
      roleLocks.delete(lock);
    }
  }
}
