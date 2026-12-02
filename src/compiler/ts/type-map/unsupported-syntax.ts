import ts from 'typescript';

export function unsupportedTypeSyntax(typeNode: ts.TypeNode, sourceFile: ts.SourceFile): string {
  const text = typeNode.getText(sourceFile);
  const base = `Unsupported type syntax "${text}".`;
  if (!ts.isTypeLiteralNode(typeNode)) return base;
  return (
    `${base} An object type needs a name where a type stands: declare it once with a type alias, ` +
    `and write that name in its place (Rule 4.2).`
  );
}
