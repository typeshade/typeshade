---
id: '0184'
title: A host view documents each export as a library does, with the author's JSDoc and a sentence only where the export behaves unlike the default
status: implemented
rules:
  - '8.21'
surface:
  - 64
  - 65
  - 71
  - 76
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

<!-- doc-refs: skip-file — the proposal names tests and text that its implementation adds -->

**Document control**

| Field                         | Record                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| ----------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Identity and status           | Change proposal `0184`, `status: implemented`. The front matter is the lifecycle authority.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| Date and attribution          | Drafted 2026-12-14 UTC by a Claude agent for the orchestrating session. Reviewed and revised on the same date (see "Independent review record"). The owner decided the design, and answered the questions, on 2026-12-14 in the conversation (see "Owner's decisions"). The agent verified every file and line fact on `main` at the baseline below, and the revision re-verified them on `581188b`.                                                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| Applicability / Effectivity   | The host view writer (`src/compiler/ts/host-view.ts`, `src/compiler/ts/host-docs.ts`, `src/compiler/ts/host-face/made.ts`, `src/compiler/ts/host-face-shared.ts`), the bake script `scripts/bake-common-modules.ts`, the baked views `src/algorithms/view.ts` and `src/random/view.ts`, the face files `src/algorithms/face.ts` and `src/random/face.ts` (their header lines), `src/compiler/ts/host-module.ts`, `src/compiler/ts/host-types.ts`, `src/compiler/ts/host-face.ts`, `src/compiler/ts/host-face/entry-bindings.ts`, `src/compiler/ts/host-face/entry-tier.ts`, `src/core/passes/kernel-lower.ts` and `src/core/passes/kernel-lower/collections.ts` (the reasons), and the author docs of `src/algorithms/*.shade.ts`, `src/random/*.shade.ts`, `src/algorithms/index.ts`, `src/random/index.ts` and `src/random/generator.ts`. No release version is assigned (OD-6). |
| Review baseline               | `main` at `35bd524fb316edd20748a11ec64401f2e2ba02a3`.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| Review and revision authority | Pull request #2244 holds this proposal. Git records the revisions of this file. The merge of PR #2244 with `status: accepted` records the agreement. This file does not name the hash of the commit that contains it.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| Amends                        | Change `0108` (`status: implemented`). It supersedes the statements of 0108 listed in "What changes", part 7. 0108 keeps its other statements: the author's JSDoc is in the view, verbatim, in source order, on every export it lists. It also supersedes the Group 2 rows of accepted change `0146` that edit the sentence of row 2 of the table below (`changes/0146-webgl2-tier-surface-text.md`, lines 417 to 420: `src/algorithms/view.ts`, `src/random/view.ts` and the origin `src/compiler/ts/host-view.ts:735` and `:736`). Row 2 drops that sentence, so the edit that 0146 asked for has no text left to apply to.                                                                                                                                                                                                                                                      |

## What changes

This proposal changes the comments that a generated host view carries. It adds no construct to a
`"use typeshade"` file, no name, no rule and no diagnostic code. It changes no type that a view
declares. Part 6, the TSDoc of the common modules, was delivered before the proposal was accepted (see
"Deviations"). The implementing pull request delivers parts 1 to 5 and 7.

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
3. The paragraph says what the overload types already show, and it says things that tell the
   reader nothing useful for the export. A reduction that returns a value (`sum`, `maxAll`,
   `minAll`) carries `writes back each array it writes`, and it writes none, so the clause is
   vacuous.
4. A baked view has two header lines that disagree. `scripts/bake-common-modules.ts:51` writes
   the bake line: `Generated by scripts/bake-common-modules.ts from <source>. Do not edit; run
"bun scripts/bake-common-modules.ts".` The `header` function of
   `src/compiler/ts/host-face-shared.ts:54` writes the compiler line: `Generated by typeshade
from index.shade.ts. Do not edit; "tshc sync" rewrites it.` `src/compiler/ts/host-view.ts:655`
   and `src/compiler/ts/host-module.ts:52` call it. The compiler line is false for a baked file:
   `tshc sync` does not rewrite it. The two lines stand in `src/algorithms/view.ts:1-2`,
   `src/random/view.ts`, `src/algorithms/face.ts:1-3` and `src/random/face.ts:1-3`.

Two more facts about the text around the compiler's sentence:

5. A continuation line of a multi-line author block is copied with `* ` (two spaces) from the
   source, where the author aligned it under the first line.
6. The author docs of the common modules carried text for the maintainer. Examples, on the
   baseline: `(Rule 7.2)` in `reduce.shade.ts`, "The host face exports it as `abs`" and
   "(TypeNN's formula)" in `maps.shade.ts`. Five shader files exist (`src/algorithms/index.shade.ts`,
   `maps`, `reduce`, `scan` and `src/random/index.shade.ts`). Four of them carry docs of
   exports (`maps`, `reduce`, `scan` and `src/random/index.shade.ts`).
   `src/algorithms/index.shade.ts` only re-exports.

### The design

Seven parts. The owner chose this design on 2026-12-14 (see "Owner's decisions").

1. **The default comment is the author's JSDoc.** A view documents an export as
   `lib.dom.d.ts` documents a member: with the words of its author and nothing else. An export
   with no JSDoc and no exception (part 2) has no comment.
