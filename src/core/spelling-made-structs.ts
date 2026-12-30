// Implements: Rule 3.2 (docs/language-design.md; traced in reqs/).

import type { ModuleDecl } from './ir/index.js';
import { moduleDeclaredNames } from './ir/declared-names.js';
import { entryFieldNames, looseFieldNames } from './passes/fresh-names.js';
import { collectLocals } from './passes/opt/expr-utils.js';

const MADE_STRUCTS = [2, 3, 4].flatMap((n) => [`DF64Vec${n}`, `DF64Mat${n}`]);

export function takenMadeStructs(m: ModuleDecl): readonly string[] {
  const written = new Set([...moduleDeclaredNames(m), ...looseFieldNames(m)]);
  for (const f of m.funcs) {
    for (const p of f.params) written.add(p.name);
    for (const field of entryFieldNames(m, f)) written.add(field);
    collectLocals(f.body, written);
  }
  return MADE_STRUCTS.filter((name) => written.has(name));
}
