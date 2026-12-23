import type { Expr } from '../../../core/ir/nodes.js';
import type { ShaderType } from '../../../core/ir/types.js';
import { mapChildren } from '../../../core/ir/visit.js';
import type { LoweringScope } from '../context.js';
import { logicalTypeKey as typeKey } from '../optional.js';
import { writtenValueOf } from '../typed-float-lit.js';
import { emittedNumber, type OneNumber } from './float-exact.js';
import { foldConstNumber, foldConstValue } from './fold-const.js';

function withRoundedConversions(e: Expr, scope: LoweringScope): Expr {
  if (e.op === 'lit' && typeof e.value === 'number') {
    return { ...e, value: writtenValueOf(e, e.value) };
  }
  if (e.op === 'constref' || e.op === 'varref') {
    const written = scope.resolveIr(e.name)?.oneNumber?.written;
    return written === undefined ? e : { op: 'lit', type: e.type, value: written };
  }
  const over = mapChildren(e, (c) => withRoundedConversions(c, scope));
  const isConversion = over.op === 'call' && over.fn === 'f32' && over.args.length === 1;
  if (!isConversion || typeKey(over.type) !== 'f32') return over;
  const value = foldConstNumber(over.args[0]!, scope);
  return value === undefined ? over : { op: 'lit', type: over.type, value: Math.fround(value) };
}

const writtenConst = (
  init: Expr,
  type: ShaderType,
  scope: LoweringScope,
): number | boolean | undefined =>
  foldConstValue(withRoundedConversions(init, scope), scope, typeKey(type) === 'f32');

export function foldModuleConst(
  init: Expr,
  type: ShaderType,
  scope: LoweringScope,
): number | boolean | undefined {
  const written = writtenConst(init, type, scope);
  const unrounded = foldConstNumber(init, scope);
  if (typeof written !== 'number' || unrounded === undefined) return written;
  const isSame = typeKey(type) === 'f32' && Math.fround(written) === Math.fround(unrounded);
  return isSame ? unrounded : written;
}

export function moduleNumber(
  init: Expr,
  type: ShaderType,
  value: number,
  scope: LoweringScope,
): OneNumber {
  const written = writtenConst(init, type, scope);
  const emitted = emittedNumber(type, value);
  return typeof written === 'number' ? { held: emitted.held, written } : emitted;
}
