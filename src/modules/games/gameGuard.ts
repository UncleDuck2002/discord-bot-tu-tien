import { UserError } from '../../core/errors.js';
import { getGuildConfig } from '../../db/configService.js';
import { formatMoney } from '../../utils/format.js';
import { assertNotSecluded } from '../cultivation/cultivationService.js';

const activeGameSessions = new Set<string>();

export async function ensureCanPlayGame(userId: string): Promise<void> {
  await assertNotSecluded(userId);
}

export async function validateBetAmount(amount: number): Promise<{ bet: number; emoji: string; currencyName: string }> {
  const cfg = await getGuildConfig();
  const safeBet = Math.floor(amount);
  if (!Number.isSafeInteger(safeBet) || safeBet < cfg.betMin || safeBet > cfg.betMax) {
    throw new UserError(
      `Mức cược phải nằm trong khoảng ${formatMoney(cfg.betMin, cfg.currencyEmoji, cfg.currencyName)} – ${formatMoney(cfg.betMax, cfg.currencyEmoji, cfg.currencyName)}.`,
    );
  }
  return { bet: safeBet, emoji: cfg.currencyEmoji, currencyName: cfg.currencyName };
}

export function isUserInGame(userId: string): boolean {
  return activeGameSessions.has(userId);
}

export function lockGameSession(...userIds: string[]): void {
  for (const id of userIds) {
    if (activeGameSessions.has(id)) {
      throw new UserError(
        id === userIds[0]
          ? 'Đạo hữu đang có một ván chơi tương tác khác chưa kết thúc!'
          : `<@${id}> đang bận trong một ván chơi khác!`,
      );
    }
  }
  for (const id of userIds) {
    activeGameSessions.add(id);
  }
}

export function unlockGameSession(...userIds: string[]): void {
  for (const id of userIds) {
    activeGameSessions.delete(id);
  }
}
