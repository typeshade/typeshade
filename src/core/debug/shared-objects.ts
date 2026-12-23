export const isObject = (v: unknown): v is object => typeof v === 'object' && v !== null;

const partsOf = (v: object): object[] =>
  ArrayBuffer.isView(v) || (Array.isArray(v) && !isObject(v[0]))
    ? []
    : Object.values(v).filter(isObject);

export const hasParts = (v: unknown): boolean => isObject(v) && partsOf(v).length > 0;

export function sharedObjects(roots: readonly unknown[]): ReadonlySet<object> {
  const seen = new Set<object>();
  const shared = new Set<object>();
  const next = roots.filter(isObject);
  for (let at = next.pop(); at !== undefined; at = next.pop()) {
    if (shared.has(at)) continue;
    (seen.has(at) ? shared : seen).add(at);
    for (const part of partsOf(at)) next.push(part);
  }
  return shared;
}
