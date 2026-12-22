import { describe, expect, it } from 'bun:test';
import { parseSourceFile } from '../compiler/ts/program/source-file.js';
import { filterOnly } from './diagnostic-filter.js';

function optionsOf(text: string) {
  const source = parseSourceFile('/options.ts', `f(${text});\n`);
  const statement = source.statements[0] as unknown as {
    expression: { arguments: readonly [import('typescript/ast').Expression] };
  };
  return { source, options: statement.expression.arguments[0] };
}

describe('filterOnly', () => {
  it.each([
    ['{ diagnostic: { off: [1] } }', true],
    ['{ diagnostic }', true],
    ['{ other: 1 }', false],
    ['{ diagnostic: 1, other: 2 }', false],
    ['{}', false],
    ['{ ...o, diagnostic: 1 }', false],
    ['{ ...o }', false],
    ['{ diagnostic() {} }', false],
    ['x', false],
  ])('reads %s as %s', (text, expected) => {
    const { source, options } = optionsOf(text);
    expect(filterOnly(options, source)).toBe(expected);
  });
});
