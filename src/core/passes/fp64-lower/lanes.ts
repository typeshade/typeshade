import { lanesOf, type Width } from '../../fp64/df64-lib/vector-types.js';
import type { Expr } from '../../ir/nodes.js';
import { f32T, isVec64, u32T, typeKey, vec2fT, type ShaderType } from '../../ir/types.js';
import { exprHasEffect } from '../effects.js';
import type { LowerCtx, Walk } from './context.js';
import { vec64StructT, vecFT } from './mapping.js';
import { callHelper, litF32, pairOperand, plane } from './pair.js';

type Which = 'hi' | 'lo';

export const construct = (type: ShaderType, args: Expr[]): Expr => ({
  op: 'construct',
  type,
  args,
});

function evaluatedOnce(
  ctx: LowerCtx,
  helper: string,
  type: ShaderType,
  args: Expr[],
  inline: () => Expr,
): Expr {
  return args.some((a) => exprHasEffect(a, ctx.writes))
    ? callHelper(ctx, helper, type, args)
    : inline();
}

const member = (type: ShaderType, base: Expr, field: string): Expr => ({
  op: 'member',
  type,
  base,
  field,
});

function word(pair: Expr, which: Which): Expr {
  const [hi, lo] =
    pair.op === 'construct' && pair.args.every((a) => a.op === 'lit') ? pair.args : [];
  return (which === 'hi' ? hi : lo) ?? member(f32T, pair, which === 'hi' ? 'x' : 'y');
}

export function gathered(ctx: LowerCtx, n: Width, args: readonly Expr[], walk: Walk): Expr {
  const widths = args.map((a) => (isVec64(a.type) ? a.type.n : 1));
  const words = args.map((a) => (isVec64(a.type) ? walk(a) : pairOperand(a, walk)));
  const gatheredWords = (which: Which): Expr =>
    construct(
      vecFT(n),
      words.map((w, i) => {
        const lanes = widths[i]!;
        return lanes === 1 ? word(w, which) : plane(w, lanes, which);
      }),
    );
  const type = vec64StructT(n);
  return evaluatedOnce(ctx, `df64_v${n}_of${widths.join('')}`, type, words, () =>
    construct(type, [gatheredWords('hi'), gatheredWords('lo')]),
  );
}

export const vecOperand = (x: Expr, n: Width, ctx: LowerCtx, walk: Walk): Expr =>
  isVec64(x.type) ? walk(x) : gathered(ctx, n, [x], walk);

export const widenedPlanes = (hi: Expr, n: Width): Expr =>
  construct(vec64StructT(n), [hi, construct(vecFT(n), [litF32(0)])]);

export function negatedPlanes(ctx: LowerCtx, base: Expr, n: Width): Expr {
  const type = vec64StructT(n);
  const negated = (which: Which): Expr => ({
    op: 'unop',
    type: vecFT(n),
    a: plane(base, n, which),
  });
  return evaluatedOnce(ctx, `df64_v${n}_neg`, type, [base], () =>
    construct(type, [negated('hi'), negated('lo')]),
  );
}

export function selectedLanes(
  ctx: LowerCtx,
  n: Width,
  ifFalse: Expr,
  ifTrue: Expr,
  cond: Expr,
): Expr {
  const type = vec64StructT(n);
  const chosen = (which: Which): Expr => ({
    op: 'select',
    type: vecFT(n),
    cond,
    ifTrue: plane(ifTrue, n, which),
    ifFalse: plane(ifFalse, n, which),
  });
  return evaluatedOnce(ctx, `df64_v${n}_select`, type, [ifFalse, ifTrue, cond], () =>
    construct(type, [chosen('hi'), chosen('lo')]),
  );
}

export function swizzled(ctx: LowerCtx, base: Expr, n: Width, lanes: string): Expr {
  const one = lanes.length === 1;
  const width = lanes.length as Width;
  const type = one ? vec2fT : vec64StructT(width);
  const picked = (which: Which): Expr =>
    member(one ? f32T : vecFT(width), plane(base, n, which), lanes);
  return evaluatedOnce(ctx, `df64_v${n}_pick_${lanes}`, type, [base], () =>
    construct(type, [picked('hi'), picked('lo')]),
  );
}

const asU32 = (idx: Expr): Expr =>
  typeKey(idx.type) === 'u32' ? idx : { op: 'call', type: u32T, fn: 'u32', args: [idx] };

export function laneAt(ctx: LowerCtx, base: Expr, n: Width, idx: Expr): Expr {
  if (idx.op === 'lit') return swizzled(ctx, base, n, lanesOf(n)[Number(idx.value)]!);
  const picked = (which: Which): Expr => ({
    op: 'index',
    type: f32T,
    base: plane(base, n, which),
    idx,
  });
  return evaluatedOnce(ctx, `df64_v${n}_lane`, vec2fT, [base, asU32(idx)], () =>
    construct(vec2fT, [picked('hi'), picked('lo')]),
  );
}

export function columnAt(ctx: LowerCtx, base: Expr, shape: string, rows: Width, idx: Expr): Expr {
  const column = vec64StructT(rows);
  return idx.op === 'lit'
    ? member(column, base, `c${Number(idx.value)}`)
    : callHelper(ctx, `df64_m${shape}_column`, column, [base, asU32(idx)]);
}
