---
id: '0159'
title: An author can write `number` and `boolean` as types; `number` reads as "inferred from its uses"
status: implemented
rules:
  - '4.6'
surface:
  - 28
exports: []
exports-removed: []
codes: []
examples: []
names: []
downstream:
  - repo: typeshade.github.io
    what: The constructs page and the page that lists TS8002 refusals stop naming `number` and `boolean` as refused; the learning path's text on widths says that `number` is inferred and that `f32`, `i32` and `u32` fix a width; compiler-changes.md records 0159
  - repo: vscode-typeshade
    what: The skill's list of refused TypeScript types drops `number` and `boolean`; compiler-changes.md records 0159
---

**Document control**

| Field                         | Record                                                                                                                                                                                                                                |
| ----------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Identity and status           | Proposal 0159, `status: implemented`. The front matter is the identity and lifecycle authority.                                                                                                                                       |
| Date and attribution          | 2026-12-02, UTC (the drafting date). A Claude Code agent drafted it. The direction is the owner's, relayed by the orchestrating session `session_017fz53SGjwDwHVKa9RHKiEm` (Owner's decisions). The owner has not yet read this text. |
| Applicability / Effectivity   | `src/compiler/ts/` (the type reader that raises `TS8002` for `number` and `boolean`), `src/language-service/`, `docs/language-design.md` Rule 4.6, `docs/use-typeshade-surface.md` §28. No release version is assigned.               |
| Review baseline               | `origin/main` at `db2979bf9bb9da4e1ac0148f04487e7ac79abf9d`. Every fact below was checked in a worktree of that commit.                                                                                                               |
| Review and revision authority | No PR is assigned yet. Git records revisions. PR review and merge records establish decisions.                                                                                                                                        |

## What changes

**Fact** (probe of `bothHalves` from `src/testing/both-halves.ts`, `origin/main` at the commit above, 2026-12-02). Both halves refuse every written `number` and `boolean` with the same `TS8002`, and they give the same text:

| Program                                                          | `compile()` and the editor                                                                                       |
| ---------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------- |
| `const a: number = x * 2` (local)                                | `TS8002: A number on the GPU has a width. Write f32 for a float, i32 or u32 for an integer.`                     |
| `function g(a: number)`, `function g(x: f32): number`            | the same `TS8002`                                                                                                |
| `class P { a: number = 0 }`                                      | the same `TS8002`, then three `TS8003` ("cannot assign f32 to number", "return type mismatch … got number")      |
| `const a: number[] = [1, 2]`, `declare const u: uniform<number>` | the same `TS8002`                                                                                                |
| `const b: boolean = x > 0`, `function g(b: boolean)`             | `TS8002: TypeShade spells the boolean "bool".`                                                                   |
| `function g(a) { … }` (no annotation)                            | compiler: `TS8002: Parameter "a" requires a TypeShade type annotation.` Editor: the same, plus `typescript 7006` |
| `function g(x: f32) { return x + 1; }`, `let n = 3`              | accepted by both; the types are inferred                                                                         |

**Proposal.** Rule 4.6 changes from a refusal to a meaning.

1. `boolean` written as a type means `bool`. It names the same type, on every target.
2. `number` written as a type means "the type is inferred from its uses" (OD-7). It stands where the annotation would stand. It reads as if the author had left the annotation out where the language accepts that.
3. `number` where the language accepts no omitted annotation reads the same way, and the inference of OD-7 decides. A parameter is decided from the places that call the function. A struct field (a class field, an interface field, a field of a uniform or storage struct) is decided from the places that assign or read it, and is `f32` where none decides.
4. `f32`, `i32`, `u32` and `f64` stay. They fix a width. An author who writes `number` gives up the width choice to the compiler.

**Proposal.** `number` is never refused for a missing width. Where no use decides, the compiler chooses `f32` (OD-7). `reflect()` reports the width the compiler chose for any value that reaches a binding, an entry parameter or result, or a uniform or storage field, so the host sees a layout and never `number`. A layout does not forbid the choice, since the compiler fixes it before the layout is read.

