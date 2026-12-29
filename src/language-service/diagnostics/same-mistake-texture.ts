import type { TypeshadeDiagnostic } from '../types.js';
import { argumentAt } from './call-sites.js';
import { spanOfNode, within } from './spans.js';
import type { DiagnosticFilterContext } from './types.js';

export function sameTextureArgumentMistake(
  context: DiagnosticFilterContext,
  diagnostic: TypeshadeDiagnostic,
  error: TypeshadeDiagnostic,
): boolean {
  if (diagnostic.uri !== error.uri) return false;
  if (!error.message.includes(' on a texture_storage_')) return false;
  if (within(diagnostic.span, error.span) || within(error.span, diagnostic.span)) return true;
  const failed = argumentAt(context, diagnostic.span);
  return failed?.index === 0 && within(error.span, spanOfNode(failed.call, context.sourceFile));
}
