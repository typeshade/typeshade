import { ts } from '../api/index.js';
import { attributeArgumentsOf, isAttributeType } from '../attribute-types.js';

export function eachTypeName(node: ts.Node, f: (name: string) => void): void {
  if (ts.isTypeReferenceNode(node) && ts.isIdentifier(node.typeName)) f(node.typeName.text);
  const options = isAttributeType(node as ts.TypeNode)
    ? attributeArgumentsOf(node as ts.TypeReferenceNode).options
    : undefined;
  node.forEachChild((child) => {
    if (ts.isTypeParameterDeclaration(child) || child === options) return;
    eachTypeName(child, f);
  });
}
