export function cloneIr<T>(value: T): T {
  if (Array.isArray(value)) return value.map((v) => cloneIr(v)) as T;
  if (value === null || typeof value !== 'object') return value;
  const [from, out] = [value as Record<string, unknown>, {} as Record<string, unknown>];
  for (const k of Reflect.ownKeys(from) as string[]) {
    out[k] = k === 'type' || k === 'span' || k === 'declRef' ? from[k] : cloneIr(from[k]);
  }
  return out as T;
}
