import type { Expr } from '../../../core/ir/nodes.js';
import { f32T, isF64, u32T, type ShaderType } from '../../../core/ir/types.js';

export const F32_EXACT_INTEGER = 2 ** 24;

const toF32 = (value: Expr): Expr => ({ op: 'call', type: f32T, fn: 'f32', args: [value] });

export function counterValueAs(read: Expr, want: ShaderType, exactInF32: boolean): Expr {
  if (!isF64(want)) return toF32(read);
  const toF64 = (value: Expr): Expr => ({ op: 'call', type: want, fn: 'f64', args: [value] });
  if (exactInF32) return toF64(toF32(read));
  const high: Expr = {
    op: 'binop',
    type: read.type,
    bop: '>>',
    a: read,
    b: { op: 'lit', type: u32T, value: 16 },
  };
  const low: Expr = {
    op: 'binop',
    type: read.type,
    bop: '&',
    a: read,
    b: { op: 'lit', type: read.type, value: 65535 },
  };
  const scaled: Expr = {
    op: 'binop',
    type: f32T,
    bop: '*',
    a: toF32(high),
    b: { op: 'lit', type: f32T, value: 65536 },
  };
  return { op: 'binop', type: want, bop: '+', a: toF64(scaled), b: toF64(toF32(low)) };
}
