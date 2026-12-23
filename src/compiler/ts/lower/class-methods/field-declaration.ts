import { SyntaxKind } from 'typescript/ast';
import type { PropertyDeclaration } from 'typescript/ast';
import { isPropertyDeclaration } from 'typescript/ast/is';
import { isStaticMember } from '../../class-names/member-modifiers.js';
import { emittedMemberName, writtenMemberName } from '../../class-names/member-names.js';
import type { CollectedStruct } from '../../struct-model.js';

export function declarationIn(
  cls: CollectedStruct,
  field: string,
): PropertyDeclaration | undefined {
  return cls.classNode?.members.filter(isPropertyDeclaration).find((m) => {
    const written = isStaticMember(m) ? undefined : writtenMemberName(m.name);
    return written !== undefined && emittedMemberName(written) === field;
  });
}

const GIVES_NO_FIELD: ReadonlySet<SyntaxKind> = new Set([
  SyntaxKind.DeclareKeyword,
  SyntaxKind.AbstractKeyword,
]);

export function isDeclaredWithoutValue(cls: CollectedStruct, field: string): boolean {
  const declared = declarationIn(cls, field);
  return (
    declared !== undefined &&
    declared.initializer === undefined &&
    declared.modifiers?.some((m) => GIVES_NO_FIELD.has(m.kind)) !== true
  );
}

export const isAbstractIn = (cls: CollectedStruct, field: string): boolean =>
  declarationIn(cls, field)?.modifiers?.some((m) => m.kind === SyntaxKind.AbstractKeyword) === true;