2. **The compiler adds a sentence only where the export behaves unlike the default.** The
   sentence says what an author must know and the types do not show. It is plain words, one fact
   for each sentence, and it follows the author's summary. The writer inserts it after the summary
   paragraph and before the first block tag (`@param`, `@returns`, `@remarks`), after one empty
   comment line. When the author has no block tag, it follows the whole text. Today
   `withSentence` (`src/compiler/ts/host-docs.ts:179`) appends the sentence after the author's
   last block, so TypeScript reads it as a part of the last `@param`, `@returns` or `@remarks`
   and the hover shows it under that tag. The new place avoids this. The table in "The sentences, one by one" lists each existing sentence with its
   disposition.
3. **No generated comment names a Rule, a change, an Amendment, a question, an issue, a roadmap
   item, a proposal or a diagnostic code.** A reason that the compiler writes (the reason of a
   `never` export, the reason that a kernel runs on the CPU only) loses its references too. Today
   the reasons carry more than the references of the first draft: `(Rule 8.24)`, `(Rule 11.7)`,
   `(Rule 8.21)`, `(change 0142, stage 2)`, `#204, the rendering design, adds it`
   (`host-face-shared.ts:17,19`, `host-face/entry-bindings.ts:49`), `(TS8004)`
   (`host-face-shared.ts:42`), `no proposal adds it yet` (`host-face-shared.ts:23,25,39,40`),
   `roadmap item 15 adds it`, `(issue #1560)`, `(Rule 8.24)` and `(Rule 8.21)`
   (`src/compiler/ts/host-types.ts:10,12,15,64,75`), `(Rule 8.24)`
   (`host-face/entry-tier.ts:29,34,39`) and `(TS8070)` of a `noGpu` reason
   (`src/core/passes/kernel-lower.ts:94,120`, `src/core/passes/kernel-lower/collections.ts:184`).
   A clause such as `#204, the rendering design, adds it` or `no proposal adds it yet` goes whole,
   with its semicolon.
   **Choice about a diagnostic code.** The hover sentence drops a code such as `TS8070` and
   `TS8004`. Rule 12.5 requires the code in the text of a diagnostic. A hover sentence is no
   diagnostic. Where the same string is also a thrown runtime message or a diagnostic text, the
   message keeps its code and its text (see "Risk: a reason that is also a message").
4. **A baked view has one header line.** A view that `tshc sync` writes keeps
   `// Generated by typeshade from <stem>. Do not edit; \`tshc sync\` rewrites it.` A baked view
(`src/algorithms/view.ts`, `src/random/view.ts`) has the line of the bake script alone, in place
of the compiler's line, and the line names the command that rewrites it. The same holds for the
baked faces `src/algorithms/face.ts`and`src/random/face.ts`, whose line 3 is the compiler's
line (`host-module.ts:52`writes it through`header`). The bake script passes the line it
writes to `header`, or the writer drops the compiler's line for a baked file.
5. **A continuation line of the author's block is normalized to `*`.** The writer removes the
   leading `*` and the indent common to the continuation lines, and writes `*` before the rest.
   A line that is indented deeper than the others keeps the difference.
