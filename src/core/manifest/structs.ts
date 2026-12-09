import type { ModuleDecl } from '../ir/nodes.js';
import { typeKey } from '../ir/types.js';
import { emittedName, type TargetSpellings } from '../spelling-plan.js';
import type { Pack } from '../manifest-types.js';

export function packStructs(m: ModuleDecl, wgsl: TargetSpellings): Pack['structs'] {
  return m.structs.map((s) => ({
    name: s.name,
    emitted: emittedName(wgsl.structs, s.name),
    fields: s.fields.map((f) => ({
      name: f.name,
      emitted: emittedName(wgsl.members, f.name),
      type: typeKey(f.type),
    })),
  }));
}
