// Implements: Rule 7.5 (docs/language-design.md; traced in reqs/).
import type { FuncDecl, Stmt } from '../../../core/ir/nodes.js';
import { eachStmtExpr } from '../../../core/ir/visit.js';
import { namesCallsWrite } from '../../../core/passes/name-writes.js';
import { eachBoundRead } from './counted-for.js';

type Counted = NonNullable<(Stmt & { s: 'for' })['counted']>;

export function uncountBoundsCallsWrite(f: FuncDecl): void {
  const walk = (st: Stmt): void => {
    if (st.s === 'for' && st.counted !== undefined) {
      const counter = st.counted.name;
      const written = namesCallsWrite(st.body);
      eachBoundRead(st.cond, (x) => {
        if ((x.op === 'varref' || x.op === 'param') && x.name !== counter && written.has(x.name))
          delete (st as { counted?: Counted }).counted;
      });
    }
    eachStmtExpr(st, () => undefined, walk);
  };
  f.body.forEach(walk);
}
