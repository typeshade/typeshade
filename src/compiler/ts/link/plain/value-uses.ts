import { SyntaxKind } from 'typescript/ast';
import type { Identifier, Node, SourceFile } from 'typescript/ast';
import {
  isExportDeclaration,
  isExportSpecifier,
  isExpressionWithTypeArguments,
  isHeritageClause,
  isIdentifier,
  isImportDeclaration,
  isInterfaceDeclaration,
  isTypeAliasDeclaration,
  isTypeNode,
} from 'typescript/ast/is';
import { isUse } from '../identifiers.js';

const isExtended = (node: Node): boolean =>
  isExpressionWithTypeArguments(node) &&
  isHeritageClause(node.parent) &&
  node.parent.token === SyntaxKind.ExtendsKeyword;

const isTypeSide = (node: Node): boolean =>
  isImportDeclaration(node) ||
  isInterfaceDeclaration(node) ||
  isTypeAliasDeclaration(node) ||
  (isExportDeclaration(node) && (node.isTypeOnly || node.moduleSpecifier !== undefined)) ||
  (isTypeNode(node) && !isExtended(node));

export function valueIdentifiers(sf: SourceFile, take: (id: Identifier) => void): void {
  const visit = (node: Node): void => {
    if (isTypeSide(node)) return;
    if (isExportSpecifier(node)) {
      const local = node.propertyName ?? node.name;
      if (!node.isTypeOnly && isIdentifier(local)) take(local);
      return;
    }
    if (isIdentifier(node) && isUse(node)) take(node);
    node.forEachChild((child) => void visit(child));
  };
  visit(sf);
}

export function namesUsedAsValues(sf: SourceFile): ReadonlySet<string> {
  const names = new Set<string>();
  valueIdentifiers(sf, (id) => names.add(id.text));
  return names;
}
