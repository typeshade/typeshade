// Implements: Rule 7.10 (docs/language-design.md; traced in reqs/).

import { SyntaxKind } from 'typescript/ast';
import type { BinaryExpression, Expression } from 'typescript/ast';
import {
  isBinaryExpression,
  isIdentifier,
  isParenthesizedExpression,
  isPrefixUnaryExpression,
  isPropertyAccessExpression,
  isStringLiteralLikeNode,
  isTypeOfExpression,
} from 'typescript/ast/is';
import type { ShaderType } from '../../../core/ir/types.js';
import type { Changes } from './changes.js';
import { fullMask, maskWhere, TYPEOF_WORDS, typeofMask } from './classes.js';
import { optionalTestOperand } from '../optional/syntax.js';

export interface Facts {
  readonly t: number;
  readonly f: number;
}

export interface Reading {
  readonly members: readonly ShaderType[];
  readonly count: number;
  readonly undefinedTag: number | undefined;
  readonly nullTag: number | undefined;
  readonly extendsStruct: (derived: string, base: string) => boolean;
  readonly keysOfField: (struct: string, field: string) => readonly string[] | undefined;
}

export const skip = (e: Expression): Expression =>
  isParenthesizedExpression(e) ? skip(e.expression) : e;

export function pathKey(e: Expression): string | undefined {
  const x = skip(e);
  if (isIdentifier(x)) return x.text;
  if (isPropertyAccessExpression(x) && x.questionDotToken === undefined) {
    const base = pathKey(x.expression);
    return base === undefined ? undefined : `${base}.${x.name.text}`;
  }
  return undefined;
}

const EQUAL = new Set([SyntaxKind.EqualsEqualsEqualsToken, SyntaxKind.EqualsEqualsToken]);
const UNEQUAL = new Set([
  SyntaxKind.ExclamationEqualsEqualsToken,
  SyntaxKind.ExclamationEqualsToken,
]);

export const isEquality = (kind: SyntaxKind): boolean => EQUAL.has(kind) || UNEQUAL.has(kind);

export function typeofWord(
  e: BinaryExpression,
): { readonly operand: Expression; readonly word: string } | undefined {
  const [a, b] = [skip(e.left), skip(e.right)];
  const test = isTypeOfExpression(a) ? a : isTypeOfExpression(b) ? b : undefined;
  const lit = test === a ? b : a;
  if (test === undefined || !isStringLiteralLikeNode(lit) || !TYPEOF_WORDS.has(lit.text))
    return undefined;
  return { operand: test.expression, word: lit.text };
}

export function conditionFacts(
  cond: Expression,
  key: string,
  reading: Reading,
  changes: Changes,
): Facts | undefined {
  const all = fullMask(reading.count);
  const x = skip(cond);
  if (isPrefixUnaryExpression(x) && x.operator === SyntaxKind.ExclamationToken) {
    const inner = conditionFacts(x.operand, key, reading, changes);
    return inner === undefined ? undefined : { t: inner.f, f: inner.t };
  }
  if (!isBinaryExpression(x)) return undefined;
  const op = x.operatorToken.kind;
  if (op === SyntaxKind.AmpersandAmpersandToken || op === SyntaxKind.BarBarToken) {
    const unknown = { t: all, f: all };
    const a = conditionFacts(x.left, key, reading, changes) ?? unknown;
    const b = conditionFacts(x.right, key, reading, changes) ?? unknown;
    const afterBoth = changes([x.right]) ? unknown : a;
    return op === SyntaxKind.AmpersandAmpersandToken
      ? { t: afterBoth.t & b.t, f: a.f | b.f }
      : { t: a.t | b.t, f: afterBoth.f & b.f };
  }
  const held = heldMask(x, key, reading);
  if (held === undefined) return undefined;
  const negated = UNEQUAL.has(op);
  if (!negated && !EQUAL.has(op) && op !== SyntaxKind.InstanceOfKeyword) return undefined;
  return negated ? { t: all & ~held, f: held } : { t: held, f: all & ~held };
}

export function heldMask(e: BinaryExpression, key: string, reading: Reading): number | undefined {
  if (e.operatorToken.kind === SyntaxKind.InstanceOfKeyword) {
    const cls = skip(e.right);
    if (pathKey(e.left) !== key || !isIdentifier(cls)) return undefined;
    return maskWhere(
      reading.members,
      (m) =>
        m.kind === 'struct' && (m.name === cls.text || reading.extendsStruct(m.name, cls.text)),
    );
  }
  if (!isEquality(e.operatorToken.kind)) return undefined;
  const field = discriminantTest(e);
  if (field !== undefined) {
    if (pathKey(field.base) !== key) return undefined;
    return discriminantMask(field.name, field.value, reading);
  }
  const absent = absentTest(e);
  if (absent !== undefined) {
    if (pathKey(absent.operand) !== key) return undefined;
    return (
      (absent.undefined ? bitOf(reading.undefinedTag) : 0) |
      (absent.null ? bitOf(reading.nullTag) : 0)
    );
  }
  const test = typeofWord(e);
  if (test === undefined || pathKey(test.operand) !== key) return undefined;
  return typeofHeld(test.word, reading);
}

const discriminantMask = (field: string, value: string, reading: Reading): number =>
  maskWhere(
    reading.members,
    (m) => m.kind === 'struct' && reading.keysOfField(m.name, field)?.includes(value) === true,
  );

const typeofHeld = (word: string, reading: Reading): number =>
  typeofMask(reading.members, word) |
  (word === 'undefined' ? bitOf(reading.undefinedTag) : 0) |
  (word === 'object' ? bitOf(reading.nullTag) : 0);

export type SwitchScrutinee =
  | { readonly kind: 'typeof'; readonly operand: Expression }
  | { readonly kind: 'field'; readonly operand: Expression; readonly name: string };

export function switchScrutinee(e: Expression): SwitchScrutinee | undefined {
  const x = skip(e);
  if (isTypeOfExpression(x)) return { kind: 'typeof', operand: x.expression };
  if (isPropertyAccessExpression(x) && x.questionDotToken === undefined)
    return { kind: 'field', operand: x.expression, name: x.name.text };
  return undefined;
}

export const labelMask = (scrutinee: SwitchScrutinee, label: string, reading: Reading): number =>
  scrutinee.kind === 'typeof'
    ? typeofHeld(label, reading)
    : discriminantMask(scrutinee.name, label, reading);

const bitOf = (tag: number | undefined): number => (tag === undefined ? 0 : 1 << tag);

export function absentTest(e: BinaryExpression):
  | {
      readonly operand: Expression;
      readonly undefined: boolean;
      readonly null: boolean;
    }
  | undefined {
  const operand = optionalTestOperand(e);
  if (operand === undefined) return undefined;
  const literal = skip(operand === e.left ? e.right : e.left);
  const loose =
    e.operatorToken.kind === SyntaxKind.EqualsEqualsToken ||
    e.operatorToken.kind === SyntaxKind.ExclamationEqualsToken;
  const isNull = literal.kind === SyntaxKind.NullKeyword;
  return { operand, undefined: loose || !isNull, null: loose || isNull };
}

export function discriminantTest(
  e: BinaryExpression,
): { readonly base: Expression; readonly name: string; readonly value: string } | undefined {
  const [a, b] = [skip(e.left), skip(e.right)];
  const access = isPropertyAccessExpression(a) ? a : isPropertyAccessExpression(b) ? b : undefined;
  const lit = access === a ? b : a;
  if (access === undefined || !isStringLiteralLikeNode(lit)) return undefined;
  return { base: access.expression, name: access.name.text, value: lit.text };
}
