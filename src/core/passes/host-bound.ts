import type { Expr, FuncDecl, ModuleDecl, Stmt } from '../ir/index.js';
import { eachExpr, eachStmtExpr } from '../ir/visit.js';
import { hostWrites } from './effects/host-state.js';
import { hostCallCount, reachesHost } from './host-calls.js';

export function hostBound(m: ModuleDecl, f: FuncDecl): boolean {
  const writes = hostWrites(m);
  if (writes === undefined) return false;
  if (reachesHost(f.name, writes)) return true;
  let bound = false;
  const visit = (s: Stmt): void => {
    const own: Expr[] = [];
    eachStmtExpr(
      s,
      (e) => own.push(e),
      () => {},
    );
    let calls = false;
    for (const e of own)
      eachExpr(e, (x) => {
        if (x.op === 'call' && x.fn === f.name) calls = true;
      });
    if (calls && own.some((e) => hostCallCount(e, writes) > 0)) bound = true;
    eachStmtExpr(s, () => {}, visit);
  };
  for (const g of m.funcs) g.body.forEach(visit);
  return bound;
}
