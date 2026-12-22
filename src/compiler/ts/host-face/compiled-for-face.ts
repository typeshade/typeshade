import { notInitializedDiagnostic } from '../not-initialized-results.js';
import { unlessNotInitialized } from '../program/not-initialized.js';
import { compileTsProgram } from '../source-file.js';
import type { HostedCompile } from '../source-file/program-types.js';
import type { HostFace, HostFaceOptions } from './contracts.js';

export type CompiledForFace = HostedCompile | { readonly refused: HostFace };

export function compiledForFace(source: string, options: HostFaceOptions): CompiledForFace {
  return unlessNotInitialized<CompiledForFace>(
    () =>
      compileTsProgram(source, {
        fileName: options.fileName,
        requireDirective: true,
        ...(options.readDocument ? { readDocument: options.readDocument } : {}),
        ...(options.resolveImport ? { resolveImport: options.resolveImport } : {}),
      }),
    (error) => ({
      refused: {
        diagnostics: [notInitializedDiagnostic(error, options.fileName)],
        files: [options.fileName],
      },
    }),
  );
}
