---
id: '0172'
title: A kernel function runs on WebGL2 whenever its WebGPU plan exists, through the compute executor
status: accepted
rules:
  - '11.8'
surface:
  - 65
exports: []
exports-removed: []
codes: []
examples: []
names: []
downstream: []
---

**Document control**

| Field                         | Record                                                                                                                                                                                                                                                                                                                                              |
| ----------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Identity and status           | Proposal 0172, `status: draft`. The front matter is the identity and lifecycle authority. It is workstream W4 of the WebGL2 parity roadmap that OD-15 orders.                                                                                                                                                                                       |
| Date and attribution          | 2026-12-06, UTC (the drafting date). The orchestrating agent of the owner's session drafted it. The owner chose the roadmap and its order (OD-15, recorded by pull request #2035). Attribution is not approval.                                                                                                                                     |
| Applicability / Effectivity   | `src/core/passes/kernel-lower-gl.ts`, `src/core/host-kernel.ts`, `src/core/host-kernel-gl.ts`, `src/core/gl-compute.ts`, `src/core/passes/gl-compute.ts`, the generated host module of a `"use typeshade"` file, `docs/language-design.md` Rule 11.8, `reqs/rules/RULE-1108.md`, surface §65. The WebGL2 tier only. No release version is assigned. |
| Review baseline               | `origin/main` at `d1e75e102` (2026-12-06).                                                                                                                                                                                                                                                                                                          |
| Review and revision authority | The pull request is #2036. Git records revisions. PR review and merge records establish decisions.                                                                                                                                                                                                                                                  |

Each statement below is labelled where the difference matters: **Fact** (read in the tree at the baseline, with its place), **Proposal**, **Estimate**.

## What changes

**Fact.** Rule 11.8 runs a kernel function's call on WebGL2 only "when every loop writes one array of 4-byte elements (`f32`, `i32`, `u32`) at exactly `i` and every scalar parameter is a number or a vector, each loop one fragment program into an `R32UI` target". `lowerKernelGl` (`src/core/passes/kernel-lower-gl.ts:64`) refuses every other shape with a reason that the call reports before it runs on the next tier:

