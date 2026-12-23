import { argumentAt } from './call-sites.js';
import type { DiagnosticFilterContext, DiagnosticSpan } from './types.js';

export const MISSING_MEMBERS_CODES: ReadonlySet<number> = new Set([2739, 2740, 2741]);

export function ruleCodeOf(
  context: DiagnosticFilterContext,
  diagnostic: { readonly code: number | string; readonly span: DiagnosticSpan },
): number | string {
  const { code, span } = diagnostic;
  if (typeof code !== 'number' || !MISSING_MEMBERS_CODES.has(code)) return code;
  return argumentAt(context, span) === undefined ? 2322 : 2345;
}
