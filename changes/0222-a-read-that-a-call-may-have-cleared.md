---
id: '0222'
title: A warning tells an author that a call may have cleared the optional value that a read takes
status: draft
rules: []
surface:
  - 76
exports: []
exports-removed: []
codes:
  - TS8083
examples: []
names: []
downstream:
  - repo: typeshade.github.io
    what: Add TS8083 to the site's table of diagnostic codes, and check the pages that quote surface §76. Not searched. compiler-changes.md records 0222
  - repo: vscode-typeshade
    what: Add TS8083 to the skill's references/diagnostics.md. Not searched. compiler-changes.md records 0222
---

<!-- doc-refs: skip-file — a proposal names the files and the code that it will add -->

**Document control**

| Field                         | Value                                                                                                                                                                                              |
| ----------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Identity and status           | Proposal `0222`, status `draft`.                                                                                                                                                                   |
| Date and attribution          | Authored 2026-12-28 (UTC, the session's date) by a Claude agent on the orchestrating session's brief. The decision is the owner's (Owner's decisions, below). The rules of detail are the agent's. |
| Applicability / Effectivity   | `src/compiler/ts/`, so `compile()`, the language service and `typeshade check`. All targets: the emitted text does not change. The release version is unassigned.                                  |
| Review baseline               | `main` at `acba4a2a`.                                                                                                                                                                              |
| Review and revision authority | No pull request is assigned yet. Git records the revisions of this document. The review and merge records of its pull request record the decisions.                                                |

## What changes

The compiler and the language service report a new warning, `TS8083` (`CLEARED_VALUE_READ`), at a
read that takes the value of an optional alone after a call that may have cleared it.

### Example

```ts
"use typeshade";
export function t(): f32 {
  let k: f32 | undefined = 2.;
  const cl = (): void => { k = undefined; };
  cl();
  return k + 1.;
}
```

TypeScript keeps the narrowing of `k` over the call, so it accepts `k + 1.`. JavaScript gives
`NaN`. The compiled program reads the zero of the type and gives 1.

Before (observed on 2026-12-28 at `acba4a2a`): `compile()` and the editor report nothing.

After (proposed): the program compiles to the same text, and both halves warn at `k` on line 6:

> warning TS8083: The call of "cl" may have cleared the value that "k" holds, and this read takes it as an f32 with no test. Test it again after the call, "if (k !== undefined)", or give the absent case a value, "k ?? 0.".

The author writes one of these lines. Both compile with no diagnostic (observed on the prototype
described under Why):

```ts
return (k ?? 0.) + 1.;
```

```ts
if (k !== undefined) { return k + 1.; }
return 0.;
```

### When it is given

The narrowing walk of #3277 marks a local or a member path as possibly cleared. This proposal uses
that mark and adds no analysis of the program's flow. A read gets the warning when both conditions
are true:

- The walk marks the value that the read names.
- The compiled program takes the value from that read and does not take its flag.

So the warning covers an operand (`k + 1.`), an argument or a result of a plain type (`f(k)`,
`return k`), an initializer or a store of a plain type (`w.s = k`), a member or a method of an
object (`w.v.x`, also as the target of a write), and the condition of a loop.

Two neighbours are covered by the same two conditions, so they are included:

- **A copy of a cleared value that is handed on.** After `const h = k;`, the reads `rd(h)`,
  `const s: f32 | undefined = h` and `z.p = h` hand on the value without its flag. JavaScript gives
  5 for `rd(h)` where `rd` returns `o ?? 5.`, and the compiled program gives 0. The warning is at
  `h`. A list (`const [a] = [w.p]`) is the same case, with the warning at `w.p`.
- **An equality that reads no flag**, `w.p === w.q` or `w.p === n`. The warning is at each cleared
  side.

It is silent in these cases:

- The program asks whether the value is there: `k ?? 5.`, `w.v?.x`, `k === undefined`, `k === 0.`.
- The flag goes with the value: `rd(k)` where `rd` takes an `f32 | undefined`, `z.p = k`, or
  `const h = k` where a later line asks about `h`.
- A test or an assignment of the value comes after the call.
- No call since the last test or assignment can clear the value, by the walk: `k` is not stored
  there, or only a literal or a new object is.
