// Implements: Rule 7.4 (docs/language-design.md; traced in reqs/).
import type { Expr } from '../../../core/ir/nodes.js';
import { i32T, u32T } from '../../../core/ir/types.js';
import type { LoweringScope } from '../context.js';
import { retractKindlessRefusal } from '../lit-coerce.js';
import { shiftAmountOutOfRange } from '../shift-amount.js';
import { intElemOf, wrapInt } from '../../../core/passes/opt/expr-utils.js';
import { foldConstNumber } from './fold-const.js';
import { foldConstComponents } from './const-components.js';

const SHIFT_MASK = 31;

export function foldShiftAmount(amount: Expr, scope: LoweringScope): Expr {
  if (amount.type.kind !== 'vec') {
    const n = foldConstNumber(amount, scope);
    if (n === undefined || !Number.isInteger(n) || !shiftAmountOutOfRange(n)) return amount;
    retractKindlessRefusal(amount);
    return { op: 'lit', type: amount.type, value: n & SHIFT_MASK };
  }
  const int = intElemOf(amount.type);
  const parts = int === undefined ? undefined : foldConstComponents(amount, scope);
  if (int === undefined || parts === undefined || !parts.every((v) => Number.isInteger(v))) {
    return amount;
  }
  const wrapped = parts.map((v) => wrapInt(v, int));
  if (!wrapped.some(shiftAmountOutOfRange)) return amount;
  const elem = int === 'u32' ? u32T : i32T;
  return {
    op: 'construct',
    type: amount.type,
    args: wrapped.map((v): Expr => ({ op: 'lit', type: elem, value: v & SHIFT_MASK })),
  };
}
