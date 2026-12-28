import type { Expr } from '../../../core/ir/nodes.js';
import type { LoweringScope } from '../context.js';
import { foldConstComponents } from '../loop-bound/const-components.js';
import { foldDoubles } from '../module-const-f64.js';
import { isFoldableConstExpr } from '../module-names.js';

const isConstant = (init: Expr, scope: LoweringScope): boolean =>
  (init.op === 'lit' && typeof init.value === 'boolean') ||
  foldConstComponents(init, scope) !== undefined ||
  isFoldableConstExpr(init, scope);

export function constantInitializer(init: Expr, scope: LoweringScope): Expr | undefined {
  const folded = foldDoubles(init, scope);
  return folded !== undefined && isConstant(folded, scope) ? folded : undefined;
}
