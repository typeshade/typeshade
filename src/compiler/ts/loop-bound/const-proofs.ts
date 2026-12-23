import type { Expr } from '../../../core/ir/nodes.js';
import type { LoweringScope } from '../context.js';
import { shiftAmountOutOfRange } from '../shift-amount.js';
import { intElemOf, wrapInt } from '../../../core/passes/opt/expr-utils.js';
import { foldConstNumber } from './fold-const.js';
import { isF32Valued, foldConstComponents } from './const-components.js';

export function constShiftAmountOutOfRange(amount: Expr, scope: LoweringScope): number | undefined {
  if (amount.type.kind !== 'vec') {
    const n = foldConstNumber(amount, scope);
    return n !== undefined && shiftAmountOutOfRange(n) ? n : undefined;
  }
  const parts = foldConstComponents(amount, scope);
  if (parts === undefined || !parts.every((v) => Number.isInteger(v))) return undefined;
  const int = intElemOf(amount.type);
  return parts.map((v) => (int === undefined ? v : wrapInt(v, int))).find(shiftAmountOutOfRange);
}

function localVectorValue(e: Expr, scope: LoweringScope): Expr {
  const b = e.op === 'varref' ? scope.resolveIr(e.name) : undefined;
  return b !== undefined && b.kind === 'local' && !b.mutable && b.valueExpr !== undefined
    ? localVectorValue(b.valueExpr, scope)
    : e;
}

export function constantExponentOfRunTimeBase(
  base: Expr,
  exponent: Expr,
  scope: LoweringScope,
): number | undefined {
  const fold = (e: Expr): number[] | undefined =>
    foldConstComponents(localVectorValue(e, scope), scope, undefined, undefined, Math.fround);
  const lanes = fold(base) === undefined ? fold(exponent) : undefined;
  return lanes?.every((v) => v === lanes[0]) ? lanes[0] : undefined;
}

export function crossedClampBounds(
  low: Expr,
  high: Expr,
  scope: LoweringScope,
): { readonly index: number; readonly low: number; readonly high: number } | undefined {
  const [lowValue, highValue] = [localVectorValue(low, scope), localVectorValue(high, scope)];
  const lo = foldConstComponents(lowValue, scope);
  const hi = foldConstComponents(highValue, scope);
  if (lo === undefined || hi === undefined || lo.length !== hi.length) return undefined;
  const int = intElemOf(low.type);
  if (int !== undefined) {
    if (![...lo, ...hi].every((v) => Number.isInteger(v))) return undefined;
    const index = lo.findIndex((v, i) => wrapInt(v, int) > wrapInt(hi[i]!, int));
    return index < 0
      ? undefined
      : { index, low: wrapInt(lo[index]!, int), high: wrapInt(hi[index]!, int) };
  }
  if (!isF32Valued(low.type)) return undefined;
  const loSteps = foldConstComponents(lowValue, scope, undefined, undefined, Math.fround);
  const hiSteps = foldConstComponents(highValue, scope, undefined, undefined, Math.fround);
  if (loSteps === undefined || hiSteps === undefined) return undefined;
  const index = lo.findIndex(
    (v, i) => Math.fround(v) > Math.fround(hi[i]!) && loSteps[i]! > hiSteps[i]!,
  );
  return index < 0 ? undefined : { index, low: lo[index]!, high: hi[index]! };
}
