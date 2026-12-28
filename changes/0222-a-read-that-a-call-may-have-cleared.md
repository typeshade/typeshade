---
id: '0222'
title: A warning tells an author that a call may have cleared the optional value that a read takes
status: implemented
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
| Identity and status           | Proposal `0222`, status `implemented`.                                                                                                                                                             |
| Date and attribution          | Authored 2026-12-28 (UTC, the session's date) by a Claude agent on the orchestrating session's brief. The decision is the owner's (Owner's decisions, below). The rules of detail are the agent's. |
| Applicability / Effectivity   | `src/compiler/ts/`, so `compile()`, the language service and `typeshade check`. All targets: the emitted text does not change. The release version is unassigned.                                  |
| Review baseline               | `main` at `acba4a2a`.                                                                                                                                                                              |
| Review and revision authority | Pull request [#3310](https://github.com/typeshade/typeshade/pull/3310). Git records the revisions of this document. The review and merge records of its pull request record the decisions.         |

## What changes

The compiler and the language service report a new warning, `TS8083` (`CLEARED_VALUE_READ`). It
marks a read that takes the value of an optional alone after a call that may have cleared it.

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

> warning TS8083: The call of "cl" may have cleared the value that "k" holds, and this read takes it as an f32 with no test. Test it before this read, "if (k !== undefined)", or give the absent case a value, "(k ?? 0.)".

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

The narrowing walk of #3277 marks a local or a member path as possibly cleared. This proposal
follows the same walk and adds no analysis of the program's flow. It keeps a mark of its own beside
the mark of #3277, which leaves out one kind of store (A store of a plain name, below). The mark of
#3277 decides which reads take the flag, and it does not change. A read gets the warning when both
conditions are true:

- The value that the read names has the mark of this warning.
- The compiled program takes the value from that read and does not take its flag.

The warning covers these reads:

- an operand (`k + 1.`, also `(k as f32) + 1.`) and a condition of a loop;
- an argument or a result of a plain type (`f(k)`, `return k`);
- an initializer or a store of a plain type (`w.s = k`). In `const h = k; return h + 1.;` the
  warning is at `k`;
- a member, an element or a method of the value (`w.v.x`, `w.a[1]`), also as the target of a write.

Two neighbours meet the same two conditions, so they are included:

- **A copy of a cleared value that is handed on.** After `const h = k;`, the reads `rd(h)`,
  `const s: f32 | undefined = h` and `z.p = h` hand on the value without its flag. JavaScript gives
  5 for `rd(h)` where `rd` returns `o ?? 5.`, and the compiled program gives 0. The warning is at
  `h`. A list (`const [a] = [w.p]`) is the same case, with the warning at `w.p`.
- **An equality that reads no flag**, `w.p === w.q` or `w.p === n`. The warning is at each cleared
  side.

These two have one meaning that the compiler could carry, unlike `k + 1.`. They are gaps of the
compiler, and #3238 and #3153 keep them open. #3277 tried to carry the flag there and took it out,
since it turned right programs wrong. Until such a fix, the warning says what is dropped. A fix that
reads the flag ends the warning by the second condition, with no change of this proposal.

It is silent in these cases:

- The program asks whether the value is there: `k ?? 5.`, `w.v?.x`, `k === undefined`, `k === 0.`.
- The flag goes with the value: `rd(k)` where `rd` takes an `f32 | undefined`, `z.p = k`, or
  `const h = k` where a later line asks about `h`.
- A test or an assignment of the value comes after the call.
- By the walk, no call since the last test or assignment can clear the value. The call does not store
  it, or it stores only a literal, the result of an arithmetic or a comparison operator, a new object or a plain name (below).
- The module has an error, as for `TS8082`.

### A store of a plain name

An ordinary setter does not clear a value. This program is right and gets no warning:

```ts
"use typeshade";
export function t(): f32 {
  let k: f32 | undefined = 2.;
  const set = (x: f32): void => { k = x; };
  set(3.);
  return k + 1.;
}
```

A store does not count for the warning when all of these conditions are true:

- The stored value is a name, also in parentheses.
- The function that holds the store declares the name, as a parameter, a `const` or a `let`.
- The declaration has a written type, and the type is the name of a scalar, a vector or a matrix, or `boolean`. A type that the file declares under such a name does not count.
- A parameter has no `?`.
- The function declares the name once, nested blocks and functions included.

A store of any other value that the walk counts stays warned: a name with no written type, a name of
an outer function, a shadowed name, an object, a call.

The same test covers a store through another object. After `b.x = v` with `const v: f32 = 3.;` in the
same function, a read of `a.x` is silent.

A plain name can hold a cleared value only through a read that takes the value alone, such as
`set(k)` or `const x: f32 = k`. That read has the warning,
except in the forms under Known limits. The later read of `k` is then silent too.

### Where and how often

- The warning underlines the read: the name `k` or the path `w.p`.
- The walk marks a value once: at the first call that may clear it since its last test or
  assignment. There is one warning for each value and each such mark, at the first read in source
  order that meets the conditions. `cl(); dl(); return k + k;` has one warning, and it names `cl`.
  The cause is one call, and one mistake reads as one diagnostic (Rule 12.4).
- A cost: when the author repairs the first read with `(k ?? 0.)`, the next read of `k` gets the
  warning. A test repairs all the reads that it guards.
- Where calls on two branches marked the value, the warning names the later one in the source.
- In a loop the call can stand after the read in the source.
- A copy (`h`) is a value of its own. It carries the mark of the value that it copies, so the text
  names the call that may have cleared that value.
- A file answers only for the reads that it holds, as for `TS8082`. `compile()` and the editor on
  one file give the same warnings, also when that file imports another. Checking the imported file
  reports the reads of that file. The prototype did not do this yet, and the implementation tests
  it.

### The text

- The subject names what may have cleared the value: `The call of "cl"`, `The constructor of "V"`,
  `The accessor "g"`, or `The write "z.p = v"` for a store in a field of the same name.
- For a copy the first sentence starts: `"h" copies a value that the call of "cl" may have cleared`.
- The type is the author's name for it (`an f32`, `a V`).
- The test is the one that `TS8003` writes for the type, `k !== null` for `T | null`.
- The value after `??` is the one that `TS8003` writes, in parentheses, since `k ?? 0. + 1.` means
  `k ?? (0. + 1.)`.
- The text gives only the test in three cases. An object has no value that always compiles, for
  example where its constructor takes arguments. For a copy that is handed on and for an equality, a
  value in place of the absent one would change the answer and hide the fault.

These remedies compile in both halves, end the warning and give the value of JavaScript (observed on
2026-12-28 on the prototype): `(k ?? 0.) + 1.`, a test around a read, around `s += k` in a loop that
clears `k` later, around `w.v.x = 3.`, around `rd(h)`, and of both sides of an equality.

The agent chooses the words (OD-14, change 3), and the tests of the implementation pin each form
(Rule 12.5).

## Why

The program has a silent wrong value (#3153, #3238). #3277 made most places that ask for the flag
read it again, and it left the read that takes the value alone. An `f32` has no state for "absent",
so the compiler has no value to give there that would be right.

The orchestrating session showed the owner three choices: a warning, a refusal, or no change. A
refusal would block right programs: on 400 programs made to hit the form, 167 right ones to catch
64 wrong ones. That count is the orchestrating session's, and the owner saw it. This document holds
no commit, engine or script for it. The owner did not see the matrix below, which came later. TypeScript accepts the form too (OD-12). No change leaves a value that is dropped
with no word (OD-13).

### Counts

A prototype on `acba4a2a` gave the warning by the two conditions above. The prototype and its script
are not kept in the repository. The implementation repeats the comparison. The prototype was run on 2026-12-28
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
| stores a parameter of type `f32`         | 0             | 0             | 48            | 0             |
| stores a literal                         | 0             | 0             | 48            | 0             |

- Warned: 50 wrong programs and 100 right ones. The rows are chosen and not sampled, so this is no
  rate of real programs.
- By form: a plain read 36 wrong and 74 right, a copy that is handed on 12 and 18, an equality 2
  and 8. So 14 of the 50 wrong programs are the two neighbours.
- The 242 `*.shade.ts` files of the repository get 0 warnings, and their WGSL and GLSL text is that
  of `main`.

### False warnings, a cost

A warning can be given to a right program. The proposal does not widen the analysis to avoid it.

- A closure that always sets the value again (`k = undefined; k = 2.;`), or a branch that did not
  run.
- A later call that sets the value again: `cl(); set(3.); return k + 1.;`. The mark of `cl()` stays.
- A store of a value that is never absent and that the test for a plain name does not take: a name
  with no written type (`const x = 3.; k = x;`), a name of an outer function, a plain field, the
  result of a function, or an object.
- An equality where both sides are absent, or a comparison or a condition that is false for
  `undefined` and for the zero (`k > 1.`, `if (w.b)`).
- Arithmetic on `T | null`: JavaScript reads `null` as 0, so `k + 1.` is right.

**The wrong value stays.** After the warning, `k + 1.` still gives 1 where JavaScript gives `NaN`.
The owner chose a word over a refusal. This is a cost under OD-13, whose text also says that no form
is read "in a way that is not its meaning".

### Known limits

These stay silent:

- `const h = w.v; return h.x;`, where `h` names a cleared object. JavaScript throws. It is the one
  silent form of the matrix.
- `for (const e of w.a)` and `w.a.length` on a cleared array. JavaScript throws. The noted read does
  not reach the finished function in these two forms.
- A function that nothing instantiates, such as an uncalled generic function.
- A local or a field whose bare name stands in the target of a list assignment anywhere in the file.
  `[x, y] = [1., 2.]` silences `a.x + 1.`, also where the `x` of the list is another variable. #3277
  has this exemption.
- A closure that is written before the call and reads the value:
  `const g = (): f32 => k + 1.; cl(); return g();`. The walk knows no single call there. The editor
  reports TypeScript's own error (TS18048), so a second diagnostic would repeat it (Rule 12.4).
  `compile()` alone stays silent, as today.
- The other forms of the open lists of #3153 and #3238, such as `(c ? w.v : w.v)?.v ?? 5.`.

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

This proposal adds a diagnostic code. For a read of the value alone, the compiler finds the read and
cannot repair it. An `f32`, a `bool` or a vector has no value that means "absent". What the program
should do then is the author's choice, and the author writes it as a test or as the value after
`??`.

For the two neighbours the compiler could do it, by carrying the flag. That work is open in #3238 and
#3153, and it is not part of this proposal. The warning adds nothing for the author to write there
that a later fix would make wrong.

## What it touches

- `codes: TS8083`: the new code, `CLEARED_VALUE_READ`. It is the next free number (Rule 12.2), and it
  leaves no gap.
- `surface: 76`: the paragraphs on a cleared value say today that such a read "reads the flag
  nowhere". They gain the warning, its text and its silent cases.
- `rules`: none changes. The change rests on Rules 7.10, 12.1, 12.2, 12.3 (it demands
  an error only where WGSL refuses the program), 12.4, 12.5, 12.7 and 13.9.
- `exports`, `names`, `examples`: none. `src/__api__/surface.md` does not list the members of
  `TS_CODES`.

The implementation is expected to touch these files:

- Code: `src/compiler/ts/codes.ts`, `narrowing.ts` and `narrowing/state.ts` (the second mark and the
  call that set it), `lower/optional-values/`, `optional/values.ts` and `stage-restrictions.ts`.
- Documents: surface §76, `docs/language-service-api.md`, `src/AGENTS.md`,
  `packages/mcp/skills/typeshade/references/diagnostics.md`, `CHANGELOG.md` and the item of §76 in
  `reqs/surface/`.
- Tests: each warned form and each silent form, in both halves.

No tool changes. `typeshade check` prints and counts a warning, and it exits with 0 (observed with
`TS8082` on 2026-12-28 at `acba4a2a`). `typeshade sync` and the Vite plugin print the notes and the errors of a file and no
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
- File size: `narrowing.ts` has 522 lines and is in `scripts/file-size-baseline.json`. A line added
  there needs a move out of it first, in a commit of its own.
- Compile time and bundle size: to be measured by the implementation.
- Dependencies and tools: none.
- Validation, output: the WGSL, GLSL and CPU text of the 242 shaders and of generated programs is
  byte-identical to `main`.
- Validation, warnings: both halves give the same warnings at the same place. The 242 shaders give
  none.
- Downstream: the two entries of `downstream`. Their effort is unknown.

### Independent review record

Three Claude agents that did not write the proposal reviewed it. A and B reviewed `836482d5` on 2026-12-28. The owner chose
the warning before these reviews, from the example, the 400-program counts and the three choices.
No finding is open.

Reviewer A, a stronger model, ran about 70 programs on the prototype:

1. **High.** The remedy `k ?? 0.` binds wrongly beside an operator, and `new V()` does not compile
   for a write target, an interface or a constructor with arguments. Answer: fixed, in "The text".
2. **High.** The compiler could carry the flag for the two neighbours, so a warning there conflicts
   with OD-3, OD-12 and OD-13. Answer: kept, with the text corrected. The orchestrating session asked
   for them where the same mark covers them. The alternative on `main` is silence. The gaps stay
   open in #3238 and #3153. The orchestrating session closed the finding on
   2026-12-28 for this reason: the alternative today is silence, and the warning ends by itself when
   the compiler reads the flag. It tells the owner about both forms.
3. **Medium.** `for…of` and `.length` on a cleared array are silent. Answer: fixed, in "Known
   limits".
4. **Medium.** The exemption of a list assignment goes by bare name over the file. Answer: fixed,
   in "Known limits".
5. **Medium.** The subject `A call` stood beside an editor error on the same mistake. Answer: fixed.
   The subject is gone, and the form is a known limit.
6. **Medium.** "One warning per value and call" was not defined for copies, two calls and loops.
   Answer: fixed, in "Where and how often" and in "The text".
7. **Low.** More false warnings, `k as f32`, and the rule for imports. Answer: fixed.

Reviewer B checked the record and the process:

1. **High.** The document held no review record. Answer: fixed, by this section.
2. **High.** The value stays wrong after the warning, which OD-13 speaks against. Answer: fixed, as a
   cost in "False warnings, a cost". A line under "Costs observed" of OD-13 needs its own pull
   request, and the orchestrating session decides it.
3. **Medium.** "#3277 made each place" was too strong. Answer: fixed.
4. **Medium.** The 400-program count has no provenance. Answer: stated under "Why".
5. **Medium.** The file size of `narrowing.ts` was missing. Answer: fixed.
6. **Low.** Long sentences, the citation of Rule 12.3, the place of the warning for a copy, and the
   date of an observation. Answer: fixed.

The five questions of `README.md`, from both reviews:

- What an author learns: one code, and that TypeScript's narrowing outlives a call.
- Whether the compiler can do it: not for a read of the value alone. For the two neighbours, yes.
- Conflicts: finding A2 and finding B2.
- One example before and after: `return k + 1.;` is silent today and gets one warning. The emitted
  text does not change.
- What it removes: nothing.

After these reviews the orchestrating session asked for one change on 2026-12-28: an ordinary setter
must not be warned. "A store of a plain name", the count table and "False warnings" hold it. The
prototype was changed and measured again. The matrix, the 242 shaders and 18 programs on the test for
a plain name gave the text of `main`.

Reviewer C, a stronger model, read only the diff of that change on 2026-12-28 and ran 42 programs:

1. **Medium.** A cleared field whose name stands in a list assignment reaches the setter with no
   warning, and then the read of `k` is silent too. Answer: fixed, in the text of "A store of a plain
   name". The cause is the known limit on list assignments.
2. **Low.** "The result of an operator" was too wide, `boolean` was not taken as a plain type, and a
   later call that sets the value again was not listed. Answer: fixed.

It found no other hole, and the text of its programs is that of `main`. The answers to its findings
had no further review.

### Approval and plan record

- Decision: the owner chose the warning on 2026-12-28 (Owner's decisions). The answer covers the merge
  (OD-14, change 4), which the orchestrating session performs after the reviews and the required
  checks.
- Merge reference: pull request #3310. Git records the merge commit.
- Approved scope: the warning `TS8083` as "What changes" states it.
- Responsibility: the session that wrote this proposal implements it in a second pull request. No
  schedule is agreed.
- Required validation: the list under "Draft impact estimate" and the required checks.

### Configuration and validation record

The accepted revision is the one of the merge commit `29df58f5` (#3310). Pull request
[#3315](https://github.com/typeshade/typeshade/pull/3315) implements it. Its first commit
(`2fcbeaad`) moves the jump targets out of `narrowing.ts`, with no change of behaviour. Its body
lists the checks that ran, the reviews and what did not run.

Observed on 2026-12-28, against `29df58f5` and again against `5d925585` after a merge of `main`:

- The matrix gives the counts above: 50 wrong and 100 right programs are warned, and 2 wrong ones
  are silent. The WGSL and GLSL text of all 336 programs is that of `5d925585`.
- The 242 `*.shade.ts` files get 0 warnings, and their WGSL and GLSL text is that of `5d925585`.
- `src/compiler/ts/lower/optional-values/cleared-read-warning.test.ts` pins each warned and each
  silent form, the text, and the same warnings at the same place in both halves, also in a file that
  imports another.

Deviations:

- Closed. The text gives only the test in three more cases: a place that the program writes into or
  calls a method on (`(w.d ?? vec2()).x = 3.` does not compile), an element of a list, and a shorthand
  property (`{ k }`).
- Closed. A closure that reads a `let` which a call outside it cleared stays silent also when it is
  written after the call. The
  editor reports TS18048 on each such read, as for a closure written before the call.
- Closed. One more false warning was found. The walk of #3277 follows a call by its name, so another
  function of that name in the file, which clears a value of the same name, counts too.
- Closed. Where the text of the call or of the write is longer than 40 characters or has more than one
  line, the subject names the line: `The write on line 6`.

- Closed. The known limit on a `const` that names a cleared object is wider than its example. It holds
  also for an array (`const q: array<f32, 2> = p.a`) and for an object inside a cleared one
  (`const u = z.o.i`).
- Closed. For an equality of a chain, `w.v?.x === n`, the text names the chain, and the test is
  `w.v != null`, since an absent `w.v` is what makes it absent.
- Closed. `(c ? w.v : w.v)?.v ?? 5.` was a known limit, and it is warned: a choice of objects reads no
  flag, so the read of `w.v` meets the two conditions.
- Closed. One more known limit: a copy that a test found absent, on that path
  (`if (h !== undefined) { … } return h === n;`), is compared by its value.
- Closed. The silent stores hold also a list and the result of a builtin, such as `vec2(3.)`.

Compile time and bundle size are in the body of #3315.

Pending: the two entries of `downstream`.

## What it owes downstream

The compiler's own diagnostics carry the new text, so the site and the editor owe no behaviour.
Each owes the new code where it keeps a table of codes:

- `typeshade.github.io`: the table of diagnostic codes, and the pages that quote surface §76.
- `vscode-typeshade`: the skill's `references/diagnostics.md`.

Neither repository was searched.
