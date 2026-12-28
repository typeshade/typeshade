import {
  SyntaxKind,
  type AccessorDeclaration,
  type ConstructorDeclaration,
  type MethodDeclaration,
  type Node,
  type PropertyDeclaration,
} from 'typescript/ast';
import {
  isAccessorDeclaration,
  isClassLikeDeclaration,
  isConstructorDeclaration,
  isMethodDeclaration,
  isPropertyDeclaration,
  isSourceFile,
} from 'typescript/ast/is';

export type ThisOwner =
  MethodDeclaration | AccessorDeclaration | ConstructorDeclaration | PropertyDeclaration;

export class CallersObject {
  readonly shown = 'this';
}

export const isThisOwner = (key: Node | CallersObject | string): key is ThisOwner =>
  typeof key !== 'string' &&
  !(key instanceof CallersObject) &&
  (isMethodDeclaration(key) ||
    isAccessorDeclaration(key) ||
    isConstructorDeclaration(key) ||
    isPropertyDeclaration(key));

export const isOuterThis = (key: Node | CallersObject): key is ThisOwner | CallersObject =>
  key instanceof CallersObject || isThisOwner(key);

const isStatic = (member: ThisOwner): boolean =>
  member.modifiers?.some((m) => m.kind === SyntaxKind.StaticKeyword) === true;

export function thisOwnerOf(node: Node | undefined): ThisOwner | undefined {
  for (let at = node; at !== undefined; at = at.parent) {
    if (isThisOwner(at)) return isStatic(at) ? undefined : at;
    if (isClassLikeDeclaration(at) || isSourceFile(at)) return undefined;
  }
  return undefined;
}
