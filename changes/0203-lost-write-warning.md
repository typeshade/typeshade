---
id: '0203'
title: A warning tells an author that a host call's write to a top-level let never reaches an entry
status: draft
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

| Field                         | Value                                                                                                                                                                                                                                                                                                                                           |
| ----------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Identity and status           | Proposal `0203`, status `draft`.                                                                                                                                                                                                                                                                                                                |
| Date and attribution          | Authored 2026-12-22 (the session's date) by a Claude agent on the orchestrating session's brief. The design is from the decision on issue [#198](https://github.com/typeshade/typeshade/issues/198) (2026-10-05, decision 3, change b) and from [#453](https://github.com/typeshade/typeshade/issues/453). This attribution is not an approval. |
| Applicability / Effectivity   | `src/compiler/ts/`, so `compile()`, the language service and `tshc check`. All targets: the emitted text does not change. The release version is unassigned.                                                                                                                                                                                    |
| Review baseline               | `main` at `372aa5ca90599988229b18a69d1e13b637026f5a`.                                                                                                                                                                                                                                                                                           |
| Review and revision authority | No PR is assigned at authorship. Git records the revisions of this document. The review and merge records of its pull request record the decisions.                                                                                                                                                                                             |

## What changes

The compiler and the language service report a new warning, `TS8082` (`MODULE_VAR_WRITE_LOST`),
for a write that no entry can see.

A per-invocation module variable is a top-level `let`, or a static field that code writes
(Rule 8.13). `workgroup<T>` memory is not one. A kernel function counts as an entry here, because
it runs as its own dispatch. The warning applies when all of these conditions are true:

- An entry, or a function that it calls, reads the variable.
- A function writes the variable.
- No entry, and no function that an entry calls, writes the variable.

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

> time is written in setTime, which no entry calls, and an entry reads it: a top-level let is per
> invocation, so the write never reaches fs or a later call. Pass the value from the host
> instead: declare const time: uniform<f32>, and give it at the call.

The author removes `setTime`, declares the value and gives it at the host's call. Both halves
accept this program with no diagnostic (observed on the same configuration):

```ts
"use typeshade";
declare const time: uniform<f32>;
@fragment export function fs(p: builtin<"position">): vec4 {
  return vec4(sin(time), 0., 0., 1.);
}
```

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

The decision on #198 (2026-10-05, decision 3, change b) settled these points:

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

### Known limit

Issue [#2507](https://github.com/typeshade/typeshade/issues/2507) records two defects that are out
of scope here. A later fix follows OD-13.

- A write in one entry, for example in a kernel, counts the variable as kept. This hides a lost
  host write for another entry that reaches no write.
- A suggested name for a static field can collide with a name of the module.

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
- `surface: 24`: §24 gains a paragraph on a write that nothing keeps.
- `rules`: none changes. The change rests on Rules 6.5, 8.13, 12.1, 12.2, 12.3, 12.5, 12.7 and
  13.9.
- `exports`, `names`, `examples`: none. `MODULE_VAR_WRITE_LOST` is a member of `TS_CODES`, which
  `src/__api__/surface.md` does not list.

The implementation exists as pull request
[#2499](https://github.com/typeshade/typeshade/pull/2499) (branch
`claude/issue-453-module-let-write`, head `08a0ccc` on 2026-12-22). It touches these files:

- Code: `src/compiler/ts/lost-writes.ts`, `codes.ts`, `code-gaps.ts`, `stage-restrictions.ts`
  and `lower/function.ts`.
- Documents: `docs/use-typeshade-surface.md` §24, `docs/language-service-api.md`,
  `src/AGENTS.md`, `CHANGELOG.md` and `reqs/surface/SURF-024.md`.
- Tests: `src/compiler/ts/lost-writes.test.ts`, and four tests that now expect the warning
  (`written-function`, `kernel-loops`, `static-read-wording` and `uniformity`).
- Test helper: `src/testing/both-halves.ts` and its test, so that `bothTake` can allow a warning.

### Draft impact estimate

- Technical work: written in #2499. The work that remains is unestimated.
- Compatibility: a program can gain a warning. No program is newly refused, and no output changes.
- Dependencies and tools: none.
- Validation: tests of both halves on the same source, and a corpus run with no `TS8082` over
  `examples/` and `journeys/`.
- Downstream: the two entries of `downstream`. Their effort is unknown.

### Independent review record

No independent review of this proposal is done. The reviews that #2499 records are reviews of the
code, not of this document. `README.md` (Independent review) requires one before the decision.
There are no open questions for the owner.

### Approval and plan record

This record does not yet apply. Acceptance requires the decision, its review or merge reference,
the approved revision, and the required validation.

### Configuration and validation record

This record does not yet apply. #2499 is not merged, and its current commit messages say
`Change: none`. That code was written before this proposal was accepted, and this is an open
deviation from `CLAUDE.md`. After acceptance, a commit of #2499 must say `Change: 0203`. Delivery
requires the merged commits, the delivered configuration and the observed check results.

## What it owes downstream

The compiler's own diagnostics carry the new text, so the site and the editor owe no behaviour.
Each owes the new code where it keeps a table of codes:

- `typeshade.github.io`: the table of diagnostic codes, and the pages that quote surface §24.
- `vscode-typeshade`: the skill's `references/diagnostics.md`.

Neither repository was searched.
