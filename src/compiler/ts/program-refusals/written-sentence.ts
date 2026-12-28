import { lookupTypeName } from '../type-map.js';

const IDENTIFIER_WORDS = /[\p{ID_Start}_$][\p{ID_Continue}$\u200c\u200d]*/gu;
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
  return asked.replace(IDENTIFIER_WORDS, (word, at: number) => {
    const written = renames.get(word);
    if (written !== undefined) return written;
    const isCalled = asked[at + word.length] === '(';
    return besideFiles.has(word) && !isCalled ? `builtin ${word}` : word;
  });
}
