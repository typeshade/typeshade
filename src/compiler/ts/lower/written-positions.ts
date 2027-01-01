// Implements: Rule 5.1 (docs/language-design.md; traced in reqs/).
import { SyntaxKind } from 'typescript/ast';
import type {
  ArrayLiteralExpression,
  BinaryExpression,
  CallExpression,
  Expression,
  NewExpression,
  Node,
  PropertyDeclaration,
  SignatureDeclaration,
  SourceFile,
  VariableDeclaration,
} from 'typescript/ast';
import {
  isArrayLiteralExpression,
  isArrowFunction,
  isBinaryExpression,
  isBlock,
  isCallExpression,
  isClassLikeDeclaration,
  isConstructorDeclaration,
  isElementAccessExpression,
  isIdentifier,
  isNewExpression,
  isNonNullExpression,
  isParameterDeclaration,
  isParenthesizedExpression,
  isPrivateIdentifier,
  isPropertyAccessExpression,
  isPropertyDeclaration,
  isReturnStatement,
  isSpreadElement,
  isStringLiteral,
  isVariableDeclaration,
} from 'typescript/ast/is';
import { isCodeSignature } from '../syntax/code-signature.js';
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
import { declaredNameOf } from '../syntax/declared-name.js';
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
import { isAssertion } from '../syntax/wrapper.js';

const CARRIED = new Map<SyntaxKind, SyntaxKind>([
  [SyntaxKind.PlusEqualsToken, SyntaxKind.PlusToken],
  [SyntaxKind.MinusEqualsToken, SyntaxKind.MinusToken],
  [SyntaxKind.AsteriskEqualsToken, SyntaxKind.AsteriskToken],
  [SyntaxKind.BarEqualsToken, SyntaxKind.BarToken],
  [SyntaxKind.AmpersandEqualsToken, SyntaxKind.AmpersandToken],
  [SyntaxKind.CaretEqualsToken, SyntaxKind.CaretToken],
  [SyntaxKind.LessThanLessThanEqualsToken, SyntaxKind.LessThanLessThanToken],
]);

const STORES = new Set([
  SyntaxKind.EqualsToken,
  SyntaxKind.QuestionQuestionEqualsToken,
  SyntaxKind.BarBarEqualsToken,
  SyntaxKind.AmpersandAmpersandEqualsToken,
]);

const nameText = (n: Node | undefined): string | undefined =>
  n !== undefined && (isIdentifier(n) || isStringLiteral(n) || isPrivateIdentifier(n))
    ? n.text
    : undefined;

function memberPlace(owner: string | undefined, name: string): WrittenPlace {
  const own = owner === undefined ? `"${name}"` : `"${name}" of "${owner}"`;
  return { own, elements: `the elements of ${own}` };
}

function placeOf(target: Expression): WrittenPlace {
  const t =
    isParenthesizedExpression(target) || isNonNullExpression(target) || isAssertion(target)
      ? target.expression
      : target;
  if (isIdentifier(t)) return quoted(t.text);
  if (isElementAccessExpression(t)) {
    const array = placeOf(t.expression);
    return { own: array.elements, elements: array.elements };
  }
  if (isPropertyAccessExpression(t)) {
    const base = t.expression;
    const owner = base.kind === SyntaxKind.ThisKeyword ? undefined : shapeOfPlace(base);
    const name =
      owner?.kind === 'struct'
        ? owner.name
        : base.kind === SyntaxKind.ThisKeyword
          ? classAround(t)?.name?.text
          : isIdentifier(base)
            ? base.text
            : undefined;
    return memberPlace(name, t.name.text);
  }
  return quoted(t.getText());
}

