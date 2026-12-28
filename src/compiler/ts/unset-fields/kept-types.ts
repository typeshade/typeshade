import type { Expr, ModuleDecl, Stmt } from '../../../core/ir/nodes.js';
import { eachStmtExpr } from '../../../core/ir/visit.js';

function eachObjectIn(e: Expr, see: (type: string) => void): void {
  if (e.op === 'construct') e.args.forEach((a) => eachObjectIn(a, see));
  else if (e.op !== 'member' && e.op !== 'index' && e.type.kind === 'struct') see(e.type.name);
}

export function keptTypes({ funcs, vars = [] }: ModuleDecl): ReadonlySet<string> {
  const variables = new Set(vars.map((v) => v.name));
  const kept = new Set<string>();
  const add = (type: string): void => void kept.add(type);
  const visit = (s: Stmt): void => {
    const literal = s.s === 'let' || s.s === 'assign' ? s.expr : s.s === 'var' ? s.init : undefined;
    if (s.s === 'assign' && (s.target.op !== 'varref' || variables.has(s.target.name)))
      eachObjectIn(s.expr, add);
    else if (literal?.op === 'construct') eachObjectIn(literal, add);
    eachStmtExpr(s, () => undefined, visit);
  };
  for (const f of funcs) f.body.forEach(visit);
  return kept;
}
