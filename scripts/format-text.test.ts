import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import { formatAs } from './format-text.js';

describe('formatAs', () => {
  const roots: string[] = [];
  afterAll(() => {
    for (const root of roots) rmSync(root, { recursive: true, force: true });
  });

  it('uses the configuration of the root for a path in a directory that does not exist', () => {
    const root = mkdtempSync(join(tmpdir(), 'format-as-'));
    roots.push(root);
    mkdirSync(root, { recursive: true });
    writeFileSync(
      join(root, '.prettierrc.json'),
      JSON.stringify({ semi: false, singleQuote: true }),
    );
    const out = formatAs(join(root, 'none/at/all/q.ts'), 'const a = "x";\n', root);
    expect(out).toBe("const a = 'x'\n");
  });
});
