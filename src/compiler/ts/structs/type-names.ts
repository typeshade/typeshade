import type { Node, TypeNode, TypeReferenceNode } from 'typescript/ast';
import {
  isHeritageClause,
  isIdentifier,
  isTypeParameterDeclaration,
  isTypeReferenceNode,
} from 'typescript/ast/is';
import { attributeArgumentsOf, isAttributeType } from '../attribute-types.js';

export function eachTypeName(node: Node, f: (name: string) => void): void {
  if (isTypeReferenceNode(node) && isIdentifier(node.typeName) && !isHeritageClause(node.parent))
    f(node.typeName.text);
  const options = isAttributeType(node as TypeNode)
    ? attributeArgumentsOf(node as TypeReferenceNode).options
    : undefined;
  node.forEachChild((child) => {
    if (isTypeParameterDeclaration(child) || child === options) return;
    eachTypeName(child, f);
  });
}
