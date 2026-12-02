---
id: '0158'
title: The learning path sums an array with a kernel function before it shows workgroup memory and barriers
status: accepted
rules: []
surface: []
exports: []
exports-removed: []
codes: []
examples:
  - sum-array
names: []
downstream:
  - repo: typeshade.github.io
    what: The examples page, the example detail pages and the Playground starters (en and ko) list one more path step, `sum-array`, as step 14, and show `parallel-sum` as step 15 and `histogram` as step 16; the blurb and i18n lines name the new id; each page that quotes a step number of the path is checked; compiler-changes.md records 0158
  - repo: vscode-typeshade
    what: The skill's example references and any sample list that name a step number or the path's length follow the new order; compiler-changes.md records 0158
---

**Document control**

| Field                         | Record                                                                                                                                                                                                                                                                                  |
| ----------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Identity and status           | Proposal 0158, `status: accepted`. The front matter is the identity and lifecycle authority.                                                                                                                                                                                            |
| Date and attribution          | 2026-12-02, UTC (the drafting date). A Claude Code agent (a single-task session) drafted it and made the checks below on 2026-12-02. The direction is the owner's, given in the conversation on 2026-12-02 (Owner's decisions). The owner has not yet read this text.                   |
| Applicability / Effectivity   | `examples/path/` (one new step directory, `_order.ts`, the generated `index.ts`), `examples/run-calls.ts`, `examples/path/_reference.ts`, `examples/path/_drive.ts`, `examples/path-examples.test.ts`, the `parallel-sum` and `histogram` step numbers. No release version is assigned. |
| Review baseline               | `origin/main` at `20422cddf93485be301722816cfc763698fa705f`. Every fact below was checked in a worktree of that commit.                                                                                                                                                                 |
| Review and revision authority | The pull request is #1882. Git records revisions. PR review and merge records establish decisions.                                                                                                                                                                                      |

Each statement below is labelled where the difference matters: **Fact** (checked, with its
configuration), **Inference**, **Proposal** or **Decision**.

## What changes

**Proposal.** The learning path gets one new step in part 4 (GPU compute). It sits directly
before `parallel-sum`.

| Item  | Value                                                                                                                                                                                                                                                                                                                                                               |
| ----- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Id    | `sum-array` (`examples/path/sum-array/`)                                                                                                                                                                                                                                                                                                                            |
| Place | Step 14 of part 4. Steps 12 (`double-array`) and 13 (`image-blur`) stay.                                                                                                                                                                                                                                                                                            |
| Title | `Sum an array`                                                                                                                                                                                                                                                                                                                                                      |
| Tiers | `webgpu`, `webgl2`, `cpu`. A `tierNotes.webgl2` line says that a loop that reduces runs on the CPU tier there (Rule 11.8).                                                                                                                                                                                                                                          |
| Blurb | Step 14 of the learning path. A function that takes an array and returns a number is a kernel function. Its `for` loop that adds up the numbers runs on the GPU, many invocations at a time, and the host calls `sum(numbers)` and awaits the number. The author writes no workgroup, no barrier and no binding. Step 15 shows what the compiler writes underneath. |

**Proposal.** The other steps change by number and text only:

- `parallel-sum` becomes step 15. Its blurb says that it shows what a kernel function such as
  step 14's `sum` does underneath: workgroup memory, and a barrier between the rounds. Its
  code does not change.
- `histogram` becomes step 16. Its code does not change.
- `ray-tracer` stays step 17. The planned `particle-system` (step 16 in change 0145, not
  written) has no number until milestone M6 writes it (Q1).
- `_order.ts` lists `sum-array` between `image-blur` and `parallel-sum`.

The new step's two files are:

```ts
// examples/path/sum-array/sum-array.shade.ts
"use typeshade";

// Step 14. A function that takes an array and returns a number is a kernel function. Its loop runs on the GPU.
export function sum(xs: array<f32>): f32 {
  let s = 0.;
  for (const x of xs) {
    s += x;
  }
  return s;
}
```

```ts
// examples/path/sum-array/host.ts
// Step 14. Call the kernel function like any async function. The host passes no workgroup count.
import { sum } from './sum-array.shade.ts';

export async function run(count = 1000): Promise<number> {
  const numbers = Float32Array.from({ length: count }, (_, i) => (i % 10) + 1);
  const total = await sum(numbers);
  return total;
}
```

