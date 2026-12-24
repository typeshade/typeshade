export interface Unset {
  readonly unset: string;
  readonly says: () => string;
  readonly isAgain?: true;
  readonly saysAfter?: () => string;
  readonly isStale?: true;
  readonly isOwn?: true;
  readonly onceSet?: string;
  readonly saysThrough?: (variable: string) => string;
  readonly also?: readonly Unset[];
}

export interface Parts {
  readonly parts: ReadonlyMap<string, Shape>;
}

export type Shape = 'set' | Unset | Parts;

export const ELEMENT = '[]';
export const CLASS_LEVEL = '<level>';
export const OBJECT = '<object>';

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

export function withParts(s: Shape, parts: readonly (readonly [string, Shape])[]): Shape {
  if (parts.length === 0) return s;
  return partsOf(new Map([...(s === 'set' || isUnset(s) ? [] : s.parts), ...parts]));
}

export const reasonsOf = (s: Unset): readonly Unset[] => [s, ...(s.also ?? [])];

function eitherReason(a: Unset, b: Unset): Unset {
  const known = new Map(reasonsOf(a).map((reason) => [reason.unset, reason]));
  const more = reasonsOf(b).filter((reason) => !known.has(reason.unset));
  return more.length === 0 ? a : { ...a, also: [...(a.also ?? []), ...more.map(alone)] };
}

function alone({ also: _, ...reason }: Unset): Unset {
  return reason;
}

export const mapReasons = (s: Unset, change: (reason: Unset) => Shape): Shape =>
  reasonsOf(s)
    .map((reason) => change(alone(reason)))
    .reduce(either);

export function either(a: Shape, b: Shape): Shape {
  if (a === b) return a;
  if (isUnset(a)) return isUnset(b) ? eitherReason(a, b) : a;
  if (isUnset(b)) return b;
  const names = new Set([a, b].flatMap((s) => (s === 'set' ? [] : [...s.parts.keys()])));
  return partsOf([...names].map((n) => [n, either(partOf(a, n), partOf(b, n))]));
}

export function reasonsWithin(s: Shape): readonly Unset[] {
  if (s === 'set') return [];
  if (isUnset(s)) return reasonsOf(s);
  return [...s.parts].flatMap(([name, part]) =>
    name === CLASS_LEVEL || name === OBJECT ? [] : reasonsWithin(part),
  );
}

export function keyOf(s: Shape): string {
  if (s === 'set') return '';
  if (isUnset(s))
    return reasonsOf(s)
      .map((reason) => `!${reason.unset}`)
      .sort()
      .join('');
  const parts = [...s.parts].map(([name, part]) => `${name}:${keyOf(part)}`);
  return `{${parts.sort().join()}}`;
}

export function levelsOn(s: Shape): readonly Unset[] {
  const level = isUnset(s) ? 'set' : partOf(s, CLASS_LEVEL);
  return isUnset(level) ? reasonsOf(level) : [];
}

export const tagOf = (s: Shape): Shape => (s === 'set' || isUnset(s) ? 'set' : partOf(s, OBJECT));

const isCopyOf = (s: Shape, object: string): boolean => {
  const tag = tagOf(s);
  return isUnset(tag) && reasonsOf(tag).some(({ unset }) => unset === object);
};

export function withStaleCopies(s: Shape, object: string, field: string, stale: Unset): Shape {
  if (s === 'set' || isUnset(s)) return s;
  const inner = mapParts(s, (part) => withStaleCopies(part, object, field, stale));
  return isCopyOf(s, object) && !isUnset(partOf(s, field)) ? withPart(inner, field, stale) : inner;
}

export function withoutTags(s: Shape, object?: string): Shape {
  if (s === 'set' || isUnset(s)) return s;
  return mapParts(s, (part, name) => {
    if (name !== OBJECT || !isUnset(part)) return withoutTags(part, object);
    if (object === undefined) return 'set';
    return mapReasons(part, (reason) => (reason.unset === object ? 'set' : reason));
  });
}

export const keptIn = (variable: string, made: Shape): Shape =>
  mapParts(made, (part) => {
    if (!isUnset(part)) return part;
    return mapReasons(part, (reason) => {
      const { saysThrough } = reason;
      return saysThrough === undefined ? reason : { ...reason, says: () => saysThrough(variable) };
    });
  });
