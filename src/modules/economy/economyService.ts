import type { Prisma, Wallet } from '@prisma/client';
import { UserError } from '../../core/errors.js';
import { getGuildConfig } from '../../db/configService.js';
import { prisma } from '../../db/prisma.js';
import { formatMoney } from '../../utils/format.js';
import { pickOne, randomInt } from '../../utils/random.js';
import { formatTimestamp } from '../../utils/time.js';
import { getRealmsAndLadder, isSecluded } from '../cultivation/cultivationService.js';
import { getStepForLevel } from '../cultivation/ladder.js';
import { computeRobOutcome, computeStreakClaim, parseAmountOrAll } from './economyMath.js';
import { WORK_TASKS } from './workTexts.js';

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

const DAILY_CYCLE_SEC = 86_400;
const DAILY_GRACE_SEC = 172_800;
const WEEKLY_CYCLE_SEC = 7 * 86_400;
const WEEKLY_GRACE_SEC = 14 * 86_400;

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
  transaction?: Prisma.TransactionClient,
): Promise<Wallet> {
  const safeAmount = Math.floor(amount);
  if (safeAmount <= 0) {
    return (transaction ?? prisma).wallet.upsert({ where: { userId }, create: { userId }, update: {} });
  }

  const credit = async (tx: Prisma.TransactionClient) => {
    const wallet = await tx.wallet.upsert({
      where: { userId },
      create: { userId, wallet: safeAmount },
      update: { wallet: { increment: safeAmount } },
    });
    await tx.transaction.create({
      data: { userId, amount: safeAmount, type, reason },
    });
    return wallet;
  };
  return transaction ? credit(transaction) : prisma.$transaction(credit);
}

/**
 * Atomically debit a user's wallet inside a DB transaction.
 * Throws UserError if the balance is insufficient.
 */
