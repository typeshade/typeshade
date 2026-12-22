import { SyntaxKind } from 'typescript/ast';
import type { Expression, Node } from 'typescript/ast';
import {
  isBinaryExpression,
  isPropertyAssignment,
  isReturnStatement,
  isVariableDeclaration,
} from 'typescript/ast/is';

export function placeOf(node: Expression): Node {
  const p = node.parent;
  if (
    (isVariableDeclaration(p) && p.initializer === node) ||
    (isPropertyAssignment(p) && p.initializer === node) ||
    (isReturnStatement(p) && p.expression === node) ||
    (isBinaryExpression(p) && p.right === node && p.operatorToken.kind === SyntaxKind.EqualsToken)
  ) {
    return p;
  }
  return node;
}
