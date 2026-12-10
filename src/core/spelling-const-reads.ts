import type { Expr, FuncDecl } from './ir/index.js';
import { eachExpr, eachStmtExpr } from './ir/visit.js';

/** The names of the module constants that `f` reads, and that each function it calls reads, in
 *  the order they are first read. The optimizer may inline a callee into `f`, which then reads what
 *  the callee read. A call by the name of a function of the module is taken for a call of it. */
export function constantsReadBy(f: FuncDecl, byName: ReadonlyMap<string, FuncDecl>): Set<string> {
  const names = new Set<string>();
  const seen = new Set<FuncDecl>();
  const walk = (g: FuncDecl): void => {
    if (seen.has(g)) return;
    seen.add(g);
    const visit = (e: Expr): void => {
      if (e.op === 'constref') names.add(e.name);
      else if (e.op === 'call') {
        const callee = byName.get(e.fn);
        if (callee !== undefined) walk(callee);
      }
    };
    for (const s of g.body) eachStmtExpr(s, (e) => eachExpr(e, visit));
  };
  walk(f);
  return names;
}
