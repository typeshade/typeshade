// The accepted mutants that Tint or WebGL2 refuses today, and the ones that make `compile()` throw
// (Rule 13.3): the mutant arm of the compile gate (`scripts/mutant-arm.ts`) fails when a listed
// mutant stops failing and when an unlisted mutant fails. The entries are grouped by `cause`. The
// pull request that fixes a cause removes its group. The arm runs a listed seed even when the
// seed count of its kind is lower.
import type { MutationKind } from '../src/testing/source-mutation.js';

export interface KnownRefusal {
  /** The example file the mutant comes from, relative to `examples/`. */
  readonly source: string;
  readonly seed: number;
  readonly kind: MutationKind;
  /** `tint` for a refusal of the WGSL, `webgl2` for a refusal of the GLSL, `compile` when
   *  `compile()` itself throws instead of giving a diagnostic. */
  readonly by: 'tint' | 'webgl2' | 'compile';
  /** The root cause that the entry belongs to: the pull request that fixes it removes the group. */
  readonly cause: string;
  /** A part of the compiler's message that the refusal must still contain, in any letter case: the
   *  engines word the `RangeError` of `compile()` differently. */
  readonly message: string;
}

export const KNOWN_REFUSALS: readonly KnownRefusal[] = [
  // workgroup-size-literal
  {
    source: 'gallery/array-length/array-length.shade.ts',
    seed: 3,
    kind: 'literal-boundary',
    by: 'tint',
    cause: 'workgroup-size-literal',
    message: "cannot be represented as 'i32'",
  },
  {
    source: 'gallery/array-length/array-length.shade.ts',
    seed: 7,
    kind: 'literal-boundary',
    by: 'tint',
    cause: 'workgroup-size-literal',
    message: "cannot be represented as 'i32'",
  },
  {
    source: 'gallery/compute-reduction-twin/compute-reduction-twin.shade.ts',
    seed: 3,
    kind: 'literal-boundary',
    by: 'tint',
    cause: 'workgroup-size-literal',
    message: "cannot be represented as 'i32'",
  },
  {
    source: 'gallery/compute-reduction-twin/compute-reduction-twin.shade.ts',
    seed: 7,
    kind: 'literal-boundary',
    by: 'tint',
    cause: 'workgroup-size-literal',
    message: "cannot be represented as 'i32'",
  },
  {
    source: 'gallery/storage-texture/storage-texture.shade.ts',
    seed: 3,
    kind: 'literal-boundary',
    by: 'tint',
    cause: 'workgroup-size-literal',
    message: "cannot be represented as 'i32'",
  },
  {
    source: 'gallery/storage-texture/storage-texture.shade.ts',
    seed: 7,
    kind: 'literal-boundary',
    by: 'tint',
    cause: 'workgroup-size-literal',
    message: "cannot be represented as 'i32'",
  },
  {
    source: 'gallery/subgroup-reduce/subgroup-reduce.shade.ts',
    seed: 3,
    kind: 'literal-boundary',
    by: 'tint',
    cause: 'workgroup-size-literal',
    message: "cannot be represented as 'i32'",
  },
  {
    source: 'gallery/subgroup-reduce/subgroup-reduce.shade.ts',
    seed: 7,
    kind: 'literal-boundary',
    by: 'tint',
    cause: 'workgroup-size-literal',
    message: "cannot be represented as 'i32'",
  },
  {
    source: 'gallery/workgroup-tile-2d/workgroup-tile-2d.shade.ts',
    seed: 7,
    kind: 'literal-boundary',
    by: 'tint',
    cause: 'workgroup-size-literal',
    message: "cannot be represented as 'i32'",
  },
  // array-length-literal
  {
    source: 'gallery/compute-sync/compute-sync.shade.ts',
    seed: 3,
    kind: 'literal-boundary',
    by: 'tint',
    cause: 'array-length-literal',
    message: "cannot be represented as 'i32'",
  },
  {
    source: 'gallery/compute-sync/compute-sync.shade.ts',
    seed: 7,
    kind: 'literal-boundary',
    by: 'tint',
    cause: 'array-length-literal',
    message: "cannot be represented as 'i32'",
  },
  {
    source: 'gallery/uniform-array/uniform-array.shade.ts',
    seed: 3,
    kind: 'literal-boundary',
    by: 'tint',
    cause: 'array-length-literal',
    message: "cannot be represented as 'i32'",
  },
  {
    source: 'gallery/uniform-array/uniform-array.shade.ts',
    seed: 7,
    kind: 'literal-boundary',
    by: 'tint',
    cause: 'array-length-literal',
    message: "cannot be represented as 'i32'",
  },
  {
    source: 'gallery/workgroup-reduce/workgroup-reduce.shade.ts',
    seed: 3,
    kind: 'literal-boundary',
    by: 'tint',
    cause: 'array-length-literal',
    message: "cannot be represented as 'i32'",
  },
  {
    source: 'gallery/workgroup-reduce/workgroup-reduce.shade.ts',
    seed: 7,
    kind: 'literal-boundary',
    by: 'tint',
    cause: 'array-length-literal',
    message: "cannot be represented as 'i32'",
  },
  {
    source: 'gallery/workgroup-scratch/workgroup-scratch.shade.ts',
    seed: 3,
    kind: 'literal-boundary',
    by: 'tint',
    cause: 'array-length-literal',
    message: "cannot be represented as 'i32'",
  },
  {
    source: 'gallery/workgroup-scratch/workgroup-scratch.shade.ts',
    seed: 7,
    kind: 'literal-boundary',
    by: 'tint',
    cause: 'array-length-literal',
    message: "cannot be represented as 'i32'",
  },
  {
    source: 'gallery/workgroup-tile-2d/workgroup-tile-2d.shade.ts',
    seed: 3,
    kind: 'literal-boundary',
    by: 'tint',
    cause: 'array-length-literal',
    message: "cannot be represented as 'i32'",
  },
  // location-literal
  {
    source: 'gallery/twin-structs/twin-structs.shade.ts',
    seed: 6,
    kind: 'literal-boundary',
    by: 'tint',
    cause: 'location-literal',
    message: "cannot be represented as 'f32'",
  },
  // constant-index-out-of-bounds
  {
    source: 'gallery/subgroup-reduce/subgroup-reduce.shade.ts',
    seed: 9,
    kind: 'literal-boundary',
    by: 'tint',
    cause: 'constant-index-out-of-bounds',
    message: 'index -1 out of bounds',
  },
  // smoothstep-equal-edges
  {
    source: 'gallery/mixin-surface/mixin-surface.shade.ts',
    seed: 9,
    kind: 'literal-boundary',
    by: 'tint',
    cause: 'smoothstep-equal-edges',
    message: "smoothstep called with 'low' (0.25) equal to 'high' (0.25)",
  },
  // uniform-array-length-glsl
  {
    source: 'gallery/uniform-array/uniform-array.shade.ts',
    seed: 3,
    kind: 'literal-boundary',
    by: 'webgl2',
    cause: 'uniform-array-length-glsl',
    message: "0:7: '4294967296' : Integer overflow",
  },
  {
    source: 'gallery/uniform-array/uniform-array.shade.ts',
    seed: 7,
    kind: 'literal-boundary',
    by: 'webgl2',
    cause: 'uniform-array-length-glsl',
    message: "0:8: '' : array size must be non-negative",
  },
  // clip-distances-length
  {
    source: 'gallery/clip-planes/clip-planes.shade.ts',
    seed: 3,
    kind: 'literal-boundary',
    by: 'compile',
    cause: 'clip-distances-length',
    message: 'array length',
  },
];
