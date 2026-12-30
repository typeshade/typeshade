// Implements: Rule 3.2 (docs/language-design.md; traced in reqs/).
import type { Expr, FuncDecl, Stmt } from '../ir/nodes.js';
import { mapChildren, mapStmtExpr } from '../ir/visit.js';

export function mapFreeRefs(f: FuncDecl, rewrite: (e: Expr & { op: 'varref' }) => Expr): FuncDecl {
  const expr = (e: Expr, shadowed: ReadonlySet<string>): Expr => {
    const out = e.op === 'varref' && !shadowed.has(e.name) ? rewrite(e) : e;
    return out !== e ? out : mapChildren(e, (c) => expr(c, shadowed));
  };
  const body = (statements: readonly Stmt[], outer: ReadonlySet<string>): Stmt[] => {
    const scope = new Set(outer);
    return statements.map((s) => {
      const out = statement(s, scope);
      if (s.s === 'let' || s.s === 'var') scope.add(s.name);
      return out;
    });
  };
  const statement = (s: Stmt, scope: ReadonlySet<string>): Stmt => {
    if (s.s === 'if')
      return {
        ...s,
        arms: s.arms.map((a) => ({ cond: expr(a.cond, scope), body: body(a.body, scope) })),
        ...(s.elseBody === undefined ? {} : { elseBody: body(s.elseBody, scope) }),
      };
    if (s.s === 'switch')
      return {
        ...s,
        scrut: expr(s.scrut, scope),
        cases: s.cases.map((c) => ({ ...c, body: body(c.body, scope) })),
        ...(s.defaultBody === undefined ? {} : { defaultBody: body(s.defaultBody, scope) }),
      };
    if (s.s === 'for') {
      const loop = new Set(scope);
      if (s.init.s === 'let' || s.init.s === 'var') loop.add(s.init.name);
      return {
        ...s,
        init: statement(s.init, scope),
        cond: expr(s.cond, loop),
        update: statement(s.update, loop),
        body: body(s.body, loop),
      };
    }
    return mapStmtExpr(s, (e) => expr(e, scope));
  };
  return { ...f, body: body(f.body, new Set(f.params.map((p) => p.name))) };
}
