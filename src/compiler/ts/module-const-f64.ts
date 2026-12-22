import type { Expr } from '../../core/ir/nodes.js';
import { f64T, type ShaderType } from '../../core/ir/types.js';
import { vectorCtorType } from './lower/expression-call/vector-ctor.js';
import { BUILTINS, bitBuiltin, TYPED_BIT_BUILTINS } from '../../core/cpu-runtime.js';
import { binopValue } from '../../core/cpu-runtime/binop-value.js';
import { exprHasF64 } from '../../core/passes/fp64-lower/usage.js';
import { DOUBLE_ONLY_MATH } from '../../core/fp64/twins.js';
import { foldIntLit, wrapInt } from '../../core/passes/opt/expr-utils.js';
import type { LoweringScope } from './context.js';
import { isConstEvaluableMathFn } from './math-alias.js';
import { logicalTypeKey as typeKey } from './optional.js';

type Folded = number | number[];

const FLOAT_ARITHMETIC: ReadonlySet<string> = new Set(['+', '-', '*', '/', '%']);

export function foldF64ModuleConst(expr: Expr, scope: LoweringScope): number | undefined {
  const value = fold(expr, scope);
  return typeof value === 'number' ? value : undefined;
}

export function foldedDoubles(expr: Expr, scope: LoweringScope): Expr {
  if (expr.op === 'lit' || !exprHasF64(expr)) return expr;
  const value = isFloat(expr.type) ? fold(expr, scope) : undefined;
  if (value !== undefined) return literalOf(value, expr.type);
  if (expr.op !== 'construct') return expr;
  const args = expr.args.map((a) => foldedDoubles(a, scope));
  return args.every((a, i) => a === expr.args[i]) ? expr : { ...expr, args };
}

function isFloat(type: ShaderType): boolean {
  if (type.kind === 'f64' || type.kind === 'vec64' || type.kind === 'mat') return true;
  const elem = type.kind === 'vec' ? type.elem : typeKey(type);
  return elem === 'f32';
}

function literalOf(value: Folded, type: ShaderType): Expr {
  if (typeof value === 'number') return { op: 'lit', type, value };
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

export function writtenAsDouble(expr: Expr): Expr | undefined {
  if (typeKey(expr.type) !== 'f32') return undefined;
  const type = f64T;
  switch (expr.op) {
    case 'lit':
      return { ...expr, type };
    case 'unop': {
      const a = writtenAsDouble(expr.a);
      return a && { ...expr, type, a };
    }
    case 'binop': {
      const a = writtenAsDouble(expr.a);
      const b = writtenAsDouble(expr.b);
      return a && b && { ...expr, type, a, b };
    }
    case 'call': {
      if (expr.declRef !== undefined || !isConstEvaluableMathFn(expr.fn)) return undefined;
      const args = expr.args.map(writtenAsDouble);
      return args.every((a) => a !== undefined) ? { ...expr, type, args } : undefined;
    }
    default:
      return undefined;
  }
}

function finished(value: Folded, type: ShaderType): Folded {
  const kind = type.kind === 'vec' || type.kind === 'mat' ? type.elem : typeKey(type);
  const one = (n: number): number =>
    kind === 'f32' ? Math.fround(n) : kind === 'i32' || kind === 'u32' ? wrapInt(n, kind) : n;
  return typeof value === 'number' ? one(value) : value.map(one);
}

function foldAll(exprs: readonly Expr[], scope: LoweringScope): Folded[] | undefined {
  const values = exprs.map((e) => fold(e, scope));
  return values.every((v) => v !== undefined) ? values : undefined;
}

function fold(expr: Expr, scope: LoweringScope): Folded | undefined {
  const value = foldUnrounded(expr, scope);
  return value === undefined ? undefined : finished(value, expr.type);
}

function foldUnrounded(expr: Expr, scope: LoweringScope): Folded | undefined {
  switch (expr.op) {
    case 'lit':
      return typeof expr.value === 'number' ? expr.value : undefined;
    case 'constref': {
      const bound = scope.resolveIr(expr.name);
      if (typeof bound?.constValue === 'number') return bound.constValue;
      return bound?.valueExpr && fold(bound.valueExpr, scope);
    }
    case 'unop': {
      const a = fold(expr.a, scope);
      if (a === undefined) return undefined;
      return typeof a === 'number' ? -a : a.map((x) => -x);
    }
    case 'binop':
      return foldBinop(expr, scope);
    case 'construct':
      return foldConstruct(expr, scope);
    case 'call':
      return foldCall(expr, scope);
    default:
      return undefined;
  }
}

function foldConstruct(
  expr: Extract<Expr, { op: 'construct' }>,
  scope: LoweringScope,
): number[] | undefined {
  const { type } = expr;
  if (type.kind !== 'vec' && type.kind !== 'vec64' && type.kind !== 'mat') return undefined;
  const lanes = foldAll(expr.args, scope)?.flat();
  if (lanes === undefined) return undefined;
  if (type.kind === 'mat') return lanes.length === type.cols * type.rows ? lanes : undefined;
  return lanes.length === 1 ? Array<number>(type.n).fill(lanes[0]!) : lanes;
}

function foldBinop(expr: Extract<Expr, { op: 'binop' }>, scope: LoweringScope): Folded | undefined {
  const a = fold(expr.a, scope);
  const b = fold(expr.b, scope);
  if (a === undefined || b === undefined) return undefined;
  const kind = typeKey(expr.type);
  if (kind === 'i32' || kind === 'u32') return foldIntLit(expr.bop, a as number, b as number, kind);
  if (!FLOAT_ARITHMETIC.has(expr.bop)) return undefined;
  if ((expr.bop === '/' || expr.bop === '%') && [b].flat().includes(0)) return undefined;
  return binopValue(expr.bop, a, b, expr.a.type, expr.b.type, expr.type) as Folded;
}

function foldCall(expr: Extract<Expr, { op: 'call' }>, scope: LoweringScope): Folded | undefined {
  if (expr.declRef !== undefined) return undefined;
  const conversion = ['f64', 'f32', 'i32', 'u32'].includes(expr.fn);
  const math = isConstEvaluableMathFn(expr.fn) || DOUBLE_ONLY_MATH[expr.fn] !== undefined;
  if (!conversion && !math) return undefined;
  const args = foldAll(expr.args, scope);
  if (args === undefined) return undefined;
  if (conversion) return converted(expr, args);
  const fn = BUILTINS[expr.fn];
  if (fn === undefined) return undefined;
  const value = TYPED_BIT_BUILTINS.has(expr.fn)
    ? bitBuiltin(expr.fn, args, typeKey(expr.args[0]!.type) === 'i32' ? 'i32' : 'u32')
    : fn(...args);
  return typeof value === 'number' || Array.isArray(value) ? (value as Folded) : undefined;
}

function converted(
  expr: Extract<Expr, { op: 'call' }>,
  args: readonly Folded[],
): number | undefined {
  const [value] = args;
  if (args.length !== 1 || typeof value !== 'number') return undefined;
  const kind = typeKey(expr.type);
  if ((kind === 'i32' || kind === 'u32') && isFloat(expr.args[0]!.type)) {
    const whole = Math.trunc(value);
    const lo = kind === 'i32' ? -2147483648 : 0;
    const hi = kind === 'i32' ? 2147483647 : 4294967295;
    if (!Number.isFinite(whole) || whole < lo || whole > hi) return undefined;
  }
  return value;
}
