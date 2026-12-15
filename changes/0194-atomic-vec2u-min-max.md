---
id: '0194'
title: An author can keep a 64-bit atomic maximum or minimum in an `atomic<vec2u>`, and the compiler turns on the WGSL extension and the device feature
status: accepted
rules:
  - '6.2'
  - '8.21'
  - '10.1'
  - '10.2'
  - '10.3'
  - '10.5'
  - '11.8'
  - '11.10'
  - '11.11'
  - '12.7'
surface:
  - 23
  - 50
  - 69
exports:
  - ALL_CAPABILITIES
  - CapProfile
  - Capability
  - CompileOptions
  - Pack
  - PackGlCompute
  - Reflection
  - ShaderType
exports-removed: []
codes: []
examples: []
names:
  - atomicStoreMax
  - atomicStoreMin
downstream:
  - repo: typeshade.github.io
    what: The atomics guide page and the capability pages, en and ko, say that an atomic holds a `u32` or an `i32` only, and that `atomic_vec2u_min_max` is a gap. They gain `atomic<vec2u>`, `atomicStoreMax` and `atomicStoreMin`. The rule pages that read Rules 6.2, 8.21, 10.1, 10.5, 11.8 and 12.7 are read again for their new fingerprints. Not searched.
  - repo: vscode-typeshade
    what: The skill's reference of atomics and of capabilities gains the type and the two functions. compiler-changes.md records 0194 when the pin moves. Not searched.
---

<!-- doc-refs: skip-file — a proposal names members and files that it will add -->

**Document control**

| Field                         | Record                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| ----------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Identity and status           | Change proposal `0194`, `status: draft`. The front matter is the identity and lifecycle authority.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| Date and attribution          | Written 2026-12-15 (Asia/Seoul) by a Claude Code child session of the orchestrating session. The owner approved starting the draft on 2026-12-15 ("네"). This row is attribution, not approval of the proposal. Source: issue #2329.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| Applicability / Effectivity   | `src/core/builtins/` (`coredef.ts`, `overlay.ts`), `src/core/backends/wgsl/capability-profile.ts`, `src/core/ir/nodes/capabilities.ts`, `src/core/ir/derived-capabilities.ts` (`DERIVED_CAPABILITIES`, where "nine ids" becomes ten), `src/compiler/ts/lower/atomics.ts`, `src/core/oracle.ts`, the pass program of change 0054, `src/language-service/ambient/binding-types.ts`, `src/core/host-entry/request-device.ts`, `src/runtime/runtime/request-own-device.ts`, `src/runtime/runtime.ts` (`load`), `src/runtime/device/request.ts`, `src/core/manifest.ts` (`features`, near line 518: the manifest gains the optional feature and the second module), `reflect()` and the `Pack` and `Reflection` types for the optional feature. Targets: WebGPU, WebGL2 and the CPU tier. No release version is assigned (OD-6). |
| Review baseline               | `origin/main` at `4498dcf`. Every "Fact" below was read at that commit on 2026-12-15, except where it says it was not.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| Review and revision authority | No pull request is assigned when this file is written; the pull request that holds it is its review record. Git records revisions. The pull request review and merge record the decisions. This document does not name the hash of the commit that will contain it.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         |

Labels. **Fact** is read in the tree or in issue #2329 at the baseline. **Inference** is the drafter's reading. **Proposal** is not implemented. **Question** waits for the owner.

## What changes

### Before (Fact)

