import { lookupTypeName } from '../type-map.js';

const IDENTIFIER_WORDS = /[\p{ID_Start}_$][\p{ID_Continue}$\u200c\u200d]*/gu;
const EDIT = /\bwrite\s"[^"]*"/gi;
const SUGGESTION = / Did you mean "([^"]+)"\?/g;

export function writtenSentence(message: string, renames: ReadonlyMap<string, string>): string {
  const words = new Set(message.match(IDENTIFIER_WORDS));
  const besideFiles = new Set(
    [...words].flatMap((word) => {
      const written = renames.get(word);
      const isHidden = written !== undefined && lookupTypeName(written) !== undefined;
      return isHidden ? [written] : [];
    }),
  );
  const asked = message.replace(SUGGESTION, (clause, name: string) =>
    besideFiles.has(name) ? '' : clause,
  );
  const edits = [...asked.matchAll(EDIT)].map((m) => [m.index, m.index + m[0].length] as const);
  return asked.replace(IDENTIFIER_WORDS, (word, at: number) => {
    const written = renames.get(word);
    if (written !== undefined) return written;
    const isCalled = asked[at + word.length] === '(';
    const isWritten = edits.some(([from, to]) => at >= from && at < to);
    return besideFiles.has(word) && !isCalled && !isWritten ? `builtin ${word}` : word;
  });
}
