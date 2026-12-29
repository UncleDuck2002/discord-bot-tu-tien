import fs from 'node:fs';
import path from 'node:path';
import pino from 'pino';
import { loadEnv } from './env.js';

const logsDir = path.resolve(process.cwd(), 'logs');
fs.mkdirSync(logsDir, { recursive: true });

const env = loadEnv();

const targets: pino.TransportTargetOptions[] = [
  {
    target: 'pino/file',
    level: env.LOG_LEVEL,
    options: {
      destination: path.join(logsDir, 'bot.log'),
      mkdir: true,
    },
  },
];

if (env.NODE_ENV !== 'production') {
  targets.push({
    target: 'pino-pretty',
    level: env.LOG_LEVEL,
    options: {
      colorize: true,
      translateTime: 'SYS:yyyy-mm-dd HH:MM:ss',
      ignore: 'pid,hostname',
    },
  });
} else {
  targets.push({
    target: 'pino/file',
    level: env.LOG_LEVEL,
    options: { destination: 1 },
  });
}

export const logger = pino({
  level: env.LOG_LEVEL,
  transport: { targets },
});
