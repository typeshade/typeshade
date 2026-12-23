import type { Expr, Stmt } from '../ir/nodes.js';
import { eachExpr, eachStmtExpr } from '../ir/visit.js';

const rootOf = (e: Expr): string | undefined => {
  if (e.op === 'member' || e.op === 'index') return rootOf(e.base);
  return e.op === 'varref' || e.op === 'param' ? e.name : undefined;
};

export function namesCallsWrite(body: readonly Stmt[]): Set<string> {
  const names = new Set<string>();
  const given = (x: Expr): void => {
    if (x.op !== 'call') return;
    const params = x.declRef?.params ?? [];
    x.args.forEach((a, i) => {
      const root = params[i]?.mode === 'inout' ? rootOf(a) : undefined;
      if (root !== undefined) names.add(root);
    });
  };
  const walk = (s: Stmt): void => eachStmtExpr(s, (e) => eachExpr(e, given), walk);
  body.forEach(walk);
  return names;
}

export function writesName(body: readonly Stmt[], name: string): boolean {
  let found = false;
  const walk = (s: Stmt): void => {
    if ((s.s === 'assign' || s.s === 'assignOp') && s.target.op === 'varref')
      found ||= s.target.name === name;
    eachStmtExpr(s, () => undefined, walk);
  };
  body.forEach(walk);
  return found || namesCallsWrite(body).has(name);
}
