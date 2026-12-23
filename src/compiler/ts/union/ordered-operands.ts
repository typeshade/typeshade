import type { Expr } from '../../../core/ir/nodes.js';
import { mapChildren } from '../../../core/ir/visit.js';
import type { LoweringScope } from '../context.js';
import type { MovedFrom } from '../context/standing-moves.js';
import { runningFirst } from '../sequence/moved.js';

const isFixed = (e: Expr): boolean =>
  e.op === 'lit' || e.op === 'constref' || e.op === 'overrideref';

export function afterOperands(
  result: Expr,
  operands: readonly { readonly node: MovedFrom; readonly value: Expr }[],
  scope: LoweringScope,
): Expr {
  if (!operands.some((o) => scope.runsCode(o.value))) return result;
  const temps = new Map<Expr, Expr>();
  for (const { value: operand, node: from } of operands)
    if (!isFixed(operand)) temps.set(operand, scope.hoistOperand('_opt', operand, from));
  const replace = (e: Expr): Expr => temps.get(e) ?? mapChildren(e, replace);
  return runningFirst(replace(result), [...temps.values()]);
}

export function constructInOrder(
  made: Extract<Expr, { op: 'construct' }>,
  order: readonly { readonly at: number; readonly from: MovedFrom | undefined }[],
  scope: LoweringScope,
): Expr {
  if (!scope.canHoist() || order.every((o, i) => i === 0 || order[i - 1]!.at < o.at)) return made;
  return afterOperands(
    made,
    order.map(({ at, from }) => ({ node: from ?? made.args[at]!, value: made.args[at]! })),
    scope,
  );
}
