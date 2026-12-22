import type { Insertion } from '../projection.js';

const onOneLine = (text: string): string => text.replace(/\s+/g, ' ');

export function writtenQuotes(
  message: string,
  source: string,
  insertions: readonly Insertion[],
): string {
  let out = message;
  for (const { quote } of insertions) {
    if (quote === undefined || source.includes(quote.shown)) continue;
    out = out
      .replaceAll(quote.shown, quote.written)
      .replaceAll(onOneLine(quote.shown), onOneLine(quote.written));
  }
  return out;
}

export function isInsertedLiteral(
  label: string,
  offset: number,
  insertions: readonly Insertion[],
): boolean {
  return insertions.some(
    ({ at, literal }) => literal?.label === label && at <= offset && offset <= literal.upTo,
  );
}
