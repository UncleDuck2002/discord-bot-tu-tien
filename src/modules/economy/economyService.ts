import type { Wallet } from '@prisma/client';
import { UserError } from '../../core/errors.js';
import { prisma } from '../../db/prisma.js';
import { getGuildConfig } from '../../db/configService.js';
import { formatMoney } from '../../utils/format.js';

export type TransactionType =
  | 'DAILY'
  | 'WEEKLY'
  | 'WORK'
  | 'PAY'
  | 'ROB'
  | 'DEPOSIT'
  | 'WITHDRAW'
  | 'SHOP'
  | 'GAME'
  | 'STAGE_UP'
  | 'BREAKTHROUGH'
  | 'TRIBULATION'
  | 'ADMIN';

export async function getOrCreateWallet(userId: string): Promise<Wallet> {
  return await prisma.wallet.upsert({
    where: { userId },
    create: { userId },
    update: {},
  });
}

/** Atomically credit a user's wallet and write a transaction ledger entry. */
export async function creditWallet(
  userId: string,
  amount: number,
  type: TransactionType,
  reason: string,
): Promise<Wallet> {
  const safeAmount = Math.floor(amount);
  if (safeAmount <= 0) {
    return await getOrCreateWallet(userId);
  }

  return await prisma.$transaction(async (tx) => {
    const wallet = await tx.wallet.upsert({
      where: { userId },
      create: { userId, wallet: safeAmount },
      update: { wallet: { increment: safeAmount } },
    });
    await tx.transaction.create({
      data: { userId, amount: safeAmount, type, reason },
    });
    return wallet;
  });
}

/**
 * Atomically debit a user's wallet inside a DB transaction.
 * Throws UserError if the balance is insufficient.
 */
export async function debitWallet(
  userId: string,
  amount: number,
  type: TransactionType,
  reason: string,
): Promise<Wallet> {
  const safeAmount = Math.floor(amount);
  if (safeAmount <= 0) {
    return await getOrCreateWallet(userId);
  }

  const cfg = await getGuildConfig();
  return await prisma.$transaction(async (tx) => {
    const current = await tx.wallet.upsert({
      where: { userId },
      create: { userId },
      update: {},
    });

    if (current.wallet < safeAmount) {
      throw new UserError(
        `Không đủ linh thạch trong túi! Cần ${formatMoney(safeAmount, cfg.currencyEmoji, cfg.currencyName)}, hiện có ${formatMoney(current.wallet, cfg.currencyEmoji, cfg.currencyName)}.`,
      );
    }

    const updated = await tx.wallet.update({
      where: { userId },
      data: { wallet: { decrement: safeAmount } },
    });
    await tx.transaction.create({
      data: { userId, amount: -safeAmount, type, reason },
    });
    return updated;
  });
}
