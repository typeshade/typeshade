import { readdirSync, readFileSync } from 'node:fs';
import { join, posix, relative, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'bun:test';

const SRC = fileURLToPath(new URL('../../', import.meta.url));

function sourceFiles(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) return entry.name === 'testing' ? [] : sourceFiles(path);
    return entry.name.endsWith('.ts') && !entry.name.endsWith('.test.ts') ? [path] : [];
  });
}

const specifiers = (text: string): string[] =>
  [...text.matchAll(/(?:\bfrom|\bimport)\s*\(?\s*['"]([^'"]+)['"]/g)].map((m) => m[1]!);

const layersInto = (into: string): string[] =>
  [
    ...new Set(
      sourceFiles(SRC)
        .map((path) => relative(SRC, path).split(sep).join('/'))
        .filter(
          (path) =>
            !path.startsWith(into) &&
            specifiers(readFileSync(join(SRC, path), 'utf8')).some(
              (s) => s.startsWith('.') && posix.join(posix.dirname(path), s).startsWith(into),
            ),
        )
        .map((path) => /^(?:compiler\/results|[^/]+)/.exec(path)![0]),
    ),
  ].sort();

describe('the comparison of results stays out of a browser bundle (change 0229)', () => {
  it('only its comparison imports src/core/results/', () => {
    expect(layersInto('core/results/')).toEqual(['compiler/results']);
  });

  it('only the command imports src/compiler/results/', () => {
    expect(layersInto('compiler/results/')).toEqual(['cli']);
  });
});
