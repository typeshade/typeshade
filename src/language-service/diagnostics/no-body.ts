import type { FunctionDeclaration, SourceFile } from 'typescript/ast';
import {
  findAncestor,
  isFunctionDeclaration,
  isModuleBlock,
  isSourceFile,
} from 'typescript/ast/is';
import { nodeAtPosition } from '../positions.js';
import type { TypeshadeDiagnostic, TypeshadeTextSpan } from '../types.js';
import { spanOfNode } from './spans.js';
import type { DiagnosticFilterContext } from './types.js';

function signatureAt(
  sourceFile: SourceFile,
  span: TypeshadeTextSpan,
): FunctionDeclaration | undefined {
  const found = findAncestor(nodeAtPosition(sourceFile, span.start), isFunctionDeclaration);
  const container = found?.parent;
  if (found === undefined || found.body !== undefined || container === undefined) return undefined;
  return isSourceFile(container) || isModuleBlock(container) ? found : undefined;
}

function hasBody(signature: FunctionDeclaration): boolean {
  const { parent } = signature;
  if (!isSourceFile(parent) && !isModuleBlock(parent)) return false;
  return parent.statements.some(
    (s) =>
      isFunctionDeclaration(s) && s.body !== undefined && s.name?.text === signature.name?.text,
  );
}

export function sameFunctionWithNoBody(
  { sourceFile }: DiagnosticFilterContext,
  diagnostic: TypeshadeDiagnostic,
  error: TypeshadeDiagnostic,
): boolean {
  if (diagnostic.uri !== error.uri) return false;
  const signature = signatureAt(sourceFile, diagnostic.span);
  const refused = signatureAt(sourceFile, error.span);
  if (signature === undefined || refused === undefined) return false;
  const whole = spanOfNode(refused, sourceFile);
  return (
    whole.start === error.span.start &&
    whole.length === error.span.length &&
    signature.parent === refused.parent &&
    refused.name !== undefined &&
    signature.name?.text === refused.name.text &&
    !hasBody(refused)
  );
}