### Example: sum an array, before and after

Before (today, step 14 `parallel-sum`: the only way the path shows a sum). The author
writes the stage, the workgroup size, the shared memory, the loop that halves, the barriers and
the binding names. The host sizes the dispatch.

```ts
// parallel-sum.shade.ts
"use typeshade";
declare const numbers: storage<array<f32>>;
declare const total: storage<array<f32>, "read_write">;
let partial: workgroup<array<f32, 64>>;

@compute([64])
export function sum(lid: builtin<"local_invocation_id">) {
  let mine = 0.0;
  for (let i: u32 = lid.x; i < numbers.length; i += 64) {
    mine += numbers[i];
  }
  partial[lid.x] = mine;
  workgroupBarrier();
  for (let stride: u32 = 32; stride > 0; stride /= 2) {
    if (lid.x < stride) {
      partial[lid.x] = partial[lid.x] + partial[lid.x + stride];
    }
    workgroupBarrier();
  }
  if (lid.x === 0) {
    total[0] = partial[0];
  }
}

// host.ts
const numbers = Float32Array.from({ length: count }, (_, i) => (i % 10) + 1);
const total = new Float32Array(1);
await sum({ numbers, total }, 1);
return total[0]!;
```

After (new step 14 `sum-array`). The author writes the sum as JavaScript writes it. The
host passes the array and receives the number.

```ts
// sum-array.shade.ts
"use typeshade";
export function sum(xs: array<f32>): f32 {
  let s = 0.;
  for (const x of xs) {
    s += x;
  }
  return s;
}

// host.ts
const numbers = Float32Array.from({ length: count }, (_, i) => (i % 10) + 1);
const total = await sum(numbers);
return total;
```

The program that the author writes drops from 23 lines to 8, and the host call from three
statements and a dispatch count to one statement. Step 15 (`parallel-sum`) stays as it is.

## Why

**Fact.** Step 14 today (`examples/path/parallel-sum/`) is the first step where a reader meets
a sum. It teaches workgroup memory, a halving loop and `workgroupBarrier()` before it shows that
the compiler does this work. The owner read it and asked on 2026-12-02: "병렬 더하기 예제
보니까 좀 더 개발자 친화적으로 불가능할까" (can the parallel sum example be more developer
friendly?). `docs/dx.md` says the unit is the function call (principle 1) and that there is no
ceremony (principle 4). A reader who meets the kernel function first meets a function call.

