import { isReadBySpelling } from '../type-map/hiding-declarations.js';

const IDENTIFIER_WORDS = /[\p{ID_Start}_$][\p{ID_Continue}$\u200c\u200d]*/gu;

export function writtenSentence(message: string, renames: ReadonlyMap<string, string>): string {
  const words = new Set(message.match(IDENTIFIER_WORDS));
  const besideFiles = new Set(
    [...words].flatMap((word) => {
      const written = renames.get(word);
      const isHidden = written !== undefined && words.has(written) && isReadBySpelling(written);
      return isHidden ? [written] : [];
    }),
  );
  return message.replace(IDENTIFIER_WORDS, (word, at: number) => {
    const written = renames.get(word);
    if (written !== undefined) return written;
    const isCalled = message[at + word.length] === '(';
    return besideFiles.has(word) && !isCalled ? `builtin ${word}` : word;
  });
}
