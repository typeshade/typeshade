export interface Place {
  readonly file: string;
  readonly line: number;
}

export interface Unknown extends Place {
  readonly reason: string;
}

export interface Count {
  readonly value: number | null;
  readonly unknown: readonly Unknown[];
}

export const TOO_LARGE = 'the number is too large to count exactly';

export const exactly = (value: number): Count => ({ value, unknown: [] });

export const notKnown = (...unknown: readonly Unknown[]): Count => ({ value: null, unknown });

export const byPlace = (a: Place, b: Place): number =>
  a.file === b.file ? a.line - b.line : a.file < b.file ? -1 : 1;

export function eachReasonOnce(reasons: readonly Unknown[]): readonly Unknown[] {
  const seen = new Set<string>();
  return reasons.filter((u) => {
    const key = `${u.file}:${String(u.line)}:${u.reason}`;
    return !seen.has(key) && seen.add(key) !== undefined;
  });
}

function combined(a: Count, b: Count, value: (a: number, b: number) => number, at: Place): Count {
  if (a.value === null || b.value === null)
    return notKnown(...eachReasonOnce([...a.unknown, ...b.unknown]));
  const n = value(a.value, b.value);
  return Number.isSafeInteger(n) ? exactly(n) : notKnown({ ...at, reason: TOO_LARGE });
}

export const plus = (a: Count, b: Count, at: Place): Count => combined(a, b, (x, y) => x + y, at);

export const larger = (a: Count, b: Count, at: Place): Count => combined(a, b, Math.max, at);

export function times(a: Count, b: Count, at: Place): Count {
  if (a.value === 0 || b.value === 0) return exactly(0);
  return combined(a, b, (x, y) => x * y, at);
}
