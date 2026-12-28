import type { Expr } from '../../../core/ir/nodes.js';
import { mapChildren } from '../../../core/ir/visit.js';
import type { LoweringScope } from '../context.js';
import type { MovedFrom } from '../context/standing-moves.js';
import { runningFirst } from '../sequence/moved.js';

const isFixed = (e: Expr): boolean =>
  e.op === 'lit' || e.op === 'constref' || e.op === 'overrideref';

export function afterOperands(
  result: Expr,
  operands: readonly {
    readonly node: MovedFrom;
    readonly value: Expr;
    readonly moved?: boolean;
  }[],
  scope: LoweringScope,
): Expr {
  if (!operands.some((o) => scope.runsCode(o.value))) return result;
  const temps = new Map<Expr, Expr>();
  for (const { value: operand, node: from, moved } of operands)
    if (!isFixed(operand))
      temps.set(operand, moved ? operand : scope.hoistOperand('_opt', operand, from));
  const replace = (e: Expr): Expr => temps.get(e) ?? mapChildren(e, replace);
  return runningFirst(replace(result), [...temps.values()]);
}

export interface Written {
  readonly value: number | Expr;
  readonly from: MovedFrom | undefined;
}

function inDeclaredOrder(order: readonly Written[]): boolean {
  let last = -1;
  for (const { value } of order) {
    if (typeof value !== 'number' || value < last) return false;
    last = value;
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
    order.map(({ value: written, from }) => {
      const value = typeof written === 'number' ? made.args[written]! : written;
      return { node: from ?? value, value };
    }),
    scope,
  );
}
