import type { TsCompilerDiagnostic } from '../../diagnostic.js';

export function errorsOf(diagnostics: readonly TsCompilerDiagnostic[]): number {
  return diagnostics.filter((d) => d.category === 'error').length;
}
