// ═══ Derivative uniformity: the control flow a sample may be reached under (§54) ═══
//
// WGSL's `derivative_uniformity` rule (wgsl.txt:17477-17482) says that `textureSample`,
// `textureSampleBias`, `textureSampleCompare` and the screen-space derivatives must be called
// from UNIFORM control flow — every invocation of the quad reaches the call, or none does —
// because the implicit level of detail is a difference between neighbouring invocations, and
// an invocation that did not run has no value to difference against. Its default severity is
// `error` (wgsl.txt:1646-1648). `workgroupBarrier` has the same shape for a different reason:
// a workgroup where some invocations reach the barrier and some do not waits forever.
//
// Measured on the two Chromium builds this repository compiles against — 141
// (`chromium_headless_shell-1194`) and 153 (`chromium_headless_shell-1243`, what CI installs)
// — with the broken-shader instrument check passing first. IDENTICAL on both:
//
//   textureSample under `if (uv.x > 0.5)` on a fragment input
//     'textureSample' must only be called from uniform control flow
//   the same with `diagnostic(off, derivative_uniformity);` at module scope   ACCEPTED
//   the same with `@diagnostic(off, derivative_uniformity)` on the entry      ACCEPTED
//   textureSample under `if (k > 0.5)` on a uniform buffer value              ACCEPTED
//   textureSampleLevel under a condition on a fragment input                  ACCEPTED
//   dpdx under a condition on a fragment input
//     'dpdx' must only be called from uniform control flow
//   workgroupBarrier under a condition on a uniform buffer value              ACCEPTED
//   workgroupBarrier under `if (id.x > 4u)` on local_invocation_id
//     'workgroupBarrier' must only be called from uniform control flow
//   workgroupBarrier under a non-uniform condition WITH `diagnostic(off, …)`
//     'workgroupBarrier' must only be called from uniform control flow — the filter is the
//     DERIVATIVE rule's; a barrier's requirement is not filterable, so the off switch must
//     not silence it either
//
// Every one of those is reported by `createShaderModule`, not only by `createRenderPipeline`,
// so the compile gate already runs this check on every example; #161's acceptance item asking
// for a pipeline leg rests on a premise the measurement disproves.
//
// THREE-VALUED, deliberately. A two-valued analysis has to choose which way to be wrong, and
// the two callers want opposite answers:
//
//   • A DERIVATIVE is refused only when its control flow is DEFINITELY non-uniform. Anything
//     this walk cannot follow stays `unknown` and is allowed through to Tint, which owns the
//     complete rule. A false positive here would refuse a program both targets run.
//   • A BARRIER is reported unless its control flow is DEFINITELY uniform. The rule it
//     replaces refused every branch outright, so `unknown` keeps that refusal and the
//     relaxation can only ever admit a condition this walk has proven.
//
// FLOW-SENSITIVE, and that is not a refinement — it is what makes both thresholds true. An
// earlier version joined every write to a name regardless of order, which is wrong in both
// directions at once: `let g = uv.x; g = 0.25; if (g > 0.5) { textureSample(…) }` was refused
// though Tint accepts it, and a copy chain three deep (`a = b; b = c; c = f32(lid.x)`) settled
// at `uniform` for a name that is not, so a barrier under it was ADMITTED though Tint refuses
// it. An environment threaded in statement order, with branches merged at their join, answers
// both correctly, and a loop body is iterated to a fixpoint so a value carried round the loop
// is seen.
//
// INTERPROCEDURAL, for the same reason. A barrier at a helper's top level is uniform only if
// every call of that helper is. The walk therefore runs to a fixpoint over the call graph, and
// each call site hands its callee TWO things: the control flow the call is reached under, and
// the class of each ARGUMENT, joined per parameter position. Entries start at `uniform`; a
// helper nothing calls starts there too, on its own terms, since there is no caller to claim
// anything wrong about.
//
// Both halves of that are a hole when missing, and each was measured. Dropping the arguments
// at the CALL made `if (edge(v.uv.x)) { textureSample(…) }` compile, where `edge` is
// `x > 0.5`; seeding a helper's PARAMETERS `unknown` regardless made `shade(v.uv.x, v.uv)`
// compile, where `shade` samples under `if (x > 0.5)`. Tint refuses both, and refuses the
// inline form of each — which the walk already caught, so the same program passed or failed on
// whether it went through a one-line helper. A helper is not a policy boundary.
//
// And joining EVERY argument at a call is the mirror-image mistake: see the return-dependency
// summary below, which is what makes a call read only the arguments its result depends on.
//
// WHAT IT DOES NOT REACH, stated rather than implied, and kept true of the tree:
//
//   • It runs in the `"use typeshade"` front end only, so an EDSL-assembled `ModuleDecl` is
//     not checked here — the front end is where a diagnostic can point at the authoring line,
//     and an EDSL module reaches Tint, which owns the complete rule, unchanged.
//   • A `raw` statement's text is opaque to it.
//   • The seeds are the spec's: anything outside them is `unknown`, never `uniform`.
//   • A read of `private`, `workgroup` or `read_write` storage is NON-UNIFORM, by address
//     space and with no regard for what was written — which is Tint's own rule, measured, down
//     to refusing a read of a variable nothing in the module writes. `workgroupUniformLoad`
//     is the carve-out and the only way left to branch on workgroup memory.
//   • The locals' half of the return-dependency summary is flow-insensitive too, so
//     `gate(x, y) { let acc = x * 2.; acc = y; return acc }` keeps `x` in its summary and is
//     refused where the same statements inline are accepted. Filed as #180 rather than fixed
//     here, with its measurement.
//   • A barrier under a condition this walk cannot PROVE uniform keeps the refusal the old
//     rule had, so `if (edge(k)) { workgroupBarrier() }` on a uniform `k` is refused where
//     Tint accepts it: a user call's floor is `unknown`, and the barrier threshold takes
//     nothing less than `uniform`. Also #180 — the summary could answer it. Only where an old
//     rule refused, though: a `break` or `continue` under such a condition narrows nothing, and
//     a `workgroupUniformLoad` takes `unknown` as a refusal only inside an `if` or `switch`.
//   • An `inout` parameter is not modelled: `classify` answers a call's RESULT, so a value a
//     callee writes back through one does not reach the caller's class for it.

import type { Expr, FuncDecl, ModuleDecl, Stmt } from '../ir/nodes.js';
import { stageOf } from '../ir/nodes.js';
import { eachStmtExpr, mapChildren } from '../ir/visit.js';
import {
  BARRIER_INTRINSICS,
  DERIVATIVE_INTRINSICS,
  isKnownIntrinsic,
  SUBGROUP_INTRINSICS,
} from '../intrinsics.js';
import { argAccess, eachOperand } from './access.js';
import type { SourceSpan } from '../ir/span.js';
import type { ShaderType } from '../ir/types.js';

export type Uniformity = 'uniform' | 'non-uniform' | 'unknown';

