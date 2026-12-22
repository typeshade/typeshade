export const NONE = 0;
export const FRESH = 1;
export const STALE_BY_NAME = 2;
export const STALE_OTHERWISE = 3;
export type Level = typeof NONE | typeof FRESH | typeof STALE_BY_NAME | typeof STALE_OTHERWISE;

export const ELSEWHERE = '@elsewhere';
export const BUILT = '@built';
export const SHARED = '@shared ';
export const shared = (name: string): string => `${SHARED}${name}`;
export const isMark = (name: string): boolean => name === BUILT || name.startsWith(SHARED);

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
