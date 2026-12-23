---
id: '0211'
title: An author sees where the size, the loops and the texture reads of a shader come from, with `typeshade explain`
status: implemented
rules: []
surface: []
exports: []
exports-removed: []
codes: []
examples: []
names: []
downstream:
  - repo: typeshade.github.io
    what: The page of the command's subcommands gains `typeshade explain`, in English and in Korean, with one report. Not searched. compiler-changes.md records 0211
  - repo: vscode-typeshade
    what: The skill's text on the command gains one line that names `typeshade explain` and `--format json`. No editor feature is owed. Not searched. compiler-changes.md records 0211
---

<!-- doc-refs: skip-file — a proposal names the files it will add, which this tree does not have -->

**Document control**

| Field                         | Record                                                                                                                                                                  |
| ----------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Identity and status           | Change 0211, `implemented`.                                                                                                                                             |
| Date and attribution          | 2026-12-23, KST (authorship). Written by an agent session for item 4 of issue #2638. This row is not an approval.                                                       |
| Applicability / Effectivity   | `src/cli/`, a new module of `src/core/` that only the command imports, and `src/core/passes/inline-small.ts`. WGSL and GLSL ES 3.00. No release version is assigned.    |
| Review baseline               | `main` at `3c4cac3e`. The prototype ran at that commit.                                                                                                                 |
| Review and revision authority | [PR #3026](https://github.com/typeshade/typeshade/pull/3026). Git records the revisions. The review and merge records of the pull request will establish the decisions. |

## What changes

Issue #2638 describes a program that took 2 to 3 seconds to link on one desktop driver stack (ANGLE on D3D11). Its author
found the causes by hand: a loop of 264 turns took about 1.3 s, and a colour function took about 0.8 s.

|        | An author who asks "what is big in this shader?"                                              |
| ------ | --------------------------------------------------------------------------------------------- |
| Before | Reads the emitted WGSL and GLSL, and removes parts of the source until the time changes.      |
| After  | Runs `typeshade explain src/map.shade.ts`, and reads functions, loops and lines of that file. |

### The report

The three samples are **prototype output** at `3c4cac3e`. The GLSL characters are estimates (Why, below). The layout is a proposal. Sample 2 is an excerpt.

**1. The program of the issue, in small.** A reviewer wrote this copy. It has a loop of 264 turns and a helper that costs much.

```ts
function resolveColour(v: vec3, m: f32): vec3 { /* three branches, and a loop of 12 turns at line 11 */ } // in fs, lines 17 to 19:
for (let i = 0; i < 264; i++) { a = a + resolveColour(a * f32(i), a.x); if (a.x > 9.) { break; } }
a = a + resolveColour(a.yzx, 0.1) + resolveColour(a.zyx, 0.45) + resolveColour(a.xxy, 0.7);
for (let i = 0; i < 2000; i++) { a = a * 0.99 + sin(a); }
```

```text
fs, @fragment, line 15

                                                WGSL    GLSL
  characters in the functions it reaches         993     870
  texture reads in one run, at least               0       0
  texture reads in one run, at most                0       0

  loops        turns  at most in one run         WGSL         GLSL  why it stays a loop
  line 11         12                3204       1 loop       1 loop  more than 8 turns
  line 19       2000                2000       1 loop       1 loop  more than 8 turns
  line 17        264                 264       1 loop       1 loop  more than 8 turns

  functions                  line  at most in one run       WGSL       GLSL  called at line; in the text
  resolveColour                 6                 267   510  51%   457  53%  17, 18 (3 times); 1 function
  fs                           15                   1   483  49%   413  47%  the entry
  no source line known                                    0   0%     0   0%
```

The helper is half of the text, runs up to 267 times, and holds the loop with the most turns.

**2. Texture reads, and a loop that is written out.** `tap` reads a texture once. The loop of line 12 has a `continue` and a `break`.

```text
  texture reads in one run, at least               4       4
  texture reads in one run, at most               17      17

  loops        turns  at most in one run         WGSL         GLSL  why it stays a loop
  line 12         10                  10       1 loop       1 loop  more than 8 turns
  line 10          4                   4  written out  written out
```

**3. Two targets that differ.** In `examples/gallery/rt-renderer-class/rt-renderer-class.shade.ts`, the loop of line 359 has 96 turns, at most 1152 in one
run. The WGSL holds it once and the GLSL twice, because the compiler wrote two versions of `Scene.raymarch`. The emitted text confirms it. `Scene.sample`,
which that loop calls, has 1250 characters (10%) in WGSL and 2542 (18%) in GLSL.

### What each number means

- **Characters.** The text of the functions that the entry reaches, before any minifier. Text belongs to the function that the author wrote it
  in, also after inlining. The rows add up to the total.
- **No source line known.** Text that the compiler cannot trace to a line. It holds what the compiler adds, such as the emulated `f64`
  functions, the loops that it writes for `map` and `reduce`, and conversions of optional values. It can also hold code that the author wrote.
- **Turns.** The most turns each time the loop starts. **At most in one run** counts them through all enclosing loops and calls, in one run of
  the entry. For a function it counts its calls. Every branch counts as taken.
- **1 loop, 2 loops.** How many times the text holds the loop. **Written out**: the text holds no loop, and the body stands once for each turn.
- **Called at line; call sites inlined.** The calls in the source, and how many calls the inliner replaced. When a target has two versions of
  the caller, each counts. A loop that is written out later repeats the body, and this number does not count that.
- **Texture reads.** Two bounds, and not the fewest and the most. Sample 2 says 4 and 17. By hand, a run makes 5 to 16.

### Rules of the report

1. It names functions, loops and lines of the source. An arrow function is named by its line. No generated name or text appears.
2. It says `unknown` for a number that the compiler does not have, with the line and the reason, such as "the compiler cannot count its turns".
3. It gives no milliseconds and no advice. A driver may still unroll a loop that TypeShade keeps, and the help text says so.
4. Loops are sorted by their turns in one run, unknown first, and functions by characters. The text shows the largest functions and counts
   the others. JSON gives all.
5. A target that cannot hold the program has its reason in place of numbers.
6. It names, with "not reported yet", each function that a host calls as a kernel and the WebGL2 pass program of each `@compute` entry.
7. It has no limit that fails a build, no comparison of two versions and no hint in the editor. It does not read a build's emit plugins.

### The command

`typeshade explain [--format text|json] <paths...>`. Paths are read as `typeshade check` reads them, and at least one is
required. A file with an error prints the diagnostics of `check` and exits with 1. A cost never changes the exit status.
A bad option exits with 2. The JSON has a `version`, which starts at 1 and follows the rule of `typeshade check --format json`: only a change
that can break a reader raises it. It holds, for each file and entry, a record for `wgsl` and for `glsl`, or the reason that the target refuses. `null` means unknown.

- `characters`, `noSourceLine`, and `textureReads` with `atLeast`, `atMost` and the reasons of an unknown.
- `loops`: `file`, `line`, `turns`, `atMostInOneRun`, `form` (`loop`, `written-out` or `removed`), `why`, and `copies`, which counts the loops in
  the text and is 0 for the other two forms.
- `functions`: `name`, `file`, `line`, `calledAt` (a file and a line each), `atMostInOneRun`, `characters`, `emittedFunctions` and `callSitesInlined`.

### One report with `explain(f)` of X4

`docs/dx.md` (principle 2) promises one door, an `explain` report. X4 of `docs/roadmap.md` is the part that says where a call
runs, why, and what crosses between the CPU and the GPU. This change delivers the part `entries`, from the file alone. X4 adds `calls` to
the same record and command, with the functions that a host calls as kernels. `explain(f)` in host code then returns that record for one function.
X4 keeps its own proposal.

**A tension with principle 2.** It says: "The generated code is never the explanation." A count of emitted characters measures generated
code. The issue asks for it, since a driver compiles that text. The report resolves it so: it uses the count as a measure, divides it over the
author's functions, and shows no generated text or name. This passes the principle's own test: no reader needs the emitted WGSL to understand the
report. The owner sees this reading with Question 1.

## Why

### What the compiler knows and loses

**Prototype**, run on 2026-12-23 (KST) at `3c4cac3e` with Bun 1.5.0, on a copy of `src/` outside the tree. It read the 105 shader files of
`examples/gallery/` and three programs of the reviewer.

| Number                                    | Today                                                                                                                                                                                                                                                                               | What it needs                                                                     |
| ----------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------- |
| Turns of a loop                           | Known for many. The front end records `counted`. `analyzeLoop` (`src/core/passes/opt/unroll/trip-count.ts`) counts a loop with an integer counter, constant bounds and at most 1,024 steps. Others are `unknown`: an `f32` counter, most `while` loops, a bound that is a variable. | Nothing                                                                           |
| Whether and why a loop stays              | Known. A loop keeps its source span to the end. For an absent loop, text from its body means "written out". The unroller's own tests give the reason, and a separate test says whether its turns are known.                                                                         | Nothing                                                                           |
| Turns and calls in one run; texture reads | Computed: the first from the source program, the second as two bounds from the final program                                                                                                                                                                                        | A new walk, in the command                                                        |
| Which function text came from             | Statements and calls carry a span, and other expressions do not. An inlined one-line function loses its origin.                                                                                                                                                                     | The command gives each expression the span of its statement before the passes run |
| Call sites inlined                        | Lost                                                                                                                                                                                                                                                                                | The inliner records it, only when the command asks                                |

- **Turns.** A script ran the header of each `for` loop of the emitted GLSL, 45 loops in the gallery. For 41 it gave the turns of the report.
  The other 4 depend on a value that is not in the text, and the report says unknown for them.
- **Written out.** The report and the unroller agreed on all 29 pairs of an absent loop and a target. No loop was "removed", so that form is not tested.
- **One run.** The walk of the source and a walk of the final program agreed on all 89 pairs of a loop and a target. **Bytes.** The added spans changed no emitted byte, on each target that a file emits, in all 105 files.
- **Origin.** In sample 3 the WGSL text with no source line fell from 33% to 15% with the spans. Reading a temporary's origin from its value
  lowered it to 5%. In 38 of 279 pairs of an entry and a target it is more than 10%. 24 of the 38 are `fp64-*` examples, up to 88%. The others use array
  methods (39% in `array-methods`), optional values (36% in `null-values`), generic classes and similar forms.
- **GLSL characters.** The prototype takes 40 for the header of each function. The command must count the emitted text (Tests, 1).
- **Limits of a function's share.** When the compiler merges one value of two functions, the text belongs to one of them. A function whose value the
  compiler computed has 0 characters. The share does not say how much smaller the program would be without the function.

### Alternatives

- **An option of `compile()`.** The issue asks for this or a command. It adds a public type that every host sees, and its code reaches
  every bundle that holds `compile()`. A tool reads `--format json`.
- **Hints in the editor.** They need a full lowering for both targets while the author types. They can read the same record later.
- **A cost in milliseconds.** It belongs to a driver and a device, and `docs/computing-platform-plan.md` reports no number without a measurement.
- **More fields in `optimizerReport`.** It compares optimizer levels for a compiler developer, reads WGSL only, and knows no entry and no line.
- **The size of each emitted function.** In the program of sample 3 it shows six functions, and `Scene.sample` is none of them.

## Owner's decisions

- OD-3: a shader author writes nothing new. A cost that the compiler can lower is a compiler issue, and the report is its evidence.
- OD-6: nothing is released, so the shape of the JSON can still change.
- OD-13: nothing is left out with no word: a number that is not known, a function that is not covered and a target that refuses are each named.
- OD-14: the new subcommand is a name that an author types, so the owner sees it first (Question 1).
- OD-21: the work is done by a command, before the browser. OD-18: a rise of a bundle in M2 follows that entry.

This proposal reverses no entry.

## Why the compiler cannot do it

Not applicable: the proposal adds no author-facing name of the language, no rule, no diagnostic code and no surface form. It adds a subcommand.
The compiler already lowers the cost that it can prove. Which part of the program to change is the author's choice.

## What it touches

- `src/cli/`: a new file for the command, the `USAGE` text and `parse-args.ts`. `src/core/`: a new directory that only `src/cli/` imports.
- `src/core/passes/inline-small.ts`: a record of each call site that it replaces, made only on request.
- `README.md`, `docs/dx.md`, `docs/roadmap.md`, `docs/computing-platform-plan.md`, `docs/use-typeshade-plan.md`, `src/AGENTS.md`, `src/cli/AGENTS.md`. `downstream`: the two repositories that describe the command.

### Milestones, one pull request each

1. **M1.** The command, both formats, the entries, the loops, and the turns and calls in one run. No pass changes.
2. **M2.** Characters for each function, and the call sites inlined.
3. **M3.** The two bounds of the texture reads, with `unknown` and its reason.

### Tests

1. For each example, the rows of an entry add up to the length of the emitted text of its functions, on both targets.
2. For each example, the emitted bytes are the same with the record and without it.
3. For each loop, `copies` equals the `for` loops of the emitted text that came from it, and running the emitted header gives its turns.
4. The reads that the CPU oracle makes lie inside the two bounds, for each input of small programs with `break`, `continue`, an early return and `?:`.
5. No line of the text report holds a name that the source does not have, over all examples.
6. A program with an unknown count, one with a target that refuses, and one with a host-called function each give their sentence.

### Draft impact estimate

- **Bundle size.** M1 and M3 add nothing to a browser bundle, and a test holds that. M2 adds the inliner's record to each bundle that holds the
  inliner. Its bytes are not measured. The pull request of M2 states them.
- **Risk.** A later pass can drop a span. The text then moves to "no source line known", and no total becomes wrong. No shader file, emitted text or host changes. Duration: not estimated.

### Question for the owner, answered

Answer, 2026-12-23 (KST): yes, `typeshade explain`.

1. **Is `typeshade explain` the name, shared with the `explain(f)` of X4?** Recommendation: yes. `docs/dx.md` already
   promises one `explain` report. Example: `typeshade explain src/map.shade.ts` prints the loops now, and after X4 the same command also prints
   "`blur` runs on the CPU, because line 9 reads `out[i - 1]`". The other choice is a second word for the cost, such as `typeshade cost`. An author
   then learns two words for one report. The name can change until the first release (OD-6).

### Independent review record

Reviewer: an agent that did not write the proposal. Date: 2026-12-23, KST. Revision: the draft at `main` `3c4cac3e`. Verdict: not ready until
findings 1 to 4 are fixed. The author checked each finding with the prototype, and each one holds.

| #   | Finding                                                                                                                                      | Answer                                                                                                                   |
| --- | -------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------ |
| 1   | Blocking. A costly helper called in a loop of 264 turns is not findable.                                                                     | Fixed: calls at most in one run, and the lines of the calls. Sample 1                                                    |
| 2   | Blocking. "more than 8 turns" is printed for loops that the compiler cannot count, and the check of 57 pairs compared the same mixed reason. | Fixed: a reason of its own. The check is withdrawn, and one that runs the emitted headers replaces it                    |
| 3   | Blocking. The texture read range is a bound: 4 to 17 reported, 5 to 16 by hand.                                                              | Fixed: "at least" and "at most", and Test 4 is a containment. For a GLSL `?:`, the lower bound now takes the smaller arm |
| 4   | Blocking. "Written by the compiler" includes the author's code.                                                                              | Fixed: "no source line known", with what it holds and corrected numbers                                                  |
| 5   | The limits of `analyzeLoop` are not stated.                                                                                                  | Fixed: in the table of Why                                                                                               |
| 6   | "Inlined 5 times", where the text held 8 bodies.                                                                                             | Fixed: "call sites inlined"                                                                                              |
| 7   | Loops are not sorted, no sample has a written-out loop, and `copies` has no meaning for one.                                                 | Fixed: sorted, sample 2, and `copies` is 0                                                                               |
| 8   | The JSON has no version, and `functions: number` is unclear.                                                                                 | Fixed: `version`, and `emittedFunctions`                                                                                 |
| 9   | The tension with principle 2 of `docs/dx.md` is not named.                                                                                   | Fixed: named, with its resolution, under X4                                                                              |
| 10  | M4 exceeds the issue.                                                                                                                        | Fixed: M4 is removed, kernels go to X4, and rule 6 names what is not reported                                            |

### Approval and plan record

The owner approved this proposal in the project conversation on 2026-12-23 (KST). The agent had shown sample 1 before and after, the reading of principle 2
and the two names. It asked whether to approve the name `typeshade explain`, to merge this file as `accepted` and to start the implementation. The owner answered: "네" (yes).
The approved scope is M1 to M3, one pull request each. The merge of PR #3026 records the acceptance.

### Configuration and validation record

**M1 is delivered** (PR #3066): the command, the text and the JSON, the entries, the loops, and the turns and calls in one run. **M2 is delivered** (PR #3077): the
characters of each function on both targets, and the call sites inlined. **M3 is delivered** (PR #3094): the two bounds of the texture reads on both targets. The work of
this repository is complete, so the status is `implemented`. The downstream work of the front matter is still owed.

| Item               | Where                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| ------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Numbers            | `src/core/explain/`, which only `src/cli/` imports. The recursion lowering keeps the functions of a cycle as written (`src/core/passes/recursion/written.ts`), and no lowering changes                                                                                                                                                                                                                                                                                                                                                                                      |
| Command            | `src/cli/explain/`, `src/cli/run.ts`, `src/cli/parse-args.ts`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| Tests 2, 3, 5      | `src/cli/explain/examples.test.ts`, over each `*.shade.ts` of `examples/`: the marks change no emitted byte, the copies, the turns of the emitted headers, and names against the source                                                                                                                                                                                                                                                                                                                                                                                     |
| Test 6             | `src/cli/explain/explain.test.ts`, with the snapshots of sample 1; `src/core/explain/*.test.ts` for each form of a function and each reason                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| Bundles            | `src/cli/explain/boundary.test.ts` holds that no module outside `src/cli/` reaches the new code. No budget changes. A bundle that holds `compile()` grows by 301 bytes, minified                                                                                                                                                                                                                                                                                                                                                                                            |
| Characters         | `src/core/explain/`: `owners.ts`, `tags.ts`, `shares.ts`, `characters.ts`. The backend's own writer emits each function two times: as it is, and with marks where the owner of the text changes. The text without the marks must equal the first one                                                                                                                                                                                                                                                                                                                        |
| Call sites inlined | `src/core/explain/inlined.ts` gives the inliner a callback and compares the calls before and after each step                                                                                                                                                                                                                                                                                                                                                                                                                                                                |
| Tests 1, 2         | `src/cli/explain/examples.test.ts`, over each example and both targets: the rows against the functions of the emitted text, and the emitted bytes with the marks and the record. `src/core/explain/characters.test.ts` has one small program, counted by hand, for each case that moves text                                                                                                                                                                                                                                                                                |
| Bundles of M2      | `typeshade/emit` 141,449 to 141,445 gzip bytes, `typeshade/fuse` 133,705 to 133,701. The others keep their sizes. No budget and no ceiling is edited                                                                                                                                                                                                                                                                                                                                                                                                                        |
| Texture reads      | `src/core/explain/texture-reads.ts` walks the lowered functions of each target, and `flow.ts` adds the paths. The turns come from `turns.ts` and `runs.ts`, and `count.ts` keeps the reasons                                                                                                                                                                                                                                                                                                                                                                                |
| Test 4             | `src/core/explain/texture-reads.test.ts`: small programs with bounds counted by hand, and 200 runs of each on the CPU oracle with random inputs and a texture that counts. `src/cli/explain/examples.test.ts`: each entry of the examples that the oracle can run, on both targets. `src/testing/observed-reads.ts` runs them and uses no code of `src/core/explain/`. The oracle runs the lowered program and not the emitted text, so two cases are held by numbers counted by hand alone: the reads of a storage buffer in GLSL, and an argument that the writer repeats |
| Bundles of M3      | No bundle of `scripts/bundle-budget.json` changes its size                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  |

Deviations of M1 from the text above. Each one was reviewed with PR #3066 and is closed.

1. The JSON has more fields: `unknown` (the lines and reasons) on each row, `alsoAt` and `byCompiler` on a loop, `notReported` and `reachedByNoEntry`
   on a file, and `diagnostics` and `notListed` on the report. The text shows them too: the functions that no entry reaches, and the errors and warnings of `check`.
2. The text shows 12 functions, and the entry is always one of them.
3. A loop that the compiler wrote, such as the one of `reduce`, is listed at the line of the call with `*`. The functions of a recursion run in such a loop, which is
   listed at their lines. They keep their own rows, loops and call lines, and their runs are `unknown`. A loop that calls into the recursion or returns has no `for` of
   its own in the text: its turns are steps of the `*` loop. Its `form` is `in-recursion`, a fourth value, with `copies` 0. For this, the recursion lowering of the front end
   keeps the functions as written, under a symbol key that no JSON holds. When a copy of the program loses them, the command stops with an internal error. So M1 touches a pass, where the plan said that no pass changes.
4. The span of each expression, which the table of Why gives as a need of M2, is set in M1 already. It is how a loop of the emitted program leads back to its source.
5. GLSL is judged for each entry, as the entry's own program. One entry can therefore have GLSL numbers where `compile()` gives no `glsl` for the file.
6. A file with an error does not stop the report of the other files. The text prints its diagnostics last, and the exit status is 1.
7. Loop turns are `unknown` when the body writes the counter, where the front end records a count. The report trusts no such count.
8. A `const` that holds an arrow function gives its variable name, where rule 1 names an arrow function by its line. An arrow function with no variable is named by its line.
9. `why` reads the emitted loop first. A loop with `unknown` turns can say "more than 8 turns", when each of its copies in the text has a known count.

Deviations of M2 from the text above. Each one was reviewed with PR #3077 and is closed.

1. The inliner holds no record. `inlineSmall` has one loop, and it calls an optional callback after each step. Only the command gives one.
2. The text of an entry in GLSL is `main()`, and the function that `main()` calls when the entry returns early. Its `in` and `out` declarations are not counted,
   as a struct or a binding is not. The replica has 989 characters in WGSL and 871 in GLSL, where the prototype gave 993 and an estimate of 870.
3. A function that only the GLSL text holds, such as the helper of an integer division, counts under "no source line known". So does the loop that runs a
   recursion, except the text in it that has a line of the source.
4. "Called at line" and "in the text" are two columns. When the two targets differ, "in the text" gives each. The text sorts by the first target that has
   numbers, and the JSON sorts each target by its own characters.
5. When a node has lost its span, its text belongs to the function of the statement around it, or to the one function that its parts came from.
6. Where a mark would change the emitted text, the characters belong to the function of the call around them. The examples have four such places. Each is the
   name of a reference that a function passes on, in the WGSL of `capsule-corp-namek-class`. A test holds the number. An error in this step is not hidden: the command stops.
7. A call counts for each version of its caller that exists when the inliner runs, such as a specialized copy. The GLSL backend writes the two versions of
   `Scene.raymarch` in sample 3 after that, so the report gives `Scene.sample` 1 call site inlined on both targets, and its text counts in both versions.
8. In the JSON, each function and each entry has an `id`, because two functions of one line can have one name. The `id` is unique in a file of one report.
   `inRecursion` says that the text of a function is in the loop of its recursion. The text says so in "in the text".

Deviations of M3 from the text above. Each one was reviewed with PR #3094 and is closed.

1. "Every branch counts as taken" holds for turns and calls. For the texture reads, "at most" takes the larger arm of an `if`, a `switch` or a `?:`, because one
   run takes one arm. So the bounds can be closer than those of the prototype, such as the 4 and 17 of sample 2. The source of sample 2 is not in the tree, so it was not run again.
2. A `discard` can end a run, and "at least" counts it so. A GPU can also go on after it as a helper invocation, and "at most" counts that.
3. The bounds follow the emitted code, so a read that the compiler merges or removes does not count. A `?:` with an implicit level of detail in an arm runs both arms on both targets.
4. The JSON has `includes` in `textureReads`, and the text prints it as a sentence. It says that a count includes the reads of storage buffers in GLSL, or the read that
   the compiler adds for `f64` numbers. Neither is a texture of the source, and without the sentence the number would mislead.
5. When GLSL spells a builtin with an argument more than once, a read in that argument counts each time, as the emitted text makes it. Examples are `pack4x8unorm` and the `%` of two floats.
6. "At least" is never unknown. A loop whose turns are not known counts 0 turns in it.
7. `texture_external` and `textureSampleBaseClampToEdge` are not supported yet by the compiler, so no test holds them.
8. GLSL carries a `continue` inside a `switch` of a loop in a variable, and the walk does not follow it. The bounds stay true, but they are wider than in WGSL.
   A loop of 12 turns with 3 reads before such a `continue` and 1 read after the `switch` gives 12 to 36 in WGSL and 0 to 48 in GLSL. The README says so.

Open: a generic function, a member of a generic class, or a function that takes a function is not in the compiled program when nothing calls it. The report does not name
it, and it says so in one sentence, `notListed` in the JSON.

## What it owes downstream

The front matter names the work of `typeshade.github.io` and `vscode-typeshade`. Neither repository is searched yet.
