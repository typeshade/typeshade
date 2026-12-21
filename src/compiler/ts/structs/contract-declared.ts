import { ts } from '../api/index.js';

export function declaresContractMember(members: readonly ts.TypeElement[]): boolean {
  return members.some(
    (m) =>
      ts.isMethodSignature(m) || ts.isGetAccessorDeclaration(m) || ts.isSetAccessorDeclaration(m),
  );
}
