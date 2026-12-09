import type { StructDecl } from '../ir/nodes.js';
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
 *    no `bool`, no handle type, no two-row matrix and no runtime-sized array.
 *  - `storage`: the std430 layout, present when every field is host-shareable under std430:
 *    no `bool` and no handle type. A runtime-sized array is valid as the last field.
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

const COMPILER_MADE = /^(_Pad16_|DF64Vec|DF64Mat)/;

const isEntryInterface = (s: StructDecl): boolean =>
  s.fields.some((f) => {
    const io = ioAttrOf(f);
    return io.location !== undefined || io.builtin !== undefined;
  });

/** The structs of a module that a host fills memory by: the author's own, and not only an
 *  entry's interface. The structs the compiler adds at emit are not in the module, and a name
 *  they reserve is left out. */
export function reflectedStructs(
  structs: ReadonlyMap<string, StructDecl>,
  wgsl: TargetSpellings,
): ReflectedStruct[] {
  return [...structs.values()]
    .filter((s) => !COMPILER_MADE.test(s.name) && !isEntryInterface(s))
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
