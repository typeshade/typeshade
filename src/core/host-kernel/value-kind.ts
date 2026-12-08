import type { HostType } from '../host-values.js';

export function valueKind(t: HostType): string | undefined {
  if (t.k === 'num') return t.t;
  if (t.k === 'vec') return t.e === 'bool' ? undefined : t.e;
  if (t.k === 'mat') return t.e === 'f32' ? 'f32' : undefined;
  return undefined;
}

export const sameKeys = (a: readonly string[], b: readonly string[]): boolean =>
  a.length === b.length && a.every((m, i) => m === b[i]);
