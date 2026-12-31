import { Miniflare, convertV4MiniflareOptions } from 'miniflare';
import { build } from 'esbuild';
import { readFileSync, readdirSync } from 'node:fs';
import { d1Client } from '../src/db/d1.js';

export async function simulateD1() {
  const bundle = await build({
    entryPoints: ['worker/index.ts'],
    bundle: true,
    write: false,
    format: 'esm',
  });
  const secret = 'local-test-'.repeat(4);
  const mf = new Miniflare(
    convertV4MiniflareOptions({
      modules: true,
      script: bundle.outputFiles[0]!.text,
      compatibilityDate: '2026-12-01',
      d1Databases: ['DB'],
      bindings: { BOT_SECRET: secret },
    }),
  );
  try {
    const binding = await mf.getD1Database('DB');
    for (const name of readdirSync('worker/migrations')
      .filter((f) => f.endsWith('.sql'))
      .sort()) {
      const sql = readFileSync('worker/migrations/' + name, 'utf8');
      for (const statement of sql.split(';').filter((s) => s.trim()))
        await binding.prepare(statement).run();
    }
    const endpoint = 'http://localhost/v1';
    let drop = false;
    let requests = 0;
    const dispatch: typeof fetch = async (url, init) => {
      requests++;
      const result = await mf.dispatchFetch(
        String(url),
        init as Parameters<typeof mf.dispatchFetch>[1],
      );
      if (drop && String(init?.body).includes('"changes"')) {
        drop = false;
        throw Error('Lost reply');
      }
      if (!result.ok) throw Error('Worker response ' + result.status);
      return new Response(await result.text(), { status: result.status });
    };
    const client = d1Client(endpoint, secret, dispatch);
    return {
      prisma: Object.assign(client, {
        $executeRawUnsafe: (sql: string) => binding.prepare(sql).run(),
      }),
      mf,
      requestCount: () => requests,
      binding,
      directory: async (directory: unknown) =>
        dispatch(endpoint, {
          method: 'POST',
          headers: { authorization: 'Bearer ' + secret },
          body: JSON.stringify({ directory }),
        }),
      dropNextCommit: () => {
        drop = true;
      },
      cleanup: () => mf.dispose(),
    };
  } catch (e) {
    await mf.dispose();
    throw e;
  }
}
