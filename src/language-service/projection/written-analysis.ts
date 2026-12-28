import type { TsCompilerDiagnostic } from '../../compiler/ts/diagnostic.js';
import type { ImportHooks } from '../../compiler/ts/link.js';
import {
  againAfterRestart,
  CompilerNotInitialized,
  type CompilerStop,
} from '../../compiler/ts/program/not-initialized.js';
import { TypeScriptProcessLost } from '../../compiler/ts/program/transport-failure.js';
import { compileTsProgram } from '../../compiler/ts/source-file.js';

export type WrittenAnalysis = ReturnType<typeof compileTsProgram>;

const STOPS_BEFORE_START: ReadonlySet<CompilerStop> = new Set(['not-initialized', 'no-build']);

function hostHasNoCompiler(error: unknown): boolean {
  return error instanceof CompilerNotInitialized && STOPS_BEFORE_START.has(error.stop);
}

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
  try {
    return againAfterRestart(() =>
      againOnLoss(() =>
        compileTsProgram(text, { fileName, requireDirective: true, emit: false, ...imports }),
      ),
    );
  } catch (error) {
    if (hostHasNoCompiler(error)) throw error;
    return undefined;
  }
}

export function ownSentences(analysis: WrittenAnalysis): readonly TsCompilerDiagnostic[] {
  return analysis.result.diagnostics.filter((d) => d.fileName === analysis.hostName);
}