6. **The author docs of the common modules are rewritten for a user.** The docs of
   `src/algorithms/*.shade.ts` and `src/random/*.shade.ts` carry no rule number, no "The host face
   exports it as ..." and no "(TypeNN's formula)". Each export has one plain sentence, a `@param`
   line for each parameter, `@returns` where there is a value, and `@remarks` only for an edge
   case. The file-header `//` comments of those files are not copied to a view and may keep the
   maintainer's references. They are outside this change, and `scripts/comment-policy.test.ts`
   already governs them. **Delivered.** The owner asked for it (see "Deviations"), and commits
   `1743a69` and `581188b` of PR #2244 deliver it for `maps.shade.ts`, `reduce.shade.ts`,
   `scan.shade.ts`, `src/random/index.shade.ts`, the baked faces and views,
   `src/algorithms/index.ts`, `src/random/index.ts` and `src/random/generator.ts`.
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

| #   | Sentence today (where)                                                                                                                                                                                                                                                                                                                                     | Disposition | After                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| --- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1   | `A kernel function (Rule 8.22).` (`kernel` case)                                                                                                                                                                                                                                                                                                           | dropped     | Nothing. The export is a function, and the author's comment names what it does.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| 2   | `where`, loops case: `Each of its loops runs on the GPU, one invocation per iteration, where there is WebGPU, and on the CPU otherwise.`                                                                                                                                                                                                                   | dropped     | Nothing. This is the default of a kernel function.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| 3   | `where`, no-loop case: `Its stores run on the GPU in one invocation where there is WebGPU, and on the CPU otherwise.` (`host-kernel-finish.test.ts:149` pins it)                                                                                                                                                                                           | dropped     | Nothing. The same default.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| 4   | `where`, CPU-only case: `It runs on the CPU: <noGpu reason>.`                                                                                                                                                                                                                                                                                              | kept        | `It runs on the CPU only: <reason>.` The reason loses any Rule, change, Amendment or diagnostic-code reference (part 3). A `noGpu` reason such as `a loop of it runs on the CPU (TS8070)` becomes `a loop of it runs on the CPU`.                                                                                                                                                                                                                                                                                                                                                                           |
| 5   | `counted`: `A loop whose trip count it reads from an array runs from a count the GPU computes ... its writes past an array's end are dropped (Rule 8.21).`                                                                                                                                                                                                 | kept        | `A loop whose trip count comes from an array runs from a count that the GPU computes. A write past the end of an array is dropped.`                                                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| 6   | `pushes`: `An array it pushes onto may come as { array, length, offset? }: its pushes start at the length ... (Rule 8.23).`                                                                                                                                                                                                                                | kept        | `An array that the function pushes onto may be passed as { array, length, offset? }. The pushes start at the length that the Buffer<u32> holds at offset, and the call leaves the new length there.`                                                                                                                                                                                                                                                                                                                                                                                                        |
| 7   | `callForms`: `Called with plain data, the call is awaited and writes back each array it writes (Rule 8.21).`                                                                                                                                                                                                                                               | dropped     | Nothing. The `Promise` return type of the plain overload shows that the call is awaited. §64 and Rule 8.21 state the write-back. The hover no longer says that a call writes an array back in place: this is a cost (C-1).                                                                                                                                                                                                                                                                                                                                                                                  |
| 8   | `callForms`: `Called on a resource ... it does not block ... its error is thrown at the next read() or call ... (change 0138, R2).`                                                                                                                                                                                                                        | dropped     | Nothing. The overload that returns `void` shows that the call does not block. The error that is thrown later, at the next `read()` or call, is not shown: this is a cost (C-2). The owner confirmed this row. §64 states the queue and the deferred error (`docs/use-typeshade-surface.md`, lines 9187 to 9196), and Rule 11.8 states the order.                                                                                                                                                                                                                                                            |
| 9   | `callForms`: `A call on a resource that writes a plain array waits, fills it, and gives its result as plain data (Amendment A11, Q7).`                                                                                                                                                                                                                     | dropped     | Nothing. The third overload returns a `Promise`.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| 10  | `returns`, with a Buffer result: `Called on a resource, it returns its result at once as Buffers: one element for a number ... (Amendment A10, Q-C; Amendment A12, decision 4).`                                                                                                                                                                           | dropped     | Nothing. The return type of the resource overload shows the `Buffer` forms. §64 states the element counts.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| 11  | `returns`, with no Buffer form: `Its result is <type>, which no Buffer holds, so a call on a resource that does not wait is refused.`                                                                                                                                                                                                                      | kept        | `A call on a resource that does not wait is refused: its result, <type>, is not held by a Buffer.`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| 12  | `shown.note` (`host-face/made.ts`, the array that a kernel makes): `It makes the array it returns, "<shown>", a new <type> whose length its arguments give, and the caller owns it; ... (Rules 8.21 and 8.23).`                                                                                                                                            | reduced     | `The caller owns the array it returns.` On a resource: `A call returns a new Buffer, which the caller disposes. A length of 0 throws a RangeError.` Where no Buffer exists: `A call on a resource is not supported yet.` `A call inside fuse() is not supported yet.` is kept in both cases. The `"<shown>"` echo of the source goes. The length rule (`whose length its arguments give`) and the flat vector components (`a new <type> of the N components of each element, one after another`, `made.ts:239`) go too. The overloads do not show them: this is a cost (C-3). The owner confirmed this row. |
| 13  | `gapSentence` (`host-view/optional-params.ts`, `GAP_SENTENCE`): `"<name>" has a default that reads a binding or calls a function, which a host call does not fill yet; pass it.`                                                                                                                                                                           | kept        | Unchanged. It is plain words, names no rule, and says what an author must do. It applies to a plain function export and to a kernel.                                                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| 14  | `@compute` entry: `An @compute([x, y, z]) entry: workgroups counts workgroups, dispatched as written, or is { indirect, offset? } ... (change 0075) ... (Rules 8.24 and 11.8).` plus `callForms`                                                                                                                                                           | reduced     | One sentence stays: `The workgroup size is [x, y, z]; offset of { indirect, offset? } counts elements, not bytes.` The writer puts the entry's size in place of `[x, y, z]` (`e.entry.wg` of `host-view.ts:506`, for example `[64, 1, 1]`). Rule 8.24 (`docs/language-design.md:1183`) says that `offset` is an element of a `Buffer<u32>`. The rest goes: the `WORKGROUPS` type (`host-view.ts:384`) shows the count and the `indirect` form, the `options` type shows `constants`, and the call forms are rows 7 to 9. The owner chose "reduced" on 2026-12-14 ("추천대로").                              |
| 15  | Fragment entry: `A full-screen @fragment entry: draws one frame into target, filling its width by height, on WebGPU, then WebGL2, then the CPU. The first draw into a canvas decides its tier. ... (Rule 8.24).`                                                                                                                                           | reduced     | `Draws one frame into target. The first draw into a canvas decides its tier: WebGPU, then WebGL2, then the CPU. The promise resolves when the frame is submitted; nothing is read back.`                                                                                                                                                                                                                                                                                                                                                                                                                    |
| 16  | Module resource: `A binding of the module, a host resource (Rule 6.1, change 0138): set its fields with set and read them with get; each set writes only what changed ...`                                                                                                                                                                                 | reduced     | The first sentences go: `set`, `get` and `dispose` are in the type. The two exceptions stay in plain words. `No dispose(): it lives as long as the module.` For an array with no size: `The shader gives no size, so the host sets the length: call resize(n) or set(data) before at or read, or they throw a TypeError.` For a sized array: `An entry call takes a plain array of its elements, and refuses this resource with a TypeError.`                                                                                                                                                               |
| 17  | Shape: `A type with no host value (Rule 8.21): <reason>.` (`host-face.test.ts:765`, `:1100`; `host-class.test.ts:428`)                                                                                                                                                                                                                                     | kept        | `A type with no host value: <reason>.` The reference goes.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| 18  | `never` export: `Not callable from host code (Rule 8.20): <reason>.` (`notCallable`; the reasons of `host-face-shared.ts` carry `(Rule 8.24)`, `(Rule 11.7)`, `(change 0142, stage 2)`, `#204, the rendering design`, `(TS8004)` and `no proposal adds it yet`; the reasons of `host-types.ts` carry `roadmap item 15`, `(issue #1560)` and `(Rule 8.21)`) | kept        | `Not callable from host code: <reason>.` Each reason loses its parenthesis of references and each clause that names a proposal, an issue or a roadmap item (part 3). The reason still says what to write instead. Some reasons are also thrown messages: see "Risk: a reason that is also a message".                                                                                                                                                                                                                                                                                                       |
| 19  | Class member declared `never` (0109), written by `classView`: the same sentence as row 18                                                                                                                                                                                                                                                                  | kept        | The same as row 18.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| 20  | The comment on `declare const program` (the manifest): `The compiled program, its manifest ... which the program runtime loads (Rule 11.10).`                                                                                                                                                                                                              | reduced     | `The compiled program: its shader text and the binding layout of each entry, which the program runtime loads.` The reference goes.                                                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| 21  | `where`, CPU-only case with no reason: `It runs on the CPU: unknown.` (`host-view.ts:585`, `f.noGpu ?? 'unknown'`)                                                                                                                                                                                                                                         | reduced     | `It runs on the CPU only.` With no reason the colon and the word `unknown` carry no fact. The sentence still states the exception, which the author must know.                                                                                                                                                                                                                                                                                                                                                                                                                                              |

The implementation checks the list against the code: it greps the files that the pattern names for every string that reaches a view comment, and it adds a
test that no generated comment matches
`/\b(Rule|Amendment|change) ?\d|\bR\d|\bQ-?\w\b|#\d+|\bissue\b|roadmap item|\(TS\d{4}\)|\bproposal\b/`.
The search covers `host-view.ts`, `host-view/`, `host-face.ts`, `host-face/` (including
`entry-bindings.ts` and `entry-tier.ts`), `host-face-shared.ts`, `host-types.ts` and
`src/core/passes/kernel-lower*.ts` with `kernel-lower/`, since the reasons of `never` exports and of
`noGpu` come from there.

### Costs of the owner's decision

Each cost below is a fact that the hover no longer shows. The owner's decision accepts each one
(rows 8 and 12 by the owner's confirmation, row 7 by the default of part 1). The cost is recorded here. It is no reason to change the design. The last
column says where a user still finds the fact.

| #   | Fact that the hover loses                                                                                                                                                       | Row | Where the user still finds it                                                                                                                                   |
| --- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --- | --------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| C-1 | A call with plain data writes each array that the function writes back in place. The `Promise<void>` overload shows that the call is awaited. It does not show the write-back.  | 7   | Surface §64 (`docs/use-typeshade-surface.md`, section 64) and Rule 8.21 (`docs/language-design.md:1117`).                                                       |
| C-2 | A call on a resource does not block, and a failed call throws its error at the next `read()` or call, with the line of the call. The `void` overload shows only the first part. | 8   | Surface §64, the paragraph on a recorded call that fails (`docs/use-typeshade-surface.md`, lines 9187 to 9196), and Rule 11.8 (`docs/language-design.md:1541`). |
| C-3 | The length of the array that a kernel makes follows its arguments, and a made array of vectors is flat (`N` components of each element, one after another, `made.ts:239`).      | 12  | Rule 8.23 (`docs/language-design.md:1165` to `1171`) and surface §64.                                                                                           |

The first draft said that the overloads show the length rule of row 12. They do not. The
sentence of row 12 that stays says who owns the array and what a length of 0 does.

### Risk: a reason that is also a message

Some strings that reach a hover are also thrown messages. A message is not a generated comment,
and Rule 12.5 pins its text.

- `REASON.fallback` is the `noCpu` reason of an entry (`host-face.ts:218`), and the call layer
  can throw it.
- The `(Rule 8.24)` reasons of `host-face/entry-tier.ts:29,34,39` are thrown by a draw or a call
  that no tier can run.
- Tests pin the thrown text: `src/compiler/ts/host-draw.test.ts:157,169,488`,
  `src/compiler/ts/host-draw-invariants.test.ts:94,107`, `examples/gallery-hosts.test.ts:207`
  and `src/compiler/ts/host-override-calls.test.ts:182`.

Where a hover sentence and a thrown message share one string, the implementation splits them: the
hover sentence is the string without its references, and the thrown message keeps its text. This
change touches no error message. The implementation reads each use with `trace_path` before it
edits a reason, and it adds a test for each split that the thrown text is unchanged.

### One example, before and after

The `copy` and `sum` exports of `src/algorithms/view.ts`, before. This is the text at head
`581188b`: the author's TSDoc, which part 6 delivered, followed by the compiler's paragraph (cut
here with `...`; it is 41 copies of one text in the file):

```ts
// Generated by scripts/bake-common-modules.ts from src/algorithms/index.shade.ts. Do not edit; run `bun scripts/bake-common-modules.ts`.
// Generated by typeshade from index.shade.ts. Do not edit; `tshc sync` rewrites it.
...
/**
 * Copies `x` into `out`: `out[i] = x[i]`.
 *
 * @param out - Receives the results. Its length decides how many elements are computed, and it
 * needs no clearing first.
 * @param x - The values to copy, at least as long as `out`.
 *
 * A kernel function (Rule 8.22). Each of its loops runs on the GPU ... (Amendment A11, Q7).
 */
export declare function copy(out: Float32Array, x: Float32Array): Promise<void>;
...
/**
 * Adds up every element of `x`.
 *
 * @param x - The values to add. It must not be empty.
 * @returns The sum.
 * @remarks The elements are added in one fixed order, so the result is the same on the GPU and on
 * the CPU.
 *
 * A kernel function (Rule 8.22). Each of its loops runs on the GPU ... (Amendment A11, Q7).
 */
export declare function sum(x: Float32Array): Promise<f32>;
```

After:

```ts
// Generated by scripts/bake-common-modules.ts from src/algorithms/index.shade.ts. Do not edit; run `bun scripts/bake-common-modules.ts`.
...
/**
 * Copies `x` into `out`: `out[i] = x[i]`.
 *
 * @param out - Receives the results. Its length decides how many elements are computed, and it
 * needs no clearing first.
 * @param x - The values to copy, at least as long as `out`.
 */
export declare function copy(out: Float32Array, x: Float32Array): Promise<void>;
...
/**
 * Adds up every element of `x`.
 *
 * @param x - The values to add. It must not be empty.
 * @returns The sum.
 * @remarks The elements are added in one fixed order, so the result is the same on the GPU and on
 * the CPU.
 */
export declare function sum(x: Float32Array): Promise<f32>;
```

In the before text, the paragraph stands after the `@param` and `@remarks` lines. TypeScript
reads it as a part of the last tag: the hover over `x` of `copy` and the `@remarks` of `sum` show
the compiler's paragraph. In the after text it is gone.

An export that is an exception keeps one plain sentence. This is an illustrative kernel, not one
of the baked modules, whose loop reads its trip count from an array (row 5), after the change. The
sentence stands after the summary and before the first block tag:

```ts
/**
 * Writes `out[i]` for each element of `counts`.
 *
 * A loop whose trip count comes from an array runs from a count that the GPU computes. A write past the end of an array is dropped.
 *
 * @param out - Receives the results.
 * @param counts - The trip count of each element.
 */
```

The editor's hover over `copy` shows the summary and its two `@param` lines, and nothing from the
compiler. The hover over `sum` shows the summary, the `@returns` line and the `@remarks` line. The
`Buffer` overload of `sum` shows in its signature what the long text described.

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
11, 12, 14 and 21). Three facts are lost with no sentence: see "Costs of the owner's decision".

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
and 18). No behaviour changes. Each dropped sentence is a fact that a type or a surface section
states, except three facts that the hover loses (see "Costs of the owner's decision").

