import type { Expr } from '../../../core/ir/nodes.js';
import { f32T, f64T, isF64, type ShaderType } from '../../../core/ir/types.js';

export const F32_EXACT_INTEGER = 2 ** 24;

interface CounterRead {
  readonly read: Expr;
  readonly exactInF32: boolean;
}

const READ_AS_F32 = new WeakMap<Expr, CounterRead>();

const toF32 = (value: Expr): Expr => ({ op: 'call', type: f32T, fn: 'f32', args: [value] });

export function counterValueAs(read: Expr, want: ShaderType, exactInF32: boolean): Expr {
  const value = toF32(read);
  if (isF64(want)) return { op: 'call', type: want, fn: 'f64', args: [exactInF32 ? value : read] };
  READ_AS_F32.set(value, { read, exactInF32 });
  return value;
}

export function counterAsDouble(value: Expr): Expr | undefined {
  const counter = READ_AS_F32.get(value);
  return counter && counterValueAs(counter.read, f64T, counter.exactInF32);
}