Refusals that remain, each with its remedy:

| Position                                                      | Refusal                                                                | Remedy                               |
| ------------------------------------------------------------- | ---------------------------------------------------------------------- | ------------------------------------ |
| A `number` value whose uses in one function demand two widths | The refusal that OD-7 already gives for a value with conflicting uses. | Write the width, or split the value. |
| A `number` that one use makes an integer and that `/` divides | The refusal of OD-7 (proposal 0134 question 6).                        | Convert with `f32(...)`.             |

**Decision (Q1).** The owner chose option 1 on 2026-12-02 with the words "추천안으로" (after the earlier "네" to accept B-4), relayed by the orchestrating session `session_017fz53SGjwDwHVKa9RHKiEm`: build the parameter inference from call sites. `number` as a parameter type and an unannotated parameter then mean the same thing. This accepts `function g(a) { … }`, which `compile()` refuses today with `TS8002: Parameter "a" requires a TypeShade type annotation.` The proposal states these rules for the cases that the decision leaves open. Rules 3 to 5 meet the review of 2026-12-02 (below).

1. **One call site, or call sites of one width.** The parameter has the width of the values the calls pass.
2. **Call sites of different widths.** The compiler compiles the function once for each set of widths the calls use, as it compiles a generic function (Rule 8.9, Rule 3.9). `scale(a, 2.0)` and `scale(i, 2)` give two functions. No call is refused for its width.
3. **No call site.** A function that no call reaches (a function the host cannot call either) has no use that decides. The compiler chooses `f32`, as OD-7 says where no use decides.
4. **An exported function.** A shader file that a compile starts from, and every shader file it imports, are one program (Rule 3.9). A call of an exported function from any file of the program is a call site, and rules 1 to 3 apply to it. A call from outside the program (a later program that imports the file) is not read, so a parameter that no call of the program decides is `f32` (rule 3). An author who needs another width writes it. A parameter of an entry point or a kernel function is inferred from the uses in its body only, since its calls come from the pipeline or the host, and is `f32` where none decides.
5. **A recursive function.** The width of a parameter of a call cycle is the width the calls from outside the cycle pass. The calls inside the cycle must agree with it, or the compiler compiles the cycle once for each such width. Recursion itself stays under Rule 8.4 (proposal 0163 changes it).
6. **A value that conflicts in one function.** Where uses inside one function demand two widths of one value, OD-7's refusal stands (the row above). Rule 2 is the only place where two widths make two functions.

The owner's wording reaches the editor too: where the compiler gives a parameter a width, the editor's hover shows it.

## Why

**Fact.** A TypeScript developer writes `number` and `boolean` first. The gap register (item B-4) records for this refusal: "OD-7 does not require the refusal. The compiler could take `number` as \"inferred\" in a declaration."

**Decision.** The owner answered "네" on 2026-12-02 to the recommendation to accept B-4 (with B-3, B-5, B-2, B-1 and Q-1). The orchestrating session recorded the direction as: accept; `number` reads as "inferred from uses" (OD-7).

