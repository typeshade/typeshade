import { NodeFlags } from 'typescript/ast';
import type { Node, SourceFile } from 'typescript/ast';
import {
  isClassStaticBlockDeclaration,
  isFunctionLikeDeclaration,
  isModuleDeclaration,
  isVariableDeclarationList,
} from 'typescript/ast/is';
import { boundNames } from './local-names.js';

const BLOCK_SCOPED = NodeFlags.Let | NodeFlags.Const | NodeFlags.Using;

export function hoistedNames(sf: SourceFile): readonly string[] {
  const names: string[] = [];
  const visit = (node: Node): void => {
    if (
      isFunctionLikeDeclaration(node) ||
      isClassStaticBlockDeclaration(node) ||
      isModuleDeclaration(node)
    ) {
      return;
    }
    if (isVariableDeclarationList(node) && (node.flags & BLOCK_SCOPED) === 0) {
      for (const declaration of node.declarations) names.push(...boundNames(declaration.name));
    }
    node.forEachChild((child) => void visit(child));
  };
  visit(sf);
  return names;
}
