const EMITTED = new Set(['emitted', 'emittedGlsl']);

export function reflectNamesDiffer(
  before: unknown,
  after: unknown,
  from: string,
  to: string,
): boolean {
  if (before === after) return false;
  if (before === from && after === to) return false;
  if (typeof before !== 'object' || typeof after !== 'object') return true;
  if (before === null || after === null) return true;
  const a = Object.entries(before);
  const b = new Map(Object.entries(after));
  if (a.length !== b.size) return true;
  const own = (before as { readonly name?: unknown }).name;
  const made = typeof own === 'string' && own.startsWith('__');
  return a.some(([key, value]) => {
    const other = b.get(key);
    if (EMITTED.has(key)) {
      if (made || (own === from && String(other).startsWith(to))) return false;
    }
    return !b.has(key) || reflectNamesDiffer(value, other, from, to);
  });
}
