// Implements: Rule 3.2 (docs/language-design.md; traced in reqs/).

import type { ModuleDecl, OverrideDecl } from '../../ir/index.js';
import { bodyHasRaw } from '../../passes/opt/expr-utils.js';
import { spellModule } from '../../passes/spell-names.js';
import { freshSpelling } from '../../passes/variable-names.js';
import { glslCannotSpell } from '../../reserved-words.js';
import {
  collisionSet,
  inheritSpellings,
  spellingsOf,
  type TargetSpellings,
} from '../../spelling-plan.js';
import { glslType } from './spelling.js';

export interface OverrideConstants {
  readonly module: ModuleDecl;
  readonly constantOf: ReadonlyMap<string, string>;
}

const renamingOverrides = (overrides: ReadonlyMap<string, string>): TargetSpellings => {
  const none = new Map<string, never>();
  return {
    funcs: none,
    entries: none,
    consts: none,
    vars: none,
    bindings: none,
    overrides,
    structs: none,
    members: none,
    hostStructs: new Set(),
    uniformBlocks: none,
  };
};

export const overridesAsMacros = (module: ModuleDecl): OverrideConstants => ({
  module,
  constantOf: new Map(),
});

export function readOverridesAsConstants(m: ModuleDecl): OverrideConstants {
  if (!m.overrides?.length || m.funcs.some((f) => bodyHasRaw(f.body))) return overridesAsMacros(m);
  const constantOf = new Map<string, string>();
  const taken = collisionSet(m, 'glsl');
  for (const { block, member } of spellingsOf(m).glsl.uniformBlocks.values())
    taken.add(block).add(member);
  for (const { name } of m.overrides) {
    const constant = freshSpelling(`ov_${name}`, (c) => taken.has(c), glslCannotSpell);
    taken.add(constant);
    constantOf.set(name, constant);
  }
  const read = spellModule(m, renamingOverrides(constantOf), 'glsl');
  return { module: inheritSpellings({ ...read, overrides: m.overrides }, m), constantOf };
}

export function overrideLines(
  o: OverrideDecl,
  define: string,
  constantOf: ReadonlyMap<string, string>,
): string {
  const constant = constantOf.get(o.name);
  if (constant === undefined) return define;
  const precision = o.type.kind === 'scalar' && o.type.scalar === 'bool' ? '' : 'highp ';
  return `${define}\nconst ${precision}${glslType(o.type)} ${constant} = ${o.name};\n#undef ${o.name}`;
}
