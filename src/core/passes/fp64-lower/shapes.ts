import { dslError } from '../../diagnostics/error.js';
import { shapeName } from '../../fp64/df64-lib/matrix.js';
import type { Width } from '../../fp64/df64-lib/vector-types.js';
import type { Expr } from '../../ir/nodes.js';
import { isF64, isMat64, isVec64, typeKey } from '../../ir/types.js';
import type { LowerCtx, Walk } from './context.js';
import {
  columnAt,
  construct,
  gathered,
  laneAt,
  swizzled,
  vecOperand,
  widenedPlanes,
} from './lanes.js';
import { mapType, vec64StructT, vecFT } from './mapping.js';
import { callHelper, litF32 } from './pair.js';

type Construct = Extract<Expr, { op: 'construct' }>;
type Member = Extract<Expr, { op: 'member' }>;
type Index = Extract<Expr, { op: 'index' }>;
type Mat = Extract<Expr['type'], { kind: 'mat' }>;

function vectorOf(e: Construct, n: Width, ctx: LowerCtx, walk: Walk): Expr {
  const [only] = e.args;
  if (e.args.length > 1 || only!.type.kind !== 'vec') {
    const same = e.args.length === 1 && isVec64(only!.type);
    return same ? walk(only!) : gathered(ctx, n, e.args, walk);
  }
  const { elem } = only!.type;
  if (elem === 'f32') return widenedPlanes(walk(only!), n);
  if (elem === 'bool') return widenedPlanes(construct(vecFT(n), [walk(only!)]), n);
  const helper = `df64_v${n}_from${elem === 'i32' ? 'I32' : 'U32'}`;
  return callHelper(ctx, helper, vec64StructT(n), [walk(only!)]);
}

function matrixOf(e: Construct, t: Mat, ctx: LowerCtx, walk: Walk): Expr {
  const [only] = e.args;
  const type = mapType(t);
  if (isMat64(only!.type)) return walk(only!);
  if (only!.type.kind === 'mat')
    return callHelper(ctx, `df64_m${shapeName(t)}_widen`, type, [walk(only!)]);
  const columns =
    e.args.length === t.cols
      ? e.args.map((a) => vecOperand(a, t.rows, ctx, walk))
      : Array.from({ length: t.cols }, (_, j) =>
          gathered(ctx, t.rows, e.args.slice(j * t.rows, (j + 1) * t.rows), walk),
        );
  return construct(type, columns);
}

const nonZero = (v: Expr, n: Width, ctx: LowerCtx, walk: Walk): Expr =>
  callHelper(ctx, `df64_v${n}_ne`, { kind: 'vec', n, elem: 'bool' }, [
    walk(v),
    widenedPlanes(construct(vecFT(n), [litF32(0)]), n),
  ]);

const NARROWING = { f32: 'narrow', i32: 'toI32', u32: 'toU32' } as const;

function narrowed(e: Construct, ctx: LowerCtx, walk: Walk): Expr | undefined {
  const [only] = e.args;
  if (e.args.length !== 1) return undefined;
  if (e.type.kind === 'mat' && isMat64(only!.type))
    return callHelper(ctx, `df64_m${shapeName(only!.type)}_narrow`, e.type, [walk(only!)]);
  if (e.type.kind !== 'vec' || !isVec64(only!.type)) return undefined;
  const { n, elem } = e.type;
  if (elem === 'bool') return nonZero(only!, n, ctx, walk);
  const helper = NARROWING[elem as keyof typeof NARROWING];
  return helper && callHelper(ctx, `df64_v${n}_${helper}`, e.type, [walk(only!)]);
}

export function lowerConstruct(e: Construct, ctx: LowerCtx, walk: Walk): Expr {
  const t = e.type;
  if (isVec64(t)) return vectorOf(e, t.n, ctx, walk);
  if (isMat64(t)) return matrixOf(e, t, ctx, walk);
  if (t.kind === 'vec' || t.kind === 'mat') {
    const plain = narrowed(e, ctx, walk);
    if (plain !== undefined) return plain;
    if (e.args.some((a) => isF64(a.type) || isVec64(a.type) || isMat64(a.type)))
      throw dslError('SD0041', `${typeKey(t)} constructor with an f64 component`);
  }
  return { ...e, type: mapType(t), args: e.args.map(walk) };
}

export function lowerMember(e: Member, ctx: LowerCtx, walk: Walk): Expr {
  if (isVec64(e.base.type)) return swizzled(ctx, walk(e.base), e.base.type.n, e.field);
  return { ...e, type: mapType(e.type), base: walk(e.base) };
}

export function lowerIndex(e: Index, ctx: LowerCtx, walk: Walk): Expr {
  const base = walk(e.base);
  const idx = walk(e.idx);
  const t = e.base.type;
  if (isVec64(t)) return laneAt(ctx, base, t.n, idx);
  if (isMat64(t)) return columnAt(ctx, base, shapeName(t), t.rows, idx);
  return { ...e, type: mapType(e.type), base, idx };
}
