import type { Expression } from 'typescript/ast';
import { isParenthesizedExpression } from 'typescript/ast/is';

export function unparenthesized(expression: Expression): Expression {
  let inner = expression;
  while (isParenthesizedExpression(inner)) inner = inner.expression;
  return inner;
}
