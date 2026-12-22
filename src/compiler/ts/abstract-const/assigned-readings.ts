import ts from 'typescript';
import { twoReadingsOf } from '../abstract-const.js';
import { skipParenNodes } from './written-syntax.js';

export function assignedReadings(
  node: ts.Expression,
  depth = 0,
): { readonly u32: number; readonly ts: number } | undefined {
  const direct = twoReadingsOf(node);
  if (direct !== undefined || depth > 16) return direct;
  const n = skipParenNodes(node);
  if (ts.isBinaryExpression(n)) {
    const k = n.operatorToken.kind;
    const carries =
      k === ts.SyntaxKind.PlusToken ||
      k === ts.SyntaxKind.MinusToken ||
      k === ts.SyntaxKind.AsteriskToken ||
      k === ts.SyntaxKind.BarToken ||
      k === ts.SyntaxKind.AmpersandToken ||
      k === ts.SyntaxKind.CaretToken ||
      k === ts.SyntaxKind.LessThanLessThanToken;
    return carries
      ? (assignedReadings(n.left, depth + 1) ?? assignedReadings(n.right, depth + 1))
      : undefined;
  }
  if (
    ts.isPrefixUnaryExpression(n) &&
    (n.operator === ts.SyntaxKind.MinusToken || n.operator === ts.SyntaxKind.TildeToken)
  ) {
    return assignedReadings(n.operand, depth + 1);
  }
  if (ts.isConditionalExpression(n)) {
    return assignedReadings(n.whenTrue, depth + 1) ?? assignedReadings(n.whenFalse, depth + 1);
  }
  if (
    ts.isCallExpression(n) &&
    ts.isIdentifier(n.expression) &&
    n.expression.text === 'select' &&
    n.arguments.length === 3
  ) {
    return (
      assignedReadings(n.arguments[0]!, depth + 1) ?? assignedReadings(n.arguments[1]!, depth + 1)
    );
  }
  return undefined;
}
