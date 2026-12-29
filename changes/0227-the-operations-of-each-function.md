---
id: "0227"
title: An author sees which function of a shader computes most, in the report of `typeshade explain`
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
    what: The report on the page of the command, and what the coding-agent section says that `explain` counts, in English and in Korean. Not searched. compiler-changes.md records 0227
  - repo: vscode-typeshade
    what: The skill's text on the cost of a shader says that the report counts operations. No editor feature is owed. Not searched. compiler-changes.md records 0227
---

<!-- doc-refs: skip-file — a proposal names the files it will add, which this tree does not have -->

**Document control**

| Field                         | Record                                                                                                                                                                              |
| ----------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Identity and status           | Change 0227, `implemented`.                                                                                                                                                         |
| Date and attribution          | 2026-12-29, KST (authorship). Written by an agent session after the owner asked to improve `explain`. This row is not an approval.                                                  |
| Applicability / Effectivity   | `src/core/explain/`, `src/compiler/explain/`, the command `typeshade explain` and the tool `explain` of `@typeshade/mcp`. No shader output changes. No release version is assigned. |
| Review baseline               | `main` at `00c1dfd4`.                                                                                                                                                               |
| Review and revision authority | Git records the revisions. The review and merge records of the pull request will establish the decisions.                                                                           |

## What changes

The report of change 0211 gains two counts, `math calls` and `arithmetic`, of the compiler's last program before it is written as WGSL or GLSL. They stand in three places: for the entry, for each function and for one turn of each loop. For the entry, the count of the source stands beside the count of the emitted shader.

|        | An author asks "is my code wasteful, or did the compiler miss something?"                                               |
| ------ | ----------------------------------------------------------------------------------------------------------------------- |
| Before | The report gives how often a function runs and how long its text is. It does not say what is computed.                  |
| After  | The report gives the operations as written and as emitted, the functions that hold the most, and the cost of each turn. |

### Two examples

The numbers are **measured** on 2026-12-29 (KST) at `00c1dfd4`, with a prototype that is not in this pull request. The layout is a proposal.

**1. Two loops of 100 turns.**

```ts
"use typeshade";
function cheap(v: vec3): vec3 { return abs(v) + v }
function costly(v: vec3): vec3 { return cos(sin(v)) / (1. + exp(v)) }
@fragment
export function fs(uv: location<0, vec2>): vec4 {
  let a = vec3(uv, 1.);
  for (let i = 0; i < 100; i++) { a = cheap(a) * 0.5 }
  for (let i = 0; i < 100; i++) { a = costly(a) }
  return vec4(a, 1.);
}
```

Before, `cheap` and `costly` differ only in their characters (excerpt):

```text
  functions  line  at most in one run      WGSL      GLSL
  fs            5                   1  288  88%  200  84%
  costly        3                 100   28   9%   28  12%
  cheap         2                 100   10   3%   10   4%
```

After (excerpt):

```text
                                  as written  WGSL
  math calls in one run, at most         400   400
  arithmetic in one run, at most         802   802

  functions  line  at most in one run  math calls  arithmetic      WGSL      GLSL
  fs            5                   1           0         502  288  88%  200  84%
  costly        3                 100         300         200   28   9%   28  12%
  cheap         2                 100         100         100   10   3%   10   4%
```

`fs` has 502: the 100 of `* 0.5`, and for each of the two counters 101 comparisons and 100 steps.

**2. A kernel of a real product**, `chooseInst` of `engine/shaders/clusters.shade.ts` in `typeshade/radiance` at `eca8b84`. Buffers hold the turns of its loops, so the compiler cannot count them. After (excerpt, `line` and the characters left out):

```text
                                  as written  WGSL
  math calls, unknown loops once        266+  265+
  arithmetic, unknown loops once        948+  916+

  loops     turns    math calls in one turn  arithmetic in one turn
  line 759  unknown                    260+                    878+
  line 765  unknown                    256+                    856+
  line 268  unknown                    220+                    715+

  functions    math calls  arithmetic
  inView              86+        118+
  throws              60+        129+
  behind              19+        143+
  Quat.rotate         36+         72+
```

The command cannot print this at `00c1dfd4`: `typeshade check` wrongly refuses a generic function of `noise.shade.ts` (Rule 12.7), and the prototype skips that check. The repair is a pull request of its own, and it merges first.

The report answers three questions that the owner and the author of that kernel had:

