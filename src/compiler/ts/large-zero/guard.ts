import type { ConstDecl, Expr, FuncDecl, ModuleVarDecl } from '../../../core/ir/nodes.js';
import { eachExpr, eachStmtExpr } from '../../../core/ir/visit.js';
import { isLargeZero } from './marker.js';

interface Parts {
  readonly funcs: readonly FuncDecl[];
  readonly consts: readonly ConstDecl[];
  readonly vars: readonly ModuleVarDecl[];
}

function holds(e: Expr | undefined): boolean {
  let found = false;
  if (e !== undefined)
    eachExpr(e, (x) => {
      if (isLargeZero(x)) found = true;
    });
  return found;
}

export function whereLargeZeroStands(parts: Parts): string | undefined {
  for (const f of parts.funcs) {
    let found = false;
    f.body.forEach((s) => eachStmtExpr(s, (e) => (found ||= holds(e))));
    if (found) return `function "${f.name}"`;
  }
  const c = parts.consts.find((x) => holds(x.valueExpr));
  if (c !== undefined) return `module const "${c.name}"`;
  const v = parts.vars.find((x) => holds(x.init));
  return v === undefined ? undefined : `module variable "${v.name}"`;
}

export function assertNoLargeZero(parts: Parts): void {
  const where = whereLargeZeroStands(parts);
  if (where !== undefined)
    throw new Error(
      `Internal error: the zero value of a large array was left unsettled in ${where}, and no backend can print it. This is a compiler bug.`,
    );
}
