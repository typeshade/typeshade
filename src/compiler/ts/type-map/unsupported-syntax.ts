import type { SourceFile, TypeNode } from 'typescript/ast';

export function unsupportedTypeSyntax(typeNode: TypeNode, sourceFile: SourceFile): string {
  return `Unsupported type syntax "${typeNode.getText(sourceFile)}".`;
}
