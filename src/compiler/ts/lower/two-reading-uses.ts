// Implements: Rule 5.1 (docs/language-design.md; traced in reqs/).
import ts from 'typescript';
import { elementReadings, readingsFrom } from '../abstract-const.js';
import { authoredText } from '../abstract-const/authored-text.js';
import { declarationOf } from '../abstract-const/declaration-of.js';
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

const isParameterAfterRefusal = (node: ts.Expression, site: WrittenSite): boolean => {
  if (site.refused.size === 0 || !ts.isIdentifier(node)) return false;
  const d = declarationOf(node.text, node);
  return d !== undefined && ts.isParameter(d);
};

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

const isFunctionName = (node: ts.Expression): boolean => {
  if (!ts.isIdentifier(node)) return false;
  const d = declarationOf(node.text, node);
  return (
    d !== undefined &&
    (ts.isFunctionDeclaration(d) ||
      (ts.isVariableDeclaration(d) &&
        d.initializer !== undefined &&
        ts.isFunctionLike(skipParenNodes(d.initializer))))
  );
};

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

function refuseUse(node: ts.Expression, site: WrittenSite): void {
  if (outermost(node) !== node || isName(node)) return;
  if (site.judged.has(node) || site.judged.has(skipParenNodes(node)) || covered(node, site)) return;
  const found = differing(node, site);
  if (found === undefined || readsOnlyContextParameters(node)) return;
  const verdict = verdictOf(node);
  if (verdict.kind !== 'refuse') return;
  if (refusedUse(verdict.at, site) || calleeRefused(verdict.at, site)) return;
  if (isParameterAfterRefusal(node, site)) return;
  const before = site.refused.size;
  const place = verdict.written ?? { consumer: consumerName(verdict.at) };
  refuseAt(node, found.type, found.readings, place, site);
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
