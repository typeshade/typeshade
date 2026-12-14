import type { Stmt } from '../nodes.js';

/** The `raw` statement node: a fragment of target source spliced verbatim into a
 *  function body, spelled per target. It carries a `wgsl` side, a `glsl` side, or both,
 *  and at least one is required. A {@link Backend} receives the whole node in its
 *  `rawStmt` method and emits its own side; when that side is absent it throws `SD0030`,
 *  so a one-sided raw statement means "this module does not build for that target" and
 *  never emits the wrong text. The CPU backend throws on every raw statement, since raw
 *  text has no CPU evaluation. Build one with {@link rawStmt}. */
export type RawStmt = Extract<Stmt, { s: 'raw' }>;

/** The argument to {@link rawStmt}: the `wgsl` and `glsl` source text of a raw
 *  statement. At least one side is required, so `rawStmt({})` does not compile. */
export type RawPayload =
  | { readonly wgsl: string; readonly glsl?: string }
  | { readonly wgsl?: string; readonly glsl: string };
