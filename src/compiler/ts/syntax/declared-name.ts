import type { Node, PropertyName } from 'typescript/ast';
import {
  isEnumMember,
  isFunctionDeclaration,
  isFunctionExpression,
  isGetAccessorDeclaration,
  isIdentifier,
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

export function identifierNameOf(node: Node | undefined): string | undefined {
  const name = declaredNameOf(node);
  return name !== undefined && isIdentifier(name) ? name.text : undefined;
}
