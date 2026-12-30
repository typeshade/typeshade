const UNPRINTED = /[\p{Cc}\u2028\u2029]/gu;
const UNPRINTED_BUT_TAB = /(?!\t)[\p{Cc}\u2028\u2029]/gu;

export const printableLines = (text: string): string =>
  text
    .split(/\r?\n/)
    .map((line) => line.replace(UNPRINTED_BUT_TAB, '?'))
    .join('\n');

export function printableStrings<T>(value: T): T {
  if (typeof value === 'string') return value.replace(UNPRINTED, '?') as T;
  if (Array.isArray(value)) return value.map(printableStrings) as T;
  if (typeof value !== 'object' || value === null) return value;
  return Object.fromEntries(
    Object.entries(value).map(([k, v]) => [printableStrings(k), printableStrings(v)]),
  ) as T;
}
