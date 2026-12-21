import type { TypeElement } from 'typescript/ast';
import {
  isGetAccessorDeclaration,
  isMethodSignatureDeclaration,
  isSetAccessorDeclaration,
} from 'typescript/ast/is';

export function declaresContractMember(members: readonly TypeElement[]): boolean {
  return members.some(
    (m) =>
      isMethodSignatureDeclaration(m) || isGetAccessorDeclaration(m) || isSetAccessorDeclaration(m),
  );
}
