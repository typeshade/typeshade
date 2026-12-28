import type { SourceFile } from 'typescript/ast';
import type { TsCompilerDiagnostic } from '../diagnostic.js';
import { onlyExportBetween } from './mistakes.js';

export function fromExport(
  diagnostic: TsCompilerDiagnostic,
  sourceFile: SourceFile,
): TsCompilerDiagnostic {
  const end = diagnostic.start + diagnostic.length;
  const whole = sourceFile.statements.find((s) => s.getEnd() === end);
  if (whole === undefined) return diagnostic;
  const start = whole.getStart(sourceFile);
  if (start >= diagnostic.start) return diagnostic;
  if (!onlyExportBetween(sourceFile.text.slice(start, diagnostic.start))) return diagnostic;
  const at = sourceFile.getLineAndCharacterOfPosition(start);
  return {
    ...diagnostic,
    start,
    length: end - start,
    line: at.line + 1,
    character: at.character + 1,
  };
}
