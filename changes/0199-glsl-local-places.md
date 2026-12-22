---
id: '0199'
title: On GLSL ES 3.00 a struct or array local that a call reads or writes in place is read and written by its name, not copied at the call
status: implemented
rules:
  - '7.2'
  - '8.25'
  - '8.28'
surface:
  - 14
  - 26
  - 70
exports: []
exports-removed: []
codes: []
examples: []
names: []
downstream: []
---

**Document control**

| Field                         | Record                                                                                                                                                                                                                                                                                                                                             |
| ----------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Identity and status           | Proposal 0199, `status: implemented`. The front matter is the identity and lifecycle authority.                                                                                                                                                                                                                                                    |
| Date and attribution          | Authored 2026-12-21, UTC, by a Claude Code agent (a child session of the orchestrating session). Amendment 1, the same day, added surface §14, which the implementation found. The date is the authorship date, not an approval date.                                                                                                              |
| Request source                | Issue [#2358](https://github.com/typeshade/typeshade/issues/2358), item 2, filed by the owner on 2026-12-21: an array field in a class makes the first ANGLE D3D11 link 5 to 8 times slower than a local array (13.5 to 15.9 s against 1.8 to 2.0 s). The issue is the motivation. It is not the claim of this proposal (What changes, The claim). |
| Applicability / effectivity   | `docs/language-design.md` (Rule 8.28), `reqs/` (its item), `docs/use-typeshade-surface.md` §26 and §70, the GLSL ES 3.00 lowering (`src/core/backends/glsl/`), and the GLSL golden snapshots. WGSL, the CPU tiers, the exports, the diagnostic codes and the examples do not change. No release version is assigned.                               |
| Review baseline               | `main` at `c97c081d98ccdba947351097fc3d6b114de91dd8` (2026-12-21).                                                                                                                                                                                                                                                                                 |
| Review and revision authority | No pull request is assigned when this file is written. Git records the revisions of this file. The merge of its pull request with `status: accepted` records the decision. Pull request [#2362](https://github.com/typeshade/typeshade/pull/2362) removes a different copy (LICM) under Rule 8.28 with no proposal.                                |

## What changes

**The claim.** This proposal removes copies. On GLSL ES 3.00, a call no longer copies a whole
struct or a whole fixed-size array that is a local passed to a helper. The exemption of Rule 8.28
for a local is removed, so the GLSL structure matches the WGSL structure (OD-11, OD-15, Rule
8.28). The proposal makes no claim of speed. Each statement about speed or link time in this file
is labelled as unmeasured. The owner decided this claim on 2026-12-21 (Owner's decisions).

**Fact.** Rule 8.28 says: "A call must not copy a struct or a fixed-size array that its callee
only reads when the argument is a place: a `let` local, …". It then exempts one case: "A local
on GLSL ES 3.00, where no reference only reads, and an argument that is no place stay a copy
taken at the call." A reference that a callee writes through is an `inout` parameter on GLSL ES
3.00 (Rules 8.10 and 8.25), which GLSL defines as a copy in at the call and a copy out at the
return. A struct that a function returns into a local is a copy too: "GLSL ES 3.00's `out`
parameter is a copy back, so the return stays there."

**Fact.** For a module variable, GLSL ES 3.00 already has no copy. Rule 8.28 reaches a
module-scope place "through a copy of the function that reads the place by its name", and a
reference a callee writes through to a module variable "through a copy of the function that
writes the variable by its name". With `let acc: Acc;` at module scope, `acc.add(i, x)` is
`Acc_add_acc(i, x)` and `acc.sum()` is `Acc_sum_acc()`, and neither copies `acc`.

**Proposal.** On GLSL ES 3.00, a struct or fixed-size array local that a call takes as a place
is declared at module scope, under a name of the compiler's own, and its declaration becomes an
assignment at the same statement. A call takes it as a place when it is:

1. an argument that Rule 8.28 covers (a method's object, a getter's object, a struct or array
   argument of a function of the file that does not write that parameter), or a field or an
   element of one;
2. a reference that the callee writes through (Rules 8.10 and 8.25), or a field or an element of
   one.

The calls then take the existing route for a module-scope place
(`lowerGlobalPlaceArguments`, `src/core/backends/glsl-global-places.ts`). The exemption sentence
of Rule 8.28 becomes: "An argument that is no place stays a copy taken at the call."

A declaration with an initializer becomes an assignment of that initializer at the same
statement. A declaration with no initializer (`let a: Acc;`) becomes an assignment of the zero of
its type at the same statement (`fs_a = Acc(float[16](0.0, …));`), because Rule 7.6 says that
every target starts a local declared with no initializer at the zero of its type. Today
`glslModuleVar` writes `glslZero` when a variable has no initializer
(`src/core/backends/glsl/backend.ts`, `glslModuleVar`). The assignment of the zero is a value
assignment and no call copy. Without it, a local declared in a loop, or in a helper that is
called twice, would keep the value of the earlier trip or call. The module-scope declaration has
no initializer, and it is emitted in each stage whose entry reaches the function that owns the
local. Today `glslModuleVar` always writes an initializer, and every module variable is emitted
in both stages. The implementation adds the two forms (the declaration with no initializer and
the declaration in the stages that reach the owner) for a moved local only. The name of the
moved variable avoids the names of the functions and the names of the module variables of the
module (`fresh` in `src/core/backends/glsl-global-places.ts` checks only the names of the
functions).

A parameter of a function is no local, and it is not moved: the proposal covers a `let` or
`const` local of a function body.

**Not in this proposal.** A struct that a function returns into a local stays a copy on GLSL ES
3.00, as Rule 8.28 says today ("GLSL ES 3.00's `out` parameter is a copy back, so the return
stays there"). GLSL has no return-into-place form, for a module variable either. A GLSL port of
`src/core/backends/wgsl-return-into.ts` is a new emit form and needs its own proposal.

Example (`docs/use-typeshade-surface.md` §26). The source does not change.

```ts
class Acc {
  v: array<f32, 16>;
  add(i: u32, x: f32) { this.v[i] = this.v[i] + x; }
  sum(): f32 { let s = 0.; for (let i: u32 = 0; i < 16; i++) s += this.v[i]; return s; }
}
@fragment export function fs(p: builtin<"position">): location<0, vec4> {
  const acc = new Acc();
  for (let i: u32 = 0; i < 32; i++) acc.add(i % 16, f32(i) * p.x);
  return vec4(acc.sum(), 0., 0., 1.);
}
```

Before (GLSL ES 3.00, `main` at `c97c081d`): each `Acc_add` copies 16 floats in and 16 out, and
`Acc_sum` copies 16 in.

```glsl
void Acc_add(inout Acc self_, uint i, float x) { self_.v[i] = (self_.v[i] + x); }
float Acc_sum(Acc self_) { … s += self_.v[i]; … }
void main() {
  Acc acc = Acc(float[16](0.0, …));
  for (uint i = 0u; (i < 32u); i = (i + 1u)) { Acc_add(acc, (i % 16u), (float(i) * p.x)); }
  _ret = vec4(Acc_sum(acc), 0.0, 0.0, 1.0);
}
```

After: no call copies `acc`.

```glsl
Acc fs_acc; // emitted in the fragment stage only
void Acc_add_fs_acc(uint i, float x) { fs_acc.v[i] = (fs_acc.v[i] + x); }
float Acc_sum_fs_acc() { … s += fs_acc.v[i]; … }
void main() {
  fs_acc = Acc(float[16](0.0, …));
  for (uint i = 0u; (i < 32u); i = (i + 1u)) { Acc_add_fs_acc((i % 16u), (float(i) * p.x)); }
  _ret = vec4(Acc_sum_fs_acc(), 0.0, 0.0, 1.0);
}
```

**Exclusions.**

- A local that no call takes as a place stays a local. A local array that the function indexes
  itself has no call copy, and the issue measured it as the fast form.
- A local is moved or not as a whole. Of the three routes of Rule 8.28 that keep a copy, only one
  can apply to a local: another argument of the call is a reference the callee writes through to
  the same place. A callee cannot name a caller's local, and a local is never memory that other
  invocations share. `TS8074` refuses two references of one root where the callee writes either,
  except two disjoint parts of the root (`partAtOnce`,
  `src/compiler/ts/lower/references.ts`, lines 226 to 237 and 288). So the keep-copy route holds
  for a call whose arguments are disjoint parts of one local, one of them written. A call under
  that route passes the moved variable by value, as it does for a module variable today. The
  claim "no call copies a moved local" holds except for calls under this route. The equivalence
  tests (Acceptance criteria) hold every program to the values it computes today.
- WGSL does not change: its pointers already remove these copies (changes 0103, 0104, 0105).

## Why

**Fact (the motivation, as reported in issue #2358).** Issue #2358 measured three forms of one set of coverage slots in a fragment shader of
about 45,000 GLSL characters with 11 loops, on Windows 11, Chrome, ANGLE D3D11: one local per
slot, 2.5 to 2.7 s; a local array, 1.8 to 2.0 s; an array field of a class, 13.5 to 15.9 s. This file did not repeat the measurement. The
measurement does not gate this proposal, because the proposal claims a copy removal and no speed.

**Fact.** A representative program (a class with an `array<f32, 16>` field, helpers that read it,
write it and return it, called in loops) emits these copies on GLSL ES 3.00 at `c97c081d`. Each
one moves the whole array:

| Kind of copy                                        | Count in the program's GLSL      | GLSL form                      |
| --------------------------------------------------- | -------------------------------- | ------------------------------ |
| LICM hoist of an array field out of a loop          | 4                                | `float[16] _licm0 = c.slots;`  |
| Struct argument that the callee only reads          | 11 arguments                     | `float total(Cov c)`           |
| Struct reference that the callee writes through     | 3 functions, 1 in a 32-trip loop | `void addSlot(inout Cov c, …)` |
| Struct returned into a local (not in this proposal) | 2 functions                      | `Cov fresh() { … return c; }`  |

The same program on WGSL has none of them. Pull request #2362 removes the first row under Rule
8.28 with no proposal. Rows 2 and 3 are the exemption that this proposal removes. Row 4 needs its own proposal.

**Inference (unmeasured).** FXC, which ANGLE D3D11 uses, inlines every function. An array that a function
indexes at a run-time index lives in an indexable temporary register file (`x#[]`). A copy of
such an array is one move for each element, and the moves of a copy in and out cannot be
removed when the array is indexed at a run-time index. The longer link time of the class form is
consistent with this, and the local array form has no call copies at all. This is an inference,
not a measurement: this proposal was written on Linux, with no ANGLE D3D11. The inference explains
the motivation. It does not gate the proposal.

**Not claimed.** This proposal does not claim a shorter link time, a faster draw or a smaller
emit. The module-scope form was never measured on ANGLE D3D11 (Open risk below).

**Fact.** GLSL ES 3.00 forbids recursion, also static recursion (GLSL ES 3.00 specification,
§6.1). A function therefore has at most one activation at a time, and one module-scope variable
for each moved local holds the value the local would hold during that activation. A local
declared in a loop is assigned at its declaration at each iteration, with its initializer or with
the zero of its type, as it was initialized there before (Rule 7.6). The variable of a helper
that is called twice is assigned again at each call, at the same statement. A module-scope
variable of a vertex or fragment shader is private to its invocation.

**Alternatives.**

- Inline every function that takes a struct local on GLSL. This removes the copies too, but it
  grows the emit at each call, and the production plugin `inline()` is under investigation for a
  wrong image (#2358, item 1).
- Take the struct apart into one parameter for each field (OD-9). An array field is still one
  parameter that GLSL copies, so the array copy remains.
- Keep the copy and leave it to the driver. Inference (unmeasured): ANGLE D3D11 does not remove the
  copy. The issue measured link time, not the removal of a copy, so it does not show this.

**Cost (estimate).** The route clones a callee for each place that its calls use, as it does for
module variables today, and it clones the whole subtree of callees that receive the place, in
the rounds of `glsl-global-places.ts`. A helper called with ten different locals is emitted ten
times, and so is each helper it hands the place to. If FXC
inlines every call, as the inference above says, the size after inlining does not grow, but the
GLSL text does (inference, unmeasured). The implementation measures the emit size of the GLSL
goldens before and after and records it. The measure is a count of emitted text, as
`docs/compiler-owns-performance.md` section 2 counts it ("counts of emitted text, not times").

**Risk: purity.** `lowerGlobalPlaceArguments` runs before `lowerForBackend` (function
specialization and inlining, call restructuring, LICM, CSE) in
`src/core/backends/glsl/lowering.ts`. A helper that wrote only locals would then write a module
variable (`fnWrites` in `src/core/passes/effects.ts`). The passes keyed on effects then stop: a
call that wrote nothing was fused, and the same call that writes a module variable is not. That
can cost the optimizer's work on these calls. It can also change the unmeasured link time, and a measurement can then report that the form is slower. The implementation does one of these, and
records which:

1. `effects.ts` reads a moved variable as private to the function that owns it. The owner
   function itself becomes a writer of a module variable (`fs_acc = …`), so the reading must
   cover each caller of the owner function too, and not only the helpers that receive the
   place.
2. Only the move of the locals, and the specialization of the calls that take them, run after
   `lowerForBackend`. The specialization of the module variables that the program declares today
   stays where it is, before `lowerForBackend`. The implementation then runs the specialization
   pass a second time, for the moved locals only. If the implementation moves the specialization
   of the module variables too, it declares that change first.

Both routes run the move after `readLocalsInPlace` (change 0142), which removes the declaration
of a local that is a second name of a place. The move then sees only the locals that still have a
declaration.

**Open risk: the D3D11 link time of the module-scope form is not measured.** Issue #2358
measured a local array (fast) and an array field passed to helpers (slow). Nobody measured a
module-scope array that helpers index by name (an HLSL `static` array after ANGLE). The module-scope
form can link slower or faster than the form it replaces (inference, unmeasured). The owner
declined the measurement on 2026-12-21 ("측정 거부합니다") and decided to proceed with the claim of
copy removal ("복사 제거로 주장 바꿔서 진행해주세요"). The orchestrating agent reads these two
decisions as an acceptance of this risk (Owner's decisions). The proposal is not withdrawn on this
risk.

To measure it later, follow these steps on Windows with Chrome on ANGLE D3D11:

1. Build the fragment shader of issue #2358 with the array field form and with the module-scope form.
2. Load each form in a new page, so that the first link is measured.
3. Record the link time of each form, with three or more runs for each form.

A later measurement that shows a regression opens a new change. It does not reopen this one.

## Owner's decisions

- OD-3: the copy is the compiler's work to remove; the author writes nothing new.
- OD-5: a struct or class instance is passed as JavaScript passes it. The moved local is the same
  object, read and written in place, which is closer to OD-5 than the copy.
- OD-9: the emitted code need not translate the source one-to-one; a local may live at module
  scope in the emit.
- OD-11: a cost that only the WebGL2 tier pays is the compiler's work to close.
- OD-15: the WebGL2 tier reaches parity with WebGPU, which has no such copy.

### Decisions of the owner

- 2026-12-21, the owner's words. The owner declined a measurement of the module-scope form on the
  owner's PC: "측정 거부합니다". The owner then answered the question whether to change the claim:
  "복사 제거로 주장 바꿔서 진행해주세요". English: change the claim to copy removal and proceed.
- 2026-12-21, the context of those words (the agent's record, not the owner's words). The proposal
  could not claim an improvement: its only stated benefit was the ANGLE D3D11 link time, and the
  module-scope form was never measured. This file is rewritten for the claim of copy removal.
- Reading of the orchestrating agent, not the owner's words. The orchestrating agent reads the two
  decisions as the acceptance of an open risk: the D3D11 link time of the module-scope form is
  unmeasured, and it can be slower than the form it replaces.

The proposal reverses no entry. It adds no author-facing name and no construct, and it changes no
meaning: every program computes the values it computes today (OD-14 leaves it with the agent).

## Why the compiler cannot do it

Not applicable: the proposal adds no name, no diagnostic code and no surface form. It changes the
text of Rule 8.28, which describes an emit, and the compiler does all of the work.

## What it touches

- Rule 8.28, the sentences that change:
  1. "A local on GLSL ES 3.00, where no reference only reads, and an argument that is no place stay
     a copy taken at the call." It becomes "An argument that is no place stays a copy taken at the
     call."
  2. The route sentence for GLSL ES 3.00, "for a module-scope place (a uniform block, an element
     of a `read` storage binding, a module variable)": it adds "or a local".
  3. "On GLSL ES 3.00 a reference a callee writes through (Rules 8.10 and 8.25) to a module
     variable is also reached through a copy of the function that writes the variable by its
     name": it adds "or to a local".
     The sentence on the return ("GLSL ES 3.00's `out` parameter is a copy back, so the return stays
     there") stays true: the return is out of scope. The Rationale sentence on a local of a place
     stays true: it speaks of a local that is a second name of a place.
- Rule 8.25, the last sentence: "an `inout` parameter on GLSL ES 3.00, or there, for a module
  variable, a copy of the function that writes the variable by its name (Rule 8.28)". It adds "or
  a local". The sentence on `TS8074` stays true: `inout` stays for a reference that is no moved
  local.
- Rule 7.2, the table rows of "a local function that writes `n` of the function around it"
  (`inout` in GLSL ES 3.00) and of "a write to a field or an element of an object parameter that
  its function writes" (an `inout` parameter on GLSL ES 3.00). Each adds "or a copy of the function
  that writes the moved local by its name". No row records a new divergence from TypeScript.
- Surface §26. It changes the sentence "A local stays an `in` copy on GLSL ES 3.00, which has no
  reference that only reads." Four statements stay true: "GLSL ES 3.00 keeps the return"
  (out of scope), the spelling "`inout Particle self_`" and the signature
  `float Rng_next(inout Rng self_)` (the spelling of a function whose argument is no moved local,
  such as a storage element), and the GLSL listing of `Particle_step`.
- Surface §14. It changes the sentence that a variable a local function writes "is passed by
  reference, a pointer in WGSL and an `inout` parameter in GLSL ES 3.00": it adds the struct or
  array local, which takes the route of the moved local (amendment 1).
- Surface §70. It changes the sentence "GLSL ES 3.00 takes an `inout` parameter" (a call of a
  function that writes its parameter) and the sentence "GLSL ES 3.00 the `inout` parameter" of
  the local function that captures an object: each adds the moved local. The sentence that GLSL
  ES 3.00 copies an `inout` argument in at the call and out at the return stays true.
- `src/core/backends/glsl/`: a lowering step that moves each qualifying local to module scope and
  feeds the existing module-place specialization, at the position that the purity risk above
  decides; a moved variable is declared with no initializer, in its own stage only.
- Tests: the emitted GLSL text of each kind (the argument that is only read, and the reference
  that the callee writes through), the equivalence tests of the plan below, and the WebGL2 compile
  gate.
- The paths that reach `lowerForGlsl`: `emitGlslModule`, `emitGlslFragment`, the portable fragment
  path (`emulateCompute`, with `lowerComputeToFragment` and `lowerStorageToDataTexture`), the
  storage path, and the pass program of Rule 11.8, which is a vertex shader
  (`src/core/passes/gl-compute.ts`, line 425, through `emitGlslStages`). Each path calls
  `lowerGlobalPlaceArguments`, and the move covers each of them.

### Draft impact estimate

- Known: one lowering step in the GLSL backend, and the golden snapshots that hold a struct local
  passed to a helper.
- Estimate: one pull request of about 300 lines of source and tests. Not measured.
- Unknown: the change of emit size over the GLSL goldens, and the choice of purity route (1 or 2).
  The implementation measures the first and records the second.
- Unknown and accepted: the D3D11 link time and the speed of the module-scope form. They need a
  measurement on Windows with ANGLE D3D11, which no CI runner has. The owner declined that
  measurement on 2026-12-21.

### Independent review record

**First review.** Reviewer: a Claude Code sub-agent (Opus) that did not write the proposal, on
2026-12-21, of the first revision (`c977419b`). Revision `98c5c59` answered it, and revision
`02c2cd7` changed the claim. Findings and answers:

1. Blocking. The return into a local (item 3) is a new GLSL emit form, also for module
   variables. Fixed: removed, and named as the work of a separate proposal.
2. Should-fix. A move before the optimizer makes helpers write a module variable and stops
   fusion, CSE and LICM of their calls. Fixed: recorded as a risk, with the two ways that the
   implementation chooses from.
3. Should-fix. The After text was not what the route emits (initializer, both stages). Fixed: the
   proposal declares the two new forms for a moved variable.
4. Should-fix. The speed of the module-scope form is not measured. Answered by the owner's
   decision of 2026-12-21: the owner declined the measurement and changed the claim to copy
   removal. The speed is now an open risk that the owner accepted, and the proposal makes no
   claim of speed.
5. Nits (the wording of the exclusion, the one keep-copy route, `let a: Acc;`, the clone of the
   subtree). Fixed.

**Second review.** Reviewer: a Claude Code sub-agent (Opus) that did not write the proposal, on
2026-12-21, of revision `02c2cd7` (the claim changed to copy removal). Verdict: accept after fixes.
Findings and answers:

1. B1, blocking. Rule 7.6 starts a local with no initializer at the zero of its type, and the
   proposal made `let a: Acc;` into nothing. Verified: `glslModuleVar` writes `glslZero` when no
   initializer exists (`src/core/backends/glsl/backend.ts`). Fixed: the declaration statement
   assigns the zero of the type, as an assignment and no call copy. The soundness text and the
   Proposal section say so.
2. S1. Rules 8.25 and 7.2 were not listed. Fixed: both are in `rules:`, and What it touches names
   the sentences that change and those that stay true.
3. S2. What it touches was stale. Fixed: the sentence on the return is removed (out of scope);
   the sentences of Rule 8.28, Rule 8.25, Rule 7.2, surface §26 and surface §70 are named.
4. S3. Acceptance criterion 1 had no pinned program and no counting method. Fixed: the Example
   program is pinned in a named test file, the count is defined, the exception for the keep-copy
   route is stated (`partAtOnce`), and a WGSL criterion is added. The expected count 2 is read
   from the Before listing, and the test pins it.
5. S4. The test plan lacked equivalence tests. Fixed: the plan lists seven cases. This file
   found no existing harness that runs a fragment program's GLSL against the oracle in CI, and
   says so.
6. S5. "Shows that ANGLE D3D11 does not remove it" was a claim with no measurement. Fixed:
   labelled inference (unmeasured).
7. S6. The decision record mixed the owner's words with the agent's reading. Fixed: the owner's
   words are the two quoted sentences only; the context and the acceptance of the risk are
   labelled as the agent's.
8. S7. The purity routes. Fixed: route 2 states that only the move of the locals runs after the
   optimizer; the owner function becomes a writer, and route 1 covers its callers.
9. N1 to N7. Fixed: "has no call copy"; "a measurement can then report that the form is slower";
   the harness is named (`bun run gate:differential`) with the compile test of criterion 3; the
   move runs after `readLocalsInPlace` (change 0142); the moved name avoids the module names too;
   the first review record names revision `98c5c59`; the emit size is a count of emitted text
   (`docs/compiler-owns-performance.md`, section 2).

No independent review has read this revision. The status stays `draft` until a review of it is
recorded.

### Acceptance criteria

Each criterion is measurable in CI or on Linux. None needs ANGLE D3D11.

1. Copy count. The representative program is the program of the Example above (class `Acc`,
   `array<f32, 16>` field, `add` in a loop, `sum`). The implementation adds it, with this source,
   to the `.test.ts` file that stands beside the new pass. The count
   is the number of GLSL function parameters of a struct type or a fixed-array type, qualified
   `in` (no qualifier) or `inout`, whose argument at a call is a moved local. At `c97c081d` the
   count of the representative program is 2 (`Acc_add` `inout`, `Acc_sum` `in`; the test pins the
   number). After the change the count is zero, except for the calls under the keep-copy route
   (Exclusions). The same count over the GLSL goldens is recorded before and after. The counts of
   the table of the Why section come from a program of the first revision that is not in the tree;
   the implementation replaces them with the counts of the pinned program.
2. Emit size. Measure the emit size of the GLSL goldens before and after, as counts of emitted
   text (`docs/compiler-owns-performance.md`, section 2), and record both.
3. Equivalence. The equivalence tests of the plan below pass. A test that compiles the GLSL of
   the representative program (a WebGL2 compile and link, `bun run gate:compile`) is part of it.
4. WGSL does not change. The diff of the WGSL emit goldens is empty (`bun run bake:goldens`
   leaves no WGSL diff).
5. Compile gate. The WebGL2 compile gate passes (Tint + WebGL2).
6. Both halves. A test of a moved local reads `compile()` and the language service
   (`bothTake` of `src/testing/both-halves.ts`).

**Equivalence tests (plan).** Each test compares the value that the CPU oracle
(`compileModule`, `compileModuleJs`, the shape of `src/compiler/ts/reference-reads.test.ts`)
computes with the value of the GLSL tier. The existing harness that runs GLSL on a device is
`bun run gate:differential` (`scripts/gpu-differential.ts`), which runs kernel plans on WebGL2.
This file found no harness that runs the GLSL of a fragment program against the oracle in CI. The
implementation adds each case below to `gate:differential` where the case is a kernel plan, and
otherwise reports the case as not run on a device. Each case is also a text test of the emitted
GLSL.

1. A struct local declared in a loop and re-entered, with an initializer and without one
   (`let a: Acc;` in the loop body). Each trip reads the zero or the initializer (Rule 7.6).
2. A helper that owns a moved local, called twice. The second call does not see the first.
3. A local passed to two helpers in one call, including `acc.add(0, acc.bump())`. The inner call
   that writes is bound ahead of the statement and takes effect first (Rule 7.9).
4. A vertex and fragment program whose helper is reached from both stages. The moved variable is
   declared in each stage whose entry reaches the helper.
5. The keep-copy route: a call that takes two disjoint parts of one local, one of them written
   (`partAtOnce`).
6. A local captured by a local function that writes it (Rule 8.17).
7. The portable fragment path (`emulateCompute`) and the pass program of Rule 11.8, which are
   compiled through `lowerForGlsl` as well.

### Amendments

**Amendment 1.** 2026-12-21. The implementation found that surface §14 states the GLSL ES 3.00
spelling of a variable that a local function writes as an `inout` parameter only. A struct or
array local that a local function writes is a moved local under this proposal (Acceptance
criteria, equivalence case 6), so the sentence names the moved-local route too. The amendment adds
§14 to `surface:` and to What it touches. No rule, export, name, code or example changes.

### Approval and plan record

Accepted on 2026-12-21 by the orchestrating agent (OD-14, OD-17). The owner answered the
proposal's question on 2026-12-21 ("복사 제거로 주장 바꿔서 진행해주세요"), and that answer covers the
merge (OD-14, change 4). The second independent review (of `02c2cd7`) gave "accept after fixes";
revision `02e5417` answers each of its findings. The orchestrating agent checked the answers to B1
(Rule 7.6 zero at the declaration), S5 (inference label) and S6 (the owner's words apart from the
agent's reading) against the text. The proposal adds no author-facing name, no construct and no
choice of meaning. Plan: one implementing pull request in `src/core/backends/glsl/`, within the
scope above, with the acceptance criteria above.

### Configuration and validation record

**Delivered configuration.** Pull request #2492, branch `claude/0199-glsl-local-places`, on `main`
at `e81da5e` with amendment 1 (#2491) as its base. Implementing commits: `39483ff` (the pass, the
rule and surface text, the goldens), `ab1c0a3` and `e234860` (fixes of the two independent reviews),
`0171064` (test pins, the bundle budget, `CHANGELOG.md`), `a319991` (the compile-gate leg and
this status) and `880d639` (sixteen more test pins, five GLSL size ceilings of
`large-zero-sweep.test.ts`). Bun 1.5.0, `typescript` as `package.json` pins it. Implemented by a Claude
Code child session of the orchestrating session.

**Purity route.** Route 2. `moveLocalPlaces` (`src/core/backends/glsl/moved-locals.ts`) runs last
in `lowerForGlsl`, after `lowerForBackend`, the IR plugins and `readLocalsInPlace`. It moves the
locals and then calls `lowerGlobalPlaceArguments` a second time with the moved names as its only
roots. The first call, for the module variables the program declares, stays where it was.

**Acceptance criteria, observed results (2026-12-21, Linux).**

1. Copy count. The representative program is pinned in
   `src/core/backends/glsl/moved-locals.test.ts` ("the program of the proposal copies acc at no
   call"). Before (`e81da5e`): 2 (`Acc_add(inout Acc self_, …)`, `Acc_sum(Acc self_)`). After: 0.
   Over the 250 GLSL goldens, the parameters of a struct or fixed-array type of the emitted
   functions other than `main`: 74 before, 3 after. The 3 take an argument that is no place
   (`clampTo(x, _opt_f32_(0.75, true))`, and two entry implementations that take their input
   struct). The counts of the Why table came from a program that is not in the tree; the pinned
   program's counts above replace them.
2. Emit size. The 250 GLSL goldens: 323707 bytes before, 331691 after (+7984, +2.5%). The growth is
   the cost the Why section estimates: a callee is emitted once for each moved local it reaches.
3. Equivalence. `moved-locals.test.ts` holds each of the seven cases of the plan, and the program
   of a moved name against a module variable, to the CPU oracle (`compileModule` at f64 and f32,
   `compileModuleJs`) and pins its GLSL text. Case 1 without an initializer is also a test built as
   IR, because the front end refuses that source (`TS8075`): the zero is observable on each trip.
   On a device: the eight `run(x)` programs were drawn on WebGL2 (ANGLE on SwiftShader, headless
   Chromium) through `drawnFunction` of `src/core/testing/draw-harness.ts`, 64 argument lists
   each, and every pixel equalled the f32 oracle bit for bit. That run is local and is not in CI:
   no case is a kernel plan, so none is added to `gate:differential`. Cases 4 and 7 (both stages,
   the portable fragment path, the pass program of Rule 11.8) are text tests only. The compile
   gate holds the representative program and three name-collision programs (the moved-local
   leg of `scripts/compile-gate.ts`).
4. WGSL. `bun run bake:goldens` changed GLSL goldens only (18 files); no WGSL golden changed.
5. Compile gate. `bun run gate:compile` on this branch with the moved-local leg (ANGLE on
   SwiftShader): 580 examples, WGSL on Tint 580, GLSL ES 3.00 on WebGL2 434 (vertex, fragment and
   link), render pipelines on Tint 392, failures 0.
   `TYPESHADE_DIFF_ARMS=class,glsl bun run gate:differential`: the GLSL arm 288 functions, failures
   0; the class arm 7 classes and 14 members, entry/webgl2 0 ULP over 9200 values, failures 0.
6. Both halves. The source tests read `compile()` and the language service through `bothTake`.

D3D11 link time: not measured (owner's decision 2026-12-21).

**Deviations.**

- Surface §14 was not declared. Disposition: closed by amendment 1 (#2491).
- The moved name avoids more than the names of the functions and module variables: every name a
  body declares or reads, each struct field name (an entry's field is a varying of that name),
  `_ret`, each `<binding>_block_` and the writer's globals (`GLSL_WRITER_GLOBALS`). The copies
  that the second call of `lowerGlobalPlaceArguments` makes avoid the same set. The two reviews
  found the collisions (a varying, `typeshade_first_instance`, a copy named after another moved
  local). Disposition: closed, inside "the name of the moved variable avoids …".
- A function that holds a `raw` statement keeps its locals, because the raw text can name one.
  Disposition: closed, an exclusion inside "a local that no call takes as a place stays a local"
  (the pass cannot see the place).
- Found and left: the copies of the first call of `lowerGlobalPlaceArguments` (module variables)
  still check only the names of the functions, so a copy can meet a module variable of its name.
  That is older than this change. Disposition: open, outside this proposal.

**Independent reviews of the implementation.** Opus 5.5 (adversarial) and Sonnet, both of `fe85e76`.
Neither found a program whose GLSL computes a value other than the oracle's. Both found the
collision with a varying (blocking); Opus found the writer's globals and the copy names; Sonnet
found the raw statement and the weak tests of case 1. Each is fixed in `ab1c0a3` or `e234860` and
pinned by a test.

## What it owes downstream

None. The source an author writes does not change, and no page shows the GLSL a local becomes.
