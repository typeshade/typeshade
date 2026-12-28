import type { SourceFile } from 'typescript/ast';
import { dropRepeatedDiagnostics, sortDiagnosticsByPosition } from '../diagnostic.js';
import type { TsCompilerDiagnostic } from '../diagnostic.js';
import { withoutHiddenCasts } from '../hidden-casts.js';
import { isLinkedSource } from '../written-context.js';
import { dropRestatedDuplicates } from '../namespaces/split-names.js';

export function settleDiagnostics(
  sourceFile: SourceFile,
  diagnostics: TsCompilerDiagnostic[],
): void {
  dropRestatedDuplicates(diagnostics);
  if (!isLinkedSource(sourceFile)) {
    diagnostics.forEach((d, i) => {
      diagnostics[i] = withoutHiddenCasts(d, sourceFile);
    });
  }
  dropRepeatedDiagnostics(diagnostics);
  sortDiagnosticsByPosition(diagnostics);
}
