import type { Node, ObjectLiteralExpression, SourceFile, VariableStatement } from 'typescript/ast';
import { describe, expect, it } from 'bun:test';
import { f32T, i32T, u32T, type ShaderType } from '../../../core/ir/types.js';
import { parseSourceFile } from '../program/source-file.js';
import type { ValueFacts } from '../binding-model.js';
import {
  literalClassByName,
  settleLiteralClasses,
  wantLiteralClass,
  type LiteralClass,
} from './registry.js';

const parsed = (): { file: SourceFile; node: ObjectLiteralExpression } => {
  const file = parseSourceFile('a.ts', 'const o = {};');
  const [first] = file.statements;
  const list = (first as VariableStatement).declarationList;
  return { file, node: list.declarations[0]!.initializer as ObjectLiteralExpression };
};

const celled = (node: Node, cell: ShaderType, facts: ValueFacts): LiteralClass => ({
  node: node as ObjectLiteralExpression,
  name: 'ObjectLiteral_9',
  fields: [{ name: 'captured_a', type: u32T }],
  captures: [{ field: 'captured_a', name: 'a', decl: node, facts, cell }],
  chosenF32: new Set(),
  localFunctions: undefined,
});

describe('the record of an object literal settles across passes (issue #2437)', () => {
  it('asks for one more pass when the inferred type of a cell changes', () => {
    const { file, node } = parsed();
    const facts = { inferred: { decl: node, name: 'a' } };
    wantLiteralClass(file, celled(node, f32T, facts));
    expect(settleLiteralClasses(file)).toBe(true);
    wantLiteralClass(file, celled(node, i32T, facts));
    expect(settleLiteralClasses(file)).toBe(true);
    wantLiteralClass(file, celled(node, i32T, facts));
    expect(settleLiteralClasses(file)).toBe(false);
  });

  it('asks for no more pass when two instances of a generic function hold cells of two types', () => {
    const { file, node } = parsed();
    wantLiteralClass(file, celled(node, f32T, {}));
    expect(settleLiteralClasses(file)).toBe(true);
    wantLiteralClass(file, celled(node, i32T, {}));
    wantLiteralClass(file, celled(node, f32T, {}));
    expect(settleLiteralClasses(file)).toBe(false);
  });

  it('keeps the facts of the last pass', () => {
    const { file, node } = parsed();
    wantLiteralClass(file, celled(node, f32T, { constValue: 1 }));
    settleLiteralClasses(file);
    wantLiteralClass(file, celled(node, f32T, { constValue: 2 }));
    expect(settleLiteralClasses(file)).toBe(false);
    expect(literalClassByName(file, 'ObjectLiteral_9')?.captures[0]?.facts.constValue).toBe(2);
  });
});
