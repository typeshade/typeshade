import type { Expr, Stmt } from '../../../core/ir/nodes.js';
import { eachExpr, eachStmtExpr } from '../../../core/ir/visit.js';
import type { FnWrites } from '../../../core/passes/effects.js';
import { mayRunEarly } from '../../../core/passes/host-calls.js';

const armsOf = (e: Expr): readonly Expr[] =>
  e.op === 'select'
    ? [e.ifTrue, e.ifFalse]
    : e.op === 'matchExpr'
      ? [...e.cases.map(([, v]) => v), e.default]
      : [];

export function choosesLateCall(update: Stmt, writes: FnWrites): boolean {
  let found = false;
  eachStmtExpr(update, (e) =>
    eachExpr(e, (x) => {
      found ||= armsOf(x).some((arm) => !mayRunEarly(arm, writes));
    }),
  );
  return found;
}

export function holdsLateStep(s: Stmt, writes: FnWrites): boolean {
  if (s.s === 'for' && choosesLateCall(s.update, writes)) return true;
  let found = false;
  eachStmtExpr(
    s,
    () => {},
    (inner) => {
      found ||= holdsLateStep(inner, writes);
    },
  );
  return found;
}
