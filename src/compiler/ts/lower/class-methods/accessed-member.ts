import { SyntaxKind } from 'typescript/ast';
import type { Expression, Node } from 'typescript/ast';
import {
  isBinaryExpression,
  isCallExpression,
  isPostfixUnaryExpression,
  isPrefixUnaryExpression,
} from 'typescript/ast/is';
import { skipParenUp } from '../../abstract-const/syntax-lookup.js';

export type MemberUse = 'method' | 'get' | 'set';

export function memberUses(access: Expression): readonly MemberUse[] {
  const at = skipParenUp(access);
  const parent: Node = at.parent;
  if (isCallExpression(parent) && parent.expression === at) return ['method'];
  if (
    isBinaryExpression(parent) &&
    parent.left === at &&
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
