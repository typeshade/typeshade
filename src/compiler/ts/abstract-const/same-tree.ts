import { SyntaxKind } from 'typescript/ast';
import type { CallExpression, Expression } from 'typescript/ast';
import { isBinaryExpression } from 'typescript/ast/is';
import { loweredTypeOf } from '../symbols/lowered-expressions.js';
import { skipParenNodes, writtenNumber } from './written-syntax.js';
import { writtenConversion } from './written-conversion.js';

export function truncated(value: Expression): Expression | undefined {
  const n = skipParenNodes(value);
  if (!isBinaryExpression(n) || n.operatorToken.kind !== SyntaxKind.BarToken) {
    return undefined;
  }
  if (writtenNumber(n.right) === 0) return n.left;
  return writtenNumber(n.left) === 0 ? n.right : undefined;
}

const lowersToU32 = (value: Expression): boolean => {
  const t = loweredTypeOf(value.getSourceFile(), value);
  return t?.kind === 'scalar' && t.scalar === 'u32';
};

export function givesBack(value: Expression, type: string, unproven = false): boolean {
  const n = skipParenNodes(value);
  if (writtenConversion(n)) return (n as CallExpression).expression.getText() === type;
  return unproven && type === 'i32' && truncated(n) !== undefined && !lowersToU32(n);
}
