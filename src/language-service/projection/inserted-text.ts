import type { TsCompilerDiagnostic } from '../../compiler/ts/diagnostic.js';
import type { Insertion } from '../projection.js';
import type { TypeshadeDiagnostic } from '../types.js';

export interface LiteralInsertion {
  readonly label: string;
  readonly from: number;
  readonly upTo: number;
}

export function withWrittenSentences(
  found: readonly TypeshadeDiagnostic[],
  sentences: () => readonly TsCompilerDiagnostic[],
): readonly TypeshadeDiagnostic[] {
  const isOwn = (d: TypeshadeDiagnostic): boolean => d.source === 'typeshade';
  if (!found.some(isOwn)) return found;
  const left = [...sentences()];
  const take = (d: TypeshadeDiagnostic, message?: string): string | undefined => {
    const at = left.findIndex(
      (s) =>
        s.code === d.code &&
        s.line - 1 === d.range.start.line &&
        s.character - 1 === d.range.start.character &&
        (message === undefined || s.message === message),
    );
    return at < 0 ? undefined : left.splice(at, 1)[0]!.message;
  };
  const exact = new Set(found.filter((d) => isOwn(d) && take(d, d.message) !== undefined));
  return found.map((d) =>
    !isOwn(d) || exact.has(d) ? d : { ...d, message: take(d) ?? d.message },
  );
}

export function isInsertedLiteral(
  label: string,
  offset: number,
  insertions: readonly Insertion[],
): boolean {
  return insertions.some(
    ({ literal }) => literal?.label === label && literal.from <= offset && offset <= literal.upTo,
  );
}
