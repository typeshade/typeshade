export type Element = 'f32' | 'i32' | 'u32' | 'bool' | 'f64';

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

export function parseVectorType(type: string): { element: Element; lanes: number } | undefined {
  const match = /^vec([234])(f64|f|i|u|b)?$/.exec(type);
  if (match === null) return undefined;
  return { element: SUFFIX_ELEMENT[match[2] ?? '']!, lanes: Number(match[1]) };
}

const AN = new Set(['f32', 'i32', 'f64']);

export const withArticle = (type: string): string => `${AN.has(type) ? 'an' : 'a'} \`${type}\``;

const quoted = (names: readonly string[]): string => {
  const marked = names.map((name) => `\`${name}\``);
  if (marked.length < 2) return marked.join('');
  return `${marked.slice(0, -1).join(', ')} and ${marked.at(-1)!}`;
};

export const listed = quoted;

export const componentPhrase = (letters: string): string =>
  letters.length === 1 ? `the \`${letters}\` component` : `the ${quoted([...letters])} components`;

export const laneNames = (types: readonly string[]): string[] => {
  let next = 0;
  return types.map((type) => {
    const width = parseVectorType(type)?.lanes ?? 1;
    const letters = 'xyzw'.slice(next, next + width);
    next += width;
    return types.length === 1 ? 'value' : letters;
  });
};

export function conversionSentence(from: Element, to: Element): string {
  if (from === to) return '';
  if (to === 'bool')
    return 'Each component of the result is `true` where the component is not zero.';
  if (from === 'bool') return '`true` gives 1 and `false` gives 0 in each component of the result.';
  if (from === 'f32' && (to === 'i32' || to === 'u32'))
    return 'Each component is truncated toward zero.';
  if (from === 'i32' || from === 'u32') {
    if (to === 'f32') return 'Each component is converted to `f32`.';
    return 'Each component keeps its 32-bit pattern.';
  }
  if (from === 'f64') return 'Each component is narrowed to `f32`.';
  return 'Each component is converted.';
}
