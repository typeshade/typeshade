import type { Identifier, PropertyAccessExpression } from 'typescript/ast';
import type { Expr, FuncDecl } from '../../../../core/ir/nodes.js';
import { eachExpr, eachStmtExpr } from '../../../../core/ir/visit.js';
import { goesWithItsFlag } from '../../optional.js';

export type OptionalPlace = Identifier | PropertyAccessExpression;

const placesRead = new WeakMap<Expr, OptionalPlace>();

export function takenAlone(value: Expr, place: OptionalPlace): Expr {
  placesRead.set(value, place);
  return value;
}

export function readsWithNoFlag(funcs: readonly FuncDecl[]): ReadonlyMap<OptionalPlace, Expr> {
  const reads = new Map<OptionalPlace, Expr>();
  const visit = (e: Expr): void => {
    const place = placesRead.get(e);
    if (place !== undefined && !goesWithItsFlag(e)) reads.set(place, e);
  };
  for (const f of funcs) for (const s of f.body) eachStmtExpr(s, (top) => eachExpr(top, visit));
  return reads;
}