/** The calls every invocation of the workgroup has to reach together, which the BARRIER
 *  threshold below applies to: the barriers, and `workgroupUniformLoad`, a read with a barrier
 *  on each side of it (wgsl.txt:26057). Measured on Tint, it is "'workgroupUniformLoad' must
 *  only be called from uniform control flow" after a `return` taken under `local_invocation_id`,
 *  in a helper called under a branch on it, and in a loop bounded by it, and it is accepted
 *  under `if (k > 0.5)` on a uniform: the barrier's rule, to the row.
 *
 *  One difference, at `unknown`. A barrier's refusal of a flow this walk cannot classify is the
 *  one its old rule had; the load's old rule refused an `if` or `switch` the author wrote around
 *  it and nothing else, so the load takes `unknown` as a refusal only inside one (see
 *  `armDepth`). Outside, an early `return` under `opaque()`, a loop bounded by `count()` and
 *  the right side of `opaque() > 0.5 && bump(…)`, which the sequencing pass writes as an `if`,
 *  compiled before and Tint accepts all three, measured, so they still compile.
 *
 *  A sibling of `BARRIER_INTRINSICS`, read here and nowhere else, and not that set itself: the
 *  CPU oracle, the debugger and the JS codegen read `isBarrierIntrinsic` as "a statement to
 *  wait at", and to them `workgroupUniformLoad` is a value. */
const WORKGROUP_UNIFORM_CALLS: ReadonlySet<string> = new Set([
  ...BARRIER_INTRINSICS,
  'workgroupUniformLoad',
]);

/** WHICH statement made the control flow reaching a call non-uniform, so that a message can
 *  name the remedy that fits the program (Rule 12.1): "move it out of the branch" said of a
 *  barrier that sits in no branch points at nothing the author can find.
 *
 *  - `branch`: an `if` or `switch` on the value.
 *  - `short-circuit`: the left side of an `&&` or `||` that reads it, which decides whether
 *    the right side runs.
 *  - `conditional`: the condition of a `?:` that reads it, which decides which arm runs.
 *  - `loop`: a loop whose condition reads it.
 *  - `return`: a `return` taken under it, earlier in the function.
 *  - `loop-return`: the same, inside a loop, so the rest of that loop, its next iterations and
 *    everything after it are reached by a subset of the invocations.
 *  - `bound-return`: a `return` inside a loop whose condition reads it, taken on a value every
 *    invocation shares: the invocations the condition kept in the loop take it, the others
 *    do not.
 *  - `break` / `continue`: one taken under it inside a loop, which leaves the rest of that loop
 *    and its next iterations to a subset of the invocations.
 *  - `switch-break`: a `break` out of a `switch` case taken under it, which leaves the rest of
 *    that case to a subset.
 *
 *  A jump is named only when its OWN condition is what made the flow non-uniform. One taken
 *  on a shared value, in a loop that was already non-uniform, leaves the flow as it was and
 *  keeps its reason: `if (k > 0.5) { break; }` in a loop bounded by `lid.x` is not a break
 *  taken under `lid`, and "break on a value the whole workgroup shares" said of it is advice
 *  the program already follows. */
export type Via =
  | 'branch'
  | 'short-circuit'
  | 'conditional'
  | 'loop'
  | 'return'
  | 'loop-return'
  | 'bound-return'
  | 'break'
  | 'continue'
  | 'switch-break';

const UNIFORM_BUILTINS: ReadonlySet<string> = new Set([
  'workgroup_id',
  'num_workgroups',
  'subgroup_size',
  'num_subgroups',
]);

/** Join along control flow: two values that meet are uniform only if both were, and
 *  non-uniform as soon as either is — an invocation taking the other path already makes them
 *  differ. */
function join(a: Uniformity, b: Uniformity): Uniformity {
  if (a === 'non-uniform' || b === 'non-uniform') return 'non-uniform';
  return a === 'uniform' && b === 'uniform' ? 'uniform' : 'unknown';
}

export interface UniformityViolation {
  readonly fn: string;
  readonly callee: string;
  /** `'derivative'` when the call needs uniform control flow for its implicit LOD or because
   *  it IS a derivative, `'barrier'` when it needs it so the workgroup can rejoin, and
   *  `'subgroup'` when it is a subgroup built-in function, which every lane of the subgroup
   *  has to reach together (change 0117; WGSL's `subgroup_uniformity` rule). */
  readonly kind: 'derivative' | 'barrier' | 'subgroup';
  readonly isDerivativeBuiltin: boolean;
  readonly cause: string;
  readonly via: Via;
  readonly span?: SourceSpan;
  readonly call: Extract<Expr, { op: 'call' }>;
}

/** What the last walk saw, for a pass that acts on it (the derivative rewrite, change 0132):
 *  the class of the control flow each statement starts under, and the class at each call,
 *  each joined over every walk of it (a loop body is walked more than once). The class is the
 *  one the derivative threshold reads, an earlier divergence included. A statement or a call
 *  the walk never reached is absent. */
export interface UniformityObservation {
  readonly stmt: Map<Stmt, Uniformity>;
  readonly call: Map<Expr, Uniformity>;
}

interface Known {
  readonly at: Uniformity;
  readonly why: string;
  readonly via?: Via;
}

const UNKNOWN: Known = { at: 'unknown', why: 'a value this compiler cannot classify' };

const rank = (u: Uniformity): number => (u === 'uniform' ? 0 : u === 'unknown' ? 1 : 2);

/** Join two classes, keeping the phrase that names the one an author would act on: the less
 *  uniform side, the first on a tie, since that is the value to change. An `unknown` side's
 *  phrase wins over a `uniform` one's too. Keeping the first side's named `opaque() > 0.5`
 *  "the expression" and an `else` after `if (opaque() > 0.5)` "the entry", each "which this
 *  compiler cannot prove uniform", where the author has to find `opaque`. */
function joinKnown(a: Known, b: Known): Known {
  return rank(b.at) > rank(a.at) ? b : a;
}

function degrade(flow: Known, by: Known | undefined): Known {
  return by === undefined ? flow : joinKnown(flow, by);
}

type Env = Map<string, Known>;

function sameEnv(a: Env, b: Env): boolean {
  if (a.size !== b.size) return false;
  for (const [k, v] of a) {
    const o = b.get(k);
    if (o === undefined || o.at !== v.at) return false;
  }
  return true;
}

function sameArgs(a: readonly Known[] | undefined, b: readonly Known[] | undefined): boolean {
  if (a === undefined || b === undefined) return a === b;
  if (a.length !== b.length) return false;
  return a.every((x, i) => x.at === b[i]?.at);
}

function mergeEnv(a: Env, b: Env): Env {
  const out: Env = new Map(a);
  for (const [k, v] of b) {
    const prior = out.get(k);
    out.set(k, prior === undefined ? v : joinKnown(prior, v));
  }
  return out;
}

