export function resolvedLines(prev: readonly string[], next: readonly string[]): string[] {
  const counts = new Map<string, number>();
  for (const l of prev) counts.set(l, (counts.get(l) ?? 0) + 1);
  for (const l of next) {
    const n = counts.get(l);
    if (n !== undefined) counts.set(l, n - 1);
  }
  const out: string[] = [];
  for (const [line, n] of counts) for (let i = 0; i < n; i++) out.push(line);
  return out;
}