- The compiler removes 33 of 1214 operations (3%). What is left is in the code.
- One turn of the loop of line 759 holds almost all of the work, and its number of turns is not known.
- By characters, `consider` and `chooseInst` stand first today, and `inView` and `throws` are not in the first five.

A second file shows the other case. In `capsule-corp-namek-class` the arithmetic goes from 443933 as written to 408182 in WGSL, and `Noise.fbm` goes from 41106 to 17391.

### What each number means

- **Math calls.** Calls of a built-in function that computes a value from its arguments, such as `sin`, `mix`, `dot`, `normalize`, `dpdx` and `unpack4x8unorm`. `**` is the math call `pow`.
- **Arithmetic.** `+ - * / %`, the bit operations, the comparisons, `&&`, `||`, `!`, a minus sign before a value, and an assignment such as `+=`. The counter of a loop counts too.
- **An operation on a vector or a matrix counts as one.**
- **Not counted**: a conversion such as `f32(i)`, a constructor, a read of a field, an element or a buffer, a choice between two values, atomic and subgroup operations, barriers, and the texture reads, which have their own two rows. The minus sign of a literal (`-1.`), the comparisons of a `switch` and the value of a module constant do not count either. The arguments of a `console.*` call do not count, because the text of a target does not hold them. An argument with an effect runs before the call, and it counts. The documents list them.
- **A call of a function that the author wrote** is no math call, also when it has the name of a built-in function, such as `step`.

### Rules of the report

1. **The count of a target reads the compiler's last program before the text**, after the compiler has merged, removed, inlined and added code. A built-in call or an operator counts once, also where the text of the target spells it with several operations: `mod` in WGSL, and `%`, an integer `/`, `fma`, the bit functions and a conversion to an integer in GLSL. The documents name them.
2. **The count `as written`** reads the program before the optimizer. A constant that the compiler computes while it reads the file, such as `2. * 3.`, is in neither count.
3. **The function of an operation** is found as for the characters: an operation that the compiler inlined or moved belongs to the function that the author wrote it in. When the compiler merges the code of two functions, some operations move to a neighbour. So the report compares source and target for the entry alone. The row `no source line known` has operations too, and the rows add up to the totals. It holds what no function of the entry has: code that the compiler wrote, and code that it shared with a function that the entry does not reach. That row is large for `f64`, whose arithmetic the compiler writes. When it is the largest, a line above the table says that the compiler wrote that code or shared it in this way.
4. **Every branch counts as taken**, as for `at most in one run`.
5. **A loop with unknown turns counts as one turn, and the number says so.** The number then has a `+`, as in `86+`, and the text explains the sign once. Such a number is neither a maximum nor a minimum. The sign stands on a number only when the loop holds operations of its kind, so `0` math calls stay `0`. A target uses the turns of its own loop, or those of the source when it cannot count them. Where a loop counts once on one side only, the text says so. The columns of today do not change: the turns and the runs stay `unknown`, with the line and the reason.
6. **A recursion.** The compiler turns its functions into one loop of steps. That loop counts for one turn, each time that code outside the recursion starts it, with a `+`. A loop whose turns became steps then counts for one turn too. Source and target do not compare, so `as written` is `unknown`, with the recursion as the reason. This holds for both numbers of every entry that reaches a recursion, also when most of the entry is outside it. That is a cost: such an entry has no comparison.
7. **One turn of a loop** holds one test of the condition, the step, the body and the functions that the body calls. The last test, which ends the loop, is in the totals and not in the turn. A loop in the body counts with all of its turns, or with one turn and a `+` when they are unknown. When the target holds several copies of a loop, both numbers come from the copy with the most operations, the two numbers taken together. A loop that the target holds as no loop of its own (unrolled, removed or in a recursion) has a `-`, and `null` in the JSON.
8. **No score, no weight and no time.** The report does not print the two numbers as one, and it gives no operation a cost. The help, `README.md` and the skill say that the order is not the order of the time on a GPU: a driver compiles the text again, and a branch that a uniform turns off counts too.
9. **The order in the text.** The functions and the loops with the most operations stand first, the two numbers taken together. A loop goes by its one turn, and a loop with a `-` stands last. The sum only sorts. A number that is too large stands first. Where two are equal, the order of today holds.
10. **Which functions the command shows.** Today it shows 12: those with the most characters, and the entry. It will show the 8 with the most operations, the 8 with the most characters and the entry, so at most 17, in the order of rule 9. When these are fewer than 12, the next functions of that order fill the list to 12, so a file with at most 12 functions still shows all of them. The second group keeps the use of issue #2638: the text that makes a driver's compiler slow. The list of functions that no entry reaches keeps its limit of 12. The tool of the MCP server lists every function, as today.
11. **Which target.** The rows of the entry have a column `as written` and one for each target that has a report. The characters and the texture reads have no value under `as written`. The columns of the functions and the loops are those of WGSL, or of GLSL when WGSL cannot hold the entry. The JSON gives each target its own numbers.
12. **JSON.** Each target gains `operations` and `noSourceLineOperations`, each of its functions `operations`, and each of its loops `operationsInOneTurn`. Each entry gains `writtenOperations`, also when both targets refuse it. Each of these holds `mathCalls` and `arithmetic`, and each of the two has `value`, `countedOnce` and `unknown`. `countedOnce` lists the loops and the recursions that gave that number its `+`, around the operation or inside the function, with line and reason. A number above the safe integers is `null`, and `unknown` gives the reason, as for the counts of today. No field goes away and no order of the JSON changes, so `version` stays 1.

