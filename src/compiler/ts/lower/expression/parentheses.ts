import type { Expression } from 'typescript/ast';
import { isParenthesizedExpression } from 'typescript/ast/is';

export const skipParens = (e: Expression): Expression =>
  isParenthesizedExpression(e) ? skipParens(e.expression) : e;
