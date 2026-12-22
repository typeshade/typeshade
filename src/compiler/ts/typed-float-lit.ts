import type { Expr } from '../../core/ir/nodes.js';

const typedFloatLits = new WeakSet<Expr>();

export function typedFloatLit(lit: Expr): Expr {
  typedFloatLits.add(lit);
  return lit;
}

export const isTypedFloatLit = (expr: Expr): boolean => typedFloatLits.has(expr);
