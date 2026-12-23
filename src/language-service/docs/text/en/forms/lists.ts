const marked = (names: readonly string[]): string[] => names.map((name) => `\`${name}\``);

const joined = (names: readonly string[], conjunction: string): string => {
  const items = marked(names);
  if (items.length < 2) return items.join('');
  return `${items.slice(0, -1).join(', ')} ${conjunction} ${items.at(-1)!}`;
};

export const allOf = (names: readonly string[]): string => joined(names, 'and');

export const oneOf = (names: readonly string[]): string => joined(names, 'or');

const TAKES_AN: ReadonlySet<string> = new Set(['f32', 'i32', 'f64']);

export const withArticle = (type: string): string =>
  `${TAKES_AN.has(type) ? 'an' : 'a'} \`${type}\``;

export const capitalized = (text: string): string => text.charAt(0).toUpperCase() + text.slice(1);
