import type { CompilerNotInitialized } from '../../compiler/ts/program/not-initialized.js';
import type { TypeshadeDiagnostic } from '../types.js';

export function notInitializedDiagnostic(
  uri: string,
  error: CompilerNotInitialized,
): TypeshadeDiagnostic {
  const start = { line: 0, character: 0 };
  return {
    uri,
    range: { start, end: start },
    span: { start: 0, length: 0 },
    severity: 'error',
    message: error.message,
    code: error.code,
    source: 'typeshade',
  };
}
