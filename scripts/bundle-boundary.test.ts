import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import { importSpecifiersOf } from './bundle-boundary.js';

const dir = mkdtempSync(join(tmpdir(), 'bundle-boundary-'));

afterAll(() => {
  rmSync(dir, { recursive: true, force: true });
});

describe('importSpecifiersOf', () => {
  it('reads imports, re-exports and import() calls, and no specifier of a comment or a string', () => {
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
    expect(importSpecifiersOf(file).sort()).toEqual([
      './a.js',
      './b.js',
      './c.js',
      './d.js',
      './e.js',
      './f.js',
    ]);
  });
});
