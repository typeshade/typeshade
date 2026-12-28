// Implements: Rule 5.6 (docs/language-design.md; traced in reqs/).
import { castOf, integerCastOf } from '../../core/ir/cast-of.js';
import type { Expr } from '../../core/ir/nodes.js';
import { f64T, type ShaderType } from '../../core/ir/types.js';
import { BUILTINS, bitBuiltin, TYPED_BIT_BUILTINS } from '../../core/cpu-runtime.js';
import { binaryValue } from '../../core/cpu-runtime/binary-value.js';
import { DOUBLE_ONLY_MATH } from '../../core/fp64/twins.js';
import { foldIntLit, wrapInt } from '../../core/passes/opt/expr-utils.js';
import { abstractLiteralOf } from './abstract-const/literal-of.js';
import { vectorCtorType } from './lower/expression-call/vector-ctor.js';
import { isConstEvaluableMathFn } from './math-alias.js';
import { expandMath, expansionOf } from './math-expand.js';
import { logicalTypeKey as typeKey } from './optional.js';
import { isWrittenNumber } from './typed-float-lit.js';

export type Folded = number | number[];

export type Reference = Extract<Expr, { op: 'constref' | 'varref' | 'param' }>;

export type ValueOf = (ref: Reference) => Folded | undefined;

export const writtenConstant: ValueOf = (ref) => {
  const lit = abstractLiteralOf(ref);
  return lit?.op === 'lit' && typeof lit.value === 'number' ? lit.value : undefined;
};

interface Reading {
  readonly value: Folded;
  readonly written: boolean;
}

const FLOAT_ARITHMETIC: ReadonlySet<string> = new Set(['+', '-', '*', '/', '%']);

const INTEGER_RANGE: Readonly<Record<string, readonly [number, number] | undefined>> = {
  i32: [-2147483648, 2147483647],
  u32: [0, 4294967295],
};

export function doubleValue(expr: Expr, valueOf: ValueOf): Folded | undefined {
  return readingOf(expr, valueOf)?.value;
}

export function writtenDouble(expr: Expr, valueOf: ValueOf): number | undefined {
  if (takesDouble(expr)) {
    return writtenDouble(expr.args[0]!, valueOf) === undefined
      ? undefined
      : conversion(expr, valueOf);
  }
  const reading = readingOf(expr, valueOf);
  return reading?.written === true && typeof reading.value === 'number' ? reading.value : undefined;
}

const takesDouble = (expr: Expr): expr is Call =>
  (integerCastOf(expr) !== undefined || castOf(expr) === 'f64') &&
  expr.op === 'call' &&
  expr.args.length === 1 &&
  typeKey(expr.args[0]!.type) === 'f32';

const memos = new WeakMap<ValueOf, WeakMap<Expr, Reading | null>>();

export function remembered(valueOf: ValueOf): ValueOf {
  memos.set(valueOf, new WeakMap());
  return valueOf;
}

function readingOf(expr: Expr, valueOf: ValueOf): Reading | undefined {
  const memo = memos.get(valueOf);
  const known = memo?.get(expr);
  if (known !== undefined) return known ?? undefined;
  const reading = read(expr, valueOf);
  memo?.set(expr, reading ?? null);
  return reading;
}

function read(expr: Expr, valueOf: ValueOf): Reading | undefined {
  const typed = (value: Folded | undefined): Reading | undefined =>
    value === undefined ? undefined : { value: rounded(value, expr.type), written: false };
  const isFloat = typeKey(expr.type) === 'f32';
  const expanded = isFloat ? expandedInDoubles(expr, valueOf) : undefined;
  if (expanded !== undefined) return { value: expanded, written: true };
  switch (expr.op) {
    case 'lit':
      return isFloat && isWrittenNumber(expr)
        ? { value: Number(expr.value), written: true }
        : typed(Number(expr.value));
    case 'constref':
    case 'varref':
    case 'param': {
      const value = valueOf(expr);
      return isFloat && value !== undefined && abstractLiteralOf(expr) !== undefined
        ? { value, written: true }
        : typed(value);
    }
    case 'unop':
      return joined(expr, [expr.a], valueOf, ([a]) =>
        typeof a === 'number' ? -a : a?.map((x) => -x),
      );
    case 'binop':
      return joined(expr, [expr.a, expr.b], valueOf, ([a, b]) => arithmetic(expr, a!, b!));
    case 'construct':
      return typed(constructed(expr, valueOf));
    case 'call':
      return castOf(expr) !== undefined ? typed(conversion(expr, valueOf)) : called(expr, valueOf);
    default:
      return undefined;
  }
}

const isWrittenInteger = (e: Expr): boolean =>
  e.op === 'lit' && INTEGER_RANGE[typeKey(e.type)] !== undefined && isWrittenNumber(e);

function expandedInDoubles(expr: Expr, valueOf: ValueOf): Folded | undefined {
  const expansion = expansionOf(expr);
  const args = expansion?.args.map((a) => readingOf(a, valueOf));
  if (expansion === undefined || !args?.every((a) => a?.written === true)) return undefined;
  const doubles = args.map((a) => literalOf(a!.value, f64T));
  const expanded = expandMath(expansion.id, doubles);
  return typeof expanded === 'string' ? undefined : doubleValue(expanded, valueOf);
}

