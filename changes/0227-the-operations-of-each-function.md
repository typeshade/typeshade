---
id: "0227"
title: An author sees which function of a shader computes most, in the report of `typeshade explain`
status: draft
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
| Identity and status           | Change 0227, `draft`.                                                                                                                                                               |
| Date and attribution          | 2026-12-29, KST (authorship). Written by an agent session after the owner asked to improve `explain`. This row is not an approval.                                                  |
| Applicability / Effectivity   | `src/core/explain/`, `src/compiler/explain/`, the command `typeshade explain` and the tool `explain` of `@typeshade/mcp`. No shader output changes. No release version is assigned. |
| Review baseline               | `main` at `00c1dfd4`.                                                                                                                                                               |
| Review and revision authority | Git records the revisions. The review and merge records of the pull request will establish the decisions.                                                                           |

## What changes

The report of change 0211 gains the operations that the emitted shader computes, `math calls` and `arithmetic`, in three places: for the entry, for each function and for one turn of each loop. For the entry, the count of the source stands beside the count of the emitted shader.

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
  math calls, unknown loops once        267+  265+
  arithmetic, unknown loops once        948+  916+

  loops     turns    math calls in one turn  arithmetic in one turn
  line 759  unknown                    260+                    878+
  line 765  unknown                    256+                    856+
  line 268  unknown                     220                     715

  functions    math calls  arithmetic
  inView              86+        118+
  throws              60+        129+
  behind              19+        143+
  Quat.rotate         36+         72+
