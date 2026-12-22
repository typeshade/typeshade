// Implements: Rule 5.1 (docs/language-design.md; traced in reqs/).
import { SyntaxKind } from 'typescript/ast';
import type {
  BinaryExpression,
  Expression,
  Node,
  NodeArray,
  TypeParameterDeclaration,
} from 'typescript/ast';
import {
  isArrayLiteralExpression,
  isBindingElement,
  isElementAccessExpression,
  isIdentifier,
  isNonNullExpression,
  isParameterDeclaration,
  isParenthesizedExpression,
  isPropertyAccessExpression,
  isPropertyDeclaration,
  isSetAccessorDeclaration,
  isVariableDeclaration,
} from 'typescript/ast/is';
import { binaryReadingsOf, memberOfAccess, memberTyped, readingsFrom } from '../abstract-const.js';
import { walkDeclarationOf } from '../abstract-const/walk-declaration.js';
import { freshWalk } from '../abstract-const/reading-walk.js';
import { writtenTypeText } from '../abstract-const/written-syntax.js';
import { loweredTypeOf } from '../symbols/lowered-expressions.js';
import { readingsAtType } from '../abstract-const/written-readings.js';
import { unprovenOnBound } from './written-check.js';
import { differingAt } from './two-reading-value.js';

export type Verdict =
  | { readonly kind: 'carry' }
  | { readonly kind: 'agree' }
  | { readonly kind: 'discard' }
  | { readonly kind: 'refuse'; readonly at: Node; readonly written?: string | undefined };

export const CARRY: Verdict = { kind: 'carry' };
export const AGREE: Verdict = { kind: 'agree' };
export const DISCARD: Verdict = { kind: 'discard' };
export const refuse = (at: Node, written?: string): Verdict =>
  written === undefined ? { kind: 'refuse', at } : { kind: 'refuse', at, written };

const K = SyntaxKind;

const ARITHMETIC = new Set([
  K.PlusToken,
  K.MinusToken,
  K.AsteriskToken,
  K.AmpersandToken,
  K.BarToken,
  K.CaretToken,
  K.LessThanLessThanToken,
  K.GreaterThanGreaterThanToken,
  K.GreaterThanGreaterThanGreaterThanToken,
]);

const COMPOUND = new Map<SyntaxKind, SyntaxKind>([
  [K.PlusEqualsToken, K.PlusToken],
  [K.MinusEqualsToken, K.MinusToken],
  [K.AsteriskEqualsToken, K.AsteriskToken],
  [K.AmpersandEqualsToken, K.AmpersandToken],
  [K.BarEqualsToken, K.BarToken],
  [K.CaretEqualsToken, K.CaretToken],
  [K.LessThanLessThanEqualsToken, K.LessThanLessThanToken],
  [K.GreaterThanGreaterThanGreaterThanEqualsToken, K.GreaterThanGreaterThanGreaterThanToken],
]);

export const skip = (n: Expression): Expression =>
  isParenthesizedExpression(n) || isNonNullExpression(n) ? skip(n.expression) : n;

export const untyped = (d: Node): boolean =>
  isBindingElement(d) ||
  ((isVariableDeclaration(d) || isPropertyDeclaration(d) || isParameterDeclaration(d)) &&
    writtenTypeText(d, d.getSourceFile()) === undefined);

const isVector = (n: Expression): boolean => loweredTypeOf(n.getSourceFile(), n)?.kind === 'vec';

export const isAggregate = (n: Expression): boolean => {
  const kind = loweredTypeOf(n.getSourceFile(), n)?.kind;
  return kind === 'array' || kind === 'struct' || kind === 'vec';
};

export function storedInto(target: Expression): boolean {
  const t = skip(target);
  if (isArrayLiteralExpression(t)) return t.elements.every((e) => storedInto(e));
  if (isIdentifier(t)) {
    const d = walkDeclarationOf(t.text, t);
    return d !== undefined && untyped(d);
  }
  if (isElementAccessExpression(t)) {
    return !isVector(t.expression) && storedInto(t.expression);
  }
  if (isPropertyAccessExpression(t)) {
    if (isVector(t.expression)) return false;
    const m = memberOfAccess(t, t.getSourceFile());
    if (m === 'value') return false;
    if (m !== undefined && !isSetAccessorDeclaration(m)) {
      return !memberTyped(m, t.getSourceFile());
    }
    return t.expression.kind === K.ThisKeyword || storedInto(t.expression);
  }
  return false;
}

