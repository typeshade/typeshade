import type { Node, SourceFile } from 'typescript/ast';
import {
  isArrowFunction,
  isClassLikeDeclaration,
  isConstructorDeclaration,
  isFunctionExpression,
  isIdentifier,
  isPrivateIdentifier,
  isPropertyAssignment,
  isPropertyDeclaration,
  isVariableDeclaration,
} from 'typescript/ast/is';
import { isCodeSignature } from '../syntax/code-signature.js';
import { declaredNameOf } from '../syntax/declared-name.js';

const writtenIn = (name: Node): string =>
  isIdentifier(name) || isPrivateIdentifier(name) ? name.text : name.getText();

const inClass = (declaration: Node, name: string): string => {
  const holder = declaration.parent;
  return isClassLikeDeclaration(holder) && holder.name !== undefined
    ? `${holder.name.text}.${name}`
    : name;
};

function declaredName(node: Node): string | undefined {
  if (!isCodeSignature(node)) return undefined;
  if (isArrowFunction(node) || isFunctionExpression(node)) {
    const holder = node.parent;
    return isVariableDeclaration(holder) ||
      isPropertyDeclaration(holder) ||
      isPropertyAssignment(holder)
      ? inClass(holder, writtenIn(holder.name))
      : isFunctionExpression(node)
        ? node.name?.text
        : undefined;
  }
  if (isConstructorDeclaration(node)) return inClass(node, 'constructor');
  const name = declaredNameOf(node);
  return name === undefined ? undefined : inClass(node, writtenIn(name));
}

export function authorNameOf(node: Node | undefined): string | undefined {
  for (let n = node; n !== undefined; n = n.parent) {
    const name = declaredName(n);
    if (name !== undefined) return name;
  }
  return undefined;
}

export function innermostAt(sourceFile: SourceFile, position: number): Node {
  const down = (node: Node): Node =>
    node.forEachChild((child) =>
      child.getStart(sourceFile) <= position && position < child.end ? down(child) : undefined,
    ) ?? node;
  return down(sourceFile);
}
