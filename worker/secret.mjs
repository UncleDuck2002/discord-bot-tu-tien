import { randomBytes } from 'node:crypto';
import { writeFileSync } from 'node:fs';
import { URL } from 'node:url';

// Never print the bearer token, include the Discord .env or overwrite a live key.
writeFileSync(
  new URL('./.env.secret', import.meta.url),
  'BOT_SECRET=' + randomBytes(32).toString('hex') + '\n',
  { flag: 'wx', mode: 0o600 },
);
