// Implements: Rule 5.1 (docs/language-design.md; traced in reqs/).
import ts from 'typescript';
import { elementReadings, readingsFrom } from '../abstract-const.js';
import { authoredText } from '../abstract-const/authored-text.js';
import { declarationOf } from '../abstract-const/declaration-of.js';
import { calleeAt } from '../abstract-const/callee-at.js';
import { walkDeclarationOf } from '../abstract-const/walk-declaration.js';
import { readingsRefusalsOf } from '../abstract-const/readings-refusals.js';
import { sourceExpression, type Source } from '../abstract-const/callback-sources.js';
import { parameterSources } from '../abstract-const/parameter-sources.js';
import { freshWalk } from '../abstract-const/reading-walk.js';
import { skipParenNodes } from '../abstract-const/written-syntax.js';
import { loweredTypeOf } from '../symbols/lowered-expressions.js';
import { outermost, verdictOf } from './two-reading-consumer.js';
import { differingAt, readsOnlyContextParameters, type Differing } from './two-reading-value.js';
import {
  refuseAt,
  saidAlready as refusedUse,
  unprovenOnBound,
  type WrittenSite,
} from './written-check.js';
import { calleeOf } from './written-callee.js';
import { agreesByTruncation } from './structural-congruence.js';
import { leaveUnsettled, readsRefused, refusedWithin } from './written-unsettled.js';

const VALUES = new Set([
  ts.SyntaxKind.Identifier,
  ts.SyntaxKind.BinaryExpression,
  ts.SyntaxKind.PrefixUnaryExpression,
  ts.SyntaxKind.PostfixUnaryExpression,
  ts.SyntaxKind.CallExpression,
  ts.SyntaxKind.PropertyAccessExpression,
  ts.SyntaxKind.ElementAccessExpression,
  ts.SyntaxKind.ConditionalExpression,
  ts.SyntaxKind.ParenthesizedExpression,
  ts.SyntaxKind.NonNullExpression,
  ts.SyntaxKind.AsExpression,
  ts.SyntaxKind.SatisfiesExpression,
  ts.SyntaxKind.TypeAssertionExpression,
  ts.SyntaxKind.TaggedTemplateExpression,
  ts.SyntaxKind.AwaitExpression,
  ts.SyntaxKind.TypeOfExpression,
  ts.SyntaxKind.DeleteExpression,
  ts.SyntaxKind.VoidExpression,
]);

const COMPUTED = new Set([
  ts.SyntaxKind.BinaryExpression,
  ts.SyntaxKind.PrefixUnaryExpression,
  ts.SyntaxKind.ParenthesizedExpression,
]);

const readsDeclaration = (node: ts.Node, d: ts.Declaration): boolean =>
  (ts.isIdentifier(node) && declarationOf(node.text, node) === d) ||
  ts.forEachChild(node, (c) => readsDeclaration(c, d) || undefined) === true;

const overlaps = (a: ts.Node, b: ts.Node): boolean =>
  (a.pos <= b.pos && a.end >= b.end) || (b.pos <= a.pos && b.end >= a.end);

function isParameterAfterRefusal(node: ts.Expression, site: WrittenSite): boolean {
  if (site.refused.size === 0 || !ts.isIdentifier(node)) return false;
  const d = declarationOf(node.text, node);
  if (d === undefined || !ts.isParameter(d)) return false;
  const sources = parameterSources(d, site.sourceFile);
  const fed = Array.isArray(sources) ? (sources as readonly Source[]).map(sourceExpression) : [];
  return [...site.refused].some(
    (r) => readsDeclaration(r, d) || fed.some((source) => overlaps(source, r)),
  );
}

const isName = (node: ts.Node): boolean => {
  const p = node.parent;
  if (ts.isShorthandPropertyAssignment(p)) return false;
  return (
    (p as { readonly name?: ts.Node }).name === node ||
    (ts.isBindingElement(p) && p.propertyName === node) ||
    ts.isExportSpecifier(p) ||
    ts.isLabeledStatement(p) ||
    ts.isBreakOrContinueStatement(p)
  );
};

const isFunctionName = (node: ts.Expression): boolean =>
  ts.isIdentifier(node) && calleeAt(node.text, node) !== undefined;

const loweredBodies = new WeakMap<ts.Node, boolean>();

function isLowered(f: ts.Node, sourceFile: ts.SourceFile): boolean {
  let known = loweredBodies.get(f);
  if (known === undefined) {
    const has = (n: ts.Node): boolean =>
      (ts.isExpression(n) && loweredTypeOf(sourceFile, n) !== undefined) ||
      ts.forEachChild(n, (c) => has(c) || undefined) === true;
    known = has(f);
    loweredBodies.set(f, known);
  }
  return known;
}

function neverRuns(node: ts.Node, site: WrittenSite): boolean {
  for (let n: ts.Node | undefined = node.parent; n !== undefined; n = n.parent) {
    if (ts.isFunctionLike(n)) return !isLowered(n, site.sourceFile);
  }
  return false;
}

