import { docOf } from '../docs/doc-of.js';
import { FUNCTION_DOCS } from '../docs.js';
import { renderJSDoc } from './type-docs.js';

export const ARRAY_TYPES_DTS = `declare const arrayTag: unique symbol
// The index signature is WRITABLE. \`out[gid.x] = value\` is the shape of every compute kernel
// (examples/gallery/compute-reduction-twin/compute-reduction-twin.shade.ts), and the compiler lowers it to a storage store, so a
// \`readonly\` here reported TS2542 ("Index signature ... only permits reading") on a program that
// compiles. The tag and \`length\` stay readonly: neither is assignable in the source language.
//
// The tag is OPTIONAL so a list can initialize an array (#8 A16): \`const xs: array<f32, 3> =
// [1., 2., 3.]\` compiles, and with a required tag the editor reported TS2322 ("Property
// '[arrayTag]' is missing") on a program the compiler accepts. \`length\` stays required and
// stays \`N\`, which is what still separates the sizes — a three-element list is not an
// \`array<f32, 2>\` in the editor either. A runtime-sized array leaves \`N\` at \`number\` and has
// no size to give, so its \`length\` is the \`u32\` the compiler reads from the buffer
// (WGSL's \`arrayLength\`, surface §20), and the editor shows the type \`n * 0.5\` is refused for.
//
// WHERE AN ARRAY MEMBER GOES. \`Pick<Array<T>, ArrayOps>\` is how this type takes its members
// from the \`interface Array<T>\` at the bottom of this file, the way dom.d.ts picks from the
// standard library: that interface is the standard-library declaration this file restates for a
// \`lib: []\` program (design rule 2.1(b)), and \`ArrayOps\` names the members of it an author may
// reach. A name here must be a member the interface declares: \`ArrayOps = 'filter'\` against it
// is TS2344 ("Type '\"filter\"' does not satisfy the constraint 'keyof T[]'"), measured against
// the library's OWN diagnostics under \`noLib\`, which is the mechanism working. So an array
// operation that becomes a METHOD (#177) is declared on that one interface and named here, and
// \`ReadView\`'s function-type arm carries it into a read binding's view unchanged. That is why
// the read view needs no array declaration of its own: one interface is what gets updated. The
// five an array has (surface §63) are declared there with a \`this\` of \`array<T, N>\`, which is
// how a member of \`Array<T>\` learns the size: \`map\` builds an \`array<U, N>\`.
//
// A MUTATING member must not simply ride that arm. The function arm copies a call signature
// across without reading it, so \`src.fill(0.)\` would stay green on a read binding. \`push\`
// is the first mutating member (change 0078), and the compiler refuses it everywhere but on a
// kernel function's array parameter inside a candidate loop, a read binding included; the editor
// shows that refusal, since it runs the same front end.
type ArrayOps = 'map' | 'forEach' | 'some' | 'every' | 'reduce' | 'push' | 'fill' | 'findIndex' | 'findLastIndex' | 'indexOf' | 'lastIndexOf' | 'includes' | 'slice'
// Iterable, so \`for (const x of xs)\` type-checks (Rule 7.5): the compiler lowers it to a counted
// loop over the indices. The iterator's shape is written inline so it adds no global name.
//
// \`length\` is the size \`N\` when the array has one, and a \`u32\` when it has none. \`N\` is
// two things here, the size the tag compares and the type \`length\` reads, and a runtime-sized
// array fills it with its default \`number\`: \`src.length\` hovered as \`number\` while the
// compiler reads it as \`arrayLength(&src)\`, a \`u32\` (#46), the type WGSL's \`arrayLength\`
// returns. \`number extends N\` is true only for that default, never for a literal size.
type array<T, N extends number = number> = Pick<Array<T>, ArrayOps> & { readonly [arrayTag]?: readonly [T, N]; readonly length: number extends N ? u32 : N } & {
  [index: number]: T
  [Symbol.iterator](): { next(): { done: false; value: T } | { done: true; value: undefined } }
}
// Called without type arguments, \`array(...)\` reads its element and its count off the values,
// as WGSL's does: the values are a tuple \`V\`, the element is what they share and the count
// is the tuple's length, so \`array(a, b, c)\` of \`f32\` values is an \`array<f32, 3>\`. The
// second overload is the one \`array<vec4, 2>(...)\` names. A literal among typed scalars takes
// their type, as WGSL concretizes it: the element keeps the members of \`V[number]\` that carry
// a scalar brand, read by brand key since \`number\` is assignable to every optional brand, and
// is \`V[number]\` itself when none does. Values that are all literals are \`number\`, WGSL's
// abstract numeric, as a builtin over literals is (Rule 12.7). Written inline, so no helper
// becomes a global name (Rule 9.8).
${renderJSDoc(docOf(FUNCTION_DOCS, 'array'))}
declare function array<V extends readonly unknown[]>(
  ...values: V
): array<
  [
    V[number] extends infer E
      ? E extends number
        ? typeof f32Tag extends keyof E
          ? E
          : typeof i32Tag extends keyof E
            ? E
            : typeof u32Tag extends keyof E
              ? E
              : typeof f64Tag extends keyof E
                ? E
                : never
        : never
      : never,
  ] extends [never]
    ? V[number]
    : V[number] extends infer E
      ? E extends number
        ? typeof f32Tag extends keyof E
          ? E
          : typeof i32Tag extends keyof E
            ? E
            : typeof u32Tag extends keyof E
              ? E
              : typeof f64Tag extends keyof E
                ? E
                : never
        : never
      : never,
  V['length']
>
${renderJSDoc(docOf(FUNCTION_DOCS, 'array'))}
declare function array<T, N extends number>(...values: readonly T[]): array<T, N>
${renderJSDoc(docOf(FUNCTION_DOCS, 'fill'))}
declare function fill<T, N extends number>(value: T): array<T, N>

`;
