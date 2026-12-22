import type { Expr } from '../../core/ir/nodes.js';

const COPIES = new WeakSet<Expr>();

export function asCopy(e: Expr): Expr {
  const copy = { ...e };
  COPIES.add(copy);
  return copy;
}

export const isCopy = (e: Expr): boolean => COPIES.has(e);
