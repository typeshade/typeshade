import type { SourceFile } from 'typescript/ast';
import { isArrayLiteralExpression, isIdentifier, isVariableDeclaration } from 'typescript/ast/is';
import type { Checker } from 'typescript/sync';
import { TS_CODES } from '../../compiler/ts/codes.js';
import { nodeAtPosition } from '../positions.js';
import type { TypeshadeDiagnostic } from '../types.js';
import { spanOfNode } from './spans.js';

export function repeatsRefusedListUses(
  context: { readonly sourceFile: SourceFile; readonly checker: Checker | undefined },
  diagnostic: TypeshadeDiagnostic,
  compilerErrors: readonly TypeshadeDiagnostic[],
): boolean {
  if (diagnostic.source !== 'typescript' || diagnostic.code !== 2345) return false;
  if (context.checker === undefined) return false;
  const argument = nodeAtPosition(context.sourceFile, diagnostic.span.start);
  if (!isIdentifier(argument)) return false;
  const declaration = context.checker.getSymbolAtLocation(argument)?.valueDeclaration?.resolve();
  if (
    declaration === undefined ||
    !isVariableDeclaration(declaration) ||
    declaration.initializer === undefined ||
    !isArrayLiteralExpression(declaration.initializer)
  ) {
    return false;
  }
  const name = spanOfNode(declaration.name, declaration.getSourceFile());
  return compilerErrors.some(
    (error) =>
      error.code === TS_CODES.TYPE_MISMATCH &&
      error.span.start === name.start &&
      error.span.length === name.length,
  );
}
