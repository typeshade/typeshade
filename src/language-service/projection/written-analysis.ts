import type { TsCompilerDiagnostic } from '../../compiler/ts/diagnostic.js';
import type { ImportHooks } from '../../compiler/ts/link.js';
import {
  CompilerNotInitialized,
  type CompilerStop,
} from '../../compiler/ts/program/not-initialized.js';
import { TypeScriptProcessLost } from '../../compiler/ts/program/transport-failure.js';
import { compileTsProgram } from '../../compiler/ts/source-file.js';

export type WrittenAnalysis = ReturnType<typeof compileTsProgram>;

const STOPS_OF_ONE_SOURCE: ReadonlySet<CompilerStop> = new Set(['failed-once', 'too-deep']);

function stopsEverySource(error: unknown): boolean {
  return error instanceof CompilerNotInitialized && !STOPS_OF_ONE_SOURCE.has(error.stop);
}

function hasStartedAgain(error: unknown): boolean {
  return (
    error instanceof TypeScriptProcessLost ||
    (error instanceof CompilerNotInitialized && error.stop === 'failed-once')
  );
}

function againAfterRestart<T>(use: () => T): T {
  try {
    return use();
  } catch (error) {
    if (!hasStartedAgain(error)) throw error;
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
      compileTsProgram(text, { fileName, requireDirective: true, emit: false, ...imports }),
    );
  } catch (error) {
    if (stopsEverySource(error)) throw error;
    return undefined;
  }
}

export function ownSentences(analysis: WrittenAnalysis): readonly TsCompilerDiagnostic[] {
  return analysis.result.diagnostics.filter((d) => d.fileName === analysis.hostName);
}
