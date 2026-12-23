import type { Taint } from './types.js';

export const NONE: Taint = { params: new Set(), nonUniform: undefined };

export function union(...ts: readonly Taint[]): Taint {
  const params = new Set<number>();
  for (const t of ts) for (const p of t.params) params.add(p);
  return { params, nonUniform: ts.find((t) => t.nonUniform !== undefined)?.nonUniform };
}

export const covers = (a: Taint, b: Taint): boolean =>
  (a.nonUniform !== undefined || b.nonUniform === undefined) &&
  [...b.params].every((p) => a.params.has(p));
