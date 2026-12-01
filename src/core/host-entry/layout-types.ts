export type LayoutNumber = 'f32' | 'i32' | 'u32' | 'f64';

export type Layout =
  | {
      readonly k: 's';
      readonly t: LayoutNumber;
      readonly b?: 1;
      readonly m?: readonly string[];
    }
  /** An `f64` vector is two planes of `f32` lanes, `hi` at 0 and `lo` at `lo` bytes, as the
   *  WGSL's `DF64VecN` struct lays it out. */
  | {
      readonly k: 'v';
      readonly n: number;
      readonly t: LayoutNumber;
      readonly lo?: number;
      readonly b?: 1;
    }
  /** `cs` is the column stride in bytes; a matrix is f32. */
  | { readonly k: 'm'; readonly c: number; readonly r: number; readonly cs: number }
  /** `n` is null for a runtime-sized array; `st` is the element stride in bytes. */
  | { readonly k: 'a'; readonly n: number | null; readonly st: number; readonly e: Layout }
  /** A struct: each field's name, byte offset and layout, and the struct's size. */
  | {
      readonly k: 'o';
      readonly f: readonly (readonly [string, number, Layout])[];
      readonly sz: number;
    };
