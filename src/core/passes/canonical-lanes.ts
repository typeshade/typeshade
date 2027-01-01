import { isCanonicalLane } from '../ir/lanes.js';
import type { Expr, ModuleDecl } from '../ir/nodes.js';
import { eachExpr, eachStmtExpr } from '../ir/visit.js';
import { mapModuleExprs } from './opt/ir-transform.js';

export function canonicalLanes(m: ModuleDecl): ModuleDecl {
  let isCanonical = true;
  const read = (root: Expr | undefined): void => {
    if (root !== undefined) eachExpr(root, (e) => void (isCanonical &&= isCanonicalLane(e)));
  };
  for (const c of m.consts) read(c.valueExpr);
  for (const v of m.vars ?? []) read(v.init);
  for (const f of m.funcs) for (const s of f.body) eachStmtExpr(s, read);
  if (isCanonical) return m;
  return mapModuleExprs(m, (e) => e);
}
