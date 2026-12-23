// Implements: Rule 7.5 (docs/language-design.md; traced in reqs/).
import type { FuncDecl, ModuleDecl, Stmt } from '../../../core/ir/nodes.js';
import { eachStmtExpr } from '../../../core/ir/visit.js';
import { calleeWritesOf, fnWrites, type FnWrites } from '../../../core/passes/effects.js';
import { eachBoundRead } from './counted-for.js';

type For = Stmt & { s: 'for' };
type Uncounted = { counted?: For['counted'] };

export function uncountBoundsCallsWrite(
  funcs: readonly FuncDecl[],
  { bindings, vars }: Pick<ModuleDecl, 'bindings' | 'vars'>,
): void {
  let known: FnWrites | undefined;
  const writes = (): FnWrites =>
    (known ??= fnWrites({ structs: [], consts: [], bindings, vars: vars ?? [], funcs }));
  const writtenBy = (loop: For): Set<string> => {
    const names = new Set<string>();
    const walk = (st: Stmt): void => {
      calleeWritesOf(st, writes(), names);
      eachStmtExpr(st, () => undefined, walk);
    };
    [...loop.body, { s: 'call', expr: loop.cond } as Stmt].forEach(walk);
    return names;
  };
  const inner = (st: Stmt): void => eachStmtExpr(st, () => undefined, visit);
  const visit = (st: Stmt): void => {
    if (st.s === 'for' && st.counted !== undefined) {
      const counter = st.counted.name;
      const read = new Set<string>();
      eachBoundRead(st.cond, (x) => {
        if (x.op !== 'varref' && x.op !== 'param' && x.op !== 'externref') return;
        if (x.name !== counter) read.add(x.name);
      });
      if (read.size === 0) return inner(st);
      const written = writtenBy(st);
      if ([...read].some((name) => written.has(name))) delete (st as Uncounted).counted;
    }
    inner(st);
  };
  for (const f of funcs) f.body.forEach(visit);
}
