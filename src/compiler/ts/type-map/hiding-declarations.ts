// Implements: Rule 4.2 (docs/language-design.md; traced in reqs/).

import type { Identifier, Node, SourceFile } from 'typescript/ast';
import {
  isClassLikeDeclaration,
  isEnumDeclaration,
  isIdentifier,
  isImportClause,
  isImportEqualsDeclaration,
  isImportSpecifier,
  isInterfaceDeclaration,
  isSourceFile,
  isTypeAliasDeclaration,
  isTypeParameterDeclaration,
} from 'typescript/ast/is';
import { RETIRED_VAR_WRAPPER, isLibraryTypeName } from '../type-map.js';
import { isModule, lexicalTypeNames, unreadBuiltinDeclarations } from './builtin-declarations.js';

const REFUSED_BESIDE_ITS_FILE = 'extern';

export const isReadBySpelling = (name: string): boolean =>
  name !== REFUSED_BESIDE_ITS_FILE && (isLibraryTypeName(name) || name === RETIRED_VAR_WRAPPER);

const declaresType = (node: Node): boolean =>
  isClassLikeDeclaration(node) ||
  isInterfaceDeclaration(node) ||
  isTypeAliasDeclaration(node) ||
  isEnumDeclaration(node) ||
  isTypeParameterDeclaration(node);

export function hidingDeclarations(sourceFile: SourceFile): readonly Identifier[] {
  const module = isModule(sourceFile);
  const out: Identifier[] = [];
  const visit = (node: Node): void => {
    const name = (node as { readonly name?: Node }).name;
    if (
      declaresType(node) &&
      name !== undefined &&
      isIdentifier(name) &&
      isReadBySpelling(name.text) &&
      (module || !isSourceFile(node.parent))
    )
      out.push(name);
    node.forEachChild(visit);
  };
  visit(sourceFile);
  return out;
}

export const readHidingDeclarations = (sourceFile: SourceFile): readonly Identifier[] => {
  const hiding = hidingDeclarations(sourceFile);
  if (hiding.length === 0) return hiding;
  return unreadBuiltinDeclarations(sourceFile, lexicalTypeNames()).length > 0 ? [] : hiding;
};

export function hiddenLibraryTypes(sourceFile: SourceFile): ReadonlySet<string> {
  const hidden = new Set(readHidingDeclarations(sourceFile).map((name) => name.text));
  const visit = (node: Node): void => {
    const imports =
      isImportSpecifier(node) || isImportClause(node) || isImportEqualsDeclaration(node);
    if (imports && node.name !== undefined && isIdentifier(node.name)) {
      if (isReadBySpelling(node.name.text)) hidden.add(node.name.text);
    }
    node.forEachChild(visit);
  };
  sourceFile.statements.forEach(visit);
  return hidden;
}