- The module has an error, as for `TS8082`.

### Where and how often

- The warning underlines the read: the name `k` or the path `w.p`.
- There is one warning for each value and each call that may have cleared it, at the first such
  read in source order. `cl(); const a = k + 1.; const b = k + 2.;` has one warning. The cause is
  one call, and one mistake reads as one diagnostic (Rule 12.4).
- A cost: when the author repairs the first read with `k ?? 0.`, the next read of `k` gets the
  warning. A test after the call repairs all the reads that it guards.
- Where calls on two branches may have cleared the value, there is one warning, and it names the
  later one in the source.
- A copy (`h`) is a value of its own.
- `compile()` and the editor on the same file give the same warnings. As for `TS8082`, a file
  answers only for the reads that it holds. Checking an imported file reports the reads of that file.

### The text

- The subject names what may have cleared the value: `The call of "cl"`, `The constructor of "V"`,
  `The accessor "g"`, or `The write "z.p = v"` for a store in a field of the same name. Where the
  walk knows no single place (a function that is written before the call and reads the value), the
  subject is `A call`.
- The type is the author's name for it (`an f32`, `a V`).
- The test and the value after `??` are the ones that `TS8003` writes for the same type:
  `k !== null` for `T | null`, `vec2()` for a vector. For a class the value is `new V()`. `TS8003`
  writes `V()` there today, and both halves refuse that text (observed on 2026-12-28), so this
  warning does not copy it. That fault of `TS8003` is out of scope.
- The remedy says `after the call`, `after the write` or `after it`, to fit the subject.

The agent chooses the words (OD-14, change 3), and the tests of the implementation pin each form
(Rule 12.5).

## Why

