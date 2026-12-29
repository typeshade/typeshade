import type { Node, SourceFile, VariableDeclaration } from 'typescript/ast';
import type { TsCompilerDiagnostic } from '../diagnostic.js';
import { fileRunTable } from '../source-file/run-state.js';

export type ByParts = ReadonlySet<string>;

const builtNoValue = fileRunTable<Set<VariableDeclaration>>();

const positionKey = (fileName: string, start: number): string => `${String(start)} ${fileName}`;

export const writtenKeyOf = (fileName: string, decl: VariableDeclaration): string =>
  positionKey(fileName, decl.name.getStart());

export const beginByParts = (sourceFile: SourceFile): void =>
  void builtNoValue.set(sourceFile, new Set());

export function noteNoValueBuilt(decl: VariableDeclaration): void {
  const sourceFile = decl.getSourceFile();
  const noted = builtNoValue.get(sourceFile) ?? new Set();
  builtNoValue.set(sourceFile, noted.add(decl));
}

export interface Places {
  originOf(
    start: number,
    end: number,
  ): { readonly fileName: string; readonly start: number } | undefined;
  spansOf(decl: VariableDeclaration): readonly { readonly start: number; readonly end: number }[];
  readonly read: ByParts;
}

export function keyOf(pattern: Node, places: Places): string | undefined {
  const at = places.originOf(pattern.getStart(), pattern.end);
  return at && positionKey(at.fileName, at.start);
}

export function patternsToRead(
  sourceFile: SourceFile,
  diagnostics: readonly TsCompilerDiagnostic[],
  places: Places,
): ByParts {
  const errors = diagnostics.filter((d) => d.category === 'error');
  const refused = [...(builtNoValue.get(sourceFile) ?? [])].filter((decl) =>
    places.spansOf(decl).some((at) => errors.some((d) => d.start >= at.start && d.start < at.end)),
  );
  const keys = refused.flatMap((decl) => keyOf(decl.name, places) ?? []);
  return new Set(keys.filter((key) => !places.read.has(key)));
}
