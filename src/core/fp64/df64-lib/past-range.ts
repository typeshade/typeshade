import {
  Let,
  Node,
  abs,
  construct,
  f32,
  member,
  structT,
  type ReadonlyNode,
  type ShaderType,
} from '../../ir/index.js';
import { widened, type Pair, type Word } from './pair.js';
import { VEC_BOOL_T, VEC_F32_T } from './vector-types.js';

export const F32_LARGEST = 2 ** 128 - 2 ** 104;

// Why: past the largest f32 an error term is `inf - inf`, a NaN, where TypeScript has an infinity.
export const unlessPastRange = (check: Word, corrected: Pair, first: Word): Pair => {
  const value = Let(corrected);
  return abs(check).le(F32_LARGEST).select(value, widened(first));
};

export function planesUnlessPastRange<N extends 2 | 3 | 4>(
  n: N,
  check: ReadonlyNode,
  corrected: ReadonlyNode,
  first: ReadonlyNode,
) {
  const planeT: ShaderType = VEC_F32_T[n];
  const pairT = structT(`DF64Vec${n}`);
  const filled = (x: number): Node => construct(planeT, [f32(x)]);
  const inRange = Let(
    new Node({
      op: 'compare',
      type: VEC_BOOL_T[n],
      cop: '<=',
      a: abs(check as Pair).expr,
      b: filled(F32_LARGEST).expr,
    }),
  );
  const pair = Let(corrected);
  const pick = (plane: 'hi' | 'lo', past: ReadonlyNode): Node =>
    new Node({
      op: 'select',
      type: planeT,
      cond: inRange.expr,
      ifTrue: member(pair, plane, planeT).expr,
      ifFalse: past.expr,
    });
  return construct(pairT, [pick('hi', first), pick('lo', filled(0))]);
}
