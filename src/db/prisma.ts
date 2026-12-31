import fs from 'node:fs';
import path from 'node:path';
import { parse } from 'dotenv';
import { PrismaClient } from '@prisma/client';
import { logger } from '../logger.js';
import { d1Client } from './d1.js';

const backend = process.env.DB_BACKEND ?? 'sqlite';
if (!['sqlite', 'd1'].includes(backend)) throw Error('Expected DB_BACKEND=sqlite or d1');
export const usingD1 = backend === 'd1';
if (!usingD1) fs.mkdirSync(path.resolve(process.cwd(), 'data'), { recursive: true });
export function workerSecret(): string {
  if (process.env.D1_WORKER_SECRET) return process.env.D1_WORKER_SECRET;
  const file = path.resolve('worker', '.env.secret');
  if (!fs.existsSync(file)) throw Error('Missing D1_WORKER_SECRET or worker/.env.secret');
  return parse(fs.readFileSync(file)).BOT_SECRET ?? '';
}
export const prisma = usingD1
  ? d1Client(process.env.D1_WORKER_URL ?? '', workerSecret())
  : new PrismaClient();

export async function initDatabase(): Promise<void> {
  await prisma.$connect();
  if (usingD1) {
    logger.info('Connected to Cloudflare D1 through Worker');
    return;
  }
  // Enable WAL mode for better concurrency and crash resilience on SQLite.
  await prisma.$queryRawUnsafe('PRAGMA journal_mode = WAL;');
  await prisma.$queryRawUnsafe('PRAGMA foreign_keys = ON;');
  logger.info('SQLite database connected (WAL mode enabled)');
}

export async function closeDatabase(): Promise<void> {
  await prisma.$disconnect();
}
