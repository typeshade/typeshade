import type { Expr } from '../../core/ir/nodes.js';
import { f64T, type ShaderType } from '../../core/ir/types.js';
import { BUILTINS, bitBuiltin, TYPED_BIT_BUILTINS } from '../../core/cpu-runtime.js';
import { binopValue } from '../../core/cpu-runtime/binop-value.js';
import { F32_MAX } from '../../core/f32-max.js';
import { DOUBLE_ONLY_MATH } from '../../core/fp64/twins.js';
import { foldIntLit, wrapInt } from '../../core/passes/opt/expr-utils.js';
import { vectorCtorType } from './lower/expression-call/vector-ctor.js';
import { isConstEvaluableMathFn } from './math-alias.js';
import { logicalTypeKey as typeKey } from './optional.js';

export type Folded = number | number[];

export type ValueOf = (ref: Extract<Expr, { op: 'constref' | 'varref' }>) => Folded | undefined;

const FLOAT_ARITHMETIC: ReadonlySet<string> = new Set(['+', '-', '*', '/', '%']);

const INTEGER_RANGE: Readonly<Record<string, readonly [number, number] | undefined>> = {
  i32: [-2147483648, 2147483647],
  u32: [0, 4294967295],
};

export function doubleValue(expr: Expr, valueOf: ValueOf): Folded | undefined {
  const value = unroundedValue(expr, valueOf);
  return value === undefined ? undefined : rounded(value, expr.type);
}

export function unroundedValue(expr: Expr, valueOf: ValueOf): Folded | undefined {
  switch (expr.op) {
    case 'lit':
      return Number(expr.value);
    case 'constref':
    case 'varref':
      return valueOf(expr);
    case 'unop': {
      const a = doubleValue(expr.a, valueOf);
      return typeof a === 'number' ? -a : a?.map((x) => -x);
    }
    case 'binop':
      return arithmetic(expr, valueOf);
    case 'construct':
      return constructed(expr, valueOf);
    case 'call':
      return called(expr, valueOf);
    default:
      return undefined;
  }
}

export function literalOf(value: Folded, type: ShaderType): Expr {
  if (typeof value === 'number') return { op: 'lit', type, value: spelled(value, elementOf(type)) };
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

function spelled(value: number, kind: string): number | boolean {
  if (kind === 'bool') return value !== 0;
  return kind === 'f32' && Math.abs(value) > F32_MAX ? Math.fround(value) : value;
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
  return lanes.map(Math.trunc).map((n) => (n >= range[0] && n <= range[1] ? n : NaN));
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

function arithmetic(expr: Extract<Expr, { op: 'binop' }>, valueOf: ValueOf): Folded | undefined {
  const a = doubleValue(expr.a, valueOf);
  const b = doubleValue(expr.b, valueOf);
  if (a === undefined || b === undefined) return undefined;
  const kind = typeKey(expr.type);
  if (kind === 'i32' || kind === 'u32')
    return Number.isNaN(a) || Number.isNaN(b)
      ? NaN
      : foldIntLit(expr.bop, a as number, b as number, kind);
  if (!FLOAT_ARITHMETIC.has(expr.bop)) return undefined;
  return binopValue(expr.bop, a, b, expr.a.type, expr.b.type, expr.type) as Folded;
}

function called(expr: Extract<Expr, { op: 'call' }>, valueOf: ValueOf): Folded | undefined {
  if (expr.declRef !== undefined) return undefined;
  const conversion = ['f64', 'f32', 'i32', 'u32'].includes(expr.fn);
  const math = isConstEvaluableMathFn(expr.fn) || DOUBLE_ONLY_MATH[expr.fn] !== undefined;
  if (!conversion && !math) return undefined;
  const args: Folded[] = [];
  for (const arg of expr.args) {
    const value = doubleValue(arg, valueOf);
    if (value === undefined) return undefined;
    args.push(value);
  }
  if (conversion) {
    const [value] = args;
    if (args.length !== 1 || typeof value !== 'number') return undefined;
    return converted([value], expr.args[0]!.type, expr.type)[0];
  }
  const fn = BUILTINS[expr.fn];
  if (fn === undefined) return undefined;
  const value = TYPED_BIT_BUILTINS.has(expr.fn)
    ? bitBuiltin(expr.fn, args, typeKey(expr.args[0]!.type) === 'i32' ? 'i32' : 'u32')
    : fn(...args);
  return typeof value === 'number' || Array.isArray(value) ? (value as Folded) : undefined;
}