**Inference.** OD-12 (PR #1887) says that a form TypeScript accepts is not refused for the compiler's convenience. Rule 4.6's rationale ("`number` names none of them") is the argument that OD-7 removed: an author need not choose the width, and the compiler chooses `f32` where no use decides.

**Alternatives.**

- Keep the refusal and improve the message. This keeps the author's chore and contradicts OD-12.
- Make `number` an alias of `f32`. This adds a default type to learn and contradicts OD-7 ("there is no default type to learn").

## Owner's decisions

This proposal rests on these entries of `docs/owner-decisions.md`. It reverses none of them.

- OD-7: a number's type is inferred from its uses. `number` is the way to write "no choice made".
- OD-12 (merged as `d1b8d3b1` after the review baseline): a form TypeScript accepts is not refused for the compiler's convenience.
- OD-3: the compiler's work is not pushed onto the author. The inference is the compiler's.
- OD-9: a program need not translate one-to-one. `number` leaves no trace in the emit: the emit holds the inferred width.
- OD-8 is not touched.

## Why the compiler cannot do it

The compiler cannot accept `number` without a rule. Rule 4.6 is the rule that refuses it, and the compiler has no authority to read a refused form as another form. The author writes nothing new. The change adds no name, no code and no surface form. It removes a refusal and defines the meaning of two forms TypeScript already has. A name is added only if the owner asks for one: none is proposed.

## What it touches

- `rules: 4.6`. The rule text changes from "must not be written" to the meaning above. The `Enforced by` line names the new test file in place of `TS8002`'s first two sentences.
- Unannotated parameter. No `**Rule N.M.**` paragraph states the refusal `TS8002: Parameter "a" requires a TypeShade type annotation.`; `src/compiler/ts/honest-refusals.test.ts` and `src/compiler/ts/lower/function-signature-parameters.test.ts` pin it, and surface §28 mentions it. The proposal adds the acceptance of an unannotated parameter as a sentence of Rule 4.6, and §28 loses the mention.
- Editor divergence (tracked item). The editor reports `typescript 7006` for an unannotated parameter beside the compiler's one `TS8002`. After this change the compiler accepts the form, so the language service drops `typescript 7006` for a parameter of a `"use typeshade"` function, as it drops other checker errors the compiler owns (Rule 12.4), and a test pins it in both halves.
- `surface: 28`. The last row of the §28 table (`number`, `boolean`) moves out of "what TypeScript writes that the GPU has no word for". A row with the refusals that remain replaces it.
- `codes`: none. `TS8002` stays; two of its sentences change. No code is added, removed or renumbered.
- `names`: none. `number` and `boolean` are not in `src/__api__/author-names.md` (it lists `Number` and `Boolean`, the object types, and `bool`).

**Semantics on each target.**

| Target         | `boolean`      | `number`                                                                                                           |
| -------------- | -------------- | ------------------------------------------------------------------------------------------------------------------ |
| WGSL           | `bool`         | The inferred scalar (`f32`, `i32` or `u32`). The emit is the same as for the omitted annotation.                   |
| GLSL ES 3.00   | `bool`         | `float`, `int` or `uint`, as the inference gives.                                                                  |
| The CPU oracle | a JS `boolean` | The JS number, rounded and wrapped as the inferred type needs (Rule 11.7), the same as for the omitted annotation. |

**Host view.** `reflect()` reports the inferred width of any value that reaches a binding. A `number` never reaches a binding (above), so the host never sees `number` as a type.

**Both halves.** The editor reads TypeScript's `number` natively. The ambient library must give `f32` and `number` one assignability in the places where `number` is now accepted, so that the editor does not report a `TS2322` the compiler does not (the `numField` row above shows today's `TS8003` text: "cannot assign f32 to number"). The editor's `typescript 7006` for an unannotated parameter is a divergence found by the probe: the compiler gives one diagnostic, the editor gives two. It becomes a tracked item of this proposal (What it touches).

**Required validation.** A new test file for the rule with `bothTake` and `bothRefuse` from `src/testing/both-halves.ts`: each position of the table above, on the same source in both halves. The refusal sentences are measured once against Tint where a Tint error stands behind them (Rule 12.6, Rule 13.3); none does here, because the refusals are the compiler's own.

### Draft impact estimate

