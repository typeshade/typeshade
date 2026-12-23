import type { Expr } from '../../../core/ir/nodes.js';
import type { LoweringScope } from '../context.js';
import { foldConstComponents } from '../loop-bound/const-components.js';
import { foldDoubles } from '../module-const-f64.js';
import { isFoldableConstExpr } from '../module-names.js';

export function constantInitializer(init: Expr, scope: LoweringScope): Expr | undefined {
  const constant =
    (init.op === 'lit' && typeof init.value === 'boolean') ||
    foldConstComponents(init, scope) !== undefined ||
    isFoldableConstExpr(init, scope);
  return constant ? foldDoubles(init, scope) : undefined;
}
