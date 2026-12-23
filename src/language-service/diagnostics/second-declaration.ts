import { isClassDeclaration, isInterfaceDeclaration } from 'typescript/ast/is';
import { nodeAtPosition } from '../positions.js';
import type { TypeshadeDiagnostic } from '../types.js';
import { spanOfNode } from './spans.js';
import type { DiagnosticFilterContext } from './types.js';

export function sameSecondDeclaration(
  context: DiagnosticFilterContext,
  diagnostic: TypeshadeDiagnostic,
  error: TypeshadeDiagnostic,
): boolean {
  const { sourceFile } = context;
  const member = nodeAtPosition(sourceFile, diagnostic.span.start).parent;
  const owner = member?.parent;
  if (diagnostic.uri !== error.uri || owner === undefined) return false;
  if (!isInterfaceDeclaration(owner) && !isClassDeclaration(owner)) return false;
  if (owner.name === undefined) return false;
  const name = spanOfNode(owner.name, sourceFile);
  return name.start === error.span.start && name.length === error.span.length;
}
