import { SyntaxKind } from 'typescript/ast';
import type {
  Node,
  SourceFile,
  TypeNode,
  TypeReferenceNode,
  VariableDeclaration,
} from 'typescript/ast';
import {
  isIdentifier,
  isModuleBlock,
  isSourceFile,
  isTypeReferenceNode,
  isVariableDeclaration,
  isVariableDeclarationList,
  isVariableStatement,
} from 'typescript/ast/is';
import { declarationOf } from '../lower/closures.js';

export const isExternType = (type: TypeNode | undefined): type is TypeReferenceNode =>
  type !== undefined &&
  isTypeReferenceNode(type) &&
  isIdentifier(type.typeName) &&
  type.typeName.text === 'extern';

export function isHostGlobalDeclaration(node: Node): node is VariableDeclaration {
  if (!isVariableDeclaration(node) || !isExternType(node.type)) return false;
  const list = node.parent;
  if (!isVariableDeclarationList(list) || !isVariableStatement(list.parent)) return false;
  const holder = list.parent.parent;
  if (!isSourceFile(holder) && !isModuleBlock(holder)) return false;
  return list.parent.modifiers?.some((m) => m.kind === SyntaxKind.DeclareKeyword) ?? false;
}

export const declaresHostGlobal = (sourceFile: SourceFile, name: string): boolean =>
  sourceFile.statements.some(
    (s) =>
      isVariableStatement(s) &&
      s.declarationList.declarations.some(
        (d) => isHostGlobalDeclaration(d) && isIdentifier(d.name) && d.name.text === name,
      ),
  );

export function readsHostGlobalIn(node: Node): boolean {
  if (isIdentifier(node)) {
    const declared = declarationOf(node);
    if (declared !== undefined && isHostGlobalDeclaration(declared)) return true;
  }
  return node.forEachChild((child) => readsHostGlobalIn(child) || undefined) ?? false;
}
