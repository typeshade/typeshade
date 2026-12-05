import ts from 'typescript';
import { isIntegerWritten } from './integer-written.js';
import { isIntegerWrittenRead } from './abstract-const.js';

export function isIntegerLiteralNode(node: ts.Expression): boolean {
  if (ts.isParenthesizedExpression(node)) return isIntegerLiteralNode(node.expression);
  if (ts.isPrefixUnaryExpression(node) && node.operator === ts.SyntaxKind.MinusToken) {
    return isIntegerLiteralNode(node.operand);
  }
  return (ts.isNumericLiteral(node) && isIntegerWritten(node)) || isIntegerWrittenRead(node);
}

export function isIntegerLiteralTree(node: ts.Expression, withRemainder = false): boolean {
  if (ts.isParenthesizedExpression(node))
    return isIntegerLiteralTree(node.expression, withRemainder);
  if (ts.isPrefixUnaryExpression(node) && node.operator === ts.SyntaxKind.MinusToken) {
    return isIntegerLiteralTree(node.operand, withRemainder);
  }
  if (ts.isBinaryExpression(node)) {
    const k = node.operatorToken.kind;
    const arith =
      k === ts.SyntaxKind.PlusToken ||
      k === ts.SyntaxKind.MinusToken ||
      k === ts.SyntaxKind.AsteriskToken ||
      k === ts.SyntaxKind.SlashToken ||
      (withRemainder && k === ts.SyntaxKind.PercentToken);
    return (
      arith &&
      isIntegerLiteralTree(node.left, withRemainder) &&
      isIntegerLiteralTree(node.right, withRemainder)
    );
  }
  return isIntegerLiteralNode(node);
}
