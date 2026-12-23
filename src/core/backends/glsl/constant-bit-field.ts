import type { BinOp, Expr } from '../../ir/nodes.js';
import { u32T } from '../../ir/types.js';
import { elemOf } from './value-range.js';

const WIDTH = 32;

export function constantBitField(value: Expr, offset: number, count: number): Expr | undefined {
  const at = Math.min(offset, WIDTH);
  const bits = Math.min(count, WIDTH - at);
  if (bits === 0) return undefined;
  const by = (bop: BinOp, a: Expr, amount: number): Expr =>
    amount === 0
      ? a
      : { op: 'binop', bop, a, b: { op: 'lit', type: u32T, value: amount }, type: value.type };
  const above = WIDTH - at - bits;
  if (elemOf(value.type) === 'i32') return by('>>', by('<<', value, above), WIDTH - bits);
  const shifted = by('>>', value, at);
  return above === 0 ? shifted : by('&', shifted, 2 ** bits - 1);
}
