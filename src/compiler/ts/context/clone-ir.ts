const SHARED: ReadonlySet<PropertyKey> = new Set(['type', 'span', 'declRef']);

export const isSharedByCopies = (key: PropertyKey): boolean =>
  typeof key === 'symbol' || SHARED.has(key);

export function cloneIr<T>(value: T): T {
  if (Array.isArray(value)) return value.map((v) => cloneIr(v)) as T;
  if (value === null || typeof value !== 'object') return value;
  const [from, out] = [value as Record<PropertyKey, unknown>, {} as Record<PropertyKey, unknown>];
  for (const k of Reflect.ownKeys(from)) out[k] = isSharedByCopies(k) ? from[k] : cloneIr(from[k]);
  return out as T;
}
