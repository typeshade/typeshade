import type { Identifier, Node } from 'typescript/ast';
import {
  isBindingElement,
  isBreakOrContinueStatement,
  isClassDeclaration,
  isClassExpression,
  isEnumDeclaration,
  isEnumMember,
  isExportSpecifier,
  isFunctionDeclaration,
  isFunctionExpression,
  isGetAccessorDeclaration,
  isIdentifier,
  isImportClause,
  isImportEqualsDeclaration,
  isImportSpecifier,
  isInterfaceDeclaration,
  isLabeledStatement,
  isMethodDeclaration,
  isMethodSignatureDeclaration,
  isModuleDeclaration,
  isNamespaceExport,
  isNamespaceImport,
  isParameterDeclaration,
  isPropertyAccessExpression,
  isPropertyAssignment,
  isPropertyDeclaration,
  isPropertySignatureDeclaration,
  isQualifiedName,
  isSetAccessorDeclaration,
  isShorthandPropertyAssignment,
  isTypeAliasDeclaration,
  isTypeParameterDeclaration,
  isVariableDeclaration,
} from 'typescript/ast/is';

export function isUse(id: Identifier): boolean {
  const p = id.parent;
  if (p === undefined) return false;
  if (isPropertyAccessExpression(p)) return p.name !== id;
  if (isQualifiedName(p)) return p.right !== id;
  if (isShorthandPropertyAssignment(p)) return true;
  if (isBindingElement(p)) return p.name !== id && p.propertyName !== id;
  if (
    isPropertyAssignment(p) ||
    isPropertyDeclaration(p) ||
    isPropertySignatureDeclaration(p) ||
    isMethodDeclaration(p) ||
    isMethodSignatureDeclaration(p) ||
    isGetAccessorDeclaration(p) ||
    isSetAccessorDeclaration(p) ||
    isEnumMember(p) ||
    isParameterDeclaration(p) ||
    isVariableDeclaration(p) ||
    isFunctionDeclaration(p) ||
    isFunctionExpression(p) ||
    isClassDeclaration(p) ||
    isClassExpression(p) ||
    isInterfaceDeclaration(p) ||
    isTypeAliasDeclaration(p) ||
    isEnumDeclaration(p) ||
    isModuleDeclaration(p) ||
    isTypeParameterDeclaration(p) ||
    isImportSpecifier(p) ||
    isExportSpecifier(p) ||
    isNamespaceImport(p) ||
    isNamespaceExport(p) ||
    isImportClause(p) ||
    isImportEqualsDeclaration(p) ||
    isLabeledStatement(p) ||
    isBreakOrContinueStatement(p)
  ) {
    return (p as { name?: Node }).name !== id;
  }
  return true;
}

export function identifiersIn(node: Node, out: Identifier[] = []): Identifier[] {
  if (isIdentifier(node)) out.push(node);
  node.forEachChild((child) => void identifiersIn(child, out));
  return out;
}
