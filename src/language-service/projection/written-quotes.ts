import type { Insertion } from '../projection.js';

export function writtenQuotes(
  message: string,
  written: string,
  insertions: readonly Insertion[],
): string {
  let out = message;
  for (const { quotedAfter, text } of insertions) {
    if (quotedAfter === undefined) continue;
    const shown = `${quotedAfter}${text}`;
    if (!written.includes(shown)) out = out.replaceAll(shown, quotedAfter);
  }
  return out;
}
