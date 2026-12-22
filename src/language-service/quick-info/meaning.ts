import type { Node } from 'typescript/ast';
import {
  isInterfaceDeclaration,
  isQualifiedName,
  isTypeAliasDeclaration,
  isTypeParameterDeclaration,
  isTypeReferenceNode,
} from 'typescript/ast/is';

export type Meaning = 'value' | 'type';

export function meaningOf(node: Node): Meaning {
  let name: Node = node;
  while (isQualifiedName(name.parent)) name = name.parent;
  const parent = name.parent;
  if (isTypeReferenceNode(parent) && parent.typeName === name) return 'type';
  if (
    (isTypeAliasDeclaration(parent) ||
      isInterfaceDeclaration(parent) ||
      isTypeParameterDeclaration(parent)) &&
    parent.name === node
  ) {
    return 'type';
  }
  return 'value';
}
