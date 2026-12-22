import type { Node, SourceFile } from 'typescript/ast';
import {
  isClassDeclaration,
  isEnumDeclaration,
  isInterfaceDeclaration,
  isTypeAliasDeclaration,
  isVariableDeclaration,
} from 'typescript/ast/is';

export interface Edit {
  readonly start: number;
  readonly end: number;
  readonly text: string;
}

export function declaredTypeNames(sf: SourceFile): Set<string> {
  const declared = new Set<string>();
  const visitDeclared = (n: Node): void => {
    if (
      (isClassDeclaration(n) ||
        isInterfaceDeclaration(n) ||
        isTypeAliasDeclaration(n) ||
        isEnumDeclaration(n)) &&
      n.name !== undefined
    )
      declared.add(n.name.text);
    n.forEachChild(visitDeclared);
  };
  visitDeclared(sf);
  return declared;
}

export function bangedLocalEdits(sf: SourceFile, edits: Edit[]): number {
  let changes = 0;
  const visitLocals = (n: Node): void => {
    if (isVariableDeclaration(n) && n.exclamationToken !== undefined) {
      const bang = n.exclamationToken;
      edits.push({ start: bang.getStart(sf), end: bang.getEnd(), text: '' });
      changes++;
    }
    n.forEachChild(visitLocals);
  };
  visitLocals(sf);
  return changes;
}
