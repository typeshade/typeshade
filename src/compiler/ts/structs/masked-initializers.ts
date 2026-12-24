import type { ClassExpression } from 'typescript/ast';
import { isPropertyDeclaration } from 'typescript/ast/is';
import { isStaticMember } from '../class-names/member-modifiers.js';
import { holdsFunction } from '../class-names/method-shape.js';
import { emittedMemberName, writtenMemberName } from '../class-names/member-names.js';
import type { FieldInit } from '../struct-model.js';
import type { ClassBuild } from './class-build.js';

export function initializersInOrder(
  { fields, fieldInits }: ClassBuild,
  mixins: readonly ClassExpression[],
): readonly FieldInit[] {
  if (mixins.length === 0) return fieldInits;
  const known = new Map(fieldInits.map((f) => [f.init, f]));
  const ofMixins = mixins.flatMap((body) =>
    body.members.filter(isPropertyDeclaration).flatMap((member): FieldInit[] => {
      const { initializer } = member;
      if (initializer === undefined || isStaticMember(member) || holdsFunction(member)) return [];
      const kept = known.get(initializer);
      if (kept !== undefined) {
        known.delete(initializer);
        return [kept];
      }
      const written = writtenMemberName(member.name);
      const field = fields.find(
        (f) => written !== undefined && f.name === emittedMemberName(written),
      );
      return field === undefined ? [] : [{ name: field.name, type: field.type, init: initializer }];
    }),
  );
  return [...ofMixins, ...known.values()];
}
