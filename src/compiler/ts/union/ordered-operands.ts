import type { Expr } from '../../../core/ir/nodes.js';
import { mapChildren } from '../../../core/ir/visit.js';
import type { LoweringScope } from '../context.js';
import { runningFirst } from '../sequence/moved.js';

const isFixed = (e: Expr): boolean =>
  e.op === 'lit' || e.op === 'constref' || e.op === 'overrideref';

export function afterOperands(result: Expr, operands: readonly Expr[], scope: LoweringScope): Expr {
  if (!operands.some((o) => scope.runsCode(o))) return result;
  const temps = new Map<Expr, Expr>();
  for (const operand of operands)
    if (!isFixed(operand)) temps.set(operand, scope.hoistOperand('_opt', operand));
  const replace = (e: Expr): Expr => temps.get(e) ?? mapChildren(e, replace);
  return runningFirst(replace(result), [...temps.values()]);
}

export type Written = number | Expr;

function inDeclaredOrder(order: readonly Written[]): boolean {
  let last = -1;
  for (const k of order) {
    if (typeof k !== 'number' || k < last) return false;
    last = k;
  }
  return true;
}

export function constructInOrder(
  made: Extract<Expr, { op: 'construct' }>,
  order: readonly Written[],
  scope: LoweringScope,
): Expr {
  if (!scope.canHoist() || inDeclaredOrder(order)) return made;
  return afterOperands(
    made,
    order.map((k) => (typeof k === 'number' ? made.args[k]! : k)),
    scope,
  );
}
