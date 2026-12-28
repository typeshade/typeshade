import { fileURLToPath } from 'node:url';
import type { BunBundler } from '../../scripts/bun-build/types.js';

const PACKAGE = fileURLToPath(new URL('.', import.meta.url));

const bun = (globalThis as { Bun?: BunBundler }).Bun;
if (bun === undefined) throw new Error('packages/prettier-plugin/build.ts runs under Bun only');

const result = await bun.build({
  entrypoints: [`${PACKAGE}src/prettier-plugin.ts`],
  naming: 'index.js',
  outdir: `${PACKAGE}dist`,
  target: 'node',
  format: 'esm',
  external: ['prettier', 'typescript'],
});

if (!result.success) {
  for (const log of result.logs) console.error(log);
  process.exit(1);
}
