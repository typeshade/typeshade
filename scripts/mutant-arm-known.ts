// The accepted mutants that Tint or WebGL2 refuses today (Rule 13.3): the mutant arm of the
// compile gate (`scripts/mutant-arm.ts`) fails when a listed mutant stops failing and when an
// unlisted mutant fails. Each entry leaves this list in the pull request that fixes its cause.
import type { MutationKind } from '../src/testing/source-mutation.js';

export interface KnownRefusal {
  /** The example file the mutant comes from, relative to `examples/`. */
  readonly source: string;
  readonly seed: number;
  readonly kind: MutationKind;
  /** `tint` for a refusal of the WGSL, `webgl2` for a refusal of the GLSL. */
  readonly by: 'tint' | 'webgl2';
  /** A part of the compiler's message that the refusal must still contain. */
  readonly message: string;
}

export const KNOWN_REFUSALS: readonly KnownRefusal[] = [];
