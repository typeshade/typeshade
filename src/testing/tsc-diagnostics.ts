import { flattenDiagnosticMessage } from 'typescript/sync';
import type { Diagnostic, RawCompilerOptions } from 'typescript/sync';
import { withOpenProject } from '../compiler/ts/program/open-project.js';

export interface TscDiagnostic {
  readonly code: number;
  readonly fileName?: string;
  readonly line?: number;
  readonly message: string;
}

function describeDiagnostic(diagnostic: Diagnostic): TscDiagnostic {
  return {
    code: diagnostic.code,
    fileName: diagnostic.fileName,
    line: diagnostic.startPosition === undefined ? undefined : diagnostic.startPosition.line + 1,
    message: flattenDiagnosticMessage(diagnostic, ' '),
  };
}

export function tscDiagnostics(
  rootNames: readonly string[],
  compilerOptions: RawCompilerOptions,
): TscDiagnostic[] {
  return withOpenProject(
    { files: [], rootFiles: rootNames, compilerOptions, disk: 'read' },
    ({ program }) =>
      [
        ...program.getSyntacticDiagnostics(),
        ...program.getGlobalDiagnostics(),
        ...program.getSemanticDiagnostics(),
      ].map(describeDiagnostic),
  );
}
