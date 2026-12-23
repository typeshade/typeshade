import type { Expr, Stmt } from '../ir/index.js';
import { eachExpr, eachStmtExpr } from '../ir/visit.js';
import { hostCallCount, reachesHost, type FnWrites } from '../passes/effects.js';

export const isHostRead = (e: Expr, writes: FnWrites): boolean =>
  e.op === 'externref' || (e.op === 'call' && e.type.kind !== 'void' && reachesHost(e.fn, writes));

export function holdsHostStructArg(s: Stmt, writes: FnWrites): boolean {
  let found = false;
  eachStmtExpr(
    s,
    (e) => {
      eachExpr(e, (x) => {
        if (x.op === 'construct' && x.type.kind === 'struct')
          found ||= x.args.some((a) => hostCallCount(a, writes) > 0);
      });
    },
    () => {},
  );
  return found;
}
