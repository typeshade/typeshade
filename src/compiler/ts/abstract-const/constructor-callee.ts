// Implements: Rule 9.5 (docs/language-design.md; traced in reqs/).
import type { CallExpression, Expression, Node } from 'typescript/ast';
import {
  isArrowFunction,
  isCallExpression,
  isFunctionDeclaration,
  isFunctionExpression,
  isIdentifier,
  isParameterDeclaration,
  isPropertyAccessExpression,
  isVariableDeclaration,
} from 'typescript/ast/is';
import { declarationNamed } from '../lower/closures.js';

const CONSTRUCTOR =
  /^(__f64ToI32|f32|f16|f64|i32|u32|bool|vec[234](f64|[fiuhb])?|mat[234](x[234])?[fh]?|array)$/;

const holdsFunction = (e: Expression | undefined): boolean =>
  e !== undefined &&
  (isArrowFunction(e) ||
    isFunctionExpression(e) ||
    isIdentifier(e) ||
    isPropertyAccessExpression(e));

const takesCalls = (d: Node): boolean =>
  isFunctionDeclaration(d) ||
  isParameterDeclaration(d) ||
  (isVariableDeclaration(d) && holdsFunction(d.initializer));

export function hidesConstructor(name: string, site: Node): boolean {
  const declared = CONSTRUCTOR.test(name) ? declarationNamed(name, site) : undefined;
  return declared !== undefined && takesCalls(declared);
}

export function constructorCallee(call: CallExpression, site: Node = call): string | undefined {
  const callee = call.expression;
  if (!isIdentifier(callee) || !CONSTRUCTOR.test(callee.text)) return undefined;
  return hidesConstructor(callee.text, site) ? undefined : callee.text;
}

export function callsConstructor(n: CallExpression, named: RegExp): boolean;
export function callsConstructor(n: Node, named: RegExp): n is CallExpression;
export function callsConstructor(n: Node, named: RegExp): boolean {
  const name = isCallExpression(n) ? constructorCallee(n) : undefined;
  return name !== undefined && named.test(name);
}