export async function debitInTransaction(
  tx: Prisma.TransactionClient,
  userId: string,
  amount: number,
  type: TransactionType,
  reason: string,
): Promise<Wallet> {
  const safeAmount = Math.floor(amount);
  if (safeAmount <= 0) {
    return tx.wallet.upsert({where:{userId},create:{userId},update:{}});
  }


    const current = await tx.wallet.upsert({
      where: { userId },
      create: { userId },
      update: {},
    });

    if (current.wallet < safeAmount) {
      const cfg = await tx.guildConfig.findUniqueOrThrow({where:{id:1}});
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
}

export async function depositToBank(
  userId: string,
  rawAmount: string,
): Promise<{ wallet: Wallet; amount: number }> {
  const cfg = await getGuildConfig();
  return await prisma.$transaction(async (tx) => {
    const current = await tx.wallet.upsert({
      where: { userId },
      create: { userId },
      update: {},
    });

    const amount = parseAmountOrAll(rawAmount, current.wallet);
    if (!amount) {
      throw new UserError('Số lượng gửi không hợp lệ (hoặc Túi linh thạch đang trống).');
    }
    if (current.wallet < amount) {
      throw new UserError(
        `Túi linh thạch không đủ! Hiện có ${formatMoney(current.wallet, cfg.currencyEmoji, cfg.currencyName)}.`,
      );
    }

    const updated = await tx.wallet.update({
      where: { userId },
      data: {
        wallet: { decrement: amount },
        bank: { increment: amount },
      },
    });
    await tx.transaction.create({
      data: { userId, amount: -amount, type: 'DEPOSIT', reason: 'Gửi vào Động phủ' },
    });
    return { wallet: updated, amount };
  });
}

export async function withdrawFromBank(
  userId: string,
  rawAmount: string,
): Promise<{ wallet: Wallet; amount: number }> {
  const cfg = await getGuildConfig();
  return await prisma.$transaction(async (tx) => {
    const current = await tx.wallet.upsert({
      where: { userId },
      create: { userId },
      update: {},
    });

    const amount = parseAmountOrAll(rawAmount, current.bank);
    if (!amount) {
      throw new UserError('Số lượng rút không hợp lệ (hoặc Động phủ đang trống).');
    }
    if (current.bank < amount) {
      throw new UserError(
        `Động phủ không đủ! Hiện có ${formatMoney(current.bank, cfg.currencyEmoji, cfg.currencyName)}.`,
      );
    }

    const updated = await tx.wallet.update({
      where: { userId },
      data: {
        bank: { decrement: amount },
        wallet: { increment: amount },
      },
    });
    await tx.transaction.create({
      data: { userId, amount, type: 'WITHDRAW', reason: 'Rút từ Động phủ' },
    });
    return { wallet: updated, amount };
  });
}

export async function transferMoney(
  fromUserId: string,
  toUserId: string,
  amount: number,
): Promise<{ sender: Wallet; recipient: Wallet }> {
  if (fromUserId === toUserId) {
    throw new UserError('Đạo hữu không thể tự chuyển linh thạch cho chính mình!');
  }
  const safeAmount = Math.floor(amount);
  if (!Number.isSafeInteger(safeAmount) || safeAmount <= 0) {
    throw new UserError('Số lượng linh thạch phải là số nguyên dương.');
  }

  const cfg = await getGuildConfig();
  return await prisma.$transaction(async (tx) => {
    const sender = await tx.wallet.upsert({
      where: { userId: fromUserId },
      create: { userId: fromUserId },
      update: {},
    });
    if (sender.wallet < safeAmount) {
      throw new UserError(
        `Túi linh thạch không đủ! Hiện có ${formatMoney(sender.wallet, cfg.currencyEmoji, cfg.currencyName)}.`,
      );
    }

    const updatedSender = await tx.wallet.update({
      where: { userId: fromUserId },
      data: { wallet: { decrement: safeAmount } },
    });
    const updatedRecipient = await tx.wallet.upsert({
      where: { userId: toUserId },
      create: { userId: toUserId, wallet: safeAmount },
      update: { wallet: { increment: safeAmount } },
    });

    await tx.transaction.createMany({
      data: [
        {
          userId: fromUserId,
          amount: -safeAmount,
          type: 'PAY',
          reason: `Chuyển cho ${toUserId}`,
        },
        {
          userId: toUserId,
          amount: safeAmount,
          type: 'PAY',
          reason: `Nhận từ ${fromUserId}`,
        },
      ],
    });

    return { sender: updatedSender, recipient: updatedRecipient };
  });
}

export async function claimDaily(userId: string): Promise<{
  reward: number;
  streak: number;
  streakBroken: boolean;
}> {
  const cfg = await getGuildConfig();
  const now = new Date();

  return await prisma.$transaction(async (tx) => {
    const current = await tx.wallet.upsert({
      where: { userId },
      create: { userId },
      update: {},
    });

    const result = computeStreakClaim({
      lastClaimAt: current.lastDailyAt,
      currentStreak: current.dailyStreak,
      now,
      cycleSec: DAILY_CYCLE_SEC,
      graceSec: DAILY_GRACE_SEC,
      baseAmount: cfg.dailyBaseAmount,
      streakBonus: cfg.dailyStreakBonus,
      streakMax: cfg.dailyStreakMax,
    });

    if (!result.ok) {
      throw new UserError(
        `Đạo hữu đã điểm danh hôm nay rồi! Quay lại ${formatTimestamp(result.nextAvailableAt, 'R')}.`,
      );
    }

    await tx.wallet.update({
      where: { userId },
      data: {
        wallet: { increment: result.reward },
        dailyStreak: result.newStreak,
        lastDailyAt: now,
      },
    });
    await tx.transaction.create({
      data: {
        userId,
        amount: result.reward,
        type: 'DAILY',
        reason: `Điểm danh tông môn (chuỗi ${result.newStreak} ngày)`,
      },
    });

    return {
      reward: result.reward,
      streak: result.newStreak,
      streakBroken: result.streakBroken,
    };
  });
}

export async function claimWeekly(userId: string): Promise<{
  reward: number;
  streak: number;
  streakBroken: boolean;
}> {
  const cfg = await getGuildConfig();
  const now = new Date();

  return await prisma.$transaction(async (tx) => {
    const current = await tx.wallet.upsert({
      where: { userId },
      create: { userId },
      update: {},
    });

    const result = computeStreakClaim({
      lastClaimAt: current.lastWeeklyAt,
      currentStreak: current.weeklyStreak,
      now,
      cycleSec: WEEKLY_CYCLE_SEC,
      graceSec: WEEKLY_GRACE_SEC,
      baseAmount: cfg.weeklyBaseAmount,
      streakBonus: cfg.weeklyStreakBonus,
      streakMax: cfg.weeklyStreakMax,
    });

    if (!result.ok) {
      throw new UserError(
        `Đạo hữu đã nhận bổng lộc tuần này rồi! Quay lại ${formatTimestamp(result.nextAvailableAt, 'R')}.`,
      );
    }

    await tx.wallet.update({
      where: { userId },
      data: {
        wallet: { increment: result.reward },
        weeklyStreak: result.newStreak,
        lastWeeklyAt: now,
      },
    });
    await tx.transaction.create({
      data: {
        userId,
        amount: result.reward,
        type: 'WEEKLY',
        reason: `Điểm danh tuần (chuỗi ${result.newStreak} tuần)`,
      },
    });

    return {
      reward: result.reward,
      streak: result.newStreak,
      streakBroken: result.streakBroken,
    };
  });
}

export async function performWork(userId: string): Promise<{ reward: number; task: string }> {
  const cfg = await getGuildConfig();
  const now = new Date();

  return await prisma.$transaction(async (tx) => {
    const current = await tx.wallet.upsert({
      where: { userId },
      create: { userId },
      update: {},
    });

    if (current.lastWorkAt) {
      const nextAt = current.lastWorkAt.getTime() + cfg.workCooldownSec * 1000;
      if (now.getTime() < nextAt) {
        throw new UserError(
          `Đạo hữu đang nghỉ ngơi sau nhiệm vụ trước! Thử lại ${formatTimestamp(new Date(nextAt), 'R')}.`,
        );
      }
    }

    const reward = randomInt(cfg.workMinAmount, cfg.workMaxAmount);
    const task = pickOne(WORK_TASKS);

    await tx.wallet.update({
      where: { userId },
      data: {
        wallet: { increment: reward },
        lastWorkAt: now,
      },
    });
    await tx.transaction.create({
      data: {
        userId,
        amount: reward,
        type: 'WORK',
        reason: `Nhiệm vụ tông môn`,
      },
    });

    return { reward, task };
  });
}

export interface RobAttemptResult {
  outcome: 'blocked_lock' | 'success' | 'fail';
  effectiveRate: number;
  amount: number;
  robberRealmOrder: number;
  targetRealmOrder: number;
  targetSecluded: boolean;
}

export async function attemptRob(robberId: string, targetId: string): Promise<RobAttemptResult> {
  if (robberId === targetId) {
    throw new UserError('Đạo hữu không thể tự cướp chính mình!');
  }

  const cfg = await getGuildConfig();
  const now = new Date();
  const minRobberWallet = Math.max(1, Math.floor(cfg.robMinTargetWallet / 2));

  const [{ ladder }, robberCult, targetCult, lockEffect] = await Promise.all([
    getRealmsAndLadder(),
    prisma.cultivator.findUnique({ where: { userId: robberId } }),
    prisma.cultivator.findUnique({ where: { userId: targetId } }),
    prisma.activeEffect.findFirst({
      where: { userId: targetId, effectType: 'WALLET_LOCK', expiresAt: { gt: now } },
    }),
  ]);

  const robberRealmOrder = robberCult ? (getStepForLevel(robberCult.level, ladder)?.realmOrder ?? 0) : 0;
  const targetRealmOrder = targetCult ? (getStepForLevel(targetCult.level, ladder)?.realmOrder ?? 0) : 0;
  const targetSecluded = targetCult ? isSecluded(targetCult, now) : false;
  const targetLocked = Boolean(lockEffect);

  return await prisma.$transaction(async (tx) => {
    const robber = await tx.wallet.upsert({
      where: { userId: robberId },
      create: { userId: robberId },
      update: {},
    });
    const target = await tx.wallet.upsert({
      where: { userId: targetId },
      create: { userId: targetId },
      update: {},
    });

    if (robber.lastRobAt) {
      const nextAt = robber.lastRobAt.getTime() + cfg.robCooldownSec * 1000;
      if (now.getTime() < nextAt) {
        throw new UserError(
          `Đạo hữu chưa thu liễm sát khí! Có thể cướp đoạt lại ${formatTimestamp(new Date(nextAt), 'R')}.`,
        );
      }
    }

    if (robber.wallet < minRobberWallet) {
      throw new UserError(
        `Đạo hữu cần mang ít nhất ${formatMoney(minRobberWallet, cfg.currencyEmoji, cfg.currencyName)} trong túi để đi cướp đoạt (đề phòng bồi thường khi thất bại).`,
      );
    }

    if (target.wallet < cfg.robMinTargetWallet) {
      throw new UserError(
        `Đối phương có ít hơn ${formatMoney(cfg.robMinTargetWallet, cfg.currencyEmoji, cfg.currencyName)} trong túi, không đáng để ra tay.`,
      );
    }

    const res = computeRobOutcome({
      robberWallet: robber.wallet,
      targetWallet: target.wallet,
      robberRealmOrder,
      targetRealmOrder,
      targetSecluded,
      targetLocked,
      cfg,
    });

    // Record cooldown even when blocked by a wallet lock so players cannot probe locks for free.
    if (res.outcome === 'blocked_lock') {
      await tx.wallet.update({
        where: { userId: robberId },
        data: { lastRobAt: now },
      });
    } else if (res.outcome === 'success') {
      await tx.wallet.update({
        where: { userId: targetId },
        data: { wallet: { decrement: res.amount } },
      });
      await tx.wallet.update({
        where: { userId: robberId },
        data: { wallet: { increment: res.amount }, lastRobAt: now },
      });
      await tx.transaction.createMany({
        data: [
          { userId: robberId, amount: res.amount, type: 'ROB', reason: `Cướp đoạt từ ${targetId}` },
          { userId: targetId, amount: -res.amount, type: 'ROB', reason: `Bị ${robberId} cướp đoạt` },
        ],
      });
    } else {
      await tx.wallet.update({
        where: { userId: robberId },
        data: { wallet: { decrement: res.amount }, lastRobAt: now },
      });
      if (res.amount > 0) {
        await tx.wallet.update({
          where: { userId: targetId },
          data: { wallet: { increment: res.amount } },
        });
      }
      await tx.transaction.createMany({
        data: [
          {
            userId: robberId,
            amount: -res.amount,
            type: 'ROB',
            reason: `Cướp đoạt ${targetId} thất bại`,
          },
          {
            userId: targetId,
            amount: res.amount,
            type: 'ROB',
            reason: `Nhận bồi thường từ ${robberId}`,
          },
        ],
      });
    }

    return {
      ...res,
      robberRealmOrder,
      targetRealmOrder,
      targetSecluded,
    };
  });
}

export async function adminGiveMoney(userId: string, amount: number, actorId: string): Promise<Wallet> {
  return await creditWallet(userId, amount, 'ADMIN', `Quản trị viên ${actorId} cộng linh thạch`);
}

export async function adminTakeMoney(
  userId: string,
  amount: number,
  actorId: string,
): Promise<{ wallet: Wallet; takenFromWallet: number; takenFromBank: number }> {
  const safeAmount = Math.floor(amount);
  if (safeAmount <= 0) {
    return { wallet: await getOrCreateWallet(userId), takenFromWallet: 0, takenFromBank: 0 };
  }

  return await prisma.$transaction(async (tx) => {
    const current = await tx.wallet.upsert({
      where: { userId },
      create: { userId },
      update: {},
    });

    const fromWallet = Math.min(current.wallet, safeAmount);
    const remaining = safeAmount - fromWallet;
    const fromBank = Math.min(current.bank, remaining);
    const totalTaken = fromWallet + fromBank;

    const updated = await tx.wallet.update({
      where: { userId },
      data: {
        wallet: { decrement: fromWallet },
        bank: { decrement: fromBank },
      },
    });
    if (totalTaken > 0) {
      await tx.transaction.create({
        data: {
          userId,
          amount: -totalTaken,
          type: 'ADMIN',
          reason: `Quản trị viên ${actorId} trừ linh thạch (túi: ${fromWallet}, động phủ: ${fromBank})`,
        },
      });
    }
    return { wallet: updated, takenFromWallet: fromWallet, takenFromBank: fromBank };
  });
}

export async function adminResetWallet(userId: string, actorId: string): Promise<Wallet> {
  return await prisma.$transaction(async (tx) => {
    const current = await tx.wallet.upsert({
      where: { userId },
      create: { userId },
      update: {},
    });
    const total = current.wallet + current.bank;
    const updated = await tx.wallet.update({
      where: { userId },
      data: { wallet: 0, bank: 0 },
    });
    if (total > 0) {
      await tx.transaction.create({
        data: {
          userId,
          amount: -total,
          type: 'ADMIN',
          reason: `Quản trị viên ${actorId} đặt lại tài sản`,
        },
      });
    }
    return updated;
  });
}