```

The report answers three questions that the owner and the author of that kernel had:

- The compiler removes 34 of 1215 operations (3%). What is left is in the code.
- One turn of the loop of line 759 holds almost all of the work, and its number of turns is not known.
- By characters, `consider` and `chooseInst` stand first today, and `inView` and `throws` are not in the first five.

A second file shows the other case. In `capsule-corp-namek-class` the arithmetic goes from 443933 as written to 408182 in WGSL, and `Noise.fbm` goes from 41106 to 17391.

### What each number means

- **Math calls.** Calls of a built-in function that computes a value from its arguments, such as `sin`, `mix`, `dot`, `normalize`, `dpdx` and `unpack4x8unorm`.
- **Arithmetic.** `+ - * / %`, the bit operations, the comparisons, `&&`, `||`, `!`, a minus sign before a value, and an assignment such as `+=`. The counter of a loop counts too.
- **An operation on a vector or a matrix counts as one.**
- **Not counted**: a conversion such as `f32(i)`, a constructor, a read of a field, an element or a buffer, a choice between two values, atomic and subgroup operations, barriers, and the texture reads, which have their own two rows. The documents list them.

### Rules of the report

1. **The count of a target reads the program that the target's text is written from**, after the compiler has merged, removed, inlined and added code. It is the program that the characters and the texture reads of change 0211 come from. The count `as written` reads the source.
2. **The function of an operation** is found as for the characters: an operation that the compiler inlined or moved belongs to the function that the author wrote it in. Some operations have no function, or move to a neighbour when the compiler merges the code of two. So the report compares source and target for the entry alone, and the row `no source line known` has operations too. The rows add up to the totals.
3. **Every branch counts as taken**, as for `at most in one run`.
4. **A loop with unknown turns counts as one turn, and the number says so.** So does a recursion. The number then has a `+`, as in `86+`, and the text explains the sign once. Such a number is neither a maximum nor a minimum. The columns of today do not change: the turns and the runs stay `unknown`, with the line and the reason.
5. **One turn of a loop** holds its condition, its step, its body and the functions that the body calls. A loop that the target does not hold, because the compiler unrolled or removed it, has a `-`.
6. **No score, no weight and no time.** The report does not print the two numbers as one, and it gives no operation a cost. The help, `README.md` and the skill say that the order is not the order of the time on a GPU: a driver compiles the text again, and a branch that a uniform turns off counts too.
7. **The order.** The table of functions puts the function with the most operations first, the two numbers taken together. The sum only sorts. Where two are equal, the longer text is first. The table of loops keeps its order.
8. **Which functions the command shows.** Today it shows the 12 with the most characters. It will show the 8 with the most operations and the 8 with the most characters, so at most 16, and the entry. The second group keeps the use of issue #2638: the text that makes a driver's compiler slow. The tool of the MCP server lists every function, as today.
9. **Which target.** The rows of the entry have a column for each target. The columns of the functions and the loops are those of WGSL, or of GLSL when WGSL cannot hold the entry. The JSON gives each target its own numbers.
10. **JSON.** Each target gains `operations` and `noSourceLineOperations`, each of its functions `operations`, and each of its loops `operationsInOneTurn`. Each entry gains `writtenOperations`. The shape is `mathCalls`, `arithmetic` and `countedOnce`, the list of the loops and the recursions that rule 4 counts once, with line and reason. No field goes away and no order changes, so `version` stays 1.

### Not in this change

- **The machine code of a driver.** Tools such as Radeon GPU Analyzer and Mali Offline Compiler give it for their own GPUs. Each needs a program to install and a new name after `--driver`.
- **A value that a turn computes and does not use**, and a computation that two functions repeat. In `chooseInst` the lines 762 and 764 compute for a loop that can have no turn. The count shows the operations and not that waste.
- **The reads of buffers and the atomic operations**, one line for each entry, a choice of one entry, a number of turns that the author gives, and a comparison of two versions. The session that works on the engine asked for each. Each is a change of its own.
- **The kernel functions that a host calls.** The report names them as `not reported yet`. They belong to X4 of `docs/roadmap.md`.

## Why

**Facts**, at `00c1dfd4`:

1. Change 0225 (rule 4 of the tool) and the skill of the server say that the counts do not measure the cost of an operation. This change closes part of that gap.
2. The first version of this proposal counted the source only, and gave `unknown` for whatever stands in a loop with unknown turns. On `clusters.shade.ts` 88 of the 114 rows of functions in 15 entries were unknown, so the table had no order.
3. The prototype gave a function to every operation in the WGSL of `chooseInst` and of the 7 entries of `vis.shade.ts` that were read. In `fsRock` of `mesh.shade.ts` 6 of 1390 had none, and in the fragment entry of `capsule-corp-namek-class` 120 of 622392.
4. The author of the kernel reports GPU times for each kernel and none for each function. So no measurement says that the order of the functions is the order of the time.

### Alternatives

- **Count the source only.** It is one number that does not change with the compiler. It cannot say what the compiler removed, which the owner asked. The owner chose the emitted code on 2026-12-29.
- **Show source and target for each function.** The numbers of two functions whose code the compiler merges shift between them: `SDF.trapezoid` seems to gain 1128 math calls while `NamekTree.map` loses 752. An author would read that as work the compiler added.
- **Leave the numbers of rule 4 `unknown`.** See fact 2.
- **One score, with a weight for each function.** The weights are not measured, and `docs/computing-platform-plan.md` says that a number with no measurement behind it is not reported.
- **Count each component of a vector.** `dot(vec3, vec3)` and `sin(vec3)` have no agreed number of steps, so this is a weight again.
- **`countOps` of `src/core/measure.ts`.** It counts every call, conversions and calls of the author's functions included, for a whole module and with no runs.

## Owner's decisions

- OD-3: an author writes nothing new in a shader.
- OD-4: example 1 was shown to the owner before the decision.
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

- **Tests.** (1) Each kind of operation, and each thing that is not counted. (2) Every built-in function of the compiler's tables is a math call or stands on the list of what is not counted, so a new one cannot be missed. (3) Loops, nested calls, branches, unknown turns, a recursion and array methods. (4) The rows and `no source line known` add up to the totals of each target in every example. (5) A second count agrees with the report: a small walk of the test that runs each loop turn by turn. (6) An unrolled loop, a merged computation and a helper that the compiler inlines or adds. (7) The text and the JSON of the command, and the text of the tool. (8) The fields that exist today keep their values.
- **Compatibility.** The text changes. The JSON gains fields. No bundle for a browser holds this code (`src/cli/explain/boundary.test.ts`).
- **Time of the command.** Not measured. The report walks each emitted program one time more.

### Question for the owner

1. **The direction and the two words `math calls` and `arithmetic`.** Answered: yes, 2026-12-29 (Approval and plan record).

### Independent review record

Pending.

### Approval and plan record

The owner approved the direction in the conversation on 2026-12-29 (KST). The agent had shown `costly` and `cheap` of example 1 before and after with these numbers, the two column names, that no single score is made and that the table is sorted by the operations. It asked whether to write the proposal, to merge it after the review and the required checks, and to go on to the implementation. The owner answered: "네, 연산 수 제안서 쓰고 구현까지 진행해주세요" (yes, write the proposal on the number of operations and go on to the implementation).

The owner then asked to try `explain` on the forest engine and on work that is really needed ("실제 제품인 숲 엔진쪽 부분에서 사용해보면서 실제로 필요한 작업에서 한번 봐줘야할 것 같아요"), and to work together with the session that uses it there. That session answered that one number for a loop with unknown turns hides the cost of a turn, so rule 5 exists. The owner found the compiled shader the better base ("컴파일된 셰이더 기반으로 보는게 더 좋은것 같기도 해서"). The agent recommended the emitted WGSL beside the source, sorted by the WGSL. The owner answered: "네, WGSL 기준으로 진행해주세요" (yes, go on with WGSL as the base).

The agent decided these points after that, and shows them to the owner before the merge: the sign `+`, the numbers of one turn, the comparison for the entry alone, and the 8 and 8 functions of rule 8.

### Configuration and validation record

This record does not yet apply. Delivery will require the tests above and a check of the documents.

## What it owes downstream

- `typeshade.github.io`: the report on the page of the command and the coding-agent section, in English and in Korean. Pending.
- `vscode-typeshade`: the text of the skill. Pending.
