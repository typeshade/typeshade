// Implements: Rule 8.17 (docs/language-design.md; traced in reqs/).
import type { Expression } from 'typescript/ast';
import {
  isAsExpression,
  isNonNullExpression,
  isParenthesizedExpression,
  isSatisfiesExpression,
  isTypeAssertion,
} from 'typescript/ast/is';

export function unwrapped(x: Expression): Expression {
  return isParenthesizedExpression(x) ||
    isAsExpression(x) ||
    isSatisfiesExpression(x) ||
    isTypeAssertion(x) ||
    isNonNullExpression(x)
    ? unwrapped(x.expression)
    : x;
}
