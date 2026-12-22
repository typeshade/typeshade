import type { Expression, VariableStatement } from 'typescript/ast';
import { describe, expect, it } from 'bun:test';
import { editKeepsQuotient } from './quotient-edit.js';
import { parseSourceFile } from '../program/source-file.js';
import { givesBack } from './same-tree.js';

const parsed = (text: string): Expression => {
  const file = parseSourceFile('a.ts', `const v = ${text};`);
  const statement = file.statements[0] as VariableStatement;
  return statement.declarationList.declarations[0]!.initializer!;
};

const offered = (text: string, type: 'u32' | 'i32'): boolean => {
  const node = parsed(text);
  const readings = { ts: NaN, unproven: true };
  const refusal = { node, operation: node.parent, operator: 'i32', readings };
  return editKeepsQuotient(refusal, type, false);
};

describe('an edit that gives the same tree back', () => {
  it.each([
    ['g | 0', 'i32'],
    ['(0 | g)', 'i32'],
    ['u32(g)', 'u32'],
    ['i32(g)', 'i32'],
  ] as const)('refuses "%s" for %s', (text, type) => {
    expect(givesBack(parsed(text), type, true)).toBe(true);
    expect(offered(text, type)).toBe(false);
  });

  it.each([
    ['g | 0', 'u32'],
    ['g | 1', 'i32'],
    ['i32(g)', 'u32'],
    ['g', 'i32'],
  ] as const)('keeps "%s" for %s', (text, type) => {
    expect(givesBack(parsed(text), type, true)).toBe(false);
    expect(offered(text, type)).toBe(true);
  });

  it('keeps "i32(g | 0)" where both numbers are proven, since the edit picks one of them', () => {
    expect(givesBack(parsed('g | 0'), 'i32')).toBe(false);
  });
});
