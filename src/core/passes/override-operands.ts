// Implements: Rule 7.4 (docs/language-design.md; traced in reqs/).
// Implements: Rule 11.27 (docs/language-design.md; traced in reqs/).

import type { BinOp, Expr } from '../ir/nodes.js';
import { eachExpr } from '../ir/visit.js';
import { OUTSIDE_DOMAIN } from '../builtin-domain.js';
import { isPlaceholder } from '../host-spelling.js';
import type { Components } from './const-value.js';
import { intElemOf } from './opt/expr-utils.js';

const CHECKED_BY_ONE_ARGUMENT = new Set(
  'clamp,smoothstep,ldexp,extractBits,insertBits,subgroupShuffle,subgroupShuffleDown,subgroupShuffleUp,subgroupShuffleXor'.split(
    ',',
  ),
);

const CHECKED_BY_ALL_ARGUMENTS = new Set([
  ...Object.keys(OUTSIDE_DOMAIN),
  ...'mod,exp,exp2,cosh,sinh,degrees,normalize,length,distance,cross,mix,fma,determinant,dot,reflect,faceForward,refract,pack2x16float,unpack2x16float'.split(
    ',',
  ),
]);

const checksCall = (fn: string, args: readonly Expr[]): boolean =>
  CHECKED_BY_ONE_ARGUMENT.has(fn) ||
  ((CHECKED_BY_ALL_ARGUMENTS.has(fn) || /^(bitcast(Vec\d)?F32|quantizeToF16(Vec\d)?)$/.test(fn)) &&
    args.every(isKnownAtPipeline));

const READS_INVOCATION = /^(subgroup|quad|dpd|fwidth|texture|atomic)/;

function isKnownAtPipeline(e: Expr): boolean {
  let known = true;
  eachExpr(e, (x) => {
    known &&=
      x.op !== 'param' &&
      x.op !== 'varref' &&
      x.op !== 'externref' &&
      (x.op !== 'call' ||
        (x.declRef === undefined && !isPlaceholder(x.fn) && !READS_INVOCATION.test(x.fn)));
  });
  return known;
}

export function readsOverride(e: Expr): boolean {
  let reads = false;
  eachExpr(e, (x) => {
    reads ||= x.op === 'overrideref';
  });
  return reads && isKnownAtPipeline(e);
}

export const checksRightOperand = (bop: BinOp): boolean =>
  bop === '/' || bop === '%' || bop === '<<' || bop === '>>';

type ValueOf = (e: Expr) => Components | undefined;

function overflowsFromLeft(e: Extract<Expr, { op: 'binop' }>, valueOf: ValueOf): boolean {
  if (e.bop === '<<') return true;
  if (e.bop === '>>' || intElemOf(e.type) === 'u32') return false;
  return valueOf(e.b)?.includes(-1) !== false;
}

function binopOperands(e: Extract<Expr, { op: 'binop' }>, valueOf: ValueOf): readonly Expr[] {
  const isInt = intElemOf(e.type) !== undefined;
  if (isInt && !checksRightOperand(e.bop)) return [];
  if (!isInt && !(isKnownAtPipeline(e.a) && isKnownAtPipeline(e.b))) return [];
  if (readsOverride(e.b)) return [e.b];
  if (!readsOverride(e.a) || !isKnownAtPipeline(e.b)) return [];
  return !isInt || overflowsFromLeft(e, valueOf) ? [e.a] : [];
}

export function overrideOperands(e: Expr, valueOf: ValueOf): readonly Expr[] {
  switch (e.op) {
    case 'binop':
      return binopOperands(e, valueOf);
    case 'index':
      return readsOverride(e.idx) ? [e.idx] : [];
    case 'call':
      return e.declRef === undefined && checksCall(e.fn, e.args)
        ? e.args.filter(readsOverride)
        : [];
    default:
      return [];
  }
}
