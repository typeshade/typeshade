import type { SourceFile } from 'typescript/ast';
import type { Diagnostic } from 'typescript/sync';
import type { ParsedSource } from './compile-unit.js';
import { ISOLATED_OPTIONS, withInMemoryProject } from './in-memory-program.js';

const found = new WeakMap<SourceFile, readonly Diagnostic[]>();

const EXTENSION = /\.(?:d\.[cm]?ts|[cm]?tsx?|[cm]?jsx?)$/;

function rootedName(index: number, fileName: string): string {
  return `/parse-${index}/file${EXTENSION.exec(fileName)?.[0] ?? '.ts'}`;
}

export function readParseDiagnostics(sourceFiles: readonly SourceFile[]): void {
  const pending = [...new Set(sourceFiles)].filter((sourceFile) => !found.has(sourceFile));
  if (pending.length === 0) return;
  const files = pending.map((sourceFile, i) => ({
    fileName: rootedName(i, sourceFile.fileName),
    text: sourceFile.text,
  }));
  const owners = new Map(files.map((file, i) => [file.fileName, pending[i]!]));
  const byFile = new Map<SourceFile, Diagnostic[]>(pending.map((sourceFile) => [sourceFile, []]));
  withInMemoryProject(files, ISOLATED_OPTIONS, ({ program }) => {
    for (const diagnostic of program.getSyntacticDiagnostics(files.map((file) => file.fileName))) {
      const owner = diagnostic.fileName === undefined ? undefined : owners.get(diagnostic.fileName);
      if (owner !== undefined) byFile.get(owner)!.push(diagnostic);
    }
  });
  for (const [sourceFile, diagnostics] of byFile) found.set(sourceFile, diagnostics);
}

export function parseDiagnosticsOf(sourceFile: SourceFile): readonly Diagnostic[] {
  readParseDiagnostics([sourceFile]);
  return found.get(sourceFile)!;
}

export function parsedSourceOf(sourceFile: SourceFile): ParsedSource {
  return {
    hostName: sourceFile.fileName,
    sourceFile,
    syntaxErrors: parseDiagnosticsOf(sourceFile),
  };
}
