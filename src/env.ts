import 'dotenv/config';
import { z } from 'zod';

const snowflake = z
  .string()
  .regex(/^\d{17,20}$/, 'Must be a valid Discord snowflake ID (17-20 digits)');

const envSchema = z.object({
  DISCORD_TOKEN: z.string().min(1, 'DISCORD_TOKEN is required'),
  CLIENT_ID: snowflake,
  GUILD_ID: snowflake,
  OWNER_ID: snowflake,
  DATABASE_URL: z.string().min(1).default('file:../data/bot.db'),
  LOG_LEVEL: z
    .enum(['trace', 'debug', 'info', 'warn', 'error', 'fatal'])
    .default('info'),
  NODE_ENV: z.enum(['development', 'production', 'test']).default('development'),
});

export type Env = z.infer<typeof envSchema>;

let cachedEnv: Env | null = null;

export function loadEnv(): Env {
  if (cachedEnv) return cachedEnv;

  const parsed = envSchema.safeParse(process.env);
  if (!parsed.success) {
    const details = parsed.error.issues
      .map((issue) => `  - ${issue.path.join('.')}: ${issue.message}`)
      .join('\n');
    console.error(`Invalid environment configuration:\n${details}`);
    console.error('Copy .env.example to .env and fill in the required values.');
    process.exit(1);
  }

  cachedEnv = parsed.data;
  return cachedEnv;
}
