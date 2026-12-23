import type { ClassDeclaration, ClassElement, SourceFile } from 'typescript/ast';
import { isIdentifier, isPropertyDeclaration } from 'typescript/ast/is';
import { isStaticMember } from '../../class-names/member-modifiers.js';
import { declaredNameOf } from '../../syntax/declared-name.js';

export function namedStatics(decl: ClassDeclaration): ClassElement[] {
  return decl.members.filter((m) => {
    const name = declaredNameOf(m);
    return isStaticMember(m) && name !== undefined && isIdentifier(name);
  });
}

export const staticNameOf = (
  member: ClassElement | undefined,
  sourceFile: SourceFile,
): string | undefined =>
  member === undefined ? undefined : declaredNameOf(member)?.getText(sourceFile);

export function isStaticsOnly(decl: ClassDeclaration): boolean {
  const instanceField = decl.members.some((m) => isPropertyDeclaration(m) && !isStaticMember(m));
  return !instanceField && namedStatics(decl).length > 0;
}

export function firstStatic(decl: ClassDeclaration): ClassElement | undefined {
  const statics = namedStatics(decl);
  return statics.find(isPropertyDeclaration) ?? statics[0];
}

export function namespaceStaticSentence(shown: string, className: string, member: string): string {
  return (
    `"${shown}" is a class inside a namespace, and a shader does not read the static members ` +
    `of one ("${shown}.${member}"). Declare "${className}" at the top level of the file and ` +
    `use "${className}.${member}".`
  );
}
