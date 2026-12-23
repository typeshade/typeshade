import type { Node } from 'typescript/ast';
import {
  isClassLikeDeclaration,
  isEnumDeclaration,
  isInterfaceDeclaration,
  isTypeAliasDeclaration,
  isTypeParameterDeclaration,
} from 'typescript/ast/is';

export function isTypeOnlyDeclaration(node: Node | undefined): boolean {
  return (
    node !== undefined &&
    (isInterfaceDeclaration(node) ||
      isTypeAliasDeclaration(node) ||
      isTypeParameterDeclaration(node))
  );
}

export function declaresType(node: Node | undefined): boolean {
  return (
    isTypeOnlyDeclaration(node) ||
    (node !== undefined && (isClassLikeDeclaration(node) || isEnumDeclaration(node)))
  );
}
