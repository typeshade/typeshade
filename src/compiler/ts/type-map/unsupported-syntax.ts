import type { ts } from '../api/index.js';

export function unsupportedTypeSyntax(typeNode: ts.TypeNode, sourceFile: ts.SourceFile): string {
  return `Unsupported type syntax "${typeNode.getText(sourceFile)}".`;
}
