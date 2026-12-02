import type { Expr, ModuleDecl, Stmt } from '../../ir/nodes.js';
import { eachExpr } from '../../ir/visit.js';

export const contains = (e: Expr, target: Expr): boolean => {
  let hit = false;
  eachExpr(e, (x) => {
    if (x === target) hit = true;
  });
  return hit;
};

export function blocksOf(s: Stmt): readonly (readonly Stmt[])[] {
  switch (s.s) {
    case 'if':
      return [...s.arms.map((a) => a.body), ...(s.elseBody ? [s.elseBody] : [])];
    case 'switch':
      return [...s.cases.map((c) => c.body), ...(s.defaultBody ? [s.defaultBody] : [])];
    case 'for':
      return [s.body];
    default:
      return [];
  }
}

export function calledNames(m: ModuleDecl): Set<string> {
  const out = new Set<string>();
  const byName = new Set(m.funcs.map((f) => f.name));
  for (const f of m.funcs) {
    walkExprs(f.body, (e) => {
      if (e.op === 'call' && byName.has(e.fn)) out.add(e.fn);
    });
  }
  return out;
}

export function walkExprs(stmts: readonly Stmt[], visit: (e: Expr) => void): void {
  const stmt = (s: Stmt): void => {
    switch (s.s) {
      case 'let':
        eachExpr(s.expr, visit);
        break;
      case 'var':
        if (s.init) eachExpr(s.init, visit);
        break;
      case 'assign':
      case 'assignOp':
        eachExpr(s.target, visit);
        eachExpr(s.expr, visit);
        break;
      case 'call':
        eachExpr(s.expr, visit);
        break;
      case 'return':
        if (s.expr) eachExpr(s.expr, visit);
        break;
      case 'if':
        for (const a of s.arms) {
          eachExpr(a.cond, visit);
          a.body.forEach(stmt);
        }
        s.elseBody?.forEach(stmt);
        break;
      case 'for':
        stmt(s.init);
        eachExpr(s.cond, visit);
        stmt(s.update);
        s.body.forEach(stmt);
        break;
      case 'switch':
        eachExpr(s.scrut, visit);
        for (const c of s.cases) c.body.forEach(stmt);
        s.defaultBody?.forEach(stmt);
        break;
      default:
        break;
    }
  };
  stmts.forEach(stmt);
}