function paramUniformity(
  m: ModuleDecl,
  f: FuncDecl,
  p: FuncDecl['params'][number],
): Known | undefined {
  const stage = stageOf(f);
  if (stage === undefined) return undefined;
  if (p.builtin !== undefined) {
    return UNIFORM_BUILTINS.has(p.builtin)
      ? { at: 'uniform', why: `"${p.name}" (@builtin(${p.builtin}), uniform across the group)` }
      : { at: 'non-uniform', why: `"${p.name}" (@builtin(${p.builtin}))` };
  }
  if (p.location !== undefined) {
    return {
      at: 'non-uniform',
      why: `"${p.name}" (a ${stage} input at @location(${String(p.location)}))`,
    };
  }
  const t = p.type;
  if (t.kind === 'struct' && m.structs.some((s) => s.name === t.name)) {
    return { at: 'unknown', why: `"${p.name}"` };
  }
  return undefined;
}

function fieldUniformity(
  m: ModuleDecl,
  structName: string,
  field: string,
  stage: string,
): Known | undefined {
  const s = m.structs.find((x) => x.name === structName);
  const f = s?.fields.find((x) => x.name === field);
  if (!f) return undefined;
  if (f.builtin !== undefined) {
    return UNIFORM_BUILTINS.has(f.builtin)
      ? {
          at: 'uniform',
          why: `"${structName}.${field}" (@builtin(${f.builtin}), uniform across the group)`,
        }
      : { at: 'non-uniform', why: `"${structName}.${field}" (@builtin(${f.builtin}))` };
  }
  if (f.location !== undefined) {
    return {
      at: 'non-uniform',
      why: `"${structName}.${field}" (a ${stage} input at @location(${String(f.location)}))`,
    };
  }
  return undefined;
}

// ═══ The return-dependency summary: which parameters a function's RESULT depends on ═══
//
// A call site needs to know how uniform a call's VALUE is, and that is not "as uniform as the
// least uniform thing handed to it". Joining every argument was the second wrong answer in a
// row on the same arm, in the opposite direction from the first:
//
//   function lightingMode(uv: vec2, mode: f32): bool { return mode > 0.5 }
//   if (lightingMode(v.uv, k)) { textureSample(…) }        // k is a uniform
//
// The answer comes from `mode`. `uv` is handed over and never reaches the result. Tint ACCEPTS
// that program — measured on Chromium 141 with the broken-shader instrument reporting first,
// along with four more of the same shape: a helper that ignores both arguments, one that
// returns the uniform of two, one that spends the non-uniform argument on an unread local, and
// one that spends it on a branch the return does not sit under. Joining every argument refused
// all five.
//
// So the fixpoint computes a SUMMARY per function — the parameter POSITIONS its return value
// depends on — and a call site joins only the arguments at those positions. Both directions
// come out right from the one rule: the laundering helpers of the round before
// (`edge(x) { return x > 0.5 }`) have their parameter IN the summary, so they still refuse;
// the five above do not, so they compile.
//
// DATA and CONTROL dependence both count. `function pick(x: f32, y: f32) { if (x > 0.5)
// { return 1. } return y }` returns a value that differs by `x` even though no `return`
// mentions it, so a `return` carries the parameters of every condition it sits under.
//
// Flow-INSENSITIVE over the locals, deliberately: a name's dependency set only ever grows, so
// a parameter written to a local and then overwritten stays in the set. That can only make a
// summary larger, which can only refuse more — the safe direction for a threshold whose other
// side is a false proof — and it costs one lattice instead of two.

/** The parameter positions a function's return value depends on, keyed by function name. A
 *  function absent from the map is one this walk has no summary for (an extern, a name it
 *  cannot resolve), and a call of it joins EVERY argument, which is where this arm began. */
interface Summary {
  readonly params: ReadonlySet<number>;
  /** Whether the return value is read out of an address space that is non-uniform on sight —
   *  `private`, `workgroup`, or a `read_write` storage buffer.
   *
   *  ONE BIT, and it has to be here: a call's class floors at `unknown` and never looks inside
   *  a body, so `function peek(): f32 { return stash }` with no parameters had an empty
   *  summary and `if (peek() > 0.25) { textureSample(…) }` went through. Tint refuses it, and
   *  refuses the same helper returning a `read_write` storage element, and ACCEPTS one
   *  returning a `uniform` — measured. A read of those spaces classifies non-uniform with no
   *  regard for what was written, so nothing more than this bit is needed to carry it out of
   *  a function: no set of names, and no join over the module's writes. */
  readonly nonUniform: boolean;
}

type ReturnDeps = ReadonlyMap<string, Summary>;

const sameSummary = (a: Summary, b: Summary | undefined): boolean =>
  b !== undefined &&
  a.nonUniform === b.nonUniform &&
  a.params.size === b.params.size &&
  [...a.params].every((x) => b.params.has(x));

function returnDepsOf(
  f: FuncDecl,
  byName: ReadonlyMap<string, FuncDecl>,
  known: ReturnDeps,
  readsNonUniformSpace: (name: string) => boolean,
): Summary {
  const positionOf = new Map(f.params.map((p, i) => [p.name, i]));
  const localDeps = new Map<string, Set<number>>();
  const result = new Set<number>();
  let resultNonUniform = false;
  const localNonUniform = new Set<string>();
  let sawNonUniform = false;

  const depsOf = (e: Expr): Set<number> => {
    const acc = new Set<number>();
    const visit = (x: Expr): void => {
      if (x.op === 'param') {
        const i = positionOf.get(x.name);
        if (i !== undefined) acc.add(i);
        return;
      }
      if (x.op === 'varref') {
        if (readsNonUniformSpace(x.name) || localNonUniform.has(x.name)) sawNonUniform = true;
        for (const d of localDeps.get(x.name) ?? []) acc.add(d);
        return;
      }
      if (x.op === 'call' && byName.has(x.fn)) {
        const summary = known.get(x.fn);
        if (summary !== undefined) {
          if (summary.nonUniform) sawNonUniform = true;
          x.args.forEach((a, i) => {
            if (summary.params.has(i)) visit(a);
          });
          return;
        }
      }
      eachOperand(x, (c, access) => {
        if (access !== 'length') visit(c);
      });
    };
    visit(e);
    return acc;
  };

  const readOf = (e: Expr): { deps: Set<number>; nonUniform: boolean } => {
    sawNonUniform = false;
    const deps = depsOf(e);
    return { deps, nonUniform: sawNonUniform };
  };

  const grow = (name: string, deps: Iterable<number>): void => {
    const prior = localDeps.get(name) ?? new Set<number>();
    for (const d of deps) prior.add(d);
    localDeps.set(name, prior);
  };

  const walk = (stmts: readonly Stmt[], control: ReadonlySet<number>): void => {
    for (const s of stmts) {
      switch (s.s) {
        case 'let': {
          const r = readOf(s.expr);
          grow(s.name, r.deps);
          if (r.nonUniform) localNonUniform.add(s.name);
          break;
        }
        case 'var': {
          if (s.init) {
            const r = readOf(s.init);
            grow(s.name, r.deps);
            if (r.nonUniform) localNonUniform.add(s.name);
          }
          break;
        }
        case 'assign':
        case 'assignOp': {
          const root = rootVarref(s.target);
          if (root !== undefined) {
            const value = readOf(s.expr);
            const indices = targetIndices(s.target).map(readOf);
            grow(root, [...value.deps, ...control, ...indices.flatMap((i) => [...i.deps])]);
            if (value.nonUniform || indices.some((i) => i.nonUniform)) localNonUniform.add(root);
          }
          break;
        }
        case 'return': {
          if (s.expr) {
            const r = readOf(s.expr);
            for (const d of r.deps) result.add(d);
            if (r.nonUniform) resultNonUniform = true;
          }
          for (const d of control) result.add(d);
          break;
        }
        case 'if': {
          const all = new Set<number>(control);
          for (const arm of s.arms) {
            const c = readOf(arm.cond);
            if (c.nonUniform) resultNonUniform = true;
            for (const d of c.deps) all.add(d);
            walk(arm.body, new Set([...control, ...c.deps]));
          }
          if (s.elseBody) walk(s.elseBody, all);
          break;
        }
        case 'for': {
          walk([s.init], control);
          const loopCond = readOf(s.cond);
          if (loopCond.nonUniform) resultNonUniform = true;
          const inner = new Set([
            ...control,
            ...loopCond.deps,
            ...exitConditions(s.body, LOOP_JUMPS).flatMap((c) => [...depsOf(c)]),
          ]);
          walk(s.body, inner);
          walk([s.update], inner);
          break;
        }
        case 'switch': {
          const scrut = readOf(s.scrut);
          if (scrut.nonUniform) resultNonUniform = true;
          const inner = new Set([...control, ...scrut.deps]);
          const caseControl = (body: readonly Stmt[]): Set<number> =>
            new Set([
              ...inner,
              ...exitConditions(body, SWITCH_JUMPS).flatMap((c) => [...depsOf(c)]),
            ]);
          for (const cs of s.cases) walk(cs.body, caseControl(cs.body));
          if (s.defaultBody) walk(s.defaultBody, caseControl(s.defaultBody));
          break;
        }
        default:
          break;
      }
    }
  };

  const size = (): number =>
    [...localDeps.values()].reduce((n, v) => n + v.size, 0) +
    result.size +
    localNonUniform.size +
    (resultNonUniform ? 1 : 0);
  for (let i = 0; i <= f.body.length + 2; i++) {
    const before = size();
    walk(f.body, new Set());
    if (size() === before) break;
  }
  return { params: result, nonUniform: resultNonUniform };
}

