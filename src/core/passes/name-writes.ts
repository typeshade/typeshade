import type { Expr, Stmt } from '../ir/nodes.js';
import { eachExpr, eachStmtExpr } from '../ir/visit.js';

const rootOf = (e: Expr): string | undefined => {
  if (e.op === 'member' || e.op === 'index') return rootOf(e.base);
  return e.op === 'varref' || e.op === 'param' ? e.name : undefined;
};

function givenToWrite(x: Expr, name: string): boolean {
  if (x.op !== 'call') return false;
  const params = x.declRef?.params ?? [];
  return x.args.some((a, i) => params[i]?.mode === 'inout' && rootOf(a) === name);
}

export function writesName(body: readonly Stmt[], name: string): boolean {
  let found = false;
  const walk = (s: Stmt): void => {
    if ((s.s === 'assign' || s.s === 'assignOp') && s.target.op === 'varref')
      found ||= s.target.name === name;
    eachStmtExpr(s, (e) => eachExpr(e, (x) => (found ||= givenToWrite(x, name))), walk);
  };
  body.forEach(walk);
  return found;
}
