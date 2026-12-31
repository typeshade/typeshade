// The refusals of the test shader gate (`scripts/test-shaders.ts`) that are known, each with its
// reason. The gate fails on a refusal that no entry covers, and on an entry that covers none: the
// pull request that fixes a cause removes its entries. Add no entry for a new refusal: fix it.

export interface KnownRefusal {
  /** The test file whose program is refused, relative to the root. */
  readonly test: string;
  readonly by: 'tint' | 'webgl2';
  /** A part of the compiler's message. */
  readonly message: string;
  /** `bug`: the compiler is wrong, and `reason` names the issue. `deliberate`: the test wants an
   *  invalid text, or a text that is a part of a program. */
  readonly why: 'bug' | 'deliberate';
  readonly reason: string;
}

export const KNOWN: readonly KnownRefusal[] = [];
