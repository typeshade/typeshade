import {
  bitcastU32,
  construct,
  Let,
  member,
  Node,
  u32,
  type ReadonlyNode,
} from '../../ir/index.js';
import { callFn } from '../../ir/call-fn.js';
import { widened, type Pair, type Word } from './pair.js';
import { pairVecT, VEC_BOOL_T, VEC_F32_T, VEC_U32_T, type Width } from './vector-types.js';

export const F32_LARGEST = 2 ** 128 - 2 ** 104;

const MAGNITUDE = 0x7fffffff;
export const INFINITY_BITS = 0x7f800000;

// Why: past the largest f32 an error term is `inf - inf`, a NaN, where TypeScript has an infinity. The
// test reads the bits, since a driver may assume that no float is infinite and may reassociate a sum.
export const isFinite = (x: Word): ReadonlyNode<'bool'> =>
  bitcastU32(x).bitAnd(MAGNITUDE).lt(u32(INFINITY_BITS));

export const unlessPastRange = (corrected: Pair, otherwise: Word): Pair => {
  const value = Let(corrected);
  return isFinite(value.x).select(value, widened(otherwise));
};

export const scaledBack = (pair: Pair, by: Word): Pair => {
  const value = Let(pair.mul(by));
  return unlessPastRange(value, value.x);
};

// Why: the error of a sum with the largest f32 can overflow where the sum is in range. This factor
// makes an infinity of the two largest f32 only, so such a sum keeps the precision of an f32.
export const ONE_STEP_PAST = 1 + 2 ** -23;

export function planesUnlessPastRange(n: Width, corrected: ReadonlyNode, otherwise: ReadonlyNode) {
  const planeT = VEC_F32_T[n];
  const wordsT = VEC_U32_T[n];
  const value = Let(corrected);
  const plane = (which: 'hi' | 'lo') => member(value, which, planeT);
  const magnitudes = new Node({
    op: 'binop',
    type: wordsT,
    bop: '&',
    a: callFn(`bitcastVec${n}U32`, wordsT, plane('hi')).expr,
    b: construct(wordsT, [u32(MAGNITUDE)]).expr,
  });
  const inRange = Let(
    new Node({
      op: 'compare',
      type: VEC_BOOL_T[n],
      cop: '<',
      a: magnitudes.expr,
      b: construct(wordsT, [u32(INFINITY_BITS)]).expr,
    }),
  );
  const pick = (which: 'hi' | 'lo', past: ReadonlyNode): Node =>
    new Node({
      op: 'select',
      type: planeT,
      cond: inRange.expr,
      ifTrue: plane(which).expr,
      ifFalse: past.expr,
    });
  return construct(pairVecT(n), [pick('hi', otherwise), pick('lo', construct(planeT, [0.0]))]);
}
