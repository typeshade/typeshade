import type { Expression, Identifier, PropertyAccessExpression } from 'typescript/ast';
import type { Expr, FuncDecl } from '../../../../core/ir/nodes.js';
import { eachExpr, eachStmtExpr } from '../../../../core/ir/visit.js';
import { placesTaken } from '../../narrowing/absent-sources.js';
import { goesWithItsFlag } from '../../optional.js';

export type OptionalPlace = Identifier | PropertyAccessExpression;

const placesRead = new WeakMap<Expr, readonly OptionalPlace[]>();

export function takenAlone(value: Expr, from: Expression): Expr {
  placesRead.set(value, placesTaken(from));
  return value;
}

export function readsWithNoFlag(funcs: readonly FuncDecl[]): ReadonlyMap<OptionalPlace, Expr> {
  const reads = new Map<OptionalPlace, Expr>();
  const visit = (e: Expr): void => {
    if (goesWithItsFlag(e)) return;
    for (const place of placesRead.get(e) ?? []) reads.set(place, e);
  };
  for (const f of funcs) for (const s of f.body) eachStmtExpr(s, (top) => eachExpr(top, visit));
  return reads;
}
