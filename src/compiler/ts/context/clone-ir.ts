export function cloneIr<T>(value: T): T {
  if (Array.isArray(value)) return value.map((v) => cloneIr(v)) as T;
  if (value === null || typeof value !== 'object') return value;
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
    out[k] = k === 'type' || k === 'span' || k === 'declRef' ? v : cloneIr(v);
  }
  return out as T;
}
