import fs from 'node:fs';
import path from 'node:path';
import { PrismaClient } from '@prisma/client';
import { logger } from '../logger.js';

const dataDir = path.resolve(process.cwd(), 'data');
fs.mkdirSync(dataDir, { recursive: true });

export const prisma = new PrismaClient();

export async function initDatabase(): Promise<void> {
  await prisma.$connect();
  // Enable WAL mode for better concurrency and crash resilience on SQLite.
  await prisma.$queryRawUnsafe('PRAGMA journal_mode = WAL;');
  await prisma.$queryRawUnsafe('PRAGMA foreign_keys = ON;');
  logger.info('SQLite database connected (WAL mode enabled)');
}

export async function closeDatabase(): Promise<void> {
  await prisma.$disconnect();
}
