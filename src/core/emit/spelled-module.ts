import type { Backend } from '../backend.js';
import type { ModuleDecl } from '../ir/nodes.js';
import { renameTargetOf } from '../passes/rename-predeclared.js';
import { spellModule } from '../passes/spell-names.js';
import { inheritSpellings, spellingsOf } from '../spelling-plan.js';

export function spelledFor(lowered: ModuleDecl, be: Backend): ModuleDecl {
  const target = renameTargetOf(be.id);
  if (target === undefined) return lowered;
  return inheritSpellings(spellModule(lowered, spellingsOf(lowered)[target], target), lowered);
}