function storedInto(
  target: Expression,
  value: Expression,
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

function functionName(f: SignatureDeclaration): string {
  const own = nameText(declaredNameOf(f));
  if (own !== undefined) return own;
  const holder = f.parent;
  return (
    nameText((holder as { readonly name?: Node }).name) ??
    (isConstructorDeclaration(f) ? 'constructor' : 'this function')
  );
}

function functionAround(node: Node): SignatureDeclaration | undefined {
  for (let n: Node | undefined = node.parent; n !== undefined; n = n.parent) {
    if (isCodeSignature(n)) return n as SignatureDeclaration;
  }
  return undefined;
}

function checkResult(value: Expression, f: SignatureDeclaration, site: WrittenSite): void {
  const name = functionName(f);
  checkWritten(
    value,
    shapeOfType(writtenResultNode(f)),
    { own: `the result of "${name}"`, elements: `the elements of the result of "${name}"` },
    site,
  );
}

function checkFill(node: CallExpression | NewExpression, site: WrittenSite): boolean {
  const callee = node.expression;
  if (!isPropertyAccessExpression(callee) || callee.name.text !== 'fill') return false;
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
  pattern: ArrayLiteralExpression,
  values: Expression,
  site: WrittenSite,
): void {
  const given = skipParenNodes(values);
  if (!isArrayLiteralExpression(given)) return;
  pattern.elements.forEach((target, i) => {
    const value = given.elements[i];
    if (value === undefined) return;
    const before = site.refused.size;
    const { shape, place } = storedInto(target, value);
    checkWritten(value, shape, place, site);
    if (site.refused.size > before) leaveUnsettled(target, site);
  });
}

function checkArguments(node: CallExpression | NewExpression, site: WrittenSite): void {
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
    (p) => !(isIdentifier(p.name) && p.name.text === 'this'),
  );
  args.forEach((arg, i) => {
    const last = parameters[parameters.length - 1];
    const rest = last?.dotDotDotToken !== undefined && i >= parameters.length - 1;
    const p = rest ? last : parameters[i];
    if (p === undefined || isSpreadElement(arg) || refusedWithin(p, site)) return;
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
  node: BinaryExpression,
  op: SyntaxKind,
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
  node: VariableDeclaration | PropertyDeclaration,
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
    isPropertyDeclaration(node) && isClassLikeDeclaration(node.parent)
      ? node.parent.name?.text
      : undefined;
  checkWritten(
    node.initializer,
    shape,
    isPropertyDeclaration(node) ? memberPlace(owner, name) : quoted(name),
    site,
  );
}

function storeTarget(node: Node): Node | undefined {
  if (isVariableDeclaration(node)) return node.name;
  if (!isBinaryExpression(node)) return undefined;
  const kind = node.operatorToken.kind;
  return STORES.has(kind) || CARRIED.has(kind) ? node.left : undefined;
}

const storesRefused = (node: Node, site: WrittenSite): boolean =>
  isBinaryExpression(node) &&
  node.operatorToken.kind === SyntaxKind.EqualsToken &&
  refusedWithin(node.right, site);

function checkStoreOrPosition(node: Node, before: number, site: WrittenSite): void {
  checkNode(node, site);
  const target = storeTarget(node);
  if (target === undefined) return;
  if (site.refused.size > before || storesRefused(node, site)) leaveUnsettled(target, site);
}

function checkNode(node: Node, site: WrittenSite): void {
  if (isVariableDeclaration(node) || isPropertyDeclaration(node)) {
    checkDeclaration(node, site);
  } else if (isParameterDeclaration(node)) {
    const type = writtenTypeNode(node);
    const f = node.parent;
    if (node.initializer === undefined || type === undefined || !isCodeSignature(f)) return;
    const place = memberPlace(functionName(f), nameText(node.name) ?? '');
    checkWritten(node.initializer, shapeOfType(type), place, site);
  } else if (isAssertion(node)) {
    checkAssertion(node, site);
  } else if (isReturnStatement(node)) {
    const f = functionAround(node);
    if (node.expression !== undefined && f !== undefined) checkResult(node.expression, f, site);
  } else if (isArrowFunction(node)) {
    if (!isBlock(node.body)) checkResult(node.body, node, site);
  } else if (isCallExpression(node) || isNewExpression(node)) {
    checkArguments(node, site);
  } else if (isBinaryExpression(node)) {
    const kind = node.operatorToken.kind;
    const base = CARRIED.get(kind);
    if (base === undefined && !STORES.has(kind)) return;
    if (kind === SyntaxKind.EqualsToken && isArrayLiteralExpression(node.left)) {
      checkPattern(node.left, node.right, site);
      return;
    }
    const { shape, place, wholeVector } = storedInto(node.left, node.right);
    if (base === undefined || wholeVector) checkWritten(node.right, shape, place, site);
    else if (shape?.kind === 'scalar') checkCompound(node, base, shape.type, place.own, site);
  }
}

function refuseWrittenPositions(sourceFile: SourceFile, diagnostics: TsCompilerDiagnostic[]): void {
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
  const visit = (node: Node): void => {
    const before = site.refused.size;
    node.forEachChild(visit);
    checkStoreOrPosition(node, before, site);
    carryUnsettled(node, site);
  };
  visit(sourceFile);
  refuseTwoReadingUses(site);
  dropFollowOns(site);
}

export function reportWrittenReadings(
  sourceFile: SourceFile,
  diagnostics: TsCompilerDiagnostic[],
  check?: DivisionEditCheck,
): void {
  refuseWrittenPositions(sourceFile, diagnostics);
  reportAbstractDivisions(sourceFile, diagnostics, check);
}