const LOOP_JUMPS: ReadonlySet<Stmt['s']> = new Set(['break', 'continue']);
const SWITCH_JUMPS: ReadonlySet<Stmt['s']> = new Set(['break']);

function exitConditions(body: readonly Stmt[], jumps: ReadonlySet<Stmt['s']>): Expr[] {
  const out: Expr[] = [];
  const holds = (stmts: readonly Stmt[], js: ReadonlySet<Stmt['s']>): boolean => {
    let found = false;
    for (const s of stmts) {
      if (js.has(s.s)) found = true;
      else if (s.s === 'if') {
        const arms = [...s.arms.map((a) => a.body), ...(s.elseBody ? [s.elseBody] : [])];
        if (arms.map((b) => holds(b, js)).some(Boolean)) {
          out.push(...s.arms.map((a) => a.cond));
          found = true;
        }
      } else if (s.s === 'switch') {
        const inner = new Set([...js].filter((j) => j !== 'break'));
        const cases = [...s.cases.map((c) => c.body), ...(s.defaultBody ? [s.defaultBody] : [])];
        if (cases.map((b) => holds(b, inner)).some(Boolean)) {
          out.push(s.scrut);
          found = true;
        }
      }
    }
    return found;
  };
  holds(body, jumps);
  return out;
}

function returnDependencies(
  m: ModuleDecl,
  byName: ReadonlyMap<string, FuncDecl>,
  readsNonUniformSpace: (name: string) => boolean,
): ReturnDeps {
  const out = new Map<string, Summary>();
  for (const f of m.funcs) out.set(f.name, { params: new Set(), nonUniform: false });
  for (let round = 0; round <= m.funcs.length + 1; round++) {
    let changed = false;
    for (const f of m.funcs) {
      const next = returnDepsOf(f, byName, out, readsNonUniformSpace);
      if (!sameSummary(next, out.get(f.name))) {
        out.set(f.name, next);
        changed = true;
      }
    }
    if (!changed) break;
  }
  return out;
}

export interface UniformitySource {
  /** The `if` statements a pass built for an operator the author wrote, and the operator: the
   *  right side of an `&&` or `||` that holds a call that writes, and the arms of a `?:` that
   *  hold one (`sequence.ts`). A call reached in one is reached on the right of that `&&` or
   *  in that arm, and the message says so; and `workgroupUniformLoad`'s old rule, which the
   *  `unknown` threshold keeps, never refused one, since the author wrote no `if` there. */
  readonly builtIfs?: ReadonlyMap<Stmt, 'short-circuit' | 'conditional'>;
  /** A call's callee as the author wrote it, `Lim.hit` for the IR's `Lim_hit` and `done` for
   *  a closure's `main_done`, so that a message names what the author can find (Rule 12.1);
   *  `undefined` where it cannot tell, and the IR name stands. */
  readonly calleeText?: (call: Extract<Expr, { op: 'call' }>) => string | undefined;
  readonly observe?: UniformityObservation;
}

/** What a walk of one function reads that does not change as it steps: the module, the
 *  function, and the class each PARAMETER was called with.
 *
 *  `paramAt` is the caller's half of the interprocedural answer, and it is the half the walk
 *  used to throw away. A helper's parameters were seeded `unknown` unconditionally, so
 *  `function shade(x: f32, uv: vec2) { if (x > 0.5) { textureSample(…) } }` called as
 *  `shade(v.uv.x, v.uv)` compiled silently while Tint answers `'textureSample' must only be
 *  called from uniform control flow` — the same program the walk refuses when the condition is
 *  written inline. A one-line helper is not a policy boundary, so the classes at the call
 *  sites are joined per position and seeded here. A parameter no call site reached stays
 *  absent, which reads back as `unknown` and keeps a helper nothing calls exactly as it was. */
interface Cx {
  readonly m: ModuleDecl;
  readonly f: FuncDecl;
  readonly paramAt: ReadonlyMap<string, Known>;
  readonly retDeps: ReturnDeps;
  readonly source: UniformitySource;
}

