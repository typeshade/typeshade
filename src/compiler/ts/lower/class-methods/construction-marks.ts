import type { Expr, FuncDecl, Stmt } from '../../../../core/ir/nodes.js';

const firstBelow = new WeakSet<Expr>();
const superCopies = new WeakMap<Expr, FuncDecl>();

export function markBelow(inits: Stmt[]): Stmt[] {
  const [first] = inits;
  if (first?.s === 'assign') firstBelow.add(first.target);
  return inits;
}

export const startsBelow = (target: Expr): boolean => firstBelow.has(target);

export function markSuperCopy(target: Expr, constructor: FuncDecl): Expr {
  superCopies.set(target, constructor);
  return target;
}

export const superCopyOf = (target: Expr): FuncDecl | undefined => superCopies.get(target);