function joined(
  expr: Expr,
  operands: readonly Expr[],
  valueOf: ValueOf,
  join: (values: readonly Folded[]) => Folded | undefined,
): Reading | undefined {
  const readings: Reading[] = [];
  for (const operand of operands) {
    const reading = readingOf(operand, valueOf);
    if (reading === undefined) return undefined;
    readings.push(reading);
  }
  const written =
    typeKey(expr.type) === 'f32' &&
    readings.some((r) => r.written) &&
    readings.every((r, i) => r.written || isWrittenInteger(operands[i]!));
  const values = readings.map((r, i) => (written ? r.value : rounded(r.value, operands[i]!.type)));
  const value = join(values);
  return value === undefined
    ? undefined
    : { value: written ? value : rounded(value, expr.type), written };
}

export function literalOf(value: Folded, type: ShaderType): Expr {
  if (typeof value === 'number')
    return { op: 'lit', type, value: elementOf(type) === 'bool' ? value !== 0 : value };
  if (type.kind === 'mat') {
    const column = vectorCtorType(type.rows, type.elem);
    const args = Array.from({ length: type.cols }, (_, c) =>
      literalOf(value.slice(c * type.rows, (c + 1) * type.rows), column),
    );
    return { op: 'construct', type, args };
  }
  const lane: ShaderType = type.kind === 'vec' ? { kind: 'scalar', scalar: type.elem } : f64T;
  return { op: 'construct', type, args: value.map((n) => literalOf(n, lane)) };
}

export const fitsF32Range = (value: Folded): boolean =>
  [value].flat().every((n) => Number.isFinite(Math.fround(n)));

function elementOf(type: ShaderType): string {
  return type.kind === 'vec' || type.kind === 'mat' ? type.elem : typeKey(type);
}

function rounded(value: Folded, type: ShaderType): Folded {
  const kind = elementOf(type);
  const one = (n: number): number => {
    if (kind === 'f32') return Math.fround(n);
    return Number.isInteger(n) && (kind === 'i32' || kind === 'u32') ? wrapInt(n, kind) : n;
  };
  return typeof value === 'number' ? one(value) : value.map(one);
}

function converted(lanes: readonly number[], from: ShaderType, to: ShaderType): number[] {
  const range = INTEGER_RANGE[elementOf(to)];
  if (range === undefined || INTEGER_RANGE[elementOf(from)] !== undefined) return [...lanes];
  const whole = lanes.map((n) => Math.trunc(n) + 0);
  return whole.map((n) => (n >= range[0] && n <= range[1] ? n : NaN));
}

function constructed(
  expr: Extract<Expr, { op: 'construct' }>,
  valueOf: ValueOf,
): number[] | undefined {
  const { type } = expr;
  if (type.kind !== 'vec' && type.kind !== 'vec64' && type.kind !== 'mat') return undefined;
  const lanes: number[] = [];
  for (const arg of expr.args) {
    const value = doubleValue(arg, valueOf);
    if (value === undefined) return undefined;
    lanes.push(...converted([value].flat(), arg.type, type));
  }
  const width = type.kind === 'mat' ? type.cols * type.rows : type.n;
  if (lanes.length === 1 && type.kind !== 'mat') return Array<number>(width).fill(lanes[0]!);
  return lanes.length === width ? lanes : undefined;
}

function arithmetic(
  expr: Extract<Expr, { op: 'binop' }>,
  a: Folded,
  b: Folded,
): Folded | undefined {
  const kind = typeKey(expr.type);
  if (kind === 'i32' || kind === 'u32')
    return Number.isNaN(a) || Number.isNaN(b)
      ? NaN
      : foldIntLit(expr.bop, a as number, b as number, kind);
  if (!FLOAT_ARITHMETIC.has(expr.bop)) return undefined;
  return binaryValue(expr, a, b) as Folded;
}

type Call = Extract<Expr, { op: 'call' }>;

function conversion(expr: Call, valueOf: ValueOf): number | undefined {
  if (expr.declRef !== undefined || expr.args.length !== 1) return undefined;
  const value = doubleValue(expr.args[0]!, valueOf);
  if (typeof value !== 'number') return undefined;
  return converted([value], expr.args[0]!.type, expr.type)[0];
}

function called(expr: Call, valueOf: ValueOf): Reading | undefined {
  if (expr.declRef !== undefined) return undefined;
  if (!isConstEvaluableMathFn(expr.fn) && DOUBLE_ONLY_MATH[expr.fn] === undefined) return undefined;
  const fn = BUILTINS[expr.fn];
  if (fn === undefined) return undefined;
  return joined(expr, expr.args, valueOf, (args) => {
    const value = TYPED_BIT_BUILTINS.has(expr.fn)
      ? bitBuiltin(expr.fn, args, typeKey(expr.args[0]!.type) === 'i32' ? 'i32' : 'u32')
      : fn(...args);
    return typeof value === 'number' || Array.isArray(value) ? (value as Folded) : undefined;
  });
}
