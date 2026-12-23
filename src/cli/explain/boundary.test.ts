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

const importers = (into: string): string[] =>
  sourceFiles(SRC)
    .map((path) => relative(SRC, path).split(sep).join('/'))
    .filter((path) =>
      specifiers(readFileSync(join(SRC, path), 'utf8')).some(
        (s) => s.startsWith('.') && posix.join(posix.dirname(path), s).startsWith(into),
      ),
    );

describe('the cost report stays out of a browser bundle', () => {
  it('only src/cli/ imports src/core/explain/', () => {
    const from = importers('core/explain/').filter((path) => !path.startsWith('core/explain/'));
    expect(from.length).toBeGreaterThan(0);
    expect(from.filter((path) => !path.startsWith('cli/'))).toEqual([]);
  });

  it('no module outside src/cli/ imports src/cli/', () => {
    const from = importers('cli/');
    expect(from).toContain('cli/run.ts');
    expect(from.filter((path) => !path.startsWith('cli/'))).toEqual([]);
  });
});