The owner's decisions of 2026-12-14, all in the conversation, in the owner's words and in English:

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
7. "네" to the design: the author's JSDoc by default, a sentence only where the export is unlike
   the default, no rule or change number, and one header line.
8. "네" that rows 12, 15, 16 and 20 of the table stand as written.
9. "추천대로" (as recommended) to change row 14 from "dropped" to "reduced". The recommendation
   keeps one sentence on a `@compute` export: "The workgroup size is `[x, y, z]`; `offset` of
   `{ indirect, offset? }` counts elements, not bytes." The writer puts the entry's size in place of
   `[x, y, z]`.
10. "shade.ts 파일에 tsdoc이나 제대로 달아줘" (put proper TSDoc on the `shade.ts` files). This
    delivered part 6 early in PR #2244, by commits `1743a69` and `581188b`. See "Deviations".

## Why the compiler cannot do it

Not applicable: the proposal adds no author-facing name, no rule, no diagnostic code and no
surface form. It removes generated text and rewrites author docs.

## What it touches

- **rules: 8.21.** Rule 8.21 (`docs/language-design.md`, line 1098 on) quotes two `never`
  reasons that carry `(Rule 8.21)`: line 1109 (`field R.w: an optional value, f32 | undefined, has
no host value yet (Rule 8.21)`) and line 1126. `reqs/rules/RULE-0821.md` repeats them (lines 147
  and 164). The reason loses its reference (part 3), so the quoted example text changes. The
  meaning of Rule 8.21 does not change. Rule 8.20, Rule 8.22, Rule 8.23, Rule 8.24 and Rule 11.8 do
  not change. `docs/language-design.md:1117` and `reqs/rules/RULE-0821.md` state the call forms
  of a kernel function in the language rule. They do not quote the generated sentence, so they need
  no further edit. The implementation confirms this with `bun run docs:impact`.
