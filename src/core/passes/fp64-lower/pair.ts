import { vec64StructT, vecFT } from './mapping.js';
import type { Expr } from '../../ir/nodes.js';
import { type ShaderType, f32T, u32T, vec2fT, isF64, isVec64, typeKey } from '../../ir/types.js';
import type { Width } from '../../fp64/df64-lib/vector-types.js';
import { splitF64 } from '../../fp64/df64-lib/split.js';
import { intElemOf, keyOf } from '../opt/expr-utils.js';
import { exprHasEffect } from '../effects.js';
import { dslError } from '../../diagnostics/error.js';
import type { LowerCtx, Walk } from './context.js';

export const litF32 = (v: number): Expr => ({
  op: 'lit',
  type: f32T,
  value: v,
});
export const pairLit = (v: number): Expr => {
  const [hi, lo] = splitF64(v);
  return { op: 'construct', type: vec2fT, args: [litF32(hi), litF32(lo)] };
};
export const widen = (x: Expr): Expr => ({
  op: 'construct',
  type: vec2fT,
  args: [x, litF32(0)],
});

const RENORM_ZERO: Expr = {
  op: 'construct',
  type: vec2fT,
  args: [
    {
      op: 'call',
      type: f32T,
      fn: 'bitcastF32',
      args: [
        {
          op: 'call',
          type: u32T,
          fn: 'bitcastU32',
          args: [{ op: 'lit', type: f32T, value: 0 }],
        },
      ],
    },
    {
      op: 'call',
      type: f32T,
      fn: 'bitcastF32',
      args: [
        {
          op: 'call',
          type: u32T,
          fn: 'bitcastU32',
          args: [{ op: 'lit', type: f32T, value: 0 }],
        },
      ],
    },
  ],
};
export const plane = (base: Expr, n: Width, which: 'hi' | 'lo'): Expr => ({
  op: 'member',
  type: vecFT(n),
  base,
  field: which,
});
export const laneSwizzle = (base: Expr, n: Width, comps: string): Expr => {
  const pick = (which: 'hi' | 'lo'): Expr => ({
    op: 'member',
    type: comps.length === 1 ? f32T : vecFT(comps.length as Width),
    base: plane(base, n, which),
    field: comps,
  });
  return comps.length === 1
    ? { op: 'construct', type: vec2fT, args: [pick('hi'), pick('lo')] }
    : {
        op: 'construct',
        type: vec64StructT(comps.length as Width),
        args: [pick('hi'), pick('lo')],
      };
};
export const splatPair = (pair: Expr, n: Width): Expr => {
  const comp = (c: 'x' | 'y'): Expr => ({
    op: 'member',
    type: f32T,
    base: pair,
    field: c,
  });
  const fill = (c: 'x' | 'y'): Expr => ({
    op: 'construct',
    type: vecFT(n),
    args: [comp(c)],
  });
  return {
    op: 'construct',
    type: vec64StructT(n),
    args: [fill('x'), fill('y')],
  };
};

export function pairOperand(x: Expr, walk: Walk): Expr {
  if (isF64(x.type)) return walk(x);
  if (x.type.kind === 'scalar' && x.type.scalar === 'f32') return widen(walk(x));
  throw dslError('SD0041', `f64 op with a ${typeKey(x.type)} operand`);
}
export const vecOperand = (x: Expr, n: Width, walk: Walk): Expr =>
  isVec64(x.type) ? walk(x) : splatPair(pairOperand(x, walk), n);

export function callHelper(ctx: LowerCtx, name: string, type: ShaderType, args: Expr[]): Expr {
  ctx.used.add(name);
  return { op: 'call', type, fn: name, args };
}

const isHelperOutput = (x: Expr): boolean =>
  (x.op === 'call' && x.fn.startsWith('df64_')) || (isScaledPair(x) && isHelperOutput(x.a));

// Why: a driver's fast-math (Apple Metal, ANGLE over FXC) drops the loaded lo word of a pair before
// a cancelling op; the twoSum of df64_add(x, 0) computes it again, and no test can run those drivers.
export const renormForCancel = (ctx: LowerCtx, x: Expr): Expr =>
  isHelperOutput(x) || !ctx.settlesLoads
    ? x
    : callHelper(ctx, 'df64_add', vec2fT, [x, RENORM_ZERO]);

export const renormVec = (ctx: LowerCtx, x: Expr, n: Width): Expr =>
  ctx.settlesLoads
    ? callHelper(ctx, `df64_v${n}_add`, vec64StructT(n), [x, splatPair(RENORM_ZERO, n)])
    : x;

export const renormForCancelVec = (ctx: LowerCtx, x: Expr, n: Width): Expr =>
  isHelperOutput(x) ? x : renormVec(ctx, x, n);

