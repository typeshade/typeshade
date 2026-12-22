import { SyntaxKind } from 'typescript/ast';

export type Kind = 'i32' | 'u32' | 'number' | 'bool';

export interface Scalar {
  readonly kind: Kind;
  readonly bits: number;
  readonly converted: boolean;
}

export interface Tuple {
  readonly of: 'vector' | 'array';
  readonly parts: readonly Value[];
}

export type Value = Scalar | Tuple | undefined;

export const I32_MINIMUM = -2147483648;
const EXACT_F32 = 16777216;

export const isTuple = (v: Value): v is Tuple => v !== undefined && 'parts' in v;
export const isScalar = (v: Value): v is Scalar => v !== undefined && 'bits' in v;

export const scalar = (kind: Kind, value: number, converted = false): Scalar => ({
  kind,
  bits: value | 0,
  converted,
});

export const truth = (v: Value): boolean | undefined =>
  isScalar(v) && v.kind === 'bool' ? v.bits !== 0 : undefined;

export const bool = (b: boolean | undefined): Value =>
  b === undefined ? undefined : scalar('bool', b ? 1 : 0);

export function asKind(v: Value, kind: Kind): Value {
  if (!isScalar(v)) return undefined;
  if (v.kind === kind) return v;
  return v.kind === 'number' && kind !== 'bool' ? { ...v, kind } : undefined;
}

export function convertedTo(v: Value, kind: 'i32' | 'u32'): Value {
  return isScalar(v) && v.kind !== 'bool' ? { kind, bits: v.bits, converted: true } : undefined;
}

function commonKind(a: Kind, b: Kind): Kind | undefined {
  if (a === b) return a;
  if (a === 'bool' || b === 'bool') return undefined;
  return b === 'number' ? a : a === 'number' ? b : undefined;
}

export function merged(a: Value, b: Value): Value {
  if (isTuple(a) && isTuple(b)) {
    return a.of === b.of && a.parts.length === b.parts.length
      ? { of: a.of, parts: a.parts.map((x, i) => merged(x, b.parts[i])) }
      : undefined;
  }
  if (!isScalar(a) || !isScalar(b) || a.bits !== b.bits) return undefined;
  const kind = commonKind(a.kind, b.kind);
  return kind === undefined
    ? undefined
    : { kind, bits: a.bits, converted: a.converted || b.converted };
}

const SHIFTS: ReadonlySet<SyntaxKind> = new Set([
  SyntaxKind.LessThanLessThanToken,
  SyntaxKind.GreaterThanGreaterThanToken,
]);

function integerOp(k: SyntaxKind, x: number, y: number, unsigned: boolean): number | undefined {
  switch (k) {
    case SyntaxKind.PlusToken:
      return x + y;
    case SyntaxKind.MinusToken:
      return x - y;
    case SyntaxKind.AsteriskToken:
      return Math.imul(x, y);
    case SyntaxKind.BarToken:
      return x | y;
    case SyntaxKind.AmpersandToken:
      return x & y;
    case SyntaxKind.CaretToken:
      return x ^ y;
    case SyntaxKind.LessThanLessThanToken:
      return y >= 0 && y < 32 ? x << y : undefined;
    case SyntaxKind.GreaterThanGreaterThanToken:
      return y >= 0 && y < 32 ? (unsigned ? x >>> y : x >> y) : undefined;
    case SyntaxKind.SlashToken:
      return y === 0 || unsigned ? undefined : Math.trunc(x / y);
    case SyntaxKind.PercentToken:
      return y === 0 || unsigned ? undefined : x % y;
    default:
      return undefined;
  }
}

function scalarBinary(k: SyntaxKind, a: Value, b: Value): Value {
  if (!isScalar(a) || !isScalar(b) || a.kind === 'bool' || b.kind === 'bool') return undefined;
  const kind = SHIFTS.has(k) ? a.kind : commonKind(a.kind, b.kind);
  if (kind === undefined || kind === 'number') return undefined;
  const r = integerOp(k, a.bits, b.bits, kind === 'u32');
  return r === undefined ? undefined : scalar(kind, r, true);
}

export function binaryValue(k: SyntaxKind, a: Value, b: Value): Value {
  if (!isTuple(a) && !isTuple(b)) return scalarBinary(k, a, b);
  if ((isTuple(a) && a.of === 'array') || (isTuple(b) && b.of === 'array')) return undefined;
  if (isTuple(a) && isTuple(b) && a.parts.length !== b.parts.length) return undefined;
  const count = (isTuple(a) ? a : (b as Tuple)).parts.length;
  const part = (v: Value, i: number): Value => (isTuple(v) ? v.parts[i] : v);
  return {
    of: 'vector',
    parts: Array.from({ length: count }, (_, i) => scalarBinary(k, part(a, i), part(b, i))),
  };
}

export function compared(k: SyntaxKind, a: Value, b: Value): boolean | undefined {
  if (!isScalar(a) || !isScalar(b)) return undefined;
  const kind = commonKind(a.kind, b.kind);
  if (kind === undefined || kind === 'bool') return undefined;
  if (kind === 'number' && ![a.bits, b.bits].every((x) => x >= 0 && x < EXACT_F32))
    return undefined;
  const [x, y] = kind === 'u32' ? [a.bits >>> 0, b.bits >>> 0] : [a.bits, b.bits];
  switch (k) {
    case SyntaxKind.EqualsEqualsToken:
    case SyntaxKind.EqualsEqualsEqualsToken:
      return x === y;
    case SyntaxKind.ExclamationEqualsToken:
    case SyntaxKind.ExclamationEqualsEqualsToken:
      return x !== y;
    case SyntaxKind.LessThanToken:
      return x < y;
    case SyntaxKind.LessThanEqualsToken:
      return x <= y;
    case SyntaxKind.GreaterThanToken:
      return x > y;
    case SyntaxKind.GreaterThanEqualsToken:
      return x >= y;
    default:
      return undefined;
  }
}

export const holdsMinimum = (v: Value): boolean =>
  isTuple(v)
    ? v.of === 'vector' && v.parts.some(holdsMinimum)
    : v !== undefined && v.kind === 'i32' && v.converted && v.bits === I32_MINIMUM;
