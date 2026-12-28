import { describe, expect, test } from 'bun:test';
import { sourceHash } from './source-hash.js';

const files: Record<string, string> = {
  'a.ts': "import { b } from './lib/b.js';",
  'lib/b.ts': 'export const b = 1;',
};
const read = (from: Record<string, string>) => (path: string) => from[path];

describe('sourceHash', () => {
  test('moves when an imported example file changes', () => {
    const before = sourceHash(['a.ts'], read(files));
    const after = sourceHash(['a.ts'], read({ ...files, 'lib/b.ts': 'export const b = 2;' }));
    expect(after).not.toBe(before);
  });

  test('ignores a file that the example does not import', () => {
    expect(sourceHash(['a.ts'], read({ ...files, 'c.ts': '' }))).toBe(
      sourceHash(['a.ts'], read(files)),
    );
  });

  test('ignores an import that leaves the examples directory', () => {
    const outside = { 'x.ts': "import { y } from '../src/y.js';" };
    expect(() => sourceHash(['x.ts'], read(outside))).not.toThrow();
  });
});
