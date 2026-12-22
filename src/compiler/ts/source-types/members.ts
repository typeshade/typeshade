import { SyntaxKind } from 'typescript/ast';
import type { Expression, Node, SourceFile } from 'typescript/ast';
import {
  isConstructorDeclaration,
  isElementAccessExpression,
  isGetAccessorDeclaration,
  isIdentifier,
  isMethodDeclaration,
  isMethodSignatureDeclaration,
  isParameterDeclaration,
  isPrivateIdentifier,
  isPropertyAccessExpression,
  isPropertyDeclaration,
  isPropertySignatureDeclaration,
} from 'typescript/ast/is';
import { bare } from '../object-reference/places.js';
import { fileRunTable } from '../source-file/run-state.js';

export function membersNamed(name: string, sourceFile: SourceFile): readonly Node[] {
  let byName = MEMBERS.get(sourceFile);
  if (byName === undefined) {
    byName = new Map();
    const index = byName;
    const visit = (n: Node): void => {
      if (
        (isPropertyDeclaration(n) ||
          isPropertySignatureDeclaration(n) ||
          isGetAccessorDeclaration(n) ||
          isMethodDeclaration(n) ||
          isMethodSignatureDeclaration(n) ||
          (isParameterDeclaration(n) &&
            isConstructorDeclaration(n.parent) &&
            n.modifiers?.length)) &&
        n.name !== undefined &&
        (isIdentifier(n.name) || isPrivateIdentifier(n.name))
      ) {
        const list = index.get(n.name.text) ?? [];
        list.push(n);
        index.set(n.name.text, list);
      }
      n.forEachChild(visit);
    };
    visit(sourceFile);
    MEMBERS.set(sourceFile, byName);
  }
  return byName.get(name) ?? [];
}

const MEMBERS = fileRunTable<Map<string, Node[]>>();

function isField(name: string, sourceFile: SourceFile): boolean {
  const members = membersNamed(name, sourceFile);
  return (
    members.length > 0 &&
    members.every(
      (m) =>
        isPropertyDeclaration(m) || isPropertySignatureDeclaration(m) || isParameterDeclaration(m),
    )
  );
}

export function isPlainPlace(e: Expression, sourceFile: SourceFile): boolean {
  let at = bare(e);
  for (;;) {
    if (isIdentifier(at) || at.kind === SyntaxKind.ThisKeyword) return true;
    if (isPropertyAccessExpression(at)) {
      if (!isField(at.name.text, sourceFile)) return false;
      at = bare(at.expression);
    } else if (isElementAccessExpression(at)) at = bare(at.expression);
    else return false;
  }
}
