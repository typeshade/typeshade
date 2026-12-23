import type { Expr } from '../../../core/ir/nodes.js';
import type { ShaderType } from '../../../core/ir/types.js';
import { mapChildren } from '../../../core/ir/visit.js';
import type { LoweringScope } from '../context.js';
import { logicalTypeKey as typeKey } from '../optional.js';
import { writtenValueOf } from '../typed-float-lit.js';
import { emittedNumber, oneNumber, type OneNumber } from './float-exact.js';
import { foldConstNumber } from './fold-const.js';
import { castOf } from '../../../core/ir/cast-of.js';

function withRoundedConversions(e: Expr, scope: LoweringScope): Expr {
  if (e.op === 'lit' && typeof e.value === 'number') {
    return { ...e, value: writtenValueOf(e, e.value) };
  }
  if (e.op === 'constref' || e.op === 'varref') {
    const written = scope.resolveIr(e.name)?.oneNumber?.written;
    return written === undefined ? e : { op: 'lit', type: e.type, value: written };
  }
  const over = mapChildren(e, (c) => withRoundedConversions(c, scope));
  const isConversion = over.op === 'call' && castOf(over) === 'f32' && over.args.length === 1;
  if (!isConversion || typeKey(over.type) !== 'f32') return over;
  const value = foldConstNumber(over.args[0]!, scope);
  return value === undefined ? over : { op: 'lit', type: over.type, value: Math.fround(value) };
}

export function moduleNumber(
  init: Expr,
  type: ShaderType,
  literal: number | undefined,
  scope: LoweringScope,
): OneNumber | undefined {
  if (literal === undefined) return oneNumber(init, scope);
  const written = foldConstNumber(withRoundedConversions(init, scope), scope);
  return { ...emittedNumber(type, literal), ...(written === undefined ? {} : { written }) };
}
