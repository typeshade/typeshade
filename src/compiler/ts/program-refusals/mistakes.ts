import { SyntaxKind } from 'typescript/ast';
import { createScanner } from 'typescript/ast/scanner';
import type { CauseSite, TsCompilerDiagnostic } from '../diagnostic.js';
import { claimOf } from './claim.js';
import { causesOf, relatedSitesOf } from '../diagnostic.js';

export interface Span {
  readonly fileName: string;
  readonly start: number;
  readonly length: number;
}

// Why: the linker drops an imported declaration's `export` and `default` with the whitespace
// after them, so a comment after them stays and the node maps from the token after it, where the
// file's own program reads it from `export`.
const samePlace = (a: Span, b: Span, textOf: (fileName: string) => string | undefined): boolean => {
  if (a.fileName !== b.fileName || a.start + a.length !== b.start + b.length) return false;
  if (a.start === b.start) return true;
  const between = textOf(a.fileName)?.slice(Math.min(a.start, b.start), Math.max(a.start, b.start));
  return between !== undefined && onlyExportBetween(between);
};

export function onlyExportBetween(text: string): boolean {
  const scanner = createScanner(true);
  scanner.setText(text);
  let exported = false;
  for (let token = scanner.scan(); token !== SyntaxKind.EndOfFile; token = scanner.scan()) {
    if (token === SyntaxKind.ExportKeyword) exported = true;
    else if (token !== SyntaxKind.DefaultKeyword) return false;
  }
  return exported;
}

export const mistakeKey = (code: string | undefined, sentence: string): string =>
  [code ?? '', claimOf(sentence)].join('\u0000');

export interface Mistake {
  readonly site: Span;
  readonly place: Span;
  readonly sentence: string;
  readonly causes: readonly CauseSite[];
}

const sameCause = (own: readonly CauseSite[], said: readonly CauseSite[]): boolean =>
  own.length === 0
    ? said.length === 0
    : own.every((a) =>
        said.some((b) => a.fileName === b.fileName && a.start === b.start && a.length === b.length),
      );

export type Mistakes = ReadonlyMap<string, readonly Mistake[]>;

export function mistakesOf(diagnostics: readonly TsCompilerDiagnostic[]): Mistakes {
  const out = new Map<string, Mistake[]>();
  for (const d of diagnostics) {
    if (d.category !== 'error') continue;
    const related = relatedSitesOf(d);
    const key = mistakeKey(d.code, d.message);
    const list = out.get(key) ?? [];
    out.set(key, list);
    for (const site of related.length > 0 ? related : [d])
      list.push({ site, place: d, sentence: d.message, causes: causesOf(d) });
  }
  return out;
}

export function reportedAs(
  mistakes: Mistakes,
  said: {
    readonly code: string | undefined;
    readonly sentence: string;
    readonly causes: readonly CauseSite[];
  },
  site: Span,
  place: Span | undefined,
  textOf: (fileName: string) => string | undefined,
): Mistake | undefined {
  const here = (mistakes.get(mistakeKey(said.code, said.sentence)) ?? []).filter(
    (m) =>
      sameCause(m.causes, said.causes) &&
      samePlace(m.site, site, textOf) &&
      (place === undefined || samePlace(m.place, place, textOf)),
  );
  return here.find((m) => m.sentence === said.sentence) ?? here[0];
}
