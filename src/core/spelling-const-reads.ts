import type { Expr, FuncDecl } from './ir/index.js';
import { eachExpr, eachStmtExpr } from './ir/visit.js';

export function namesReadBy(
  op: 'constref' | 'overrideref',
  f: FuncDecl,
  byName: ReadonlyMap<string, FuncDecl>,
): Set<string> {
  const names = new Set<string>();
  const seen = new Set<FuncDecl>();
  const walk = (g: FuncDecl): void => {
    if (seen.has(g)) return;
    seen.add(g);
    const visit = (e: Expr): void => {
      if (e.op === op) names.add(e.name);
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
