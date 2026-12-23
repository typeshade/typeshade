// Implements: Rule 8.25 (docs/language-design.md; traced in reqs/).
import { SyntaxKind } from 'typescript/ast';
import type { CallExpression, Expression, Node, SourceFile } from 'typescript/ast';
import {
  isBinaryExpression,
  isCallExpression,
  isConstructorDeclaration,
  isElementAccessExpression,
  isIdentifier,
  isLiteralExpression,
  isNewExpression,
  isPrefixUnaryExpression,
  isPropertyAccessExpression,
} from 'typescript/ast/is';
import { CALLBACK_METHODS } from '../object-reference/callback-methods.js';
import { callbackWritesArray } from '../object-reference/callback-writes.js';
import { calleesOf, type Call, type Callee } from '../object-reference/callees.js';
import { functionsRunAsACallback } from '../object-reference/held-functions.js';
import { mayRun, type Running } from '../object-reference/members.js';
import { ARRAY_MUTATORS, bare, writeTargets } from '../object-reference/places.js';
import { methodWritesThis } from '../object-reference.js';
import { writesArgument } from '../object-reference/written.js';
import { nodeRunTable } from '../source-file/run-state.js';
import { Reader } from '../source-types.js';
import { ASSIGNS } from './uses.js';

type Runs = Callee | Running;

const REPLACES = nodeRunTable<Runs, boolean>();

export const replacesPartOfArgument = (call: Call, i: number, sourceFile: SourceFile): boolean =>
  writesArgument(call, i, sourceFile) && calleesOf(call).some(replacesAnObject);

export const replacesPartOfReceiver = (call: CallExpression, sourceFile: SourceFile): boolean => {
  if (!isPropertyAccessExpression(call.expression)) return false;
  const { name, expression } = call.expression;
  const callback = call.arguments[0];
  if (callback !== undefined && callbackWritesArray(call, sourceFile))
    return functionsRunAsACallback(callback).some(replacesAnObject);
  return (
    methodWritesThis(name.text, sourceFile, expression) &&
    mayRun(expression, name.text, 'method', new Reader(sourceFile)).some(replacesAnObject)
  );
};

function replacesAnObject(fn: Runs): boolean {
  const known = REPLACES.get(fn);
  if (known !== undefined) return known;
  const all = new Set<Runs>([fn]);
  let found = false;
  for (const f of all) {
    const reader = new Reader(f.getSourceFile());
    const visit = (n: Node): void => {
      if (putsAnObject(n, f, reader)) found = true;
      for (const next of runBy(n, reader)) all.add(next);
      if (!found) n.forEachChild(visit);
    };
    if (f.body !== undefined) visit(f.body);
    if (found) break;
  }
  REPLACES.set(fn, found);
  return found;
}

function putsAnObject(n: Node, fn: Runs, reader: Reader): boolean {
  if (isCallExpression(n)) {
    const callee = bare(n.expression);
    if (isPropertyAccessExpression(callee)) return ARRAY_MUTATORS.has(callee.name.text);
    return (
      isIdentifier(callee) &&
      reader.declOf(callee.text, callee) !== undefined &&
      calleesOf(n).length === 0
    );
  }
  if (!isBinaryExpression(n) || !ASSIGNS.has(n.operatorToken.kind) || isNumber(n.right))
    return false;
  return writeTargets(n).some((t) => {
    const place = bare(t);
    if (!isPropertyAccessExpression(place) && !isElementAccessExpression(place)) return false;
    if (isConstructorDeclaration(fn) && rootOf(place).kind === SyntaxKind.ThisKeyword) return false;
    return reader.typeOf(place) === undefined || reader.isObject(place);
  });
}

function rootOf(place: Expression): Expression {
  let at = place;
  while (isPropertyAccessExpression(at) || isElementAccessExpression(at)) at = bare(at.expression);
  return at;
}

function isNumber(value: Expression): boolean {
  const e = bare(value);
  return (
    isLiteralExpression(e) ||
    isPrefixUnaryExpression(e) ||
    (isBinaryExpression(e) &&
      e.operatorToken.kind >= SyntaxKind.LessThanToken &&
      e.operatorToken.kind <= SyntaxKind.CaretToken)
  );
}

function runBy(n: Node, reader: Reader): readonly Runs[] {
  if (isPropertyAccessExpression(n)) {
    const of = (kind: 'get' | 'set'): readonly Running[] =>
      mayRun(n.expression, n.name.text, kind, reader);
    return [...of('get'), ...of('set')];
  }
  if (!isCallExpression(n) && !isNewExpression(n)) return [];
  const callee = bare(n.expression);
  const callback =
    isPropertyAccessExpression(callee) && CALLBACK_METHODS.has(callee.name.text)
      ? n.arguments?.[0]
      : undefined;
  return [...calleesOf(n), ...(callback === undefined ? [] : functionsRunAsACallback(callback))];
}
