import { bindings, defineConfig } from 'cf/config';
import * as entrypoint from './index.ts' with { type: 'cf-worker' };
export default defineConfig({
  worker: {
    name: 'cultivation-d1',
    entrypoint,
    compatibilityDate: '2026-12-01',
    env: {
      DB: bindings.d1({
        name: 'cultivation-bot',
        id: process.env.D1_DATABASE_ID ?? '00000000-0000-4000-8000-000000000001',
      }),
    },
  },
});
