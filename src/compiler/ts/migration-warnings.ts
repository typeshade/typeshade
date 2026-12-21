import type { SourceFile } from 'typescript/ast';
import { warnWrittenBuiltinTypes } from './builtin-type-form.js';
import { warnDecoratedForm } from './decorated-form.js';
import type { TsCompilerDiagnostic } from './diagnostic.js';

export function warnMigrationForms(sf: SourceFile, diagnostics: TsCompilerDiagnostic[]): void {
  warnDecoratedForm(sf, diagnostics);
  warnWrittenBuiltinTypes(sf, diagnostics);
}
