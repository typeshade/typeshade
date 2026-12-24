export interface Unset {
  readonly unset: string;
  readonly says: () => string;
  readonly isAgain?: true;
  readonly isOwn?: true;
  readonly onceSet?: string;
  readonly saysThrough?: (variable: string) => string;
}

export interface Parts {
  readonly parts: ReadonlyMap<string, Shape>;
}

export type Shape = 'set' | Unset | Parts;

export const ELEMENT = '[]';
export const CLASS_LEVEL = '<level>';

export const isUnset = (s: Shape): s is Unset => s !== 'set' && 'says' in s;

export function partsOf(parts: Iterable<readonly [string, Shape]>): Shape {
  const held = new Map([...parts].filter(([, s]) => s !== 'set'));
  return held.size === 0 ? 'set' : { parts: held };
}

export const partOf = (s: Shape, step: string): Shape =>
  s === 'set' || isUnset(s) ? s : (s.parts.get(step) ?? 'set');

export function withPart(s: Shape, step: string, part: Shape): Shape {
  const parts = s === 'set' || isUnset(s) ? [] : [...s.parts];
  return partsOf([...parts.filter(([name]) => name !== step), [step, part]]);
}

export function mapParts(s: Shape, change: (part: Shape, name: string) => Shape): Shape {
  if (s === 'set' || isUnset(s)) return s;
  return partsOf([...s.parts].map(([name, part]) => [name, change(part, name)]));
}

export function either(a: Shape, b: Shape): Shape {
  if (a === b || isUnset(a)) return a;
  if (isUnset(b)) return b;
  const names = new Set([a, b].flatMap((s) => (s === 'set' ? [] : [...s.parts.keys()])));
  return partsOf([...names].map((n) => [n, either(partOf(a, n), partOf(b, n))]));
}

export function firstUnset(s: Shape): Unset | undefined {
  if (s === 'set') return undefined;
  if (isUnset(s)) return s.isOwn === true ? undefined : s;
  for (const [name, part] of s.parts) {
    const found = name === CLASS_LEVEL ? undefined : firstUnset(part);
    if (found !== undefined) return found;
  }
  return undefined;
}

export function keyOf(s: Shape): string {
  if (s === 'set') return '';
  if (isUnset(s)) return `!${s.unset}`;
  const parts = [...s.parts].map(([name, part]) => `${name}:${keyOf(part)}`);
  return `{${parts.sort().join()}}`;
}
