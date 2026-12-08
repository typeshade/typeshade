import type { ModuleDecl } from '../../ir/nodes.js';
import { freshLocal } from '../../backends/glsl/fresh-local.js';
import { plannedNames, spellingsOf } from '../../spelling-plan.js';
import { declaredNames } from '../kernel-lower-ir/names.js';
import { isHandle } from './textures.js';

export const wrapsBareUniform = (b: ModuleDecl['bindings'][number]): boolean =>
  b.space === 'uniform' && b.type.kind !== 'struct' && !isHandle(b.type);

export function uniformBlockNames(m: ModuleDecl): ReadonlyMap<string, string> {
  const taken = [...declaredNames(m), ...plannedNames(spellingsOf(m).glsl)];
  const out = new Map<string, string>();
  for (const b of m.bindings) {
    if (!wrapsBareUniform(b)) continue;
    const name = freshLocal(`_PhU_${b.name}`, taken);
    taken.push(name);
    out.set(b.name, name);
  }
  return out;
}