- **Known.** One reader of type annotations changes (`src/compiler/ts/`). The ambient type declarations in `src/language-service/` change for the `f32`/`number` assignability. The `TS8003` cascade in the `numField` row disappears as a result.
- **Estimate** (basis: the number of positions in the table, five; no measurement of the inference code): item 1 and `number` where an annotation may be omitted, a small change, about a day. Item 3 now needs the parameter inference and the specialisation of rule 2: large, about one to two weeks. The basis is the generic-function machinery (Rule 8.9), which it reuses, and the code size of the annotation reader, which was not measured; the size of the fixed-point step for cycles is **unknown**.
- **Compatibility.** A program that compiles today compiles the same. A program that was refused now compiles or gets a new sentence.
- **Decisions before acceptance:** none open. Q1 is decided (above).
- **Decision after acceptance (2026-12-02).** Decision rule 3 says a parameter with no call site is `f32`; the rule's first sentence says `number` is inferred from its uses. For an exported function that no call in the program decides, the two disagree: `export function at(xs: array<f32, 4>, n: number): f32 { return xs[n]; }` is refused under the first reading and compiles under the second. The owner chose the second ("승인", 2026-12-02, on the recommendation that rests on OD-12 and OD-7): the copy of an exported function that the host calls is inferred from the uses in its body, as an entry point's parameter is, and is `f32` where none decides. Rule 4.6, decision rule 4, states it.

### Independent review record

Reviewer: the orchestrating session's reviewer, 2026-12-02, reading the head before this revision. Verdict: blocked. Answers of the author, one for each finding:

1. Record the decisions with their words. Fixed: "네" and "추천안으로" are quoted with the date, relayed by the orchestrating session.
2. Drop "OD-12 not yet on main". Fixed: OD-12 is merged as `d1b8d3b1`.
3. Cite the register's content, not the unmerged PR. Fixed: the register's row is quoted.
4. Give the basis of each estimate. Fixed where known; the unmeasured part says so.
5. Close Q1 as option 1 and remove option 2. Fixed.
6. Define the inference for exported functions, recursive functions, and two call widths. Fixed: rules 2 to 5 of the decision. The recursion rule depends on proposal 0163 and says so.
7. A `number` struct field is not a refusal. Fixed: `f32` where no use decides (OD-7); the layout refusal is removed.
8. Name the rule or surface row of the unannotated-parameter refusal. Fixed: no rule paragraph states it; the proposal names its pins and adds a sentence to Rule 4.6.
9. Track the editor's `typescript 7006` divergence. Fixed: a tracked item in What it touches.

Re-review: the orchestrating session's reviewer, 2026-12-02, reading the head `821c567f`. Verdict: no blocking finding. One non-blocking note: reword the exported-function rule. Fixed: rule 4 of the decision now rests on Rule 3.9 (one program) and says which calls are read.

### Approval and plan record

The orchestrating session relayed on 2026-12-02 that the owner approved with the words "네 승인할게요", conditional on the independent review, which found no blocking finding (above). This agent did not see the owner's words; it records what was relayed. The status line is `accepted` in this pull request, and the agreement is the merge of this pull request (`changes/README.md`, The lifecycle). Responsibilities and milestones are not assigned. No duration or cost estimate is established.

### Deviations

Delivered by pull request #1905 at head `967e7c4a`. Each difference between the accepted text and the delivered work, with its disposition:

