// Implements: Rule 3.2 (docs/language-design.md; traced in reqs/).
import type { Expr, FuncDecl, Stmt } from '../../../core/ir/nodes.js';
import { eachExpr, eachStmtExpr } from '../../../core/ir/visit.js';
import { KERNEL_LOOPS } from './array-methods/loop-limits.js';

const MODULE_NAMES: ReadonlySet<Expr['op']> = new Set(['varref', 'externref', 'overrideref']);

export function readsHiddenName(callback: FuncDecl, hiding: ReadonlySet<string>): boolean {
  const seen = new Set<FuncDecl>();
  const waiting = [callback];
  for (let f = waiting.pop(); f !== undefined; f = waiting.pop()) {
    if (seen.has(f)) continue;
    seen.add(f);
    const own = new Set(f.params.map((p) => p.name));
    const read = new Set<string>();
    const stmt = (s: Stmt): void => {
      if (s.s === 'let' || s.s === 'var') own.add(s.name);
      eachStmtExpr(
        s,
        (root) =>
          eachExpr(root, (e) => {
            if (MODULE_NAMES.has(e.op) && 'name' in e && hiding.has(e.name)) read.add(e.name);
            if (e.op === 'call' && e.declRef !== undefined && KERNEL_LOOPS.has(e.declRef))
              waiting.push(e.declRef);
          }),
        stmt,
      );
    };
    f.body.forEach(stmt);
    if ([...read].some((name) => !own.has(name))) return true;
  }
  return false;
}
