// Implements: Rule 8.13 (docs/language-design.md; traced in reqs/).
import type { ClassElement, ClassLikeDeclaration } from 'typescript/ast';
import {
  isClassDeclaration,
  isGetAccessorDeclaration,
  isSetAccessorDeclaration,
} from 'typescript/ast/is';
import type { LoweringScope } from '../context.js';
import { namespaceBeside, valueDeclaredIn } from '../declared-name.js';
import type { CollectedStruct } from '../struct-model.js';
import { declaredNameOf } from '../syntax/declared-name.js';
import { bodiesOf } from './class-bodies.js';
import { isStaticMember } from './member-modifiers.js';
import { writtenMemberName } from './member-names.js';

export const staticsIn = (body: ClassLikeDeclaration, written: string): readonly ClassElement[] =>
  body.members.filter((m) => {
    const name = declaredNameOf(m);
    return name !== undefined && isStaticMember(m) && writtenMemberName(name) === written;
  });

export type StaticKind = 'getter' | 'setter' | 'other';

export function staticKindIn(body: ClassLikeDeclaration, written: string): StaticKind | undefined {
  const found = staticsIn(body, written);
  if (found.some(isGetAccessorDeclaration)) return 'getter';
  if (found.some(isSetAccessorDeclaration)) return 'setter';
  if (found.length > 0) return 'other';
  const beside = isClassDeclaration(body) ? namespaceBeside(body) : undefined;
  return beside !== undefined && valueDeclaredIn(beside, written) !== undefined
    ? 'other'
    : undefined;
}

export function staticKindOf(struct: CollectedStruct, written: string): StaticKind | undefined {
  for (const body of bodiesOf(struct)) {
    const kind = staticKindIn(body, written);
    if (kind !== undefined) return kind;
  }
  return undefined;
}

export const nearestStatic = (
  chain: readonly CollectedStruct[],
  written: string,
): CollectedStruct | undefined => chain.find((s) => staticKindOf(s, written) !== undefined);

export function nearestStaticOf(
  owner: string,
  written: string,
  scope: LoweringScope,
): { readonly owner: string; readonly kind: StaticKind } | undefined {
  const structs = scope.classOrigins();
  for (const name of [owner, ...scope.ancestorsOf(owner)]) {
    const struct = structs.find((s) => s.decl.name === name);
    const kind = struct === undefined ? undefined : staticKindOf(struct, written);
    if (kind !== undefined) return { owner: name, kind };
  }
  return undefined;
}