**Alternatives.** The agent offered three options on 2026-12-02. The owner chose option 1
(Owner's decisions). The other two are not drafted here.

**Why a new step and not a rewrite of step 14 (Proposal).** `parallel-sum` is the only step
that teaches `workgroup` memory and barriers (change 0145, table of the path). Replacing it
removes those concepts from the path. A step before it keeps them and gives the reader the reason
to learn them: step 15 shows what step 14 does underneath.

### Facts checked on the baseline

All checks ran on 2026-12-02 in a worktree of `origin/main` at
`20422cddf93485be301722816cfc763698fa705f`, with Bun 1.4.4 and Vitest 5.0.5 (`bun install
--frozen-lockfile`). The source is the `sum-array.shade.ts` text above.

| #   | Fact                                                                                                                                                                                                                                                                                                                                                                                                                   | Check                                                                                                                                                                                                    |
| --- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| F1  | Both halves take the source. `compile()` gives 0 diagnostics and the language service gives 0 diagnostics. The hover on `sum` reads `function sum(xs: array<f32>): f32`.                                                                                                                                                                                                                                               | A temporary Vitest file called `bothTake` (`src/testing/both-halves.ts`) and `getHover`. Run once, then deleted. Result: passed.                                                                         |
| F2  | The host view declares `export declare function sum(xs: Float32Array): Promise<f32>;` and, for a resource argument, `export declare function sum(xs: Float32Array \| Buffer<f32>): Buffer<f32>;`. `f32` is the runtime's type, and `const s: number = await total(img)` type-checks (`src/compiler/ts/host-kernel.test.ts`, the `total` of `TERRAIN`).                                                                 | `hostFace(...).view` of the source, read from the temporary test. The type-check of `number` is the existing test, which was not changed.                                                                |
| F3  | `host-face` gives the function the kind `kernel`, with `noGpu` unset. Its one loop has `entry: sum_loop0`, `wg: 256` and a `reduce` entry `sum_loop0_fold`.                                                                                                                                                                                                                                                            | `hostFace(...).exports`, read from the temporary test.                                                                                                                                                   |
| F4  | The WGSL has two compute entries, both `@workgroup_size(256)`. `sum_loop0` makes one partial sum for each workgroup in `var<workgroup> sum_loop0_tree_s: array<f32, 256>` with eight `workgroupBarrier()` calls. `sum_loop0_fold` adds the partials the same way. So the reduction runs in parallel on WebGPU, as surface §65 says (workgroups of 256, Rule 7.2). For 1000 elements the first entry runs 4 workgroups. | The WGSL text of `face.gpu.wgsl`, read in full. **Not run on a WebGPU device**: the container has no checked GPU, so no dispatch was made (F7).                                                          |
| F5  | The call returns `5500` for the step's input (1000 numbers `(i % 10) + 1`: 100 cycles of 1 to 10, each cycle adds 55). The value is exact in `f32`. It was computed on the tier the module chose in Node, which is the CPU tier (there is no `navigator.gpu`).                                                                                                                                                         | The generated module of `hostFace(...).code`, loaded by `import()`, called as `sum(numbers)`. The plain-JavaScript reference of `examples/path/_reference.ts` gives the same number by the same formula. |
| F6  | WebGL2 does not lower a loop that reduces yet. The face carries `noWebgl2: "loop 1 reduces, which the WebGL2 tier does not support yet (Rule 11.8)"` and no `gl` plan, so a `webgl2` call runs on the CPU tier and gives the same sum (surface §65, The tiers). This is "not supported yet", and it is open work (OD-11), not a limit of the design.                                                                   | `face.noWebgl2` and `face.gl`, read from the temporary test.                                                                                                                                             |
| F7  | Held by an existing test, run again on the baseline: a 300-element `f32` sum through `runKernelPlan` gives the CPU result bit for bit (`src/compiler/ts/host-kernel.test.ts`, "the plan gives the bits of the function for a partial last workgroup"). It reads the plan, not a real GPU.                                                                                                                              | `bunx vitest run --project shared src/compiler/ts/host-kernel.test.ts -t "partial last workgroup"`: 1 passed, 71 skipped.                                                                                |

**Not run.** A dispatch on WebGPU hardware, a run on the WebGL2 tier, the Playground, the compile
gate (Tint and ANGLE) and the full unit suite did not run. The implementation pull request owes
each (Configuration and validation record).

**Inference.** F4 and F7 together suggest that the WebGPU call gives 5500 as well. The
implementation proves it on a device.

## Owner's decisions

The proposal rests on these entries of `docs/owner-decisions.md`. It reverses none.

- **OD-1.** The step teaches TypeShade as its own language. The kernel function is a form of
  the language (surface §65), not an explanation by another language.
- **OD-3.** The author states the sum. The compiler chooses the workgroup size 256, the tree and
  the second pass (F4). The new step moves the reader's first sum from the author's work to the
  compiler's work.
- **OD-5.** The array parameter carries no qualifier. The call writes and reads the host's array
  as JavaScript passes an object.
- **OD-7.** `let s = 0.;` is a number. No step teaches a default type.
- **OD-9.** The emitted WGSL does not look like the source (F4). The proposal does not ask it to.
- **OD-11.** F6 says only what Rule 11.8 and surface §65 say: the WebGL2 tier does not lower a
  loop that reduces yet, and the call runs on the CPU tier. The text gives no reason of the form
  "WebGL2 has no workgroup memory". The step lists `webgl2` and records the missing lowering as
  open work.
- **OD-4.** The one example above shows the change before the owner decides.
- OD-2 does not apply (the new step has no entry point). OD-6, OD-8 and OD-10 do not apply.

**The owner's direction (2026-12-02).** The owner looked at step 14, `examples/path/parallel-sum/`
(one `@compute([64])` entry, `workgroup` memory, a halving loop and `workgroupBarrier()`, with a
host that passes `{ numbers, total }` and reads `total[0]`), and asked: "병렬 더하기 예제 보니까 좀
더 개발자 친화적으로 불가능할까". The agent offered three options. The owner chose option 1: "네
그렇게 해주세요". Option 1: add a new step before step 14 that sums with a kernel function
(surface §65, Rule 8.22) and calls it as `const total = await sum(numbers);`. Step 14 stays as
the "how it works underneath" step. This is a decision about the learning path. It is not a
decision about what TypeShade is, so `CLAUDE.md` asks for no new entry in
`docs/owner-decisions.md`.

**The owner's acceptance (2026-12-02).** Shown the before and after above in the conversation, the owner answered "추천대로" to the recommendation to merge this proposal. #1882 merged the text with `status: draft` by mistake of the merging session; this status change records the acceptance. The independent review by the orchestrating session found no blocking finding (at `a7359cfe`).

**Other documents.** `docs/dx.md` (principles 1 and 4, "DX first") is the reason, and the new
step agrees with it. `docs/roadmap.md` and the rules of change 0145 (a step uses only the
concepts of the steps before it; a step shows no form that the compiler refuses) hold: the step
uses the array of step 12, a loop (step 5) and a function (step 4), and the kernel call of
step 12's text (`await kernel(args)`).

## Why the compiler cannot do it

Not applicable: the proposal adds no author-facing name, rule, diagnostic code or surface form.
It adds one example to the path. The kernel function it shows exists (surface §65, Rule 8.22).

## What it touches

The front matter declares one example id, `sum-array`, and no rule, section, export, code or
name.

| Item                                                                            | Change                                                                                                                                                                                                                                        |
| ------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `examples/path/sum-array/` (`sum-array.shade.ts`, `host.ts`, `example.json`)    | New. `example.json` carries `part` `GPU compute`, `step` 14, the tiers, the `tierNotes.webgl2` line and the blurb. `host` is `run`.                                                                                                           |
| `examples/path/_order.ts`                                                       | Lists `sum-array` between `image-blur` and `parallel-sum`. The header comment's line about gaps is checked.                                                                                                                                   |
| `examples/path/parallel-sum/example.json`                                       | `step` 15. The blurb opens with `Step 15` and says that it shows what a kernel function does underneath.                                                                                                                                      |
| `examples/path/histogram/example.json`                                          | `step` 16 and `Step 16` in the blurb.                                                                                                                                                                                                         |
| `examples/path/parallel-sum/host.ts`, `parallel-sum.shade.ts`, `histogram/*.ts` | The `// Step 14.` and `// Step 15.` lead comments follow the new numbers. No code changes.                                                                                                                                                    |
| `examples/path/index.ts`                                                        | Generated: `bun examples/path/_registry.ts`.                                                                                                                                                                                                  |
| `examples/run-calls.ts`                                                         | One `RUN_CALLS` entry, `'sum-array': () => [PATH.sum.count]`.                                                                                                                                                                                 |
| `examples/path/_reference.ts`, `examples/path/_drive.ts`                        | A reference of `sum-array` (the same formula as `parallel-sum`, input `INPUTS.sum.count`) and a `RUNS` entry that returns the number.                                                                                                         |
| `examples/path/_oracle-cases.ts`                                                | Open (Q2). The file builds the CPU-oracle case of an entry. A kernel function has no entry. The implementation decides whether a case kind is needed or whether `path-examples.test.ts` item 3 (CPU `run()` against the reference) is enough. |
| `examples/path-examples.test.ts`                                                | The `COMPUTE` list gains `sum-array`. The host-form check, the order check and the registry check cover the new step. A test asserts both halves on the new source (`bothTake`).                                                              |
| `examples/__emit-goldens__/`                                                    | A golden of the new module, if the golden set takes a module with no entry. Baked, and the diff read.                                                                                                                                         |
| `scripts/compile-gate.ts`                                                       | The new module is judged on Tint and ANGLE as the other path modules are.                                                                                                                                                                     |
| `changes/0145-examples-learning-path.md`                                        | The step table (rows 14 to 17), the title count of examples and the amendment record follow the new order, in the implementing pull request. This is a documentation change of an accepted proposal.                                          |
| `CHANGELOG.md`                                                                  | One entry.                                                                                                                                                                                                                                    |

**Step numbers that the implementation must find** (`bun run docs:impact` and a search):
`examples/path/ray-tracer/ray-tracer.shade.ts` names step 17 and stays. Each place that names
"step 14", "step 15" or "17 examples" (the 0145 text, `examples/README.md`, the blurbs) is
read, and it changes where it means a moved step.

**Conflict to watch.** Pull request #1878 (`claude/step-13-real-photo`) edits step 13. The
implementing pull request merges after it or rebases on it.

### Draft impact estimate

**Known.** One new directory of three small files, three edited `example.json` files, three
registry and test entries and one generated file. No compiler code, rule or diagnostic changes. No
bundle budget, file-size baseline or comment baseline changes (the new files are under
`examples/`, and the comment rule is for `src/`). The step uses a form that is already
implemented (F1 to F5).

**Unknown.** The time and cost of the work are not estimated. Whether the golden set and the CPU
oracle take a module with no entry is unknown (Q2). The WebGPU run is not done (F4, F7).

**Decisions to resolve before acceptance:** Q1 and Q2 below.

### Independent review record

- Reviewer: the orchestrating Claude Code session `session_017fz53SGjwDwHVKa9RHKiEm`. It did not write this proposal.
- Date: 2026-12-02. Revision reviewed: `a7359cfe` (head of pull request #1882). The review arrived as a cross-session message.
- Findings: no blocking finding.
- What the reviewer checked: the front matter declares `examples: [sum-array]` and no rule, export, code or name; the before and after example is present; each fact is labelled and carries its configuration; the citations of owner decisions fit.
- Answers: Q1 is accepted with the recommended answer as the default (renumber the written steps only, `ray-tracer` stays 17). Q2 stays open for the implementation. If the implementation widens the proposal, the proposal is amended first.
- Limit: the review is a message, not a review on the pull request. The owner decides the merge.

### Approval and plan record

This record does not yet apply. Acceptance will require the owner's decision on the pull request,
the finalized impact declarations, the independent review above and the agreed milestones.

### Configuration and validation record

This record does not yet apply. Delivery will require the evidence below. It is not a completed
result.

1. The both-halves test of the new source (`compile()` and the language service, Rule 12.7).
2. `bun scripts/changes.ts`, `bun run docs:impact`, `bun run docs:refs`, `bun run reqs:sync` if a
   `Verifies:` tag changes.
3. `bun examples/path/_registry.ts` and the registry-drift test.
4. `examples/path-examples.test.ts`: the order, the host form and the CPU `run()` against the
   reference (5500 for the default input).
5. The emit golden diff, read, and `bun run gate:compile` with the new module.
6. A `run()` on a WebGPU page: the number 5500, and the tier it ran on. A `run()` on the WebGL2
   tier: the number, on the CPU tier by F6.
7. Document audit: the step numbers of the 0145 text, `examples/README.md` and the blurbs agree
   with `_order.ts`.

## What it owes downstream

**`typeshade.github.io`.** The examples page, the detail pages and the Playground starters (en
and ko) show `sum-array` as step 14, `parallel-sum` as step 15 and `histogram` as step 16. Each
page that names a step number or the path's length is read. The site's tier badge for the new step
reads `tierNotes.webgl2`. `compiler-changes.md` records 0158. The repository was not searched for
this draft. Expected work: unknown, small.

**`vscode-typeshade`.** The skill's example references and any sample list that name a step number
follow the new order. `compiler-changes.md` records 0158. The repository was not searched for this
draft.

Both obligations stay pending until the proposal is accepted and its compiler pins move.

## Open questions

1. **Q1. Who gets the number 16 and 17?** (Proposed answer first.)
   1. Renumber only the written steps now: `parallel-sum` 15, `histogram` 16. `ray-tracer`
      stays 17. M6 gives `particle-system` its number when it writes the step, and renumbers
      `ray-tracer` then. Risk: the path has the planned step 16 of change 0145 colliding with
      `histogram` until M6. It can be undone.
   2. Renumber all now: `particle-system` 17 and `ray-tracer` 18, and the path is 18 examples.
      Risk: more text of change 0145 and of the site changes for an unwritten step. It can be
      undone.
2. **Q2. Does a kernel function need a CPU-oracle case?** `examples/path/_oracle-cases.ts` knows
   entries only. The implementation checks it first. If the oracle needs a new case kind, that is
   more than this proposal declares, and the proposal is widened first.
