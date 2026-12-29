// ═══ Shader DSL — optimization pipeline (Optimization context) ═══
//
// optimize(module) runs an ordered list of correctness-preserving passes, each
// pure (module -> module). The headline value of the node IR: a real optimizing
// compiler, not a transliterator. Correctness is pinned by oracle value-equality
// (every pass must leave compileModule(m) producing identical results) and, once
// it lands (P3), the real-GPU f32 differential.
//
// STATUS — WIRED into BOTH emit paths (X-GIS #763 H1; this header long claimed "deferred
// until P3" after P3 had landed). emitModule (backends/wgsl.ts `optimize:`) and
// emitGlslModule (backends/glsl.ts `optimize:`) each run `fixpoint` over the lowered
// module on EVERY emit, GLSL with `GLSL_PASSES`. The f32 concern that once gated the wiring
// is answered by the real-GPU differential (playground/e2e/_optimizer-gpu-parity.spec.ts,
// in CI); correctness is further pinned by the per-pass oracle tests, the projection
// module's oracle bit-equality loop over every proj_* fn
// (map/src/shaders/dsl/optimize.test.ts), and the examples emit-goldens byte gate.

import type { ModuleDecl, FuncDecl } from '../../ir/index.js';
import { inheritDeclaredNames } from '../../ir/declared-names.js';
import { fnReads, fnWrites, inheritEffects } from '../effects.js';
import { varToLet } from './var-to-let.js';
import { constProp } from './const-prop.js';
import { copyProp } from './copy-prop.js';
import { constFold } from './const-fold.js';
import { algebraicSimplify } from './algebraic.js';
import { deadBranch } from './dead-branch.js';
import { cse } from './cse.js';
import { cseLocal } from './cse-local.js';
import { gvn } from './gvn.js';
import { licm } from './licm.js';
import { dce, prepareDce } from './dce.js';
import { duplicateLocalNames } from '../lint/rules/no-shadowed-local.js';
import { dslError } from '../../diagnostics/error.js';
import { structCtor } from './struct-ctor.js';
import { sinkAggregateInit } from './sink-aggregate-init.js';
import { splitLocalArrays } from './sroa.js';
import { splitLocalStructs } from './sroa/structs.js';
import { ifConvert } from './if-convert.js';
import { loopLoadReuse } from './loop-load-reuse.js';
import { memberFold } from './member-fold.js';
import { unrollLoops, unrollSmallLoops } from './unroll.js';
import { expandedSizes } from './unroll/expanded-size.js';
import { guardProducers, prepareGuardProducers } from './guard-producers.js';

export type OptPass = (m: ModuleDecl) => ModuleDecl;

export function splitFoldedStructs(m: ModuleDecl): ModuleDecl {
  const split = splitLocalStructs(m);
  return split === m || irEqual(memberFold(m), m) ? split : m;
}

/** The default pipeline. const/copy-prop first (move literals & copies into uses),
 *  then const-fold + algebraic-simplify (collapse the exposed literals / identities),
 *  then dead-branch (drop the control flow those literals decided), then CSE (fn-top
 *  input-only repeats) + cse-local (statement-local repeats that touch a local/var) /
 *  LICM (loop invariants), then DCE last (clean up everything orphaned).
 *
 *  `gvn` completes the CSE family here (X-GIS #1865): `cse` owns fn-top input-only repeats
 *  and `cseLocal` owns repeats inside ONE statement, which leaves the repeat that
 *  touches a local and spans STATEMENTS — the commonest shape in the real shaders —
 *  to nobody. It was long left unwired because it perturbs emitted bytes, and the
 *  snapshots were regenerated when the measurement made the case: on the production
 *  modules it removes 208 of 6008 IR ops (line 1546 -> 1465, hillshade 657 -> 613,
 *  both per-fragment hot paths). Pure dedup, so the values are bit-identical — the
 *  re-bake moved bytes, never pixels.
 *
 *  The member-of-construct fold (`memberFold`, ./member-fold) joined this list in #844: an
 *  immutable vector or struct read back by component no longer survives O2.
 *
 *  Small fixed-count loop unrolling (`unrollLoops`, ./unroll — X-GIS #627) joined in #845, with
 *  the promotion of the state its copies carry (./promote-vars).
 *
 *  NB: whole-function tree-shaking (`deadFnElim`, ./dce-fns) is still deliberately NOT in this
 *  list — like `inlineFn` (../inline), it is an available-but-unwired pass.
 *  The shaders that share a projection prelude emit it as one module of helper fns
 *  + the entry points, so tree-shaking would per-shader-prune the prelude and break
 *  the deliberately byte-stable shared-prelude emit (+ its golden-WGSL drift gate);
 *  unrollLoops duplicates a loop body, likewise perturbing emitted bytes. Wire
 *  either only behind a maintainer decision to regenerate those snapshots.
 *  `loopLoadReuse` is narrower: it expands only a small inner loop whose storage
 *  reads can be shared across the outer loop, with no external writes or barriers.
 *  `sinkAggregateInit` delays a local copy to the branch that needs it. */
