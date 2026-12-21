---
id: '0199'
title: On GLSL ES 3.00 a struct or array local that a call reads or writes in place is read and written by its name, not copied at the call
status: draft
rules:
  - '8.28'
surface:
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
| Identity and status           | Proposal 0199, `status: draft`. The front matter is the identity and lifecycle authority.                                                                                                                                                                                                                                                          |
| Date and attribution          | Authored 2026-12-21, UTC, by a Claude Code agent (a child session of the orchestrating session). The date is the authorship date, not an approval date.                                                                                                                                                                                            |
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

A declaration with an initializer becomes an assignment at the same statement. A declaration
with no initializer (`let a: Acc;`) becomes nothing: Rule 7.6 makes an assignment come before
any read. The module-scope declaration has no initializer, and it is emitted only in the stage
whose entry reaches the function that owns the local. Today `glslModuleVar` always writes an
initializer, and every module variable is emitted in both stages. The implementation adds these
two forms for a moved local only.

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
  itself costs nothing to keep, and the issue measured it as the fast form.
- A local is moved or not as a whole. Of the three routes of Rule 8.28 that keep a copy, only one
  can apply to a local: another argument of the call is a reference the callee writes through to
  the same place. A callee cannot name a caller's local, and a local is never memory that other
  invocations share. A call under that route passes the module variable by value, as it does for
  a module variable today. So every program computes the values it computes today.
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
declared in a loop is assigned at its declaration at each iteration, as it was initialized there
before. A module-scope variable of a vertex or fragment shader is private to its invocation.

**Alternatives.**

- Inline every function that takes a struct local on GLSL. This removes the copies too, but it
  grows the emit at each call, and the production plugin `inline()` is under investigation for a
  wrong image (#2358, item 1).
- Take the struct apart into one parameter for each field (OD-9). An array field is still one
  parameter that GLSL copies, so the array copy remains.
- Keep the copy and leave it to the driver. The measurement of the issue, as reported, shows that
  ANGLE D3D11 does not remove it.

**Cost (estimate).** The route clones a callee for each place that its calls use, as it does for
module variables today, and it clones the whole subtree of callees that receive the place, in
the rounds of `glsl-global-places.ts`. A helper called with ten different locals is emitted ten
times, and so is each helper it hands the place to. If FXC
inlines every call, as the inference above says, the size after inlining does not grow, but the
GLSL text does (inference, unmeasured). The implementation measures the emit size of the GLSL goldens before and after and records it.

**Risk: purity.** `lowerGlobalPlaceArguments` runs before `lowerForBackend` (function
specialization and inlining, call restructuring, LICM, CSE) in
`src/core/backends/glsl/lowering.ts`. A helper that wrote only locals would then write a module
variable (`fnWrites` in `src/core/passes/effects.ts`). The passes keyed on effects then stop: a
call that wrote nothing was fused, and the same call that writes a module variable is not. That
can cost the optimizer's work on these calls, and it can change the unmeasured link time. The implementation does one of these, and
records which:

1. `effects.ts` reads a moved variable as private to the function that owns it.
2. The move and the place specialization run after the optimizer.

**Open risk: the D3D11 link time of the module-scope form is not measured.** Issue #2358
measured a local array (fast) and an array field passed to helpers (slow). Nobody measured a
module-scope array that helpers index by name (an HLSL `static` array after ANGLE). The module-scope
form can link slower or faster than the form it replaces. The owner declined the measurement on the
owner's PC on 2026-12-21 ("측정 거부합니다"). The owner accepted this risk by the decision of
2026-12-21 (Owner's decisions). The proposal is not withdrawn on this risk.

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

- 2026-12-21. The proposal could not claim an improvement: its only stated benefit was the ANGLE
  D3D11 link time, and the module-scope form was never measured. The owner declined a measurement
  on the owner's PC: "측정 거부합니다". The agent asked whether to change the claim to copy removal.
  The owner answered: "복사 제거로 주장 바꿔서 진행해주세요". English: change the claim to copy
  removal and proceed. This file is rewritten for that claim. The owner accepted the unmeasured
  D3D11 link time as an open risk.

The proposal reverses no entry. It adds no author-facing name and no construct, and it changes no
meaning: every program computes the values it computes today (OD-14 leaves it with the agent).

## Why the compiler cannot do it

Not applicable: the proposal adds no name, no diagnostic code and no surface form. It changes the
text of Rule 8.28, which describes an emit, and the compiler does all of the work.

## What it touches

- Rule 8.28: the exemption sentence for a GLSL ES 3.00 local, and the sentence on the return.
- Surface §26: the sentences "A local stays an `in` copy on GLSL ES 3.00" and "GLSL ES 3.00 keeps
  the return".
- Surface §70: the `inout` description of a local handed to a function that writes it.
- `src/core/backends/glsl/`: a lowering step that moves each qualifying local to module scope and
  feeds the existing module-place specialization, at the position that the purity risk above
  decides; a moved variable is declared with no initializer, in its own stage only.
- Tests: the emitted GLSL text of each of the three kinds, the CPU oracle against the GLSL tier
  through the existing equivalence harness, and the WebGL2 compile gate.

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

Reviewer: a Claude Code sub-agent (Opus) that did not write the proposal, on 2026-12-21, of the
first revision (`c977419b`). Findings and answers:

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

Revision of 2026-12-21 (the claim changed to copy removal): no independent review has read this
revision. A new independent review follows, and the status stays `draft` until it is recorded.

### Acceptance criteria

Each criterion is measurable in CI or on Linux. None needs ANGLE D3D11.

1. Copy count. Count the whole-struct and whole-array copies in the GLSL of the representative
   program (Why) and of the GLSL goldens, before and after. The target is no copy of a moved local
   at a call. The count of each kind in the Why table, rows 2 and 3, goes to zero for a local.
2. Emit size. Measure the emit size of the GLSL goldens before and after, and record both.
3. Equivalence. The CPU oracle and the GLSL tier agree on the representative program and on the
   goldens that the change touches, through the existing equivalence harness.
4. Compile gate. The WebGL2 compile gate passes (Tint + WebGL2).
5. Both halves. A test of a moved local reads `compile()` and the language service
   (`bothTake` of `src/testing/both-halves.ts`).

### Approval and plan record

This record does not yet apply. Acceptance will require the review above, the merge of this pull
request with `status: accepted`, and the scope above.

### Configuration and validation record

This record does not yet apply. Delivery will require the commits that implement it, the GLSL
emit tests, the equivalence tests against the CPU oracle, the compile gate (Tint + WebGL2), the
copy counts and the emit-size measurement of the acceptance criteria, and the statement
"D3D11 link time: not measured (owner's decision 2026-12-21)".

## What it owes downstream

None. The source an author writes does not change, and no page shows the GLSL a local becomes.
