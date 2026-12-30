import type { Expr } from '../../../core/ir/nodes.js';
import { runsAllThree } from '../sequence/ordered-select.js';

export function choiceOf(
  e: Expr,
): { readonly first: Expr; readonly arms: readonly Expr[] } | undefined {
  if (e.op === 'select' && !runsAllThree(e)) return { first: e.cond, arms: [e.ifTrue, e.ifFalse] };
  if (e.op === 'logical') return { first: e.a, arms: [e.b] };
  if (e.op === 'matchExpr')
    return { first: e.scrutinee, arms: [...e.cases.map(([, value]) => value), e.default] };
  return undefined;
}
