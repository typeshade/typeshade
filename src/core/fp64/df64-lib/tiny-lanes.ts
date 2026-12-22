import { Node, abs, construct, f32, type ReadonlyNode } from '../../ir/index.js';
import { DF64_RANGE } from './range.js';
import { VEC_BOOL_T, VEC_F32_T } from './vector-types.js';

type Lanes = 2 | 3 | 4;

export const tinyLanes = (n: Lanes, factor: ReadonlyNode): Node =>
  new Node({
    op: 'compare',
    type: VEC_BOOL_T[n],
    cop: '<',
    a: abs(factor as ReadonlyNode<'vec2<f32>'>).expr,
    b: construct(VEC_F32_T[n], [f32(DF64_RANGE.factor.below)]).expr,
  });

export const scaleLanes = (n: Lanes, tiny: ReadonlyNode, scale: number): Node =>
  new Node({
    op: 'select',
    type: VEC_F32_T[n],
    cond: tiny.expr,
    ifTrue: construct(VEC_F32_T[n], [f32(scale)]).expr,
    ifFalse: construct(VEC_F32_T[n], [f32(1)]).expr,
  });
