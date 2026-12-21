// Implements: Rule 7.10 (docs/language-design.md; traced in reqs/).

import { ts } from '../api/index.js';
import type { ShaderType } from '../../../core/ir/types.js';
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

export const skip = (e: ts.Expression): ts.Expression =>
  ts.isParenthesizedExpression(e) ? skip(e.expression) : e;

export function pathKey(e: ts.Expression): string | undefined {
  const x = skip(e);
  if (ts.isIdentifier(x)) return x.text;
  if (ts.isPropertyAccessExpression(x) && x.questionDotToken === undefined) {
    const base = pathKey(x.expression);
    return base === undefined ? undefined : `${base}.${x.name.text}`;
  }
  return undefined;
}

const EQUAL = new Set([ts.SyntaxKind.EqualsEqualsEqualsToken, ts.SyntaxKind.EqualsEqualsToken]);
const UNEQUAL = new Set([
  ts.SyntaxKind.ExclamationEqualsEqualsToken,
  ts.SyntaxKind.ExclamationEqualsToken,
]);

export const isEquality = (kind: ts.SyntaxKind): boolean => EQUAL.has(kind) || UNEQUAL.has(kind);

export function typeofWord(
  e: ts.BinaryExpression,
): { readonly operand: ts.Expression; readonly word: string } | undefined {
  const [a, b] = [skip(e.left), skip(e.right)];
  const test = ts.isTypeOfExpression(a) ? a : ts.isTypeOfExpression(b) ? b : undefined;
  const lit = test === a ? b : a;
  if (test === undefined || !ts.isStringLiteralLike(lit) || !TYPEOF_WORDS.has(lit.text))
    return undefined;
  return { operand: test.expression, word: lit.text };
}

export function conditionFacts(
  cond: ts.Expression,
  key: string,
  reading: Reading,
): Facts | undefined {
  const all = fullMask(reading.count);
  const x = skip(cond);
  if (ts.isPrefixUnaryExpression(x) && x.operator === ts.SyntaxKind.ExclamationToken) {
    const inner = conditionFacts(x.operand, key, reading);
    return inner === undefined ? undefined : { t: inner.f, f: inner.t };
  }
  if (!ts.isBinaryExpression(x)) return undefined;
  const op = x.operatorToken.kind;
  if (op === ts.SyntaxKind.AmpersandAmpersandToken || op === ts.SyntaxKind.BarBarToken) {
    const a = conditionFacts(x.left, key, reading) ?? { t: all, f: all };
    const b = conditionFacts(x.right, key, reading) ?? { t: all, f: all };
    return op === ts.SyntaxKind.AmpersandAmpersandToken
      ? { t: a.t & b.t, f: a.f | b.f }
      : { t: a.t | b.t, f: a.f & b.f };
  }
  const held = heldMask(x, key, reading);
  if (held === undefined) return undefined;
  const negated = UNEQUAL.has(op);
  if (!negated && !EQUAL.has(op) && op !== ts.SyntaxKind.InstanceOfKeyword) return undefined;
  return negated ? { t: all & ~held, f: held } : { t: held, f: all & ~held };
}

export function heldMask(
  e: ts.BinaryExpression,
  key: string,
  reading: Reading,
): number | undefined {
  if (e.operatorToken.kind === ts.SyntaxKind.InstanceOfKeyword) {
    const cls = skip(e.right);
    if (pathKey(e.left) !== key || !ts.isIdentifier(cls)) return undefined;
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
  | { readonly kind: 'typeof'; readonly operand: ts.Expression }
  | { readonly kind: 'field'; readonly operand: ts.Expression; readonly name: string };

export function switchScrutinee(e: ts.Expression): SwitchScrutinee | undefined {
  const x = skip(e);
  if (ts.isTypeOfExpression(x)) return { kind: 'typeof', operand: x.expression };
  if (ts.isPropertyAccessExpression(x) && x.questionDotToken === undefined)
    return { kind: 'field', operand: x.expression, name: x.name.text };
  return undefined;
}

export const labelMask = (scrutinee: SwitchScrutinee, label: string, reading: Reading): number =>
  scrutinee.kind === 'typeof'
    ? typeofHeld(label, reading)
    : discriminantMask(scrutinee.name, label, reading);

const bitOf = (tag: number | undefined): number => (tag === undefined ? 0 : 1 << tag);

export function absentTest(e: ts.BinaryExpression):
  | {
      readonly operand: ts.Expression;
      readonly undefined: boolean;
      readonly null: boolean;
    }
  | undefined {
  const operand = optionalTestOperand(e);
  if (operand === undefined) return undefined;
  const literal = skip(operand === e.left ? e.right : e.left);
  const loose =
    e.operatorToken.kind === ts.SyntaxKind.EqualsEqualsToken ||
    e.operatorToken.kind === ts.SyntaxKind.ExclamationEqualsToken;
  const isNull = literal.kind === ts.SyntaxKind.NullKeyword;
  return { operand, undefined: loose || !isNull, null: loose || isNull };
}

export function discriminantTest(
  e: ts.BinaryExpression,
): { readonly base: ts.Expression; readonly name: string; readonly value: string } | undefined {
  const [a, b] = [skip(e.left), skip(e.right)];
  const access = ts.isPropertyAccessExpression(a)
    ? a
    : ts.isPropertyAccessExpression(b)
      ? b
      : undefined;
  const lit = access === a ? b : a;
  if (access === undefined || !ts.isStringLiteralLike(lit)) return undefined;
  return { base: access.expression, name: access.name.text, value: lit.text };
}
