import { SyntaxKind } from 'typescript/ast';
import type { Node, SignatureDeclaration, SourceFile, TypeNode } from 'typescript/ast';
import { isArrayTypeNode } from 'typescript/ast/is';
import { projectedAnnotationStarts } from './abstract-const.js';

export const isInferredNumberType = (type: TypeNode): boolean =>
  type.kind === SyntaxKind.NumberKeyword ||
  (isArrayTypeNode(type) && type.elementType.kind === SyntaxKind.NumberKeyword);

export function hasNoWrittenType(
  decl: { readonly type?: TypeNode; readonly name: Node },
  sourceFile: SourceFile,
): boolean {
  return (
    decl.type === undefined ||
    isInferredNumberType(decl.type) ||
    projectedAnnotationStarts(sourceFile)?.has(decl.name.getEnd()) === true
  );
}

export function hasNoWrittenResult(fn: SignatureDeclaration, sourceFile: SourceFile): boolean {
  if (fn.type === undefined || fn.type.kind === SyntaxKind.NumberKeyword) return true;
  const starts = projectedAnnotationStarts(sourceFile);
  if (starts === undefined) return false;
  const colon = sourceFile.text.lastIndexOf(':', fn.type.getStart(sourceFile));
  return starts.has(colon);
}
