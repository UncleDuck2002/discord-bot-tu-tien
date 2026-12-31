import { existsSync, readFileSync } from 'node:fs';
import { parseEnv } from 'node:util';
import { bindings, defineConfig } from 'cf/config';
import * as entrypoint from './index.ts' with { type: 'cf-worker' };

const local = existsSync('.env.d1') ? parseEnv(readFileSync('.env.d1', 'utf8')) : {};
const databaseId = process.env.D1_DATABASE_ID ?? local.D1_DATABASE_ID;
if (!databaseId || !/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(databaseId)) {
  throw new Error('Set D1_DATABASE_ID in worker/.env.d1 or the environment before building.');
}

export default defineConfig({
  worker: {
    name: 'cultivation-d1',
    entrypoint,
    compatibilityDate: '2026-12-01',
    env: {
      DB: bindings.d1({
        name: 'cultivation-bot',
        id: databaseId,
      }),
    },
  },
});
