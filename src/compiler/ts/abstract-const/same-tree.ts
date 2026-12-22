import ts from 'typescript';
import { loweredTypeOf } from '../symbols/lowered-expressions.js';
import { skipParenNodes, writtenNumber } from './written-syntax.js';
import { writtenConversion } from './written-conversion.js';

export function truncated(value: ts.Expression): ts.Expression | undefined {
  const n = skipParenNodes(value);
  if (!ts.isBinaryExpression(n) || n.operatorToken.kind !== ts.SyntaxKind.BarToken) {
    return undefined;
  }
  if (writtenNumber(n.right) === 0) return n.left;
  return writtenNumber(n.left) === 0 ? n.right : undefined;
}

const lowersToU32 = (value: ts.Expression): boolean => {
  const t = loweredTypeOf(value.getSourceFile(), value);
  return t?.kind === 'scalar' && t.scalar === 'u32';
};

export function givesBack(value: ts.Expression, type: string, unproven = false): boolean {
  const n = skipParenNodes(value);
  if (writtenConversion(n)) return (n as ts.CallExpression).expression.getText() === type;
  return unproven && type === 'i32' && truncated(n) !== undefined && !lowersToU32(n);
}
