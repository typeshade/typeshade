import type { ModuleDecl } from '../ir/index.js';
import { spellingsOf } from '../spelling-plan.js';

const FRESH_SUFFIX = /_\d*$/;

export interface KeptNames {
  readonly stems: ReadonlySet<string>;
  keepsDeclaration(name: string): boolean;
  keepsLocal(name: string): boolean;
}

export function namesOfThePlan(m: ModuleDecl): KeptNames {
  const respelled = new Set<string>();
  const stems = new Set<string>();
  const plan = spellingsOf(m);
  for (const t of [plan.wgsl, plan.glsl]) {
    for (const map of [t.entries, t.bindings, t.overrides, t.structs, t.members])
      for (const [authored, spelled] of map) {
        respelled.add(authored);
        stems.add(spelled.replace(FRESH_SUFFIX, ''));
      }
    for (const { block, member } of t.uniformBlocks.values())
      for (const name of [block, member]) stems.add(name.replace(FRESH_SUFFIX, ''));
  }
  const keepsLocal = (name: string): boolean =>
    FRESH_SUFFIX.test(name) && stems.has(name.replace(FRESH_SUFFIX, ''));
  const spellings = [plan.wgsl, plan.glsl].flatMap((t) => [t.funcs, t.consts]);
  return {
    stems,
    keepsLocal,
    keepsDeclaration: (name) =>
      respelled.has(name) ||
      [name, ...spellings.map((map) => map.get(name) ?? name)].some(keepsLocal),
  };
}
