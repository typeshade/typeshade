import {
  Let,
  Node,
  bitcastU32,
  construct,
  max,
  member,
  structT,
  u32,
  vec2,
  type ReadonlyNode,
  type ShaderType,
} from '../../ir/index.js';
import { callFn } from '../../ir/call-fn.js';
import { VEC_BOOL_T, VEC_F32_T, VEC_U32_T } from './vector-types.js';

type P = ReadonlyNode<'vec2<f32>'>;
type F = ReadonlyNode<'f32'>;

const MAGNITUDE = 0x7fffffff;
const INFINITY_BITS = 0x7f800000;

const magnitudeOf = (x: F): Node<'u32'> => bitcastU32(x).bitAnd(MAGNITUDE);

// Why: past the largest f32 an error term is `inf - inf`, a NaN, where TypeScript has an infinity. The
// test reads the bits, since a driver may assume that no float is infinite and may reassociate a sum.
export const unlessPastRange = (words: readonly F[], corrected: P, otherwise: F): P =>
  words
    .map(magnitudeOf)
    .reduce((x, y) => max(x, y))
    .lt(u32(INFINITY_BITS))
    .select(corrected, vec2(otherwise, 0.0));

export const scaledBack = (pair: P, by: F): P => {
  const result = Let(pair.mul(by));
  return unlessPastRange([result.x], result, result.x);
};

export function planesUnlessPastRange<N extends 2 | 3 | 4>(
  n: N,
  words: readonly ReadonlyNode[],
  corrected: ReadonlyNode,
  otherwise: ReadonlyNode,
) {
  const planeT: ShaderType = VEC_F32_T[n];
  const wordsT: ShaderType = VEC_U32_T[n];
  const magnitudes = (v: ReadonlyNode): Node =>
    new Node({
      op: 'binop',
      type: wordsT,
      bop: '&',
      a: callFn(`bitcastVec${n}U32`, wordsT, v).expr,
      b: construct(wordsT, [u32(MAGNITUDE)]).expr,
    });
  const inRange = Let(
    new Node({
      op: 'compare',
      type: VEC_BOOL_T[n],
      cop: '<',
      a: words.map(magnitudes).reduce((x, y) => callFn('max', wordsT, x, y)).expr,
      b: construct(wordsT, [u32(INFINITY_BITS)]).expr,
    }),
  );
  const pick = (plane: 'hi' | 'lo', past: ReadonlyNode): Node =>
    new Node({
      op: 'select',
      type: planeT,
      cond: inRange.expr,
      ifTrue: member(corrected, plane, planeT).expr,
      ifFalse: past.expr,
    });
  const zeros = construct(planeT, [0.0]);
  return construct(structT(`DF64Vec${n}`), [pick('hi', otherwise), pick('lo', zeros)]);
}
