import { lookupTypeName } from '../type-map.js';

const IDENTIFIER_WORDS = /[\p{ID_Start}_$][\p{ID_Continue}$\u200c\u200d]*/gu;
const EDIT = /\bwrite\s"[^"]*"/gi;
const SUGGESTION = / Did you mean "([^"]+)"\?/g;

export const wordsOf = (text: string): ReadonlySet<string> => new Set(text.match(IDENTIFIER_WORDS));

function writtenBuiltName(
  word: string,
  renames: ReadonlyMap<string, string>,
  spelled: ReadonlySet<string>,
): string | undefined {
  if (spelled.has(word)) return undefined;
  for (let at = word.lastIndexOf('_'); at > 0; at = word.lastIndexOf('_', at - 1)) {
    const written = renames.get(word.slice(0, at));
    if (written !== undefined) return `${written}${word.slice(at)}`;
  }
  return undefined;
}

export function writtenSentence(
  message: string,
  renames: ReadonlyMap<string, string>,
  spelled: ReadonlySet<string> = new Set(),
): string {
  const refused = new Set([...wordsOf(message)].flatMap((word) => renames.get(word) ?? []));
  const besideFiles = new Set([...refused].filter((name) => lookupTypeName(name) !== undefined));
  const asked = message.replace(SUGGESTION, (clause, name: string) =>
    refused.has(name) ? '' : clause,
  );
  const edits = [...asked.matchAll(EDIT)].map((m) => [m.index, m.index + m[0].length] as const);
  return asked.replace(IDENTIFIER_WORDS, (word, at: number) => {
    const written = renames.get(word) ?? writtenBuiltName(word, renames, spelled);
    if (written !== undefined) return written;
    const isCalled = asked[at + word.length] === '(';
    const isWritten = edits.some(([from, to]) => at >= from && at < to);
    return besideFiles.has(word) && !isCalled && !isWritten ? `builtin ${word}` : word;
  });
}
