---
id: '0184'
title: A host view documents each export as a library does, with the author's JSDoc and a sentence only where the export behaves unlike the default
status: draft
rules: []
surface:
  - 64
exports: []
exports-removed: []
codes: []
examples: []
names: []
downstream:
  - repo: typeshade.github.io
    what: The page that copies the host-view paragraph and listings of surface §64 (English and Korean) shows the shorter comments and the one header line, and drops the paragraph that describes the compiler's sentence. Not searched yet. `compiler-changes.md` records 0184 when the pin moves.
  - repo: vscode-typeshade
    what: The skill's host reference (`references/host.md`) where it quotes a host view, and any fixture that pins a view's text, lose the long sentence. The editor's hover over a kernel function shows the author's comment alone. Not searched yet. `compiler-changes.md` records 0184 when the pin moves.
  - repo: typenn
    what: Nothing must change by hand. Its generated views lose the long sentence on the next pin. Not searched yet. If a test pins a generated comment, that test follows.
  - repo: typecv
    what: The same as typenn. Not searched yet.
---

<!-- doc-refs: skip-file — a draft proposal names tests and text its implementation adds -->

**Document control**

| Field                         | Record                                                                                                                                                                                                                                                                                                                                                                                                         |
| ----------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Identity and status           | Change proposal `0184`, `status: draft`. The front matter is the lifecycle authority.                                                                                                                                                                                                                                                                                                                          |
| Date and attribution          | Drafted 2026-12-14 UTC by a Claude agent for the orchestrating session. The date records authorship. It is not an approval date. The design is the owner's decision of 2026-12-14 (see "Owner's decisions"). The agent verified every file and line fact on `main` at the baseline below.                                                                                                                      |
| Applicability / Effectivity   | The host view writer (`src/compiler/ts/host-view.ts`, `src/compiler/ts/host-docs.ts`, `src/compiler/ts/host-face/made.ts`, `src/compiler/ts/host-face-shared.ts`), the bake script `scripts/bake-common-modules.ts`, the baked views `src/algorithms/view.ts` and `src/random/view.ts`, and the author docs of `src/algorithms/*.shade.ts` and `src/random/*.shade.ts`. No release version is assigned (OD-6). |
| Review baseline               | `main` at `35bd524fb316edd20748a11ec64401f2e2ba02a3`.                                                                                                                                                                                                                                                                                                                                                          |
| Review and revision authority | No pull request is assigned yet. Git records the revisions of this file. The review and the merge of its pull request with `status: accepted` record the decision. This file does not name the hash of the commit that contains it.                                                                                                                                                                            |
| Amends                        | Change `0108` (`status: implemented`). It supersedes the statements of 0108 listed in "What changes", part 7. 0108 keeps its other statements: the author's JSDoc is in the view, verbatim, in source order, on every export it lists.                                                                                                                                                                         |

## What changes

This proposal changes the comments that a generated host view carries. It adds no construct to a
`"use typeshade"` file, no name, no rule and no diagnostic code. It changes no type that a view
declares. It does not implement anything.

### The problem

A generated host view (`tshc sync` output, and the baked `src/algorithms/view.ts` and
`src/random/view.ts`) writes a long paragraph above each kernel export. `src/compiler/ts/host-view.ts`
(the `kernel` case of `viewText`, with `where`, `counted`, `pushes`, `callForms`, `returns`,
`shown.note` and `gapSentence`) composes it. Change 0108 made the view carry the author's JSDoc
followed by the compiler's sentence, and change 0138 added sentences to it.

Four facts, measured on the baseline:

1. The paragraph is the same on every kernel export. `src/algorithms/view.ts` (47,002 bytes)
   holds `A kernel function (Rule 8.22).` 41 times. `src/random/view.ts` holds it 2 times.
2. The paragraph names a rule, a change, an amendment and a question: `(Rule 8.22)`,
   `(Rule 8.21)`, `(change 0138, R2)`, `(Amendment A11, Q7)`, `(Amendment A10, Q-C; Amendment A12,
decision 4)`. A user of the library cannot read these. They are the names of this repository's
   own records.