1. No author can store a 64-bit maximum. `atomic<T>` takes `u32` or `i32` only (`src/language-service/ambient/binding-types.ts`, the `atomic<T extends u32 | i32 = u32>` alias; surface §23).
2. `src/core/builtins/coredef.ts:191-192` lists `atomicStoreMax` and `atomicStoreMin` with the types `atomic<u64>` and `u64`. The file is generated by `scripts/bake-coredef.ts` from Tint's `core.def` (source, sha256 and bake date are in its header: baked 2026-09-24). The overlay refuses `u64` as an absent type (`ABSENT_TYPES` in `src/core/builtins/overlay.ts`). So an author cannot reach these rows.
3. Chrome 158 ships the form `atomic<vec2u>` with `vec2u` operands, under the WGSL `enable` extension `atomic_vec2u_min_max` and the device feature `atomic-vec2u-min-max` (issue #2329, observation 1 to 5).
4. `src/core/backends/wgsl/capability-profile.ts` has no row that pairs the directive with the feature. `f16` has one: `{ directive: 'f16', hostFeature: 'shader-f16' }`.
5. `docs/capability-coverage.md` lists the extension and both functions as `gap (group 9, #640)`, on both tiers, with "no proposal names it". `docs/roadmap.md` (After 1.0) calls it "not supported yet on any tier".

### After (Proposal)

An author declares an array of `atomic<vec2u>` in a read-write storage binding and calls `atomicStoreMax` or `atomicStoreMin` on an element in a compute entry. The author writes no directive. The compiler derives the capability from the type, as it derives `compute` from a `@compute` entry (Rule 10.1).

Before (today the program is refused; the issue's workaround is hand-written WGSL and a native `GPUDevice` call):

```ts
"use typeshade";
declare const vis: storage<array<atomic<u32>>, "read_write">; // holds 32 bits: a key needs 64
```

After:

```ts
"use typeshade";
declare const vis: storage<array<atomic<vec2u>>, "read_write">;

@compute
export function main(@builtin("global_invocation_id") g: vec3u): void {
  const id = g.x;
  atomicStoreMax(vis[id % 64], vec2u(id, hash(id)));
}
```

`hash` is the author's function. The emit begins `enable atomic_vec2u_min_max;`. Where the adapter has `atomic-vec2u-min-max`, the device the runtime makes has it in its `requiredFeatures` (item 3); where it has not, the program runs on the fallback form (item 6). (Proposal: the spelling of the call follows `atomicAdd(bins[i], 1)` of surface §23, one argument that names the element.)

Each part of the change, in order:

1. **The type and the two functions (Proposal).**
   - `atomic<vec2u>` is admitted in a `storage` binding with access `"read_write"`, as an array element, a struct field or a bare binding, as `atomic<u32>` is. Not in `workgroup` memory: WGSL gives the extension storage buffers only (Inference from the gpuweb proposal named in #2329; to be checked against Tint under Rule 13.3 before acceptance).
   - `atomicStoreMax(p, v)` and `atomicStoreMin(p, v)` take an `atomic<vec2u>` location and a `vec2u`, return nothing, and are admitted in a compute or a fragment entry on WebGPU, as the extension and `coredef.ts` allow (Rule 6.2, the stage rule of surface §23). **Fragment stage, disposition:** the fallback of item 6 serves a compute entry only, since the pass program of change 0054 serves a compute entry only (Rule 10.5), and a fragment draw has no count known at compile time to size a log. So in a `@fragment` entry the form runs natively where the device has the feature, and elsewhere is "not supported yet" with its own issue (OD-11), which the diagnostic names as the fragment stage and never as the feature. This is the same position that every atomic has in a fragment entry on WebGL2 today (Rule 10.3). A later change may append a log from the fragment stage and resolve it after the pass.
   - No other atomic function takes an `atomic<vec2u>`. Each refusal says so, in the words of the existing atomic refusals (the codes are in the `codes` line below). **Fact, read by the orchestrating session's reviewer in the W3C WGSL Working Draft on 2026-12-15:** §17.8 says "Unless otherwise specified, T must be either u32 or i32", so `atomicLoad` and `atomicStore` do not take an `atomic<vec2u>`; §6.2.8 admits `atomic<vec2<u32>>` in storage memory only; component 0 is the low word and component 1 the high word; Tint agrees (`coredef.ts` has `ptr<storage, ...>`). So the refusal of `atomicLoad` is a front-end stand-in for a Tint error (Rule 12.6), measured against Tint once (Rule 13.3), and it is not a gap in the sense of OD-12.
   - The overlay rewrites the two `coredef.ts` rows: `atomic<u64>` and `u64` become `atomic<vec2<u32>>` and `vec2<u32>`, with the capability. `coredef.ts` stays generated. If Tint's `core.def` has no such row, the overlay adds it, and the fixture `src/core/spec-conformance/` holds it (Question 5).

2. **The meaning (Proposal).** An element holds a 64-bit unsigned value. The component `x` is the low word and `y` is the high word. `atomicStoreMax` stores the larger of the element and the operand, comparing `(y << 32) | x` as an unsigned 64-bit number. `atomicStoreMin` stores the smaller. Both operations are commutative and associative, so the final value does not depend on the order of the invocations. This is the meaning observed on Chrome 158 (issue #2329, observation 4). This meaning holds on every tier (OD-9: the tiers produce the same result by their own means).

3. **The directive and the device feature (Proposal).**
   - A new capability, `atomicVec2uMinMax` (working name, Question 2), is derived from a use of the type, not declared. Rule 10.1 says "nine ids" are derived; the number becomes ten. `capabilityMatrix` reports it `declarable: false`.
   - `WGSL_CAP_PROFILE` gets the row `atomicVec2uMinMax: { directive: 'atomic_vec2u_min_max', hostFeature: 'atomic-vec2u-min-max' }`.
   - The author spells no `enable` (Rule 10.1, OD-3). `"enable atomic_vec2u_min_max"` as a string directive stays outside the profile's declarable set, so it is `TS8050` as for any non-declarable id. (Question 3.)
   - The capability is an optional feature of the program, as item 4 says, and item 4 governs this bullet: `reflect(m)` lists it apart from `requiredFeatures`, and `hostFeaturesFor(wgslBackend, ...)` turns it into the feature string `atomic-vec2u-min-max`. The runtime requests it when the adapter has it (item 4). The feature must not be requested when the program does not use the type (Rule 10.1 rationale: a directive or feature the shape does not use can fail on a device that lacks it).

4. **A device without the feature falls back; it is not refused (Proposal, owner's answer of 2026-12-15, below).** The author writes no feature request and gets no diagnostic for a missing feature.
   - Where the device has `atomic-vec2u-min-max`, the runtime requests it (item 3) and the WGSL uses the native form.
   - Where it has not (a WebGPU device without the feature, and WebGL2), the compiler provides a form that gives the same result (item 6).
   - **Before (Fact).** Every entry of `program.features` is required. `request-own-device.ts` (lines 23-28) refuses the WebGPU tier when the adapter lacks one, `src/runtime/runtime.ts` (`load`, lines 336-341) throws "The program needs the ... feature, which this device lacks", and `src/runtime/device/request.ts` (lines 9-18) merges `program.features` into the device request.
   - **After (Proposal).** The feature is an optional feature of the program. `reflect(m)` lists it apart from `requiredFeatures`; `request.ts` and `request-own-device.ts` request it when the adapter has it and do not refuse when it has not; `load` does not throw for it. `hostFeaturesFor` is unchanged for the required ones. A program whose only 64-bit atomic use is this one therefore loads on every device.
   - **Where the form is chosen (Proposal).** At load time, when the device is known: the program carries the module for the native form and the module for the fallback form, and `load` picks one by the device's features. This costs both modules in the Pack. The alternative, one module that tests a device flag at run time, cannot hold `enable atomic_vec2u_min_max;` and is not possible in WGSL, so it is not offered. (Inference; the implementation confirms it against `src/runtime/runtime.ts`.)
   - `createDevice({ features: ['atomic-vec2u-min-max'] })` written by a host still gets the existing sentence of `request-device.ts`, since the host asked for it by name.
   - Both forms are one meaning (item 2), so the same source gives the same values on every device (OD-9).

5. **The CPU oracle (Proposal).** The oracle holds an `atomic<vec2u>` element as two words and compares them as the 64-bit number above. It needs no 64-bit integer type in the IR: it compares `y` first, then `x`. Its result equals the WGSL result for every program, because the operations do not depend on order. The host value of a binding of `atomic<vec2u>` is a `vec2u` tuple `[x, y]` (Rule 8.21 says "an atomic takes its integer's"; here its vector's). The byte layout of an element is that of `vec2<u32>`: 8 bytes, `x` first (Rule 6.8 holds it).

6. **The fallback form (Proposal).** The max of `(y << 32) | x` is lexicographic: the high word first, the low word second. The operation returns nothing, and no invocation can read the element in the same dispatch **if `atomicLoad` is not admitted on an `atomic<vec2u>`** (item 1, Fact; Question 4). The condition holds: `atomicLoad` is not admitted (item 1, Fact). If a later WGSL revision admits it, a load ends a phase, as an atomic does in change 0054, design item 3, and a new proposal widens this one. Under the condition, the compiler may apply the requests of a dispatch after the entry's code, in any order, with one result.
   - **Candidate A, two 32-bit phases, as the orchestrating session proposed.** Phase 1, `atomicMax` on the high word; a dispatch boundary; phase 2, where the stored high word equals the operand's high word, `atomicMax` on the low word. **Inference, a flaw:** the element holds a pair from an earlier call. If phase 1 raises the high word from H0 to H1, the stored low word L0 still belongs to H0, and `atomicMax(L0, L1)` is wrong when L0 is larger. The correct form has four steps and three boundaries: (1) keep the old high word in a scratch `u32` of the element; boundary; (2) `atomicMax` on the high word; boundary; (3) where the new high word differs from the kept one, store the reset low word (0 for max, `0xFFFFFFFF` for min); boundary; (4) where the operand's high word equals the new high word, `atomicMax` (or `atomicMin`) on the low word. `atomicStoreMin` is the same with `atomicMin`. Candidate A also needs each invocation's operand to survive the three boundaries, so it needs a request log as well, or a re-run of the entry. No spin lock is used: WGSL gives no forward-progress guarantee between invocations.
   - **Candidate B, a request log and a resolve pass, which is the model of change 0054 (design item 5, "an atomic operation is a resolve pass", and Decision 3, the order).** The entry appends each request (element, two words) to a log instead of touching the element. A resolve step folds the requests of each element by the lexicographic order, with the element as one more operand, and stores the result. Max and min are commutative and associative, so the result equals the 64-bit atomic for every order and for an element that holds a prior value; a tie is harmless. The resolve step groups by element: a scan of the whole log for each element costs elements times requests, and a sort or a bucket costs more code; the implementation measures which. B needs no atomic on the element and no scratch word.
   - **On WebGL2** change 0054 already ends a phase at each atomic operation, so B reuses that cut: the request record widens by two words (its memory is `R32UI` lanes, change 0054). **On a WebGPU device without the feature** the entry has no such cut, so B splits the entry once, at its end, which is possible only because the operation returns nothing.
   - **Recommendation: B on both.** Reason: A needs three boundaries inside one entry, an element-sized scratch and a request log besides; B needs the log only. Cost of B: log memory (requests for each invocation) and one extra pass. Neither candidate has been measured. The implementation measures both on one device before it picks (cost unknown, not zero). Equality with the CPU oracle is tested on every route (test 6).
   - **A log past the device's buffer limit** is not a refusal: the dispatch is split into chunks and a resolve step runs after each chunk, which is legal because the element is not read.
   - **An indirect dispatch (Rule 8.24, `dispatchWorkgroupsIndirect`)** has counts the host does not know when it records the call, so the log cannot be sized or chunked from them. Disposition: the log is sized from the device's counts buffer on the device, and the resolve step is dispatched indirectly from the same counts; where the device cannot hold that, the call is "not supported yet" with its own issue.
   - **Order of the resolve step.** The resolve step runs before any later dispatch, draw or `fuse()` scope reads the element, including the baked fused WGSL of OD-19, in the one submission the call makes. The element is not read inside the dispatch, so no earlier point is needed.
   - **A request in a loop with no bound, on a WebGPU device without the feature,** has no known log size. A bounded form may exist (each invocation folds its own requests for one element before it appends one); the proposal does not claim it is impossible. Until the implementation finds one, that one case stays "not supported yet" with its own issue (OD-11), and its diagnostic names the unbounded loop, never the feature. **On WebGL2 nothing is refused for a loop:** change 0054, design item 3, already runs a loop that contains a cut as one pass for each iteration, and the log of 0054 is full at a fixed size and cuts the phase (OD-12).

7. **The language service (Proposal).** The ambient library declares `atomic<T extends u32 | i32 | vec2u>` (working form), declares `atomicStoreMax` and `atomicStoreMin` over `atomic<vec2u>` and `vec2u`, and refuses the same programs as the compiler: `atomicAdd` on an `atomic<vec2u>`, an `atomic<vec2u>` in `workgroup` memory, and a vertex entry (Rule 12.7). `getHover` on `atomicStoreMax` shows both parameter types. The refusal sentences come from one source for both halves.

### Exclusions

- No other 64-bit type (`u64`, `i64`) becomes an author name. The `u64` overloads of `core.def` stay refused as absent types.
- No 64-bit atomic add, exchange or compare-exchange. The extension has none.
- No author-written `enable` or `requires` (Rule 10.1).
- No GLSL source for the two functions. On the WebGL2 tier they exist as cuts of the pass program, not as GLSL calls.

## Why

Issue #2329 gives the need. A compute rasterizer keeps, for each pixel, the maximum of a 64-bit key: depth in the high word and the triangle identity in the low word. Without a 64-bit atomic maximum, a program needs a compare-exchange loop on two words, which is not atomic across them. The downstream project's workaround bypasses the Device's name-checked bindings.

Alternatives and why they lose:

- **A `u64` author type.** It adds a new scalar to every table of the compiler (the roadmap says this of `f16`), for one operation. WGSL itself spells the form `vec2u`. It also needs a name that WGSL does not have (`docs/language-design.md` §9, Rule 12.7). Rejected.
- **An author-written `"enable atomic_vec2u_min_max"`.** Rule 10.1 keeps a directive for an extension "no shape can imply". The type implies it. A directive is a construct the author must learn (OD-3). Rejected.
- **Leave it to the host: a hand-written module.** This is the workaround of #2329. It leaves the Device's checks, the editor and the other two tiers behind. Rejected.

Assumptions: Chrome 158 behaviour is the meaning of the extension; the spec text (gpuweb proposal `atomic-64-min-max.md`) agrees. This container did not read the proposal text, so the points that depend on it (no `atomicLoad`, storage memory only) are Inference until Tint is measured (Rule 13.3).

## Owner's decisions

The proposal rests on these entries of `docs/owner-decisions.md`. It reverses none.

- **OD-3.** No author-written directive. The compiler derives the capability and the device feature from the type.
- **OD-9.** The tiers need not translate the form one to one. The CPU oracle compares two words and the WebGL2 tier resolves a two-word request. WebGPU alone has the 64-bit atomic.
- **OD-11.** WebGL2, and a WebGPU device without the feature, have no 64-bit atomic. That is a fact of its API and not a reason to drop the tier. The proposal gives an emulation, or "not supported yet" with an issue.
- **OD-12.** A form that WGSL and the running browser accept is not refused for the compiler's convenience.
- **OD-13.** Each other atomic function on an `atomic<vec2u>` has no meaning; it is refused with its reason.
- **OD-14.** Each new author-facing name is a question (Question 1). The words of the diagnostics are the agent's.
- **OD-15.** A WebGL2 extension first, an emulation if there is none. WebGL2 has no extension for this, so the emulation of change 0054 is the choice.

## Why the compiler cannot do it

Compiler work alone cannot meet the need, for these reasons.

- The author must state the 64-bit width of the location. The compiler cannot change an `atomic<u32>` array into a pair of words by itself, because it would change the layout of a binding that the host reads.
- The compiler cannot make `atomicMax` on two separate `u32` atomics equal to one 64-bit maximum: the two updates are not one atomic step, so a reader can see a half-updated key.
- The author does write one thing: the type `atomic<vec2u>`. The directive, the device feature and the tier choice are the compiler's work, and the proposal gives them to the compiler.

The new author-facing names are `atomicStoreMax` and `atomicStoreMin`, both WGSL names (surface rule: a name an author writes comes from WGSL, `docs/language-design.md` §2.1 and Rule 12.7). The type `atomic<vec2u>` adds no name: `atomic` and `vec2u` exist. The downstream issue is #2329.

## What it touches

- `rules`:
  - Rule 6.2: its text already says an atomic builtin makes a binding `read_write`; the implementation adds the `atomic<vec2u>` case to its enforced-by list and tests only, with no new sentence, unless the review of the rule says otherwise.
  - Rule 8.21: the host value of an `atomic<vec2u>` binding.
  - Rule 10.1: the list of derived capabilities gains one.
  - Rule 10.5: the lifted deferral covers the two functions, or the refusal names its issue.
  - Rule 11.8: the pass program resolves a two-word request.
  - Rule 12.7: the editor and the compiler agree on the form.
  - The rule text is written in the implementing pull request. Doorstop items follow `reqs/README.md`.
- `surface`: §23 (the type and the two functions), §50 (the derived extension), §69 (the device-dependent form of one meaning).
- `exports`: `Capability` gains the id `atomicVec2uMinMax` (a union member). `Reflection` gains a list of optional features, and `Pack` carries the second module and the optional features. The exact field names are chosen at implementation (Question 9). `src/__api__/surface.md` changes with them.
- Rules 11.10 and 11.11 are listed because the manifest (Rule 11.10) carries the features and one module today, and a second module plus a runtime-owned log buffer and counter change it, with a schema bump if the owner of Rule 11.10's `schema` rule says so; Rule 11.11 says the runtime requests "the features ... the programs need", which item 4 splits into required and optional. The doubled module in the Pack grows a user's manifest, not a bundle budget (OD-18).
- `codes`: none new. The refusals reuse existing codes: `TS8003` for a wrong operand or location type (`atomicAdd` on an `atomic<vec2u>`), `TS8099` for an `atomic<vec2u>` as a local, a parameter or a return type and for the call in a vertex entry, `TS8050` for the string directive. The code of an `atomic<vec2u>` in `workgroup` memory is chosen by the implementation among these and is pinned by a test (OD-14, change 3). The reviewer's reading of surface §23 is the basis; the implementation re-reads it.
- `examples`: none in this proposal. A gallery example of a visibility buffer is a separate question (Question 7).
- `names`: `atomicStoreMax`, `atomicStoreMin`. `bun run bake:author-names` runs in the implementing pull request.
- Tests the implementation owes, each with a `Verifies: Rule N.M` tag where a rule has one:
  1. Both halves on one source, with `bothTake` and `bothRefuse` of `src/testing/both-halves.ts` (CLAUDE.md, A test reads both halves): the program above is taken; `atomicAdd` on an `atomic<vec2u>`, the type in `workgroup` memory and the call in a `@vertex` entry are refused with one sentence in both halves; `getHover` shows the types.
  2. The emit: the WGSL text has `enable atomic_vec2u_min_max;` and `array<atomic<vec2u>>`; a module without the type has neither. The golden bake (`bun run bake:goldens`) holds it.
  3. `reflect()` lists `atomic-vec2u-min-max` as an optional feature of the program (not in `requiredFeatures`), and lists nothing for a program without the type; `load` does not throw on a device that lacks it.
  4. The CPU oracle: a table of operands, including pairs that differ in the high word only, in the low word only, and a high word larger with a low word smaller; both functions; an order test (a permutation of the invocations gives one result).
  5. The compile gate against Tint (Rule 13.3): the valid program passes Tint, and each front-end refusal that stands in for a Tint error is measured once with its valid neighbours.
  6. The differential gate: the WebGPU result equals the oracle on a device with the feature (the observation of #2329, item 4, as a test); the WebGL2 result equals the oracle, and a request in a loop is not refused on WebGL2. Only a request in a loop with no bound on a WebGPU device without the feature, and the fragment stage without the feature, are refused as "not supported yet" with their issues.
  7. A device without the feature: a recording or fake adapter that lacks it gets the fallback form, the same values as the oracle, and no refusal; a `createDevice({ features })` that names the feature still gets the existing sentence.
  8. The coverage table: the rows of `src/core/coverage/wgsl/atomic-functions.ts` and the extension rows leave `gap (group 9, #640)`, and `docs/capability-coverage.md` is rebaked.
- Documents that follow the code: `docs/roadmap.md` (the After 1.0 row for `atomic<vec2<u32>>`), `docs/capability-coverage.md`, `docs/gap-register.md` if it names the gap, the surface document, `docs/language-design.md`, the site and the editor skill.

### Draft impact estimate

Known impacts (Fact or Inference as labelled above):

- The front end, the IR types, the capability profile, the oracle, the WGSL writer and the ambient library each change by a small amount. The size of each is unknown; no estimate is made (unknown, not zero).
- The WebGL2 resolve pass is the largest unknown. Its cost depends on the width of the atomic request record of change 0054, which this draft did not measure.
- Bundle budgets (OD-18) may rise for the `typeshade` bundle and the runtime bundle. The size is unknown. It stays inside the ceiling of `scripts/bundle-ceiling.json`, or the work stops and reports (CLAUDE.md, Merging).
- Compatibility: no existing program changes. `atomic<T>` with `u32` or `i32` keeps its meaning. `Capability` gains a member, which is a change of a union type that a host may switch over exhaustively.

Questions 1 to 9 below are answered by the owner (Approval and plan record).

### Independent review record

Reviewer: a Sonnet sub-agent that did not write this proposal, on 2026-12-15, at the revision of the first commit of pull request #2332. Verdict: the Facts hold, no owner decision is reversed, the WebGL2 section never says "impossible". Findings and answers:

1. Wrong code `TS8099` for the refusals. Fixed: the `codes` line names the codes by case; a test pins the words.
2. `src/core/ir/derived-capabilities.ts` missing. Fixed: added to Applicability.
3. Rule 6.2 lists no changed sentence. Fixed: its bullet says what changes (tests and enforced-by only).
4. Review baseline said to be stale. Kept: `origin/main` was `4498dcf` when read on 2026-12-15 (`git fetch`), so the baseline holds. The cited paths are read again if the base moves.
5. Fact 3 rests on issue #2329, and `docs/capability-coverage.md` cites `roadmap.md:304`, now line 311. Kept: Fact 3 is labelled as outside the tree; the line cite is fixed in the implementing pull request.
6. The `atomic` alias has a default. Fixed. The no-GLSL exclusion is kept as written: the WebGL2 tier runs the form as cuts of the pass program.
7. Derived only, unlike `clipDistances`. Fixed: Question 2 says it is deliberate.

Second review, same reviewer type, 2026-12-15, of items 4 and 6, Decisions 6 and 8, Questions 6 and 8 and the second-answer paragraph, at the revision of the commit after `617d1d2`. No owner decision is reversed. Candidate A's flaw and its four-step correction were confirmed, as was B's equivalence to the 64-bit atomic. Findings and answers:

1. Candidate A needs a request log too, and step 1 needs its own boundary. Fixed in item 6.
2. Step 3 was written as a condition. Fixed: steps and boundaries are separate.
3. Item 6 depends on Question 4 (`atomicLoad`). Fixed: stated as a gate.
4. Change 0054 was cited by the wrong number. Fixed: design item 5, design item 3 and Decision 3.
5. "Splits the entry once" holds on WebGPU only. Fixed: WebGL2 reuses the 0054 cut with a record two words wider.
6. A log past the buffer limit has a fallback, chunking. Fixed. The unbounded loop stays the one open case, with a bounded form named as possible, not ruled out.
7. `request-own-device.ts`, `runtime.ts` `load` and `request.ts` treat every program feature as required. Fixed: item 4 gives the before and the after, and says the form is chosen at load; the three files are in Applicability.
8. Test 6 wording and the review record. Fixed.

Third review, by a stronger model (Opus) run by the orchestrating session, read-only, at `507dc81`, 2026-12-15. Verdict: not ready to accept; Candidate B and the `atomicLoad` gate are correct; Decisions 1 to 8 stand. Findings and answers:

1. Items 3 and 4 contradicted each other on required and optional. Fixed: item 4 governs, and test 3 follows it.
2. The scope of the optional feature was not declared. Fixed: Rules 11.10 and 11.11, `manifest.ts`, `Pack` and `Reflection` are in the front matter and Applicability; what `compile()` returns is Question 9.
3. The fragment stage has no fallback. Fixed: item 1 gives the disposition (native where the feature exists; otherwise "not supported yet" with an issue).
4. Test 6 refused an unbounded loop on WebGL2, which change 0054 already runs. Fixed: no refusal on WebGL2.
5. Log size under an indirect dispatch and the order of the resolve step. Fixed in item 6.
6. The WGSL text as Fact, and the refusal as a Tint stand-in. Fixed in item 1 and Question 4; the count of questions is 9. The Fact was read by that reviewer, not by the drafter.

### Approval and plan record

The owner confirmed the answer above in the orchestrating session on 2026-12-15, relayed by that session, in the owner's words: "아니 이거 있는데도 결정이 왜 실수하는거예요?" (English: the decision exists; why did you get it wrong). Decisions 1 to 8 stand.

Second answer of the owner, 2026-12-15, relayed by the orchestrating session: "근데 아토믹쪽은 저거 꼭 켜야지 쓸 수 있는거야? 그냥 지원하면 해주고 안되면 폴백처리하도록 해야하는거 아닌가?" (English: must the extension be turned on to use it; should it not be used where supported and fall back where not). This matches OD-3, OD-11 and OD-15 ("확장 우선, 없으면 에뮬레이션"). It narrows the first answer: there is no diagnostic for a missing feature, and a WebGPU device without the feature gets a fallback too. Items 4 and 6 and Decisions 6 and 8 follow it.

Owner's decision, 2026-12-15, in this drafting session's conversation (session_017fz53PV1Xnt7bcPCcPHar5). The drafting agent asked: "PR #2332의 질문 1~8에 대해 추천대로 결정할까요?" The owner answered "네". Each of Questions 1 to 8 is decided as recommended:

1. **Decision (2026-12-15):** `atomicStoreMax` and `atomicStoreMin` become author-facing, with the WGSL spelling.
2. **Decision (2026-12-15):** the capability id is `atomicVec2uMinMax`, derived only.
3. **Decision (2026-12-15):** `"enable atomic_vec2u_min_max"` stays refused.
4. **Decision (2026-12-15):** only the two functions take an `atomic<vec2u>`; `atomicLoad` is settled by the extension text and Tint before implementation, and a finding that WGSL admits it is a gap under OD-12.
5. **Decision (2026-12-15):** the overlay rewrites the `u64` rows; `coredef.ts` stays generated.
6. **Decision (2026-12-15), changed by the owner's later answer below:** no refusal for a missing device feature; the device falls back.
7. **Decision (2026-12-15):** no gallery example in this change.
8. **Decision (2026-12-15):** the fallback is part of the implementation, on WebGL2 and on a WebGPU device without the feature; "not supported yet" stays only where no fallback gives the same result, with its issue.

The codes of the refusals (review finding 1) are in the `codes` line above and are not a decision of the owner. Owner's answer to Question 9, 2026-12-15, in the orchestrating session's conversation. The orchestrating session asked: "질문 9를 1번 추천대로 할까요? compile()은 네이티브 WGSL을 돌려주고, 폴백은 옵션 하나로 받는 방식이에요." The owner answered: "추천으로". **Decision (2026-12-15):** `compile()` returns the native WGSL; `packModule` carries both modules and the optional feature; `Reflection` lists the optional feature apart from `requiredFeatures`; a host that drives WebGPU itself asks `compile()` for the fallback with one option. The name of that option and of the new fields of `Pack` and `Reflection` are chosen at implementation and shown to the owner before the implementing merge (OD-14).

- Decision. The owner answered Questions 1 to 8 ("네", in the drafting session, confirmed in the orchestrating session) and Question 9 ("추천으로"), and gave the fallback principle (second answer). No decision remains to resolve before acceptance.
- PR evidence. Pull request #2332, branch `claude/proposal-0194-atomic-vec2u-min-max`. Merging it with `status: accepted` is the agreement (`changes/README.md`, Accepted). Git records the approved revision. This document does not name its own commit hash.
- Scope. This document as merged: the rules, surface sections, exports and names of the front matter, and the files of Applicability.
- Independent review. Three reviews ran (above): two by a Sonnet sub-agent and one by a stronger model (Opus). No finding is open.
- Owner's merge. The implementing pull request adds the author-facing names `atomicStoreMax` and `atomicStoreMin`, the capability id `atomicVec2uMinMax`, the `compile()` option and the new fields of `Pack` and `Reflection`. It shows one example before and after, and waits for the owner's "merge" (`CLAUDE.md`, Merging).
- Open work recorded as such (OD-11). The fragment stage without the feature, and a request in an unbounded loop on the WebGPU fallback, stay "not supported yet", each with its issue, opened by the implementing pull request.
- Validation required. The tests of this proposal, both halves (`src/testing/both-halves.ts`), the gates of `AGENTS.md#tests` that the change reaches, the compile gate against Tint, `bun run docs:impact`, `bun run docs:refs`, `bun run reqs:sync`, `python scripts/doorstop-check.py -C`, and the API-surface bake.

### Configuration and validation record

**Milestone (a), the native form. Status: implemented on branch `claude/impl-0194-a-native`, not merged.** This record is for milestone (a); the record of milestone (b) follows it. Milestone (c) is not started (below, Pending work). A status of `implemented` for the compiler does not establish downstream completion.

1. **Identification (Fact).**
   - Accepted revision: `8ab96ca` (`main` after pull request #2332 merged, `status: accepted`).
   - Branch: `claude/impl-0194-a-native`, from `8ab96ca`. The implementing pull request is opened by the orchestrating session.
   - Commits, in order: `3f56bcb` (a move of `holdsAtomic` out of `src/compiler/ts/module-vars.ts`), `2478131` (a move of `glComputeOf` out of `src/core/manifest.ts`), `d156622` (the scope widening, D1 below), `a1a462d` (the implementation, the documents and the reqs items), `68d1a93` (the bundle budgets) and the commit that holds this record.
   - Source need: issue #2329. Open issues of the pending work: #2338 and #2339.
2. **Names chosen (Question 9, shown to the owner before the merge, OD-14).**
   - The `compile()` option: `atomicFallback?: boolean` of `CompileOptions`. It is wired as "not supported yet": with `true`, a module with an `atomic<vec2u>` is one `TS8099` error.
   - `Reflection.optionalFeatures: readonly Capability[]`, always present, sorted. A capability is in it or in `requiredFeatures`, never in both.
   - `Pack.optionalFeatures?: readonly string[]` (host feature names), present only when the program has one, so no manifest of an existing program changes and the schema stays 4.
   - The capability `atomicVec2uMinMax`, derived only. The overlay field `CoreDefRow.capability` (internal) records it on the two rewritten rows.
3. **What milestone (a) delivers.**
   - `atomic<vec2u>` (storage, `"read_write"`, array element, struct field or bare binding) and `atomicStoreMax`, `atomicStoreMin`, in both halves, with the codes of the `codes` line: `TS8003` (another atomic function on it, either function on an `atomic<u32>`, a wrong operand), `TS8099` (a local, a parameter, a return type, `workgroup` memory, a `uniform`, a vertex entry), `TS8050` (the string directive), `TS8005` (a read binding).
   - The overlay rewrites the two `u64` rows of the generated `coredef.ts` (it stays as baked). The emit begins `enable atomic_vec2u_min_max;` and writes `array<atomic<vec2u>>`. A module without the type has neither.
   - `reflect()` lists `atomic-vec2u-min-max` as an optional feature. `requestCallDevice`, `requestOwnDevice` and `createDevice({ programs })` ask the adapter for it where it has it and refuse nothing. `createDevice({ features: ['atomic-vec2u-min-max'] })` keeps its sentence.
   - The CPU oracle, the CPU codegen and the debug stepper share `atomicStep` (`src/core/scalar-arith.ts`): the oracle named in the proposal is `src/core/oracle.ts`, which calls it, so one comparison of the two words, `y` first, serves all three.
   - The WebGL2 pass program of an `atomic<vec2u>` is refused with a sentence in the manifest (`gl.computes[entry].none`), so no run reads the element as a 32-bit word.
4. **Functional validation (observed results).** Configuration: this branch on `8ab96ca`, Node v22.23.5 (the repository pins 24.19.0, `.node-version`), Bun 1.4.4, TypeScript 5.6.3, 2026-12-15. A GPU device was not available; the browser is Google Chrome for Testing 158.0.8127.88 on SwiftShader.
   - Passed: `src/compiler/ts/atomic-vec2u.test.ts` (21 tests, both halves with `bothTake` and `bothRefuse`, hover, emit, capability, reflect, manifest, option), `src/core/atomic-vec2u-oracle.test.ts` (63 tests: ten operand pairs, both functions, the oracle, the codegen and the debug stepper, a permutation test, a lockstep dispatch), `src/runtime/optional-features.test.ts` (8 tests: a fake adapter with and without the feature, `load`, the runtime's own device, the host's named feature).
   - Passed: `bun run bake:goldens` (380 tests, no golden moved: no example holds the type), `bun run gate:boundary` (after the budget rise below), `bun run docs:refs` (0 dead references), `bun run format:check`, `eslint .`, `tsc --noEmit` of `tsconfig.json` and of `tsconfig.tests.json`, `python scripts/doorstop-check.py -C -e -F`, `bun run reqs:sync`.
   - Passed: the policy tests (`scripts/code-shape`, `scripts/comment-policy.test.ts`, `scripts/file-size-policy.test.ts`, `scripts/test-location-policy.test.ts`, and `src/*policy*.test.ts`).
   - Mixed result: the full `vitest run` of the tree before the last fixes had 25 failures in 15 files. 11 of them fail on `8ab96ca` too in this container (`examples/mnist-training.test.ts`, `scripts/affected-tests.test.ts`, `scripts/doc-test-selection.test.ts`, `scripts/scope-backtest.test.ts`: the Node version and the git history of the container). 2 came from a `dist/` folder that a `tsc` run of mine had left. The other 12 were the pins that this change moves (the capability list, the intrinsic catalogue, the ambient text and documentation hashes, the overload order, the capability witnesses, the extension profile and its guide page); each is updated, and the files re-run green. The full suite was not run again after those fixes: the affected set is 1489 files, and a run takes about 50 minutes here.
   - Not run: `bun run gate:compile`, `bun run gate:differential` and the journeys (no GPU, and the SwiftShader adapter has no `atomic-vec2u-min-max`). The differential test 6 of the proposal (WebGPU result equal to the oracle on a device with the feature) is therefore **not run**.
   - Partly run, **Rule 13.3 against Tint**: the browser's Tint knows `enable atomic_vec2u_min_max;` and says, on an adapter without the feature, `extension 'atomic_vec2u_min_max' is not allowed in the current environment`; the same program without the directive says `The type 'atomic<vec2u>' cannot be used without the extension 'atomic_vec2u_min_max'`; a misspelt name is refused with that name among its "possible values". Tint's verdict on the valid program, and on each refusal that stands in for a Tint error (`atomicLoad`, `atomicAdd` and `workgroup` memory on an `atomic<vec2u>`, `atomicStoreMax` on an `atomic<u32>`), needs the feature: `scripts/atomic-vec2u-tint.ts` measures them and prints "not run" where the adapter lacks it. It is **not run** here. The refusals stay Inference until it runs on a device with the feature; the `atomicLoad` refusal rests on the specification text that the third review read.
5. **Document validation (separate from item 4).**
   - Rules 6.2, 8.21, 10.1, 10.2, 10.5, 11.8, 11.10, 11.11 and 12.7 of `docs/language-design.md` and surface sections 23, 50 and 69 are written. `docs/capability-coverage.md` and its Appendix C block are rebaked, `src/__api__/surface.md` and `author-names.md` are baked, `docs/roadmap.md` and `AUTHORING.md` follow, and the coverage rows of `atomicStoreMax`, `atomicStoreMin` and both extension rows leave `gap (group 9, #640)` (`typed` on WebGPU, `planned` `0194` on WebGL2).
   - Doorstop: `RULE-0602`, `RULE-0821`, `RULE-1001`, `RULE-1002`, `RULE-1005`, `RULE-1108`, `RULE-1110`, `RULE-1111`, `RULE-1205` and `RULE-1207` were reviewed. For each, the agent read the rule text that it changed and the new verifying test file (`src/compiler/ts/atomic-vec2u.test.ts`, `src/core/atomic-vec2u-oracle.test.ts` or `src/runtime/optional-features.test.ts`); the older references are unchanged files, and the additions are clauses that no older reference contradicts. The suspect links of `SURF-001`, `003`, `007`, `009`, `014`, `020`, `023`, `024`, `025`, `026`, `033`, `036`, `037`, `048`, `049`, `050`, `054`, `062`, `064`, `065`, `066`, `067`, `069`, `071`, `072`, `074`, `075`, `076`, `077` and `078` were cleared. For each, the agent read the section's lines that name an atomic, a feature, `requiredFeatures`, a directive or `vec2u`, and edited §23, §50 and §69; the other sections state nothing that the added clauses contradict.
6. **Bundle budgets (OD-18).** Raised to the measured gzip bytes, inside `scripts/bundle-ceiling.json`, which is not edited: `typeshade/runtime` split initial 69199 to 69365 and split total 218688 to 219175; `typeshade/emit` 132834 to 133187 (bytes, split initial, split total); `typeshade/fuse` 131558 to 131786, split initial 17963 to 17978, split total 132086 to 132326; `typeshade/algorithms` 72672 to 72778, split initial 70157 to 70255, split total 71896 to 71994; `typeshade/random` 53898 to 54005, split initial 53026 to 53134, split total 53437 to 53545. `CHANGELOG.md` gives the bytes.
7. **Deviations (each with its disposition).**
   - D1. The front matter did not list Rule 10.2 and the exports `CompileOptions`, `ShaderType`, `CapProfile` and `ALL_CAPABILITIES`, which the work reaches (Rule 10.2: `optionalFeatures` is apart from `requiredFeatures`; `CompileOptions`: Question 9; the other three: the growth of `Capability` and of the atomic element). Commit `d156622` widens the front matter, and no decision changes. Disposition: open until `d156622` lands in its own pull request before the implementing one (CLAUDE.md, Merging); `bun run changes:check` fails on the implementing pull request until then.
   - D2. The proposal names `src/core/oracle.ts` for the comparison. The comparison is in `atomicStep` of `src/core/scalar-arith.ts`, which the oracle, the CPU codegen and the debug stepper all call, so that the three agree by one function. Disposition: closed by this record.
   - D3. `load` on a WebGPU device without the feature refuses with a sentence that the form for such a device is not supported yet, and `compile({ atomicFallback: true })` is `TS8099`. The proposal says the device falls back and is not refused. Disposition: closed by milestone (b), which delivers the second module and removes both refusals (the record of (b), item 6).
   - D4. `atomicLoad` and the other refusals are measured against Tint only in part (item 4). Disposition: open until `scripts/atomic-vec2u-tint.ts` runs on a device with the feature.
   - D5. No `Verifies: Rule 13.3` tag is claimed: the oracle test does not measure a target.
   - D6. Three files that the file-size baseline lists were changed: `module-vars.ts`, `manifest.ts` and `memory-words.ts`. `holdsAtomic`, `typeRefusal` and `glComputeOf` moved out (the first two commits and `src/compiler/ts/module-vars/`), `MemoryWordsError` moved into `src/core/passes/memory-words/word-kind.ts`, and every baseline number only went down.
8. **Pending work.**
   - Milestone (b): the fallback form (Candidate B of item 6) for WebGL2 and for a WebGPU device without the feature, the second module in the manifest and its choice in `load`, the `compile()` option made real, the pass-program tests of items 6 and 7 of the proposal, and the removal of D3. Issues #2338 and #2339 track milestones (b) and (c).
   - Milestone (c): the cases that stay "not supported yet" with their own issues (the fragment stage without the feature, a request in an unbounded loop on the WebGPU fallback), as the proposal's Approval and plan record lists.
   - A run of `scripts/atomic-vec2u-tint.ts`, of `bun run gate:compile` and of `bun run gate:differential` on a device with `atomic-vec2u-min-max`.
   - Downstream: `typeshade.github.io` and `vscode-typeshade` (the section above) stay pending.

### Configuration and validation record, milestone (b)

**Milestone (b), the WebGPU fallback form. Status: implemented on branch `claude/impl-0194-b-webgpu-fallback`, stacked on `claude/impl-0194-a-native` (pull request #2344), not merged.** A status of `implemented` for the compiler does not establish downstream completion.

1. **Identification (Fact).**
   - Base: `164c6b5` (the last commit of milestone (a)).
   - Commits, in order: `279b031` (a pure move of `toDrawBinding` out of `src/core/manifest.ts`), `42eeb1f` (a move of `ComputePipelineImpl` and `computePass` out of `src/runtime/program.ts`), the implementation commit, the bundle-budget commit, and the commit that holds this record. The hashes of the last three are in the pull request.
   - Issues opened for the cases that stay "not supported yet": #2338 (fragment stage), #2339 (loop with no compile-time bound), #2345 (indirect dispatch), #2346 (log past the device buffer limit), #2347 (entry call of a generated host module, and `fuse()` not examined).
2. **Names chosen (shown to the owner before the implementing merge, OD-14).**
   - `Pack.atomicFallback?: PackAtomicFallback`: the second module. It is `{ wgsl, bindings, entries, log }`, or `{ none }` with the reason where the program has none. Absent from a program without the type, so no manifest of an existing program changes and the schema stays 4 (an additive optional field that no reader misreads).
   - `PackAtomicFallbackLog` (`group`, `binding`, `entries`) and `PackAtomicFallbackEntry` (`resolve`, a `PackEntry`, and `perInvocation`). Neither is exported from the package root, as `PackConsole` is not.
   - The compiler-owned names of the second module: `_atomicLog` (the log binding), `_AtomicLog` (its struct), `_atomic_push` (the helper that appends) and `<entry>__resolve` (the resolve entry). A module that declares one of them has no second module (`none`).
   - `compile({ atomicFallback: true })` is the option of milestone (a), now real.
3. **What milestone (b) delivers.**
   - The fallback form (Candidate B of item 6). `compile()` still returns the native WGSL. With the option, `wgsl` has no `enable`, holds each `atomic<vec2u>` as a `vec2<u32>` (the layout of the host value does not change), and each `atomicStoreMax` and `atomicStoreMin` becomes `_atomic_push(site, element, operand)`. A request is four words: the site (the class of the location times two, plus 0 for a maximum and 1 for a minimum), the element index, the low word and the high word. The log is `{ count: atomic<u32>, data: array<u32> }` and is full at its length, never past it.
   - A location is a binding, optionally followed by one index and members: `vis[i]`, `keys.best`, `one`. Two indexes in one location are not supported yet and are `none`.
   - One resolve entry for each compute entry that stores: workgroup size 64, grid-stride loops, so the dispatch of 256 workgroups serves any number of elements. For each element of each location it reads the log whole, applies the maximum requests and then the minimum requests of that element by the lexicographic order (high word first), with the element as the first operand, and stores the result. The cost is elements times requests. **Not measured against a sort or a bucket choice:** no device with a GPU was available, so the simplest correct form was chosen (OD-9 allows the other forms later).
   - `load()` on a WebGPU device that lacks the feature takes `atomicFallback` in place of the native module and refuses nothing for the feature (`checkDeviceFeatures` returns the program to load). A program with `atomicFallback.none` throws a `TypeError` that gives the reason, which names the case and never the feature. The resolve entries are not in `entries`, so a host never names one.
   - `ComputePipelineImpl.record` (the call layer's entry call) and `dispatch` (a frame) bind a log of 16 bytes plus 16 bytes for each request (the invocations times `perInvocation`, bounded loops multiplied, the larger arm of a branch taken), record the entry and then the resolve pass into the one pass, so a later dispatch, draw or `fuse()` scope in the same submission reads the resolved elements.
   - A loop with a known bound works: `for` with a `counted.trips` multiplies its body. A `while`, or a `for` whose bound does not fold, that holds a request, directly or in a function that it calls, is refused with #2339.
4. **Functional validation (observed results).** Configuration: this branch on `164c6b5`, Node v22.23.5, Bun 1.4.4, TypeScript 5.6.3, Google Chrome for Testing 158.0.8127.88 on SwiftShader, 2026-12-15. No GPU device.
   - Passed: `src/core/passes/atomic-fallback.test.ts` (51 tests: the oracle and the CPU codegen run the fallback module for the ten operand pairs, both functions, an order test, a bounded loop, the emit, the manifest, and the refusals), `src/runtime/atomic-vec2u-fallback.test.ts` (a fake adapter without the feature gets the fallback form and two dispatches, one with the feature gets the native form and one dispatch, a loop with a known bound, the two refusals, the indirect refusal), `src/runtime/optional-features.test.ts` and `src/compiler/ts/atomic-vec2u.test.ts` (updated: `load` no longer refuses).
   - Passed, **on a real WebGPU device**: `scripts/atomic-vec2u-fallback-gpu.ts` bundles the runtime, runs the program of two bindings (a maximum and a minimum, 4096 invocations, 64 elements each) on the headless browser, which is SwiftShader and lacks `atomic-vec2u-min-max`, so `load()` takes the fallback form (the line `form: fallback (tier webgpu)`), and holds all 128 elements to the lexicographic maximum and minimum that Node computes (`ok   128 elements equal ...`). The native branch of the script is **not run**: no device here has the feature.
   - Passed: `tsc --noEmit` of `tsconfig.json` and `tsconfig.tests.json`, `eslint`, `prettier --check`, `bun run bake:goldens` (380 tests, no golden moved), `bun run bake:api-surface`, `bun run bake:capability-coverage`, `bun run docs:refs` (0 dead references), `python scripts/doorstop-check.py -C`, `bun run gate:boundary` (after the budget commit), and the policy tests (`scripts/file-size-policy.test.ts`, `scripts/comment-policy.test.ts`, `scripts/test-location-policy.test.ts`, `src/both-halves-policy.test.ts`, `src/bundle-ceiling-policy.test.ts`).
   - Failing in this container on `164c6b5` too, not caused by this change: `scripts/affected-tests.test.ts`, `scripts/doc-test-selection.test.ts`, `scripts/scope-backtest.test.ts` (the git history and the Node version of the container) and `scripts/publish-manifest.test.ts` (it needs a `dist/` build).
   - Not run: the full `vitest run` of the tree (about 50 minutes here), `bun run gate:differential` and the journeys, and `scripts/atomic-vec2u-tint.ts` (its Tint verdicts need a device with the feature, so D4 stays open). `bun run gate:compile` ran and exited 1: WGSL on Tint 572 of 572 examples, the rhi conformance 55 of 55 on WebGPU and 51 of 51 that run on WebGL2, and 312 failures in the execution legs of examples (`Instance dropped error in getCompilationInfo` on SwiftShader and CPU differences), none of which holds an `atomic<vec2u>`; it was not run on `164c6b5` to compare, so those failures are not shown to be pre-existing.
5. **Document validation (separate from item 4).** Rules 10.5, 11.8, 11.10 and 11.11 of `docs/language-design.md` and surface sections 23 and 69 say the second module, the log, the resolve pass and the four cases that are not supported yet. `docs/capability-coverage.md`, its Appendix C block and `src/__api__/surface.md` are rebaked; the coverage rows name `src/runtime/atomic-vec2u-fallback.test.ts` and #2338, #2339, #2345, #2346; WebGL2 stays `planned` for milestone (c). `docs/roadmap.md`, `CHANGELOG.md` and the three `AGENTS.md` maps follow. Doorstop: `RULE-1005`, `RULE-1108`, `RULE-1110` and `RULE-1111` were reviewed after reading the changed rule text and the two new test files; `SURF-020`, `023`, `024`, `025`, `033`, `036`, `037`, `048`, `062`, `064`, `065`, `066`, `067`, `069`, `071`, `072`, `074` and `077` were cleared after reading the lines of each section that name an atomic, an optional feature, a fallback, a request log or `vec2u`; sections 23 and 69 are edited.
6. **Bundle budgets (OD-18).** Raised to the measured gzip bytes, inside `scripts/bundle-ceiling.json`, which is not edited: `typeshade/runtime` bytes 216432 to 217015, split initial 69365 to 69912, split total 219175 to 219713; `typeshade/emit` bytes, split initial and split total 133187 to 136195 (the pass ships in the emit bundle; its ceiling is 136819); `typeshade/fuse` split initial 17978 to 17981, split total 132326 to 132329. The eager-runtime slack of `scripts/bundle-boundary/eager-runtime.ts` rises from 6505 to 6685, the measured number. `CHANGELOG.md` gives the bytes.
7. **Deviations (each with its disposition).**
   - D3, closed: `load` takes the second module and `compile({ atomicFallback: true })` gives it. No refusal for a missing feature remains.
   - D7. A log past the device buffer limit is a `RangeError` that cites #2346, not a dispatch split into chunks. The chunk needs an offset of the three ids, which a wrapper entry would add. Disposition: open, #2346.
   - Owner's answer, 2026-12-15, relayed by the orchestrating session (UTC): "승인". It covered three decisions. (1) The seven new names are approved (OD-14): `atomicStoreMax`, `atomicStoreMin`, `atomicVec2uMinMax`, `CompileOptions.atomicFallback`, `Reflection.optionalFeatures`, `Pack.optionalFeatures` and `Pack.atomicFallback`. (2) D7 stays an open deviation, tracked by #2346, as "not supported yet" under OD-11. A test pins the sentence (`src/runtime/atomic-vec2u-fallback.test.ts`). (3) The line `Move: pure` is dropped from the commit that moves `toDrawBinding`, and the two milestone branches are force-pushed with a lease. The approval is not the owner's "merge".
   - D8. An indirect dispatch of an entry that stores is refused and cites #2345. The proposal allows it ("where the device cannot hold that, the call is not supported yet with its own issue"). Disposition: open, #2345.
   - D9. An entry call of a generated host module (`ComputeEntry`) on a device without the feature runs the native form; the call layer does not request the optional feature there. A `fuse()` scope with an entry that stores was not tested. Disposition: open, #2347.
   - D10. The scan of the resolve pass is not measured against a sort or a bucket (item 3). Disposition: open until a device with a GPU runs it.
   - D11. The refusals of the option (a fragment entry, an unbounded loop) depend on the option and on the device, not on the source, so the editor has no such diagnostic. The tests assert the source with `bothTake` (the editor takes it) and the refusal of `compile({ atomicFallback: true })` by its code and sentence. Disposition: closed by this record.
   - D12. The doc comments of `computePass`, `ComputePipelineImpl.record`, `toDrawBinding` and `typeOfInjected` were dropped by the moves (`279b031`, `42eeb1f` and the move of `typeOfInjected` in the implementation commit), because a new file of `src/` may hold no comment (CLAUDE.md, Comments) and each described what its name says. Disposition: closed by this record.
   - D14. These cases of `none` stay not supported yet, with a sentence and no issue of their own: a location that indexes two arrays, an array sized by an override, and an entry that already binds eight storage buffers (the log is the ninth, over the default limit of a stage). Disposition: open.
   - D13. `Pack.atomicFallback` is declared `PackAtomicFallback` and Rule 11.10 gives no sentence on a schema bump for an additive optional field; the schema stays 4 and the rule text says so.
8. **Pending work.** Milestone (c), the WebGL2 form. The open issues above. A run of `scripts/atomic-vec2u-fallback-gpu.ts`, `scripts/atomic-vec2u-tint.ts`, `bun run gate:differential` and the journeys on a device with `atomic-vec2u-min-max` and on one with a GPU. Downstream: `typeshade.github.io` and `vscode-typeshade` stay pending.

### Configuration and validation record, milestone (c)

**Milestone (c), the WebGL2 pass program. Status: implemented on branch `claude/impl-0194-c-webgl2`, stacked on `claude/impl-0194-b-webgpu-fallback` (pull request #2348), not merged.** A status of `implemented` for the compiler does not establish downstream completion.

1. **Identification (Fact).**
   - Base: `5a67ab32f` (the milestone b branch).
   - Commits, in order: `928dd53ab` (a move of the word packer of the GL model out of `src/core/testing/gl-model.ts`), `b3564ebe9` (the scope widening, D15) and `7ce77ee0f` (the implementation, the documents, the reqs items, the budgets and this record).
2. **Names chosen.** None. `PackGlCompute.requests[].elem` gains the member `'vec2u'` (the exported type `PackGlCompute` is in the front matter after `b3564ebe9`). No new author-facing name, no new code, no new option.
3. **What milestone (c) delivers.**
   - A compute entry with an `atomic<vec2u>` has a pass program on WebGL2 (`gl.computes[entry]` is a program, not `{ none }`). Each `atomicStoreMax` and `atomicStoreMin` is a cut of the pass program of change 0054. `wordKindOf` no longer refuses the type.
   - The request record is not wider. The record of change 0054 already holds three words after the resume point: the word of the location and two operand words. For these two functions they are the element's first word (the low word, `x`) and the two words of the operand, `x` and `y`. The element is two 32-bit words in the same `R32UI` memory (the layout of `vec2<u32>`, `x` first).
   - The resolve step is the one of change 0054: the executor reads the requests of one phase and applies them in invocation index order to the words of the memory root. For these two functions it applies `wideAtomicNext` of `src/core/scalar-arith.ts`, the comparison that the CPU oracle, the CPU codegen and the debug stepper use (the high word first, the element as the first operand). The result equals the 64-bit atomic for every order, and for an element that holds a prior value.
   - A request in a loop is not refused. The pass program runs it as one pass for each iteration, and its log is full at a fixed size and cuts the phase (change 0054, design item 3; OD-12).
   - A fragment entry that stores to an `atomic<vec2u>` stays not supported yet on WebGL2, as every atomic in a fragment entry is (Rule 10.3). Its `gl.draws` entry says: `an atomic<vec2u> store in the fragment entry "<name>" is not supported yet on the WebGL2 tier: the fragment stage has no request log (issue #2338)`. It names the stage and never the extension or the feature.
   - The coverage rows of `atomicStoreMax`, `atomicStoreMin` and the two extension rows are `typed` on WebGL2 (`src/core/gl-compute-atomic-vec2u.test.ts`), and `docs/capability-coverage.md` is rebaked.
4. **Functional validation (observed results).** Configuration: this branch on `b3564ebe9` plus the working tree of the implementation commit, Node v22.23.5, Bun 1.4.4, TypeScript 5.6.3, Google Chrome for Testing 158.0.8127.88 on SwiftShader (ANGLE, Vulkan), 2026-12-15. No GPU device.
   - Passed: `src/core/gl-compute-atomic-vec2u.test.ts` (22 tests: the executor with a fake WebGL2 context, the ten operand pairs of the oracle test, both functions, an order test), `src/core/testing/gl-model-atomic-vec2u.test.ts` (24 tests: the model of the executor against the phased oracle, the ten operand pairs, both functions, a request in a loop that runs in more than three passes, an order test), `src/compiler/ts/atomic-vec2u.test.ts` (23 tests: the pass program exists, a loop does not make it `none`, the fragment sentence).
   - Passed, **on a real WebGL2 context**: `scripts/atomic-vec2u-webgl2-gpu.ts` bundles the program runtime and runs two programs through `createDevice({ prefer: ['webgl2'] })` on the headless browser (renderer `ANGLE (Google, Vulkan 1.3.0 (SwiftShader Device (Subzero)...`): 4096 invocations over 64 elements, a maximum and a minimum, each element starting from a prior value, with one request for each function and with each request in a loop of three. Output: `ok   one request (tier webgl2): 128 elements equal the lexicographic maximum and minimum, from a prior value` and `ok   each request in a loop of 3 (tier webgl2): 128 elements ...`.
   - Passed: `tsc --noEmit` of `tsconfig.json` and `tsconfig.tests.json`, `eslint`, `prettier --check .`, `bun run bake:goldens` (380 tests, no golden moved), `bun run bake:api-surface`, `bun run bake:capability-coverage`, `bun run bake:file-size-baseline` and `bun run bake:comment-baseline` (each number went down or stayed), `bun run docs:refs` (0 dead references), `python scripts/doorstop-check.py -C`, `bun run gate:boundary` (after the budget rise below), 184 test files of the touched areas (`src/core/gl-compute*`, `src/core/passes`, `src/core/testing`, `src/core/manifest`, `src/core/coverage`, the 0194 test files of (a) and (b), the policy tests).
   - `bun run gate:compile` ran and exited 1: WGSL on Tint 572 of 572, rhi conformance 55 of 55 on WebGPU and 51 of 51 on WebGL2, GLSL ES 3.00 on WebGL2 426, and 312 failures in the execution legs of examples, the same count as the record of milestone (b). No example holds an `atomic<vec2u>`. It was not run on `5a67ab32f` in a worktree to compare, so the failures are not shown to be pre-existing; only the equal count supports it.
   - Not run: the full `vitest run` of the tree, `bun run gate:differential`, the journeys, and `scripts/atomic-vec2u-tint.ts` (D4 stays open).
5. **Document validation (separate from item 4).** Rules 10.3, 10.5 and 11.8 of `docs/language-design.md` and surface sections 23 and 69 say the WebGL2 pass program and the fragment stage. Rule 8.24 is not changed: an entry call of a generated host module does not take the atomic route (D9 of (b) stays open, #2347). `docs/capability-coverage.md`, its Appendix C block, `src/__api__/surface.md`, `docs/roadmap.md`, `CHANGELOG.md` and `src/AGENTS.md` follow. Doorstop: `RULE-1003`, `RULE-1005` and `RULE-1108` were reviewed after reading the changed rule text and the two new test files; `SURF-020`, `023`, `024`, `025`, `033`, `036`, `037`, `047`, `048`, `053`, `062`, `064`, `065`, `067`, `069`, `071`, `072`, `074` and `077` were cleared after reading the lines of each section that name an atomic, `vec2u`, a pass program, the phased order or a fragment entry; sections 23 and 69 are edited, and §25 (the phased order of atomic operations) and §67 (the host value of an atomic) state nothing that the added clauses contradict.
6. **Bundle budgets (OD-18).** Raised to the measured gzip bytes, inside `scripts/bundle-ceiling.json`, which is not edited: `typeshade/runtime` bytes 217015 to 217121, split initial 69912 to 69917, split total 219713 to 219840; `typeshade/fuse` bytes 131786 to 131795 and split total 132329 to 132341; `typeshade/algorithms` bytes 72778 to 72795, split initial 70255 to 70267, split total 71994 to 72006; `typeshade/random` bytes 54005 to 54007, split initial 53134 to 53139, split total 53545 to 53550. `typeshade/emit` measures 136190 against its budget of 136195 (ceiling 136819) and does not rise. `CHANGELOG.md` gives the bytes.
7. **Deviations (each with its disposition).**
   - D15. The front matter did not list Rule 10.3 and the export `PackGlCompute`, which the work reaches. Commit `b3564ebe9` widens the front matter, and no decision changes. Disposition: open until `b3564ebe9` lands in its own pull request before the implementing one (as D1); `bun run changes:check` fails on the implementing pull request until then.
   - D16. The proposal says the request record of the WebGL2 pass is two words wider (item 6). It is not: the record of change 0054 has three request words (the word and two operands), and the two functions need the element's word and two operand words, which fit. Disposition: closed by this record.
   - D17. The proposal describes the resolve as a step that folds the requests of each element. On WebGL2 the executor applies the requests one by one in invocation index order, with the element's words as the first operand (the resolve of change 0054, run on the host), which gives the same result for these two commutative and associative functions. No per-element grouping is built. Disposition: closed by this record.
   - D18. The `compile()` warning `TS8015` for a fragment module that stores to an `atomic<vec2u>` keeps the sentence of the GLSL backend for any read-write storage in a draw (a storage write is not supported yet on the WebGL2 tier, Rule 10.5); it names neither the stage nor #2338. The manifest entry `gl.draws[entry].none` carries the sentence with the stage and the issue. Disposition: open; a change of the GLSL backend's sentence is a separate one.
   - D19. `Packer` moved out of `src/core/testing/gl-model.ts` (`928dd53ab`), because the file was at 397 lines and the change needs more; its two doc comments are dropped (CLAUDE.md, Comments). Disposition: closed by this record.
8. **Pending work.** The open issues of (b) (#2338, #2339, #2345, #2346, #2347). A run of `scripts/atomic-vec2u-fallback-gpu.ts`, `scripts/atomic-vec2u-tint.ts`, `bun run gate:differential` and the journeys on a device with `atomic-vec2u-min-max` and on one with a GPU. The cost of the executor for a request in a loop is not measured. Downstream: `typeshade.github.io` and `vscode-typeshade` stay pending.

## Open questions

Each question gives its action, reason, risk and whether it can be undone. The recommendation is first.

1. **Do the names `atomicStoreMax` and `atomicStoreMin` become author-facing?** Recommendation: yes, with the WGSL spelling. Reason: Rule 12.7 and §2.1 take a name from WGSL, and #2329 needs them. Risk: two names enter the language (OD-14: the owner decides each new name). Undoable: yes before a release (OD-6).
2. **What is the capability id?** Recommendation: `atomicVec2uMinMax`. Reason: it follows the WGSL extension name and the style of `clipDistances`. Unlike `clipDistances`, it is derived only, not declarable, by design. Risk: a new member of the exported `Capability` union. Undoable: yes before a release.
3. **Does `"enable atomic_vec2u_min_max"` stay refused?** Recommendation: yes, derived only. Reason: OD-3, and the type implies the extension, as Rule 10.1 requires for a derivable one. Risk: none for a program that uses the type. Undoable: yes.
4. **Which functions take an `atomic<vec2u>`?** Recommendation: `atomicStoreMax` and `atomicStoreMin` only. Reason: the WGSL text and Tint admit no other (item 1, Fact). Risk: a later WGSL revision admits more; a new proposal widens this one. The measurement against Tint (Rule 13.3) holds the refusal. Undoable: yes.
5. **Where do the two rows come from?** Recommendation: the overlay rewrites the `u64` rows of `coredef.ts` (generated from Tint) into the `vec2<u32>` form, and keeps `coredef.ts` generated. Reason: the file must not be edited by hand. Risk: a later re-bake changes the rows, which a conformance test catches. Undoable: yes.
6. **(Answered by the owner's second answer, 2026-12-15.)** There is no refusal for a missing feature, so no new error class. The only remaining refusal is an unbounded request log (item 6), as "not supported yet" with its issue.
7. **Does the implementation add a gallery example of a visibility buffer?** Recommendation: no, not in this change. Reason: an example changes the set of examples that the site shows (`examples` criterion) and the proposal needs no example to be verified. Risk: no public example of the form. Undoable: yes.
8. **(Widened by the owner's second answer, 2026-12-15.)** The fallback covers WebGL2 and a WebGPU device without the feature, and holds only if `atomicLoad` is not admitted (the gate of item 6). Open for the implementation: Candidate A or B of item 6. Recommendation: B, measured against A on one device first. Risk: the log's size. Undoable: yes.
9. **(Answered by the owner, 2026-12-15: "추천으로".)** **What do `compile()`, `Pack` and `Reflection` expose for the two forms?** Recommendation: `compile()` returns the native WGSL (the canonical emit, with the directive); `packModule` carries both modules and the optional feature; `Reflection` lists the optional feature apart from `requiredFeatures`; a host that drives WebGPU itself reads the optional feature and asks `compile()` for the fallback with one option. Reason: a host with no `load` has to pick the form itself. Risk: the option is a new API name (OD-14), and a field of `Pack` and `Reflection` bumps the manifest schema if Rule 11.10 says so. The names are chosen at implementation and shown to the owner. Undoable: yes before a release (OD-6).

## What it owes downstream

For each repository in `downstream`, the work below. It is expected work; the draft agreed no responsibility.

- `typeshade.github.io`:
  - Search `atomic<`, `atomicAdd`, `atomic_vec2u_min_max`, `capabilityMatrix` and "u32 or i32" in the guide and the capability pages, en and ko.
  - Add `atomic<vec2u>` and the two functions to the atomics page, with the derived extension and the feature.
  - Read again the rule pages for Rules 6.2, 8.21, 10.1, 10.5, 11.8 and 12.7.
  - The Korean API entries keyed by a JSDoc hash are translated again for the new JSDoc.
  - `compiler-changes.md` records 0194 when the pin moves.
- `vscode-typeshade`:
  - The skill's references of atomics and capabilities gain the type and the two functions.
  - `compiler-changes.md` records 0194 when the pin moves.
  - The editor needs no code of its own: the language service of this repository carries the ambient library.

Actual downstream changes, pins and validation are tracked apart after the compiler implementation. Each obligation above is pending.
