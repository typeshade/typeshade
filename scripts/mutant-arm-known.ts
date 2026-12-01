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

export const KNOWN_REFUSALS: readonly KnownRefusal[] = [];
