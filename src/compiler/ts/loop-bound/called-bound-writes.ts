// Implements: Rule 7.5 (docs/language-design.md; traced in reqs/).
import type { FuncDecl, Stmt } from '../../../core/ir/nodes.js';
import { eachStmtExpr } from '../../../core/ir/visit.js';
import type { TouchedNames } from '../../../core/passes/touched-names.js';
import { eachBoundRead } from './counted-for.js';

type For = Stmt & { s: 'for' };

export function uncountBoundsCallsWrite(f: FuncDecl, touched: TouchedNames): void {
  const callsWriteBound = (loop: For, counter: string): boolean => {
    const read = new Set<string>();
    eachBoundRead(loop.cond, (x) => touched.readAt(x).forEach((name) => read.add(name)));
    read.delete(counter);
    if (read.size === 0) return false;
    const written = touched.writtenByCalls([...loop.body, { s: 'call', expr: loop.cond } as Stmt]);
    return [...read].some((name) => written.has(name));
  };
  const visit = (st: Stmt): void => {
    if (st.s === 'for' && st.counted !== undefined && callsWriteBound(st, st.counted.name))
      delete (st as { counted?: For['counted'] }).counted;
    eachStmtExpr(st, () => undefined, visit);
  };
  f.body.forEach(visit);
}
