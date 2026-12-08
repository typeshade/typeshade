import type { HostType } from '../host-values.js';

/** The element a value parameter of type `t` fixes on an open `Buffer` (change 0138, Amendment
 *  A12, decision 3): the scalar of a number or a vector, `f32` for a matrix of `f32` (Q3);
 *  undefined for any other type, a matrix of `f64` among them, which takes no `Buffer` (the
 *  owner's answer to Q12, Amendment A13). */
export function valueKind(t: HostType): string | undefined {
  if (t.k === 'num') return t.t;
  if (t.k === 'vec') return t.e === 'bool' ? undefined : t.e;
  if (t.k === 'mat') return t.e === 'f32' ? 'f32' : undefined;
  return undefined;
}

/** Whether two key types have the same members in the same order. */
export const sameKeys = (a: readonly string[], b: readonly string[]): boolean =>
  a.length === b.length && a.every((m, i) => m === b[i]);