### Not in this change

- **The machine code of a driver.** Tools such as Radeon GPU Analyzer and Mali Offline Compiler give it for their own GPUs. Each needs a program to install and a new name after `--driver`. On Windows WGSL becomes HLSL, which DXC compiles for WebGPU and FXC for WebGL2. `--driver fxc` (change 0224) gives FXC's instruction slots, for a fragment entry on Windows and with no number for each function. The owner asked whether HLSL is the better base, as for FXC. The agent answered that WGSL stays the base, because it is the same on every system and needs no program, and that `--driver dxc` can follow as a proposal of its own.
- **A value that a turn computes and does not use**, and a computation that two functions repeat. In `chooseInst` the lines 762 and 764 compute for a loop that can have no turn. The count shows the operations and not that waste.
- **The reads of buffers and the atomic operations**, one line for each entry, a choice of one entry, a number of turns that the author gives, and a comparison of two versions. The session that works on the engine asked for each. Each is a change of its own.
- **The kernel functions that a host calls.** The report names them as `not reported yet`. They belong to X4 of `docs/roadmap.md`.

## Why

**Facts**, at `00c1dfd4`:

1. Change 0225 (rule 4 of the tool) and the skill of the server say that the counts do not measure the cost of an operation. This change closes part of that gap.
2. The first version of this proposal counted the source only, and gave `unknown` for whatever stands in a loop with unknown turns. On `clusters.shade.ts` 88 of the 114 rows of functions in 15 entries were unknown, so the table had no order.
3. The prototype gave a function to every operation in the WGSL of `chooseInst` and of the 8 entries of `vis.shade.ts`. In `fsRock` of `mesh.shade.ts` 6 of 1392 had none, and in the fragment entry of `capsule-corp-namek-class` 120 of 622392. In a small shader with `f64`, 4037 of 4364 had none.
4. The author of the kernel reports GPU times for each kernel and none for each function. So no measurement says that the order of the functions is the order of the time.

### Alternatives

- **Count the source only.** It is one number that does not change with the compiler. It cannot say what the compiler removed, which the owner asked. The owner chose the emitted code on 2026-12-29.
- **Show source and target for each function.** The numbers of two functions whose code the compiler merges shift between them: `SDF.trapezoid` seems to gain 1128 math calls while `NamekTree.map` loses 752. An author would read that as work the compiler added.
- **Leave the numbers of rule 5 `unknown`.** See fact 2.
- **One score, with a weight for each function.** The weights are not measured, and `docs/computing-platform-plan.md` says that a number with no measurement behind it is not reported.
- **Count each component of a vector.** `dot(vec3, vec3)` and `sin(vec3)` have no agreed number of steps, so this is a weight again.
- **`countOps` of `src/core/measure.ts`.** It counts every call, conversions and calls of the author's functions included, for a whole module and with no runs.

## Owner's decisions

- OD-3: an author writes nothing new in a shader.
- OD-4: `costly` and `cheap` of example 1, and the numbers of example 2, were shown to the owner. The layout of example 2 is shown before the merge.
- OD-6: nothing is released, so the report can still change.
- OD-13: nothing is left out with no word: the documents name what is not counted, and a number that counts a loop once has its sign and its reason.
- OD-14: `math calls` and `arithmetic` are new words of the report. The owner saw them first.

This proposal reverses no entry.

## Why the compiler cannot do it

Not applicable: no language name, rule, diagnostic code or surface form is added. The compiler does all of the work.

## What it touches

