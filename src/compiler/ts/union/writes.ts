// Implements: Rule 7.10 (docs/language-design.md; traced in reqs/).

import { ts } from '../api/index.js';
import { skip } from './condition.js';

interface Path {
  readonly segments: readonly string[];
  readonly cut: boolean;
}

interface Callable {
  readonly params: readonly ts.ParameterDeclaration[];
  readonly body: ts.Node | undefined;
}

function pathOf(e: ts.Expression): Path | undefined {
  const chain: ts.Expression[] = [];
  let x = skip(e);
  while (ts.isPropertyAccessExpression(x) || ts.isElementAccessExpression(x)) {
    chain.push(x);
    x = skip(x.expression);
  }
  if (!ts.isIdentifier(x)) return undefined;
  const segments = [x.text];
  let cut = false;
  for (const link of chain.reverse()) {
    if (!ts.isPropertyAccessExpression(link)) {
      cut = true;
      break;
    }
    segments.push(link.name.text);
  }
  return { segments, cut };
}

const startsWith = (path: readonly string[], prefix: readonly string[]): boolean =>
  prefix.length <= path.length && prefix.every((s, i) => s === path[i]);

function callablesNamed(file: ts.SourceFile, name: string): Callable[] {
  const found: Callable[] = [];
  const visit = (n: ts.Node): void => {
    if (ts.isFunctionDeclaration(n) && n.name?.text === name)
      found.push({ params: n.parameters, body: n.body });
    if (
      ts.isVariableDeclaration(n) &&
      ts.isIdentifier(n.name) &&
      n.name.text === name &&
      n.initializer !== undefined &&
      (ts.isArrowFunction(n.initializer) || ts.isFunctionExpression(n.initializer))
    )
      found.push({ params: n.initializer.parameters, body: n.initializer.body });
    ts.forEachChild(n, visit);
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

function callWrites(
  call: ts.CallExpression | ts.NewExpression,
  key: string,
  seen: Set<string>,
): boolean {
  const keyPath = key.split('.');
  const callee = skip(call.expression);
  const callables =
    ts.isCallExpression(call) && ts.isIdentifier(callee)
      ? callablesNamed(call.getSourceFile(), callee.text)
      : undefined;
  for (const c of callables ?? []) if (bodyWrites(c, key, seen)) return true;
  const reaches = (e: ts.Expression): Path | undefined => {
    const path = pathOf(e);
    if (path === undefined || path.segments[0] !== keyPath[0]) return undefined;
    const above = path.segments.length < keyPath.length && startsWith(keyPath, path.segments);
    return above || (path.cut && startsWith(keyPath, path.segments)) ? path : undefined;
  };
  if (ts.isCallExpression(call) && ts.isPropertyAccessExpression(callee)) {
    if (reaches(callee.expression) !== undefined) return true;
  }
  for (const [i, arg] of (call.arguments ?? []).entries()) {
    const path = reaches(arg);
    if (path === undefined) continue;
    if (callables === undefined || callables.length === 0 || path.cut) return true;
    for (const c of callables) {
      const param = c.params[i]?.name;
      if (param === undefined || !ts.isIdentifier(param)) return true;
      const relative = [param.text, ...keyPath.slice(path.segments.length)].join('.');
      if (bodyWrites(c, relative, seen)) return true;
    }
  }
  return false;
}

export function writesKey(
  regions: readonly ts.Node[],
  key: string,
  seen: Set<string> = new Set(),
): boolean {
  const path = key.split('.');
  let found = false;
  const target = (e: ts.Expression): void => {
    const written = pathOf(e);
    if (written !== undefined && startsWith(path, written.segments)) found = true;
  };
  const visit = (n: ts.Node): void => {
    if (found) return;
    if (
      ts.isBinaryExpression(n) &&
      n.operatorToken.kind >= ts.SyntaxKind.FirstAssignment &&
      n.operatorToken.kind <= ts.SyntaxKind.LastAssignment
    )
      target(n.left);
    if (
      (ts.isPrefixUnaryExpression(n) || ts.isPostfixUnaryExpression(n)) &&
      (n.operator === ts.SyntaxKind.PlusPlusToken || n.operator === ts.SyntaxKind.MinusMinusToken)
    )
      target(n.operand);
    if ((ts.isCallExpression(n) || ts.isNewExpression(n)) && callWrites(n, key, seen)) found = true;
    ts.forEachChild(n, visit);
  };
  for (const r of regions) visit(r);
  return found;
}
