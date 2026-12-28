import { lanesOf } from '../../fp64/df64-lib/vector-types.js';
import type { Expr, Stmt } from '../../ir/nodes.js';
import { boolT, f32T, isMat64, isVec64 } from '../../ir/types.js';
import { exprHasEffect } from '../effects.js';
import type { LowerCtx, Walk } from './context.js';
import { plane } from './pair.js';

type Index = Extract<Expr, { op: 'index' }>;

const word = (pair: Expr, field: 'x' | 'y'): Expr => ({
  op: 'member',
  type: f32T,
  base: pair,
  field,
});

const named = (x: Expr): boolean =>
  x.op === 'varref' ||
  x.op === 'param' ||
  x.op === 'lit' ||
  (x.op === 'construct' && x.args.every(named));

const steady = (x: Expr): boolean =>
  x.op === 'constref' || named(x) || (x.op === 'binop' && steady(x.a) && steady(x.b));

function bound(x: Expr, ctx: LowerCtx, before: Stmt[]): Expr {
  const name = ctx.fresh();
  before.push({ s: 'let', name, expr: x });
  return { op: 'varref', type: x.type, name };
}

export function pinnedPlace(place: Expr, value: Expr, ctx: LowerCtx, walk: Walk): [Expr, Stmt[]] {
  const before: Stmt[] = [];
  const writes = exprHasEffect(value, ctx.writes);
  const pinned = (at: Expr): Expr => {
    if (at.op !== 'member' && at.op !== 'index') return at;
    const base = pinned(at.base);
    if (at.op === 'member') return { ...at, base };
    const moves = writes ? at.idx.op !== 'lit' : !steady(at.idx);
    return {
      ...at,
      base,
      idx: moves ? bound(walk(at.idx), ctx, before) : at.idx,
    };
  };
  return [pinned(place), before];
}

function columnPickedAtRunTime(place: Expr): Index | undefined {
  if (place.op !== 'member' && place.op !== 'index') return undefined;
  if (place.op === 'index' && isMat64(place.base.type) && place.idx.op !== 'lit') return place;
  return columnPickedAtRunTime(place.base);
}

function replaced(place: Expr, from: Expr, to: Expr): Expr {
  if (place === from) return to;
  if (place.op !== 'member' && place.op !== 'index') return place;
  return { ...place, base: replaced(place.base, from, to) };
}

export const splitsWrite = (place: Expr): boolean =>
  ((place.op === 'member' || place.op === 'index') && isVec64(place.base.type)) ||
  columnPickedAtRunTime(place) !== undefined;

function writeWords(place: Expr, value: Expr, ctx: LowerCtx, walk: Walk): Stmt[] {
  const picked = columnPickedAtRunTime(place);
  if (picked !== undefined && isMat64(picked.base.type)) {
    const { idx } = picked;
    const arms = Array.from({ length: picked.base.type.cols }, (_, j) => {
      const at: Expr = { op: 'lit', type: idx.type, value: j };
      return {
        cond: {
          op: 'compare',
          type: boolT,
          cop: '==',
          a: walk(idx),
          b: at,
        } satisfies Expr,
        body: writeWords(replaced(place, picked, { ...picked, idx: at }), value, ctx, walk),
      };
    });
    return [{ s: 'if', arms }];
  }
  if ((place.op !== 'member' && place.op !== 'index') || !isVec64(place.base.type))
    return [{ s: 'assign', target: walk(place), expr: value }];
  const { n } = place.base.type;
  const base = walk(place.base);
  const lane = (which: 'hi' | 'lo'): Expr => {
    const words = plane(base, n, which);
    if (place.op === 'member') return { op: 'member', type: f32T, base: words, field: place.field };
    if (place.idx.op === 'lit')
      return {
        op: 'member',
        type: f32T,
        base: words,
        field: lanesOf(n)[Number(place.idx.value)]!,
      };
    return { op: 'index', type: f32T, base: words, idx: walk(place.idx) };
  };
  return [
    { s: 'assign', target: lane('hi'), expr: word(value, 'x') },
    { s: 'assign', target: lane('lo'), expr: word(value, 'y') },
  ];
}

export function lowerSplitWrite(
  place: Expr,
  value: Expr,
  lowered: Expr,
  ctx: LowerCtx,
  walk: Walk,
): Stmt[] {
  const [at, before] = pinnedPlace(place, value, ctx, walk);
  const words = named(lowered) ? lowered : bound(lowered, ctx, before);
  return [...before, ...writeWords(at, words, ctx, walk)];
}
