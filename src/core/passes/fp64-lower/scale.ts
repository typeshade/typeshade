import type { Width } from '../../fp64/df64-lib/vector-types.js';
import type { Expr } from '../../ir/nodes.js';
import { typeKey, vec2fT, type ShaderType } from '../../ir/types.js';
import { intElemOf } from '../opt/expr-utils.js';
import type { LowerCtx } from './context.js';
import { vec64StructT } from './mapping.js';
import { callHelper, litF32, plane } from './pair.js';

const times = (x: Expr, by: number): Expr =>
  by === 1
    ? x
    : by === -1
      ? { op: 'unop', type: x.type, a: x }
      : { op: 'binop', type: x.type, bop: '*', a: x, b: litF32(by) };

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

export type InfinityReadBy = 'highWord' | 'bothWords';

const grows = (by: number): boolean => Math.abs(by) > 1;

export const readUnderScale = (by: number, read: InfinityReadBy): InfinityReadBy =>
  grows(by) ? 'highWord' : read;

// Why: WGSL evaluates a const-expression when it creates the shader module and an override-expression
// when it creates the pipeline, and a result outside the f32 range is an error there, not an infinity.
const isWritten = (x: Expr, by: number, read: InfinityReadBy, ctx: LowerCtx): boolean =>
  !grows(by) || (read === 'highWord' && runtimeValue(x, ctx));

export const scaledPair = (pair: Expr, by: number, read: InfinityReadBy, ctx: LowerCtx): Expr =>
  isWritten(pair, by, read, ctx)
    ? times(pair, by)
    : callHelper(ctx, 'df64_scale', vec2fT, [pair, litF32(by)]);

function isNamed(x: Expr): boolean {
  switch (x.op) {
    case 'varref':
    case 'param':
    case 'constref':
      return true;
    case 'member':
      return isNamed(x.base);
    case 'index':
      return isNamed(x.base) && (x.idx.op === 'lit' || isNamed(x.idx));
    default:
      return false;
  }
}

function planesOf(vector: Expr, n: Width): readonly Expr[] | undefined {
  if (vector.op === 'construct' && vector.args.length === 2) return vector.args;
  return isNamed(vector) ? [plane(vector, n, 'hi'), plane(vector, n, 'lo')] : undefined;
}

export function scaledVector(
  vector: Expr,
  n: Width,
  by: number,
  read: InfinityReadBy,
  ctx: LowerCtx,
): Expr {
  if (by === 1) return vector;
  const type = vec64StructT(n);
  const planes = isWritten(vector, by, read, ctx) ? planesOf(vector, n) : undefined;
  return planes === undefined
    ? callHelper(ctx, `df64_v${n}_scale`, type, [vector, litF32(by)])
    : { op: 'construct', type, args: planes.map((p) => times(p, by)) };
}
