import { SyntaxKind } from 'typescript/ast';
import type { ClassLikeDeclaration, PropertyDeclaration } from 'typescript/ast';
import { isPropertyDeclaration } from 'typescript/ast/is';
import { bodiesOf } from '../../class-names/class-bodies.js';
import { isStaticMember } from '../../class-names/member-modifiers.js';
import { emittedMemberName, writtenMemberName } from '../../class-names/member-names.js';
import type { CollectedStruct } from '../../struct-model.js';

export function declarationInBody(
  body: ClassLikeDeclaration,
  field: string,
): PropertyDeclaration | undefined {
  return body.members.filter(isPropertyDeclaration).find((m) => {
    const written = isStaticMember(m) ? undefined : writtenMemberName(m.name);
    return written !== undefined && emittedMemberName(written) === field;
  });
}

export const declarationIn = (
  cls: CollectedStruct,
  field: string,
): PropertyDeclaration | undefined =>
  bodiesOf(cls)
    .map((body) => declarationInBody(body, field))
    .find((declared) => declared !== undefined);

const GIVES_NO_FIELD: ReadonlySet<SyntaxKind> = new Set([
  SyntaxKind.DeclareKeyword,
  SyntaxKind.AbstractKeyword,
]);

export const givesNoValue = (declared: PropertyDeclaration | undefined): boolean =>
  declared !== undefined &&
  declared.initializer === undefined &&
  declared.modifiers?.some((m) => GIVES_NO_FIELD.has(m.kind)) !== true;

export const isAbstractIn = (cls: CollectedStruct, field: string): boolean =>
  declarationIn(cls, field)?.modifiers?.some((m) => m.kind === SyntaxKind.AbstractKeyword) === true;
