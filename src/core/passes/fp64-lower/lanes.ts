import { lanesOf, type Width } from '../../fp64/df64-lib/vector-types.js';
import type { Expr } from '../../ir/nodes.js';
import { f32T, isVec64, u32T, typeKey, vec2fT, type ShaderType } from '../../ir/types.js';
import type { LowerCtx, Walk } from './context.js';
import { vec64StructT, vecFT } from './mapping.js';
import { callHelper, litF32, pairOperand } from './pair.js';
import { eachWord, isRepeatable, laneOf, wordsOf } from './words.js';

export const construct = (type: ShaderType, args: Expr[]): Expr => ({
  op: 'construct',
  type,
  args,
});

const member = (type: ShaderType, base: Expr, field: string): Expr => ({
  op: 'member',
  type,
  base,
  field,
});

export function gathered(ctx: LowerCtx, n: Width, args: readonly Expr[], walk: Walk): Expr {
  const type = vec64StructT(n);
  const widths = args.map((a) => (isVec64(a.type) ? a.type.n : 1));
  const values = args.map((a) => (isVec64(a.type) ? walk(a) : pairOperand(a, walk)));
  const words = values.map((value, i) => wordsOf(value, widths[i]!, ctx));
  return (
    eachWord(type, words, (parts) => construct(vecFT(n), parts)) ??
    callHelper(ctx, `df64_v${n}_of${widths.join('')}`, type, values)
  );
}

export const vecOperand = (x: Expr, n: Width, ctx: LowerCtx, walk: Walk): Expr =>
  isVec64(x.type) ? walk(x) : gathered(ctx, n, [x], walk);

export const widenedPlanes = (hi: Expr, n: Width): Expr =>
  construct(vec64StructT(n), [hi, construct(vecFT(n), [litF32(0)])]);

export function negatedPlanes(ctx: LowerCtx, base: Expr, n: Width): Expr {
  const type = vec64StructT(n);
  return (
    eachWord(type, [wordsOf(base, n, ctx)], ([a]) => ({ op: 'unop', type: vecFT(n), a: a! })) ??
    callHelper(ctx, `df64_v${n}_neg`, type, [base])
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
  const arms = [ifFalse, ifTrue].map((arm) =>
    isRepeatable(cond) ? wordsOf(arm, n, ctx) : undefined,
  );
  return (
    eachWord(type, arms, ([no, yes]) => ({
      op: 'select',
      type: vecFT(n),
      cond,
      ifTrue: yes!,
      ifFalse: no!,
    })) ?? callHelper(ctx, `df64_v${n}_select`, type, [ifFalse, ifTrue, cond])
  );
}

export function swizzled(ctx: LowerCtx, base: Expr, n: Width, lanes: string): Expr {
  const one = lanes.length === 1;
  const width = lanes.length as Width;
  const type = one ? vec2fT : vec64StructT(width);
  return (
    eachWord(type, [wordsOf(base, n, ctx)], ([word]) =>
      one ? laneOf(word!, lanes, ctx) : member(vecFT(width), word!, lanes),
    ) ?? callHelper(ctx, `df64_v${n}_pick_${lanes}`, type, [base])
  );
}

const asU32 = (idx: Expr): Expr =>
  typeKey(idx.type) === 'u32' ? idx : { op: 'call', type: u32T, fn: 'u32', args: [idx] };

export function laneAt(ctx: LowerCtx, base: Expr, n: Width, idx: Expr): Expr {
  if (idx.op === 'lit') return swizzled(ctx, base, n, lanesOf(n)[Number(idx.value)]!);
  const words = isRepeatable(idx) ? wordsOf(base, n, ctx) : undefined;
  return (
    eachWord(vec2fT, [words], ([word]) => ({ op: 'index', type: f32T, base: word!, idx })) ??
    callHelper(ctx, `df64_v${n}_lane`, vec2fT, [base, asU32(idx)])
  );
}

export function columnAt(ctx: LowerCtx, base: Expr, shape: string, rows: Width, idx: Expr): Expr {
  const column = vec64StructT(rows);
  return idx.op === 'lit'
    ? member(column, base, `c${Number(idx.value)}`)
    : callHelper(ctx, `df64_m${shape}_column`, column, [base, asU32(idx)]);
}
