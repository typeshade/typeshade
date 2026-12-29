import { SyntaxKind } from 'typescript/ast';
import type { Expression, Node, PropertyAccessExpression, SourceFile } from 'typescript/ast';
import {
  findAncestor,
  isClassLikeDeclaration,
  isConstructorDeclaration,
  isElementAccessExpression,
  isFunctionDeclaration,
  isFunctionExpression,
  isGetAccessorDeclaration,
  isIdentifier,
  isMethodDeclaration,
  isMethodSignatureDeclaration,
  isParameterDeclaration,
  isPrivateIdentifier,
  isPropertyAccessExpression,
  isPropertyDeclaration,
  isPropertySignatureDeclaration,
  isSetAccessorDeclaration,
} from 'typescript/ast/is';
import { isFieldOfALiteral } from '../object-reference/literal-members.js';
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
    (members.length > 0 || isFieldOfALiteral(name, sourceFile)) &&
    members.every(
      (m) =>
        isPropertyDeclaration(m) || isPropertySignatureDeclaration(m) || isParameterDeclaration(m),
    )
  );
}

export function isPlainPlace(
  e: Expression,
  sourceFile: SourceFile,
  objectOfCall: (e: Expression) => Expression | undefined = () => undefined,
): boolean {
  let at = bare(e);
  for (;;) {
    if (isIdentifier(at) || at.kind === SyntaxKind.ThisKeyword) return true;
    if (isPropertyAccessExpression(at)) {
      if (!isField(at.name.text, sourceFile)) return false;
      at = bare(at.expression);
    } else if (isElementAccessExpression(at)) at = bare(at.expression);
    else {
      const object = objectOfCall(at);
      if (object === undefined) return false;
      at = bare(object);
    }
  }
}

const bindsThis = (n: Node): boolean =>
  isMethodDeclaration(n) ||
  isGetAccessorDeclaration(n) ||
  isSetAccessorDeclaration(n) ||
  isConstructorDeclaration(n) ||
  isPropertyDeclaration(n) ||
  isFunctionDeclaration(n) ||
  isFunctionExpression(n);

export function fieldsRead(x: PropertyAccessExpression, sourceFile: SourceFile): readonly Node[] {
  const members = membersNamed(x.name.text, sourceFile);
  const receiver = bare(x.expression);
  if (receiver.kind !== SyntaxKind.ThisKeyword) return members;
  const owner = findAncestor(receiver, bindsThis)?.parent;
  if (owner === undefined || !isClassLikeDeclaration(owner)) return members;
  const own = members.filter((m) => m.parent === owner || m.parent.parent === owner);
  return own.length > 0 ? own : members;
}
