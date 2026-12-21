import { ts } from './api/index.js';
import { projectedAnnotationStarts } from './abstract-const.js';

export const isInferredNumberType = (type: ts.TypeNode): boolean =>
  type.kind === ts.SyntaxKind.NumberKeyword ||
  (ts.isArrayTypeNode(type) && type.elementType.kind === ts.SyntaxKind.NumberKeyword);

export function hasNoWrittenType(
  decl: { readonly type?: ts.TypeNode; readonly name: ts.Node },
  sourceFile: ts.SourceFile,
): boolean {
  return (
    decl.type === undefined ||
    isInferredNumberType(decl.type) ||
    projectedAnnotationStarts(sourceFile)?.has(decl.name.getEnd()) === true
  );
}

export function hasNoWrittenResult(
  fn: ts.SignatureDeclaration,
  sourceFile: ts.SourceFile,
): boolean {
  if (fn.type === undefined || fn.type.kind === ts.SyntaxKind.NumberKeyword) return true;
  const starts = projectedAnnotationStarts(sourceFile);
  if (starts === undefined) return false;
  const colon = sourceFile.text.lastIndexOf(':', fn.type.getStart(sourceFile));
  return starts.has(colon);
}
