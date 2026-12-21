import { flattenDiagnosticMessage, sortAndDeduplicateDiagnostics } from 'typescript/sync';
import type { Diagnostic, Project } from 'typescript/sync';

function relativeTo(root: string, fileName: string): string {
  return fileName.startsWith(`${root}/`) ? fileName.slice(root.length + 1) : fileName;
}

export function diagnosticLines(diagnostics: readonly Diagnostic[], root: string): string[] {
  return diagnostics.map((diagnostic) => {
    const text = `TS${diagnostic.code} ${flattenDiagnosticMessage(diagnostic, ' ')}`;
    if (diagnostic.fileName === undefined) return text;
    const line =
      diagnostic.startPosition === undefined ? '' : `(${diagnostic.startPosition.line + 1})`;
    return `${relativeTo(root, diagnostic.fileName)}${line}: ${text}`;
  });
}

export function preEmitDiagnostics(project: Project): readonly Diagnostic[] {
  const { program } = project;
  return sortAndDeduplicateDiagnostics([
    ...program.getConfigFileParsingDiagnostics(),
    ...program.getProgramDiagnostics(),
    ...program.getSyntacticDiagnostics(),
    ...program.getGlobalDiagnostics(),
    ...program.getSemanticDiagnostics(),
  ]);
}
