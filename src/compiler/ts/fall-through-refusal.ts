import { TS_CODES } from './codes.js';
import type { TsCompilerDiagnostic } from './diagnostic.js';

export const FALL_THROUGH_TAIL =
  'but a path reaches the end of its body without a "return". Return a value on every path.';

const isFallThrough = (d: TsCompilerDiagnostic): boolean =>
  d.code === TS_CODES.RETURN_SHAPE && d.message.endsWith(FALL_THROUGH_TAIL);

export function dropFallThroughBesideErrors(diagnostics: TsCompilerDiagnostic[]): void {
  if (!diagnostics.some((d) => d.category === 'error' && !isFallThrough(d))) return;
  const kept = diagnostics.filter((d) => !isFallThrough(d));
  diagnostics.splice(0, diagnostics.length, ...kept);
}
