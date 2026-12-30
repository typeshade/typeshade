import type { Expr, FuncDecl, Stmt } from '../core/ir/nodes.js';
import { eachExpr, eachStmtExpr } from '../core/ir/visit.js';
import { collectLocals } from '../core/passes/opt/expr-utils/statements.js';

export function localsReadOutOfScope(f: FuncDecl): readonly string[] {
  const locals = new Set<string>();
  collectLocals(f.body, locals);
  for (const p of f.params) locals.delete(p.name);
  const lost = new Set<string>();
  const run = (body: readonly Stmt[], outer: ReadonlySet<string>): void => {
    const seen = new Set(outer);
    const read = (e: Expr): void =>
      eachExpr(e, (x) => {
        if (x.op === 'varref' && locals.has(x.name) && !seen.has(x.name)) lost.add(x.name);
      });
    for (const s of body) {
      if (s.s === 'for') {
        run([s.init, { s: 'call', expr: s.cond }, ...s.body], seen);
        run([s.init, s.update], seen);
      } else if (s.s === 'if') {
        for (const arm of s.arms) run([{ s: 'call', expr: arm.cond }, ...arm.body], seen);
        run(s.elseBody ?? [], seen);
      } else if (s.s === 'switch') {
        read(s.scrut);
        for (const c of [...s.cases.map((x) => x.body), s.defaultBody ?? []]) run(c, seen);
      } else {
        eachStmtExpr(s, read);
        if (s.s === 'let' || s.s === 'var') seen.add(s.name);
      }
    }
  };
  run(f.body, new Set());
  return [...lost];
}
