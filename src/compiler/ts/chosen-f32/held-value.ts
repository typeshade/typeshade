import type { Expr } from '../../../core/ir/nodes.js';

const held = new WeakMap<Expr, readonly Expr[]>();

export function holding(read: Expr, ...values: readonly Expr[]): Expr {
  held.set(read, values);
  return read;
}

export function valuesHeldBy(read: Expr): readonly Expr[] | undefined {
  return held.get(read);
}
