import type { ConstructorDeclaration } from 'typescript/ast';
import type { CollectedStruct } from '../../struct-model.js';

export function effectiveCtor(
  struct: CollectedStruct,
  byName: ReadonlyMap<string, CollectedStruct>,
): { node: ConstructorDeclaration; owner: CollectedStruct } | undefined {
  const seen = new Set<string>();
  const walk = (
    s: CollectedStruct | undefined,
  ): { node: ConstructorDeclaration; owner: CollectedStruct } | undefined => {
    if (!s || seen.has(s.decl.name)) return undefined;
    seen.add(s.decl.name);
    if (s.members?.ctor) return { node: s.members.ctor, owner: s };
    for (const base of s.bases ?? []) {
      const hit = walk(byName.get(base));
      if (hit) return hit;
    }
    return undefined;
  };
  return walk(struct);
}