- a loop that reduces (`:109`);
- a loop that writes more than one array (`:114`), or writes an array other than at `i` (`:117`), which includes `push` (change 0078) and the integer compound writes the front end turns into atomics (#1973);
- an array whose element is not one `f32`, `i32` or `u32` (`:126`), which includes structs and vectors (#809, #1966);
- a parameter that is not a number or a vector (`:89`), which includes a struct parameter (#809);
- a `Map` or `Set` parameter (`:73`, change 0080);
- a body that is not the kernel call's shape (`:69`).

**Fact.** The same function's WebGPU plan is a list of `@compute` entries (`entriesOf`, `src/core/host-kernel/entries.ts:57`), dispatched step by step by `callKernel` (`src/core/host-kernel.ts:473`). A host-called `@compute` entry already runs on WebGL2 as the pass program of change 0054 (`runGlCompute`, `src/core/gl-compute.ts:26`), with read-write storage, workgroup memory, barriers and atomics, and gives WebGPU's results under change 0054's "What 'the same results' means".

**Proposal.** When a kernel function has a WebGPU plan and the one-fragment-program path refuses it, its WebGL2 tier runs the plan's entries through the change-0054 executor, step for step as the WebGPU tier dispatches them, with the same uniforms, partial buffers, length words and trip buffer. The one-fragment-program path stays first where it accepts the loop: it is one pass with no phase, and its results do not change.

After this change, these calls run on WebGL2 (the examples are witnesses only; their sources do not change):

| Shape                                                                 | Example                                                                    | Today on WebGL2              |
| --------------------------------------------------------------------- | -------------------------------------------------------------------------- | ---------------------------- |
| A loop that reduces                                                   | `examples/gallery/loop-reduction`, `examples/gallery/kernel-array-methods` | next tier, "reduces"         |
| A loop that pushes (0078)                                             | `examples/gallery/kernel-push`                                             | next tier, "other than at i" |
| A `Map` or `Set` parameter (0080)                                     | `examples/gallery/kernel-set-unique`                                       | next tier, "Map or Set"      |
| An array of structs or vectors, several arrays, a struct parameter    | `examples/gallery/loop-struct-array`, #809                                 | next tier                    |
| Integer `+=`, `++`, `&=`, `\|=`, `^=`, `*=` on the loop's own element | #1973 (`it.todo` entries of `src/core/passes/kernel-lower-gl.test.ts`)     | next tier                    |
| A checked operation (change 0161, deviation D-11)                     | `src/core/host-kernel-error-record.test.ts`                                | CPU tier, which throws       |

**Proposal.** A host-called `@compute` entry whose workgroup size is an `override` other than `[64, 1, 1]` runs on WebGL2 at that size (`examples/gallery/workgroup-override`, whose WebGL2 note says the shape is not supported yet there).

**Proposal.** Rule 11.8's sentence that a host-called `@compute` entry runs on WebGL2 "when it reaches no texture" is corrected: a compute entry's storage texture runs as its pass program (Rule 10.5, Rule 11.11), and `src/core/passes/gl-compute/textures.ts` and `storage-textures.ts` exist.

**What stays outside.**

- What change 0054 keeps outside ("What stays outside"): a buffer larger than `MAX_TEXTURE_SIZE`² texels, and a storage format WebGL2 cannot render to. Such a call runs on the next tier and says why.
- A call whose pass programs need more texture units or draw buffers than the context has. The proposal lists, for each pass program, the units and draw buffers it uses, so the refusal names the limit before anything runs.
- Route 3 of Rule 8.23 runs on no GPU tier. It is not a WebGL2 gap.
- The CPU tier's `workgroupBarrier` (Rule 8.24, the CPU note of `examples/gallery/workgroup-override`) is a CPU-tier matter, outside this proposal.

## Why

**Fact.** Under OD-11 a feature the WebGL2 API lacks is TypeShade's work to provide. #1966 records that an author who writes the simpler form (a kernel function) loses a tier that the explicit form (a `@compute` entry) keeps. Six gallery examples carry a WebGL2 note that says the kernel shape is not supported yet.

**Alternatives considered.**

1. **Extend the one-fragment-program path** to each shape (a fragment fold for reductions, one draw buffer per written array, packed struct texels). Each shape needs its own lowering and its own proof of equal results, and `push`, `Map`/`Set` and atomics have no fragment form. Not chosen.
2. **Run the WebGPU plan's entries through the executor** (this proposal). The kernel's WGSL plan already is compute entries, so the executor gives the same results by construction for every entry it runs (change 0054). Chosen.
3. **Leave the shapes on the CPU tier.** Contradicts OD-11 and OD-15. Not chosen.

**Estimate.** A plan step with a barrier is a phase, and a phase is a pass with a read of the write log (change 0054, model items 3 and 4), so the executor route is slower than WebGPU. The work first lands for correctness, measured with `scripts/gl-compute-bench.ts`; a faster form (for example a fragment fold in Rule 7.2's tree order) is a later optimization with its own measurement.

## Owner's decisions

- OD-3: performance and strategy are the compiler's work; the route is chosen by the compiler.
- OD-9: the same result, not the same text; the executor need not mirror WGSL one to one.
- OD-11: the WebGL2 tier is provided, not dropped.
- OD-15: Rule 10.5's deferral is lifted, each workstream changes its rules through its own proposal, and W4 (this proposal) comes after W5 and before W2.

The proposal reverses no entry.

## Why the compiler cannot do it

Not applicable: the proposal adds no author-facing name, no diagnostic code and no surface form. It changes the text of Rule 11.8 (which tier runs which kernel shape), which a rule change needs a proposal for (OD-15). The work itself is the compiler's.

## What it touches

- **Rule 11.8** and `reqs/rules/RULE-1108.md`: the WebGL2 clause names the executor route, the fragment path as the fast path, and what stays outside; the "reaches no texture" sentence is corrected.
- **Surface §65**: the table of which kernel shapes run on which tier.
- **Changes 0077, 0078, 0080, 0084 and 0094**: their sentences that say a shape is not supported yet on WebGL2 are replaced by a pointer to this proposal, in the implementing pull requests.
- **Coverage table**: no row changes status; the kernel tier is not a row of Appendix C.
- **Example metadata**: the `tiers` and `tierNotes` of the six gallery examples change in the implementing pull requests; no example source changes.

### Draft impact estimate

- **Known.** Steps, in order, each its own pull request after acceptance: (1) the executor route for one plan (todo 4 of the roadmap); (2) reductions; (3) `push`; (4) `Map`/`Set`; (5) structs, vectors, several arrays and struct parameters; (6) integer compound writes (#1973); (7) checked operations and override workgroup shapes.
- **Known.** Validation before step 1: a WebGL2 kernel arm in `scripts/gpu-differential.ts` that holds generated kernel functions on the WebGL2 tier to the `f32` oracle (todo 39 of the roadmap).
- **Known.** The bundle `typeshade/runtime` grows by the route's code; each implementing pull request reports the measured rise (OD-14, change 5).
- **Estimate.** No downstream repository needs a change; the calls that ran on the CPU tier now run on WebGL2 with the same values.
- **Unknown.** The speed of each shape on WebGL2 against the CPU tier; it is measured in step 1.
- **Decision before acceptance.** WebGL2 compute conformance in the RHI suite: the WebGL2 RHI has no compute pass by design (`src/rhi/webgl2/encoder.ts:13`), and `src/rhi/rhi-conformance.ts` skips its two compute cases there. This proposal keeps the RHI as it is and holds the kernel route through the differential arm; a WebGL2 compute pass in the RHI is left to a later proposal.

### Independent review record

This record does not yet apply. Before the owner decides, a reviewer that did not write this proposal reviews it against `changes/README.md` (Independent review).

### Approval and plan record

This record does not yet apply. Acceptance will require the owner's decision on the pull request, the merge with `status: accepted`, and the steps above as the agreed plan.

### Configuration and validation record

This record does not yet apply. Delivery will require, for each step, the implementing pull request, the differential arm's result on WebGL2, the gallery hosts test on WebGL2, and the measured bundle rise.

## What it owes downstream

Nothing: no name, export or text that a downstream repository reads changes. A downstream library whose kernel functions ran on the CPU tier on WebGL2 (TypeCV, #809) gets the WebGL2 tier with the same values; its own update follows later (OD-15, the owner's note on downstream products of 2026-12-06).
