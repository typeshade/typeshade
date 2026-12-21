import { SyntaxKind } from 'typescript/ast';
import type {
  ArrowFunction,
  CallExpression,
  ConciseBody,
  Expression,
  FunctionExpression,
  Identifier,
  Node,
  NodeArray,
} from 'typescript/ast';
import {
  isArrowFunction,
  isFunctionExpression,
  isParenthesizedExpression,
} from 'typescript/ast/is';
import {
  createArrowFunction,
  createCallExpression,
  createIdentifier,
  createNodeArray,
  createParameterDeclaration,
  createToken,
} from 'typescript/ast/factory';
import { withSourceRange } from '../synthesized-range.js';

export function at<T extends Node>(made: T, from: Node, parent: Node): T {
  withSourceRange(made, from);
  (made as { parent: Node }).parent = parent;
  return made;
}

export function unparenthesized(x: Expression): Expression {
  return isParenthesizedExpression(x) ? unparenthesized(x.expression) : x;
}

export const isWritten = (x: Expression): x is ArrowFunction | FunctionExpression =>
  isArrowFunction(x) || isFunctionExpression(x);

export const argumentNames = (count: number): string[] =>
  Array.from({ length: count }, (_, i) => `callback_arg_${String(i)}`);

export function madeArrow(callback: Expression, names: readonly string[]): ArrowFunction {
  const arrow = at(
    createArrowFunction(
      undefined,
      undefined,
      names.map((n) => createParameterDeclaration(undefined, undefined, n)),
      undefined,
      createToken(SyntaxKind.EqualsGreaterThanToken),
      createIdentifier('_'),
    ),
    callback,
    callback.parent,
  );
  for (const p of arrow.parameters) {
    at(p, callback, arrow);
    at(p.name, callback, p);
  }
  return arrow;
}

export function setBody(arrow: ArrowFunction, body: Expression): ArrowFunction {
  (arrow as { body: ConciseBody }).body = body;
  return arrow;
}

export function callMade(
  target: (call: CallExpression) => Expression | undefined,
  names: readonly string[],
  from: Node,
  parent: Node,
): CallExpression | undefined {
  const call = at(createCallExpression(createIdentifier('_'), undefined, []), from, parent);
  const callee = target(call);
  if (callee === undefined) return undefined;
  (call as { expression: Expression }).expression = callee;
  (call as { arguments: NodeArray<Expression> }).arguments = createNodeArray(
    names.map((n) => at(createIdentifier(n), from, call)),
  );
  return call;
}

export const named = (name: string, from: Node, parent: Node): Identifier =>
  at(createIdentifier(name), from, parent);
