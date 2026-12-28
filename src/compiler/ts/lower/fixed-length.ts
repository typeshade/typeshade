import type { Expr } from '../../../core/ir/nodes.js';
import { f32T, i32T, typeKey, u32T, type ShaderType } from '../../../core/ir/types.js';
import type { LoweringScope } from '../context.js';
import { lengthRead, type LengthScalar } from '../length-read.js';
import { lowerScalarCast } from '../numeric.js';
import { authorTypeText } from '../written-context.js';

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

function partsThatRun(object: Expr, scope: LoweringScope): readonly Expr[] {
  if (!scope.runsCode(object)) return [];
  if (object.op === 'member') return partsThatRun(object.base, scope);
  if (object.op !== 'index') return [object];
  return [object.base, object.idx].flatMap((part) => partsThatRun(part, scope));
}

export function lengthAfter(object: Expr, length: Expr, scope: LoweringScope): Expr {
  const args = partsThatRun(object, scope);
  const built = scope.buildFunction(
    ['length', typeKey(object.type), ...args.map((a) => typeKey(a.type))].join('|'),
    'length_after',
    authorTypeText(object.type),
    [],
    (name) => ({
      name,
      params: args.map(({ type }, i) => ({ name: `a${String(i)}`, type })),
      ret: length.type,
      body: [{ s: 'return', expr: length }],
    }),
  );
  if (built === undefined) throw new Error('the length of an array needs no capture');
  const read: Expr = { op: 'call', type: built.ret, fn: built.name, args, declRef: built };
  return lengthRead((as) => (as === 'i32' ? read : (lowerScalarCast(as, read) as Expr)));
}