function classify(cx: Cx, env: Env, e: Expr): Known {
  switch (e.op) {
    case 'lit':
    case 'constref':
      return { at: 'uniform', why: 'a constant' };
    case 'overrideref':
      return { at: 'uniform', why: `override "${e.name}"` };
    case 'param': {
      const p = cx.f.params.find((x) => x.name === e.name);
      const own = p && paramUniformity(cx.m, cx.f, p);
      if (own) return own;
      return cx.paramAt.get(e.name) ?? { at: 'unknown', why: `"${e.name}"` };
    }
    case 'varref': {
      // ═══ The ADDRESS SPACE decides, and nothing else ═══
      //
      // Measured on Chromium 141, each as a complete program with the instrument reporting
      // first. Tint's rule does not look at what was written into a location, only at where
      // the location lives — it refuses a read of a `private` variable NOTHING writes:
      //
      //   var<private>, read in a branch condition
      //     `reading from module-scope private variable 'mode' may result in a non-uniform
      //     value` — whether it was written a constant, written a uniform by a helper, or
      //     never written at all
      //   var<workgroup>              `reading from workgroup storage variable 'flag' …`
      //   read_write storage          `reading from read_write storage buffer 'scratch' …`
      //   uniform, READ-ONLY storage, a module const, an override      ACCEPTED
      //
      // An earlier version of this pass classified those three spaces by the join of every
      // write in the module. That was four false acceptances against this table, and the
      // machinery is gone with it: a write's value cannot make a read of shared memory
      // uniform, so there is nothing to join.
      //
      // The ENVIRONMENT is not consulted for any of them. It holds what this invocation did to
      // its own locals, and none of these is one.
      const v = (cx.m.vars ?? []).find((x) => x.name === e.name);
      if (v !== undefined) {
        return v.space === 'workgroup'
          ? {
              at: 'non-uniform',
              why: `"${e.name}" (workgroup memory, which the whole workgroup writes; read it with workgroupUniformLoad to branch on it)`,
            }
          : {
              at: 'non-uniform',
              why: `"${e.name}" (a module variable, which each invocation owns)`,
            };
      }
      const b = cx.m.bindings.find((x) => x.name === e.name);
      if (b !== undefined) {
        if (b.space === 'uniform') return { at: 'uniform', why: `uniform "${e.name}"` };
        if (b.space === 'storage') {
          return b.access === 'read_write'
            ? { at: 'non-uniform', why: `"${e.name}" (a read_write storage buffer)` }
            : { at: 'uniform', why: `read-only storage "${e.name}"` };
        }
        return { at: 'unknown', why: `"${e.name}"` };
      }
      const local = env.get(e.name);
      if (local) return local;
      return { at: 'unknown', why: `"${e.name}"` };
    }
    case 'member': {
      const base = e.base;
      if (base.op === 'param') {
        const p = cx.f.params.find((x) => x.name === base.name);
        const stage = stageOf(cx.f);
        if (p?.type.kind === 'struct' && stage !== undefined) {
          const known = fieldUniformity(cx.m, p.type.name, e.field, stage);
          if (known) return known;
        }
      }
      return classify(cx, env, base);
    }
    case 'call': {
      const builtin = e.declRef === undefined;
      if (builtin && e.fn === 'workgroupUniformLoad') {
        return { at: 'uniform', why: 'workgroupUniformLoad(…), one value for the workgroup' };
      }
      if (builtin && e.args.length > 0 && e.args.every((_, k) => argAccess(e.fn, k) === 'length')) {
        return { at: 'uniform', why: `${e.fn}(…), the size of the bound buffer` };
      }
      if (builtin && DERIVATIVE_INTRINSICS.has(e.fn)) {
        return { at: 'non-uniform', why: `${e.fn}(…), which differences neighbouring invocations` };
      }
      // An INTRINSIC is a pure function of its arguments, so it is exactly as uniform as they
      // are — and a nullary one (there are none that return a value, but the arm has to be
      // right) has nothing to read, so it claims nothing.
      if (builtin && isKnownIntrinsic(e.fn)) {
        return e.args.length === 0
          ? { at: 'unknown', why: `${e.fn}(…)` }
          : joinAll(cx, env, e.args, `${e.fn}(…)`);
      }
      // A USER call reads only the arguments its RESULT depends on, per the summary above. An
      // argument spent on a local, a side effect or a branch the return does not sit under
      // never reaches the value, so it cannot make the value vary — joining it refused five
      // programs Tint accepts. With no summary (an extern, an unresolved name) every argument
      // counts, which is the conservative floor this arm started from.
      const summary = cx.retDeps.get(e.fn);
      const reaching =
        summary === undefined ? e.args : e.args.filter((_a, i) => summary.params.has(i));
      const callee = `${cx.source.calleeText?.(e) ?? e.fn}(…)`;
      const fromArgs = joinAll(cx, env, reaching, callee);
      if (summary?.nonUniform === true) {
        return { at: 'non-uniform', why: `${callee}, which reads memory the invocations share` };
      }
      // A call into a USER function is AT LEAST `unknown` and AT MOST as uniform as its
      // arguments. Both halves are load-bearing and each was wrong on its own:
      //
      //   • Never `uniform`, whatever the arguments say, because the body can read a module
      //     `var`, a storage buffer or a built-in value this walk never sees — so reading the
      //     arguments alone would PROVE uniform a call that is not one, and that proof is what
      //     the barrier rule rests on.
      //   • Never MORE uniform than its arguments either. Returning a bare `unknown` laundered
      //     a definitely non-uniform value: a one-line `function edge(x: f32): bool { return x
      //     > 0.5 }` put `if (edge(v.uv.x)) { textureSample(…) }` straight past this walk,
      //     while the same condition written inline was refused — the same program passing or
      //     failing on whether its condition went through a helper. Measured on Chromium 141,
      //     with the broken-shader instrument reporting first: Tint refuses all four shapes
      //     (the sample inside the branch and after it, an identity helper, and `dpdx`), and
      //     accepts `edge(k)` on a uniform.
      //
      // Joining `unknown` with the arguments is exactly those two rules: `edge(k)` stays
      // `unknown` (allowed through, as Tint allows it), and `edge(v.uv.x)` is `non-uniform`.
      return {
        at: join('unknown', fromArgs.at),
        why: fromArgs.at === 'non-uniform' ? fromArgs.why : callee,
      };
    }
    case 'binop':
    case 'compare':
    case 'logical':
      return joinAll(cx, env, [e.a, e.b], 'the expression');
    case 'unop':
      return classify(cx, env, e.a);
    case 'construct':
      return e.args.length === 0 ? UNKNOWN : joinAll(cx, env, e.args, 'the expression');
    case 'index':
      return joinAll(cx, env, [e.base, e.idx], 'the expression');
    case 'select':
      return joinAll(cx, env, [e.cond, e.ifTrue, e.ifFalse], 'the expression');
    case 'matchExpr':
      return joinAll(
        cx,
        env,
        [e.scrutinee, ...e.cases.map(([, v]) => v), e.default],
        'the expression',
      );
    default:
      return UNKNOWN;
  }
}

function joinAll(cx: Cx, env: Env, es: readonly Expr[], fallback: string): Known {
  let out: Known = { at: 'uniform', why: fallback };
  for (const e of es) out = joinKnown(out, classify(cx, env, e));
  return out;
}

interface Flow {
  env: Env;
  at: Uniformity;
  why: string;
  via?: Via;
  /** Set once a `return` runs under control flow that is not uniform: those invocations are
   *  gone, so everything after is reached by a subset of them. Measured — `if (id.x > 4u)
   *  { return }` above a barrier is `'workgroupBarrier' must only be called from uniform
   *  control flow`, and above a `textureSample` the same of it.
   *
   *  `return` ONLY, which is also measured and is not an omission. A `discard` under the same
   *  condition is ACCEPTED above both a `fwidth` and a `textureSample`: the invocation is
   *  demoted to a helper rather than ended, so it goes on contributing the neighbour a
   *  derivative differences against — which is why `discard` beside `fwidth` is the ordinary
   *  antialiased-cutout idiom and `examples/gallery/cutout/cutout.shade.ts` compiles on Tint. A `break` or
   *  `continue` is not here either: it leaves a loop or a case, not the function, and
   *  {@link Flow.broke} carries it. */
  diverged: Known | undefined;
  broke?: Exit;
  continued?: Exit;
}

