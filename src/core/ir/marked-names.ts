// Why: no identifier of TypeScript, WGSL or GLSL holds U+2064, so a marked name meets no authored name, a private "#x" included.
const MARK = '#\u2064';
const HELD = '\u2063';
const MADE = /#\u2064([$\p{ID_Continue}\u200c\u200d]+)(?:\u2063|:(\d+))?/gu;

export const madeName = (hint: string, key = 0): string =>
  key === 0 ? `${MARK}${hint}` : `${MARK}${hint}:${key}`;

export const heldName = (authored: string): string => `${MARK}${authored}${HELD}`;

export const isHeldName = (name: string): boolean => name.startsWith(MARK) && name.endsWith(HELD);

export const isMadeName = (name: string): boolean => name.includes(MARK);

export const madeHint = (name: string): string => name.slice(MARK.length).split(/[:\u2063]/)[0]!;

export const madeKey = (name: string): number => Number(name.split(':')[1] ?? 0);

export const shownName = (text: string): string =>
  text.replace(MADE, (_, hint: string, key?: string) =>
    key === undefined ? hint : `${hint}_${key}`,
  );

export function madeNamer(taken: Iterable<string>): (hint: string) => string {
  const used = new Set(taken);
  return (hint) => {
    let key = 0;
    let name = madeName(hint);
    while (used.has(name)) name = madeName(hint, ++key);
    used.add(name);
    return name;
  };
}
