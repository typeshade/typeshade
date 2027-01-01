import type {
  ArrowFunction,
  CallExpression,
  Expression,
  FunctionDeclaration,
  FunctionExpression,
  Identifier,
  Node,
  PropertyAccessExpression,
} from 'typescript/ast';
import {
  isArrowFunction,
  isBlock,
  isCallExpression,
  isFunctionExpression,
  isIdentifier,
  isNonNullExpression,
  isParenthesizedExpression,
  isPropertyAccessExpression,
  isQualifiedName,
  isShorthandPropertyAssignment,
  isTypeQueryNode,
  isTypeReferenceNode,
  isVariableDeclaration,
} from 'typescript/ast/is';
import { calleeAt } from './callee-at.js';
import { reduceReads } from './reduce-reads.js';
import { skipParenUp } from './syntax-lookup.js';
import { returnsOf } from './written-syntax.js';
import { isAssertion } from '../syntax/wrapper.js';

export interface ElementsOf {
  readonly elementsOf: Expression;
}

export type Source = Expression | ElementsOf;

export type CallbackSources = 'declared' | 'escapes' | 'whitelisted' | readonly Source[];

export type Callback = ArrowFunction | FunctionExpression | FunctionDeclaration;

export function returnsOfCallback(f: Callback): Expression[] {
  if (f.body === undefined) return [];
  return isBlock(f.body) ? returnsOf(f.body) : [f.body];
}

export function isSource(s: Source): s is Expression {
  return !('elementsOf' in s);
}

export function sourceExpression(s: Source): Expression {
  return isSource(s) ? s : s.elementsOf;
}

export function callbackSources(
  f: ArrowFunction | FunctionExpression,
  index: number,
): CallbackSources {
  const up = skipParenUp(f);
  const call = up.parent as CallExpression;
  const callee = call.expression;
  if (isIdentifier(callee)) {
    const array = call.arguments[index];
    return index < 2 && array !== undefined ? [{ elementsOf: array }] : 'escapes';
  }
  const receiver = (callee as PropertyAccessExpression).expression;
  const method = (callee as PropertyAccessExpression).name.text;
  const elements: ElementsOf = { elementsOf: receiver };
  if (method !== 'reduce') return index === 0 ? [elements] : index === 1 ? 'declared' : [receiver];
  if (reduceReads(call, undefined) !== undefined) return 'whitelisted';
  const initial = call.arguments[1];
  if (index === 0) return [initial ?? elements, ...returnsOfCallback(f)];
  return index === 1 ? [elements] : index === 2 ? 'declared' : [receiver];
}

function inlineFunction(e: Expression | undefined): ArrowFunction | FunctionExpression | undefined {
  let n = e;
  while (n !== undefined && isParenthesizedExpression(n)) n = n.expression;
  return n !== undefined && (isArrowFunction(n) || isFunctionExpression(n)) ? n : undefined;
}

export function mappedValues(e: Expression): Expression[] | undefined {
  let n = e;
  while (isParenthesizedExpression(n) || isNonNullExpression(n) || isAssertion(n)) {
    n = n.expression;
  }
  if (!isCallExpression(n)) return undefined;
  const callee = n.expression;
  const f =
    isPropertyAccessExpression(callee) && callee.name.text === 'map'
      ? inlineFunction(n.arguments[0])
      : isIdentifier(callee) && callee.text === 'zip'
        ? inlineFunction(n.arguments[2])
        : undefined;
  return f === undefined ? undefined : returnsOfCallback(f);
}

export function reduceCallback(call: CallExpression): Callback | undefined {
  const callee = call.expression;
  if (!isPropertyAccessExpression(callee) || callee.name.text !== 'reduce') return undefined;
  const inline = inlineFunction(call.arguments[0]);
  if (inline !== undefined) return inline;
  const named = call.arguments[0];
  return named !== undefined && isIdentifier(named)
    ? calleeAt(named.text, named, Infinity)
    : undefined;
}

export function heldFunction(e: Identifier, d: Node | undefined): boolean {
  const p = e.parent;
  if ((p as { readonly name?: Node }).name === e && !isShorthandPropertyAssignment(p)) {
    return false;
  }
  if (isTypeReferenceNode(p) || isTypeQueryNode(p) || isQualifiedName(p)) return false;
  if (d === undefined) return true;
  return isVariableDeclaration(d) && inlineFunction(d.initializer) !== undefined;
}
