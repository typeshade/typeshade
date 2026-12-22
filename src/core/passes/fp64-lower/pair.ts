import { vec64StructT, vecFT } from './mapping.js';
import type { Expr } from '../../ir/nodes.js';
import { type ShaderType, f32T, u32T, vec2fT, isF64, typeKey } from '../../ir/types.js';
import type { Width } from '../../fp64/df64-lib/vector-types.js';
import { splitF64 } from '../../fp64/df64-lib/split.js';
import { keyOf } from '../opt/expr-utils.js';
import { exprHasEffect } from '../effects.js';
import { dslError } from '../../diagnostics/error.js';
import { isComputed } from './computed.js';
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
const splatPair = (pair: Expr, n: Width): Expr => {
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
  throw dslError('SD0041', `f64 op with an operand of ${typeKey(x.type)}`);
}
export function callHelper(ctx: LowerCtx, name: string, type: ShaderType, args: Expr[]): Expr {
  ctx.used.add(name);
  return { op: 'call', type, fn: name, args };
}

// Why: a driver's fast-math (Apple Metal, ANGLE over FXC) drops the loaded lo word of a pair before
// a cancelling op; the twoSum of df64_add(x, 0) computes it again, and no test can run those drivers.
export const settled = (ctx: LowerCtx, source: Expr, pair: Expr): Expr =>
  !ctx.settlesLoads || isComputed(source, ctx.computed)
    ? pair
    : callHelper(ctx, 'df64_add', vec2fT, [pair, RENORM_ZERO]);

export const settledVec = (ctx: LowerCtx, source: Expr, vector: Expr, n: Width): Expr =>
  !ctx.settlesLoads || isComputed(source, ctx.computed)
    ? vector
    : callHelper(ctx, `df64_v${n}_add`, vec64StructT(n), [vector, splatPair(RENORM_ZERO, n)]);

export const oneValue = (a: Expr, b: Expr, ctx: LowerCtx): boolean =>
  typeKey(a.type) === typeKey(b.type) && keyOf(a) === keyOf(b) && !exprHasEffect(a, ctx.writes);
