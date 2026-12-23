import type { Expression } from 'typescript/ast';
import { isParenthesizedExpression, isSatisfiesExpression } from 'typescript/ast/is';

export function writtenUnder(init: Expression): Expression {
  let at = init;
  while (isParenthesizedExpression(at) || isSatisfiesExpression(at)) at = at.expression;
  return at;
}
