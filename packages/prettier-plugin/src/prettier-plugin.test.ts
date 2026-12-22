import { describe, expect, it } from 'bun:test';
import * as prettier from 'prettier';
import { ALL_CASES } from './cases.js';
import { commentTexts, decoratorCount, typeshadeFormatter } from './testing.js';
import plugin from './prettier-plugin.js';

const { format } = typeshadeFormatter;

describe('@typeshade/prettier-plugin formats each case of change 0197', () => {
  for (const c of ALL_CASES) {
    it(c.name, async () => {
      const once = await format(c.input);
      expect(once).toBe(c.output);
      expect(await format(once)).toBe(once);
      expect(decoratorCount(once)).toBe(decoratorCount(c.input));
      expect(commentTexts(once)).toEqual(commentTexts(c.input));
    });
  }
});

describe('the language and the parser', () => {
  it('selects the parser by the name .shade.ts, with no option', async () => {
    const out = await prettier.format('@vertex export function vs(){}', {
      filepath: 'src/water.shade.ts',
      plugins: [plugin],
    });
    expect(out).toBe('@vertex\nexport function vs() {}\n');
  });

  it('leaves a file named .ts to the stock parser, which refuses the attribute', async () => {
    await expect(
      prettier.format('@vertex export function vs(){}', {
        filepath: 'water.ts',
        plugins: [plugin],
      }),
    ).rejects.toThrow('Decorators are not valid here');
  });

  it('formats a file named .ts with the parser option of an overrides entry', async () => {
    const out = await prettier.format('@vertex export function vs(){}', {
      filepath: 'water.ts',
      parser: 'typeshade',
      plugins: [plugin],
    });
    expect(out).toBe('@vertex\nexport function vs() {}\n');
  });

  it('keeps the hashbang', async () => {
    expect(await format('#!/usr/bin/env node\n@vertex export function vs(){}')).toBe(
      '#!/usr/bin/env node\n@vertex\nexport function vs() {}\n',
    );
  });

  it('reads CRLF and writes the configured end of line', async () => {
    const input = '// a\r\n@compute([\r\n 64, // x\r\n 1,\r\n])\r\nexport function k(){}\r\n';
    expect(await format(input)).toBe(
      '// a\n@compute([\n  64, // x\n  1,\n])\nexport function k() {}\n',
    );
    expect(await format(input, { endOfLine: 'crlf' })).toBe(
      '// a\r\n@compute([\r\n  64, // x\r\n  1,\r\n])\r\nexport function k() {}\r\n',
    );
  });

  it('does not read JSX in a .shade.ts file', async () => {
    expect(await format('const a = <f32>b;\n@vertex export function vs(){}')).toBe(
      'const a = <f32>b;\n@vertex\nexport function vs() {}\n',
    );
  });

  it('keeps a decorator with no place it formats, and throws', async () => {
    await expect(format('@foo const x = 1;')).rejects.toThrow(
      '@typeshade/prettier-plugin cannot place "@foo": it is on a variable statement.',
    );
  });

  it('throws on a parameter attribute of an arrow function, which TypeScript does not parse', async () => {
    await expect(format('const a = (@location(0) x: f32) => x;')).rejects.toThrow(
      '@typeshade/prettier-plugin cannot place "@location(0)"',
    );
  });

  it('names the parser as the reason for an attribute TypeScript parses as no decorator', async () => {
    await expect(format('const a = (@location(0) x: f32) => x;')).rejects.toThrow(
      'cannot place "@location(0)": TypeScript parses no decorator there.',
    );
  });

  it('formats a template string that holds an @, beside an attribute', async () => {
    const input = 'const s = `a@b ${1} @c(0)`;\n@vertex   export function vs(){}\n';
    expect(await format(input)).toBe(
      'const s = `a@b ${1} @c(0)`;\n@vertex\nexport function vs() {}\n',
    );
  });

  it('refuses a range, and names the whole file', async () => {
    const input = 'const   z=1;\n@vertex   export function vs(){}\nconst   y=2;\n';
    await expect(format(input, { rangeStart: 13, rangeEnd: 40 })).rejects.toThrow(
      '@typeshade/prettier-plugin formats a whole file, not a range',
    );
  });

  it('inserts the pragma, which lengthens the text past rangeEnd', async () => {
    expect(await format('@vertex export function vs(){}', { insertPragma: true })).toBe(
      '/** @format */\n\n@vertex\nexport function vs() {}\n',
    );
    expect(await format('const a=1\n', { insertPragma: true })).toBe(
      '/** @format */\n\nconst a = 1;\n',
    );
  });

  it('formats a file with no decorator as the parser typescript does', async () => {
    const input = 'class A { @dec() m(@p x: number) { return x } }\nconst y = {a:1}';
    expect(await format(input)).toBe(await prettier.format(input, { parser: 'typescript' }));
  });
});
