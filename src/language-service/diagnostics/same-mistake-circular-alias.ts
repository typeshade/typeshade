import { findAncestor, isIdentifier, isTypeAliasDeclaration } from 'typescript/ast/is';
import { isCircularAliasSentence } from '../../compiler/ts/type-map/circular-alias-sentence.js';
import { aliasCirclesOf } from '../../compiler/ts/type-map/circular-aliases.js';
import { nodeAtPosition } from '../positions.js';
import type { TypeshadeDiagnostic } from '../types.js';
import type { DiagnosticFilterContext } from './types.js';

export function sameCircularAlias(
  { sourceFile }: DiagnosticFilterContext,
  diagnostic: TypeshadeDiagnostic,
  error: TypeshadeDiagnostic,
): boolean {
  if (diagnostic.uri !== error.uri) return false;
  if (!isCircularAliasSentence(error.message)) return false;
  const told = nodeAtPosition(sourceFile, diagnostic.span.start);
  const refused = findAncestor(
    nodeAtPosition(sourceFile, error.span.start),
    isTypeAliasDeclaration,
  );
  if (!isIdentifier(told) || refused === undefined) return false;
  return (
    told.text === refused.name.text ||
    aliasCirclesOf(sourceFile).some(
      ({ names }) => names.has(told.text) && names.has(refused.name.text),
    )
  );
}
