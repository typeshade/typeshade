import type { Expr, ModuleDecl } from '../ir/index.js';
import { eachExpr, eachStmtExpr } from '../ir/visit.js';

// Why: a call resolves to the module's own function only by a declRef to a declaration of that
// name, so an intrinsic of the same name that the compiler wrote stays the builtin (Rule 9.5).
export function resolvedOwnFns(lowered: ModuleDecl): ReadonlySet<string> {
  const declared = new Set(lowered.funcs.map((f) => f.name));
  if (declared.size === 0) return declared;
  const resolved = new Set<string>();
  for (const f of lowered.funcs) {
    for (const s of f.body) {
      eachStmtExpr(s, (e: Expr) => {
        eachExpr(e, (x: Expr) => {
          if (x.op === 'call' && x.declRef !== undefined && declared.has(x.fn)) resolved.add(x.fn);
        });
      });
    }
  }
  return resolved;
}
