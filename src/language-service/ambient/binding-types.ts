import { docOf } from '../docs/doc-of.js';
import { STORAGE_BUFFER_ACCESS as COMPILER_STORAGE_BUFFER_ACCESS } from '../../compiler/ts/bindings.js';
import { FUNCTION_DOCS } from '../docs.js';
import { renderJSDoc } from './type-docs.js';

export const STORAGE_BUFFER_ACCESS: readonly string[] = COMPILER_STORAGE_BUFFER_ACCESS;

const storageBufferAccessUnion = COMPILER_STORAGE_BUFFER_ACCESS.map((w) => `'${w}'`).join(' | ');

export const BINDING_TYPES_DTS = `/** How a shader may touch a storage BUFFER, in WGSL's own two words: \`var<storage, read>\` and
 * \`var<storage, read_write>\`. It is not {@link StorageAccess}, a storage TEXTURE's
 * \`'write' | 'read' | 'read_write'\`: a storage buffer has no write-only mode, so the editor
 * refuses \`storage<T, "write">\` here rather than leaving it for the compiler to answer.
 * \`read\` is WGSL's own default for the address space, so it is the default here. The word list
 * is the compiler's own (\`STORAGE_BUFFER_ACCESS\` in \`bindings.ts\`, which \`ambient.ts\`
 * re-exports), so the words this union admits and the words the front end reads cannot drift. */
type StorageBufferAccess = ${storageBufferAccessUnion}

/** The READ-ONLY VIEW of a binding's value type: every named field, every numeric lane and
 * every index signature is \`readonly\`, all the way down, and the brand keys are left exactly
 * as declared.
 *
 * ONE homomorphic mapped type does the whole job. \`K in keyof T\` is what keeps it homomorphic,
 * so an index signature stays an index signature (\`array<T, N>\`'s \`[index: number]: T\` becomes
 * \`readonly [index: number]: ...\`, which is what draws TS2542 on \`src[0] = 1.\`) and an
 * optional property stays optional (\`[arrayTag]?\`, so \`const xs: array<f32, 3> = [1., 2., 3.]\`
 * still compiles). \`K extends string | number\` is what RECURSES: a named field, a numeric lane
 * and an index signature each go through \`ReadView\` again, while the SYMBOL-keyed brand
 * (\`[arrayTag]\`, \`[vecTag]\`, \`[matTag]\`, \`[atomicTag]\`, the texture tags)
 * passes through as \`T[K]\`. Mapping a brand rewrites the tuple inside it and the view stops
 * being a view of its own type: measured, \`readonly [f32, 4]\` came back as an object with
 * \`0\`/\`1\`/\`length\` keys, \`array<f32, 4>\` stopped being assignable to \`array<f32, 4>\` and
 * \`length(p.offset)\` reported TS2345.
 *
 * The view goes ALL THE WAY DOWN because WGSL's access mode covers the whole binding: a
 * struct's array field, an array's struct element, a vector component and a matrix column are
 * each a place in the same buffer, so leaving one writable is a disagreement with the lowering
 * and not a simplification. Measured, one level deep left six writes green that the compiler
 * refuses: \`b.w[0] = 1.\`, \`xs[0].q = 1.\`, \`p.offset.x = 1.\`, \`src[0].x = 1.\`,
 * \`bs[0].w[1] = 1.\` and \`ms[0][1].y = 1.\`.
 *
 * THREE ARMS STOP THE RECURSION, and each was measured rather than assumed.
 * A scalar is a value, not a container: \`f32\` is \`number & { [f32Tag]?: true }\` and \`bool\` is
 * \`boolean\`, and a mapped type over either drops the \`number\` and takes every arithmetic
 * operator with it.
 * A method is a call signature, which no mapped type preserves. Without this arm \`cam.scaled\`
 * measured as \`{}\` with zero call signatures, and because \`lib: []\` leaves \`{}\` with no
 * "not callable" error to report, \`cam.scaled(2.)\` typed silently as \`any\`: the "no false
 * positives, but no real checking either" failure the \`Pick\` note above records. The view
 * therefore stops at the method boundary; a method body that writes \`this\` is the compiler's
 * to refuse, since the access mode belongs to the binding and not to the method.
 * A class with a \`private\`, \`protected\` or \`#x\` member is itself (#3564). \`keyof\` leaves such
 * a member out, so every mapped type of the class loses it, and TypeScript then refuses the view
 * where the class is expected (TS2345). The projection of a file gives such a class a \`symbol\`
 * index signature (\`projection/hidden-members.ts\`), and \`symbol extends keyof T\` reads it. A
 * condition that compares the types of the members would read the type of each getter, and a
 * getter that reads the binding of its own class would be a circle (TS2502). A write to a public
 * field of such a class is the compiler's to refuse (TS8005). */
type ReadView<T> = T extends number | boolean
  ? T
  : T extends (...args: never[]) => unknown
    ? T
    : symbol extends keyof T
      ? T
      : { readonly [K in keyof T]: K extends string | number ? ReadView<T[K]> : T[K] }

/** A uniform binding is read-only in WGSL and in the surface (\`"use typeshade"\` surface section
 * 7), so its value type is always the read view: \`u.scale = 1.\` draws TS2540 in the editor and
 * no longer waits for the compiler's TS8005. Still transparent where it matters: \`bindings.ts\`
 * unwraps the wrapper once, and every read of a field, element or component types exactly as it
 * did before. */
type uniform<T> = ReadView<T>
/** A storage binding takes its access mode as a TYPE ARGUMENT, the way WGSL spells it:
 * \`storage<T>\` is inferred from the program (change 0114, S3), and \`"read_write"\` keeps
 * \`var<storage, read_write>\`. The declaration keyword does not carry it, because a \`const\`
 * array in TypeScript forbids rebinding and permits \`arr[0] = 1\`, so \`declare let\` never meant
 * read_write to a reader. \`read_write\` hands back \`T\` itself, which is why \`out[gid.x] = 1.\`
 * in a compute kernel reports no TS2542 (ambient.test.ts, "a storage array is writable in the
 * editor, as it is in the compiler"). */
type storage<T, A extends StorageBufferAccess = 'read_write'> = A extends 'read_write' ? T : ReadView<T>
/** THE SLOT THE CALL FORM MAY NAME. \`bindings.ts\` reads a bare number as the binding, two
 * numbers as the group and the binding, and an object literal as \`{ group, binding }\`; these
 * declarations took NO parameters, so every call form that named its slot was
 * \`TS2554 Expected 0 arguments, but got 1\` in the editor on a program the compiler accepts —
 * including the line the retired-\`{ access }\` refusal quotes back. The parameters are written
 * inline rather than as a named type, because a name here is a name an author can write
 * (\`surface-names.test.ts\`) and this is a shape, not a vocabulary word. */
${renderJSDoc(docOf(FUNCTION_DOCS, 'uniform'))}
declare function uniform<T>(slot?: number | { group?: number; binding?: number }, binding?: number): ReadView<T>
${renderJSDoc(docOf(FUNCTION_DOCS, 'storage'))}
declare function storage<T, A extends StorageBufferAccess = 'read_write'>(slot?: number | { group?: number; binding?: number }, binding?: number): A extends 'read_write' ? T : ReadView<T>

/** Specialization constants (#8 A7). TRANSPARENT, which \`uniform<T>\` no longer is: an
 * override's value arrives when the pipeline is built and a function body reads it as a plain
 * value of its type, so there is nothing here to make read-only. A write to one is refused by
 * the compiler alone, \`TS8005 Cannot assign to "x" — it is an override constant, set by the
 * pipeline.\` */
type override<T> = T

type extern<T> = ReadView<T>

declare const atomicTag: unique symbol
/** An atomic integer in storage memory (roadmap 0.2 item 4). Opaque, like a texture handle:
 * the value is reached only through \`atomicLoad\`, \`atomicStore\` and the read-modify-write
 * builtins, which is what the compiler enforces. It is declared inside a storage binding
 * (\`declare const bins: storage<array<atomic<u32>>, "read_write">\`), never as a local or a
 * parameter. An \`atomic<vec2u>\` holds a 64-bit unsigned value (\`x\` is the low word, \`y\` the
 * high word) in a read_write storage binding only, and takes \`atomicStoreMax\` and
 * \`atomicStoreMin\` alone. An atomic is written through a call, so a read binding's atomic is refused by the
 * compiler and not by \`ReadView\`: the brand is a single symbol key, and the view of it is the
 * type itself. */
type atomic<T extends u32 | i32 | vec2u = u32> = { readonly [atomicTag]: T }

/** Workgroup memory (roadmap 0.2 item 5, #82). \`let tile: workgroup<array<f32, 64>>\` is one
 * workgroup's shared memory, zero at the start of each workgroup and shared by its invocations.
 * TRANSPARENT, which \`storage<T>\` no longer is: workgroup memory is always read_write — WGSL
 * gives \`var<workgroup>\` no access mode to write — so the value type is \`T\` itself and a
 * write to it is clean, where \`storage<T>\` is the read view and \`storage<T, "read_write">\` is
 * the \`T\`. The other
 * module-variable space, a value each invocation owns, is a plain top-level \`let\`
 * (\`let seed: u32 = 7\`) and has no wrapper (§24). */
type workgroup<T> = T

/** Puts a \`declare\` binding in bind group \`G\`, as WGSL's \`@group(G)\`. TRANSPARENT: it has the
 * type \`T\`. \`G\` is a whole-number literal, and its slot is the next free slot of that group.
 * The bindings of an imported file keep the places that they have in that file. A binding with no \`group<…>\` is in group 0: \`declare const obj: group<1, uniform<Obj>>\`. */
type group<G extends number, T> = T

`;
