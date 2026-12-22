import ts from 'typescript';
import { isIntegerWritten } from '../integer-written.js';
import { declarationOf } from './declaration-of.js';
import { storedAgain } from './uses-of.js';
import { skipParenNodes, writtenTypeText } from './written-syntax.js';

const K = ts.SyntaxKind;
const DEPTH = 32;

type IntegerType = 'i32' | 'u32';

interface Integer {
  readonly value: number;
  readonly type: IntegerType | undefined;
}

const isIntegerType = (text: string): text is IntegerType => text === 'i32' || text === 'u32';

const fits = (value: number, type: IntegerType | undefined): boolean =>
  Number.isInteger(value) &&
  value >= (type === 'u32' ? 0 : -2147483648) &&
  value <= (type === 'i32' ? 2147483647 : 4294967295);

function heldBy(
  name: string,
  at: ts.Node,
): { readonly held: ts.Expression; readonly type: IntegerType | undefined } | undefined {
  const d = declarationOf(name, at);
  if (d === undefined || !ts.isVariableDeclaration(d) || !ts.isIdentifier(d.name)) return undefined;
  const written = writtenTypeText(d, d.getSourceFile());
  if (written !== undefined && !isIntegerType(written)) return undefined;
  if (d.initializer === undefined || storedAgain(d)) return undefined;
  return { held: d.initializer, type: written };
}

function integerConversion(n: ts.Expression): { type: IntegerType; of: ts.Expression } | undefined {
  if (!ts.isCallExpression(n) || !ts.isIdentifier(n.expression)) return undefined;
  const type = n.expression.text;
  return isIntegerType(type) && n.arguments.length === 1
    ? { type, of: n.arguments[0]! }
    : undefined;
}

export function applied(op: ts.SyntaxKind, a: number, b: number): number | undefined {
  switch (op) {
    case K.PlusToken:
      return a + b;
    case K.MinusToken:
      return a - b;
    case K.AsteriskToken:
      return a * b;
    case K.SlashToken:
      return a / b;
    case K.PercentToken:
      return a % b;
    case K.BarToken:
      return a | b;
    case K.AmpersandToken:
      return a & b;
    case K.CaretToken:
      return a ^ b;
    case K.LessThanLessThanToken:
      return a << b;
    case K.GreaterThanGreaterThanToken:
      return a >> b;
    default:
      return undefined;
  }
}

const DIVIDES = new Set([K.SlashToken, K.PercentToken]);

function combine(op: ts.SyntaxKind, a: Integer, b: Integer): Integer | undefined {
  const type = a.type ?? b.type;
  if (DIVIDES.has(op) && (type === undefined || b.value === 0)) return undefined;
  const value = applied(op, a.value, b.value);
  return value === undefined ? undefined : { value: Math.trunc(value), type };
}

function read(n: ts.Expression, at: ts.Node | undefined, depth: number): Integer | undefined {
  const next = (x: ts.Expression): Integer | undefined => evaluated(x, at, depth + 1);
  if (ts.isNumericLiteral(n)) {
    return isIntegerWritten(n) ? { value: Number(n.text), type: undefined } : undefined;
  }
  if (ts.isIdentifier(n)) {
    const found = heldBy(n.text, at ?? n);
    const held = found && evaluated(found.held, undefined, depth + 1);
    return held && { value: held.value, type: found.type ?? held.type };
  }
  if (ts.isPrefixUnaryExpression(n)) {
    const x = next(n.operand);
    if (x === undefined) return undefined;
    if (n.operator === K.MinusToken) return { ...x, value: 0 - x.value };
    return n.operator === K.TildeToken ? { ...x, value: ~x.value } : undefined;
  }
  const conversion = integerConversion(n);
  if (conversion !== undefined) {
    const x = next(conversion.of);
    if (x === undefined) return undefined;
    const { type } = conversion;
    return { value: type === 'i32' ? x.value | 0 : x.value >>> 0, type };
  }
  if (!ts.isBinaryExpression(n)) return undefined;
  const [a, b] = [next(n.left), next(n.right)];
  return a && b && combine(n.operatorToken.kind, a, b);
}

const integers = new WeakMap<ts.Node, Integer | null>();

function evaluated(e: ts.Expression, at: ts.Node | undefined, depth = 0): Integer | undefined {
  const n = skipParenNodes(e);
  if (depth > DEPTH) return undefined;
  const known = integers.get(n);
  if (known !== undefined) return known ?? undefined;
  integers.set(n, null);
  const found = read(n, at, depth);
  const kept = found !== undefined && fits(found.value, found.type) ? found : undefined;
  integers.set(n, kept ?? null);
  return kept;
}

export const integerOf = (e: ts.Expression, at?: ts.Node): number | undefined =>
  evaluated(e, at)?.value;

function proves(n: ts.Expression, at: ts.Node | undefined, depth: number): boolean {
  const value = integerOf(n, at);
  if (value !== undefined) return value !== 0;
  const next = (x: ts.Expression): boolean => provenNonZero(x, at, depth + 1);
  if (ts.isIdentifier(n)) {
    const found = heldBy(n.text, at ?? n);
    return found !== undefined && provenNonZero(found.held, undefined, depth + 1);
  }
  if (ts.isConditionalExpression(n)) return next(n.whenTrue) && next(n.whenFalse);
  if (ts.isPrefixUnaryExpression(n)) return n.operator === K.MinusToken && next(n.operand);
  if (ts.isBinaryExpression(n)) {
    return n.operatorToken.kind === K.BarToken && (next(n.left) || next(n.right));
  }
  const conversion = integerConversion(n);
  return conversion !== undefined && next(conversion.of);
}

const nonZero = new WeakMap<ts.Node, boolean>();

export function provenNonZero(e: ts.Expression, at?: ts.Node, depth = 0): boolean {
  const n = skipParenNodes(e);
  if (depth > DEPTH) return false;
  const known = nonZero.get(n);
  if (known !== undefined) return known;
  nonZero.set(n, false);
  const proven = proves(n, at, depth);
  nonZero.set(n, proven);
  return proven;
}