| #   | Difference                                                                                                                                                                            | Disposition                                                                                                                                                                                                                                                                                                                                                                                                      |
| --- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1   | An exported function's parameter reads `f32`; calls inside the program of another width are not read (decision rule 4).                                                               | Closed by #1929.                                                                                                                                                                                                                                                                                                                                                                                                 |
| 2   | An entry point's or kernel function's parameter reads `f32`; the uses in its body are not read (decision rule 4, last sentence).                                                      | Closed by #1929.                                                                                                                                                                                                                                                                                                                                                                                                 |
| 3   | A method and a local function read a `number` or unannotated parameter as `f32`; only file-level functions are inferred from their calls.                                             | Closed by #1930. A method (static or not) and a local function with such a parameter go through the copy path: the copy is keyed and named by the call's implicit widths and binds them in its parameters (`lower/class-methods/width-arguments.ts`, `lower/function/implicit-copies.ts`). A parameter with a default: see deviation 8, closed by #1946.                                                         |
| 4   | An integer-written literal argument takes the width of the typed `number` arguments of its call when they agree, else `f32`; the uses in the body do not decide it (decision rule 1). | Closed by #1930. Where no typed `number` argument decides, the copy marks the parameter open, keys its demands by a copy tag made from the copy's other widths, and takes the width the body's uses decide on the next pass. Where the typed arguments of the call agree, the literal still takes their width, since the body must then agree with it.                                                           |
| 5   | A recursive function's parameter (decision rule 5).                                                                                                                                   | Staged on proposal 0163, which changes Rule 8.4, as the accepted text says. The delivered work reads such a parameter as any other.                                                                                                                                                                                                                                                                              |
| 6   | The copy for the widths `f32, f32` is named `scale_f32_f32`, not `scale`.                                                                                                             | Closed by design: a compiler-internal name (Rule 8.9 naming).                                                                                                                                                                                                                                                                                                                                                    |
| 7   | A function that no call reaches is not emitted and its body is not checked.                                                                                                           | Closed by design: the emit holds no dead code (OD-9).                                                                                                                                                                                                                                                                                                                                                            |
| 8   | A method or local function parameter with a default (`k: number = 2`) reads `f32`; a call with another width is refused (found while closing deviation 3).                            | Closed by #1946. The copy of a method, a static function or a local function records the defaults of its parameters and lowers them against the widths the copy binds (`lower/function.ts`, `makeMember` and `makeLocal`). A default that the width of a call cannot hold is refused as for a file-level function. Open: the default of a local function that reads a captured local is lowered at module scope. |

### Configuration and validation record

Implementation: pull requests #1905 (Rule 4.6 and surface §28, the type reader, the tests; merged 2026-12-02), #1929 (the parameter inference of an exported function, an entry point and a kernel function; closes deviations 1 and 2), #1930 (a method, a local function and the width of a literal argument; closes deviations 3 and 4) and #1946 (a defaulted parameter of a method and a local function; closes deviation 8). All four are on `main`. The status moved to `implemented` on `main` at `8e39fa236`, 2026-12-21.

Disposition of the open row: deviation 5 (a recursive function's parameter) was staged on proposal 0163. Pull request #1937 delivers the call cycle of 0163. A probe of `bothHalves` at `8e39fa236` on 2026-12-21 took `function fact(n: number): f32 { return n <= 1 ? 1 : n * fact(n - 1); }` called with an `f32`, and the same function written for `i32`, with no diagnostic in either half. No test pins this form; the probe is the only evidence for it.

Checks that ran on 2026-12-21, on `main` at `8e39fa236` (bun 1.4.4, vitest 5.0.5): `bunx vitest run --project shared` over `src/compiler/ts/number-types.test.ts`, `src/compiler/ts/honest-refusals.test.ts` and `src/compiler/ts/lower/function-caller-decided.test.ts`, with the files of proposal 0164 (5 files, 182 tests): all passed. The functional checks of the implementing pull requests are in those pull requests.

Not delivered by this record: the site and the editor work (`What it owes downstream`) and the pins of the downstream repositories stay with their own records.

## What it owes downstream

- `typeshade.github.io`: search the constructs page, the TS8002 listing and the learning-path text on widths for `number` and `boolean`. Change each statement that calls them refused. Record 0159 in `compiler-changes.md`.
- `vscode-typeshade`: search the skill's list of refused types. Remove the two entries. Record 0159 in `compiler-changes.md`.

## Before and after

One program an author writes. Before this change, the compiler refuses it.

```ts
"use typeshade";
function scale(v: number, k: number): number {
  return v * k;
}
export function f(x: f32): f32 {
  return scale(x, 2);
}
```

- **Before:** `TS8002: A number on the GPU has a width. Write f32 for a float, i32 or u32 for an integer.` (three times: both parameters and the result), in both halves.
- **After:** the program compiles. The inference reads `f32` from the call `scale(x, 2)`. A second call `scale(i, 2)` with an `i32` makes a second copy of `scale` for `i32`. The unannotated form `function scale(v, k)` means the same. The WGSL has `fn scale(v: f32, k: f32) -> f32`.