- **surface: 64, 65, 76.** `docs/use-typeshade-surface.md` §64 holds the texts that change: the
  listing of `terrain.shade.ts` with its fragment sentence (about line 8706 to 8712), the
  paragraph `**The author's comments** (change 0108)` that says the sentence "stands at the end of
  the last block", the paragraph that starts `The sentence of a kernel function and of a @compute
entry also says how a call is made`, the examples of a hover, and the `never` reason that it
  quotes with `(Rule 8.21)` (lines 8864 and 8866). §65 quotes the sentence of row 4 at line 9656
  (`It runs on the CPU: loop 1 reduces "s" ...`). §76 quotes a `never` reason with `(Rule 8.21)` at
  line 13014. `reqs/surface/SURF-064.md`, `SURF-065.md` and `SURF-076.md` follow by
  `bun run reqs:sync`.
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
- `src/compiler/ts/host-face-shared.ts`, `host-types.ts`, `host-face.ts`, `host-face/entry-bindings.ts`,
  `host-face/entry-tier.ts`, `src/core/passes/kernel-lower.ts` and
  `src/core/passes/kernel-lower/collections.ts`: the reasons follow part 3, and a reason that is
  also a thrown message keeps its message (see "Risk: a reason that is also a message").
- `scripts/bake-common-modules.ts`: `HEADER` replaces the compiler's line, for the views and the
  faces (part 4). `src/compiler/ts/host-module.ts` writes the face line.
- `src/compiler/ts/host-docs.ts`: `withSentence` puts the sentence before the first block tag
  (part 2).
- Part 6 is delivered: `src/algorithms/*.shade.ts`, `src/random/*.shade.ts`,
  `src/algorithms/index.ts`, `src/random/index.ts` and `src/random/generator.ts` (commits
  `1743a69` and `581188b`).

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
- Found by the review of 2026-12-14: `src/compiler/ts/host-kernel.test.ts` lines 116, 119 and 122;
  `src/compiler/ts/host-kernel-grown.test.ts` line 252; `src/fuse.test.ts` line 6977;
  `src/compiler/ts/host-draw.test.ts` line 137 (the `#204` reason);
  `src/compiler/ts/host-face-fallback.test.ts` line 17; `src/compiler/ts/optional-values.test.ts`
  lines 1159 to 1165. Other tests pin the `(TS8070)` reason in the hover:
  `src/compiler/ts/host-kernel-growing.test.ts`, `host-kernel-growing-open.test.ts`,
  `host-kernel-grown-elements.test.ts`, `kernel-loops.test.ts`, `src/core/passes/scatter-f32.test.ts`,
  `src/core/passes/kernel-lower-refusals.test.ts` and `src/core/fuse-group.test.ts`. The
  implementation reads each to see whether it pins a hover or a thrown message.
- Tests that pin a thrown message stay as they are (see "Risk: a reason that is also a message"):
  `host-draw.test.ts` lines 157, 169 and 488, `host-draw-invariants.test.ts` lines 94 and 107,
  `examples/gallery-hosts.test.ts` line 207 and `host-override-calls.test.ts` line 182.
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

### Impact estimate

Known impacts: about fourteen source files of the compiler and the passes (the first draft
counted eight), one bake script, two baked views and two baked faces (the larger view loses most
of its 47,002 bytes of comments), three surface sections, one rule (8.21, its quoted text only),
and about fifteen test files that change, with four more that pin thrown text and stay. Estimated
work: one implementing pull request. The basis is the count of files above, and the implementation
counts the test files again with the wider search of part 3. Duration and cost: unknown, no basis
for an estimate. Risk: a reason string is also a thrown message in some call path (see "Risk: a
reason that is also a message"). The owner answered the open decisions of the draft on
2026-12-14 (see "Owner's decisions", items 7 to 9).

### Independent review record

Two independent reviews ran on 2026-12-14 at head `1743a69`, by agents that did not write this
proposal.

1. A review of the proposal by an Opus model, against `changes/README.md` (Independent review).
2. A review of the TSDoc of part 6 by a Sonnet model.

Each finding below has its disposition. "Fixed" means that this revision changes the text, and
for the TSDoc findings that commit `581188b` changes the files.

| #   | Finding of the review of the proposal                                                                                                                                                                           | Disposition                                                                                                                                                                                                                                                                                                    |
| --- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1   | Reason strings carry more references than the draft named: `#204`, `(TS8004)`, `no proposal adds it yet`, `roadmap item 15`, `(issue #1560)`, `(Rule 8.21)`, `(TS8070)`, in more files than the draft searched. | Fixed. Part 3 lists each reference with its file and line. The search covers `host-types.ts`, `host-face.ts`, `host-face/`, and `kernel-lower*.ts`. The test pattern adds `#\d+`, `issue`, `roadmap item`, `(TS\d{4})` and `proposal`. Choice: a code leaves the hover sentence and stays in a thrown message. |
| 2   | Tests that pin the old text are missing from the list.                                                                                                                                                          | Fixed. "Tests that pin the old text" adds six named files and seven that pin `(TS8070)`. The estimate rises.                                                                                                                                                                                                   |
| 3   | A reason can also be a thrown message (`REASON.fallback`, the `(Rule 8.24)` reasons of `entry-tier.ts`), and tests pin it.                                                                                      | Fixed. "Risk: a reason that is also a message" says that the implementation splits the hover sentence from the thrown message, and the message keeps its text (Rule 12.5).                                                                                                                                     |
| 4   | Fact 3 says the paragraph says things that are untrue.                                                                                                                                                          | Fixed. The text says "tell the reader nothing useful", and the `writes back` clause is vacuous.                                                                                                                                                                                                                |
| 5   | `It runs on the CPU: unknown` appears when `noGpu` is undefined (`host-view.ts:585`).                                                                                                                           | Fixed. New row 21: reduced to `It runs on the CPU only.`                                                                                                                                                                                                                                                       |
| 6   | The two header lines are also in `src/algorithms/face.ts` and `src/random/face.ts`, and `host-module.ts:52` writes the compiler line.                                                                           | Fixed. Fact 4 and part 4 cover the faces and `host-module.ts`.                                                                                                                                                                                                                                                 |
| 7   | The count of shader files with docs is wrong.                                                                                                                                                                   | Fixed. Fact 6: four of five shader files carry docs.                                                                                                                                                                                                                                                           |
| 8   | Rows 7, 8 and 12 lose a fact with no record. Row 8 cites §65 and §71, and §64 holds the text. Row 12 says that the overloads show the length rule, and they do not.                                             | Fixed. "Costs of the owner's decision" records C-1 to C-3 with where the user finds each fact. Row 8 cites §64. Row 12 states the cost. The dispositions stay.                                                                                                                                                 |
| 9   | Row 14 drops the whole sentence of an entry.                                                                                                                                                                    | Fixed by the owner's decision: row 14 is reduced (Owner's decisions, item 9).                                                                                                                                                                                                                                  |
| 10  | Blocking: the front matter omits surface §65 and §76 and Rule 8.21, which quote text that changes.                                                                                                              | Fixed. Front matter: `rules: ['8.21']`, `surface: [64, 65, 76]`. "What it touches" says that Rule 8.21 changes its quoted example text only.                                                                                                                                                                   |
| 11  | Accepted change 0146 asks for an edit of the sentence that row 2 drops.                                                                                                                                         | Fixed. "Amends" records that 0184 supersedes the Group 2 rows of 0146 about that sentence.                                                                                                                                                                                                                     |
| 12  | `withSentence` appends the sentence after the author's last block tag, so TypeScript reads it as a part of that tag.                                                                                            | Fixed. Part 2 puts the sentence before the first block tag.                                                                                                                                                                                                                                                    |
| 13  | The example does not show the real TSDoc of `copy` and `sum` at the head.                                                                                                                                       | Fixed. "One example, before and after" shows the head text and the hover.                                                                                                                                                                                                                                      |
| 14  | Downstream repositories are not searched.                                                                                                                                                                       | Open. radiance, typeaudio, typenn, typecv, the site and the editor are not attached to the session. They stay "Not searched yet". The search is owed at pin time.                                                                                                                                              |

The review of the TSDoc found these faults, all fixed in commit `581188b`: an empty-array case,
the edge of the histogram, the cost of the sums, the "bit for bit" claim, the seed range, the
`inner >= 1` condition, the axis of `meanAxis`, the wording of `hash32`, and the TSDoc of the
generator. The same review verified `compact`, `argMax`, `round` and the other exports that it
checked as correct.

### Approval and plan record

The owner decided in the conversation on 2026-12-14. The decisions are listed in "Owner's
decisions", items 1 to 10, in the owner's words: "네" to the design, "네" that rows 12, 15, 16
and 20 stand as written, and "추천대로" for row 14 from "dropped" to "reduced". Evidence: PR #2244.
The merge of PR #2244 with `status: accepted` records the agreement. The proposal names no
approver, signature or schedule beyond this. Responsibilities and milestones: not assigned. The
implementation is one pull request that follows this revision. Resource estimates: see "Impact
estimate".

### Configuration and validation record

Part 6 was delivered in PR #2244. Parts 1 to 5 and 7 are delivered by the implementing pull
request, branch `claude/festive-hamilton-km58r8`, from `main` at `85cc0f3`. Functional validation
(the tests and gates) and the document audit (the surface sections, the author docs, `docs:impact`,
`docs:refs`, Doorstop) are separate records.

Functional validation, on the head of that branch (Bun and Node as `.bun-version` and `.node-version`
name them):

| Check                                                                                                                                                                                                                   | Result                                                                                                                                                                                                                                                                                                                                               |
| ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `bun run build` (`tsc --build --force`, `tsc -p tsconfig.tests.json`, `bun scripts/consumer-gate.ts`)                                                                                                                   | Passed.                                                                                                                                                                                                                                                                                                                                              |
| `bun run lint`, `bun run format:check`                                                                                                                                                                                  | Passed.                                                                                                                                                                                                                                                                                                                                              |
| `bunx vitest run` over `scripts`, `src/compiler/ts`, `src/core/passes`, `src/runtime`, `src/language-service`, `src/fuse.test.ts`, the policy tests, `examples/gallery-hosts.test.ts`, `examples/path-examples.test.ts` | Passed, except 13 failures that are not from this change: 9 in `scripts/affected-tests.test.ts` and `scripts/doc-test-selection.test.ts` (the same 9 fail on `main` at `85cc0f3`), 2 in `scripts/publish-manifest.test.ts` that read `dist/` before the build, and 1 in `scripts/scope-backtest.test.ts` that needs git history this checkout lacks. |
| `bun scripts/bake-common-modules.ts` twice, then `--check`                                                                                                                                                              | No difference after the second run.                                                                                                                                                                                                                                                                                                                  |
| `bun src/cli/bin.ts sync --check examples`                                                                                                                                                                              | 128 host views up to date.                                                                                                                                                                                                                                                                                                                           |
| `bun scripts/bundle-boundary.ts`                                                                                                                                                                                        | Passed. `typeshade/algorithms` 71128 bytes (budget 71234), `typeshade/random` 52051 (budget 52166). No budget changed.                                                                                                                                                                                                                               |
| `bun run gate:journeys`                                                                                                                                                                                                 | Not run. The container has no Playwright browser.                                                                                                                                                                                                                                                                                                    |

Document audit: `bun run reqs:sync`, `python scripts/doorstop-check.py -C -e -F`, `bun run docs:impact`,
`bun run docs:refs` (0 dead references) and `bun scripts/changes.ts` ran. The agent ran
`doorstop review RULE-0821` after it read the diff of the item (the two quoted reasons, and the new
reference to `src/compiler/ts/host-view-comments.test.ts`). It ran `doorstop clear` for SURF-014,
SURF-026, SURF-064, SURF-065, SURF-067, SURF-069, SURF-075 and SURF-076. It read §64, §65 and §76 where
they changed, and it searched §14, §26, §67, §69 and §75 for a quoted hover or reason text and found
none. `docs/use-typeshade-surface.md` §64, §65 and §76, `docs/language-design.md` (Rule 8.21, lines
1109 and 1126) and `src/AGENTS.md` (the row of `host-docs.ts`) changed. `bun run bake:file-size-baseline`
lowered `src/compiler/ts/host-view.ts` from 805 to 779. No comment baseline number changed.

**Deviations.**

| #    | Deviation                                                                                                                                                                                                                                                                                                                                                                                                      | Disposition                                                                                                                                                                                                                       |
| ---- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| D-1  | Part 6 was delivered before the proposal was accepted. The owner said: "shade.ts 파일에 tsdoc이나 제대로 달아줘". Commits `1743a69` and `581188b` of PR #2244 carry `Change: none, documentation of existing exports`. They change the author docs and the baked faces and views of `src/algorithms` and `src/random`, and no compiler code.                                                                   | Closed: delivered in PR #2244 ahead of acceptance at the owner's request. The implementing PR #2250 rebaked the views.                                                                                                            |
| D-2  | The reasons are stripped at one place, `hoverReason` (`src/compiler/ts/host-view/hover-reason.ts`), when the view writes them. The proposal says that the implementation edits each reason. The reason of the face, and so each thrown message, keeps its text, so no thrown message changes.                                                                                                                  | Closed. The test `host-view-comments.test.ts` holds the split, and the tests that pin a thrown message stay as they were.                                                                                                         |
| D-3  | A reason with `at milestone 1 of change 0138` (`src/compiler/ts/host-resource.ts`) reached a view and is not in the list of part 3. `hoverReason` drops that clause.                                                                                                                                                                                                                                           | Closed.                                                                                                                                                                                                                           |
| D-4  | Row 12 reads `A call returns a new Buffer, ...` on a resource. The sentence says `A call on a resource returns a new Buffer, ...`, since a plain call returns a typed array.                                                                                                                                                                                                                                   | Closed.                                                                                                                                                                                                                           |
| D-5  | Part 5 takes the common indent over all the lines of a block, not over the lines of one tag. A line that the author indented deeper than the rest of the block keeps the difference.                                                                                                                                                                                                                           | Closed.                                                                                                                                                                                                                           |
| D-6  | Surface §64 also lists the exports that have a sentence, in place of the paragraph that described the compiler's sentence. The proposal asks for the paragraph to go.                                                                                                                                                                                                                                          | Closed: the list states the same rows as the table.                                                                                                                                                                               |
| D-7  | The new test file `src/compiler/ts/host-view-comments.test.ts` carries `Verifies: Rule 8.21`, so `reqs/rules/RULE-0821.md` lists it as a reference.                                                                                                                                                                                                                                                            | Closed.                                                                                                                                                                                                                           |
| D-8  | `bun run gate:journeys` did not run: no Playwright browser exists in the container.                                                                                                                                                                                                                                                                                                                            | Open: CI runs it on the ready pull request.                                                                                                                                                                                       |
| D-9  | The CPU-only sentence of a loop read `It runs on the CPU only: a loop of it runs on the CPU.`, a circle. The view now says `It runs on the CPU only, because a loop in it cannot run on the GPU; the compiler reports which loop and why.` The reason in `src/core/passes/kernel-lower.ts` keeps its text, since the fuse reason and the thrown message pin it. `host-view/sentences.ts` maps that one reason. | Closed: made part of the approved text for row 4 by this record.                                                                                                                                                                  |
| D-10 | Row 14 gave the workgroup size of the entry as the size. When `workgroupSizeOverrides` has a name, the size is the default, and the sentence says `The workgroup size is [4, 1, 1] by default; ...`.                                                                                                                                                                                                           | Closed: made part of the approved text for row 14.                                                                                                                                                                                |
| D-11 | The wording of two sentences changed after review. Row 14 reads `the `offset`of`{ indirect, offset? }` counts elements, not bytes`. The resource sentence reads `call `resize(n)`or`set(data)`before`at`or`read`; until then `at`and`read` throw a TypeError.`, so that the subject is clear.                                                                                                                  | Closed: made part of the approved text.                                                                                                                                                                                           |
| D-12 | The doc reader `host-docs.ts` took an `@` line inside a fenced block as the first tag, put the sentence under a tag on the first line of a block (`/** @deprecated ... */`), and kept a tab after the star. Part 2 asks for the sentence before the first block tag, so each case is fixed to follow it.                                                                                                       | Closed: the text of part 2 holds; tests added in `host-view-comments.test.ts`.                                                                                                                                                    |
| D-13 | `hoverReason` also drops `(Amendment A..)`, `proposal NNNN` and a `#NNN, ...` clause that ends at a parenthesis, and not only at `;`, so a later sentence stays. The proposal lists fewer forms.                                                                                                                                                                                                               | Closed.                                                                                                                                                                                                                           |
| D-14 | Surface §71 (the paragraph on the reasons of a group, near the text `b runs on the CPU, `) says that the host view's comment gives the fuse reason `prefix runs on the CPU, a loop of it runs on the CPU (TS8070)`. The view's sentence is now another text (D-9), so the paragraph is stale. The front matter lists no §71, and a change may not reach past its proposal.                                     | Open: `71` is added to the front matter by a pull request of its own (after #2250 merged as `dfd499a`). The next pull request makes the paragraph say that the view gives the sentence of D-9 and the fuse reason keeps the code. |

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
  far as this revision knows. Not searched: the repositories are not attached to the session. Open: the search is owed at pin time.

Each repository records `0184` in its `compiler-changes.md` when its pin moves
(`scripts/downstream-impact.ts`). The actual changes are tracked after the compiler
implementation, not here.
