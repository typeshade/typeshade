// Implements: Rule 3.2 (docs/language-design.md; traced in reqs/).
import { stageOf } from '../../ir/index.js';
import type { ModuleDecl } from '../../ir/nodes.js';
import {
  freshSpelling,
  spellingsOf,
  spellsNothing,
  type TargetSpellings,
} from '../../spelling-plan.js';
import { namesInModule } from '../fresh-names.js';
import { spellModule } from '../spell-names.js';

const EMULATION_PREFIX = /^_(?:ph|Ph)/u;

export const takesEmulationName = (name: string): boolean => EMULATION_PREFIX.test(name);

export function clearEmulationNames(m: ModuleDecl): ModuleDecl {
  const authored = spellingsOf(m).glsl;
  const taken = namesInModule(m);
  const fresh = (names: Iterable<string>): Map<string, string> => {
    const out = new Map<string, string>();
    for (const name of new Set(names)) {
      if (!takesEmulationName(name)) continue;
      const spelling = freshSpelling(
        `ts${name}`,
        (c) => taken.has(c),
        () => false,
      );
      taken.add(spelling);
      out.set(name, spelling);
    }
    return out;
  };
  const renames: TargetSpellings = {
    ...authored,
    funcs: fresh(m.funcs.filter((f) => stageOf(f) === undefined).map((f) => f.name)),
    entries: new Map(),
    consts: fresh(m.consts.map((c) => c.name)),
    vars: fresh((m.vars ?? []).map((v) => v.name)),
    bindings: new Map(),
    overrides: new Map(),
    structs: fresh(m.structs.filter((s) => !authored.hostStructs.has(s.name)).map((s) => s.name)),
    members: new Map(),
    uniformBlocks: new Map(),
  };
  return spellsNothing(renames) ? m : spellModule(m, renames, 'glsl');
}