3. The paragraph says what the overload types already show, and it says things that are untrue
   for the export. A reduction that returns a value (`sum`, `maxAll`, `minAll`) carries
   `writes back each array it writes`, and it writes none.
4. A baked view has two header lines that disagree. `scripts/bake-common-modules.ts:51` writes
   `// Generated by scripts/bake-common-modules.ts ... run \`bun scripts/bake-common-modules.ts\`.`
`src/compiler/ts/host-face-shared.ts:54`writes`// Generated by typeshade from index.shade.ts. Do not edit; \`tshc sync\` rewrites it.`The
second line is false for a baked file:`tshc sync` does not rewrite it.

Two more facts about the text around the compiler's sentence:

5. A continuation line of a multi-line author block is copied with `* ` (two spaces) from the
   source, where the author aligned it under the first line.
6. The author docs of `src/algorithms/*.shade.ts` and `src/random/*.shade.ts` carry text for the
   maintainer. Examples: `(Rule 7.2)` in `reduce.shade.ts`, `The host face exports it as \`abs\``in`maps.shade.ts`, `(TypeNN's formula)`in`maps.shade.ts`.

### The design

Seven parts. The owner chose this design on 2026-12-14 (see "Owner's decisions").

1. **The default comment is the author's JSDoc.** A view documents an export as
   `lib.dom.d.ts` documents a member: with the words of its author and nothing else. An export
   with no JSDoc and no exception (part 2) has no comment.
2. **The compiler adds a sentence only where the export behaves unlike the default.** The
   sentence says what an author must know and the types do not show. It is plain words, one fact
   for each sentence, and it follows the author's text after one empty comment line, as 0108
   decided. The table in "The sentences, one by one" lists each existing sentence with its
   disposition.
3. **No generated comment names a Rule, a change, an Amendment or a question.** A reason that the
   compiler writes (the reason of a `never` export, the reason that a kernel runs on the CPU
   only) loses its parenthesis of references too.
4. **A baked view has one header line.** A view that `tshc sync` writes keeps
   `// Generated by typeshade from <stem>. Do not edit; \`tshc sync\` rewrites it.` A baked view
(`src/algorithms/view.ts`, `src/random/view.ts`) has the line of the bake script alone, in place
   of the compiler's line, and the line names the command that rewrites it.
5. **A continuation line of the author's block is normalized to `*`.** The writer removes the
   leading `*` and the indent common to the continuation lines, and writes `*` before the rest.
   A line that is indented deeper than the others keeps the difference.
6. **The author docs of the common modules are rewritten for a user.** The docs of
   `src/algorithms/*.shade.ts` and `src/random/*.shade.ts` carry no rule number, no `The host face
exports it as ...` and no `(TypeNN's formula)`. The file-header `//` comments of those files are
   not copied to a view and may keep the maintainer's references. They are outside this change, and
   `scripts/comment-policy.test.ts` already governs them.
7. **What this supersedes in change 0108.**
   - Item 2, "The compiler's sentence follows the author's... An export with no JSDoc in the
     source keeps today's block." The sentence follows the author's text only where part 2 keeps
     it. An export with no JSDoc and no exception has no block.
   - Item 3, the queue sentence. A kernel function's and a `@compute` entry's sentence no longer
     says how a queued call is awaited. The overload that returns `void` shows it. Surface §65 and
     Rule 11.8 state it.
   - The statement of the "Before" part that the compiler writes `a sentence of its own for a
@compute entry, a kernel function and a full-screen @fragment entry`. The compiler writes a
     sentence for these exports only where part 2 keeps one.
   - The §64 listing of `terrain.shade.ts` in 0108 that ends with the long fragment sentence.
     The listing changes as "The documents" below says.
   - The `tshc sync --check` consequence stays: an edit to a comment alone makes a view stale.

### The sentences, one by one

Each row names one compiler-written sentence of `src/compiler/ts/host-view.ts` and the files it
calls. The disposition is "dropped" (the default behaviour, which the overload types show), "kept"
(an exception, rewritten in plain words) or "reduced" (its exception stays and the rest goes).

