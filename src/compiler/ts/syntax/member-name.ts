import type { ClassElement, PropertyName, TypeElement } from 'typescript/ast';
import {
  isGetAccessorDeclaration,
  isMethodDeclaration,
  isMethodSignatureDeclaration,
  isPropertyDeclaration,
  isPropertySignatureDeclaration,
  isSetAccessorDeclaration,
} from 'typescript/ast/is';

export function memberNameOf(member: ClassElement | TypeElement): PropertyName | undefined {
  return isPropertyDeclaration(member) ||
    isMethodDeclaration(member) ||
    isGetAccessorDeclaration(member) ||
    isSetAccessorDeclaration(member) ||
    isPropertySignatureDeclaration(member) ||
    isMethodSignatureDeclaration(member)
    ? member.name
    : undefined;
}
