import { randomUUID } from 'node:crypto';
import { prisma } from '../../db/prisma.js';
import { creditWallet, debitInTransaction } from '../economy/economyService.js';

export async function placeStakes(players: string[], amount: number, reason: string) {
  const sessionId = randomUUID();
  await prisma.$transaction(async (tx) => {
    for (const userId of players) {
      await tx.gameStake.create({ data: { userId, sessionId, amount } });
      await debitInTransaction(tx, userId, amount, 'GAME', reason);
    }
  });
  return sessionId;
}

export async function doubleStake(sessionId: string, userId: string, amount: number) {
  await prisma.$transaction(async (tx) => {
    await tx.gameStake.update({
      where: { userId, sessionId, amount },
      data: { amount: { increment: amount } },
    });
    await debitInTransaction(tx, userId, amount, 'GAME', 'Double Blackjack');
  });
}

type Result = { userId: string; amount: number; reason: string };

// Deleting the session and paying out share one transaction. A second callback
// or a restart cannot pay an already resolved hand.
export function settleStakes(sessionId: string, result?: Result) {
  return prisma.$transaction(async (tx) => {
    const stakes = await tx.gameStake.findMany({ where: { sessionId } });
    if (!stakes.length) return false;
    if (result && !stakes.some((s) => s.userId === result.userId))
      throw new Error('Unknown winner');
    await tx.gameStake.deleteMany({ where: { sessionId } });
    if (result) {
      if (result.amount > 0)
        await creditWallet(result.userId, result.amount, 'GAME', result.reason, tx);
    } else {
      for (const stake of stakes) {
        await creditWallet(
          stake.userId,
          stake.amount,
          'GAME',
          'Hoàn cược ván chưa phân thắng bại',
          tx,
        );
      }
    }
    return true;
  });
}

// Run once before connecting the single bot instance, never from a reconnect event.
export async function refundInterruptedGames() {
  const sessions = await prisma.gameStake.findMany({
    select: { sessionId: true },
    distinct: ['sessionId'],
  });
  for (const { sessionId } of sessions) await settleStakes(sessionId);
  return sessions.length;
}