- `src/core/explain/operations.ts` (new): which node is which operation. A second new file walks the program of a target with its owners and its turns. `runs.ts`: the count of the source. `explain.ts`: the numbers of each entry, function and loop.
- `src/compiler/explain/report.ts` and `text.ts`: the record, the columns, the order and the choice of the rows. `text.ts` is split if it would pass 400 lines.
- `src/cli/explain/explain.ts` and `src/cli/run.ts`: the limit and the help.
- `README.md`, `docs/dx.md`, `docs/computing-platform-plan.md`, `docs/agents.md`, the skill and the tool description of `packages/mcp/`, `CHANGELOG.md`.

### Draft impact estimate

- **Tests.** (1) Each kind of operation, and each thing that is not counted. (2) Every built-in function of the compiler's tables is a math call or stands on the list of what is not counted, so a new one cannot be missed. (3) Loops, nested calls, branches, unknown turns, a recursion and array methods. (4) The rows and `no source line known` add up to the totals of each target in every example. (5) A second count agrees with the report: a small walk of the test that runs each loop turn by turn. (6) An unrolled loop, two copies of a loop with different costs, a loop with no turn, a loop inside a recursion, a small recursion in a large entry, a merged computation, a helper that the compiler inlines or adds, and `f64`. (6a) Each spelling of rule 1 with several operations, `mod` with a plain operand and with a call among them. (6b) A function of the author with the name of a built-in. (6c) A number that is too large, a compute entry with no GLSL report and an entry that WGSL refuses. (6d) A file with 12 functions shows all 12. (7) The text and the JSON of the command, and the text of the tool. (8) The fields that exist today keep their values, and the JSON its order.
- **Compatibility.** The text changes. The JSON gains fields. No bundle for a browser holds this code (`src/cli/explain/boundary.test.ts`).
- **Time of the command.** Not measured. The report walks each emitted program one time more.

### Question for the owner

1. **The direction and the two words `math calls` and `arithmetic`.** Answered: yes, 2026-12-29 (Approval and plan record).

### Independent review record

First review, 2026-12-29 (KST), of `e47eccd1`, by an agent that did not write the proposal. It ran the prototype again and found no reversed entry. Dispositions:

| Finding                                                                                         | Disposition                                                                    |
| ----------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------ |
| 1. Blocking. The text of a target spells one node with several operations.                      | Fixed: rule 1 says what is counted, and test 6a.                               |
| 2. Blocking. `267+` counted a function of the author named `step` as a math call. It is `266+`. | Fixed: the number, the definition, and test 6b.                                |
| 3. Blocking. A recursion makes source and target incomparable.                                  | Fixed: rule 6.                                                                 |
| 4 and 5. Blocking. One turn of a copied loop, the last test and the other forms were open.      | Fixed: rule 7.                                                                 |
| 6. Blocking. Example 2 did not show the order of the loops that the rule gave.                  | Fixed: rule 9 sorts the loops by one turn.                                     |
| 7. Blocking. The command refuses the file of example 2.                                         | Fixed: the text says so. The repair of Rule 12.7 is a pull request of its own. |
| 8 to 16. Minor: `f64`, constants, JSON, limits, targets, definitions, facts, FXC and tests.     | Fixed in rules 2, 3, 10, 11 and 12, the definitions, fact 3 and the test list. |

Second review, 2026-12-29 (KST), of `f7bb92a7`, by the same agent. It closed 14 of the 16 findings and would accept the text after two corrections: `220+` and `715+` in example 2, and the meaning of one turn for a recursion (rule 6). Both are made. The five minor findings are made too: the fill to 12 functions, the largest copy, the turns of a target, the sign for each number, and the place of a number that is too large.

Third review, 2026-12-29 (KST), of the implementation at `2c9cc377`, by an agent that did not write the implementation. Dispositions, in `24429f2a`:

