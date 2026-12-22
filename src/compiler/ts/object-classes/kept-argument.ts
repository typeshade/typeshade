import type { Expr, FuncDecl, Stmt } from '../../../core/ir/nodes.js';
import type { ShaderType } from '../../../core/ir/types.js';
import { eachExpr, eachStmtExpr } from '../../../core/ir/visit.js';
import { ownStorage, placeOf } from './written-while-held.js';

export function keepsAnArgument(
  start: string,
  funcs: ReadonlyMap<string, FuncDecl>,
  canHold: (type: ShaderType) => boolean,
): boolean {
  const seen = new Set<string>();
  const queue = [start];
  let keeps = false;
  for (let name = queue.pop(); name !== undefined; name = queue.pop()) {
    const f = funcs.get(name);
    if (f === undefined || seen.has(name)) continue;
    seen.add(name);
    const own = ownStorage(f);
    const visit = (e: Expr): void => void (e.op === 'call' && queue.push(e.fn));
    const walk = (s: Stmt): void => {
      const root = s.s === 'assign' ? placeOf(s.target).root : undefined;
      if (s.s === 'assign' && canHold(s.expr.type) && (root === undefined || !own.has(root)))
        keeps = true;
      eachStmtExpr(s, (e) => eachExpr(e, visit), walk);
    };
    f.body.forEach(walk);
  }
  return keeps;
}