export const oneValue = (a: Expr, b: Expr, ctx: LowerCtx): boolean =>
  typeKey(a.type) === typeKey(b.type) && keyOf(a) === keyOf(b) && !exprHasEffect(a, ctx.writes);

function literalValue(x: Expr): number | undefined {
  if (x.op === 'call' && x.fn === 'f64' && x.args.length === 1) return literalValue(x.args[0]!);
  if (x.op !== 'lit' || typeof x.value !== 'number') return undefined;
  return isF64(x.type) || (x.type.kind === 'scalar' && x.type.scalar === 'f32')
    ? x.value
    : undefined;
}

export function exactScale(x: Expr, divide: boolean): number | undefined {
  const c = literalValue(x);
  if (c === undefined) return undefined;
  const s = divide ? 1 / c : c;
  const m = Math.abs(s);
  if (!(m >= 2 ** -126 && m <= 2 ** 127)) return undefined;
  return 2 ** Math.round(Math.log2(m)) === m ? s : undefined;
}

function isScaledPair(x: Expr): x is Extract<Expr, { op: 'binop' }> {
  return (
    x.op === 'binop' && x.bop === '*' && typeKey(x.type) === typeKey(vec2fT) && x.b.op === 'lit'
  );
}

function scalePair(pair: Expr, s: number): Expr {
  if (s === 1) return pair;
  if (s === -1) return { op: 'unop', type: vec2fT, a: pair };
  return { op: 'binop', type: vec2fT, bop: '*', a: pair, b: litF32(s) };
}

function runtimeValue(x: Expr, ctx: LowerCtx): boolean {
  const rt = (y: Expr): boolean => runtimeValue(y, ctx);
  const namedNonScalar = (t: ShaderType): boolean =>
    t.kind !== 'scalar' && !ctx.constTypes.has(typeKey(t));
  switch (x.op) {
    case 'varref':
      return ctx.runtimeNames.get(x.name) === typeKey(x.type) || namedNonScalar(x.type);
    case 'param':
      return namedNonScalar(x.type);
    case 'call':
      return x.fn.startsWith('df64_') || ctx.fnNames.has(x.fn) || x.args.some(rt);
    case 'member':
    case 'index':
      return rt(x.base);
    case 'unop':
      return rt(x.a);
    case 'construct':
      return x.args.some(rt);
    case 'binop':
      return intElemOf(x.type) === undefined && (rt(x.a) || rt(x.b));
    case 'select':
      return rt(x.ifTrue) && rt(x.ifFalse);
    default:
      return false;
  }
}

// Why: WGSL evaluates a const-expression when it creates the shader module and an override-expression
// when it creates the pipeline, and a result outside the f32 range is an error there, not an infinity.
export const scaleIsSafe = (pair: Expr, s: number, ctx: LowerCtx): boolean =>
  Math.abs(s) <= 1 || runtimeValue(pair, ctx);

export function vecPlanes(v: Expr, n: Width): [hi: Expr, lo: Expr] | undefined {
  if (v.op === 'construct' && v.args.length === 2) return [v.args[0]!, v.args[1]!];
  const named = (x: Expr): boolean =>
    x.op === 'varref' || x.op === 'param' || x.op === 'constref'
      ? true
      : x.op === 'member'
        ? named(x.base)
        : x.op === 'index'
          ? named(x.base) && (x.idx.op === 'lit' || named(x.idx))
          : false;
  return named(v) ? [plane(v, n, 'hi'), plane(v, n, 'lo')] : undefined;
}

export function scaleVec(planes: [Expr, Expr], n: Width, s: number): Expr {
  const scaled = (p: Expr): Expr =>
    s === -1
      ? { op: 'unop', type: vecFT(n), a: p }
      : { op: 'binop', type: vecFT(n), bop: '*', a: p, b: litF32(s) };
  return {
    op: 'construct',
    type: vec64StructT(n),
    args: [scaled(planes[0]), scaled(planes[1])],
  };
}

export function once(f: () => Expr): () => Expr {
  let v: Expr | undefined;
  return () => (v ??= f());
}

export function cheapMulDiv(
  bop: '*' | '/',
  a: Expr,
  b: Expr,
  ctx: LowerCtx,
  la: () => Expr,
  lb: () => Expr,
): Expr | undefined {
  const sb = exactScale(b, bop === '/');
  if (sb !== undefined && scaleIsSafe(la(), sb, ctx)) return scalePair(la(), sb);
  if (bop === '/') return undefined;
  const sa = exactScale(a, false);
  if (sa !== undefined && scaleIsSafe(lb(), sa, ctx)) return scalePair(lb(), sa);
  return isF64(a.type) && oneValue(a, b, ctx)
    ? callHelper(ctx, 'df64_sqr', vec2fT, [la()])
    : undefined;
}