| Finding                                                                                                                                                                                                             | Disposition                                                                                                                                                                                     |
| ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1. Blocking. The arguments of `console.*` counted, although the text of a target holds only a comment.                                                                                                              | Fixed: they do not count, as written and in each target. `examples/gallery/gpu-console` has 4 arithmetic as written and in WGSL (5 before).                                                     |
| 2. Blocking. The line about `no source line known` said that the compiler wrote the code, also when the compiler shared code of the author with a function that the entry does not reach.                           | Fixed: the sentence names both cases. The row stays as it is (open, below). `README.md` and rule 3 say the same.                                                                                |
| 3. No test held that the columns of the functions and loops are those of WGSL (rule 11).                                                                                                                            | Fixed: a test with `insertBits` and `extractBits`, whose numbers differ in GLSL.                                                                                                                |
| 4. Changes of the code that no test saw: the line about one side of a recursion, the line about `no source line known`, the reason of an unknown total, a call of a function of the host and the turns of a target. | Fixed: a test for each. Each test failed with its change in place.                                                                                                                              |
| 5. Three guards had no test.                                                                                                                                                                                        | The guards on the recursion and on the form of a loop are removed. The guard on the minus sign of a literal stays: the program as written holds `-1.` as a minus sign, and a new test holds it. |
| 6. A number that is too large was `unknown+`.                                                                                                                                                                       | Fixed: `unknown`. The JSON keeps `countedOnce`.                                                                                                                                                 |
| 7. Two loops of one line can hide a difference between the sides.                                                                                                                                                   | Open, below.                                                                                                                                                                                    |
| 8. The tool description of the MCP server gave a count as written to each loop and function.                                                                                                                        | Fixed: only the entry has it.                                                                                                                                                                   |
| 9. The documents did not say what `**` is.                                                                                                                                                                          | Fixed: `README.md`, the skill and the definition above name it as the math call `pow`.                                                                                                          |
| 10. "What it touches" names `runs.ts` for the count of the source.                                                                                                                                                  | Recorded as a deviation, below.                                                                                                                                                                 |

### Approval and plan record

The owner approved the direction in the conversation on 2026-12-29 (KST). The agent had shown `costly` and `cheap` of example 1 before and after with these numbers, the two column names, that no single score is made and that the table is sorted by the operations. It asked whether to write the proposal, to merge it after the review and the required checks, and to go on to the implementation. The owner answered: "네, 연산 수 제안서 쓰고 구현까지 진행해주세요" (yes, write the proposal on the number of operations and go on to the implementation).

The owner then asked to try `explain` on the forest engine and on work that is really needed ("실제 제품인 숲 엔진쪽 부분에서 사용해보면서 실제로 필요한 작업에서 한번 봐줘야할 것 같아요"), and to work together with the session that uses it there. That session answered that one number for a loop with unknown turns hides the cost of a turn, so rule 7 exists. The owner found the compiled shader the better base ("컴파일된 셰이더 기반으로 보는게 더 좋은것 같기도 해서"). The agent recommended the emitted WGSL beside the source, sorted by the WGSL. The owner answered: "네, WGSL 기준으로 진행해주세요" (yes, go on with WGSL as the base).

The agent decided these points after that, and shows them to the owner before the merge: the sign `+`, the numbers of one turn, the comparison for the entry alone, and the order of the loops, and the 8 and 8 functions of rule 10.

### Configuration and validation record

**Delivery.** Branch `claude/busy-keller-dfl8f8` on `main` at `625db72e`, with the commits `55ce66bf` (the count), `4aa64a91` (the report and the help), `ff0bfafd` (the documents) and the commit that holds this record. The pull request, its required checks and its merge are not in this record.

**Where each rule is.** Rule 1: `operations.ts`, `operation-walk.ts`. Rule 2: `operation-counts.ts` (`writtenOperations`). Rule 3: `operation-walk.ts` with `owners.ts`. Rules 4 to 7: `operation-walk.ts`, `operation-counts.ts`. Rules 8 to 11: `src/compiler/explain/text*.ts`, `src/cli/run.ts` and the documents. Rule 12: `report.ts`.

**Tests**, at `ff0bfafd`, on 2026-12-29 (UTC), with Bun 1.5.0 and Node 22.24.0:

| Test of the proposal        | File                                                               | Result |
| --------------------------- | ------------------------------------------------------------------ | ------ |
| 1, 2, 6b                    | `src/core/explain/operations.test.ts`                              | Pass   |
| 3, 6, 6a, 6c                | `src/core/explain/operation-walk.test.ts`                          | Pass   |
| 4, 5 (each example)         | `src/cli/explain/examples.test.ts`                                 | Pass   |
| 6d, the order and the signs | `src/compiler/explain/text-functions.test.ts`                      | Pass   |
| 7, 8                        | `src/cli/explain/explain.test.ts`, `src/mcp/tools/explain.test.ts` | Pass   |

**Other checks on the same commit:** the tests of `src/core/explain/`, `src/compiler/explain/`, `src/cli/explain/`, `src/cli/run.test.ts`, `src/cli/agent-instructions.test.ts`, `src/mcp/tools/explain.test.ts` and `packages/mcp/src/`; the policy tests of file size, comments, test groups, test location, layers and both halves; `src/api-surface.test.ts`; `src/bundle-ceiling-policy.test.ts`; `bun run lint`; `bun run format:check`; `bun check -p tsconfig.json`; `bun run docs:refs` (0 dead references); `bun run docs:impact` (review items only); `bun run gate:boundary`. All passed. The whole test suite did not run here.

