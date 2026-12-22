import ts from 'typescript';
import { declarationOf } from '../abstract-const/declaration-of.js';
import { followOnsOf } from '../abstract-const/readings-refusals.js';
import { identifiersNamed } from '../abstract-const/syntax-lookup.js';
import { walkDeclarationOf } from '../abstract-const/walk-declaration.js';
import { readerRefusalsOf, type WrittenSite } from './written-check.js';

function errorWithin(node: ts.Node, site: WrittenSite): boolean {
  const start = node.getStart(site.sourceFile);
  const end = node.getEnd();
  return site.earlier.some(
    (d) => d.category === 'error' && d.start !== undefined && d.start >= start && d.start < end,
  );
}

function refusedStore(d: ts.VariableDeclaration, site: WrittenSite): boolean {
  if (errorWithin(d, site)) return true;
  if (!ts.isIdentifier(d.name)) return false;
  return identifiersNamed(site.sourceFile, d.name.text).some((id) => {
    const p = id.parent;
    return (
      ts.isBinaryExpression(p) &&
      p.left === id &&
      p.operatorToken.kind >= ts.SyntaxKind.FirstAssignment &&
      p.operatorToken.kind <= ts.SyntaxKind.LastAssignment &&
      declarationOf(id.text, id) === d &&
      errorWithin(p, site)
    );
  });
}

function reads(node: ts.Node, has: (d: ts.Node) => boolean): boolean {
  if (ts.isIdentifier(node)) {
    const d = walkDeclarationOf(node.text, node);
    return d !== undefined && has(d);
  }
  if (ts.isPropertyAccessExpression(node)) return reads(node.expression, has);
  return ts.forEachChild(node, (c) => reads(c, has) || undefined) === true;
}

export function refusedWithin(node: ts.Node, site: WrittenSite): boolean {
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

export const readsRefused = (node: ts.Node, site: WrittenSite): boolean =>
  reads(
    node,
    (d) => site.unsettled.has(d) || (ts.isVariableDeclaration(d) && refusedStore(d, site)),
  );

const readsUnsettled = (node: ts.Node, site: WrittenSite): boolean =>
  reads(node, (d) => site.unsettled.has(d));

export function leaveUnsettled(
  target: ts.Node,
  site: WrittenSite,
  through = rootOf(target) !== target,
): void {
  const n = rootOf(target);
  if (!ts.isIdentifier(n)) return;
  const d =
    ts.isVariableDeclaration(n.parent) && n.parent.name === n ? n.parent : declarationOf(n.text, n);
  if (d === undefined || site.unsettled.has(d)) return;
  site.unsettled.add(d);
  if (!through || !ts.isVariableDeclaration(d) || d.initializer === undefined) return;
  const source = rootOf(d.initializer);
  if (ts.isIdentifier(source)) leaveUnsettled(source, site, true);
}

function rootOf(node: ts.Node): ts.Node {
  let n = node;
  while (
    ts.isElementAccessExpression(n) ||
    ts.isPropertyAccessExpression(n) ||
    ts.isParenthesizedExpression(n) ||
    ts.isAsExpression(n) ||
    ts.isNonNullExpression(n)
  ) {
    n = n.expression;
  }
  return n;
}

export function carryUnsettled(node: ts.Node, site: WrittenSite): void {
  if (site.unsettled.size === 0) return;
  if (ts.isVariableDeclaration(node)) {
    const loop = node.parent.parent;
    const from = ts.isForOfStatement(loop) ? loop.expression : node.initializer;
    if (from !== undefined && readsUnsettled(from, site)) site.unsettled.add(node);
    return;
  }
  if (!ts.isCallExpression(node) || !ts.isPropertyAccessExpression(node.expression)) return;
  if (!readsUnsettled(node.expression.expression, site)) return;
  for (const arg of node.arguments) {
    if (!ts.isArrowFunction(arg) && !ts.isFunctionExpression(arg)) continue;
    for (const p of arg.parameters) site.unsettled.add(p);
  }
}

const holds = (outer: ts.Node, inner: ts.Node): boolean =>
  inner.pos >= outer.pos && inner.end <= outer.end;

export function dropFollowOns(site: WrittenSite): void {
  const asserted = [...site.asserted];
  for (const r of [...readerRefusalsOf(site), ...(followOnsOf.get(site.sourceFile) ?? [])]) {
    if (!readsUnsettled(r.node, site) && !asserted.some((a) => holds(r.node, a))) continue;
    const at = site.diagnostics.indexOf(r.diagnostic);
    if (at >= 0) site.diagnostics.splice(at, 1);
  }
}
