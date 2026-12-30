import type { Expr, ModuleDecl } from '../../../core/ir/nodes.js';
import { eachExpr, eachStmtExpr, mapChildren } from '../../../core/ir/visit.js';

const ORDERED = '__orderedSelect';
type Marked = Expr & { [ORDERED]?: true };

export function markOrderedSelect(node: Expr): Expr {
  (node as Marked)[ORDERED] = true;
  return node;
}

const writtenAsSelect = new WeakSet<Expr>();

export const isWrittenSelect = (e: Expr): boolean => writtenAsSelect.has(e);

export function isOrderedSelect(e: Expr): boolean {
  return (e as Marked)[ORDERED] === true;
}

export const runsAllThree = (e: Expr & { op: 'select' }): boolean =>
  isOrderedSelect(e) || e.cond.type.kind === 'vec';

export function mapInOrder(e: Expr, visit: (c: Expr) => Expr): Expr {
  if (e.op !== 'select' || !runsAllThree(e)) return mapChildren(e, visit);
  const ifFalse = visit(e.ifFalse);
  const ifTrue = visit(e.ifTrue);
  const cond = visit(e.cond);
  const isSame = ifFalse === e.ifFalse && ifTrue === e.ifTrue && cond === e.cond;
  return isSame ? e : { ...e, ifFalse, ifTrue, cond };
}

export function stripOrdered(m: ModuleDecl): void {
  const strip = (root: Expr | undefined): void => {
    if (root === undefined) return;
    eachExpr(root, (e) => {
      if (!isOrderedSelect(e)) return;
      delete (e as Marked)[ORDERED];
      writtenAsSelect.add(e);
    });
  };
  for (const f of m.funcs) for (const s of f.body) eachStmtExpr(s, strip);
  for (const c of m.consts) strip(c.valueExpr);
  for (const v of m.vars ?? []) strip(v.init);
}
