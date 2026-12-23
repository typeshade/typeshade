import type { Expr } from '../../../../core/ir/nodes.js';
import { withIntegerExponent } from '../../../../core/ir/written-power.js';
import type { LoweringScope } from '../../context.js';
import { constantExponentOfRunTimeBase } from '../../loop-bound/const-proofs.js';
import { crossedClampAsMinMax } from './crossed-clamp.js';

export function finishBuiltinCall(
  call: Expr & { op: 'call' },
  crossed: boolean,
  scope: LoweringScope,
): Expr {
  if (crossed) return crossedClampAsMinMax(call);
  if (call.fn !== 'pow') return call;
  const [base, exponent] = call.args as [Expr, Expr];
  return withIntegerExponent(call, constantExponentOfRunTimeBase(base, exponent, scope));
}
