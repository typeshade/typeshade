// Implements: Rule 5.1 (docs/language-design.md; traced in reqs/).
import { SyntaxKind, tokenToString } from 'typescript/ast';
import type { Declaration, Expression, Node, SourceFile } from 'typescript/ast';
import {
  isArrowFunction,
  isBinaryExpression,
  isBindingElement,
  isBreakOrContinueStatement,
  isCallExpression,
  isElementAccessExpression,
  isExportSpecifier,
  isExpression,
  isExpressionWithTypeArguments,
  isIdentifier,
  isLabeledStatement,
  isNewExpression,
  isParameterDeclaration,
  isPostfixUnaryExpression,
  isPrefixUnaryExpression,
  isShorthandPropertyAssignment,
  isTaggedTemplateExpression,
  isTemplateSpan,
  isTypeNode,
} from 'typescript/ast/is';
import { isCodeSignature } from '../syntax/code-signature.js';
import { nodeRunTable } from '../source-file/run-state.js';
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
import { constructorCallee } from '../abstract-const/constructor-callee.js';

const VALUES = new Set([
  SyntaxKind.Identifier,
  SyntaxKind.BinaryExpression,
  SyntaxKind.PrefixUnaryExpression,
  SyntaxKind.PostfixUnaryExpression,
  SyntaxKind.CallExpression,
  SyntaxKind.PropertyAccessExpression,
  SyntaxKind.ElementAccessExpression,
  SyntaxKind.ConditionalExpression,
  SyntaxKind.ParenthesizedExpression,
  SyntaxKind.NonNullExpression,
  SyntaxKind.AsExpression,
  SyntaxKind.SatisfiesExpression,
  SyntaxKind.TypeAssertionExpression,
  SyntaxKind.TaggedTemplateExpression,
  SyntaxKind.AwaitExpression,
  SyntaxKind.TypeOfExpression,
  SyntaxKind.DeleteExpression,
  SyntaxKind.VoidExpression,
]);

const COMPUTED = new Set([
  SyntaxKind.BinaryExpression,
  SyntaxKind.PrefixUnaryExpression,
  SyntaxKind.ParenthesizedExpression,
]);

const readsDeclaration = (node: Node, d: Declaration): boolean =>
  (isIdentifier(node) && declarationOf(node.text, node) === d) ||
  node.forEachChild((c) => readsDeclaration(c, d) || undefined) === true;

const overlaps = (a: Node, b: Node): boolean =>
  (a.pos <= b.pos && a.end >= b.end) || (b.pos <= a.pos && b.end >= a.end);

function isParameterAfterRefusal(node: Expression, site: WrittenSite): boolean {
  if (site.refused.size === 0 || !isIdentifier(node)) return false;
  const d = declarationOf(node.text, node);
  if (d === undefined || !isParameterDeclaration(d)) return false;
  const sources = parameterSources(d, site.sourceFile);
  const fed = Array.isArray(sources) ? (sources as readonly Source[]).map(sourceExpression) : [];
  return [...site.refused].some(
    (r) => readsDeclaration(r, d) || fed.some((source) => overlaps(source, r)),
  );
}

const isName = (node: Node): boolean => {
  const p = node.parent;
  if (isShorthandPropertyAssignment(p)) return false;
  return (
    (p as { readonly name?: Node }).name === node ||
    (isBindingElement(p) && p.propertyName === node) ||
    isExportSpecifier(p) ||
    isLabeledStatement(p) ||
    isBreakOrContinueStatement(p)
  );
};

const isFunctionName = (node: Expression): boolean =>
  isIdentifier(node) && calleeAt(node.text, node) !== undefined;

const loweredBodies = nodeRunTable<Node, boolean>();

function isLowered(f: Node, sourceFile: SourceFile): boolean {
  let known = loweredBodies.get(f);
  if (known === undefined) {
    const has = (n: Node): boolean =>
      (isExpression(n) && loweredTypeOf(sourceFile, n) !== undefined) ||
      n.forEachChild((c) => has(c) || undefined) === true;
    known = has(f);
    loweredBodies.set(f, known);
  }
  return known;
}

function neverRuns(node: Node, site: WrittenSite): boolean {
  for (let n: Node | undefined = node.parent; n !== undefined; n = n.parent) {
    if (isCodeSignature(n)) return !isLowered(n, site.sourceFile);
  }
  return false;
}

function differingDeclarations(node: Node, out: Set<Node> = new Set()): Set<Node> {
  if (isIdentifier(node)) {
    const d = walkDeclarationOf(node.text, node);
    if (
      d !== undefined &&
      !isCodeSignature(d) &&
      differingAt(readingsFrom(node), node) !== undefined
    ) {
      out.add(d);
    }
  }
  node.forEachChild((c) => void differingDeclarations(c, out));
  return out;
}

function readsAlreadyRefused(node: Node, site: WrittenSite): boolean {
  const refused = readingsRefusalsOf.get(site.sourceFile) ?? [];
  if (refused.length === 0) return false;
  const read = differingDeclarations(node);
  return refused.some((r) => [...differingDeclarations(r.node)].some((d) => read.has(d)));
}

function differing(node: Expression, site: WrittenSite): Differing | undefined {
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

export function consumerName(consumer: Node): string {
  if (isCallExpression(consumer)) return authoredText(consumer.expression);
  if (isArrowFunction(consumer)) return '=>';
  if (isNewExpression(consumer)) return `new ${authoredText(consumer.expression)}`;
  if (isBinaryExpression(consumer)) return consumer.operatorToken.getText();
  if (isPrefixUnaryExpression(consumer) || isPostfixUnaryExpression(consumer)) {
    return tokenToString(consumer.operator)!;
  }
  if (isElementAccessExpression(consumer)) return '[]';
  if (isTaggedTemplateExpression(consumer)) return authoredText(consumer.tag);
  if (isTemplateSpan(consumer)) return 'template literal';
  const name = (consumer as { readonly name?: Node }).name;
  if (name !== undefined) return authoredText(name as Expression);
  return consumer.getFirstToken()!.getText();
}

const covered = (node: Node, site: WrittenSite): boolean =>
  [...site.refused].some((r) => r.pos <= node.pos && r.end >= node.end);

const calleeRefused = (at: Node, site: WrittenSite): boolean =>
  (isCallExpression(at) || isNewExpression(at)) &&
  (readsRefused(at.expression, site) ||
    calleeOf(at)?.parameters.some((p) => refusedWithin(p, site)) === true);

const isLogical = (node: Expression): boolean =>
  isPrefixUnaryExpression(node) && node.operator === SyntaxKind.ExclamationToken;

const rewrapsItself = (at: Node, type: string): boolean =>
  isCallExpression(at) && constructorCallee(at) === type;

function returnsRefusedBody(node: Node, site: WrittenSite): boolean {
  const f = isCallExpression(node) ? calleeAt(node.expression.getText(), node) : undefined;
  if (f === undefined) return false;
  return (readingsRefusalsOf.get(site.sourceFile) ?? []).some(
    (r) => r.node.pos >= f.pos && r.node.end <= f.end,
  );
}

function refuseUse(node: Expression, site: WrittenSite): void {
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
  const target = isBinaryExpression(verdict.at) ? verdict.at.left : undefined;
  if (target !== undefined) leaveUnsettled(target, site);
}

export function refuseTwoReadingUses(site: WrittenSite): void {
  const visit = (node: Node): void => {
    if (isTypeNode(node) || isExpressionWithTypeArguments(node)) return;
    node.forEachChild(visit);
    if (VALUES.has(node.kind)) refuseUse(node as Expression, site);
  };
  visit(site.sourceFile);
}