| #   | Sentence today (where)                                                                                                                                                                                           | Disposition | After                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| --- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1   | `A kernel function (Rule 8.22).` (`kernel` case)                                                                                                                                                                 | dropped     | Nothing. The export is a function, and the author's comment names what it does.                                                                                                                                                                                                                                                                                                                                                               |
| 2   | `where`, loops case: `Each of its loops runs on the GPU, one invocation per iteration, where there is WebGPU, and on the CPU otherwise.`                                                                         | dropped     | Nothing. This is the default of a kernel function.                                                                                                                                                                                                                                                                                                                                                                                            |
| 3   | `where`, no-loop case: `Its stores run on the GPU in one invocation where there is WebGPU, and on the CPU otherwise.` (`host-kernel-finish.test.ts:149` pins it)                                                 | dropped     | Nothing. The same default.                                                                                                                                                                                                                                                                                                                                                                                                                    |
| 4   | `where`, CPU-only case: `It runs on the CPU: <noGpu reason>.`                                                                                                                                                    | kept        | `It runs on the CPU only: <reason>.` The reason loses any Rule, change or Amendment reference.                                                                                                                                                                                                                                                                                                                                                |
| 5   | `counted`: `A loop whose trip count it reads from an array runs from a count the GPU computes ... its writes past an array's end are dropped (Rule 8.21).`                                                       | kept        | `A loop whose trip count comes from an array runs from a count that the GPU computes. A write past the end of an array is dropped.`                                                                                                                                                                                                                                                                                                           |
| 6   | `pushes`: `An array it pushes onto may come as { array, length, offset? }: its pushes start at the length ... (Rule 8.23).`                                                                                      | kept        | `An array that the function pushes onto may be passed as { array, length, offset? }. The pushes start at the length that the Buffer<u32> holds at offset, and the call leaves the new length there.`                                                                                                                                                                                                                                          |
| 7   | `callForms`: `Called with plain data, the call is awaited and writes back each array it writes (Rule 8.21).`                                                                                                     | dropped     | Nothing. The `Promise` return type of the plain overload shows it, and §64 states it.                                                                                                                                                                                                                                                                                                                                                         |
| 8   | `callForms`: `Called on a resource ... it does not block ... its error is thrown at the next read() or call ... (change 0138, R2).`                                                                              | dropped     | Nothing. The overload that returns `void` shows it. Surface §65 and §71 state the queue.                                                                                                                                                                                                                                                                                                                                                      |
| 9   | `callForms`: `A call on a resource that writes a plain array waits, fills it, and gives its result as plain data (Amendment A11, Q7).`                                                                           | dropped     | Nothing. The third overload returns a `Promise`.                                                                                                                                                                                                                                                                                                                                                                                              |
| 10  | `returns`, with a Buffer result: `Called on a resource, it returns its result at once as Buffers: one element for a number ... (Amendment A10, Q-C; Amendment A12, decision 4).`                                 | dropped     | Nothing. The return type of the resource overload shows the `Buffer` forms. §64 states the element counts.                                                                                                                                                                                                                                                                                                                                    |
| 11  | `returns`, with no Buffer form: `Its result is <type>, which no Buffer holds, so a call on a resource that does not wait is refused.`                                                                            | kept        | `A call on a resource that does not wait is refused: its result, <type>, is not held by a Buffer.`                                                                                                                                                                                                                                                                                                                                            |
| 12  | `shown.note` (`host-face/made.ts`, the array that a kernel makes): `It makes the array it returns, "<shown>", a new <type> whose length its arguments give, and the caller owns it; ... (Rules 8.21 and 8.23).`  | reduced     | `The caller owns the array it returns.` On a resource: `A call returns a new Buffer, which the caller disposes. A length of 0 throws a RangeError.` Where no Buffer exists: `A call on a resource is not supported yet.` `A call inside fuse() is not supported yet.` is kept in both cases. The `"<shown>"` echo of the source and the length rule that the overloads show go.                                                               |
| 13  | `gapSentence` (`host-view/optional-params.ts`, `GAP_SENTENCE`): `"<name>" has a default that reads a binding or calls a function, which a host call does not fill yet; pass it.`                                 | kept        | Unchanged. It is plain words, names no rule, and says what an author must do. It applies to a plain function export and to a kernel.                                                                                                                                                                                                                                                                                                          |
| 14  | `@compute` entry: `An @compute([x, y, z]) entry: workgroups counts workgroups, dispatched as written, or is { indirect, offset? } ... (change 0075) ... (Rules 8.24 and 11.8).` plus `callForms`                 | dropped     | Nothing. The `WORKGROUPS` type shows the count and the `indirect` form, and the `options` type shows `constants`. The call forms are rows 7 to 9.                                                                                                                                                                                                                                                                                             |
| 15  | Fragment entry: `A full-screen @fragment entry: draws one frame into target, filling its width by height, on WebGPU, then WebGL2, then the CPU. The first draw into a canvas decides its tier. ... (Rule 8.24).` | reduced     | `Draws one frame into target. The first draw into a canvas decides its tier: WebGPU, then WebGL2, then the CPU. The promise resolves when the frame is submitted; nothing is read back.`                                                                                                                                                                                                                                                      |
| 16  | Module resource: `A binding of the module, a host resource (Rule 6.1, change 0138): set its fields with set and read them with get; each set writes only what changed ...`                                       | reduced     | The first sentences go: `set`, `get` and `dispose` are in the type. The two exceptions stay in plain words. `No dispose(): it lives as long as the module.` For an array with no size: `The shader gives no size, so the host sets the length: call resize(n) or set(data) before at or read, or they throw a TypeError.` For a sized array: `An entry call takes a plain array of its elements, and refuses this resource with a TypeError.` |
| 17  | Shape: `A type with no host value (Rule 8.21): <reason>.` (`host-face.test.ts:765`, `:1100`; `host-class.test.ts:428`)                                                                                           | kept        | `A type with no host value: <reason>.` The reference goes.                                                                                                                                                                                                                                                                                                                                                                                    |
| 18  | `never` export: `Not callable from host code (Rule 8.20): <reason>.` (`notCallable`; the reasons of `host-face-shared.ts` carry `(Rule 8.24)`, `(Rule 11.7)`, `(change 0142, stage 2)`)                          | kept        | `Not callable from host code: <reason>.` Each reason loses its parenthesis of references. The reason still says what to write instead.                                                                                                                                                                                                                                                                                                        |
| 19  | Class member declared `never` (0109), written by `classView`: the same sentence as row 18                                                                                                                        | kept        | The same as row 18.                                                                                                                                                                                                                                                                                                                                                                                                                           |
| 20  | The comment on `declare const program` (the manifest): `The compiled program, its manifest ... which the program runtime loads (Rule 11.10).`                                                                    | reduced     | `The compiled program: its shader text and the binding layout of each entry, which the program runtime loads.` The reference goes.                                                                                                                                                                                                                                                                                                            |

