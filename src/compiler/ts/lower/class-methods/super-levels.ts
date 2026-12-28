import type { ClassLikeDeclaration, ConstructorDeclaration, Node } from 'typescript/ast';
import { isPropertyDeclaration } from 'typescript/ast/is';
import { bodiesOf } from '../../class-names/class-bodies.js';
import { isStaticMember } from '../../class-names/member-modifiers.js';
import { writtenMemberName } from '../../class-names/member-names.js';
import { staticIn } from '../../class-names/static-member.js';
import { writtenStaticFields } from '../../class-names.js';
import { mergedConstant } from '../../class-names/static-fields.js';
import { mixinShown } from '../../mixins.js';
import type { CollectedStruct } from '../../struct-model.js';
import { fieldOf, isFieldFunction, memberNameOf } from '../../structs/field-function.js';
import { declaredNameOf } from '../../syntax/declared-name.js';
import { memberFunctionsOf } from './member-lookup.js';
import type { MemberFunction } from './model.js';

export interface SuperLevel {
  readonly struct: CollectedStruct;
  readonly body: ClassLikeDeclaration | undefined;
}

export const bodyHolding = (node: MemberFunction | ConstructorDeclaration): Node =>
  isFieldFunction(node) ? fieldOf(node).parent : node.parent;

export function levelsAbove(
  from: CollectedStruct,
  body: Node | undefined,
  ancestors: readonly CollectedStruct[],
): readonly SuperLevel[] {
  const levels = (struct: CollectedStruct): SuperLevel[] => {
    const bodies = bodiesOf(struct);
    return bodies.length === 0
      ? [{ struct, body: undefined }]
      : bodies.map((b) => ({ struct, body: b }));
  };
  const own = levels(from);
  const at = own.findIndex((l) => l.body === body);
  return [...own.slice(at < 0 ? own.length : at + 1), ...ancestors.flatMap(levels)];
}

const isAt = (level: SuperLevel, m: MemberFunction): boolean =>
  level.body === undefined || bodyHolding(m) === level.body;

const isFieldOfMixin = ({ struct, body }: SuperLevel, m: MemberFunction): boolean =>
  isFieldFunction(m) && body !== undefined && body !== struct.classNode;

const isReplaced = ({ struct }: SuperLevel, m: MemberFunction): boolean =>
  struct.members?.replaced?.includes(m) === true;

export function membersAt(
  level: SuperLevel,
  member: string,
  isStatic: boolean,
): readonly MemberFunction[] {
  return [...memberFunctionsOf(level.struct), ...(level.struct.members?.replaced ?? [])].filter(
    (m) =>
      isAt(level, m) &&
      isStaticMember(m) === isStatic &&
      (isStatic || !isFieldOfMixin(level, m)) &&
      writtenMemberName(memberNameOf(m)) === member,
  );
}

const declaresNamed = (body: ClassLikeDeclaration, member: string): boolean =>
  body.members.some((m) => {
    const name = declaredNameOf(m);
    return name !== undefined && writtenMemberName(name) === member;
  });

export function staticFieldAt({ struct, body }: SuperLevel, member: string): boolean {
  if (body === undefined) return false;
  return (
    body.members.some(
      (m) => isPropertyDeclaration(m) && isStaticMember(m) && writtenMemberName(m.name) === member,
    ) ||
    (body === struct.classNode && mergedConstant(struct.classNode, member) !== undefined)
  );
}

export function replacedStaticAt(
  level: SuperLevel,
  member: string,
  from: CollectedStruct,
): string | undefined {
  const { struct, body } = level;
  if (body === undefined || body === struct.classNode || !staticFieldAt(level, member)) {
    return undefined;
  }
  const mixin = `the mixin "${mixinShown(body)}"`;
  const bodies = bodiesOf(struct);
  if (
    bodies
      .slice(0, bodies.indexOf(body))
      .some((b) => declaresNamed(b, member) || staticIn(b, member) !== undefined)
  ) {
    return (
      `${mixin}, and a declaration over the mixin replaces it. A shader keeps one static of a ` +
      `name here, so there is no value of the mixin to reach. Rename one of them.`
    );
  }
  const { classNode } = struct;
  const written = `${classNode?.name?.text ?? ''}.${member}`;
  return struct === from && writtenStaticFields(body.getSourceFile()).has(written)
    ? `${mixin}, and an assignment gives "${classNode!.name!.text}" a static "${member}" of its ` +
        `own. A shader keeps one static of a name here, so reading the one of the mixin is not ` +
        `supported yet. Rename one of them.`
    : undefined;
}

export const superOwnerName = (level: SuperLevel, m: MemberFunction): string =>
  isReplaced(level, m) && level.body !== undefined
    ? `${level.struct.decl.name}_${mixinShown(level.body).replace('(…)', '')}`
    : level.struct.decl.name;
