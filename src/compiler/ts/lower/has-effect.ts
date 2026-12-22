import { SyntaxKind } from 'typescript/ast';
import type { Node } from 'typescript/ast';
import {
  isAwaitExpression,
  isBinaryExpression,
  isCallExpression,
  isDeleteExpression,
  isNewExpression,
  isPostfixUnaryExpression,
  isPrefixUnaryExpression,
} from 'typescript/ast/is';

export function hasEffect(x: Node): boolean {
  let found = false;
  const visit = (n: Node): void => {
    if (
      isCallExpression(n) ||
      isNewExpression(n) ||
      isAwaitExpression(n) ||
      isDeleteExpression(n) ||
      (isBinaryExpression(n) &&
        n.operatorToken.kind >= SyntaxKind.FirstAssignment &&
        n.operatorToken.kind <= SyntaxKind.LastAssignment) ||
      ((isPrefixUnaryExpression(n) || isPostfixUnaryExpression(n)) &&
        (n.operator === SyntaxKind.PlusPlusToken || n.operator === SyntaxKind.MinusMinusToken))
    ) {
      found = true;
      return;
    }
    n.forEachChild(visit);
  };
  visit(x);
  return found;
}
