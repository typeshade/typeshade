// Implements: Rule 9.5 (docs/language-design.md; traced in reqs/).
import type { CallExpression, Expression, Node } from 'typescript/ast';
import { SyntaxKind } from 'typescript/ast';
import {
  isArrayLiteralExpression,
  isBinaryExpression,
  isBindingElement,
  isLiteralExpression,
  isNewExpression,
  isObjectLiteralExpression,
  isParenthesizedExpression,
  isPrefixUnaryExpression,
  isSatisfiesExpression,
  isCallExpression,
  isFunctionDeclaration,
  isFunctionExpression,
  isIdentifier,
  isParameterDeclaration,
  isVariableDeclaration,
} from 'typescript/ast/is';
import { declarationNamed } from '../lower/closures.js';
import { isAssertion } from '../syntax/wrapper.js';

const CONSTRUCTOR =
  /^(__f64ToI32|f32|f16|f64|i32|u32|bool|vec[234](f64|[fiuhb])?|mat[234](x[234])?[fh]?|array)$/;

const ARITHMETIC: ReadonlySet<SyntaxKind> = new Set([
  SyntaxKind.PlusToken,
  SyntaxKind.MinusToken,
  SyntaxKind.AsteriskToken,
  SyntaxKind.SlashToken,
  SyntaxKind.PercentToken,
  SyntaxKind.AsteriskAsteriskToken,
]);

const isPlainValue = (e: Expression): boolean =>
  isParenthesizedExpression(e) || isAssertion(e) || isSatisfiesExpression(e)
    ? isPlainValue(e.expression)
    : isLiteralExpression(e) ||
      isPrefixUnaryExpression(e) ||
      isArrayLiteralExpression(e) ||
      isObjectLiteralExpression(e) ||
      isNewExpression(e) ||
      e.kind === SyntaxKind.TrueKeyword ||
      e.kind === SyntaxKind.FalseKeyword ||
      (isBinaryExpression(e) && ARITHMETIC.has(e.operatorToken.kind));

const takesCalls = (d: Node): boolean =>
  isFunctionDeclaration(d) ||
  isFunctionExpression(d) ||
  isParameterDeclaration(d) ||
  isBindingElement(d) ||
  isIdentifier(d) ||
  (isVariableDeclaration(d) && (d.initializer === undefined || !isPlainValue(d.initializer)));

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
