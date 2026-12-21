// Runs a TypeScript script of this repository under Node: `node --import ./scripts/node/register.mjs <file>.ts`.
// A script that loads the front end runs here because the native sync transport of
// `typescript/sync` fails under Bun (change 0198, "Bun and the transport").
// Bun's own bundler stays reachable through `scripts/bun-build/`.
import { existsSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { transform } from 'esbuild';

const RELATIVE = /^(\.{1,2}\/|\/|file:)/;
const TS_FOR = { '.js': '.ts', '.mjs': '.mts', '.jsx': '.tsx' };

function sourceFor(specifier, parentURL) {
  if (!RELATIVE.test(specifier) || parentURL === undefined) return undefined;
  const url = new URL(specifier, parentURL);
  if (url.protocol !== 'file:') return undefined;
  const path = fileURLToPath(url);
  for (const [from, to] of Object.entries(TS_FOR)) {
    if (path.endsWith(from) && !existsSync(path)) {
      const candidate = path.slice(0, -from.length) + to;
      if (existsSync(candidate)) return new URL(candidate, 'file:///');
    }
  }
  if (!/\.[a-z]+$/.test(path)) {
    for (const suffix of ['.ts', '/index.ts']) {
      if (existsSync(path + suffix)) return new URL(path + suffix, 'file:///');
    }
  }
  return undefined;
}

export async function resolve(specifier, context, nextResolve) {
  const mapped = sourceFor(specifier, context.parentURL);
  if (mapped !== undefined) return { url: mapped.href, shortCircuit: true, format: 'module' };
  return nextResolve(specifier, context);
}

export async function load(url, context, nextLoad) {
  if (url.startsWith('file:') && /\.m?tsx?$/.test(url)) {
    const path = fileURLToPath(url);
    const { code } = await transform(readFileSync(path, 'utf8'), {
      loader: path.endsWith('x') ? 'tsx' : 'ts',
      format: 'esm',
      target: 'node22',
      sourcefile: path,
      sourcemap: 'inline',
    });
    return { format: 'module', source: code, shortCircuit: true };
  }
  if (
    url.startsWith('file:') &&
    url.endsWith('.json') &&
    context.importAttributes?.type === undefined
  ) {
    const text = readFileSync(fileURLToPath(url), 'utf8');
    return { format: 'module', source: `export default ${text};`, shortCircuit: true };
  }
  return nextLoad(url, context);
}