The implementation checks the list against the code: it greps `host-view.ts`, `host-view/`,
`host-face/` and `host-face-shared.ts` for every string that reaches a view comment, and it adds a
test that no generated comment matches `/\b(Rule|Amendment|change) ?\d|\bR\d|\bQ-?\w\b/`.

### One example, before and after

The `copy` and `sum` exports of `src/algorithms/view.ts`, before (the text on the baseline):

```ts
// Generated by scripts/bake-common-modules.ts from src/algorithms/index.shade.ts. Do not edit; run `bun scripts/bake-common-modules.ts`.
// Generated by typeshade from index.shade.ts. Do not edit; `tshc sync` rewrites it.
...
/** `out[i] = x[i]`.
 *
 * A kernel function (Rule 8.22). Each of its loops runs on the GPU, one invocation per iteration, where there is WebGPU, and on the CPU otherwise. Called with plain data, the call is awaited and writes back each array it writes (Rule 8.21). Called on a resource (a Buffer, a Uniform, or a binding the module exports), it does not block: the runtime submits it when the current microtask checkpoint ends or at the next read() or call, each call sees the values of its own call, and its error is thrown at the next read() or call with the line of the call (change 0138, R2). A call on a resource that writes a plain array waits, fills it, and gives its result as plain data (Amendment A11, Q7).
 */
export declare function copy(out: Float32Array, x: Float32Array): Promise<void>;
...
/** The sum of `x`, folded in the tree order (Rule 7.2).
 *
 * A kernel function (Rule 8.22). Each of its loops runs on the GPU ... (Amendment A11, Q7). Called on a resource, it returns its result at once as Buffers: one element for a number, a vector, a bool, a key or a matrix, N for an array<T, N>, and for a struct or a Record an object of them by field; another call takes each as an argument, and read() gives its values (Amendment A10, Q-C; Amendment A12, decision 4).
 */
export declare function sum(x: Float32Array): Promise<f32>;
```

