import type { TsCompilerDiagnostic } from '../../compiler/ts/diagnostic.js';
import type { ImportHooks } from '../../compiler/ts/link.js';
import { compileTsProgram } from '../../compiler/ts/source-file.js';

export type WrittenAnalysis = ReturnType<typeof compileTsProgram>;

export function analyseWritten(
  text: string,
  fileName: string,
  imports: ImportHooks | undefined,
): WrittenAnalysis | undefined {
  try {
    return compileTsProgram(text, { fileName, requireDirective: true, emit: false, ...imports });
  } catch {
    return undefined;
  }
}

export function ownSentences(
  analysis: WrittenAnalysis | undefined,
): readonly TsCompilerDiagnostic[] {
  return analysis?.result.diagnostics.filter((d) => d.fileName === analysis.hostName) ?? [];
}
