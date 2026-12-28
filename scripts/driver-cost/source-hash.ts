import { createHash } from 'node:crypto';
import { posix } from 'node:path';

export type ReadSource = (path: string) => string | undefined;

const IMPORT = /(?:\bfrom\s*|\bimport\s*\(?\s*)["'](\.{1,2}\/[^"']+)["']/g;

function resolveImport(from: string, specifier: string, read: ReadSource): string | undefined {
  const path = posix.join(posix.dirname(from), specifier);
  return [path, path.replace(/\.js$/, '.ts'), `${path}.ts`].find((p) => read(p) !== undefined);
}

export function sourceHash(files: readonly string[], read: ReadSource): string {
  const seen = new Map<string, string>();
  const pending = [...files];
  while (pending.length > 0) {
    const file = pending.pop()!;
    if (seen.has(file)) continue;
    const text = read(file);
    if (text === undefined) throw new Error(`no source at ${file}`);
    seen.set(file, text);
    for (const [, specifier] of text.matchAll(IMPORT)) {
      const next = resolveImport(file, specifier!, read);
      if (next !== undefined && !next.startsWith('..')) pending.push(next);
    }
  }
  const hash = createHash('sha256');
  for (const file of [...seen.keys()].sort()) hash.update(`${file}\0${seen.get(file)!}\0`);
  return hash.digest('hex').slice(0, 16);
}