interface Exit {
  readonly env: Env;
  readonly at?: Known;
}

function joinExit(a: Exit | undefined, b: Exit | undefined): Exit | undefined {
  if (a === undefined || b === undefined) return a ?? b;
  const at = a.at === undefined ? b.at : degrade(a.at, b.at);
  return { env: mergeEnv(a.env, b.env), ...(at === undefined ? {} : { at }) };
}

const afterLoop = (via: Via | undefined): Via =>
  via === 'loop' || via === 'bound-return' ? 'bound-return' : 'loop-return';

function writesIn(stmts: readonly Stmt[]): number {
  let n = 0;
  const count = (s: Stmt): void => {
    if (s.s === 'let' || s.s === 'var' || s.s === 'assign' || s.s === 'assignOp') n++;
    eachStmtExpr(s, () => undefined, count);
  };
  for (const s of stmts) count(s);
  return n;
}

export function uniformityViolations(
  m: ModuleDecl,
  source: UniformitySource = {},
): UniformityViolation[] {
  const byName = new Map(m.funcs.map((f) => [f.name, f]));
  const readsNonUniformSpace = (name: string): boolean => {
    if ((m.vars ?? []).some((v) => v.name === name)) return true;
    const b = m.bindings.find((x) => x.name === name);
    return b !== undefined && b.space === 'storage' && b.access === 'read_write';
  };

  const retDeps = returnDependencies(m, byName, readsNonUniformSpace);
  const isEntry = (name: string): boolean => {
    const f = byName.get(name);
    return f !== undefined && stageOf(f) !== undefined;
  };
  const entrySeed = (name: string): Known =>
    isEntry(name) ? { at: 'uniform', why: 'the entry' } : { at: 'uniform', why: 'no call of it' };

  const seedArgs = (name: string, positions: readonly Known[]): Map<string, Known> => {
    const f = byName.get(name);
    const out = new Map<string, Known>();
    if (f === undefined) return out;
    f.params.forEach((p, i) => {
      const at = positions[i];
      if (at !== undefined) out.set(p.name, at);
    });
    return out;
  };

  let startAt = new Map<string, Known>(m.funcs.map((f) => [f.name, entrySeed(f.name)]));
  let startArgs = new Map<string, readonly Known[]>();
  for (let round = 0; round <= m.funcs.length + 1; round++) {
    const next = new Map<string, Known>();
    const nextArgs = new Map<string, readonly Known[]>();
    const record = (callee: string, at: Known, args: readonly Known[]): void => {
      // An entry cannot be called (§52 refuses it), so nothing degrades one.
      if (!byName.has(callee) || isEntry(callee)) return;
      const prior = next.get(callee);
      next.set(callee, prior === undefined ? at : joinKnown(prior, at));
      const priorArgs = nextArgs.get(callee);
      nextArgs.set(
        callee,
        priorArgs === undefined
          ? args
          : args.map((a, i) => {
              const p = priorArgs[i];
              return p === undefined ? a : joinKnown(p, a);
            }),
      );
    };
    for (const f of m.funcs) {
      walkFunction(
        m,
        f,
        startAt.get(f.name),
        seedArgs(f.name, startArgs.get(f.name) ?? []),
        retDeps,
        source,
        [],
        record,
      );
    }
    for (const f of m.funcs) if (!next.has(f.name)) next.set(f.name, entrySeed(f.name));
    const settled =
      m.funcs.every((f) => next.get(f.name)?.at === startAt.get(f.name)?.at) &&
      m.funcs.every((f) => sameArgs(nextArgs.get(f.name), startArgs.get(f.name)));
    startAt = next;
    startArgs = nextArgs;
    if (settled) break;
  }

  const found: UniformityViolation[] = [];
  for (const f of m.funcs) {
    walkFunction(
      m,
      f,
      startAt.get(f.name),
      seedArgs(f.name, startArgs.get(f.name) ?? []),
      retDeps,
      source,
      found,
      () => undefined,
      source.observe,
    );
  }
  const byCall = new Map<string, UniformityViolation>();
  for (const v of found) {
    const at = v.span === undefined ? `-|${v.cause}|${v.via}` : String(v.span.start);
    byCall.set(`${v.fn}|${v.callee}|${v.kind}|${at}`, v);
  }
  return [...byCall.values()];
}

