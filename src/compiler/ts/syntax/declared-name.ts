import type { Node, PropertyName } from 'typescript/ast';
import {
  isEnumMember,
  isFunctionDeclaration,
  isFunctionExpression,
  isGetAccessorDeclaration,
  isMethodDeclaration,
  isMethodSignatureDeclaration,
  isPropertyDeclaration,
  isPropertySignatureDeclaration,
  isSetAccessorDeclaration,
} from 'typescript/ast/is';

export function declaredNameOf(node: Node | undefined): PropertyName | undefined {
  if (node === undefined) return undefined;
  return isFunctionDeclaration(node) ||
    isFunctionExpression(node) ||
    isPropertyDeclaration(node) ||
    isMethodDeclaration(node) ||
    isGetAccessorDeclaration(node) ||
    isSetAccessorDeclaration(node) ||
    isPropertySignatureDeclaration(node) ||
    isMethodSignatureDeclaration(node) ||
    isEnumMember(node)
    ? node.name
    : undefined;
}
