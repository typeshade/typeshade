import { SyntaxKind } from 'typescript/ast';
import type {
  Expression,
  Identifier,
  Node,
  ObjectLiteralElementLike,
  SourceFile,
} from 'typescript/ast';
import {
  isArrayLiteralExpression,
  isBinaryExpression,
  isCallExpression,
  isConditionalExpression,
  isElementAccessExpression,
  isIdentifier,
  isNonNullExpression,
  isObjectLiteralExpression,
  isParameterDeclaration,
  isParenthesizedExpression,
  isPropertyAccessExpression,
  isPropertyAssignment,
  isSatisfiesExpression,
  isSetAccessorDeclaration,
  isShorthandPropertyAssignment,
  isSpreadAssignment,
  isSpreadElement,
  isStatement,
  isStringLiteral,
  isVariableDeclaration,
} from 'typescript/ast/is';
import { elementReadings, readingsFrom, refuseTwoReadings } from '../abstract-const.js';
import { declarationOf } from '../abstract-const/declaration-of.js';
import { UNPROVEN, type Reading } from '../abstract-const/reading.js';
import { freshWalk, TooDeep } from '../abstract-const/reading-walk.js';
import { readingsRefusalsOf, type TwoReadings } from '../abstract-const/readings-refusals.js';
import { identifiersNamed } from '../abstract-const/syntax-lookup.js';
import { readingsAtType, type WrittenInteger } from '../abstract-const/written-readings.js';
import { skipParenNodes } from '../abstract-const/written-syntax.js';
import type { TsCompilerDiagnostic } from '../diagnostic.js';
import { agreesByTruncation } from './structural-congruence.js';
import { readsRefused } from './written-unsettled.js';
import { arrayShape, uniformElement, writtenTypeNode, type WrittenShape } from './written-shape.js';
import { callsConstructor } from '../abstract-const/constructor-callee.js';
import { isAssertion } from '../syntax/wrapper.js';

export interface WrittenSite {
  readonly sourceFile: SourceFile;
  readonly diagnostics: TsCompilerDiagnostic[];
  readonly earlier: readonly TsCompilerDiagnostic[];
  readonly refused: Set<Node>;
  readonly asserted: Set<Node>;
  readonly unsettled: Set<Node>;
  readonly judged: Set<Node>;
  readonly seen: Set<string>;
}

export interface WrittenPlace {
  readonly own: string;
  readonly elements: string;
}

export const quoted = (name: string): WrittenPlace => ({
  own: `"${name}"`,
  elements: `the elements of "${name}"`,
});

const statementAround = (node: Node): Node => {
  let n = node;
  while (n.parent !== undefined && !isStatement(n)) n = n.parent;
  return n;
};

const isAsserted = (node: Node): boolean => {
  let n = node.parent;
  while (isParenthesizedExpression(n)) n = n.parent;
  return isAssertion(n);
};

export const readerRefusalsOf = (site: WrittenSite) =>
  (readingsRefusalsOf.get(site.sourceFile) ?? []).filter(
    (r) => r.written === undefined && !r.target,
  );

export function saidAlready(node: Node, site: WrittenSite): boolean {
  const readers = new Set(isAsserted(node) ? readerRefusalsOf(site).map((r) => r.diagnostic) : []);
  const start = node.getStart(site.sourceFile);
  const end = node.getEnd();
  const widest = statementAround(node).getWidth(site.sourceFile);
  return site.earlier.some(
    (d) =>
      d.category === 'error' &&
      !readers.has(d) &&
      d.start !== undefined &&
      d.start < end &&
      d.start + d.length > start &&
      d.length <= widest,
  );
}

export function unprovenOnBound(e: unknown): Reading[] {
  if (!(e instanceof TooDeep || e instanceof RangeError)) throw e;
  return [UNPROVEN];
}

const holdsRefused = (node: Node, site: WrittenSite): boolean =>
  [...site.refused].some((r) => r.pos >= node.pos && r.end <= node.end);

