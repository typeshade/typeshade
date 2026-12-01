import type { Stmt } from '../../core/ir/nodes.js';
import { eachExpr, eachStmtExpr } from '../../core/ir/visit.js';

export function calleeNamesOf(body: readonly Stmt[]): Set<string> {
  const names = new Set<string>();
  const walkStmt = (s: Stmt): void => {
    eachStmtExpr(
      s,
      (e) => {
        eachExpr(e, (x) => {
          if (x.op === 'call') names.add(x.fn);
        });
      },
      walkStmt,
    );
  };
  for (const s of body) walkStmt(s);
  return names;
}
