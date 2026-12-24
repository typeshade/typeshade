import { SyntaxKind } from 'typescript/ast';
import type { Expression, Identifier, PropertyAccessExpression } from 'typescript/ast';
import {
  isAsExpression,
  isBinaryExpression,
  isConditionalExpression,
  isElementAccessExpression,
  isIdentifier,
  isNonNullExpression,
  isPropertyAccessExpression,
  isSatisfiesExpression,
} from 'typescript/ast/is';
import { skipParens } from './paths.js';
import { isStale, type Narrowing } from './state.js';

export type NarrowingOf = (id: Identifier | PropertyAccessExpression) => Narrowing | undefined;

export function underAssertions(node: Expression): Expression {
  let e = skipParens(node);
  while (isNonNullExpression(e) || isAsExpression(e) || isSatisfiesExpression(e))
    e = skipParens(e.expression);
  return e;
}

export function takesAbsent(node: Expression, narrowingOf: NarrowingOf): boolean {
  const e = underAssertions(node);
  if (isConditionalExpression(e))
    return takesAbsent(e.whenTrue, narrowingOf) || takesAbsent(e.whenFalse, narrowingOf);
  if (isBinaryExpression(e) && e.operatorToken.kind === SyntaxKind.QuestionQuestionToken)
    return takesAbsent(e.right, narrowingOf);
  if (isIdentifier(e)) return isStale(narrowingOf(e));
  let at: Expression = e;
  while (isPropertyAccessExpression(at) || isElementAccessExpression(at)) {
    if (at.questionDotToken !== undefined && takesAbsent(at.expression, narrowingOf)) return true;
    at = skipParens(at.expression);
  }
  return isPropertyAccessExpression(e) && isStale(narrowingOf(e));
}
