import type { Expr, ModuleDecl, Stmt } from '../../../core/ir/nodes.js';
import { eachStmtExpr } from '../../../core/ir/visit.js';

const mayBeAnObject = (e: Expr): boolean =>
  e.op === 'param' || e.op === 'varref' || e.op === 'select' || e.op === 'call';

export function keptTypes({ funcs, vars = [] }: ModuleDecl): ReadonlySet<string> {
  const variables = new Set(vars.map((v) => v.name));
  const kept = new Set<string>();
  const visit = (s: Stmt): void => {
    if (s.s === 'assign' && s.expr.type.kind === 'struct' && mayBeAnObject(s.expr)) {
      const isOutside = s.target.op !== 'varref' || variables.has(s.target.name);
      if (isOutside) kept.add(s.expr.type.name);
    }
    eachStmtExpr(s, () => undefined, visit);
  };
  for (const f of funcs) f.body.forEach(visit);
  return kept;
}
