import type {
  AsExpression,
  Expression,
  FunctionExpression,
  Node,
  NonNullExpression,
  ParenthesizedExpression,
  SatisfiesExpression,
  TypeAssertion,
  VariableDeclaration,
} from 'typescript/ast';
import {
  isAsExpression,
  isIdentifier,
  isNonNullExpression,
  isParenthesizedExpression,
  isSatisfiesExpression,
  isTypeAssertion,
  isVariableDeclaration,
} from 'typescript/ast/is';

export const wrapsAnExpression = (
  node: Node,
): node is
  | ParenthesizedExpression
  | SatisfiesExpression
  | TypeAssertion
  | AsExpression
  | NonNullExpression =>
  isParenthesizedExpression(node) ||
  isSatisfiesExpression(node) ||
  isTypeAssertion(node) ||
  isAsExpression(node) ||
  isNonNullExpression(node);

export function writtenInside(init: Expression): Expression {
  let at: Expression = init;
  while (wrapsAnExpression(at)) at = at.expression;
  return at;
}

export function variableOfOwnName(fn: FunctionExpression): VariableDeclaration | undefined {
  let holder: Node = fn.parent;
  while (wrapsAnExpression(holder)) holder = holder.parent;
  return isVariableDeclaration(holder) &&
    isIdentifier(holder.name) &&
    holder.name.text === fn.name?.text
    ? holder
    : undefined;
}
