import type { TsCompilerDiagnostic } from '../diagnostic.js';

const refusals = new WeakSet<TsCompilerDiagnostic>();

export function markValueRefusals(diagnostics: readonly TsCompilerDiagnostic[]): void {
  for (const d of diagnostics) refusals.add(d);
}

export const isValueRefusal = (d: TsCompilerDiagnostic): boolean => refusals.has(d);
