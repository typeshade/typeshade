import type { ModuleDecl } from './nodes.js';
import { typeStructNames } from './collect-refs.js';
import { stageOf } from './nodes.js';
import { reachedStructs } from './reached-structs.js';

export function hostStructNames(m: ModuleDecl): ReadonlySet<string> {
  const starts = new Set<string>();
  for (const b of m.bindings) typeStructNames(b.type, starts);
  for (const f of m.funcs) {
    if (stageOf(f) === undefined) continue;
    for (const p of f.params) typeStructNames(p.type, starts);
    typeStructNames(f.ret, starts);
  }
  return reachedStructs(starts, new Map(m.structs.map((s) => [s.name, s])));
}
