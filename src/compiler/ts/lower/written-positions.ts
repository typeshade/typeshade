// Implements: Rule 5.1 (docs/language-design.md; traced in reqs/).
import ts from 'typescript';
import {
  binaryReadingsOf,
  reportAbstractDivisions,
  type DivisionEditCheck,
} from '../abstract-const.js';
import type { Reading } from '../abstract-const/reading.js';
import { readingsRefusalsOf } from '../abstract-const/readings-refusals.js';
import { freshWalk } from '../abstract-const/reading-walk.js';
import { readingsAtType, type WrittenInteger } from '../abstract-const/written-readings.js';
import { skipParenNodes } from '../abstract-const/written-syntax.js';
import type { TsCompilerDiagnostic } from '../diagnostic.js';
import { calleeOf } from './written-callee.js';
import {
  checkAssertion,
  checkAtomic,
  checkBinding,
  checkConstructor,
  checkLoweredCall,
} from './written-forms.js';
import { vectorStored } from './written-lowered.js';
import { refuseTwoReadingUses } from './two-reading-uses.js';
import {
  checkWritten,
  quoted,
  unprovenOnBound,
  refuseAt,
  type WrittenPlace,
  type WrittenSite,
} from './written-check.js';
import {
  carryUnsettled,
  dropFollowOns,
  leaveUnsettled,
  refusedWithin,
} from './written-unsettled.js';
import {
  classAround,
  scalarShape,
  shapeOfPlace,
  shapeOfType,
  shapeOfValue,
  elementShape,
  writtenResultNode,
  writtenTypeNode,
  type WrittenShape,
} from './written-shape.js';

const CARRIED = new Map<ts.SyntaxKind, ts.SyntaxKind>([
  [ts.SyntaxKind.PlusEqualsToken, ts.SyntaxKind.PlusToken],
  [ts.SyntaxKind.MinusEqualsToken, ts.SyntaxKind.MinusToken],
  [ts.SyntaxKind.AsteriskEqualsToken, ts.SyntaxKind.AsteriskToken],
  [ts.SyntaxKind.BarEqualsToken, ts.SyntaxKind.BarToken],
  [ts.SyntaxKind.AmpersandEqualsToken, ts.SyntaxKind.AmpersandToken],
  [ts.SyntaxKind.CaretEqualsToken, ts.SyntaxKind.CaretToken],
  [ts.SyntaxKind.LessThanLessThanEqualsToken, ts.SyntaxKind.LessThanLessThanToken],
]);

const STORES = new Set([
  ts.SyntaxKind.EqualsToken,
  ts.SyntaxKind.QuestionQuestionEqualsToken,
  ts.SyntaxKind.BarBarEqualsToken,
  ts.SyntaxKind.AmpersandAmpersandEqualsToken,
]);

const nameText = (n: ts.Node | undefined): string | undefined =>
  n !== undefined && (ts.isIdentifier(n) || ts.isStringLiteral(n) || ts.isPrivateIdentifier(n))
    ? n.text
    : undefined;

function memberPlace(owner: string | undefined, name: string): WrittenPlace {
  const own = owner === undefined ? `"${name}"` : `"${name}" of "${owner}"`;
  return { own, elements: `the elements of ${own}` };
}

function placeOf(target: ts.Expression): WrittenPlace {
  const t =
    ts.isParenthesizedExpression(target) ||
    ts.isNonNullExpression(target) ||
    ts.isAsExpression(target)
      ? target.expression
      : target;
  if (ts.isIdentifier(t)) return quoted(t.text);
  if (ts.isElementAccessExpression(t)) {
    const array = placeOf(t.expression);
    return { own: array.elements, elements: array.elements };
  }
  if (ts.isPropertyAccessExpression(t)) {
    const base = t.expression;
    const owner = base.kind === ts.SyntaxKind.ThisKeyword ? undefined : shapeOfPlace(base);
    const name =
      owner?.kind === 'struct'
        ? owner.name
        : base.kind === ts.SyntaxKind.ThisKeyword
          ? classAround(t)?.name?.text
          : ts.isIdentifier(base)
            ? base.text
            : undefined;
    return memberPlace(name, t.name.text);
  }
  return quoted(t.getText());
}

