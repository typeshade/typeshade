import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import type { BunBundler } from '../../scripts/bun-build/types.js';

const PACKAGE = fileURLToPath(new URL('.', import.meta.url));
const ROOT = fileURLToPath(new URL('../..', import.meta.url));

const versionOf = (path: string): string =>
  (JSON.parse(readFileSync(path, 'utf8')) as { version: string }).version;

function commit(): string {
  try {
    return execFileSync('git', ['-C', ROOT, 'rev-parse', '--short', 'HEAD'], {
      encoding: 'utf8',
    }).trim();
  } catch {
    return 'unknown commit';
  }
}

const bun = (globalThis as { Bun?: BunBundler }).Bun;
if (bun === undefined) throw new Error('packages/mcp/build.ts runs under Bun only');

const result = await bun.build({
  entrypoints: [`${PACKAGE}src/stdio.ts`],
  naming: 'index.js',
  outdir: `${PACKAGE}dist`,
  target: 'node',
  format: 'esm',
  external: ['typescript', '@modelcontextprotocol/server', 'zod'],
  define: {
    __TYPESHADE_MCP_VERSION__: JSON.stringify(versionOf(`${PACKAGE}package.json`)),
    __TYPESHADE_COMPILER__: JSON.stringify(`${versionOf(`${ROOT}package.json`)} (${commit()})`),
  },
});

if (!result.success) {
  for (const log of result.logs) console.error(log);
  process.exit(1);
}