After:

```ts
// Generated by scripts/bake-common-modules.ts from src/algorithms/index.shade.ts. Do not edit; run `bun scripts/bake-common-modules.ts`.
...
/** `out[i] = x[i]`. */
export declare function copy(out: Float32Array, x: Float32Array): Promise<void>;
...
/** The sum of `x`, folded in a fixed tree order. */
export declare function sum(x: Float32Array): Promise<f32>;
```

An export that is an exception keeps one plain sentence. This is an illustrative kernel, not one
of the baked modules, whose loop reads its trip count from an array (row 5), after the change:

```ts
/** Writes `out[i]` for each element of `counts`.
 *
 * A loop whose trip count comes from an array runs from a count that the GPU computes. A write past the end of an array is dropped.
 */
```

The editor's hover over `copy` shows `out[i] = x[i].` and nothing else. The hover over `sum`
shows one sentence, and its signature shows the `Buffer` overload that the long text described.

## Why

The owner said on 2026-12-14: "실제 필요한 제대로된 주석이 만들어지는게 아니고, 보면 불필요한게
써져있어요. 실제 사용자가 보는 주석은 이런걸 원하지 않아요. dom.lib.d.ts 같은걸 보면 바로
이해될거에요". In English: the comments that are generated are not the ones that are needed; they
carry text that is not needed; the comment a user sees should not be like this; look at
`lib.dom.d.ts` and it is clear.

A user reads a hover in an editor. A hover over `Document.createElement` in `lib.dom.d.ts` shows
the sentence of the author and a link. It does not repeat that a call returns a value. Each
kernel export of this repository's views repeats a paragraph that the types already say, with
references to records that no user holds.

Options that the agent weighed, with their cost:

- **Keep the paragraph and shorten it.** The paragraph still repeats on 43 exports, and a rule
  number stays unreadable. Rejected by the owner's words.
- **Put the contract in one place, such as a file header comment.** A hover over an export does
  not show a file header. The sentence has to stand on the export that needs it.
- **Chosen: the author's words by default, one sentence where the export is unlike the default.**
  The owner answered "네" to this recommendation on 2026-12-14.

Cost of the choice. A reader no longer meets, in the hover, the call forms of §64 and §65. The
overload types show each form, and the surface sections state the behaviour. A call-form fact
that a type cannot show is an exception sentence, and the table above keeps each one (rows 4 to 6,
11 and 12).

Assumption. The overload types of a kernel function show the call forms without a sentence: the
plain overload returns a `Promise`, the resource overload returns `void` or a `Buffer`, and the
third overload returns a `Promise` for a call that waits. The implementation checks this with a
test that reads each form from the type (rows 7 to 10).

## Owner's decisions

The proposal rests on these entries of `docs/owner-decisions.md`:

