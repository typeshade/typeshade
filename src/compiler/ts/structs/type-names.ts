import ts from 'typescript';

export function eachTypeName(node: ts.Node, f: (name: string) => void): void {
  if (ts.isTypeReferenceNode(node) && ts.isIdentifier(node.typeName)) f(node.typeName.text);
  node.forEachChild((child) => {
    if (ts.isTypeParameterDeclaration(child)) return;
    eachTypeName(child, f);
  });
}
