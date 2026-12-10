/** What a struct field holds, as a plain consumer reads it with no parsing of the type key:
 *  {@link FieldLayout.shape}. `kind` tells the member set. The words are those of the manifest's
 *  `PackLayout` (Rule 11.10), with two differences: a `struct` is a name that
 *  {@link Reflection.structs} resolves, where `PackLayout` inlines the fields, and an `atomic` is
 *  a shape of its own. `vector.size` counts components; the byte size of a field is
 *  {@link FieldLayout.size}.
 *
 *  - `scalar` and `vector`: the element `type` and, for a vector, the component count `size`.
 *  - `matrix`: `columns`, `rows` and `columnStride`, the bytes from one column to the next.
 *    A `mat3` column takes 16 bytes, so `columns` and `rows` alone do not give it.
 *  - `array`: the `element` shape, the `length` (`null` for a runtime-sized array) and the
 *    `stride`, the bytes from one element to the next. A sized array takes `length * stride`
 *    bytes.
 *  - `struct`: the authored `name` of a struct in {@link Reflection.structs}.
 *  - `atomic`: the integer `type` of an `atomic<T>`.
 *
 *  A field of an emulated-double type, a `bool` and a field of any array of those have no shape.
 *
 *  Exported from `typeshade`.
 */
export type FieldShape =
  | { readonly kind: 'scalar'; readonly type: 'f32' | 'i32' | 'u32' }
  | { readonly kind: 'vector'; readonly type: 'f32' | 'i32' | 'u32'; readonly size: 2 | 3 | 4 }
  | {
      readonly kind: 'matrix';
      readonly columns: 2 | 3 | 4;
      readonly rows: 2 | 3 | 4;
      readonly columnStride: number;
    }
  | {
      readonly kind: 'array';
      readonly element: FieldShape;
      readonly length: number | null;
      readonly stride: number;
    }
  | { readonly kind: 'struct'; readonly name: string }
  | { readonly kind: 'atomic'; readonly type: 'i32' | 'u32' };