**After the third review**, at `24429f2a`, on 2026-12-29 (UTC), with Bun 1.5.0 and Node 22.24.0, in a Linux container with 4 cores:

- The 24 test files of `src/core/explain/`, `src/compiler/explain/`, `src/cli/explain/`, `src/cli/run.test.ts`, `src/cli/agent-instructions.test.ts`, `src/mcp/tools/explain.test.ts` and `packages/mcp/src/` in the shared group, and its 2 files of the `node --test` group: the first run had 368 passes and 1 failure, an inline snapshot of `src/cli/explain/explain.test.ts` with the old sentence. The snapshot was corrected, and that file passed (19 tests).
- The policy tests of file size, comments, test groups, test location, layers and both halves, and `src/api-surface.test.ts` (49 tests), and `src/bundle-ceiling-policy.test.ts`: pass.
- `bun run format:check`, `bun run lint`, `bun check -p tsconfig.json`, `bun run docs:refs` (0 dead references), `bun run docs:impact` (review items only) and `bun run gate:boundary`: pass.
- The whole test suite did not run.

**Measured** with the delivered code, at `ff0bfafd`:

- Example 1 gives 400 math calls and 802 arithmetic, and `fs` 0 and 502, `costly` 300 and 200, `cheap` 100 and 100.
- The fragment entry of `capsule-corp-namek-class` gives 215262 and 443933 as written, and 214210 and 408182 in WGSL. The arithmetic of `Noise.fbm` is 17391 in WGSL and 41106 in GLSL.
- `chooseInst` of `typeshade/radiance` at `eca8b84` gives 266+ and 948+ as written, and 265+ and 916+ in WGSL. One turn of the loops of the lines 759, 765 and 268 gives 260+ and 878+, 256+ and 856+, and 220+ and 715+. The numbers come from `explainModule` on the output of `compile()`, because the command refuses the file.
- `explain` of `capsule-corp-namek-class` took 22.2, 19.9 and 22.0 s at `625db72e`, and 21.6, 18.8 and 19.7 s with this change. The runs alternated, in a Linux container with 4 cores.

**Deviations and observations.**

| Difference                                                                                                                                                                                                                                                                                                  | Disposition                          |
| ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------ |
| A GLSL `mix` with a `bool` third argument is how that target spells a choice between two values. It is not counted, as "a choice between two values".                                                                                                                                                       | Made part of the text by this record |
| The sign `+` is explained once for a file, under the last entry.                                                                                                                                                                                                                                            | Made part of the text by this record |
| The count of the source is in `operation-counts.ts` (`writtenOperations`), not in `runs.ts` as "What it touches" says.                                                                                                                                                                                      | Made part of the text by this record |
| The arguments of a `console.*` call do not count. The approved text did not name them.                                                                                                                                                                                                                      | Made part of the text by this record |
| `no source line known` also holds code that the compiler shared between two functions, when the entry reaches only one of them. In the second entry of the test in `text-functions.test.ts`, it holds 5 math calls and 6 arithmetic of code that the author wrote. The characters are treated the same way. | Open                                 |
| The line "counts as one turn ... only" knows a loop by its file and line, because `countedOnce` holds no other identity and the JSON must not change. Two loops of one line, each counted once on a different side, give no line. The numbers and their signs are correct.                                  | Open                                 |
| A function that only the arguments of a `console.*` call reach has 0 operations, and its loop has `-` for one turn. `at most in one run` and the characters still count it, as in change 0211.                                                                                                              | Open                                 |
| In `chooseInst`, 6 arithmetic of the WGSL stand on `no source line known`. They are of the function `tally`, which has no row in that entry. The characters are treated the same way.                                                                                                                       | Open                                 |
| The `mod` that the compiler puts in a function of its own, for an operand with a call, stands on `no source line known`. The total is correct.                                                                                                                                                              | Open                                 |
| The test of an entry that WGSL refuses changes the IR of a program, because no source that was tried reaches that state.                                                                                                                                                                                    | Closed                               |

## What it owes downstream

- `typeshade.github.io`: the report on the page of the command and the coding-agent section, in English and in Korean. Pending.
- `vscode-typeshade`: the text of the skill. Pending.
