import { SyntaxKind } from 'typescript/ast';
import type { Expression, Node } from 'typescript/ast';
import {
  isBinaryExpression,
  isCallExpression,
  isExpressionStatement,
  isIdentifier,
  isNumericLiteral,
  isParenthesizedExpression,
  isPrefixUnaryExpression,
  isPropertyAccessExpression,
} from 'typescript/ast/is';
import { parseSourceFile } from '../program/source-file.js';
import { applied, integerOf, provenNonZero } from './number-of.js';
import { skipParenNodes } from './written-syntax.js';
import { constructorCallee } from './constructor-callee.js';

export type EditType = 'i32' | 'u32' | 'f32';

export interface Quotient {
  readonly type: EditType | undefined;
  readonly known?: { readonly ts: number; readonly gpu: number };
  readonly wraps: boolean;
  readonly truncates: boolean;
  readonly exact?: number;
  readonly unbounded: boolean;
  readonly roundedByAuthor?: true;
  readonly exactLater?: true;
  readonly reinterprets: 'never' | 'known' | 'runtime';
  readonly integerOver?: number;
}

const LOWEST = -2147483648;
const K = SyntaxKind;

const ARITHMETIC = new Set([
  K.PlusToken,
  K.MinusToken,
  K.AsteriskToken,
  K.SlashToken,
  K.PercentToken,
]);

export const runtime = (type?: EditType): Quotient => ({
  type,
  wraps: false,
  truncates: false,
  unbounded: false,
  reinterprets: 'never',
});

const joined = (a: Quotient, b: Quotient, type: EditType | undefined): Quotient => ({
  type,
  wraps: a.wraps || b.wraps,
  truncates: a.truncates || b.truncates,
  unbounded: a.unbounded || b.unbounded,
  ...(a.roundedByAuthor === true || b.roundedByAuthor === true ? { roundedByAuthor: true } : {}),
  reinterprets: a.reinterprets === 'never' ? b.reinterprets : a.reinterprets,
});

export const constant = (value: number, type?: EditType): Quotient => ({
  ...runtime(type),
  known: { ts: value, gpu: value },
});

const exactOf = (q: Quotient): number | undefined => q.exact ?? q.known?.ts;

export const exactIn = (exact: number | undefined, whole: number): { exact?: number } =>
  exact === undefined || exact === whole ? {} : { exact };

const stored = (type: EditType | undefined, x: number): number =>
  type === 'f32' ? Math.fround(x) : type === 'i32' ? x | 0 : type === 'u32' ? x >>> 0 : x;

export function negated(x: Quotient): Quotient {
  return x.known === undefined
    ? { ...x, ...(x.integerOver === undefined ? {} : { integerOver: -x.integerOver }) }
    : {
        ...x,
        ...(x.exact === undefined ? {} : { exact: -x.exact }),
        known: { ts: -x.known.ts, gpu: stored(x.type, -x.known.gpu) },
      };
}

export function combined(op: SyntaxKind, a: Quotient, b: Quotient): Quotient {
  const type = a.type ?? b.type;
  const flags = joined(a, b, type);
  if (a.known === undefined || b.known === undefined) return flags;
  const exact = applied(op, a.known.ts, b.known.ts);
  const held = applied(op, stored(type, a.known.gpu), stored(type, b.known.gpu));
  return exact === undefined || held === undefined
    ? flags
    : {
        ...flags,
        ...exactIn(applied(op, exactOf(a)!, exactOf(b)!), exact),
        known: { ts: exact, gpu: stored(type, held) },
      };
}