function walkFunction(
  m: ModuleDecl,
  f: FuncDecl,
  start: Known | undefined,
  paramAt: ReadonlyMap<string, Known>,
  retDeps: ReturnDeps,
  source: UniformitySource,
  found: UniformityViolation[],
  record: (callee: string, at: Known, args: readonly Known[]) => void,
  observe?: UniformityObservation,
): void {
  const cx: Cx = { m, f, paramAt, retDeps, source };
  const note = <K>(into: Map<K, Uniformity>, key: K, at: Uniformity): void => {
    const prior = into.get(key);
    into.set(key, prior === undefined ? at : join(prior, at));
  };
  const entry: Flow = {
    env: new Map(),
    at: start?.at ?? 'unknown',
    why: start?.why ?? 'the control flow this function is called under',
    ...(start?.via === undefined ? {} : { via: start.via }),
    diverged: undefined,
  };
  let breakLeaves: 'loop' | 'switch' = 'loop';
  let loopBase: Uniformity = entry.at;
  let armDepth = 0;

  const narrowed = (flow: Flow, cond: Expr, via: 'short-circuit' | 'conditional'): Flow => {
    const c = classify(cx, flow.env, cond);
    if (c.at !== 'non-uniform') return flow;
    const to = degrade({ at: flow.at, why: flow.why, via: flow.via }, { ...c, via });
    return { ...flow, at: to.at, why: to.why, via: to.via };
  };

  const checkExpr = (e: Expr, flow: Flow): void => {
    if (e.op === 'logical') {
      checkExpr(e.a, flow);
      checkExpr(e.b, narrowed(flow, e.a, 'short-circuit'));
      return;
    }
    if (e.op === 'select' && e.cond.type.kind === 'scalar' && !pickedBySelect(e.type)) {
      checkExpr(e.cond, flow);
      const arms = narrowed(flow, e.cond, 'conditional');
      checkExpr(e.ifTrue, arms);
      checkExpr(e.ifFalse, arms);
      return;
    }
    if (e.op === 'call') checkCall(e, flow);
    mapChildren(e, (c) => {
      checkExpr(c, flow);
      return c;
    });
  };

  const checkCall = (x: Extract<Expr, { op: 'call' }>, flow: Flow): void => {
    // The divergence's OWN class, not the literal `non-uniform`: an early `return` under a
    // condition this walk cannot follow leaves the rest of the function `unknown`, which is
    // what the header promises and what keeps a derivative under it from being refused
    // though Tint accepts it. The barrier threshold is unchanged, since `unknown` is still
    // not `uniform`. The divergence names the reason unless the flow is less uniform than
    // it: a branch on `lid.x` after a `return` under a helper call is refused for the
    // branch, and names it.
    const own: Known = { at: flow.at, why: flow.why, via: flow.via };
    const { at, why, via } = flow.diverged === undefined ? own : degrade(flow.diverged, own);
    if (observe !== undefined) note(observe.call, x, at);
    record(
      x.fn,
      { at, why, via },
      x.args.map((a) => classify(cx, flow.env, a)),
    );
    if (x.declRef !== undefined) return;
    if (DERIVATIVE_INTRINSICS.has(x.fn)) {
      if (at === 'non-uniform') {
        found.push({
          fn: f.name,
          callee: x.fn,
          kind: 'derivative',
          isDerivativeBuiltin: /^(dpdx|dpdy|fwidth)/.test(x.fn),
          cause: why,
          via: via ?? 'branch',
          span: x.span,
          call: x,
        });
      }
    } else if (SUBGROUP_INTRINSICS.has(x.fn)) {
      // A subgroup function takes the barrier's rule, measured on Tint (change 0117): under
      // `if (gid.x > 4u)` a `subgroupAdd` is "'subgroupAdd' must only be called from uniform
      // control flow", and under a condition on a uniform it is accepted.
      if (at === 'non-uniform' || at === 'unknown') {
        found.push({
          fn: f.name,
          callee: x.fn,
          kind: 'subgroup',
          isDerivativeBuiltin: false,
          cause: at === 'non-uniform' ? why : `${why}, which this compiler cannot prove uniform`,
          via: via ?? 'branch',
          span: x.span,
          call: x,
        });
      }
    } else if (
      WORKGROUP_UNIFORM_CALLS.has(x.fn) &&
      (at === 'non-uniform' ||
        (at === 'unknown' && (x.fn !== 'workgroupUniformLoad' || armDepth > 0)))
    ) {
      found.push({
        fn: f.name,
        callee: x.fn,
        kind: 'barrier',
        isDerivativeBuiltin: false,
        cause: at === 'non-uniform' ? why : `${why}, which this compiler cannot prove uniform`,
        via: via ?? 'branch',
        span: x.span,
        call: x,
      });
    }
  };

  const walk = (stmts: readonly Stmt[], flow: Flow): Flow => {
    let cur = flow;
    for (const s of stmts) {
      if (observe !== undefined) {
        const own: Known = { at: cur.at, why: cur.why };
        note(observe.stmt, s, (cur.diverged === undefined ? own : degrade(cur.diverged, own)).at);
      }
      eachStmtExpr(
        s,
        (e) => checkExpr(e, cur),
        () => undefined,
      );
      switch (s.s) {
        case 'let':
          cur = { ...cur, env: bind(cur, s.name, classify(cx, cur.env, s.expr)) };
          break;
        case 'var':
          cur = {
            ...cur,
            env: bind(cur, s.name, s.init ? classify(cx, cur.env, s.init) : UNKNOWN),
          };
          break;
        case 'assign':
        case 'assignOp': {
          // A write under a branch is only as uniform as the branch: the invocations that did
          // not take it keep the old value, so the two differ afterwards.
          //
          // The ROOT of the target, not the target itself. `v.x = f32(lid.x)` and
          // `v[0] = f32(lid.x)` write `v`, and reading only a bare `varref` left `v` at the
          // class its initialiser had — so `if (v.x > 4.) { workgroupBarrier() }` was ACCEPTED
          // where Tint answers `'workgroupBarrier' must only be called from uniform control
          // flow`. That is a false PROOF, not a conservative gap, which is the one thing the
          // barrier threshold cannot tolerate. A write through a member joins rather than
          // replaces: the other lanes of `v` keep what they had.
          const root = rootVarref(s.target);
          if (root !== undefined) {
            const v = classify(cx, cur.env, s.expr);
            const under: Known = { at: cur.at, why: cur.why };
            const whole = targetIndices(s.target).reduce(
              (acc, i) => joinKnown(acc, classify(cx, cur.env, i)),
              joinKnown(v, under),
            );
            // Bound unconditionally. A write to module, workgroup or storage memory lands
            // here too and the binding is simply never read: `classify`'s varref arm answers
            // those by ADDRESS SPACE before it looks at the environment, which is what makes
            // the write side irrelevant to them.
            const old =
              s.s === 'assign' && s.target.op === 'varref' ? undefined : cur.env.get(root);
            cur = { ...cur, env: bind(cur, root, old ? joinKnown(old, whole) : whole) };
          }
          break;
        }
        case 'if': {
          const built = cx.source.builtIfs?.get(s);
          const walkBody = built === undefined ? walkArm : walk;
          const via: Via = built ?? 'branch';
          let merged: Env | undefined;
          let after = cur;
          let armsCond: Known = { at: 'uniform', why: cur.why };
          for (const arm of s.arms) {
            const c = classify(cx, cur.env, arm.cond);
            armsCond = joinKnown(armsCond, c);
            const inner = walkBody(arm.body, {
              env: new Map(cur.env),
              at: join(cur.at, c.at),
              why: c.at === 'uniform' ? cur.why : c.why,
              via: c.at === 'uniform' ? cur.via : via,
              diverged: cur.diverged,
            });
            merged = merged === undefined ? inner.env : mergeEnv(merged, inner.env);
            if (inner.diverged !== undefined && cur.diverged === undefined) {
              after = { ...after, diverged: inner.diverged };
            }
            after = rejoin(after, inner);
          }
          if (s.elseBody) {
            const inner = walkBody(s.elseBody, {
              env: new Map(cur.env),
              at: join(cur.at, armsCond.at),
              why: armsCond.at === 'uniform' ? cur.why : armsCond.why,
              via: armsCond.at === 'uniform' ? cur.via : via,
              diverged: cur.diverged,
            });
            merged = merged === undefined ? inner.env : mergeEnv(merged, inner.env);
            if (inner.diverged !== undefined && cur.diverged === undefined) {
              after = { ...after, diverged: inner.diverged };
            }
            after = rejoin(after, inner);
          }
          cur = { ...after, env: merged === undefined ? cur.env : mergeEnv(cur.env, merged) };
          break;
        }
        case 'for': {
          // The init runs once, before the condition; the body and the update run under it.
          // A value carried round the loop is seen by iterating to a fixpoint, which is what
          // makes `a = b; b = c; c = <non-uniform>` reach `a` however long the chain is.
          //
          // So is the class an iteration STARTS at. The first starts at the loop's own; once
          // one has taken a `break` or a `continue` under control flow that is not uniform, or
          // the condition has read a value the invocations do not share, the next is reached
          // by a subset of the invocations, and so is every statement of the body, the ones
          // above the jump included (see `Exit`), and the condition itself: Tint refuses the
          // `workgroupUniformLoad` in `i < lid.x + workgroupUniformLoad(w)`, measured, since
          // the condition is a `break` at the top of the body. The flow after the loop is the
          // loop's own again, with what a `break` carried out of it.
          const outer = walk([s.init], cur);
          let env = outer.env;
          let enter: Known = { at: outer.at, why: outer.why, via: outer.via };
          let diverged = outer.diverged;
          let broke: Exit | undefined;
          const saved = { breakLeaves, loopBase };
          breakLeaves = 'loop';
          const rounds = 2 * writesIn(s.body) + 4;
          for (let i = 0; i <= rounds; i++) {
            const c = classify(cx, env, s.cond);
            const named = degrade(enter, { ...c, via: 'loop' });
            const iteration: Flow = {
              env: new Map(env),
              at: named.at,
              why: named.why,
              via: named.via,
              diverged,
            };
            checkExpr(s.cond, { ...iteration, at: enter.at, why: enter.why, via: enter.via });
            loopBase = iteration.at;
            const body = walk(s.body, iteration);
            const afterUpdate = walk([s.update], {
              ...body,
              env: body.continued ? mergeEnv(body.env, body.continued.env) : body.env,
            });
            const next = mergeEnv(env, afterUpdate.env);
            const exits = c.at === 'non-uniform' ? { ...c, via: 'loop' as const } : undefined;
            const nextEnter = degrade(
              degrade(degrade(enter, exits), body.broke?.at),
              body.continued?.at,
            );
            const nextDiverged =
              diverged ??
              (afterUpdate.diverged && {
                ...afterUpdate.diverged,
                via: afterLoop(afterUpdate.diverged.via),
              });
            const settled =
              sameEnv(next, env) && nextEnter.at === enter.at && nextDiverged?.at === diverged?.at;
            env = next;
            enter = nextEnter;
            diverged = nextDiverged;
            broke = body.broke;
            if (settled) break;
          }
          ({ breakLeaves, loopBase } = saved);
          cur = { ...outer, env: broke ? mergeEnv(env, broke.env) : env, diverged };
          break;
        }
        case 'switch': {
          const c = classify(cx, cur.env, s.scrut);
          const inner = join(cur.at, c.at);
          const w = c.at === 'uniform' ? cur.why : c.why;
          const via = c.at === 'uniform' ? cur.via : 'branch';
          let merged: Env | undefined;
          let diverged = cur.diverged;
          let after = cur;
          const leaves = breakLeaves;
          breakLeaves = 'switch';
          for (const body of [
            ...s.cases.map((x) => x.body),
            ...(s.defaultBody ? [s.defaultBody] : []),
          ]) {
            const out = walkArm(body, {
              env: new Map(cur.env),
              at: inner,
              why: w,
              via,
              diverged: cur.diverged,
            });
            const landed = out.broke ? mergeEnv(out.env, out.broke.env) : out.env;
            merged = merged === undefined ? landed : mergeEnv(merged, landed);
            diverged = diverged ?? out.diverged;
            after = rejoin(after, { ...out, broke: undefined });
          }
          breakLeaves = leaves;
          cur = {
            ...after,
            diverged,
            env: merged === undefined ? cur.env : mergeEnv(cur.env, merged),
          };
          break;
        }
        case 'return':
          if (cur.at !== 'uniform' && cur.diverged === undefined) {
            cur = {
              ...cur,
              diverged: {
                at: cur.at,
                why: cur.why,
                via: rank(cur.at) > rank(loopBase) ? 'return' : cur.via,
              },
            };
          }
          break;
        case 'break':
        case 'continue': {
          // Only a jump under DEFINITELY non-uniform control flow narrows what follows it. No
          // old rule refused a barrier beside `if (done(i)) { break; }`, where `done` is a
          // helper this walk cannot see through, and Tint accepts it, measured; so `unknown`
          // keeps no refusal here. Named for the jump, and `degrade` keeps the flow it lands in
          // when that was already as non-uniform, so a `break` on a uniform in a loop `lid.x`
          // bounds leaves the loop named.
          const exit: Exit = {
            env: cur.env,
            ...(cur.at === 'non-uniform'
              ? {
                  at: {
                    at: cur.at,
                    why: cur.why,
                    via:
                      s.s === 'continue'
                        ? 'continue'
                        : breakLeaves === 'switch'
                          ? 'switch-break'
                          : 'break',
                  },
                }
              : {}),
          };
          cur =
            s.s === 'break'
              ? { ...cur, broke: joinExit(cur.broke, exit) }
              : { ...cur, continued: joinExit(cur.continued, exit) };
          break;
        }
        default:
          break;
      }
    }
    return cur;
  };

  const walkArm = (stmts: readonly Stmt[], flow: Flow): Flow => {
    armDepth++;
    try {
      return walk(stmts, flow);
    } finally {
      armDepth--;
    }
  };

  const rejoin = (after: Flow, arm: Flow): Flow => {
    const broke = joinExit(after.broke, arm.broke);
    const continued = joinExit(after.continued, arm.continued);
    const { at, why, via } = degrade(
      degrade({ at: after.at, why: after.why, via: after.via }, arm.broke?.at),
      arm.continued?.at,
    );
    return {
      ...after,
      at,
      why,
      ...(via === undefined ? {} : { via }),
      ...(broke === undefined ? {} : { broke }),
      ...(continued === undefined ? {} : { continued }),
    };
  };

  walk(f.body, entry);
}

