import type { SourceFile } from 'typescript/ast';
import { literally } from '../syntax/literal-pattern.js';
import { fileRunTable } from '../source-file/run-state.js';

export interface Joined {
  readonly written: Set<string>;
  readonly functions: Set<string>;
  readonly inNamespaces: Set<string>;
  readonly taken: Set<string>;
  readonly renamed: Map<string, string>;
  readonly given: Map<string, string>;
  readonly inText: Map<string, boolean>;
}

export const NAMES = fileRunTable<Joined>();

export const isRenamed = (sourceFile: SourceFile, emitted: string): boolean =>
  NAMES.get(sourceFile)?.renamed.has(emitted) === true;

const partOf = (numbered: string): string => `(?<=^|_)${literally(numbered)}(?=_|$)`;

function isWrittenByAuthor(sourceFile: SourceFile, table: Joined, numbered: string): boolean {
  let inText = table.inText.get(numbered);
  if (inText === undefined) {
    inText = new RegExp(`(?<![A-Za-z0-9$])${literally(numbered)}(?![A-Za-z0-9$])`).test(
      sourceFile.text,
    );
    table.inText.set(numbered, inText);
  }
  const part = new RegExp(partOf(numbered));
  return inText || [...table.given.values()].some((name) => name !== numbered && part.test(name));
}

export function unnumberedName(sourceFile: SourceFile, emitted: string): string {
  const table = NAMES.get(sourceFile);
  if (table === undefined || table.written.has(emitted) || table.inNamespaces.has(emitted)) {
    return emitted;
  }
  let out = emitted;
  for (const [numbered, base] of [...table.renamed].sort(([a], [b]) => b.length - a.length)) {
    if (!out.includes(numbered) || isWrittenByAuthor(sourceFile, table, numbered)) continue;
    out = out.replace(new RegExp(partOf(numbered), 'g'), () => base);
  }
  return out;
}