The program has a silent wrong value (#3153, #3238). #3277 made each place that asks for the flag
read it again, and it left the read that takes the value alone. An `f32` in a shader has no `NaN`
for "absent", so the compiler has no value to give that would be right.

The orchestrating session showed the owner three choices: a warning, a refusal, or no change. A
refusal would block right programs: on 400 programs made to hit the form, 167 right ones to catch
64 wrong ones. TypeScript accepts the form too (OD-12). No change leaves a value that is dropped
with no word (OD-13).

### Counts

A prototype on `acba4a2a` gave the warning by the two conditions above. It was run on 2026-12-28
on both CPU engines and compared with the same text run as JavaScript. It is a fixed matrix of 336
programs: 7 bodies of the called function, by 48 reads (22 forms on a local and on a field, and 4 on an
object). No program was refused. The WGSL and GLSL text of all 336 is that of `main`.

| What the call does                       | wrong, warned | right, warned | right, silent | wrong, silent |
| ---------------------------------------- | ------------- | ------------- | ------------- | ------------- |
| clears the values                        | 25            | 5             | 17            | 1             |
| clears them in a branch that ran         | 25            | 5             | 17            | 1             |
| clears them in a branch that did not run | 0             | 30            | 18            | 0             |
| clears them and sets them again          | 0             | 30            | 18            | 0             |
| holds the clear, and did not run         | 0             | 30            | 18            | 0             |
| stores a parameter of type `f32`         | 0             | 28            | 20            | 0             |
| stores a literal                         | 0             | 0             | 48            | 0             |

- Warned: 50 wrong programs and 128 right ones. The rows are chosen and not sampled, so this is no
  rate of real programs.
- By form: a plain read 36 wrong and 94 right, a copy that is handed on 12 and 24, an equality 2
  and 10.
- The 242 `*.shade.ts` files of the repository get 0 warnings, and their WGSL and GLSL text is that
  of `main`.

### False warnings, a cost

A warning can be given to a right program. The proposal does not widen the analysis to avoid it.

- A closure that always sets the value again (`k = undefined; k = 2.;`), or a branch that did not
  run.
- **A store that cannot be absent by its type.** The walk reads the syntax of the stored value and
  not its type. After `const set = (x: f32): void => { k = x; }; set(3.);` a read of `k` is warned,
  although `x` is never absent. A write `b.x = v` with a plain `v` also marks `a.x`, since `a` and
  `b` may be one object.
- An equality where both sides are absent, or a comparison that is false for `undefined` and for 0.

The remedy is one token group and changes no result of such a program.

### Known limits

These stay silent:

- `const h = w.v; return h.x;`, where `h` names a cleared object. JavaScript throws. It is the one
  silent form of the matrix. The read of `h` holds no flag, so the mark does not reach it.
- A function that nothing instantiates, such as an uncalled generic function.
- A place that a list assignment writes anywhere in the file, and what the open lists of #3153 and
  #3238 hold beside the forms above.

## Owner's decisions

On 2026-12-28 the orchestrating session showed the owner the example above, the counts of the 400
programs and three choices: a warning, a refusal, or leaving it. For the first the owner answered:
"네 그대로 진행해주세요". English: "Yes, please go ahead as it is."

This proposal reverses no entry. It rests on these entries:

- OD-12: TypeScript accepts the form, so it is not refused.
- OD-13: nothing is dropped with no word.
- OD-14, change 3: the agent chooses the words. Change 4: the owner's answer covers the merge of this
  proposal.
- OD-3: there is no new construct, and the remedy uses existing spellings.

## Why the compiler cannot do it

This proposal adds a diagnostic code. The compiler finds the read, and it cannot repair it: an
`f32`, a `bool` or a vector has no value that means "absent", and what the program should do then
is the author's choice. The author writes that choice as a test or as the value after `??`.

## What it touches

- `codes: TS8083`: the new code, `CLEARED_VALUE_READ`. It is the next free number (Rule 12.2), and it
  leaves no gap.
- `surface: 76`: the paragraphs on a cleared value say today that such a read "reads the flag
  nowhere". They gain the warning, its text and its silent cases.
- `rules`: none changes. The change rests on Rules 7.10, 12.1, 12.2, 12.3 (WGSL accepts the program,
  so it is a warning), 12.4, 12.5, 12.7 and 13.9.
- `exports`, `names`, `examples`: none. `src/__api__/surface.md` does not list the members of
  `TS_CODES`.

The implementation is expected to touch these files:

- Code: `src/compiler/ts/codes.ts`, `narrowing.ts` and `narrowing/state.ts` (the mark also keeps
  which call set it), `lower/optional-values/`, `optional/values.ts` and `stage-restrictions.ts`.
- Documents: surface §76, `docs/language-service-api.md`, `src/AGENTS.md`,
  `packages/mcp/skills/typeshade/references/diagnostics.md`, `CHANGELOG.md` and the item of §76 in
  `reqs/surface/`.
- Tests: each warned form and each silent form, in both halves.

No tool changes. `typeshade check` prints and counts a warning, and it exits with 0 (observed with
`TS8082`). `typeshade sync` and the Vite plugin print the notes and the errors of a file and no
warning, so they show neither `TS8082` nor `TS8083`. An author sees the warning in the editor, from
`typeshade check` and from `compile()`. Printing warnings in a build is a separate question, for all
warnings, and is open.

### Draft impact estimate

- Technical work: small. The prototype adds no statement to the lowered program. It notes the reads
  during lowering and looks at the finished functions once.
- Compatibility: a program can gain a warning. No program is newly refused, and no output changes.
  A new warning is no breaking change (Rule 13.9).
- Existing tests that demand no diagnostic at all and hold such a read will expect the warning. Their
  number is unknown.
- Compile time and bundle size: to be measured by the implementation.
- Dependencies and tools: none.
- Validation: the WGSL, GLSL and CPU text of the 242 shaders and of the matrix is byte-identical to
  `main`; the same warnings at the same place in both halves; no warning on the 242 shaders.
- Downstream: the two entries of `downstream`. Their effort is unknown.

### Independent review record

This record does not yet apply. Two independent reviews are required before the merge.

### Approval and plan record

This record does not yet apply. Acceptance will require the two reviews, the green required checks
and the merge of this proposal with `status: accepted`.

### Configuration and validation record

This record does not yet apply. Delivery will require the implementing commits, the delivered
configuration and the results of the validation listed under "Draft impact estimate".

## What it owes downstream

The compiler's own diagnostics carry the new text, so the site and the editor owe no behaviour.
Each owes the new code where it keeps a table of codes:

- `typeshade.github.io`: the table of diagnostic codes, and the pages that quote surface §76.
- `vscode-typeshade`: the skill's `references/diagnostics.md`.

Neither repository was searched.
