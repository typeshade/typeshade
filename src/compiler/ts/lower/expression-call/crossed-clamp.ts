import type { Expr } from '../../../../core/ir/nodes.js';

export function crossedClampAsMinMax(call: Expr & { op: 'call' }): Expr {
  const [value, low, high] = call.args as [Expr, Expr, Expr];
  const floor: Expr = { op: 'call', type: call.type, fn: 'max', args: [value, low] };
  return { op: 'call', type: call.type, fn: 'min', args: [floor, high] };
}
