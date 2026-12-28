import type { StructDecl } from '../ir/nodes.js';
import { isCompilerStruct } from '../ir/compiler-structs.js';
import { ioAttrOf } from '../ir/entry-io.js';
import { emittedName, type TargetSpellings } from '../spelling-plan.js';
import { hasValidLayout, structLayout, type StructLayout } from './layout.js';

/** One struct of a module with the byte layout it has under each rule where that layout is
 *  valid: an entry of {@link Reflection.structs}. A struct needs no binding to be listed, so a
 *  module that holds only helpers still gives a host its offsets. The layout depends on the
 *  address space (Rule 6.8), and the two are not always equal, so each is its own member.
 *
 *  - `name`: the authored name, the one a host reads by.
 *  - `emitted`: the WGSL spelling (Rule 11.10).
 *  - `uniform`: the std140 layout, present when every field is host-shareable under std140:
 *    no `bool`, no handle type, no two-row matrix, no runtime-sized array, no `atomic` and no array
 *    of arrays, alone or inside a nested struct or an array (WGSL allows no atomic in the uniform
 *    address space, and the compiler refuses an array of arrays in a uniform).
 *  - `storage`: the std430 layout, present when every field is host-shareable under std430:
 *    no `bool` and no handle type. A runtime-sized array is valid as the last field, and an `atomic`
 *    is valid.
 *
 *  A struct with a runtime-sized array as its last field has `storage` and no `uniform`.
 *
 *  Exported from `typeshade`.
 */
export interface ReflectedStruct {
  readonly name: string;
  readonly emitted: string;
  readonly uniform?: StructLayout;
  readonly storage?: StructLayout;
}

const isEntryInterface = (s: StructDecl): boolean =>
  s.fields.some((f) => {
    const io = ioAttrOf(f);
    return io.location !== undefined || io.builtin !== undefined;
  });

export function reflectedStructs(
  structs: ReadonlyMap<string, StructDecl>,
  wgsl: TargetSpellings,
): ReflectedStruct[] {
  return [...structs.values()]
    .filter((s) => !isEntryInterface(s) && !isCompilerStruct(s))
    .map((s) => ({
      name: s.name,
      emitted: emittedName(wgsl.structs, s.name),
      ...(hasValidLayout(s, 'std140', structs)
        ? { uniform: structLayout(s, 'std140', structs, wgsl) }
        : {}),
      ...(hasValidLayout(s, 'std430', structs)
        ? { storage: structLayout(s, 'std430', structs, wgsl) }
        : {}),
    }));
}