const differs = (node: Expression, type: WrittenInteger): boolean =>
  readingsAtType(readingsFrom(node), type) !== undefined;

function differsApart(node: Expression, type: WrittenInteger, site: WrittenSite): boolean {
  const operands = isBinaryExpression(node)
    ? [node.left, node.right]
    : isParenthesizedExpression(node)
      ? [node.expression]
      : [];
  return operands.some(
    (o) => (!readsRefused(o, site) && differs(o, type)) || differsApart(o, type, site),
  );
}

function computesMath(node: Node, type: WrittenInteger): boolean {
  if (
    isCallExpression(node) &&
    isPropertyAccessExpression(node.expression) &&
    node.expression.expression.getText() === 'Math' &&
    node.arguments.some((a) => differs(a, type))
  ) {
    return true;
  }
  return node.forEachChild((c) => computesMath(c, type) || undefined) === true;
}

const isMathCall = (node: Node): boolean =>
  isCallExpression(node) &&
  isPropertyAccessExpression(node.expression) &&
  node.expression.expression.getText() === 'Math';

function passedToMath(node: Node): boolean {
  for (let n = node.parent; n !== undefined && !isStatement(n); n = n.parent) {
    if (isMathCall(n)) return true;
  }
  return false;
}

const isUntypedSetterValue = (node: Node): boolean => {
  if (!isIdentifier(node)) return false;
  const d = declarationOf(node.text, node);
  return (
    d !== undefined &&
    isParameterDeclaration(d) &&
    d.type === undefined &&
    isSetAccessorDeclaration(d.parent)
  );
};

export function refuseAt(
  node: Expression,
  type: WrittenInteger,
  readings: TwoReadings,
  place: string | { readonly consumer: string },
  site: WrittenSite,
): void {
  if (holdsRefused(node, site) || saidAlready(node, site)) return;
  if (isUntypedSetterValue(skipParenNodes(node))) return;
  if (readsRefused(node, site) && !differsApart(node, type, site)) return;
  site.refused.add(node);
  if (isAsserted(node)) site.asserted.add(node);
  const inexact = readings.unproven !== true && !Number.isSafeInteger(readings.ts);
  const noEdit = inexact || computesMath(node, type) || passedToMath(node);
  refuseTwoReadings(site.sourceFile, site.diagnostics, {
    node,
    operation: node.parent,
    operator: typeof place === 'string' ? type : place.consumer,
    readings: noEdit ? { ...readings, noEdit: true } : readings,
    peer: type,
    target: false,
    ...(typeof place === 'string' ? { written: place } : {}),
  });
}

function checkStored(
  array: Identifier,
  element: WrittenShape,
  place: WrittenPlace,
  site: WrittenSite,
): boolean {
  const d = declarationOf(array.text, array);
  if (d === undefined || !isVariableDeclaration(d) || writtenTypeNode(d) !== undefined) {
    return false;
  }
  const init = d.initializer === undefined ? undefined : skipParenNodes(d.initializer);
  if (init === undefined || !isArrayLiteralExpression(init)) return false;
  checkWritten(init, arrayShape(element), place, site);
  for (const id of identifiersNamed(site.sourceFile, array.text)) {
    const access = id.parent;
    if (!isElementAccessExpression(access) || access.expression !== id) continue;
    const store = access.parent;
    if (
      isBinaryExpression(store) &&
      store.left === access &&
      store.operatorToken.kind === SyntaxKind.EqualsToken &&
      declarationOf(id.text, id) === d
    ) {
      checkWritten(store.right, element, { own: place.elements, elements: place.elements }, site);
    }
  }
  return true;
}

function elementsDiffering(
  node: Expression,
  type: WrittenInteger,
  site: WrittenSite,
): TwoReadings | undefined {
  let xs: Reading[] | undefined;
  try {
    xs = elementReadings(node, site.sourceFile, freshWalk());
  } catch (e) {
    xs = unprovenOnBound(e);
  }
  return xs === undefined ? undefined : readingsAtType(xs, type);
}

