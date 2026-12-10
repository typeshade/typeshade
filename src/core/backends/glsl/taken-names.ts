import type { ModuleDecl } from '../../ir/index.js';
import { collectLocals } from '../../passes/opt/expr-utils.js';
import { RESERVED_WORDS } from '../../reserved-words.js';
import { glslVertexInputName } from '../../spelling-entry-io.js';

export function takenGlslNames(m: ModuleDecl): Set<string> {
  const taken = new Set<string>(RESERVED_WORDS);
  for (const c of m.consts) taken.add(c.name);
  for (const b of m.bindings) taken.add(b.name);
  for (const o of m.overrides ?? []) taken.add(o.name);
  for (const v of m.vars ?? []) taken.add(v.name);
  for (const x of m.externs ?? []) taken.add(x.spelling?.glsl ?? x.name);
  for (const s of m.structs) {
    taken.add(s.name);
    for (const f of s.fields) taken.add(f.name).add(glslVertexInputName(f.name));
  }
  for (const f of m.funcs) {
    taken.add(f.name);
    for (const p of f.params) taken.add(p.name);
    collectLocals(f.body, taken);
  }
  return taken;
}
