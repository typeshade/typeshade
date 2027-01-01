import type { Expression, FunctionExpression, Node, VariableDeclaration } from 'typescript/ast';
import { isIdentifier, isVariableDeclaration } from 'typescript/ast/is';
import { isWrapper } from './wrapper.js';

export function writtenInside(init: Expression): Expression {
  let at: Expression = init;
  while (isWrapper(at)) at = at.expression;
  return at;
}

export function variableOfOwnName(fn: FunctionExpression): VariableDeclaration | undefined {
  let holder: Node = fn.parent;
  while (isWrapper(holder)) holder = holder.parent;
  return isVariableDeclaration(holder) &&
    isIdentifier(holder.name) &&
    holder.name.text === fn.name?.text
    ? holder
    : undefined;
}
