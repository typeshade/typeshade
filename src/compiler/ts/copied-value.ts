import type { Expr } from '../../core/ir/nodes.js';

const COPY: unique symbol = Symbol('copied value');

export function asCopy(e: Expr): Expr {
  const copy: Expr & { readonly [COPY]: true } = { ...e, [COPY]: true };
  return copy;
}

export const isCopy = (e: Expr): boolean => COPY in e;
