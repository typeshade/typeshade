import type { Expression, Node } from 'typescript/ast';
import {
  isClassDeclaration,
  isEnumDeclaration,
  isIdentifier,
  isModuleDeclaration,
  isPropertyAccessExpression,
} from 'typescript/ast/is';
import { namespaceMemberOf } from '../file-function.js';
import { declarationOf } from '../lower/closures.js';

const holdsMembers = (node: Node | undefined): boolean =>
  node !== undefined &&
  (isModuleDeclaration(node) || isClassDeclaration(node) || isEnumDeclaration(node));

export function isStaticPath(path: Expression): boolean {
  if (isIdentifier(path)) return holdsMembers(declarationOf(path));
  return isPropertyAccessExpression(path) && holdsMembers(namespaceMemberOf(path));
}

export function isNamePath(path: Expression): boolean {
  if (isIdentifier(path)) return true;
  return (
    isPropertyAccessExpression(path) &&
    path.questionDotToken === undefined &&
    isIdentifier(path.name) &&
    isNamePath(path.expression)
  );
}
