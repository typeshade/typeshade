export const NONE = 0;
export const FRESH = 1;
export const STALE = 2;
export type Level = typeof NONE | typeof FRESH | typeof STALE;

export const ELSEWHERE = '@elsewhere';

export const worse = (...levels: readonly Level[]): Level => Math.max(NONE, ...levels) as Level;

export type State = Map<string, Level>;

export function join(a: State | undefined, b: State | undefined): State | undefined {
  if (a === undefined || b === undefined) return a ?? b;
  const both = new Map(a);
  for (const [k, v] of b) both.set(k, worse(v, both.get(k) ?? NONE));
  return both;
}

export const isSame = (a: State | undefined, b: State | undefined): boolean =>
  a?.size === b?.size && [...(a ?? [])].every(([k, v]) => b?.get(k) === v);