function differingDeclarations(node: ts.Node, out: Set<ts.Node> = new Set()): Set<ts.Node> {
  if (ts.isIdentifier(node)) {
    const d = walkDeclarationOf(node.text, node);
    if (
      d !== undefined &&
      !ts.isFunctionLike(d) &&
      differingAt(readingsFrom(node), node) !== undefined
    ) {
      out.add(d);
    }
  }
  ts.forEachChild(node, (c) => void differingDeclarations(c, out));
  return out;
}

function readsAlreadyRefused(node: ts.Node, site: WrittenSite): boolean {
  const refused = readingsRefusalsOf.get(site.sourceFile) ?? [];
  if (refused.length === 0) return false;
  const read = differingDeclarations(node);
  return refused.some((r) => [...differingDeclarations(r.node)].some((d) => read.has(d)));
}

function differing(node: ts.Expression, site: WrittenSite): Differing | undefined {
  const kind = loweredTypeOf(site.sourceFile, node)?.kind;
  if ((kind === 'struct' && !COMPUTED.has(node.kind)) || isFunctionName(node)) return undefined;
  if (kind !== 'array') return differingAt(readingsFrom(node), node);
  let xs;
  try {
    xs = elementReadings(node, site.sourceFile, freshWalk()) ?? [];
  } catch (e) {
    xs = unprovenOnBound(e);
  }
  return differingAt(xs, node);
}

export function consumerName(consumer: ts.Node): string {
  if (ts.isCallExpression(consumer)) return authoredText(consumer.expression);
  if (ts.isArrowFunction(consumer)) return '=>';
  if (ts.isNewExpression(consumer)) return `new ${authoredText(consumer.expression)}`;
  if (ts.isBinaryExpression(consumer)) return consumer.operatorToken.getText();
  if (ts.isPrefixUnaryExpression(consumer) || ts.isPostfixUnaryExpression(consumer)) {
    return ts.tokenToString(consumer.operator)!;
  }
  if (ts.isElementAccessExpression(consumer)) return '[]';
  if (ts.isTaggedTemplateExpression(consumer)) return authoredText(consumer.tag);
  if (ts.isTemplateSpan(consumer)) return 'template literal';
  const name = (consumer as { readonly name?: ts.Node }).name;
  if (name !== undefined) return authoredText(name as ts.Expression);
  return consumer.getFirstToken()!.getText();
}

const covered = (node: ts.Node, site: WrittenSite): boolean =>
  [...site.refused].some((r) => r.pos <= node.pos && r.end >= node.end);

const calleeRefused = (at: ts.Node, site: WrittenSite): boolean =>
  (ts.isCallExpression(at) || ts.isNewExpression(at)) &&
  (readsRefused(at.expression, site) ||
    calleeOf(at)?.parameters.some((p) => refusedWithin(p, site)) === true);

const isLogical = (node: ts.Expression): boolean =>
  ts.isPrefixUnaryExpression(node) && node.operator === ts.SyntaxKind.ExclamationToken;

const rewrapsItself = (at: ts.Node, type: string): boolean =>
  ts.isCallExpression(at) && ts.isIdentifier(at.expression) && at.expression.text === type;

function returnsRefusedBody(node: ts.Node, site: WrittenSite): boolean {
  const f = ts.isCallExpression(node) ? calleeAt(node.expression.getText(), node) : undefined;
  if (f === undefined) return false;
  return (readingsRefusalsOf.get(site.sourceFile) ?? []).some(
    (r) => r.node.pos >= f.pos && r.node.end <= f.end,
  );
}

function refuseUse(node: ts.Expression, site: WrittenSite): void {
  if (outermost(node) !== node || isName(node) || isLogical(node)) return;
  if (site.judged.has(node) || site.judged.has(skipParenNodes(node)) || covered(node, site)) return;
  const found = differing(node, site);
  if (found === undefined || agreesByTruncation(node, found.type)) return;
  if (readsOnlyContextParameters(node) || neverRuns(node, site)) return;
  const verdict = verdictOf(node);
  if (verdict.kind !== 'refuse') return;
  if (refusedUse(verdict.at, site) || calleeRefused(verdict.at, site)) return;
  if (returnsRefusedBody(skipParenNodes(node), site)) return;
  if (isParameterAfterRefusal(node, site) || readsAlreadyRefused(node, site)) return;
  const before = site.refused.size;
  const place = verdict.written ?? { consumer: consumerName(verdict.at) };
  const readings = rewrapsItself(verdict.at, found.type)
    ? { ...found.readings, noEdit: true }
    : found.readings;
  refuseAt(node, found.type, readings, place, site);
  if (site.refused.size === before) return;
  const target = ts.isBinaryExpression(verdict.at) ? verdict.at.left : undefined;
  if (target !== undefined) leaveUnsettled(target, site);
}

export function refuseTwoReadingUses(site: WrittenSite): void {
  const visit = (node: ts.Node): void => {
    if (ts.isTypeNode(node)) return;
    ts.forEachChild(node, visit);
    if (VALUES.has(node.kind)) refuseUse(node as ts.Expression, site);
  };
  visit(site.sourceFile);
}