export function checkWritten(
  node: Expression | undefined,
  shape: WrittenShape | undefined,
  place: WrittenPlace,
  site: WrittenSite,
): void {
  if (node === undefined || shape === undefined) return;
  const key = `${String(node.pos)}:${String(node.end)}:${JSON.stringify(shape)}`;
  if (site.seen.has(key)) return;
  site.seen.add(key);
  const n = skipParenNodes(node);
  if (isAssertion(n) || isSatisfiesExpression(n) || isNonNullExpression(n)) {
    checkWritten(n.expression, shape, place, site);
    if (site.judged.has(n.expression)) site.judged.add(node).add(n);
    return;
  }
  if (shape.kind === 'scalar') {
    site.judged.add(node).add(n);
    const readings = readingsAtType(readingsFrom(node), shape.type);
    if (readings !== undefined && !agreesByTruncation(n, shape.type))
      refuseAt(node, shape.type, readings, place.own, site);
    return;
  }
  if (isConditionalExpression(n)) {
    checkWritten(n.whenTrue, shape, place, site);
    checkWritten(n.whenFalse, shape, place, site);
    return;
  }
  if (shape.kind === 'struct') {
    checkStruct(n, shape, place, site);
    return;
  }
  const inner = { own: place.elements, elements: place.elements };
  if (shape.kind === 'tuple' && isArrayLiteralExpression(n)) {
    n.elements.forEach((e, i) => {
      if (isSpreadElement(e)) return;
      checkWritten(e, shape.elements[i], inner, site);
    });
    return;
  }
  const element = uniformElement(shape);
  if (element === undefined) return;
  if (isArrayLiteralExpression(n)) {
    for (const e of n.elements) {
      if (!isSpreadElement(e)) checkWritten(e, element, inner, site);
    }
  } else if (callsConstructor(n, /^array$/)) {
    for (const e of n.arguments) checkWritten(e, element, inner, site);
  } else if (element.kind === 'scalar') {
    if (isIdentifier(n) && checkStored(n, element, place, site)) return;
    site.judged.add(node).add(n);
    const readings = elementsDiffering(n, element.type, site);
    if (readings !== undefined) {
      refuseAt(node, element.type, { ...readings, noEdit: true }, place.elements, site);
    }
  }
}

function overridden(
  shape: WrittenShape & { readonly kind: 'struct' },
  later: readonly ObjectLiteralElementLike[],
): WrittenShape {
  const names = new Set(later.map((p) => (isSpreadAssignment(p) ? undefined : p.name?.getText())));
  return {
    ...shape,
    key: `${shape.key}-${[...names].join()}`,
    member: (name) => (names.has(name) ? undefined : shape.member(name)),
  };
}

function checkStruct(
  n: Expression,
  shape: WrittenShape & { readonly kind: 'struct' },
  place: WrittenPlace,
  site: WrittenSite,
): void {
  if (isIdentifier(n)) {
    const d = declarationOf(n.text, n);
    if (d !== undefined && isVariableDeclaration(d) && writtenTypeNode(d) === undefined) {
      checkWritten(d.initializer, shape, place, site);
    }
    return;
  }
  if (!isObjectLiteralExpression(n)) return;
  n.properties.forEach((p, i) => {
    if (isSpreadAssignment(p)) {
      checkWritten(p.expression, overridden(shape, n.properties.slice(i + 1)), place, site);
      return;
    }
    const value = isPropertyAssignment(p)
      ? p.initializer
      : isShorthandPropertyAssignment(p) && isIdentifier(p.name)
        ? p.name
        : undefined;
    if (value === undefined || !(isIdentifier(p.name) || isStringLiteral(p.name))) return;
    const name = p.name.text;
    checkWritten(
      value,
      shape.member(name),
      {
        own: `"${name}" of "${shape.name}"`,
        elements: `the elements of "${name}" of "${shape.name}"`,
      },
      site,
    );
  });
}
