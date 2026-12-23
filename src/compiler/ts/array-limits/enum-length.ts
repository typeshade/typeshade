import type { EntityName, EnumDeclaration } from 'typescript/ast';
import { isEnumDeclaration, isIdentifier, isQualifiedName } from 'typescript/ast/is';
import { declarationNamed } from '../lower/array-constructor/constant-named.js';
import { evaluated } from '../lower/array-constructor/field-length.js';

function valueOfMember(owner: EnumDeclaration, name: string): number | undefined {
  let next: number | undefined = 0;
  for (const member of owner.members) {
    const value: number | undefined =
      member.initializer === undefined ? next : evaluated(member.initializer)?.value;
    if (isIdentifier(member.name) && member.name.text === name) return value;
    next = value === undefined ? undefined : value + 1;
  }
  return undefined;
}

export function enumLength(name: EntityName): { readonly value: number | undefined } | undefined {
  if (!isQualifiedName(name)) return undefined;
  const owner = declarationNamed(name.left);
  return owner !== undefined && isEnumDeclaration(owner)
    ? { value: valueOfMember(owner, name.right.text) }
    : undefined;
}
