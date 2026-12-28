// Implements: Rule 8.13 (docs/language-design.md; traced in reqs/).
import type { ClassElement, ClassLikeDeclaration, Node } from 'typescript/ast';
import {
  isClassDeclaration,
  isGetAccessorDeclaration,
  isSetAccessorDeclaration,
} from 'typescript/ast/is';
import { namespaceBeside, valueDeclaredIn } from '../declared-name.js';
import type { CollectedStruct } from '../struct-model.js';
import { nodeRunTable } from '../source-file/run-state.js';
import { declaredNameOf } from '../syntax/declared-name.js';
import { bodiesOf } from './class-bodies.js';
import { isStaticMember } from './member-modifiers.js';
import { writtenMemberName } from './member-names.js';

export type StaticKind = 'getter' | 'setter' | 'member' | 'merged';

export interface FoundStatic {
  readonly body: ClassLikeDeclaration;
  readonly kind: StaticKind;
  readonly declared: readonly Node[];
}

export const isAccessorKind = (kind: StaticKind | undefined): boolean =>
  kind === 'getter' || kind === 'setter';

const statics = nodeRunTable<ClassLikeDeclaration, ReadonlyMap<string, readonly ClassElement[]>>();

function staticsByName(body: ClassLikeDeclaration): ReadonlyMap<string, readonly ClassElement[]> {
  const had = statics.get(body);
  if (had !== undefined) return had;
  const out = new Map<string, ClassElement[]>();
  for (const m of body.members) {
    const name = isStaticMember(m) ? declaredNameOf(m) : undefined;
    const written = name && writtenMemberName(name);
    if (written !== undefined) out.set(written, [...(out.get(written) ?? []), m]);
  }
  statics.set(body, out);
  return out;
}

export const staticsIn = (body: ClassLikeDeclaration, written: string): readonly ClassElement[] =>
  staticsByName(body).get(written) ?? [];

export function staticIn(body: ClassLikeDeclaration, written: string): FoundStatic | undefined {
  const declared = staticsIn(body, written);
  if (declared.some(isGetAccessorDeclaration)) return { body, kind: 'getter', declared };
  if (declared.some(isSetAccessorDeclaration)) return { body, kind: 'setter', declared };
  if (declared.length > 0) return { body, kind: 'member', declared };
  const beside = isClassDeclaration(body) ? namespaceBeside(body) : undefined;
  const merged = beside && valueDeclaredIn(beside, written);
  return merged && { body, kind: 'merged', declared: [merged] };
}

export function nearestIn(
  bodies: readonly ClassLikeDeclaration[],
  written: string,
): FoundStatic | undefined {
  for (const [at, body] of bodies.entries()) {
    const found = staticIn(body, written);
    if (found === undefined) continue;
    const above = found.kind === 'merged' ? nearestIn(bodies.slice(at + 1), written) : undefined;
    return isAccessorKind(above?.kind) ? above : found;
  }
  return undefined;
}

export function nearestStatic(
  chain: readonly CollectedStruct[],
  written: string,
): (FoundStatic & { readonly struct: CollectedStruct }) | undefined {
  const found = nearestIn(chain.flatMap(bodiesOf), written);
  const struct = found && chain.find((s) => bodiesOf(s).includes(found.body));
  return struct && { ...found, struct };
}
