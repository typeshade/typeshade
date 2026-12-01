// The accepted mutants that Tint or WebGL2 refuses today, and the ones that make `compile()` throw
// (Rule 13.3): the mutant arm of the compile gate (`scripts/mutant-arm.ts`) fails when a listed
// mutant stops failing and when an unlisted mutant fails. The entries are grouped by `cause`. The
// pull request that fixes a cause removes its group.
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
  {
    source: 'gallery/array-length/array-length.shade.ts',
    seed: 1013904226,
    kind: 'literal-boundary',
    by: 'tint',
    cause: 'workgroup-size-literal',
    message: "'@workgroup_size' argument must be a constant",
  },
  {
    source: 'gallery/array-length/array-length.shade.ts',
    seed: 3668339987,
    kind: 'literal-boundary',
    by: 'tint',
    cause: 'workgroup-size-literal',
    message: "cannot be represented as 'i32'",
  },
  {
    source: 'gallery/compute-reduction-twin/compute-reduction-twin.shade.ts',
    seed: 3668339987,
    kind: 'literal-boundary',
    by: 'tint',
    cause: 'workgroup-size-literal',
    message: "cannot be represented as 'i32'",
  },
  {
    source: 'gallery/compute-sync/compute-sync.shade.ts',
    seed: 1013904226,
    kind: 'literal-boundary',
    by: 'tint',
    cause: 'workgroup-size-literal',
    message: "'@workgroup_size' argument must be a constant",
  },
  {
    source: 'gallery/compute-sync/compute-sync.shade.ts',
    seed: 3668339987,
    kind: 'literal-boundary',
    by: 'tint',
    cause: 'workgroup-size-literal',
    message: "cannot be represented as 'i32'",
  },
  {
    source: 'gallery/particle-step/particle-step.shade.ts',
    seed: 1013904226,
    kind: 'literal-boundary',
    by: 'tint',
    cause: 'workgroup-size-literal',
    message: "'@workgroup_size' argument must be a constant",
  },
  {
    source: 'gallery/particle-step/particle-step.shade.ts',
    seed: 3668339987,
    kind: 'literal-boundary',
    by: 'tint',
    cause: 'workgroup-size-literal',
    message: "cannot be represented as 'i32'",
  },
  {
    source: 'gallery/subgroup-reduce/subgroup-reduce.shade.ts',
    seed: 1013904226,
    kind: 'literal-boundary',
    by: 'tint',
    cause: 'workgroup-size-literal',
    message: "'@workgroup_size' argument must be a constant",
  },
  {
    source: 'gallery/subgroup-reduce/subgroup-reduce.shade.ts',
    seed: 3668339987,
    kind: 'literal-boundary',
    by: 'tint',
    cause: 'workgroup-size-literal',
    message: "cannot be represented as 'i32'",
  },
  {
    source: 'gallery/workgroup-reduce/workgroup-reduce.shade.ts',
    seed: 3668339987,
    kind: 'literal-boundary',
    by: 'tint',
    cause: 'workgroup-size-literal',
    message: "cannot be represented as 'i32'",
  },
  {
    source: 'gallery/workgroup-scratch/workgroup-scratch.shade.ts',
    seed: 387276917,
    kind: 'literal-boundary',
    by: 'tint',
    cause: 'workgroup-size-literal',
    message: "cannot be represented as 'i32'",
  },
  {
    source: 'gallery/workgroup-scratch/workgroup-scratch.shade.ts',
    seed: 2027808452,
    kind: 'literal-boundary',
    by: 'tint',
    cause: 'workgroup-size-literal',
    message: "cannot be represented as 'i32'",
  },
];
