import { SyntaxKind } from 'typescript/ast';
import type { Expression, Node } from 'typescript/ast';
import {
  isBinaryExpression,
  isCallExpression,
  isPostfixUnaryExpression,
  isPrefixUnaryExpression,
} from 'typescript/ast/is';

export type MemberUse = 'method' | 'get' | 'set';

export function memberUses(access: Expression): readonly MemberUse[] {
  const parent: Node = access.parent;
  if (isCallExpression(parent) && parent.expression === access) return ['method'];
  if (
    isBinaryExpression(parent) &&
    parent.left === access &&
    parent.operatorToken.kind >= SyntaxKind.FirstAssignment &&
    parent.operatorToken.kind <= SyntaxKind.LastAssignment
  ) {
    return parent.operatorToken.kind === SyntaxKind.EqualsToken ? ['set'] : ['get', 'set'];
  }
  if (
    (isPrefixUnaryExpression(parent) || isPostfixUnaryExpression(parent)) &&
    (parent.operator === SyntaxKind.PlusPlusToken || parent.operator === SyntaxKind.MinusMinusToken)
  ) {
    return ['get', 'set'];
  }
  return ['get'];
}
