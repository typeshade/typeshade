import type { Expr } from '../../../core/ir/nodes.js';
import { f32T, isF64, type ShaderType } from '../../../core/ir/types.js';

export const F32_EXACT_INTEGER = 2 ** 24;

const toF32 = (value: Expr): Expr => ({ op: 'call', type: f32T, fn: 'f32', args: [value] });

export function counterValueAs(read: Expr, want: ShaderType, exactInF32: boolean): Expr {
  if (!isF64(want)) return toF32(read);
  return { op: 'call', type: want, fn: 'f64', args: [exactInF32 ? toF32(read) : read] };
}
