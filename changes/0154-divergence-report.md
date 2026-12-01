---
id: '0154'
title: In a development build, a kernel function's GPU result is compared with the CPU oracle for a bounded sample of real calls and a fixed set of edge inputs, and the first differing expression is named
status: draft
rules:
  - '11.26'
surface:
  - 38
  - 64
  - 66
exports:
  - TypeshadeViteOptions
  - ConsoleSite
exports-removed: []
codes: []
examples: []
names: []
downstream:
  - repo: typeshade.github.io
    what: The API reference row of TypeshadeViteOptions gains divergence, and ConsoleSite gains its probe field. The pages that quote surface §64 (the plugin's options), §66 (the console buffer) and §38 (the determinism report) gain the divergence report (en and ko). The dev-mode pages that say a GPU result that differs from the oracle is "not reported yet" follow the new text. compiler-changes.md records 0154
  - repo: vscode-typeshade
    what: The skill's references/host.md, which names the plugin's console option, gains the divergence option and the report's shape. Any hover or fixture text that says a GPU result is not compared with the oracle follows the new text. compiler-changes.md records 0154
---

<!-- doc-refs: skip-file — a proposal names the files it will add, and files of the repositories downstream, which this tree does not have -->

**Document control**

| Field                         | Record                                                                                                                                                                                                                                                                                                    |
| ----------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Identity and status           | Proposal 0154, `status: draft`. The front matter is the identity and lifecycle authority.                                                                                                                                                                                                                 |
| Date and attribution          | 2026-11-30, Asia/Seoul (the drafting date). An AI agent (Claude, for the owner) drafted it from roadmap item 19 and from the idea list of a request that the owner approved on the same date ("진행 승인"). This row is attribution, not approval of the design.                                          |
| Applicability / Effectivity   | `src/core/host-kernel.ts` (`callKernel`, `runKernel`, `runChecked`), `src/vite.ts`, `src/compiler/ts/host-module.ts`, `src/core/console.ts`, `src/core/passes/determinism.ts`, `docs/language-design.md` Section 11, and `docs/use-typeshade-surface.md` §38, §64 and §66. No release is assigned (OD-6). |
| Review baseline               | `origin/main` at `d08b1e00db9e60dd665f727f376a81d9b6bf0104`. Every "today" claim below was read from the files of that commit on 2026-11-30. No claim was measured on a GPU.                                                                                                                              |
| Review and revision authority | The pull request that adds this file. No pull request is assigned yet. Git records revisions. PR review and merge records establish decisions.                                                                                                                                                            |

## What changes

Roadmap item 19 (`docs/roadmap.md`, line 275) reads: "in a development mode a GPU result is compared with the
oracle per invocation and the first differing expression is named, using the log buffer from 6".
This proposal makes that mode.

The author writes no new construct. The change is a host and tool feature (OD-3, "Why the compiler cannot
do it" below).

### Fact: what exists today

Facts, read at `origin/main` `d08b1e00`:

- A host call of a kernel function (Rule 8.21, Rule 8.22) runs on the first tier of the owner's policy
  that can run it (Rule 11.8). The tier loop is `runChecked` in `src/core/host-kernel.ts`. A WebGPU or WebGL2 run
  reads each array the function writes back into the caller's array in place.
- The CPU tier of the same call is the oracle's generated code at `f32` (Rule 11.7). The Vite plugin already
  writes it into the generated module, next to the WGSL (`src/vite.ts`, `src/compiler/ts/host-module.ts`).
- The generated CPU code equals the interpreter oracle bit for bit. Arm A of
  `src/core/testing/random-kernel-differential.test.ts` holds it, on generated kernel functions.
- A gate compares the GPU with the oracle: `scripts/gpu-differential.ts`. It runs generated programs, in CI, over inputs
  chosen so that every operation has one answer on every target. It is not a caller-facing mode.
- `compile().determinism` lists each operation that may differ by driver (Rule 11.5, surface §38,
  `src/core/passes/determinism.ts`). Each row has a kind (`ulp`, `absolute`, `inherited`, `unbounded`, `filtered`, `target`, `emulated`, `order`).
  A row's `where` names functions, not expressions.
- `compile(src, { console: 'gpu' })` makes the WGSL record each `console.*` call in a `_console` storage buffer. Each entry holds a
  site number, the invocation and the argument words. `decodeConsole` rebuilds the events the CPU sink gets, ordered by
  invocation. Change 0014 says item 19 adds "rows of another kind" to the site table.
- The Vite plugin turns that recording on in `vite dev` by default (`typeshade({ console })`, surface §64). The runtime reads
  the buffer back after the dispatch (`consoleFor` in `src/core/host-entry.ts`).
- GLSL ES 3.00 records no console call (change 0014). The WebGL2 tier of a kernel call reads each written array back to the host.
- `docs/dx.md` principle 3 says every failure points at the line the developer wrote, "for a GPU result that differs
  from the oracle". The bar row "Development mode compares the GPU with the oracle automatically" says "Waits on item 19".

### Proposal: the behaviour

In a development build, a call of a kernel function that runs on a GPU tier is compared with the CPU tier. The author's code does
not change. The report appears on the console when a result differs.

1. **Sample.** Before the dispatch, the call layer copies the host arrays and scalar values of the first 500 calls of each kernel
   function. After the GPU run, it runs the CPU tier on the copy and compares. A cap of bytes (proposed: 64 MiB of copies in all)
   and a cap of elements for one call (proposed: 2^20) also bound the cost. A call over a cap is not sampled and is counted.
   The numbers are proposed defaults. A measurement fixes them before implementation.
2. **Compare.** The comparison covers the result, each array the function writes and a held length (change 0094). It is bitwise: the
   comparison reads `f32` as its `u32` bits. A NaN equals a NaN. The cases that carry no claim are in "The edge inputs".
3. **Name the expression.** When a call differs, the call layer dispatches the function once more on a copy of the saved inputs,
   with a probe variant of its WGSL that records the value of each statement-level expression in the console buffer. The CPU tier
   runs the same probe variant. The first probe whose values differ, by invocation (z, then y, then x) and then by program order,
   is the first differing expression. The report gives its file, line and column from the site table (a `SourceSpan`), and
   the author's text of the expression. It never gives a generated WGSL name (`docs/dx.md`, principles 2 and 3).
4. **Classify.** The first differing expression has operands that agree, so the cause is an operation inside that expression, or a
   read of memory or a builtin. The report says whether the expression holds an operation that the determinism report lists, and
   with which row. A listed operation is "expected". Any other is "unexpected", which is a defect of the compiler or of a driver.
5. **Report.** The report is one block on the console. It never throws and never changes a result (Open question 3).

A **probe** is a site of a new kind in the console site table. It is the initializer of a `const` or `let`, the right side of an
assignment, the value of an element store and the operand of a `return`. A sub-expression is not a probe. Probes sit at statement level so
that one invocation writes a bounded number of words (Alternatives: every sub-expression).

The probe variant is built only when the divergence switch is on. It uses the pass that writes console entries (change 0014,
`src/core/passes/console-buffer.ts`, added by that change) and the CPU sink that already delivers console events. It adds no
GPU construct that the console buffer does not already use.

### The edge inputs

Beside the recorded calls, the call layer runs a fixed set of edge inputs once for each kernel function, after the function's first
sampled call. They run on scratch copies and never touch the caller's arrays. The set is fixed, so a run is reproducible.

| Edge                   | Inputs                                                                                                                             |
| ---------------------- | ---------------------------------------------------------------------------------------------------------------------------------- |
| Length of each array   | 0, 1, 257 (past one workgroup of 256) and 70,001 (two levels of partials of a reduction, as `scripts/gpu-differential.ts` runs it) |
| `f32` element values   | +0, -0, 1, -1, 0.5, the largest finite value, the smallest normal value, a subnormal value, NaN, +infinity, -infinity              |
| `i32` and `u32` values | 0, 1, the largest and smallest of the type, and -1 for `i32`                                                                       |

The rules of comparison for an edge input are the rules of `scripts/gpu-differential.ts` (its header, "BIT FOR BIT"):

- **Compared bitwise:** every invocation whose inputs and result are finite normal values, and every integer result. WGSL fixes the
  bits of integer arithmetic.
- **Compared as a value:** a zero. A difference in the sign of a zero is listed as driver-dependent. The gate records three
  answers for `min(0, -0)` (SwiftShader, the oracle and the specification's formula).
- **Listed as driver-dependent, never a failure:** an invocation that reads or produces a NaN or an infinity (WGSL §15.7.2, the
  Finite Math Assumption), and one that reads or produces a subnormal `f32` (§15.7.3, flush to zero).
- **Length 0:** compared exactly. No loop runs, and the result and the arrays must equal the CPU tier's.

The report prints one summary line for a function and its edge set: the inputs run, the inputs compared and equal, the inputs
listed as driver-dependent by class, and any difference. A listed input is a statement that the drivers may differ there. It is
not a claim that they do.

### The tiers (OD-9, OD-11)

| Tier of the call | What the report does                                                                                                                                                                                                          |
| ---------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| WebGPU           | The whole mode: sample, compare, name the expression, classify.                                                                                                                                                               |
| WebGL2           | The call already reads each written array back. The comparison of whole results works the same. The report names the first differing element and the loop. It does not name the expression: **not supported yet**. See below. |
| CPU              | The call is the oracle. Nothing is compared. The report says so once for a function that ran only here.                                                                                                                       |

For the WebGL2 tier, the missing piece is a probe record. GLSL ES 3.00 has no storage buffer and no atomic, and change 0014
defers "a slot texture" (one entry per invocation, a second render target). That work is open, not impossible. It would add the
probe rows to a GLSL lowering that Rule 10.5 defers. This proposal does not do it (Open question 4). Until then the report on WebGL2
lists the function's determinism rows, so an author sees which operations may explain the difference.

### Where the switch lives

A host needs a way to turn the mode off, and a test host needs to see that it is on. These are the options, with their costs.

| Option                                                               | Export change                                | Cost                                                                                                                                                                                       |
| -------------------------------------------------------------------- | -------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| A. `typeshade({ divergence: 'dev'                                    | 'never' })` (recommended)                    | `TypeshadeViteOptions` gains one field                                                                                                                                                     | One word of the host's learning. It matches `typeshade({ console })`. It is per build, so it decides what the generated module carries. Zero bytes with `'never'`. |
| B. `configure({ divergence })` or `createDevice({ divergence })`     | `DeviceOptions` (or `configure`) is reshaped | `configure()` is deprecated (change 0138, Amendment A1). A device option decides at run time, so the generated module must always carry the probe variant. That costs bytes in production. |
| C. Environment variable `TYPESHADE_DIVERGENCE`                       | none                                         | Hidden: no type, no editor help, no per-module choice. The plugin would still read it at build time. Hard to test.                                                                         |
| D. A `tshc diverge <module>` command                                 | none in the package API; a new CLI command   | It runs the edge set and no recorded calls. It suits a CI step. It does not cover real calls. It can be added later, on top of A.                                                          |
| E. A function `checkDivergence(module, fn, args)` in `typeshade/dev` | one new export                               | A programmatic check for tests. It repeats what the tool does on A. Add it only if a host asks for it.                                                                                     |

The proposal takes A. It also changes `ConsoleSite` (exported from `typeshade`) by one optional field, `probe`, which carries the
expression's text and its kind. `decodeConsole` skips probe entries, so its events do not change. If the implementation keeps the
probe rows in a type that is not exported, an amendment removes `ConsoleSite` from `exports`.

With A, `'dev'` is the default: the mode is on in `vite dev` and in a Vitest run, and off in `vite build`. There is no `'always'`.
The mode does not run in production (Open question 2 asks whether it should be on by default in development).

### Zero bytes when off

The probe variant and the checker are written into a generated module only when the switch is on. A build with `'never'` and every
`vite build` emit today's module byte for byte. The checker is reached through an import that only a dev-built module
makes, so a bundle that does not use it carries none of it. `src/bundle-split.test.ts` and `scripts/bundle-budget.json` hold this.
The implementation adds a check that a production bundle of an example holds no divergence code.

### Example before and after (OD-4)

The host's code does not change. The first column is what a host sees today when a GPU differs from the oracle. The second is
what it sees after.

```ts
// vite.config.ts: the same before and after
import { defineConfig } from 'vite';
import { typeshade } from 'typeshade/vite';
export default defineConfig({ plugins: [typeshade()] });

// app.ts: the same before and after
import { blend } from './blend.shade';
await blend(xs, ys, out); // on WebGPU in vite dev
```

Before: if the GPU writes a value that the CPU tier does not, `out` holds the GPU's value. Nothing says so. The author finds
it as a wrong picture or a wrong number, far from the line.

After: the same call prints a report. This is a format sample. It comes from no run.

```text
typeshade: GPU result differs from the CPU oracle in blend() on WebGPU
  call 37 of the first 500 sampled
  out[1042]  GPU 0.30000001192092896 (0x3e99999a)  CPU 0.3000000417232513 (0x3e99999b)
  first differing expression, invocation [1042, 0, 0]:
    blend.shade.ts:14:11  const t = mix(a, b, w)
    GPU 0.4000000059604645 (0x3ecccccd)  CPU 0.4000000357627869 (0x3eccccce)
  expected: yes. mix is listed in the determinism report: kind inherited, "inherited from a formula the driver may reassociate or fuse".
  this is not a defect of your code. It is the room WGSL gives a driver (surface §38).
```

A difference with no listed operation says "expected: no" and "no operation of this expression is listed in the determinism report".
A host that wants no report writes `typeshade({ divergence: 'never' })`.

### Tolerance: bitwise, with a classification

The oracle is the reference. The comparison is bitwise, always. There is no numeric tolerance in the comparison.

- Equality is **expected** where the function's determinism rows are empty or hold only `order` rows. An `order` row has one answer on every tier
  (Rule 7.2's tree). Bit equality across tiers is an observed result there, as `docs/compiler-owns-performance.md` says, and the gate
  checks it on the devices it runs on.
- A difference is **explained** where the first differing expression holds an operation with a row of another kind (`ulp`, `absolute`,
  `inherited`, `unbounded`, `filtered`, `target`, `emulated`). The report prints the row. It is a notice, not a failure.
- A difference is **unexplained** otherwise. The report prints it as a divergence.

The determinism report gives a bound in words, not a number (`DeterminismEntry.accuracy` is a string). A numeric tolerance would
need a number for each operation, and for a chain of operations an error analysis. `docs/computing-platform-plan.md` ("Decisions still open")
asks the same question: which transformations need exact equality and which accept tolerances that the user declares. This
proposal does not settle it. Open question 1 asks the owner.

### Ideas taken from fast-anything, and ideas refused

fast-anything ports hot functions to Rust and verifies them by replaying recorded real calls against the original.

| Idea                                                  | Decision | Reason                                                                                                                                                                   |
| ----------------------------------------------------- | -------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Record a bounded sample of real calls and replay each | Adapted  | The original (the CPU tier) is already in the module and is cheap, so each call is replayed at once. Nothing is stored on disk. A cap bounds the cost.                   |
| A fixed set of edge inputs beside the recorded calls  | Adapted  | The set follows the NaN, infinity, zero, subnormal and size cases of `scripts/gpu-differential.ts`. WGSL leaves some of them undefined, so those are listed, not failed. |
| Report the first differing call and the values        | Adapted  | The report adds the invocation, the author's expression and the determinism row. The call index is the call's position in the sample.                                    |
| Persist the recordings and replay them in a later run | Refused  | A stored input can hold private data. It goes stale when the function changes. The oracle is cheap to run live.                                                          |
| Accept a result that is "close enough"                | Refused  | The GPU computes what the CPU oracle computes (`docs/dx.md`). A tolerance is a numerical contract, which needs its own decision (Open question 1).                       |
| Run in production                                     | Refused  | The mode is a development tool. It copies inputs and doubles the work.                                                                                                   |

### Alternatives for naming the expression

- **Every sub-expression is a probe.** It names the exact operation. It makes the console buffer grow with the size of each expression,
  and it changes the optimizer's view of the function. Statement level is smaller and, because the first differing expression has
  agreeing operands, it still isolates the operation.
- **Run the probe variant on every call.** It would name the expression at once. It would double the GPU work of every sampled call.
  The probe run only follows a difference.
- **Bisect by prefixes of the function body.** It needs a new compile for each prefix and a way to read the value out. The console
  buffer already does that read.

### Scope of the first implementation

Facts that bound the first implementation:

- It covers a host call of a kernel function (Rule 8.21, Rule 8.22). A kernel function has an oracle in the generated module and
  host arrays to copy.
- It does not cover a `@compute` entry call (Rule 8.24) or a fragment draw. Their CPU tier covers portable kernels only today
  (`docs/roadmap.md`, X3). The first implementation does not add it. This is deferred, not impossible.
- It does not sample a call inside `fuse()` (change 0058). A fused plan dispatches the calls together and its scratch arrays have
  no host copy. This is deferred. A fused call is the likeliest place of a divergence, so a later change owns it.
- It does not sample a call whose array lives on the device (a `Buffer` or a `Resident`). A copy would need a blocking readback, and
  `docs/dx.md` ("What is not promised") says that a blocking readback stays visible. The report counts such calls as not sampled.

## Why

Principle 3 of `docs/dx.md` promises a source line for "a GPU result that differs from the oracle". The bar row says this "waits on item 19".
Row 4 of the dx table says a result that differs by driver is a second failure mode. The determinism report lists what may differ.
Nothing tells an author that it did.

Evidence that the gate is not enough: `scripts/gpu-differential.ts` runs generated programs on chosen inputs. It cannot see the author's real
inputs, and it runs in CI, not in the author's browser. Items 19 and 20 of the roadmap ask for the mode the gate already proves possible.

Assumptions, labelled:

- **Inference:** replay on the CPU tier is cheap enough for 500 calls of ordinary size. the header of `src/compute.ts` gives
  one point (200,000 invocations in about 21 ms on the CPU tier). The caps above come from it. A measurement is still owed (Draft impact estimate).
- **Inference:** the iterations of a loop that the proof of Rule 8.22 accepts are independent, so a window of a loop's range computes the
  same probe values as the whole range for the expressions before a fold. A test that compares the probes of a window with those
  of the whole range, on the generated kernels, must hold it before implementation.
- **Unresolved:** the cost of the probe variant in the dev bundle. Unmeasured.

## Owner's decisions

This proposal rests on these entries of `docs/owner-decisions.md`. It reverses no entry.

- **OD-3.** The author writes nothing new. The mode is the tool's work. The one switch is a host option, which turns the tool off.
- **OD-4.** The example above shows the host's code before and after, with a sample of the report. The options carry their costs.
- **OD-9.** The probe variant is a different WGSL and CPU text from the author's program, with the same meaning. The compiler
  chooses it.
- **OD-11.** The WebGL2 tier does the whole-result comparison now. Naming the expression there is "not supported yet", and the
  missing slot texture is recorded as open work, not as a limit of the design.
- **OD-6.** No release exists, so the new report owes no warning release.

OD-1, OD-2, OD-5, OD-7, OD-8 and OD-10 do not bear on this proposal.

## Why the compiler cannot do it

Not applicable: this proposal adds no author-facing name, no diagnostic code and no surface form. It adds one host option and one
runtime rule (Rule 11.26). The compiler does what it can: it writes the probe variant and the site rows. A comparison of a GPU result with the
CPU tier needs a GPU, the author's real inputs and the run. The compiler has none of these at compile time.

The author writes nothing new. The section is kept so that the review can test this claim.

## What it touches

- **Rule 11.26 (new).** In a development build, a kernel function's call that runs on a GPU tier is compared bitwise with the CPU tier
  for a bounded sample of calls and a fixed set of edge inputs. The rule names the cases that carry no claim (NaN, infinity,
  subnormal, the sign of a zero), the classification by the determinism report, and that the mode never changes a result. The
  proposed text is in "What changes".
- **Surface §38.** The determinism report gains the use of its rows to classify a divergence.
- **Surface §64.** The plugin's options gain `divergence`.
- **Surface §66.** The console buffer also carries probe entries. `decodeConsole` skips them.
- **Export `TypeshadeViteOptions`.** Gains `divergence?: 'dev' | 'never'`.
- **Export `ConsoleSite`.** Gains an optional `probe` field (see "Where the switch lives").
- **No code.** The report is run-time text, as a console line is. TS8071 is a compile-time warning of the console. This change adds no compile-time
  diagnostic.
- **No example.** The report needs a GPU. A journey of `bun run gate:journeys` covers it.
- **No author-facing name.** `names` is empty.
- **Code the implementation will change:** `src/core/host-kernel.ts` (the sample and the compare around `runChecked`),
  `src/vite.ts` and `src/compiler/ts/host-module.ts` (the option and the probe variant), `src/core/console.ts` (the probe row),
  the console lowering of change 0014, a new module for the checker, and `src/core/passes/determinism.ts` (a per-expression read of the rows).
- **Docs:** `docs/dx.md` (principle 3, row 4 and the bar rows), `docs/roadmap.md` (item 19), `docs/computing-platform-plan.md` (the two
  rows that say item 19 is not observed), `docs/debugging.md`, `AUTHORING.md` and a CHANGELOG entry.
- **Tests (required evidence):**
  - A both-halves rule does not apply, since the author writes no construct. `src/both-halves-policy.test.ts` is not triggered.
  - Instrument first (`AGENTS.md#gate-discipline`): a test that perturbs a GPU result on purpose, by a stub device, must produce the report.
    A test with no such perturbation proves nothing.
  - A CPU-only test of the comparison, the classification and the edge rules, with a stubbed GPU result.
  - A test that every edge class is listed, not failed, and that length 0 is compared exactly.
  - A test that the probes of a window equal the probes of the whole range on generated kernels.
  - A bundle check that a production build holds no divergence code.
  - A journey on WebGPU, with a kernel that uses `mix` or `sin`, that prints an "expected: yes" report only if the device differs.
  - A test that each caller of the changed call layer, found with `trace_path` before the change, still passes.

### Draft impact estimate

Known impacts:

- **Size.** Roadmap item 19 is marked M (`docs/roadmap.md`). That is the only estimate. This proposal adds none.
- **Compatibility.** A build with `'never'` and every production build are unchanged byte for byte. A development build gains the
  probe variant, the checker and one more GPU dispatch after a difference. A development run does a CPU replay of up to 500 calls
  for each function.
- **Dependencies.** Change 0014 (the console buffer, implemented). Change 0094 (held lengths). Change 0058 (`fuse()` is out of scope).
- **Tools.** `scripts/changes.ts` and the docs checks. No new tool.
- **Downstream.** The site and the editor docs (see below).

Unknown values, not zero: the size of the probe variant in a dev bundle, the time cost of replay on real kernels, and the number
of words a probe writes per invocation.

Decisions that must be resolved before acceptance: Open questions 1 to 5.

### Open questions for the owner

1. **Tolerance policy.** Recommended: keep the comparison bitwise and classify a difference by the determinism report (above).
   - Action: accept "bitwise, classified" as the policy of Rule 11.26.
   - Reason: it needs no number per operation and no new author construct (OD-3). It never calls a driver difference a pass or a failure on a guess.
   - Risk: an expected difference is still printed, so a noisy kernel prints often. A kernel that is expected to differ in the last place is not silenced.
   - Undoable: yes. A later change can add a tolerance.
   - Other choices: (a) a numeric ULP bound per row, which needs a number for every operation and a way to combine them; (b) a tolerance the user declares, which adds a construct or a host option and answers the open question of `docs/computing-platform-plan.md`.
2. **Default.** Recommended: on in development, with the caps, off in production.
   - Action: `typeshade()` means `divergence: 'dev'`.
   - Reason: `docs/dx.md` says the mode is automatic.
   - Risk: a development run is slower, and a first-time user sees a block they did not ask for.
   - Undoable: yes. The default can change in a later release (OD-6: none exists).
   - Other choice: opt in with `divergence: 'dev'`, which a reader may never find.
3. **Report only, or throw.** Recommended: print only in this proposal.
   - Action: the report goes to the console. The call resolves with the GPU's result.
   - Reason: a development mode that changes control flow would hide bugs in the host. A CI host cannot fail on a divergence, yet.
   - Risk: a test host can pass with a divergence in its log.
   - Undoable: yes. A later amendment adds a value of the option that throws.
   - Other choice: a value `'throw'` now, for CI.
4. **WebGL2 expression naming.** Recommended: "not supported yet" in this proposal. The whole-result comparison runs.
   - Action: record the slot texture of change 0014 as the open work that gives WebGL2 the probe record. Open it as its own proposal.
   - Reason: it adds a GLSL lowering that Rule 10.5 defers. It is a separate change (one record, one change).
   - Risk: a WebGL2 author gets the element and the determinism rows, and not the expression.
   - Undoable: yes.
   - Other choice: include the slot texture here, which makes this proposal larger and slower to accept.
5. **First scope.** Recommended: kernel-function host calls only. The `@compute` entry call, the draw, a call inside `fuse()` and a call on a device array follow.
   - Action: accept the scope listed under "Scope of the first implementation".
   - Reason: each of the four needs a decision of its own (a CPU tier for an entry, a host copy for a scratch array, a blocking readback).
   - Risk: the likeliest divergence (a fused call) is not covered at first.
   - Undoable: yes. The list is a deferral, not a refusal.

### Independent review record

Not run yet. An agent or a person that did not write this proposal must review it against `README.md` (Independent review) before the
owner decides. The orchestrator runs that review. No reviewer, date, revision or finding is recorded here.

### Approval and plan record

This record does not yet apply. Acceptance will require the evidence below.

At acceptance, record the actual decision and the review or merge reference, the approved proposal revision and scope, the
assigned responsibilities and the agreed milestones. Record the owner's answer to each open question above. Finalize the declared
impacts and the required functional and document validation evidence.

### Configuration and validation record

This record does not yet apply. Delivery will require the evidence below.

At implementation, record the accepted proposal revision, the implementing commits and pull requests, the delivered configuration,
the responsible actors and the observed results. Record the functional validation (the tests above, the bundle check, the
WebGPU journey) apart from the document validation (the docs checks and the document audit). Record each deviation with its disposition. Record the work that
is still pending.

## What it owes downstream

Expected work, not yet agreed. At acceptance, the agreed responsibilities are recorded.

**typeshade.github.io**

- The API reference row of `TypeshadeViteOptions` gains `divergence`, and the row of `ConsoleSite` its probe field.
- The pages that quote §64's plugin options, §66's console buffer or §38's determinism report gain the divergence report, in English and Korean.
- Any page that says a GPU result that differs from the oracle is "not reported yet" follows the new text. Search for "oracle", "item 19" and "differs by driver".
- `compiler-changes.md` records 0154.

**vscode-typeshade**

- `references/host.md` of the skill names the plugin's `console` option. It gains `divergence` and the shape of the report.
- Any hover or fixture text that says a GPU result is not compared with the oracle follows the new text. Search the skill for "oracle".
- `compiler-changes.md` records 0154.

**Other downstream repositories** (`radiance`, `typenn`, `typecv`, `typeaudio`). This tree holds no copy of them. Whether they use the Vite plugin is **unknown**,
so the proposal declares no work for them. If one uses the plugin, a development run of it starts to print the report. Their pin
pull request owes only what `scripts/downstream-impact.ts` reports.
