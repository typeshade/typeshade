import { construct, Let, Node, u32, type ReadonlyNode } from '../../ir/index.js';
import { callFn } from '../../ir/call-fn.js';
import { EXPONENT, LEAST_POWER, MOST_POWER, POWER_TIMES_INVERSE } from './range.js';
import { VEC_F32_T, VEC_U32_T, type Width } from './vector-types.js';

export const lanesOfBits = (n: Width, bits: number): Node => construct(VEC_U32_T[n], [u32(bits)]);

const joined = (n: Width, bop: '&' | '-', a: ReadonlyNode, b: ReadonlyNode): Node =>
  new Node({ op: 'binop', type: VEC_U32_T[n], bop, a: a.expr, b: b.expr });

export const maskedBits = (n: Width, x: ReadonlyNode, mask: number): Node =>
  joined(n, '&', callFn(`bitcastVec${n}U32`, VEC_U32_T[n], x), lanesOfBits(n, mask));

export const floatsOfBits = (n: Width, bits: ReadonlyNode): Node =>
  callFn(`bitcastVec${n}F32`, VEC_F32_T[n], bits);

export function unitLanes(n: Width, x: ReadonlyNode) {
  const bounded = (fn: 'min' | 'max', bits: Node, limit: number): Node =>
    callFn(fn, VEC_U32_T[n], bits, lanesOfBits(n, limit));
  const atMost = bounded('min', maskedBits(n, x, EXPONENT), MOST_POWER);
  const power = Let(bounded('max', atMost, LEAST_POWER));
  const inverse = joined(n, '-', lanesOfBits(n, POWER_TIMES_INVERSE), power);
  return { down: floatsOfBits(n, inverse), up: floatsOfBits(n, power) };
}