export const DEFAULT_PASSES: readonly OptPass[] = [
  varToLet,
  constProp,
  copyProp,
  constFold,
  algebraicSimplify,
  deadBranch,
  // Unroll a small fixed-count loop, so its state propagates and its last updates die (#845).
  unrollLoops,
  sinkAggregateInit,
  splitLocalArrays,
  ifConvert,
  // …then collapse a write-once struct local into the constructor it is assembling
  // (X-GIS #1867), so CSE below sees one value rather than N field writes and BOTH writers
  // emit the shorter shape.
  structCtor,
  // Read a component back out of the immutable vector or struct just built (#844).
  memberFold,
  splitFoldedStructs,
  cse,
  cseLocal,
  gvn,
  licm,
  loopLoadReuse,
  // Run producers only on the paths to an arm that reads them (#848).
  guardProducers,
  dce,
];

export const GLSL_PASSES: readonly OptPass[] = DEFAULT_PASSES.map((pass) =>
  pass === unrollLoops ? unrollSmallLoops : pass,
);

/** Run an optimizer pass list over a module ONCE, in order, and return the result. Pure — the
 *  input module is not mutated.
 *
 *  This is the single-sweep primitive. Passes feed each other (const-prop exposes folds, which
 *  expose dead branches, which expose dead code), so one sweep generally leaves further wins on
 *  the table; `fixpoint()` is the same list re-run until the module stops changing, and is what
 *  every backend's own `optimize` hook uses. Reach for `optimize` directly when you want exactly
 *  one pass over a known list — measuring an individual pass's effect, or reproducing a
 *  specific intermediate state.
 *
 *  Prefer `optimizeAt(m, level)` when you want a NAMED tier: {@link OptLevel} `'O1'` is the
 *  bit-exact set, `'O2'` the full one, and those two differ in whether float semantics can move
 *  at all — a distinction a hand-assembled pass list is easy to get wrong.
 *
 *  Exported from `typeshade/dev`.
 *
 *  @example
 *  ```ts
 *  import { optimize, DEFAULT_PASSES } from 'typeshade/dev'
 *
 *  const once = optimize(MODULE)                 // one sweep of DEFAULT_PASSES
 *  const cseOnly = optimize(MODULE, [cse])       // isolate a single pass to measure it
 *  ```
 */
export function optimize(
  m: ModuleDecl,
  passes: readonly OptPass[] = DEFAULT_PASSES,
  onPass?: PassSink,
): ModuleDecl {
  // Each pass returns a new module; the effect table (passes/effects.ts) computed for the
  // whole module rides along so a per-function view still knows what every helper writes.
  const step = (mod: ModuleDecl, pass: OptPass): ModuleDecl => {
    const out = pass(mod);
    inheritEffects(mod, out);
    inheritDeclaredNames(mod, out);
    return out;
  };
  if (onPass === undefined) return passes.reduce(step, m);
  return passes.reduce((mod, pass) => {
    const t0 = nowMs();
    const out = step(mod, pass);
    onPass(pass.name, nowMs() - t0);
    return out;
  }, m);
}

