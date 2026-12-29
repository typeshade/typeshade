import type { Expr } from '../../../core/ir/nodes.js';
import { mapChildren } from '../../../core/ir/visit.js';
import type { LoweringScope } from '../context.js';
import type { MovedFrom } from '../context/standing-moves.js';
import { runningFirst } from '../sequence/moved.js';
import { isFixed, mustRunOnce } from '../sequence/runs-once.js';

interface Operand {
  readonly node: MovedFrom;
  readonly value: Expr;
}

export function afterOperands(
  result: Expr,
  operands: readonly Operand[],
  scope: LoweringScope,
): Expr {
  if (!operands.some((o) => scope.runsCode(o.value))) return result;
  return afterChosen(
    result,
    operands.filter((o) => !isFixed(o.value)),
    scope,
  );
}

export function beforeChoice(
  choice: Expr,
  operands: readonly Operand[],
  scope: LoweringScope,
): Expr {
  const all = operands.some((o) => scope.runsCode(o.value));
  return afterChosen(
    choice,
    operands.filter((o) => (all && !isFixed(o.value)) || mustRunOnce(o.value, scope)),
    scope,
  );
}

function afterChosen(result: Expr, operands: readonly Operand[], scope: LoweringScope): Expr {
  if (operands.length === 0) return result;
  const temps = new Map<Expr, Expr>();
  for (const { value: operand, node: from } of operands)
    temps.set(operand, scope.hoistOperand('_opt', operand, from));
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
