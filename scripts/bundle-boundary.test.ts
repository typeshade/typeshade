import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, describe, expect, it, vi } from 'bun:test';
import { exitCodeOf, importSpecifiersOf } from './bundle-boundary.js';
import { closeParser, parseText } from './bundle-boundary/parse.js';

const dir = mkdtempSync(join(tmpdir(), 'bundle-boundary-'));

afterAll(async () => {
  await closeParser();
  rmSync(dir, { recursive: true, force: true });
});

describe('importSpecifiersOf', () => {
  it('reads imports, re-exports and import() calls, and no specifier of a comment or a string', async () => {
    const file = join(dir, 'imports.ts');
    writeFileSync(
      file,
      [
        "import { a } from './a.js';",
        "import type { B } from './b.js';",
        "export { c } from './c.js';",
        "export * from './d.js';",
        "export const load = () => import('./e.js');",
        "export type F = typeof import('./f.js');",
        "// import { g } from './g.js';",
        'export const text = "import { h } from \'./h.js\'";',
        '',
      ].join('\n'),
    );
    expect((await importSpecifiersOf(file)).sort()).toEqual([
      './a.js',
      './b.js',
      './c.js',
      './d.js',
      './e.js',
      './f.js',
    ]);
  });
});

describe('exitCodeOf', () => {
  it('exits 0 for a run without failures, and 1 for a failure count', async () => {
    expect(await exitCodeOf(async () => 0)).toBe(0);
    expect(await exitCodeOf(async () => 3)).toBe(1);
  });

  it('exits 1, and prints the error, when the run throws', async () => {
    const print = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    try {
      expect(
        await exitCodeOf(async () => {
          throw new Error('the gate broke');
        }),
      ).toBe(1);
      expect(print).toHaveBeenCalledWith(expect.objectContaining({ message: 'the gate broke' }));
    } finally {
      print.mockRestore();
    }
  });
});

describe('parseText', () => {
  it('leaves the tree readable after it returns', async () => {
    const file = await parseText('a.ts', "import type { B } from './b.js';\nexport const a = 1;");
    expect(file.statements).toHaveLength(2);
    expect(file.statements[1]!.getText(file)).toBe('export const a = 1;');
  });
});
