import { SyntaxKind } from 'typescript/ast';
import type { Expression, Identifier, PropertyAccessExpression } from 'typescript/ast';
import {
  isBinaryExpression,
  isConditionalExpression,
  isElementAccessExpression,
  isIdentifier,
  isNonNullExpression,
  isPropertyAccessExpression,
  isSatisfiesExpression,
} from 'typescript/ast/is';
import { skipParens } from './paths.js';
import { clearingOf, isStale, laterClearing, type Clearing, type Narrowing } from './state.js';
import { isAssertion } from '../syntax/wrapper.js';

export type NarrowingOf = (id: Identifier | PropertyAccessExpression) => Narrowing | undefined;

export function underAssertions(node: Expression): Expression {
  let e = skipParens(node);
  while (isNonNullExpression(e) || isAssertion(e) || isSatisfiesExpression(e))
    e = skipParens(e.expression);
  return e;
}

export function placesTaken(node: Expression): readonly (Identifier | PropertyAccessExpression)[] {
  const e = underAssertions(node);
  if (isConditionalExpression(e)) return [...placesTaken(e.whenTrue), ...placesTaken(e.whenFalse)];
  if (isBinaryExpression(e) && e.operatorToken.kind === SyntaxKind.QuestionQuestionToken)
    return placesTaken(e.right);
  if (isIdentifier(e)) return [e];
  const reads = isPropertyAccessExpression(e) ? [e] : [];
  let at: Expression = e;
  while (isPropertyAccessExpression(at) || isElementAccessExpression(at)) {
    if (at.questionDotToken !== undefined) return [...placesTaken(at.expression), ...reads];
    at = skipParens(at.expression);
  }
  return reads;
}

export const takesAbsent = (node: Expression, narrowingOf: NarrowingOf): boolean =>
  placesTaken(node).some((read) => isStale(narrowingOf(read)));

export const clearingTaken = (node: Expression, narrowingOf: NarrowingOf): Clearing | undefined =>
  placesTaken(node).reduce<Clearing | undefined>(
    (last, read) => laterClearing(last, clearingOf(narrowingOf(read))),
    undefined,
  );
