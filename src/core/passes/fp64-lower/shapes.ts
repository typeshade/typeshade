import { dslError } from '../../diagnostics/error.js';
import { shapeName } from '../../fp64/df64-lib/matrix.js';
import { lanesOf, type Width } from '../../fp64/df64-lib/vector-types.js';
import type { Expr } from '../../ir/nodes.js';
import { f32T, isF64, isMat64, isVec64, typeKey, u32T, vec2fT } from '../../ir/types.js';
import type { LowerCtx, Walk } from './context.js';
import { mapType, vec64StructT, vecFT } from './mapping.js';
import { callHelper, laneSwizzle, litF32, pairOperand, plane, vecOperand } from './pair.js';

type Construct = Extract<Expr, { op: 'construct' }>;
type Member = Extract<Expr, { op: 'member' }>;
type Index = Extract<Expr, { op: 'index' }>;

const construct = (type: Expr['type'], args: Expr[]): Expr => ({
  op: 'construct',
  type,
  args,
});
const widenedPlanes = (hi: Expr, n: Width): Expr =>
  construct(vec64StructT(n), [hi, construct(vecFT(n), [litF32(0)])]);

function vectorOf(e: Construct, n: Width, ctx: LowerCtx, walk: Walk): Expr {
  const [first] = e.args;
  if (e.args.length === 1 && isVec64(first!.type)) return walk(first!);
  if (e.args.length === 1 && first!.type.kind === 'vec') {
    const { elem } = first!.type;
    if (elem === 'f32') return widenedPlanes(walk(first!), n);
    if (elem === 'bool') return widenedPlanes(construct(vecFT(n), [walk(first!)]), n);
    const helper = `df64_v${n}_from${elem === 'i32' ? 'I32' : 'U32'}`;
    return callHelper(ctx, helper, vec64StructT(n), [walk(first!)]);
  }
  const pairs = e.args.map((a) => pairOperand(a, walk));
  const gathered = (word: 'x' | 'y'): Expr =>
    construct(
      vecFT(n),
      pairs.map((base): Expr => ({
        op: 'member',
        type: f32T,
        base,
        field: word,
      })),
    );
  return construct(vec64StructT(n), [gathered('x'), gathered('y')]);
}

const nonZero = (v: Expr, n: Width, ctx: LowerCtx, walk: Walk): Expr =>
  callHelper(ctx, `df64_v${n}_ne`, { kind: 'vec', n, elem: 'bool' }, [
    walk(v),
    widenedPlanes(construct(vecFT(n), [litF32(0)]), n),
  ]);

const NARROWING = { f32: 'narrow', i32: 'toI32', u32: 'toU32' } as const;

function narrowedVector(e: Construct, ctx: LowerCtx, walk: Walk): Expr | undefined {
  const [first] = e.args;
  if (e.type.kind !== 'vec' || e.args.length !== 1 || !isVec64(first!.type)) return undefined;
  const { n, elem } = e.type;
  if (elem === 'bool') return nonZero(first!, n, ctx, walk);
  const helper = NARROWING[elem as keyof typeof NARROWING];
  return helper && callHelper(ctx, `df64_v${n}_${helper}`, e.type, [walk(first!)]);
}

export function lowerConstruct(e: Construct, ctx: LowerCtx, walk: Walk): Expr {
  const t = e.type;
  if (isVec64(t)) return vectorOf(e, t.n, ctx, walk);
  if (isMat64(t))
    return construct(
      mapType(t),
      e.args.map((a) => vecOperand(a, t.rows, walk)),
    );
  if (t.kind === 'vec' || t.kind === 'mat') {
    const narrowed = narrowedVector(e, ctx, walk);
    if (narrowed !== undefined) return narrowed;
    if (e.args.some((a) => isF64(a.type) || isVec64(a.type) || isMat64(a.type)))
      throw dslError('SD0041', `${typeKey(t)} constructor with an f64 component`);
  }
  return { ...e, type: mapType(t), args: e.args.map(walk) };
}

export function lowerMember(e: Member, walk: Walk): Expr {
  if (isVec64(e.base.type)) return laneSwizzle(walk(e.base), e.base.type.n, e.field);
  return { ...e, type: mapType(e.type), base: walk(e.base) };
}

export function lowerIndex(e: Index, ctx: LowerCtx, walk: Walk): Expr {
  const base = walk(e.base);
  const idx = walk(e.idx);
  const at = idx.op === 'lit' ? Number(idx.value) : undefined;
  const t = e.base.type;
  if (isVec64(t)) {
    if (at !== undefined) return laneSwizzle(base, t.n, lanesOf(t.n)[at]!);
    const picked = (which: 'hi' | 'lo'): Expr => ({
      op: 'index',
      type: f32T,
      base: plane(base, t.n, which),
      idx,
    });
    return construct(vec2fT, [picked('hi'), picked('lo')]);
  }
  if (isMat64(t)) {
    const column = vec64StructT(t.rows);
    if (at !== undefined) return { op: 'member', type: column, base, field: `c${at}` };
    const i: Expr =
      typeKey(idx.type) === 'u32' ? idx : { op: 'call', type: u32T, fn: 'u32', args: [idx] };
    return callHelper(ctx, `df64_m${shapeName(t)}_column`, column, [base, i]);
  }
  return { ...e, type: mapType(e.type), base, idx };
}
