import type { SourceFile } from 'typescript/ast';
import { fromApiDiagnostic, type Diagnostic } from './diagnostic.js';
import { ISOLATED_OPTIONS, withInMemoryProgram, type InMemoryFile } from './program.js';

const recorded = new WeakMap<SourceFile, readonly Diagnostic[]>();

const EXTENSION = /\.(?:d\.[cm]?ts|[cm]?tsx?|[cm]?jsx?)$/;

function batchFileName(index: number, fileName: string): string {
  return `/parse-${index}/file${EXTENSION.exec(fileName)?.[0] ?? '.ts'}`;
}

export function primeParseDiagnostics(sourceFiles: readonly SourceFile[]): void {
  const pending = [...new Set(sourceFiles.filter((sf) => !recorded.has(sf)))];
  if (pending.length === 0) return;
  const files: InMemoryFile[] = pending.map((sf, i) => ({
    fileName: batchFileName(i, sf.fileName),
    text: sf.text,
  }));
  const owner = new Map(files.map((f, i) => [f.fileName, pending[i]!]));
  const found = new Map<SourceFile, Diagnostic[]>(pending.map((sf) => [sf, []]));
  withInMemoryProgram(files, ISOLATED_OPTIONS, (program) => {
    for (const diagnostic of program.getSyntacticDiagnostics(files.map((f) => f.fileName))) {
      const sf = diagnostic.fileName === undefined ? undefined : owner.get(diagnostic.fileName);
      if (sf !== undefined) found.get(sf)!.push(fromApiDiagnostic(diagnostic, sf));
    }
  });
  for (const [sf, diagnostics] of found) recorded.set(sf, diagnostics);
}

export function parseDiagnosticsOf(sourceFile: SourceFile): readonly Diagnostic[] {
  primeParseDiagnostics([sourceFile]);
  return recorded.get(sourceFile)!;
}
