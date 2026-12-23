import type { Expr } from '../../core/ir/nodes.js';
import type { ShaderType } from '../../core/ir/types.js';

export type LengthScalar = 'i32' | 'u32' | 'f32';

type LengthAs = (scalar: LengthScalar) => Expr;

const lengths = new WeakMap<Expr, LengthAs>();

export function lengthRead(as: LengthAs): Expr {
  const read = as('i32');
  lengths.set(read, as);
  return read;
}

export function retargetLength(expr: Expr, target: ShaderType): Expr {
  const as = lengths.get(expr);
  return as !== undefined &&
    target.kind === 'scalar' &&
    (target.scalar === 'u32' || target.scalar === 'f32')
    ? as(target.scalar)
    : expr;
}
