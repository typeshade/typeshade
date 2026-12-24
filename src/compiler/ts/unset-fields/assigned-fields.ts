import type { Expr, FuncDecl, Stmt } from '../../../core/ir/nodes.js';
import { eachExpr, eachStmtExpr } from '../../../core/ir/visit.js';
import { initializerSiteOf, superCopyOf } from '../lower/class-methods/construction-marks.js';
import { classFunctionOf } from '../lower/class-methods/model.js';

export interface SetFields {
  readonly assigned: ReadonlyMap<string, ReadonlySet<string>>;
  readonly given: ReadonlyMap<string, ReadonlySet<string>>;
}

function fieldsAssignedBy(
  constructor: FuncDecl,
  byName: ReadonlyMap<string, FuncDecl>,
): ReadonlySet<string> {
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
  return fields;
}

export function setFieldsOf(
  built: readonly FuncDecl[],
  byName: ReadonlyMap<string, FuncDecl>,
): SetFields {
  const assigned = new Map<string, Set<string>>();
  const given = new Map<string, Set<string>>();
  const add = (into: Map<string, Set<string>>, cls: string, fields: Iterable<string>): void => {
    const known = into.get(cls) ?? new Set();
    for (const f of fields) known.add(f);
    into.set(cls, known);
  };
  for (const f of built) {
    const { chain } = classFunctionOf(f)!.constructs!;
    const fields = [
      ...fieldsAssignedBy(f, byName),
      ...chain.flatMap(({ members }) => members?.paramProps ?? []),
    ];
    const inits = chain.flatMap(({ members }) => (members?.fieldInits ?? []).map((i) => i.name));
    for (const { decl } of chain) {
      add(assigned, decl.name, fields);
      add(given, decl.name, [...fields, ...inits]);
    }
  }
  return { assigned, given };
}