/** Called once per pass per fixpoint iteration when profiling (X-GIS #2449). Absent on the
 *  production path, which keeps the plain `reduce` above — a profiler must not be something
 *  the shipped pipeline pays for. */
export type PassSink = (pass: string, ms: number) => void;

/** `performance.now()` where it exists (node and every browser), else a monotonic-enough
 *  fallback. Read through globalThis because the package declares no ambient lib types. */
const nowMs = (): number => {
  const perf = (globalThis as { performance?: { now(): number } }).performance;
  return perf ? perf.now() : Date.now();
};

/** Structural equality over the IR — the fixpoint's own convergence test, exported so
 *  `profileEmit` can assert its instrumented optimizer produced the same module as the
 *  production one (X-GIS #2449). @internal
 *
 *  Mirrors the `JSON.stringify(a) ===
 *  JSON.stringify(b)` test it replaces — but SHORT-CIRCUITING at the first
 *  difference and allocating NOTHING. The IR is plain, acyclic, function-free
 *  data (the `fixpoint` invariant), so a lockstep walk is exact:
 *   • primitives compare by `===`;
 *   • arrays compare by length then element-wise (ordered — matches JSON);
 *   • plain objects compare by their DEFINED-value key set then value-wise —
 *     `JSON.stringify` omits `undefined`-valued keys, so both sides filter them
 *     to keep the comparison identical to the string form it replaced.
 *  Object key ORDER is not compared: the emitter reads IR fields by name, so a
 *  key-order-only difference can never reach emitted bytes — pinned by the
 *  emit-goldens + polygon-variant-diff byte gates. */
/** Keys that record where a node came from rather than what it means. */
const isProvenance = (k: string): boolean => k === 'span' || k === 'nameSpan';

export function irEqual(a: unknown, b: unknown): boolean {
  if (a === b) return true;
  if (typeof a !== 'object' || typeof b !== 'object' || a === null || b === null) return false;
  const aArr = Array.isArray(a);
  if (aArr !== Array.isArray(b)) return false;
  if (aArr) {
    const aa = a as unknown[];
    const ba = b as unknown[];
    if (aa.length !== ba.length) return false;
    for (let i = 0; i < aa.length; i++) if (!irEqual(aa[i], ba[i])) return false;
    return true;
  }
  const ao = a as Record<string, unknown>;
  const bo = b as Record<string, unknown>;
  // `span`/`nameSpan` are PROVENANCE, never program: they say where a statement was written,
  // and this function asks whether a pass changed what the program DOES. Leaving them in makes
  // two otherwise-equal trees compare unequal whenever a pass rebuilt one of them, which costs
  // the fixpoint an extra iteration — measured at twice the iterations on a registered example
  // when spans first landed. No emitted byte moves either way; the cost was the whole effect.
  const ak = Object.keys(ao).filter((k) => ao[k] !== undefined && !isProvenance(k));
  const bk = Object.keys(bo).filter((k) => bo[k] !== undefined && !isProvenance(k));
  if (ak.length !== bk.length) return false;
  // A key defined on `a` but absent/undefined on `b` fails via irEqual(x, undefined).
  for (const k of ak) if (!irEqual(ao[k], bo[k])) return false;
  return true;
}

/** Optimize ONE function to a fixed point (X-GIS #1186). Reuses the module-level passes
 *  by wrapping the function in a one-function module — every DEFAULT_PASSES pass
 *  is `{ ...m, funcs: m.funcs.map(perFnFn) }` with a `(f: FuncDecl) => FuncDecl`
 *  transform, so the only function state it reads is the one it maps; the shell's
 *  consts / structs / bindings ride along via `{ ...m }`.
 *
 *  ⚠ INVARIANT: this is correct ONLY while every pass is per-function-pure. A
 *  CROSS-function pass (deadFnElim — deliberately UNWIRED, see
 *  DEFAULT_PASSES) run on a one-function module would see a different module than
 *  the whole and silently diverge. `fixpoint-ireq.test.ts` pins per-function ≡
 *  whole-module on the real projection module so wiring such a pass fails loudly.
 *
 *  MODULE-LEVEL reads are fine and two passes now make one: `cseLocal` and `gvn`
 *  derive a set of BINDING NAMES from `m.bindings` (X-GIS #1886 — indexing one of those is
 *  a memory load, not free addressing). That is not the hazard above. The shell this
 *  builds is `{ ...m, funcs: [cur] }`, so `m.bindings` here IS the whole module's
 *  binding list, identical in both arrangements; what breaks the equivalence is
 *  reading another FUNCTION, which is per-function state the shell does not carry.
 *  (`gvn` was listed as cross-function here too until X-GIS #1865 wired it. It never
 *  belonged, and neither does this.) */
