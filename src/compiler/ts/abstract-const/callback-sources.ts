import ts from 'typescript';
import { calleeAt } from './callee-at.js';
import { reduceReads } from './reduce-reads.js';
import { skipParenUp } from './syntax-lookup.js';
import { returnsOf } from './written-syntax.js';

export interface ElementsOf {
  readonly elementsOf: ts.Expression;
}

export type Source = ts.Expression | ElementsOf;

export type CallbackSources = 'declared' | 'escapes' | 'whitelisted' | readonly Source[];

export type Callback = ts.ArrowFunction | ts.FunctionExpression | ts.FunctionDeclaration;

export function returnsOfCallback(f: Callback): ts.Expression[] {
  if (f.body === undefined) return [];
  return ts.isBlock(f.body) ? returnsOf(f.body) : [f.body];
}

export function isSource(s: Source): s is ts.Expression {
  return !('elementsOf' in s);
}

export function sourceExpression(s: Source): ts.Expression {
  return isSource(s) ? s : s.elementsOf;
}

export function callbackSources(
  f: ts.ArrowFunction | ts.FunctionExpression,
  index: number,
): CallbackSources {
  const up = skipParenUp(f);
  const call = up.parent as ts.CallExpression;
  const callee = call.expression;
  if (ts.isIdentifier(callee)) {
    const array = call.arguments[index];
    return index < 2 && array !== undefined ? [{ elementsOf: array }] : 'escapes';
  }
  const receiver = (callee as ts.PropertyAccessExpression).expression;
  const method = (callee as ts.PropertyAccessExpression).name.text;
  const elements: ElementsOf = { elementsOf: receiver };
  if (method !== 'reduce') return index === 0 ? [elements] : index === 1 ? 'declared' : [receiver];
  if (reduceReads(call, undefined) !== undefined) return 'whitelisted';
  const initial = call.arguments[1];
  if (index === 0) return [initial ?? elements, ...returnsOfCallback(f)];
  return index === 1 ? [elements] : index === 2 ? 'declared' : [receiver];
}

function inlineFunction(
  e: ts.Expression | undefined,
): ts.ArrowFunction | ts.FunctionExpression | undefined {
  let n = e;
  while (n !== undefined && ts.isParenthesizedExpression(n)) n = n.expression;
  return n !== undefined && (ts.isArrowFunction(n) || ts.isFunctionExpression(n)) ? n : undefined;
}

export function mappedValues(e: ts.Expression): ts.Expression[] | undefined {
  let n = e;
  while (ts.isParenthesizedExpression(n) || ts.isNonNullExpression(n) || ts.isAsExpression(n)) {
    n = n.expression;
  }
  if (!ts.isCallExpression(n)) return undefined;
  const callee = n.expression;
  const f =
    ts.isPropertyAccessExpression(callee) && callee.name.text === 'map'
      ? inlineFunction(n.arguments[0])
      : ts.isIdentifier(callee) && callee.text === 'zip'
        ? inlineFunction(n.arguments[2])
        : undefined;
  return f === undefined ? undefined : returnsOfCallback(f);
}

export function reduceCallback(call: ts.CallExpression): Callback | undefined {
  const callee = call.expression;
  if (!ts.isPropertyAccessExpression(callee) || callee.name.text !== 'reduce') return undefined;
  const inline = inlineFunction(call.arguments[0]);
  if (inline !== undefined) return inline;
  const named = call.arguments[0];
  return named !== undefined && ts.isIdentifier(named)
    ? calleeAt(named.text, named, Infinity)
    : undefined;
}

export function heldFunction(e: ts.Identifier, d: ts.Node | undefined): boolean {
  const p = e.parent;
  if ((p as { readonly name?: ts.Node }).name === e && !ts.isShorthandPropertyAssignment(p)) {
    return false;
  }
  if (ts.isTypeReferenceNode(p) || ts.isTypeQueryNode(p) || ts.isQualifiedName(p)) return false;
  if (d === undefined) return true;
  return ts.isVariableDeclaration(d) && inlineFunction(d.initializer) !== undefined;
}
