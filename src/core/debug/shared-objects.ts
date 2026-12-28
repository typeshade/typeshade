export const isObject = (v: unknown): v is object => typeof v === 'object' && v !== null;

const holdsNumbers = (v: object): boolean =>
  ArrayBuffer.isView(v) ||
  (Array.isArray(v) && !isObject(v.find((x) => x !== undefined && x !== null)));

export const hasParts = (v: unknown): boolean =>
  isObject(v) && !holdsNumbers(v) && Object.values(v).some(isObject);

export function holdsOneObjectTwice(roots: readonly unknown[]): boolean {
  const seen = new Set<object>();
  const next = roots.filter(isObject);
  for (let at = next.pop(); at !== undefined; at = next.pop()) {
    if (seen.has(at)) return true;
    seen.add(at);
    if (!holdsNumbers(at))
      for (const part of Object.values(at)) if (isObject(part)) next.push(part);
  }
  return false;
}
