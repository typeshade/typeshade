import { SyntaxKind } from 'typescript/ast';
import type { Expression } from 'typescript/ast';
import {
  isNoSubstitutionTemplateLiteral,
  isNumericLiteral,
  isPrefixUnaryExpression,
  isStringLiteral,
} from 'typescript/ast/is';

export function isPrimitiveLiteral(node: Expression): boolean {
  if (isPrefixUnaryExpression(node)) {
    return node.operator === SyntaxKind.MinusToken && isNumericLiteral(node.operand);
  }
  return (
    isNumericLiteral(node) ||
    isStringLiteral(node) ||
    isNoSubstitutionTemplateLiteral(node) ||
    node.kind === SyntaxKind.TrueKeyword ||
    node.kind === SyntaxKind.FalseKeyword ||
    node.kind === SyntaxKind.NullKeyword
  );
}