export function integerDivision(
  a: Quotient,
  b: Quotient,
  type: 'i32' | 'u32',
  nonZero: () => boolean,
): Quotient | undefined {
  const inType = ({ known }: Quotient): Quotient['known'] =>
    known && { ts: known.ts, gpu: stored(type, known.gpu) };
  const [of, by] = [inType(a), inType(b)];
  if (by === undefined ? !nonZero() : by.gpu === 0) return undefined;
  const lowest = of === undefined || of.gpu === LOWEST;
  const minusOne = by === undefined || by.gpu === -1;
  const flags = joined(a, b, type);
  const wraps = flags.wraps || (type === 'i32' && lowest && minusOne);
  if (of === undefined || by === undefined) return { ...flags, wraps, truncates: true };
  const whole = Math.trunc(of.ts / by.ts);
  const exact = exactOf(a)! / exactOf(b)!;
  return {
    ...flags,
    wraps,
    truncates: flags.truncates || whole !== exact,
    ...exactIn(exact, whole),
    known: { ts: whole, gpu: stored(type, Math.trunc(of.gpu / by.gpu)) },
  };
}

export const parsedEdit = (text: string): Expression | undefined => {
  const whole = `(${text});`;
  const { statements } = parseSourceFile('edit.ts', whole);
  const statement = statements.length === 1 ? statements[0] : undefined;
  return statement !== undefined &&
    isExpressionStatement(statement) &&
    isParenthesizedExpression(statement.expression) &&
    statement.expression.getEnd() === whole.length - 1
    ? statement.expression
    : undefined;
};

function divisorIn(e: Expression, at: Node): Expression {
  const n = skipParenNodes(e);
  return isCallExpression(n) && constructorCallee(n, at) === 'f32' ? n.arguments[0]! : n;
}

function floatDivision(
  a: Quotient,
  b: Quotient,
  dividend: Expression,
  nonZero: () => boolean,
): Quotient {
  const n = skipParenNodes(dividend);
  const ofInteger = a.known === undefined && isCallExpression(n) && a.type === 'f32';
  const by = b.known?.ts;
  const over = ofInteger && by !== undefined && Number.isInteger(by) && by !== 0 ? by : undefined;
  const joinedQuotient = combined(K.SlashToken, a, b);
  const divides = by === undefined ? nonZero() : by !== 0;
  const quotient = { ...joinedQuotient, unbounded: joinedQuotient.unbounded || !divides };
  return over === undefined ? quotient : { ...quotient, integerOver: over };
}

export function editedQuotient(e: Expression, at: Node, declared?: EditType): Quotient | undefined {
  const n = skipParenNodes(e);
  if (isNumericLiteral(n)) {
    const value = Number(n.text);
    return constant(value, Number.isInteger(value) ? undefined : 'f32');
  }
  if (isPrefixUnaryExpression(n) && n.operator === K.MinusToken) {
    const x = editedQuotient(n.operand, at, declared);
    return x === undefined ? undefined : negated(x);
  }
  if (isCallExpression(n) && isIdentifier(n.expression) && n.arguments.length === 1) {
    const type = constructorCallee(n, at);
    if (type !== 'i32' && type !== 'u32' && type !== 'f32') return runtime();
    const x = editedQuotient(n.arguments[0]!, at, declared);
    if (x === undefined) return undefined;
    if (x.known === undefined)
      return { ...x, type, reinterprets: type === 'f32' ? 'never' : 'runtime' };
    const exact = type === 'f32' ? x.known.ts : stored(type, x.known.ts);
    return {
      ...x,
      type,
      reinterprets: exact === x.known.ts ? x.reinterprets : 'known',
      known: { ts: exact, gpu: stored(type, x.known.gpu) },
    };
  }
  if (isBinaryExpression(n) && ARITHMETIC.has(n.operatorToken.kind)) {
    const a = editedQuotient(n.left, at, declared);
    const b = editedQuotient(n.right, at, declared);
    if (a === undefined || b === undefined) return undefined;
    const type = a.type ?? b.type;
    if (n.operatorToken.kind !== K.SlashToken) return combined(n.operatorToken.kind, a, b);
    const nonZero = (): boolean => provenNonZero(divisorIn(n.right, at), at);
    return type === 'i32' || type === 'u32'
      ? integerDivision(a, b, type, nonZero)
      : floatDivision(a, b, n.left, nonZero);
  }
  const value = integerOf(n, at);
  const named = isIdentifier(n) || isPropertyAccessExpression(n);
  const type = named ? declared : undefined;
  return value === undefined ? runtime(type) : constant(value, type);
}
