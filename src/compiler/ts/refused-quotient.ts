import type { Expr } from '../../core/ir/nodes.js';
import { isIntegerQuotient, pendingKindlessRefusal } from './lit-coerce.js';

export function readsRefusedQuotient(expr: Expr): boolean {
  if (isIntegerQuotient(expr) || pendingKindlessRefusal(expr) === 'quotient') return true;
  if (expr.op === 'unop') return readsRefusedQuotient(expr.a);
  if (expr.op === 'binop') return readsRefusedQuotient(expr.a) || readsRefusedQuotient(expr.b);
  return (
    expr.op === 'select' &&
    (readsRefusedQuotient(expr.ifTrue) || readsRefusedQuotient(expr.ifFalse))
  );
}
