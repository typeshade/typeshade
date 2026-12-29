// Implements: Rule 7.10 (docs/language-design.md; traced in reqs/).

import { SyntaxKind } from 'typescript/ast';
import type {
  CallExpression,
  Expression,
  NewExpression,
  Node,
  ParameterDeclaration,
  SourceFile,
} from 'typescript/ast';
import {
  isArrowFunction,
  isBinaryExpression,
  isCallExpression,
  isElementAccessExpression,
  isFunctionDeclaration,
  isFunctionExpression,
  isIdentifier,
  isNewExpression,
  isPostfixUnaryExpression,
  isPrefixUnaryExpression,
  isPropertyAccessExpression,
  isVariableDeclaration,
} from 'typescript/ast/is';
import { skip } from './condition.js';
import { dividesInteger, isArithmeticWrite, runsAfter, type ReadAt } from './read-order.js';

interface Path {
  readonly segments: readonly string[];
  readonly cut: boolean;
}

interface Callable {
  readonly params: readonly ParameterDeclaration[];
  readonly body: Node | undefined;
}

function pathOf(e: Expression): Path | undefined {
  const chain: Expression[] = [];
  let x = skip(e);
  while (isPropertyAccessExpression(x) || isElementAccessExpression(x)) {
    chain.push(x);
    x = skip(x.expression);
  }
  if (!isIdentifier(x)) return undefined;
  const segments = [x.text];
  let cut = false;
  for (const link of chain.reverse()) {
    if (!isPropertyAccessExpression(link)) {
      cut = true;
      break;
    }
    segments.push(link.name.text);
  }
  return { segments, cut };
}

const startsWith = (path: readonly string[], prefix: readonly string[]): boolean =>
  prefix.length <= path.length && prefix.every((s, i) => s === path[i]);

function callablesNamed(file: SourceFile, name: string): Callable[] {
  const found: Callable[] = [];
  const visit = (n: Node): void => {
    if (isFunctionDeclaration(n) && n.name?.text === name)
      found.push({ params: n.parameters, body: n.body });
    if (
      isVariableDeclaration(n) &&
      isIdentifier(n.name) &&
      n.name.text === name &&
      n.initializer !== undefined &&
      (isArrowFunction(n.initializer) || isFunctionExpression(n.initializer))
    )
      found.push({ params: n.initializer.parameters, body: n.initializer.body });
    n.forEachChild(visit);
  };
  visit(file);
  return found;
}

function bodyWrites(c: Callable, key: string, seen: Set<string>): boolean {
  if (c.body === undefined) return false;
  const id = `${String(c.body.pos)}:${key}`;
  if (seen.has(id)) return false;
  seen.add(id);
  return writesKey([c.body], key, seen);
}

function callWrites(call: CallExpression | NewExpression, key: string, seen: Set<string>): boolean {
  const keyPath = key.split('.');
  const callee = skip(call.expression);
  const callables =
    isCallExpression(call) && isIdentifier(callee)
      ? callablesNamed(call.getSourceFile(), callee.text)
      : undefined;
  for (const c of callables ?? []) if (bodyWrites(c, key, seen)) return true;
  const reaches = (e: Expression): Path | undefined => {
    const path = pathOf(e);
    if (path === undefined || path.segments[0] !== keyPath[0]) return undefined;
    const above = path.segments.length < keyPath.length && startsWith(keyPath, path.segments);
    return above || (path.cut && startsWith(keyPath, path.segments)) ? path : undefined;
  };
  if (isCallExpression(call) && isPropertyAccessExpression(callee)) {
    if (reaches(callee.expression) !== undefined) return true;
  }
  for (const [i, arg] of (call.arguments ?? []).entries()) {
    const path = reaches(arg);
    if (path === undefined) continue;
    if (callables === undefined || callables.length === 0 || path.cut) return true;
    for (const c of callables) {
      const param = c.params[i]?.name;
      if (param === undefined) return true;
      if (!isIdentifier(param)) continue;
      const relative = [param.text, ...keyPath.slice(path.segments.length)].join('.');
      if (bodyWrites(c, relative, seen)) return true;
    }
  }
  return false;
}

export function writesKey(
  regions: readonly Node[],
  key: string,
  seen: Set<string> = new Set(),
  read?: ReadAt,
): boolean {
  const path = key.split('.');
  let found = false;
  const target = (e: Expression, write: Node): void => {
    const written = pathOf(e);
    if (written === undefined || !startsWith(path, written.segments)) return;
    const isWhole = !written.cut && written.segments.length === path.length;
    const keepsTag = read?.oneNumber === true && isWhole && isArithmeticWrite(write);
    found ||= !keepsTag || dividesInteger(write, read);
  };
  const visit = (n: Node, region: Node): void => {
    if (found) return;
    const isLater =
      read !== undefined && runsAfter(n, read.node, region) && !dividesInteger(n, read);
    if (
      !isLater &&
      isBinaryExpression(n) &&
      n.operatorToken.kind >= SyntaxKind.FirstAssignment &&
      n.operatorToken.kind <= SyntaxKind.LastAssignment
    )
      target(n.left, n);
    if (
      !isLater &&
      (isPrefixUnaryExpression(n) || isPostfixUnaryExpression(n)) &&
      (n.operator === SyntaxKind.PlusPlusToken || n.operator === SyntaxKind.MinusMinusToken)
    )
      target(n.operand, n);
    if (!isLater && (isCallExpression(n) || isNewExpression(n)) && callWrites(n, key, seen))
      found = true;
    n.forEachChild((c) => visit(c, region));
  };
  for (const r of regions) visit(r, r);
  return found;
}
