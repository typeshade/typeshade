import ts from 'typescript';
import { nodeAtPosition } from '../positions.js';
import type { TypeshadeDiagnostic } from '../types.js';
import { spanOfNode } from './spans.js';
import type { DiagnosticFilterContext } from './types.js';

export function sameFunctionWithNoBody(
  context: DiagnosticFilterContext,
  diagnostic: TypeshadeDiagnostic,
  error: TypeshadeDiagnostic,
): boolean {
  const { sourceFile } = context;
  const signature = nodeAtPosition(sourceFile, diagnostic.span.start).parent;
  if (diagnostic.uri !== error.uri || !ts.isFunctionDeclaration(signature)) return false;
  const container = signature.parent;
  if (!ts.isSourceFile(container) && !ts.isModuleBlock(container)) return false;
  return container.statements.some((st) => {
    if (!ts.isFunctionDeclaration(st) || st.body !== undefined) return false;
    if (st.name?.text !== signature.name?.text) return false;
    const whole = spanOfNode(st, sourceFile);
    return whole.start === error.span.start && whole.length === error.span.length;
  });
}