function storedInto(
  target: ts.Expression,
  value: ts.Expression,
): {
  readonly shape: WrittenShape | undefined;
  readonly place: WrittenPlace;
  readonly wholeVector: boolean;
} {
  const found = vectorStored(target, value);
  if (found === undefined) {
    const shape = shapeOfPlace(target);
    return { shape, place: placeOf(target), wholeVector: false };
  }
  const own = `a component of ${placeOf(found.vector).own}`;
  return {
    shape: scalarShape(found.type),
    place: { own, elements: own },
    wholeVector: found.whole,
  };
}

function functionName(f: ts.SignatureDeclaration): string {
  const own = nameText(f.name);
  if (own !== undefined) return own;
  const holder = f.parent;
  return (
    nameText((holder as { readonly name?: ts.Node }).name) ??
    (ts.isConstructorDeclaration(f) ? 'constructor' : 'this function')
  );
}

function functionAround(node: ts.Node): ts.SignatureDeclaration | undefined {
  for (let n: ts.Node | undefined = node.parent; n !== undefined; n = n.parent) {
    if (ts.isFunctionLike(n)) return n as ts.SignatureDeclaration;
  }
  return undefined;
}

function checkResult(value: ts.Expression, f: ts.SignatureDeclaration, site: WrittenSite): void {
  const name = functionName(f);
  checkWritten(
    value,
    shapeOfType(writtenResultNode(f)),
    { own: `the result of "${name}"`, elements: `the elements of the result of "${name}"` },
    site,
  );
}

function checkFill(node: ts.CallExpression | ts.NewExpression, site: WrittenSite): boolean {
  const callee = node.expression;
  if (!ts.isPropertyAccessExpression(callee) || callee.name.text !== 'fill') return false;
  const shape = shapeOfPlace(callee.expression);
  const value = node.arguments?.[0];
  const element = elementShape(shape, undefined);
  if (element === undefined || value === undefined) return false;
  const place = placeOf(callee.expression).elements;
  const before = site.refused.size;
  checkWritten(value, element, { own: place, elements: place }, site);
  if (site.refused.size > before) leaveUnsettled(callee.expression, site, true);
  return true;
}

function checkPattern(
  pattern: ts.ArrayLiteralExpression,
  values: ts.Expression,
  site: WrittenSite,
): void {
  const given = skipParenNodes(values);
  if (!ts.isArrayLiteralExpression(given)) return;
  pattern.elements.forEach((target, i) => {
    const value = given.elements[i];
    if (value === undefined) return;
    const before = site.refused.size;
    const { shape, place } = storedInto(target, value);
    checkWritten(value, shape, place, site);
    if (site.refused.size > before) leaveUnsettled(target, site);
  });
}

function checkArguments(node: ts.CallExpression | ts.NewExpression, site: WrittenSite): void {
  const args = node.arguments;
  if (args === undefined || args.length === 0) return;
  if (checkConstructor(node, site)) return;
  if (checkFill(node, site)) return;
  if (checkAtomic(node, site)) return;
  const callee = calleeOf(node);
  if (callee === undefined) {
    checkLoweredCall(node, site);
    return;
  }
  const parameters = callee.parameters.filter(
    (p) => !(ts.isIdentifier(p.name) && p.name.text === 'this'),
  );
  args.forEach((arg, i) => {
    const last = parameters[parameters.length - 1];
    const rest = last?.dotDotDotToken !== undefined && i >= parameters.length - 1;
    const p = rest ? last : parameters[i];
    if (p === undefined || ts.isSpreadElement(arg) || refusedWithin(p, site)) return;
    const whole = shapeOfType(writtenTypeNode(p), callee.typeArguments);
    const shape = rest && whole?.kind === 'array' ? whole.element : whole;
    const name = nameText(p.name) ?? String(i + 1);
    checkWritten(
      arg,
      shape,
      {
        own: `"${name}" of "${callee.name}"`,
        elements: `the elements of "${name}" of "${callee.name}"`,
      },
      site,
    );
  });
}

function checkCompound(
  node: ts.BinaryExpression,
  op: ts.SyntaxKind,
  type: WrittenInteger,
  place: string,
  site: WrittenSite,
): void {
  let xs: Reading[];
  try {
    xs = binaryReadingsOf(node, op, node.left, node.right, site.sourceFile, freshWalk()) ?? [];
  } catch (e) {
    xs = unprovenOnBound(e);
  }
  site.judged.add(node.right);
  const readings = readingsAtType(xs, type);
  if (readings !== undefined) {
    refuseAt(node.right, type, readings, place, site);
  }
}

