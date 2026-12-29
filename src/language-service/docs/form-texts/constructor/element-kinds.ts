import { LANE_LETTERS } from '../../../../core/ir/lanes.js';
import type { Element } from '../../text/form-types/facts.js';

const SUFFIX_ELEMENT: Readonly<Record<string, Element>> = {
  '': 'f32',
  f: 'f32',
  i: 'i32',
  u: 'u32',
  b: 'bool',
  f64: 'f64',
};

const ELEMENT_SUFFIX: Readonly<Record<Element, string>> = {
  f32: '',
  i32: 'i',
  u32: 'u',
  bool: 'b',
  f64: 'f64',
};

export const vectorTypeName = (element: Element, lanes: number): string =>
  `vec${String(lanes)}${ELEMENT_SUFFIX[element]}`;

export const genericVectorTypeName = (lanes: number): string => `VecFor${String(lanes)}<T>`;

export const shownType = (type: string): string => type.replace(/^VecFor(\d)<T>$/, 'vec$1<T>');

export function parseVectorType(type: string): { element: Element; lanes: number } | undefined {
  const generic = /^VecFor([234])<T>$/.exec(type);
  if (generic !== null) return { element: 'f32', lanes: Number(generic[1]) };
  const match = /^vec([234])(f64|f|i|u|b)?$/.exec(type);
  if (match === null) return undefined;
  return { element: SUFFIX_ELEMENT[match[2] ?? '']!, lanes: Number(match[1]) };
}

export const laneNames = (types: readonly string[]): string[] => {
  let next = 0;
  return types.map((type) => {
    const width = parseVectorType(type)?.lanes ?? 1;
    const letters = LANE_LETTERS.slice(next, next + width);
    next += width;
    return types.length === 1 ? 'value' : letters;
  });
};
