import type { Expr } from '../../../core/ir/nodes.js';
import { f32T, i32T, u32T, type ShaderType } from '../../../core/ir/types.js';
import type { LoweringScope } from '../context.js';
import { lengthRead, type LengthScalar } from '../length-read.js';
import { lowerScalarCast } from '../numeric.js';

const SCALARS = { i32: i32T, u32: u32T, f32: f32T };

type ArrayType = ShaderType & { readonly kind: 'array' };

export function fixedLengthOf(
  type: ArrayType,
  as: LengthScalar,
  scope: LoweringScope,
): Expr | undefined {
  if (type.size === undefined) return undefined;
  if (type.sizeOverride === undefined) {
    return { op: 'lit', type: SCALARS[as], value: type.size };
  }
  const size = scope.resolveModuleValue(type.sizeOverride);
  if (size?.kind !== 'override' || size.type.kind !== 'scalar') {
    throw new Error(`the size "${type.sizeOverride}" of an array names no override`);
  }
  const read: Expr = { op: 'overrideref', type: size.type, name: size.name };
  return size.type.scalar === as ? read : (lowerScalarCast(as, read) as Expr);
}

export function readFixedLength(type: ArrayType, scope: LoweringScope): Expr | undefined {
  return type.sizeOverride === undefined
    ? fixedLengthOf(type, 'i32', scope)
    : lengthRead((as) => fixedLengthOf(type, as, scope)!);
}