- **OD-3** (the compiler's work is not pushed onto the author): the author writes the comment
  that says what the function does. The compiler writes a sentence only for a fact that the author
  cannot state and the type cannot show.
- **OD-4** (show the owner what changes before the owner decides): "One example, before and
  after" is the comparison. The proposal merges as OD-14, change 4 says, once the owner answers
  its questions.
- **OD-14** (what stays with the owner): the proposal adds no name and no construct. It changes
  what a comment says. The owner chose the design in the conversation, so the choice of meaning is
  answered.

The proposal reverses no entry. The agent read each of OD-1 to OD-19. OD-13 (a form with no
meaning is refused with its reason, and nothing is dropped with no word) concerns what the
compiler reads and refuses. The reasons of the `never` exports and of a CPU-only kernel stay (rows 4
and 18). No behaviour changes, and each dropped sentence is a fact that a type or a surface section
states.

The owner's decision of 2026-12-14, in the owner's words and in English:

1. "네" to the recommendation. The owner chose that a view's doc comment of an export is the
   author's JSDoc only, by default, as `lib.dom.d.ts` documents a member.
2. The compiler adds a sentence only where the export behaves unlike the default. The sentence
   says what an author must know. Four cases are named: a kernel that runs on the CPU only, with
   its reason; a result that no Buffer holds, so a call on a resource is refused; a pushed
   array's `{ array, length, offset? }` form; a device-counted loop that drops writes past the end.
   The agent enumerated the other existing sentences in the table and chose "kept" or "dropped" for
   each. The owner reads that table at the review.
3. No generated comment names a Rule, a change, an Amendment or a question number.
4. A baked view has one header line.
5. Continuation lines are normalized to `*`.
6. The author docs of the common modules are rewritten for a user.

## Why the compiler cannot do it

Not applicable: the proposal adds no author-facing name, no rule, no diagnostic code and no
surface form. It removes generated text and rewrites author docs.

## What it touches

- **rules: none.** Rule 8.20 (what a host can call), Rule 8.21 (host values), Rule 8.22 (kernel
  functions), Rule 8.24 (entries) and Rule 11.8 do not change. `docs/language-design.md` line 1117
  and `reqs/rules/RULE-0821.md` line 155 state the call forms of a kernel function in the language
  rule. They do not quote the generated sentence, so they need no edit. The implementation
  confirms this with `bun run docs:impact`.
- **surface: 64.** `docs/use-typeshade-surface.md` §64 holds four texts that change:
  the listing of `terrain.shade.ts` with its fragment sentence (about line 8706 to 8712), the
  paragraph `**The author's comments** (change 0108)` that says the sentence "stands at the end of
  the last block", the paragraph that starts `The sentence of a kernel function and of a @compute
entry also says how a call is made`, and the examples of a hover. `reqs/surface/SURF-064.md`
  follows by `bun run reqs:sync`.
- **exports, exports-removed, codes, examples, names: none.** `hostFace`, `viewText` and
  `commentLines` keep their signatures. No diagnostic is added. The text of a
  generated comment is not a diagnostic (Rule 12.5 does not apply to it).

**Implementation, expected.**

- `src/compiler/ts/host-view.ts`: the `kernel`, `compute`, `fragment`, `resource`, `shape` and
  `never` cases write the sentences of the table. The `callForms` constant, `WORKGROUPS` text and
  `returns` first branch go. The default export comment loses its reference.
- `src/compiler/ts/host-docs.ts`: `commentLines` writes the sentence only when it is given, and
  normalizes the continuation lines (part 5).
- `src/compiler/ts/host-face/made.ts`: `onResourceNote` and `madeView`'s `note` follow row 12.
- `src/compiler/ts/host-face-shared.ts`: `header` and the reasons of `never` exports follow parts
  3 and 4. The reasons are also the words that the call layer may throw. The implementation reads
  each use with `trace_path` before it edits a reason.
- `scripts/bake-common-modules.ts`: `HEADER` replaces the compiler's line.
- `src/algorithms/*.shade.ts`, `src/random/*.shade.ts`: the author docs of part 6.

**Tests that pin the old text** (found by search on the baseline, to be updated in the
implementing pull request, each with both halves where an author can write the program, as
`CLAUDE.md` requires):

- `src/compiler/ts/host-face.test.ts`: the `describe` at line 462 (change 0108) with its `KERNEL`,
  `compute`, `RETURNS` and `FRAGMENT` constants (lines 464 to 470), the lines 400, 472, 747, 765,
  1100, 1187 and 2225.
- `src/compiler/ts/host-kernel-finish.test.ts` line 149 (the `where` sentence of a stores-only
  kernel).
- `src/compiler/ts/host-class.test.ts` lines 357 to 428 (the `Not callable` and `A type with no
host value` sentences).
- `src/compiler/ts/host-entry.test.ts` line 160 (the `@compute` sentence),
  `host-kernel-jagged.test.ts` line 50, `host-kernel-range.test.ts` and `host-kernel-push.test.ts`
  (the `pushes` and range sentences).
- `src/core/host-kernel-gap-result-invariants.test.ts` and
  `src/core/testing/random-kernel-differential.test.ts`: the search found the phrase; the
  implementation reads each to see whether it pins a generated comment or only quotes the rule.
- `src/compiler/ts/host-face-contracts.ts`, `src/core/ir/kernels.ts`, `src/core/host-kernel.ts`,
  `src/debug/session.ts` and `src/core/testing/random-ir.ts` quote `A kernel function (Rule 8.22)`
  in comments of the source. They are not generated text and do not change here.

New tests: one that no generated comment of any export kind matches the reference pattern of the
table's note; one that the baked views carry one header line; one that a continuation line is
written as `*`; one that the overloads of a kernel function show each call form (the assumption
above). Each reads the compiler's view and the language service's hover (Rule 12.7).

**Commands the implementation reruns.**

- `bun scripts/bake-common-modules.ts` (rewrites `src/algorithms/view.ts`, `src/random/view.ts`,
  and the faces), and a check that `git diff` shows no change after a second run.
- `tshc sync --check` over the views of `examples/` and `journeys/`.
- `bun run bake:goldens` only if a golden holds a view comment. The search of the baseline found
  none under `examples/` or `journeys/`.
- `bun run bake:comment-baseline` if a comment line of `src/` changes. `bun run bake:api-surface`
  is not needed: no export changes.
- `bun run docs:impact`, `bun run docs:refs`, `bun run reqs:sync` and
  `python scripts/doorstop-check.py -C`. A changed item needs `doorstop review <ID>` and
  `doorstop clear <ID>` after the agent reads it (`CLAUDE.md`).
- `bun run build` (it type-checks), `bun run lint`, `bun run format:check`, and the unit
  tests of the files above. `bun run gate:journeys` after `build`.
- `bun scripts/bundle-boundary.ts`. The change removes strings from the compiler bundle and adds
  none that a page loads, so a bundle number is expected to fall or stay.

### Draft impact estimate

Known impacts: eight source files of the compiler, one bake script, two baked views (the larger
loses most of its 47,002 bytes of comments), the author docs of eight shader files, one surface
section, about eight test files. Estimated work: one implementing pull request. The basis is the
count of files above. Duration and cost: unknown, no basis for an estimate. Risk: a reason string
of a `never` export is also a runtime message in some call path. The implementation finds each use
before it changes a reason. Decisions to resolve before acceptance: the owner reads the table of
"The sentences, one by one" and answers whether each "kept" row is right, and in particular rows
12, 15, 16 and 20, which go beyond the four cases that the owner named.

### Independent review record

This record does not yet apply. An agent or a person that did not write this proposal reviews it
against `changes/README.md` (Independent review) before the owner decides.

### Approval and plan record

This record does not yet apply. Acceptance will require the evidence in `changes/TEMPLATE.md`:
the actual decision and the merge reference of the pull request with `status: accepted`.

### Configuration and validation record

This record does not yet apply. Delivery will require the accepted revision, the implementing
commits, the commands above with their results, and the deviations. Functional validation (the
tests and gates) and the document audit (the surface section, the author docs, `docs:impact`,
`docs:refs`, Doorstop) are separate records.

## What it owes downstream

- **typeshade.github.io.** The page that copies the §64 paragraph and listings (English and
  Korean) shows the shorter text and the one header line. A search for `A kernel function (Rule`,
  `Generated by typeshade from` and `stands at the end of the last block` finds each place. Not
  searched yet. Pending until the pin moves.
- **vscode-typeshade.** `references/host.md` and a fixture that pins a view's text. The skill
  must not tell a user to look for the long sentence. Not searched yet.
- **typenn, typecv.** Their views lose the paragraph on the next pin. A test that pins a generated
  comment follows. Not searched yet.
- **radiance, typeaudio.** Not listed in the front matter because neither holds a view comment as
  far as this draft knows. Not searched yet. The review confirms.

Each repository records `0184` in its `compiler-changes.md` when its pin moves
(`scripts/downstream-impact.ts`). The actual changes are tracked after the compiler
implementation, not here.
