import type { Expr, FuncDecl, Stmt } from '../ir/nodes.js';
import type { ShaderType } from '../ir/types.js';
import { eachExpr, eachStmtExpr } from '../ir/visit.js';
import { holdsHandle, isHandle } from './caller-memory.js';

const isName = (e: Expr): boolean => e.op === 'varref' || e.op === 'param' || e.op === 'constref';

export function keepsHandle(f: FuncDecl, holders: ReadonlySet<string>): boolean {
  const holds = (t: ShaderType): boolean => holdsHandle(t, holders);
  let found =
    holds(f.ret) ||
    f.params.some((p) => holds(p.type) && !(isHandle(p.type) && p.mode !== 'inout'));
  const visit = (s: Stmt): void => {
    if (s.s === 'let') found ||= holds(s.expr.type);
    if (s.s === 'var') found ||= holds(s.type);
    eachStmtExpr(
      s,
      (e) =>
        eachExpr(e, (x) => {
          found ||= !isName(x) && holds(x.type);
        }),
      visit,
    );
  };
  f.body.forEach(visit);
  return found;
}
