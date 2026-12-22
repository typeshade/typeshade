import { SyntaxKind } from 'typescript/ast';
import type { Node } from 'typescript/ast';
import {
  isBinaryExpression,
  isPostfixUnaryExpression,
  isPrefixUnaryExpression,
} from 'typescript/ast/is';

export type ErasedResult = 'shape' | 'bool';

export const ERASING_OPERATORS: ReadonlyMap<SyntaxKind, ErasedResult> = new Map([
  [SyntaxKind.PlusToken, 'shape'],
  [SyntaxKind.MinusToken, 'shape'],
  [SyntaxKind.AsteriskToken, 'shape'],
  [SyntaxKind.SlashToken, 'shape'],
  [SyntaxKind.PercentToken, 'shape'],
  [SyntaxKind.AsteriskAsteriskToken, 'shape'],
  [SyntaxKind.AmpersandToken, 'shape'],
  [SyntaxKind.BarToken, 'shape'],
  [SyntaxKind.CaretToken, 'shape'],
  [SyntaxKind.LessThanLessThanToken, 'shape'],
  [SyntaxKind.GreaterThanGreaterThanToken, 'shape'],
  [SyntaxKind.PlusEqualsToken, 'shape'],
  [SyntaxKind.MinusEqualsToken, 'shape'],
  [SyntaxKind.AsteriskEqualsToken, 'shape'],
  [SyntaxKind.SlashEqualsToken, 'shape'],
  [SyntaxKind.PercentEqualsToken, 'shape'],
  [SyntaxKind.AsteriskAsteriskEqualsToken, 'shape'],
  [SyntaxKind.AmpersandEqualsToken, 'shape'],
  [SyntaxKind.BarEqualsToken, 'shape'],
  [SyntaxKind.CaretEqualsToken, 'shape'],
  [SyntaxKind.LessThanLessThanEqualsToken, 'shape'],
  [SyntaxKind.GreaterThanGreaterThanEqualsToken, 'shape'],
  [SyntaxKind.LessThanToken, 'bool'],
  [SyntaxKind.LessThanEqualsToken, 'bool'],
  [SyntaxKind.GreaterThanToken, 'bool'],
  [SyntaxKind.GreaterThanEqualsToken, 'bool'],
  [SyntaxKind.EqualsEqualsEqualsToken, 'bool'],
  [SyntaxKind.ExclamationEqualsEqualsToken, 'bool'],
]);

export const ERASING_UNARY_OPERATORS: ReadonlySet<SyntaxKind> = new Set([
  SyntaxKind.MinusToken,
  SyntaxKind.PlusToken,
  SyntaxKind.TildeToken,
  SyntaxKind.ExclamationToken,
  SyntaxKind.PlusPlusToken,
  SyntaxKind.MinusMinusToken,
]);

export function hasOperator(node: Node): boolean {
  if (isBinaryExpression(node) && ERASING_OPERATORS.has(node.operatorToken.kind)) return true;
  if (
    (isPrefixUnaryExpression(node) || isPostfixUnaryExpression(node)) &&
    ERASING_UNARY_OPERATORS.has(node.operator)
  ) {
    return true;
  }
  return node.forEachChild((child) => (hasOperator(child) ? true : undefined)) === true;
}
