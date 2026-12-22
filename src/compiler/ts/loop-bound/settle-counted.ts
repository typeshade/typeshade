// Implements: Rule 7.5 (docs/language-design.md; traced in reqs/).
import type { Expr, FuncDecl, ModuleDecl, Stmt } from '../../../core/ir/nodes.js';
import { eachExpr, eachStmtExpr } from '../../../core/ir/visit.js';
import { eachOperand } from '../../../core/passes/access.js';
import { callWrites, fnWrites, type FnWrites } from '../../../core/passes/effects.js';

type ForStmt = Stmt & { s: 'for' };

export function eachBoundRead(e: Expr, visit: (e: Expr) => void): void {
  visit(e);
  eachOperand(e, (c, access) => {
    if (access !== 'length') eachBoundRead(c, visit);
  });
}

function boundNames(loop: ForStmt, counter: string): Set<string> {
  const names = new Set<string>();
  eachBoundRead(loop.cond, (x) => {
    if ((x.op === 'varref' || x.op === 'param' || x.op === 'externref') && x.name !== counter)
      names.add(x.name);
  });
  return names;
}

function namesFunctionsWriteIn(body: readonly Stmt[], writes: FnWrites): ReadonlySet<string> {
  const names = new Set<string>();
  const visit = (e: Expr): void =>
    eachExpr(e, (x) => {
      if (x.op === 'call' && writes.has(x.fn))
        for (const name of callWrites(x, writes)) names.add(name);
    });
  for (const st of body) eachStmtExpr(st, visit);
  return names;
}

const moduleOf = (funcs: readonly FuncDecl[]): ModuleDecl => ({
  consts: [],
  structs: [],
  bindings: [],
  funcs,
});

export function openLoopsWhoseBoundACallWrites(funcs: readonly FuncDecl[]): void {
  const writes = fnWrites(moduleOf(funcs));
  const settle = (st: Stmt): void => {
    if (st.s === 'for' && st.counted !== undefined) {
      const written = namesFunctionsWriteIn(st.body, writes);
      const bound = boundNames(st, st.counted.name);
      if ([...bound].some((name) => written.has(name)))
        delete (st as { counted?: ForStmt['counted'] }).counted;
    }
    eachStmtExpr(st, () => {}, settle);
  };
  for (const f of funcs) f.body.forEach(settle);
}
