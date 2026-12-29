import type { Uniformity, Known, Env, Chosen } from './types.js';

export function join(a: Uniformity, b: Uniformity): Uniformity {
  if (a === 'non-uniform' || b === 'non-uniform') return 'non-uniform';
  return a === 'uniform' && b === 'uniform' ? 'uniform' : 'unknown';
}

export const UNKNOWN: Known = { at: 'unknown', why: 'a value this compiler cannot classify' };

export const rank = (u: Uniformity): number => (u === 'uniform' ? 0 : u === 'unknown' ? 1 : 2);

export function widestChoice(a: Chosen, b: Chosen, tag: Chosen['tag']): Chosen {
  return { at: join(a.at, b.at), why: rank(b.at) > rank(a.at) ? b.why : a.why, tag };
}

function joinChoice(a: Chosen | undefined, b: Chosen | undefined): Chosen | undefined {
  if (a === undefined || b === undefined || a === b) return a ?? b;
  return widestChoice(a, b, a.tag === b.tag ? a.tag : 'varies');
}

export function joinKnown(a: Known, b: Known): Known {
  const widest = rank(b.at) > rank(a.at) ? b : a;
  const choice = joinChoice(a.choice, b.choice);
  return choice === widest.choice ? widest : { ...widest, choice };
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
  return { at, why, via, unproven: outer.unproven };
}

const isSame = (a: Known, b: Known): boolean =>
  a.at === b.at && a.choice?.at === b.choice?.at && a.choice?.tag === b.choice?.tag;

export function sameEnv(a: Env, b: Env): boolean {
  if (a.size !== b.size) return false;
  for (const [k, v] of a) {
    const o = b.get(k);
    if (o === undefined || !isSame(o, v)) return false;
  }
  return true;
}

export function sameArgs(
  a: readonly Known[] | undefined,
  b: readonly Known[] | undefined,
): boolean {
  if (a === undefined || b === undefined) return a === b;
  if (a.length !== b.length) return false;
  return a.every((x, i) => b[i] !== undefined && isSame(x, b[i]));
}

export function mergeEnv(a: Env, b: Env): Env {
  const out: Env = new Map(a);
  for (const [k, v] of b) {
    const prior = out.get(k);
    out.set(k, prior === undefined ? v : joinKnown(prior, v));
  }
  return out;
}
