---
id: '0203'
title: A warning tells an author that a host call's write to a top-level let never reaches an entry
status: implemented
rules: []
surface:
  - 24
exports: []
exports-removed: []
codes:
  - TS8082
examples: []
names: []
downstream:
  - repo: typeshade.github.io
    what: Add TS8082 to the site's table of diagnostic codes, and check the pages that quote surface §24. Not searched. compiler-changes.md records 0203
  - repo: vscode-typeshade
    what: Add TS8082 to the skill's references/diagnostics.md. Not searched. compiler-changes.md records 0203
---

<!-- doc-refs: skip-file — a proposal names the files and the code that it will add -->

**Document control**

| Field                         | Value                                                                                                                                                                                                                                                                                                                                                                                                                         |
| ----------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Identity and status           | Proposal `0203`, status `accepted`.                                                                                                                                                                                                                                                                                                                                                                                           |
| Date and attribution          | Authored 2026-12-22 (the session's date) by a Claude agent on the orchestrating session's brief. The design starts from the decision recorded on [#198](https://github.com/typeshade/typeshade/issues/198) (2026-10-05, decision 3, change b) and from [#453](https://github.com/typeshade/typeshade/issues/453). The comment on #198 is agent-written and quotes no words of the owner. This attribution is not an approval. |
| Applicability / Effectivity   | `src/compiler/ts/`, so `compile()`, the language service and `tshc check`. All targets: the emitted text does not change. The release version is unassigned.                                                                                                                                                                                                                                                                  |
| Review baseline               | `main` at `372aa5ca90599988229b18a69d1e13b637026f5a`.                                                                                                                                                                                                                                                                                                                                                                         |
| Review and revision authority | Pull request [#2508](https://github.com/typeshade/typeshade/pull/2508). Git records the revisions of this document. The review and merge records of its pull request record the decisions.                                                                                                                                                                                                                                    |

## What changes

The compiler and the language service report a new warning, `TS8082` (`MODULE_VAR_WRITE_LOST`),
for a write that no entry can see.

A per-invocation module variable is a top-level `let`, or a static field that code writes
(Rule 8.13). `workgroup<T>` memory is not one.

The _checked file_ is the file that `compile()` or the editor checks. A kernel function counts as
an entry here, because it runs as its own dispatch. A function _reaches_ a read or a write when it
holds it, or when a function that it calls does. The warning applies to a write when all of these
conditions are true:

- The checked file declares the variable.
- An entry of that file, or a function that it calls, reads the variable.
- A function writes the variable.
- No entry of that file, and no function that such an entry calls, writes the variable.
- No function outside the entries' reach reaches both this write and a read of the variable.

The entries' reach is each entry of the checked file and each function that one calls. The fifth
condition looks at the writer itself and at its callers, for example
`both(v) { setT(v); return getT(); }`. A read inside the write statement itself (`time += v`) does
not count. Only the entries and kernels of the checked file count.

`compile()` on a file and the editor on the same file give the same warnings. This holds also when
another file imports that file. Checking a file does not report a warning for a variable that an
imported file declares. Checking the imported file reports it.

These points are additions of this proposal. The decision recorded on #198 does not hold them:

- A static field counts.
- A kernel function counts as an entry.
- The text can suggest a `storage<T>`, or a `u32` for a `bool`.
- The text has a generic last sentence.
- The fifth condition narrows the condition recorded on #198, which is a module `let` "that is
  written only where no entry reaches".
- A file answers only for the variables that it declares and for its own entries.

The warning has these properties:

- There is one warning at each write site.
- `compile()` and the language service both report it (Rule 12.7).
- Tests pin the text (Rule 12.5).
- A module that has an error reports no `TS8082`.
- The emitted text does not change.
- It is a warning and not a refusal, because WGSL accepts the program (Rule 12.3).
- A new warning is not a breaking change (Rule 13.9).

`TS8082` is the next free number (Rule 12.2). Change 0198 reserves `TS8081`, and its
implementation is not on `main`. The implementation records that gap in
`src/compiler/ts/code-gaps.ts`.

### Example

```ts
"use typeshade";
let time: f32 = 0;
export function setTime(v: f32) { time = v; }
export function getTime(): f32 { return time; }
@fragment export function fs(p: builtin<"position">): vec4 {
  return vec4(sin(time), 0., 0., 1.);
}
```

Before (observed on 2026-12-22 at `372aa5c`): `compile()` and the language service report
nothing. On the CPU tier (`compileModuleJs`), `setTime(5); getTime()` returns 0. TypeScript
returns 5.

After (proposed): both halves warn `TS8082` at `time = v`:

> time is written in setTime, and no write of it reaches fs: a top-level let is per invocation, so
> a write in a host call or in another file's entry never reaches fs or a later call. Pass the
> value from the host instead: declare const time: uniform<f32>, and give it at the call.

The author removes `setTime`, declares the value and gives it at the host's call. Both halves
accept this program with no diagnostic (observed on the same configuration):

```ts
"use typeshade";
declare const time: uniform<f32>;
@fragment export function fs(p: builtin<"position">): vec4 {
  return vec4(sin(time), 0., 0., 1.);
}
```

### What else the remedy asks of the author

- Remove a host-called reader such as `getTime` too. It now reaches a binding, so the host cannot
  call it (Rule 8.20).
- Give the initial value from the host. A uniform has no initializer.
- Change each read of a `bool` that is now a `u32` to `x != 0`.

### The text

- For a static field, the text names it as `C.n` and says `a static field is per invocation`.
- The suggested declaration is a `uniform<T>`, or a `storage<T>` for an array.
- A `bool` scalar or vector is suggested as `u32` or `vecNu`.
- Some suggestions would not compile in both halves. Examples are a `bool` inside a struct, a
  two-row matrix in a uniform, a storage element type that the GLSL emulation refuses, and a
  reserved word of TypeScript. The text then ends with this sentence:
  `Pass the value from the host instead: declare it as a uniform or storage binding and give it at the call.`

## Why

Surface §24 makes a top-level `let` per invocation (Rule 6.5). A host call's write to it is
dropped, and no diagnostic points at the write. A TypeScript developer reads `setTime` as a setter
for the shader's clock. OD-13 says that nothing is dropped with no word.

The decision recorded on #198 (2026-10-05, decision 3, change b) holds these points:

- The diagnostic is a warning.
- Its condition is a module `let` that an entry reads and that is written only where no entry
  reaches.
- Its remedy names `declare const x: uniform<T>` and the call's argument (Rule 12.1).
- Both halves pin it.
- A run over `examples/` and `journeys/` is its gate against false positives.

Step 6 of that decision planned one proposal for the three changes that it calls b, c and d
(roadmap B5 to B7). This proposal carries only change b (B5). Change 0125 delivered B6, and B7
(#455) is separate.

One alternative was a refusal. It is not proposed, because WGSL accepts the program (Rule 12.3).

### Why this is not deferred until #2367

[#2367](https://github.com/typeshade/typeshade/issues/2367) is the move to TypeScript 7.1 (change
0198). This proposal does not wait for it, for two reasons:

- The lost write is a silent wrong result. `setTime(5); getTime()` gives 0 where TypeScript
  gives 5.
- The orchestrating agent states that the owner approved a session for #453 on 2026-12-21. This
  document holds no quote of that approval.

### Known limits

Each of these cases gives no warning:

- A module with no entry.
- A variable that only functions outside the entries' reach read.
- A variable that an entry writes, also when the write comes after the entry's read. A host write
  to it is still lost.
- An entry writes `a[0]` and a host call writes `a[1]`. The rule looks at the whole variable.
- A function outside the entries' reach reads the variable and then writes it (the fifth
  condition).
- A lib file without an entry declares the variable, and an importer's entry reads it.

One case warns although an entry calls the writer. A lib file with its own entry reads `t`, and
an importer's entry calls the lib's `setT`. Checking the lib warns. The reason: the text is still
true for the lib's own entry. The importer's write goes to the copy of its own invocation.

Issue [#2507](https://github.com/typeshade/typeshade/issues/2507) records two defects that are out
of scope here. A later fix follows OD-13.

- A write in an entry or a kernel counts the variable as kept. In the first case of #2507, a
  kernel writes, `fs` reads and a host call writes. It stays silent, because an entry reaches a
  write. The new text names the reader, but the condition is not per reader.
- A suggested name for a static field can collide with a name of the module. #3112 closed this
  one on 2026-12-24: where the name is taken, the text ends with the general sentence.

Issue [#3167](https://github.com/typeshade/typeshade/issues/3167) records three forms that give no
warning beside a generic function that nothing instantiates.

## Owner's decisions

This proposal reverses no entry.

- OD-13: a write that the program drops gets a sentence that says why.
- OD-14, change 3: the agent chooses the words of a diagnostic, and a test pins them.
- OD-3: the language stays small. There is no new construct, and the remedy uses an existing
  spelling.

## Why the compiler cannot do it

This proposal adds a diagnostic code. The compiler cannot carry a host call's write into an entry.
The private memory of each invocation starts again (WGSL `var<private>`). The value must cross the
boundary as a binding that the host gives, and the author writes that binding. The compiler can
detect the lost write, and this proposal adds that detection.

## What it touches

- `codes: TS8082`: the new code, `MODULE_VAR_WRITE_LOST`.
- `surface: 24`: §24 gains a paragraph on a write that no entry sees.
- `rules`: none changes. The change rests on Rules 6.5, 8.13, 12.1, 12.2, 12.3, 12.5, 12.7 and
  13.9.
- `exports`, `names`, `examples`: none. `MODULE_VAR_WRITE_LOST` is a member of `TS_CODES`, which
  `src/__api__/surface.md` does not list.

Pull request [#2499](https://github.com/typeshade/typeshade/pull/2499) (branch
`claude/issue-453-module-let-write`, head `08a0ccc` on 2026-12-22) implements an earlier form of
this proposal. It touches these files:

- Code: `src/compiler/ts/lost-writes.ts`, `codes.ts`, `code-gaps.ts`, `stage-restrictions.ts`
  and `lower/function.ts`.
- Documents: `docs/use-typeshade-surface.md` §24, `docs/language-service-api.md`,
  `src/AGENTS.md`, `CHANGELOG.md` and `reqs/surface/SURF-024.md`.
- Tests: `src/compiler/ts/lost-writes.test.ts`, and four tests that now expect the warning
  (`written-function`, `kernel-loops`, `static-read-wording` and `uniformity`).
- Test helper: `src/testing/both-halves.ts` and its test, so that `bothTake` can allow a warning.

`docs/roadmap.md` also changes. Row B5 is this change, 0203. The sentence "B5 to B7 are one
proposal" in row B7 is corrected. At `08a0ccc`, #2499 does not yet change this file.

At `08a0ccc`, #2499 has neither the fifth condition, nor the per-file rule, nor the new text. It
owes all three, with their tests and the §24 paragraph.

### Draft impact estimate

- Technical work: partly written in #2499. The work that remains is unestimated.
- Compatibility: a program can gain a warning. No program is newly refused, and no output changes.
- Dependencies and tools: none.
- Validation: tests of both halves on the same source, and a corpus run with no `TS8082` over
  `examples/` and `journeys/`. The tests include the fifth condition, the two cross-file cases and
  a check of an imported file on its own.
- Downstream: the two entries of `downstream`. Their effort is unknown.

### Independent review record

Reviewer: a Claude agent (Opus) that did not write the proposal. Date: 2026-12-22.
Configuration: this proposal at `cb4cf31`, and code run on #2499 at `08a0ccc`. The orchestrating
agent relayed seven findings and decided each one. The record below holds them. It holds no
separate answer to each question of `README.md`, Independent review. The revision that answers
the findings had no second review.

1. **High, false positive.** In this program both halves warned, and `waveAt(2)` returns sin 2 on
   the CPU tier. The `fs` of the program calls `wave()`.

   ```ts
   let t: f32 = 1;
   function wave(): f32 { return sin(t); }
   export function waveAt(v: f32): f32 { t = v; return wave(); }
   ```

   Answer: fixed. The fifth condition narrows the warning, and with it the condition recorded on
   #198. The read inside the write statement does not count. A read before the write also silences
   the warning (Known limits).

2. **High, Rule 12.7 across files.** (a) A main file holds the entry and re-exports `setT` from
   `lib.shade.ts`. `compile(main)` warned in `lib.shade.ts`, and the editor showed nothing. (b)
   The lib has its own entry `lfs` that reads `t`, and main's entry calls `setT`. Both halves
   warned in the lib.
   Answer: fixed, by option A. A file answers only for the variables that it declares, and only
   its own entries and kernels count. So both halves give one answer for each file. Case (a) gives
   no warning. Case (b) keeps the warning, which is true for `lfs`: a call of `setT` from main's
   entry writes the copy of its own invocation, which never reaches `lfs`. The text now names the
   reader and does not claim that no entry calls the writer. The fifth condition applies inside
   the checked file.
   Option A is the decision of the orchestrating agent, not of the owner. Its first instruction
   marked this answer as pending its confirmation. It confirmed the answer later the same day.

3. **Medium, the remedy.** The text did not say all that the author must do.
   Answer: fixed, in "What else the remedy asks of the author".

4. **Medium, limits.** The proposal did not list the silent cases.
   Answer: fixed, in "Known limits". #2507 stays a known limit.

5. **Medium, attribution.** The comment on #198 is agent-written and quotes no words of the
   owner.
   Answer: fixed. This document calls it "the decision recorded on #198" and lists what the
   proposal adds to it.

6. **Low.** `docs/roadmap.md` was not among the files touched.
   Answer: fixed, in "What it touches".

7. **Low.** The proposal did not say why it does not wait for #2367.
   Answer: fixed, in "Why this is not deferred until #2367".

Open findings: none. There are no open questions for the owner.

### Approval and plan record

- Decision, 2026-12-22: "Accepted by the orchestrating agent under OD-17; no question stays with
  the owner under OD-14".
- Merge reference: pull request #2508. Git records the merge commit.
- Approved revision: the revision of #2508 that carries this record.
- Approved scope: the warning `TS8082` as "What changes" states it.
- Responsibility: the orchestrating agent decides each merge (OD-17). The implementation is
  #2499. No schedule is agreed.
- Required validation: the tests and the corpus run under "Draft impact estimate", `docs:refs`,
  `docs:impact`, `reqs:sync`, `doorstop -C`, `scripts/changes.ts` and the required checks.

### Configuration and validation record

Delivered on 2026-12-23 by #2499 (head `3950a1471`, merge commit `6293809a8`) and extended on
2026-12-24 by #3112 (head `2ba65c50b`, merge commit `00c837237`), which fixed #3100. The four
required checks were green on both heads. The body of each pull request lists its reviews, its
local checks and what did not run.

Deviations:

- Closed. Commit `9be5d4a` implements this proposal and says `Change: none`. Commit `960f5d5` of
  #2499 carries `Change: 0203`.
- Closed. #3112 follows a generic function that nothing instantiates by the source of what it
  calls. #3167 holds the forms that it still misses.
- Open. A generic writer that nothing instantiates (`function setTime<T extends f32>(v: T)`) gives
  no warning, since the program never runs its write. Surface §24 says so.
- Open. An error that only `compile()` reports drops the warning there, and the editor keeps it
  (Rule 12.7).
- Open, as #2499 records it. A write through a setter (`p.v = 2.`) is underlined as `p.v`, and a
  write in the first part of a `for` is underlined as the whole loop.

## What it owes downstream

The compiler's own diagnostics carry the new text, so the site and the editor owe no behaviour.
Each owes the new code where it keeps a table of codes:

- `typeshade.github.io`: the table of diagnostic codes, and the pages that quote surface §24.
- `vscode-typeshade`: the skill's `references/diagnostics.md`.

Neither repository was searched.