function checkDeclaration(
  node: ts.VariableDeclaration | ts.PropertyDeclaration,
  site: WrittenSite,
): void {
  const name = nameText(node.name);
  if (node.initializer === undefined) return;
  if (name === undefined) {
    checkBinding(node, site);
    return;
  }
  const type = writtenTypeNode(node);
  if (type !== undefined && refusedWithin(type, site)) return;
  const shape = type === undefined ? shapeOfValue(node.initializer) : shapeOfType(type);
  if (type === undefined && shape?.kind !== 'array' && shape?.kind !== 'tuple') return;
  const owner =
    ts.isPropertyDeclaration(node) && ts.isClassLike(node.parent)
      ? node.parent.name?.text
      : undefined;
  checkWritten(
    node.initializer,
    shape,
    ts.isPropertyDeclaration(node) ? memberPlace(owner, name) : quoted(name),
    site,
  );
}

function storeTarget(node: ts.Node): ts.Node | undefined {
  if (ts.isVariableDeclaration(node)) return node.name;
  if (!ts.isBinaryExpression(node)) return undefined;
  const kind = node.operatorToken.kind;
  return STORES.has(kind) || CARRIED.has(kind) ? node.left : undefined;
}

const storesRefused = (node: ts.Node, site: WrittenSite): boolean =>
  ts.isBinaryExpression(node) &&
  node.operatorToken.kind === ts.SyntaxKind.EqualsToken &&
  refusedWithin(node.right, site);

function checkStoreOrPosition(node: ts.Node, before: number, site: WrittenSite): void {
  checkNode(node, site);
  const target = storeTarget(node);
  if (target === undefined) return;
  if (site.refused.size > before || storesRefused(node, site)) leaveUnsettled(target, site);
}

function checkNode(node: ts.Node, site: WrittenSite): void {
  if (ts.isVariableDeclaration(node) || ts.isPropertyDeclaration(node)) {
    checkDeclaration(node, site);
  } else if (ts.isParameter(node)) {
    const type = writtenTypeNode(node);
    if (node.initializer === undefined || type === undefined) return;
    const place = memberPlace(functionName(node.parent), nameText(node.name) ?? '');
    checkWritten(node.initializer, shapeOfType(type), place, site);
  } else if (ts.isAsExpression(node)) {
    checkAssertion(node, site);
  } else if (ts.isReturnStatement(node)) {
    const f = functionAround(node);
    if (node.expression !== undefined && f !== undefined) checkResult(node.expression, f, site);
  } else if (ts.isArrowFunction(node)) {
    if (!ts.isBlock(node.body)) checkResult(node.body, node, site);
  } else if (ts.isCallExpression(node) || ts.isNewExpression(node)) {
    checkArguments(node, site);
  } else if (ts.isBinaryExpression(node)) {
    const kind = node.operatorToken.kind;
    const base = CARRIED.get(kind);
    if (base === undefined && !STORES.has(kind)) return;
    if (kind === ts.SyntaxKind.EqualsToken && ts.isArrayLiteralExpression(node.left)) {
      checkPattern(node.left, node.right, site);
      return;
    }
    const { shape, place, wholeVector } = storedInto(node.left, node.right);
    if (base === undefined || wholeVector) checkWritten(node.right, shape, place, site);
    else if (shape?.kind === 'scalar') checkCompound(node, base, shape.type, place.own, site);
  }
}

function refuseWrittenPositions(
  sourceFile: ts.SourceFile,
  diagnostics: TsCompilerDiagnostic[],
): void {
  const site: WrittenSite = {
    sourceFile,
    diagnostics,
    earlier: [...diagnostics],
    refused: new Set(),
    asserted: new Set(),
    unsettled: new Set(),
    judged: new Set(),
    seen: new Set(),
  };
  for (const r of readingsRefusalsOf.get(sourceFile) ?? []) {
    if (r.target) leaveUnsettled(r.node, site);
  }
  const visit = (node: ts.Node): void => {
    const before = site.refused.size;
    ts.forEachChild(node, visit);
    checkStoreOrPosition(node, before, site);
    carryUnsettled(node, site);
  };
  visit(sourceFile);
  refuseTwoReadingUses(site);
  dropFollowOns(site);
}

export function reportWrittenReadings(
  sourceFile: ts.SourceFile,
  diagnostics: TsCompilerDiagnostic[],
  check?: DivisionEditCheck,
): void {
  refuseWrittenPositions(sourceFile, diagnostics);
  reportAbstractDivisions(sourceFile, diagnostics, check);
}
