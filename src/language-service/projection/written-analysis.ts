import type { TsCompilerDiagnostic } from '../../compiler/ts/diagnostic.js';
import type { ImportHooks } from '../../compiler/ts/link.js';
import { CompilerNotInitialized } from '../../compiler/ts/program/not-initialized.js';
import { TypeScriptProcessLost } from '../../compiler/ts/program/transport-failure.js';
import { compileTsProgram } from '../../compiler/ts/source-file.js';

export type WrittenAnalysis = ReturnType<typeof compileTsProgram>;

function againOnLoss<T>(use: () => T): T {
  try {
    return use();
  } catch (error) {
    if (!(error instanceof TypeScriptProcessLost)) throw error;
    return use();
  }
}

export function analyseWritten(
  text: string,
  fileName: string,
  imports: ImportHooks | undefined,
): WrittenAnalysis | undefined {
  const compile = (): WrittenAnalysis =>
    compileTsProgram(text, { fileName, requireDirective: true, emit: false, ...imports });
  try {
    return againOnLoss(compile);
  } catch (error) {
    if (error instanceof TypeScriptProcessLost || error instanceof CompilerNotInitialized)
      throw error;
    return undefined;
  }
}

export function ownSentences(
  analysis: WrittenAnalysis | undefined,
): readonly TsCompilerDiagnostic[] {
  return analysis?.result.diagnostics.filter((d) => d.fileName === analysis.hostName) ?? [];
}
