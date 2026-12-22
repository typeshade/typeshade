import { SyntaxKind } from 'typescript/ast';
import type { Expression } from 'typescript/ast';
import {
  isBinaryExpression,
  isCallExpression,
  isConditionalExpression,
  isIdentifier,
  isPrefixUnaryExpression,
} from 'typescript/ast/is';
import { twoReadingsOf } from '../abstract-const.js';
import { skipParenNodes } from './written-syntax.js';

export function assignedReadings(
  node: Expression,
  depth = 0,
): { readonly u32: number; readonly ts: number } | undefined {
  const direct = twoReadingsOf(node);
  if (direct !== undefined || depth > 16) return direct;
  const n = skipParenNodes(node);
  if (isBinaryExpression(n)) {
    const k = n.operatorToken.kind;
    const carries =
      k === SyntaxKind.PlusToken ||
      k === SyntaxKind.MinusToken ||
      k === SyntaxKind.AsteriskToken ||
      k === SyntaxKind.BarToken ||
      k === SyntaxKind.AmpersandToken ||
      k === SyntaxKind.CaretToken ||
      k === SyntaxKind.LessThanLessThanToken;
    return carries
      ? (assignedReadings(n.left, depth + 1) ?? assignedReadings(n.right, depth + 1))
      : undefined;
  }
  if (
    isPrefixUnaryExpression(n) &&
    (n.operator === SyntaxKind.MinusToken || n.operator === SyntaxKind.TildeToken)
  ) {
    return assignedReadings(n.operand, depth + 1);
  }
  if (isConditionalExpression(n)) {
    return assignedReadings(n.whenTrue, depth + 1) ?? assignedReadings(n.whenFalse, depth + 1);
  }
  if (
    isCallExpression(n) &&
    isIdentifier(n.expression) &&
    n.expression.text === 'select' &&
    n.arguments.length === 3
  ) {
    return (
      assignedReadings(n.arguments[0]!, depth + 1) ?? assignedReadings(n.arguments[1]!, depth + 1)
    );
  }
  return undefined;
}