function pickedBySelect(t: ShaderType): boolean {
  return t.kind === 'scalar' || t.kind === 'vec' || t.kind === 'f64';
}

/** Every INDEX expression a write's target evaluates on its way to the root: `i` for `a[i]`,
 *  and `i` and `j` for `a[i].b[j]`.
 *
 *  A write's target is not only a place, it is a computation, and WGSL taints the written
 *  variable with it. `a[u32(x)] = y` makes every element of `a` depend on `x`, because WHICH
 *  element took `y` is what `x` decided — so a later `a[0]` is only as uniform as `x` is.
 *  Reading the assigned value alone accepted `if (idx(v.uv.x, k) > 0.5) { textureSample(…) }`
 *  for an `idx` that writes `a[u32(x)] = y` and returns `a[0]`, where Tint answers
 *  `'textureSample' must only be called from uniform control flow` and names `v` as the
 *  possibly non-uniform parameter. Triangulated when it was found: the READ-side index
 *  (`return a[u32(x)]`) was already refused, and the same program with no index depending on
 *  the parameter (`a[0] = y`) is accepted by Tint too, so the write-side index was exactly
 *  the gap. */
function targetIndices(target: Expr): Expr[] {
  switch (target.op) {
    case 'index':
      return [target.idx, ...targetIndices(target.base)];
    case 'member':
      return targetIndices(target.base);
    default:
      return [];
  }
}

function rootVarref(target: Expr): string | undefined {
  switch (target.op) {
    case 'varref':
      return target.name;
    case 'member':
      return rootVarref(target.base);
    case 'index':
      return rootVarref(target.base);
    default:
      return undefined;
  }
}

function bind(flow: Flow, name: string, value: Known): Env {
  const next = new Map(flow.env);
  next.set(name, value);
  return next;
}
