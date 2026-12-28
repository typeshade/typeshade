import type { Uniformity, Known, Env } from './types.js';

export function join(a: Uniformity, b: Uniformity): Uniformity {
  if (a === 'non-uniform' || b === 'non-uniform') return 'non-uniform';
  return a === 'uniform' && b === 'uniform' ? 'uniform' : 'unknown';
}

export const UNKNOWN: Known = { at: 'unknown', why: 'a value this compiler cannot classify' };

export const rank = (u: Uniformity): number => (u === 'uniform' ? 0 : u === 'unknown' ? 1 : 2);

export function joinKnown(a: Known, b: Known): Known {
  return rank(b.at) > rank(a.at) ? b : a;
}

export function degrade(flow: Known, by: Known | undefined): Known {
  return by === undefined ? flow : joinKnown(flow, by);
}

export function firstWidest(a: Known | undefined, b: Known | undefined): Known | undefined {
  return a === undefined ? b : degrade(a, b);
}

export function under(outer: Known, inner: Known): Known {
  const isInner = inner.at !== 'uniform' && rank(inner.at) >= rank(outer.at);
  const { at, why, via } = isInner ? inner : outer;
  return { at, why, via };
}

export function sameEnv(a: Env, b: Env): boolean {
  if (a.size !== b.size) return false;
  for (const [k, v] of a) {
    const o = b.get(k);
    if (o === undefined || o.at !== v.at) return false;
  }
  return true;
}

export function sameArgs(
  a: readonly Known[] | undefined,
  b: readonly Known[] | undefined,
): boolean {
  if (a === undefined || b === undefined) return a === b;
  if (a.length !== b.length) return false;
  return a.every((x, i) => x.at === b[i]?.at);
}

export function mergeEnv(a: Env, b: Env): Env {
  const out: Env = new Map(a);
  for (const [k, v] of b) {
    const prior = out.get(k);
    out.set(k, prior === undefined ? v : joinKnown(prior, v));
  }
  return out;
}
