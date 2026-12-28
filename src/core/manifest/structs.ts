import type { ModuleDecl } from '../ir/nodes.js';
import { isCompilerStruct } from '../ir/compiler-structs.js';
import { typeKey } from '../ir/types.js';
import { emittedName, type TargetSpellings } from '../spelling-plan.js';
import type { Pack } from '../manifest-types.js';
import type { ReflectedStruct } from '../reflect/structs.js';

export function packStructs(
  m: ModuleDecl,
  wgsl: TargetSpellings,
  listed: readonly ReflectedStruct[],
): Pack['structs'] {
  const layouts = new Map(listed.map((s) => [s.name, s]));
  return m.structs
    .filter((s) => !isCompilerStruct(s))
    .map((s) => {
      const layout = layouts.get(s.name);
      return {
        name: s.name,
        emitted: emittedName(wgsl.structs, s.name),
        fields: s.fields.map((f) => ({
          name: f.name,
          emitted: emittedName(wgsl.members, f.name),
          type: typeKey(f.type),
        })),
        ...(layout?.uniform !== undefined ? { uniform: layout.uniform } : {}),
        ...(layout?.storage !== undefined ? { storage: layout.storage } : {}),
      };
    });
}