function fnFixpoint(
  fn: FuncDecl,
  m: ModuleDecl,
  passes: readonly OptPass[],
  maxIters: number,
  onPass?: PassSink,
): FuncDecl {
  let cur = fn;
  for (let i = 0; i < maxIters; i++) {
    // One function at a time, but with the WHOLE module's effect table: `store(i)` is a
    // write to `dst` only if the pass can see `store`, which this view does not hold.
    const view: ModuleDecl = { ...m, funcs: [cur] };
    inheritEffects(m, view);
    inheritDeclaredNames(m, view);
    const next = optimize(view, passes, onPass).funcs[0]!;
    if (irEqual(next, cur)) return next;
    cur = next;
  }
  return cur;
}

/** The premise every pass below rests on: within one function a binding is identified by its
 *  NAME ALONE — there is no scope id — so `const-prop`, `copy-prop`, `dead-branch`,
 *  `member-fold` and `inline-linear` each key a FUNCTION-WIDE flat map on it. A duplicated
 *  name merges two bindings, and the passes then move a value across a scope boundary it may
 *  not cross: two sibling `if` arms binding `t` folded to the SAME literal at O1, which is
 *  the tier documented as value-identical to O0 (X-GIS #2341).
 *
 *  The `no-shadowed-local` lint rule is the same check at the front door (CORE, so `validate()`
 *  runs it at every emit). This one covers what the rule cannot: a direct `fixpoint()` /
 *  `optimizeAt()` caller, which never passes through `validate()`, and the POST-LOWERING module
 *  — the rule sees the authored IR, the optimizer sees what `autoVars` / `lowerModule` /
 *  `fp64Lower` produced from it. Checking costs one walk against the up-to-8 iterations of the
 *  whole pass list it guards, so it is unconditional: a premise that only holds in dev is not
 *  a premise. */
function assertUniqueLocalNames(fn: FuncDecl): void {
  const dups = duplicateLocalNames(fn);
  if (dups.length === 0) return;
  throw dslError(
    'SD0112',
    `fn '${fn.name}' declares ${dups.map((d) => `'${d.name}'`).join(', ')} more than once`,
  );
}

/** Run `passes` to a fixed point — until each function stops changing — capped at
 *  `maxIters`. Functions are optimized INDEPENDENTLY (see `fnFixpoint`): because
 *  every pass is per-function, a function reaches the same fixed point whether it
 *  is optimized alone or inside the whole module, and each one stops at its OWN
 *  convergence instead of being re-swept until the slowest function in the module
 *  settles — the merged multi-projection shaders carry ~38 functions of very
 *  uneven depth, so the whole-module loop wasted most sweeps re-running the ones
 *  that had already converged (X-GIS #1186).
 *
 *  Convergence is tested by `irEqual`, a short-circuiting structural walk that
 *  replaced a whole-module `JSON.stringify` compare (188 MB across a demo's
 *  pipeline compiles — X-GIS #1186); it bails at the first differing node and allocates
 *  nothing. */
export function fixpoint(
  m: ModuleDecl,
  passes: readonly OptPass[] = DEFAULT_PASSES,
  maxIters = 8,
  onPass?: PassSink,
): ModuleDecl {
  return fixpointWhere(m, () => true, passes, maxIters, onPass);
}

