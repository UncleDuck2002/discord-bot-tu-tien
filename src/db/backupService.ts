import fs from 'node:fs';
import path from 'node:path';
import dayjs from 'dayjs';
import { logger } from '../logger.js';
import { pruneOldBackups } from './backupRetention.js';
import { getGuildConfig, updateGuildConfig } from './configService.js';
import { prisma, usingD1 } from './prisma.js';
import { UserError } from '../core/errors.js';

export { pruneOldBackups };

export const BACKUP_DIR = path.resolve(process.cwd(), 'data', 'backups');
const BACKUP_INTERVAL_MS = 24 * 60 * 60 * 1000;

export interface BackupResult {
  fileName: string;
  filePath: string;
  sizeBytes: number;
  keptCount: number;
  prunedCount: number;
}

/**
 * Create a hot, consistent SQLite backup using `VACUUM INTO`.
 */
export async function createDatabaseBackup(): Promise<BackupResult> {
  if (usingD1) throw new UserError('D1 đang hoạt động. Dùng Cloudflare D1 Time Travel hoặc xuất dữ liệu qua Cloudflare CLI.');
  fs.mkdirSync(BACKUP_DIR, { recursive: true });
  const cfg = await getGuildConfig();
  const stamp = dayjs().format('YYYYMMDD-HHmmss');
  const fileName = `bot-${stamp}.db`;
  const filePath = path.join(BACKUP_DIR, fileName);

  // SQLite VACUUM INTO expects a quoted string literal with forward slashes or escaped backslashes.
  const sqlitePath = filePath.replace(/\\/g, '/').replace(/'/g, "''");
  await prisma.$executeRawUnsafe(`VACUUM INTO '${sqlitePath}';`);

  await updateGuildConfig({ lastBackupAt: new Date() });

  const stats = fs.statSync(filePath);
  const { keptCount, prunedCount } = pruneOldBackups(BACKUP_DIR, cfg.backupRetention, (name, err) =>
    logger.warn({ err, name }, 'Failed to prune old backup file'),
  );

  logger.info(
    { fileName, sizeBytes: stats.size, keptCount, prunedCount },
    'SQLite database backup created',
  );

  return {
    fileName,
    filePath,
    sizeBytes: stats.size,
    keptCount,
    prunedCount,
  };
}

/** Scheduled check (hourly): create a backup when >= 24h have elapsed since the last one. */
export async function runScheduledBackupIfDue(): Promise<void> {
  if (usingD1) return;
  const cfg = await getGuildConfig();
  const now = Date.now();
  if (!cfg.lastBackupAt || now - cfg.lastBackupAt.getTime() >= BACKUP_INTERVAL_MS) {
    await createDatabaseBackup();
  }
}
