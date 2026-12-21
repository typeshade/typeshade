import type { ts } from './api/index.js';
import { warnWrittenBuiltinTypes } from './builtin-type-form.js';
import { warnDecoratedForm } from './decorated-form.js';
import type { TsCompilerDiagnostic } from './diagnostic.js';

export function warnMigrationForms(sf: ts.SourceFile, diagnostics: TsCompilerDiagnostic[]): void {
  warnDecoratedForm(sf, diagnostics);
  warnWrittenBuiltinTypes(sf, diagnostics);
}
