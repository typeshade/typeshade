import type { Expr, FuncDecl, Stmt } from '../../../core/ir/nodes.js';
import { eachExpr, eachStmtExpr } from '../../../core/ir/visit.js';
import { initializerSiteOf, superCopyOf } from '../lower/class-methods/construction-marks.js';
import type { CollectedStruct } from '../struct-model.js';

const assigned = new WeakMap<CollectedStruct, ReadonlySet<string>>();

export const fieldsAssignedWhileBuilt = (cls: CollectedStruct): ReadonlySet<string> | undefined =>
  assigned.get(cls);

export function noteAssignedFields(
  cls: CollectedStruct,
  constructor: FuncDecl,
  byName: ReadonlyMap<string, FuncDecl>,
): void {
  const fields = new Set<string>();
  const reached = new Set([constructor]);
  for (const f of reached) {
    const see = (e: Expr): void =>
      eachExpr(e, (x) => {
        const callee = x.op === 'call' ? byName.get(x.fn) : undefined;
        if (callee !== undefined) reached.add(callee);
      });
    const visit = (s: Stmt): void => {
      const target = s.s === 'assign' || s.s === 'assignOp' ? s.target : undefined;
      const isCopy =
        f.span === undefined ||
        (target && (superCopyOf(target) ?? initializerSiteOf(target))) !== undefined;
      if (target?.op === 'member' && !isCopy) fields.add(target.field);
      eachStmtExpr(s, see, visit);
    };
    f.body.forEach(visit);
  }
  assigned.set(cls, fields);
}
