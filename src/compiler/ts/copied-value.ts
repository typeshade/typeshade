import type { Expr } from '../../core/ir/nodes.js';

export const COPIED = '__copiedValue';

export function asCopy(e: Expr): Expr {
  const copy: Expr & { [COPIED]?: true } = { ...e };
  copy[COPIED] = true;
  return copy;
}

export const isCopy = (e: Expr): boolean =>
  (e as { [COPIED]?: true })[COPIED] === true ||
  ((e.op === 'member' || e.op === 'index') && isCopy(e.base));
