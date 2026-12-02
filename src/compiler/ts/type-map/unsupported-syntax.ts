import type ts from 'typescript';

export function unsupportedTypeSyntax(typeNode: ts.TypeNode, sourceFile: ts.SourceFile): string {
  return `Unsupported type syntax "${typeNode.getText(sourceFile)}".`;
}
