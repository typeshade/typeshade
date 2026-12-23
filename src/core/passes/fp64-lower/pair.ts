import { vecFT } from './mapping.js';
import type { Expr } from '../../ir/nodes.js';
import { type ShaderType, f32T, vec2fT, isF64, isMat64, isVec64, typeKey } from '../../ir/types.js';
import type { Width } from '../../fp64/df64-lib/vector-types.js';
import { shapeName } from '../../fp64/df64-lib/matrix.js';
import { splitF64 } from '../../fp64/df64-lib/split.js';
import { keyOf } from '../opt/expr-utils.js';
import { exprHasEffect } from '../effects.js';
import { dslError } from '../../diagnostics/error.js';
import { isComputed } from './computed.js';
import { cancels } from './cancelling.js';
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

export const plane = (base: Expr, n: Width, which: 'hi' | 'lo'): Expr => ({
  op: 'member',
  type: vecFT(n),
  base,
  field: which,
});
export function pairOperand(x: Expr, walk: Walk): Expr {
  if (isF64(x.type)) return walk(x);
  if (x.type.kind === 'scalar' && x.type.scalar === 'f32') return widen(walk(x));
  throw dslError('SD0041', `f64 op with an operand of ${typeKey(x.type)}`);
}
export function callHelper(ctx: LowerCtx, name: string, type: ShaderType, args: Expr[]): Expr {
  ctx.used.add(name);
  return { op: 'call', type, fn: name, args };
}

export function settled(ctx: LowerCtx, source: Expr, lowered: Expr): Expr {
  if (!ctx.settlesLoads || isComputed(source, ctx.computed)) return lowered;
  const t = source.type;
  const of = isVec64(t) ? `v${t.n}_` : isMat64(t) ? `m${shapeName(t)}_` : '';
  return callHelper(ctx, `df64_${of}settle`, lowered.type, [lowered]);
}

export const operandWalk = (e: Expr, ctx: LowerCtx, walk: Walk): Walk =>
  cancels(e) ? (x) => settled(ctx, x, walk(x)) : walk;

export const oneValue = (a: Expr, b: Expr, ctx: LowerCtx): boolean =>
  typeKey(a.type) === typeKey(b.type) && keyOf(a) === keyOf(b) && !exprHasEffect(a, ctx.writes);
