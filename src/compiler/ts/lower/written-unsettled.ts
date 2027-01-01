import { SyntaxKind } from 'typescript/ast';
import type { Node, VariableDeclaration } from 'typescript/ast';
import {
  isArrowFunction,
  isBinaryExpression,
  isCallExpression,
  isElementAccessExpression,
  isForOfStatement,
  isFunctionExpression,
  isIdentifier,
  isNonNullExpression,
  isParenthesizedExpression,
  isPropertyAccessExpression,
  isVariableDeclaration,
} from 'typescript/ast/is';
import { declarationOf } from '../abstract-const/declaration-of.js';
import { followOnsOf } from '../abstract-const/readings-refusals.js';
import { identifiersNamed } from '../abstract-const/syntax-lookup.js';
import { walkDeclarationOf } from '../abstract-const/walk-declaration.js';
import { readerRefusalsOf, type WrittenSite } from './written-check.js';
import { isAssertion } from '../syntax/wrapper.js';

function errorWithin(node: Node, site: WrittenSite): boolean {
  const start = node.getStart(site.sourceFile);
  const end = node.getEnd();
  return site.earlier.some(
    (d) => d.category === 'error' && d.start !== undefined && d.start >= start && d.start < end,
  );
}

function refusedStore(d: VariableDeclaration, site: WrittenSite): boolean {
  if (errorWithin(d, site)) return true;
  if (!isIdentifier(d.name)) return false;
  return identifiersNamed(site.sourceFile, d.name.text).some((id) => {
    const p = id.parent;
    return (
      isBinaryExpression(p) &&
      p.left === id &&
      p.operatorToken.kind >= SyntaxKind.FirstAssignment &&
      p.operatorToken.kind <= SyntaxKind.LastAssignment &&
      declarationOf(id.text, id) === d &&
      errorWithin(p, site)
    );
  });
}

function reads(node: Node, has: (d: Node) => boolean): boolean {
  if (isIdentifier(node)) {
    const d = walkDeclarationOf(node.text, node);
    return d !== undefined && has(d);
  }
  if (isPropertyAccessExpression(node)) return reads(node.expression, has);
  return node.forEachChild((c) => reads(c, has) || undefined) === true;
}

export function refusedWithin(node: Node, site: WrittenSite): boolean {
  const readers = new Set<object>(readerRefusalsOf(site).map((r) => r.diagnostic));
  const start = node.getStart(site.sourceFile);
  const end = node.getEnd();
  return site.earlier.some(
    (d) =>
      d.category === 'error' &&
      !readers.has(d) &&
      d.start !== undefined &&
      d.start >= start &&
      d.start < end,
  );
}

export const readsRefused = (node: Node, site: WrittenSite): boolean =>
  reads(node, (d) => site.unsettled.has(d) || (isVariableDeclaration(d) && refusedStore(d, site)));

const readsUnsettled = (node: Node, site: WrittenSite): boolean =>
  reads(node, (d) => site.unsettled.has(d));

export function leaveUnsettled(
  target: Node,
  site: WrittenSite,
  through = rootOf(target) !== target,
): void {
  const n = rootOf(target);
  if (!isIdentifier(n)) return;
  const d =
    isVariableDeclaration(n.parent) && n.parent.name === n ? n.parent : declarationOf(n.text, n);
  if (d === undefined || site.unsettled.has(d)) return;
  site.unsettled.add(d);
  if (!through || !isVariableDeclaration(d) || d.initializer === undefined) return;
  const source = rootOf(d.initializer);
  if (isIdentifier(source)) leaveUnsettled(source, site, true);
}

function rootOf(node: Node): Node {
  let n = node;
  while (
    isElementAccessExpression(n) ||
    isPropertyAccessExpression(n) ||
    isParenthesizedExpression(n) ||
    isAssertion(n) ||
    isNonNullExpression(n)
  ) {
    n = n.expression;
  }
  return n;
}

export function carryUnsettled(node: Node, site: WrittenSite): void {
  if (site.unsettled.size === 0) return;
  if (isVariableDeclaration(node)) {
    const loop = node.parent.parent;
    const from = isForOfStatement(loop) ? loop.expression : node.initializer;
    if (from !== undefined && readsUnsettled(from, site)) site.unsettled.add(node);
    return;
  }
  if (!isCallExpression(node) || !isPropertyAccessExpression(node.expression)) return;
  if (!readsUnsettled(node.expression.expression, site)) return;
  for (const arg of node.arguments) {
    if (!isArrowFunction(arg) && !isFunctionExpression(arg)) continue;
    for (const p of arg.parameters) site.unsettled.add(p);
  }
}

const holds = (outer: Node, inner: Node): boolean =>
  inner.pos >= outer.pos && inner.end <= outer.end;

export function dropFollowOns(site: WrittenSite): void {
  const asserted = [...site.asserted];
  for (const r of [...readerRefusalsOf(site), ...(followOnsOf.get(site.sourceFile) ?? [])]) {
    if (!readsUnsettled(r.node, site) && !asserted.some((a) => holds(r.node, a))) continue;
    const at = site.diagnostics.indexOf(r.diagnostic);
    if (at >= 0) site.diagnostics.splice(at, 1);
  }
}