export function fixpointWhere(
  m: ModuleDecl,
  picks: (fn: FuncDecl) => boolean,
  passes: readonly OptPass[],
  maxIters = 8,
  onPass?: PassSink,
): ModuleDecl {
  for (const fn of m.funcs) assertUniqueLocalNames(fn);
  // Computed once for the whole module; every per-function view inherits both. A view holds one
  // function, so a table computed from it could not see what a helper writes or reads.
  fnWrites(m);
  fnReads(m);
  prepareDce(m);
  prepareGuardProducers(m);
  if (passes.includes(unrollSmallLoops)) expandedSizes(m);
  const run = (fn: FuncDecl): FuncDecl =>
    picks(fn) ? fnFixpoint(fn, m, passes, maxIters, onPass) : fn;
  return { ...m, funcs: m.funcs.map(run) };
}

// ── Named optimization levels (C-compiler -O0/-O1/-O2) ──
// emit runs the backend's full pipeline, which is O2 (GLSL runs `GLSL_PASSES`). These named
// tiers expose the intermediate points so a consumer can emit a debug build (O0,
// naive — every author-written subexpr verbatim) or a bit-exact build (O1) and, in
// particular, so the measurement util can A/B the optimizer's effect (O0 vs O2).
/** A named optimization level, spelled like a C compiler's `-O` flag. The distinction that
 *  matters to a caller is between `'O1'` and `'O2'`, and it concerns whether computed values can
 *  change:
 *
 *  - `'O0'`: no pass runs. The module is emitted as authored, which makes it the size baseline
 *    to compare the other levels against.
 *  - `'O1'`: only the passes that move or remove values without changing which floating-point
 *    operations execute (constant and copy propagation, dead-branch removal,
 *    common-subexpression elimination, dead-code elimination). Every value an O1 build computes
 *    at runtime is bit-identical to the O0 build's, on every target.
 *  - `'O2'`: the full pipeline, and the default for every emit function. Adds constant folding on
 *    floats, algebraic simplification and loop-invariant code motion. These passes can reorder
 *    or replace floating-point operations, so a computed value is not guaranteed to be
 *    bit-identical to the O0 build's.
 *
 *  Choose `'O1'` when a build must be provably value-identical to the unoptimized one, and
 *  `'O2'` otherwise. Pass a level to {@link emitModuleAt} to emit WGSL at it, or to
 *  {@link lowerWgsl} to get the optimized module without emitting text.
 *
 *  Exported from `typeshade`.
 */
export type OptLevel = 'O0' | 'O1' | 'O2';

/** The pass list each level runs to a fixed point.
 *  • O0 — none. Naive lowered emit (debug / the size baseline the optimizer is measured against).
 *  • O1 — the bit-exact value-MOVERS + cleanup only: const/copy-prop, dead-branch, cse, cse-local,
 *    gvn, dce. None changes WHICH float ops execute, so O1's RUNTIME VALUES are bit-identical to O0
 *    on every target. (the CSE family may rewrite the SOURCE — hoist a repeat to a `let` — but never
 *    the result; that source-vs-result split is exactly what measure.ts's "bytes ≠ work" surfaces.) It
 *    deliberately omits const-FOLD on floats, algebraic identities, and LICM — the passes that can
 *    change float semantics and so need the real-GPU f32 differential gate (P3).
 *  • O2 — the full DEFAULT_PASSES (adds constFold + algebraicSimplify + licm). The emit default;
 *    `optimizeAt(m,'O2')` is the WGSL backend's `optimize`; GLSL runs `GLSL_PASSES`. */
export const LEVEL_PASSES: Record<OptLevel, readonly OptPass[]> = {
  O0: [],
  O1: [constProp, copyProp, deadBranch, cse, cseLocal, gvn, dce],
  O2: DEFAULT_PASSES,
};

/** Optimize a module at a named level (fixpoint of that level's passes). O0 is identity. */
export function optimizeAt(m: ModuleDecl, level: OptLevel): ModuleDecl {
  return level === 'O0' ? m : fixpoint(m, LEVEL_PASSES[level]);
}
