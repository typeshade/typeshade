import type { Stmt } from '../ir/index.js';
import { eachStmtExpr } from '../ir/visit.js';

export function returnsNothing(body: readonly Stmt[]): boolean {
  let found = false;
  const walk = (s: Stmt): void => {
    if (s.s === 'discard' || (s.s === 'return' && s.expr === undefined)) found = true;
    eachStmtExpr(s, () => undefined, walk);
  };
  body.forEach(walk);
  return found;
}

export function alwaysReturns(body: readonly Stmt[]): boolean {
  for (const s of body) {
    if (s.s === 'return' || s.s === 'discard') return true;
    if (s.s === 'break' || s.s === 'continue') return false;
    if (
      s.s === 'if' &&
      s.elseBody !== undefined &&
      s.arms.every((arm) => alwaysReturns(arm.body)) &&
      alwaysReturns(s.elseBody)
    )
      return true;
    if (
      s.s === 'switch' &&
      s.defaultBody !== undefined &&
      s.cases.every((c) => alwaysReturns(c.body)) &&
      alwaysReturns(s.defaultBody)
    )
      return true;
  }
  return false;
}
