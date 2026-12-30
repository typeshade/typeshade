import type { ModuleDecl, StructDecl } from '../../ir/nodes.js';
import { layoutOf } from '../../manifest/layout.js';
import { packLayout } from '../../manifest-types.js';
import { freshLocal } from '../../backends/glsl/fresh-local.js';
import { plannedNames, spellingsOf } from '../../spelling-plan.js';
import { declaredNames } from '../kernel-lower-ir/names.js';
import { GlComputeError } from './constants.js';
import { isHandle } from '../caller-memory.js';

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

export function programUniforms(
  pm: ModuleDecl,
  read: ReadonlySet<string>,
  structs: ReadonlyMap<string, StructDecl>,
  structBlocks: ReadonlyMap<string, { readonly block: string }>,
  blockNames: ReadonlyMap<string, string>,
) {
  return pm.bindings
    .filter((b) => b.space === 'uniform' && read.has(b.name) && !isHandle(b.type))
    .map((b) => {
      const layout = layoutOf(b.type, 'std140', structs);
      if ('none' in layout) throw new GlComputeError(`uniform '${b.name}': ${layout.none}`);
      return {
        name: b.name,
        block:
          b.type.kind === 'struct'
            ? (structBlocks.get(b.name)?.block ?? b.type.name)
            : blockNames.get(b.name)!,
        layout: packLayout(layout),
      };
    });
}
