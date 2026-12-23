import type { Expr } from '../ir/nodes.js';
import { eachExpr } from '../ir/visit.js';
import { mapExpr } from './opt/ir-transform.js';

const constantLiterals = new WeakSet<Expr>();

export function asModuleConstant(e: Expr): Expr {
  return mapExpr(e, (x) => {
    if (x.op !== 'lit') return x;
    const own = { ...x };
    constantLiterals.add(own);
    return own;
  });
}

export function comesFromModuleConstant(e: Expr): boolean {
  let found = false;
  eachExpr(e, (x) => {
    found ||= constantLiterals.has(x);
  });
  return found;
}
