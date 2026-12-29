import { readdirSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'bun:test';

const SRC = fileURLToPath(new URL('.', import.meta.url));
const OWNER = 'core/ir/lanes.ts';

const DECODERS: readonly RegExp[] = [
  /(?<!startsWith\()(['"])(?:xyzw|rgba|xyzwrgba)\1/,
  /\[(?:[xyzw]{3,4}|[rgba]{4}|xyzwrgba|rgbaxyzw)\]/,
  /(['"])(?:x\1, ?\1y\1, ?\1z|r\1, ?\1g\1, ?\1b)\1/,
  /\b(?:x: ?0, ?y: ?1|r: ?0, ?g: ?1)\b/,
  /\br: ?'x'/,
  /(['"])(?:xyz|rgb|xy|rg)\1\.(?:indexOf|includes|charAt)\(/,
  /\[(['"])[xr]\1, ?(['"])[yg]\2\]\.(?:indexOf|includes)\(/,
  /\[(?:x-z|x-zw|w-z)\]/,
  /\bcase '[rgb]':/,
  /\bfield === '[rgba]'/,
];

const ALLOWED: Readonly<Record<string, string>> = {
  'core/fp64/df64-lib/derived-matrix.ts':
    'the pairs of lanes of a determinant, which it writes and never reads from a node',
  'language-service/docs/parameter-names/vector-constructors.ts':
    'the parameter names that the documentation of a constructor shows',
};

const files = readdirSync(SRC, { recursive: true, encoding: 'utf8' })
  .map((file) => file.replaceAll('\\', '/'))
  .filter((file) => file.endsWith('.ts') && !/\.(?:test|spec|d)\.ts$/.test(file));

const decodes = (text: string): readonly string[] =>
  text
    .replace(/,\n\s*(?=[ygzbwa]: )/g, ', ')
    .split('\n')
    .filter((line) => DECODERS.some((pattern) => pattern.test(line)));

describe('one module knows the letters of a vector lane', () => {
  it('finds each form of a private table', () => {
    for (const line of [
      "const k = 'xyzw'.indexOf(field);",
      "const LETTERS = ['r', 'g', 'b', 'a'];",
      'if (/^[xyzwrgba]{1,4}$/.test(name)) return;',
      'const isSwizzle = /^[xyzw]+$/;',
      'const FIELD: Record<string, number> = { x: 0, y: 1, z: 2, w: 3 };',
      "if (field === 'r') return 0;",
      "const ALIAS = { r: 'x', g: 'y', b: 'z', a: 'w' };",
      "const lane = 'xyz'.indexOf(field);",
      "const lane = ['x', 'y'].indexOf(field);",
      'const one = /^[x-z]$/;',
    ])
      expect(decodes(line), line).toEqual([line]);
  });

  it('finds a table with one entry on each line', () => {
    expect(decodes('const FIELD = {\n  x: 0,\n  y: 1,\n};')).toHaveLength(1);
  });

  it.each(files.filter((file) => file !== OWNER))('%s holds no table of its own', (file) => {
    const found = decodes(readFileSync(SRC + file, 'utf8'));
    if (file in ALLOWED) expect(found, 'remove the entry of ALLOWED').not.toEqual([]);
    else expect(found, `read the lane with ${OWNER}`).toEqual([]);
  });
});