export const followed = (node: Expression): boolean => readingsFrom(node).length > 0;

const signedOperand = (e: Expression): boolean => {
  const type = loweredTypeOf(e.getSourceFile(), e);
  return type?.kind === 'scalar' && type.scalar === 'i32';
};

export function computed(node: Expression, operands: readonly Expression[]): Verdict {
  if (followed(node)) return CARRY;
  return operands.some(signedOperand) ? AGREE : refuse(node);
}

function peerAgrees(node: BinaryExpression, value: Node): boolean {
  const peer = value === node.left ? node.right : node.left;
  const type = loweredTypeOf(peer.getSourceFile(), peer);
  return type?.kind === 'scalar' && agreesAt(value as Expression, type.scalar);
}

export function agreesAt(value: Expression, scalar: string): boolean {
  if (scalar !== 'i32' && scalar !== 'u32') return false;
  return readingsAtType(readingsFrom(value), scalar) === undefined;
}

export const isTypeParameter = (at: Node, name: string | undefined): boolean => {
  for (let n: Node | undefined = at.parent; n !== undefined; n = n.parent) {
    const parameters = (n as { readonly typeParameters?: NodeArray<TypeParameterDeclaration> })
      .typeParameters;
    if (parameters?.some((t) => t.name.text === name) === true) return true;
  }
  return false;
};

export const isGenericTyped = (node: Node, depth = 0): boolean => {
  if (!isIdentifier(node) || depth > 8) return false;
  const d = walkDeclarationOf(node.text, node);
  if (d === undefined) return false;
  if (isParameterDeclaration(d)) return isTypeParameter(d, writtenTypeText(d, d.getSourceFile()));
  if (!isVariableDeclaration(d) || d.initializer === undefined || !untyped(d)) return false;
  return isGenericTyped(skip(d.initializer), depth + 1);
};

function compound(node: BinaryExpression, op: SyntaxKind): Verdict {
  if (storedInto(node.left)) return CARRY;
  const sourceFile = node.getSourceFile();
  let xs;
  try {
    xs = binaryReadingsOf(node, op, node.left, node.right, sourceFile, freshWalk()) ?? [];
  } catch (e) {
    xs = unprovenOnBound(e);
  }
  return differingAt(xs, node.left) === undefined ? AGREE : refuse(node);
}

const SHIFTS = new Set([
  K.LessThanLessThanEqualsToken,
  K.GreaterThanGreaterThanEqualsToken,
  K.GreaterThanGreaterThanGreaterThanEqualsToken,
]);

const sameShiftCount = (value: Expression): boolean =>
  readingsFrom(value).every(
    (x) =>
      !x.tree || (x.unproven !== true && Number.isSafeInteger(x.ts) && (x.u32 - x.ts) % 32 === 0),
  );

export function binary(node: BinaryExpression, value: Node): Verdict {
  const op = node.operatorToken.kind;
  if (
    value === node.right &&
    (SHIFTS.has(op) ||
      op === K.LessThanLessThanToken ||
      op === K.GreaterThanGreaterThanToken ||
      op === K.GreaterThanGreaterThanGreaterThanToken) &&
    sameShiftCount(value as Expression)
  ) {
    return AGREE;
  }
  if (op === K.CommaToken) return value === node.right ? CARRY : DISCARD;
  if (op === K.EqualsToken) {
    if (value === node.left) return DISCARD;
    return storedInto(node.left) || isGenericTyped(node.right) ? CARRY : refuse(node);
  }
  const base = COMPOUND.get(op);
  if (base !== undefined) return compound(node, base);
  if (ARITHMETIC.has(op)) return computed(node, [node.left, node.right]);
  return peerAgrees(node, value) ? AGREE : refuse(node);
}
