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

The report of change 0211 gains two numbers for each function: `math calls` and `arithmetic`, at most in one run of the entry. The table of functions puts the function with the most operations first.

|        | An author asks "which function does the most work?"                                                          |
| ------ | ------------------------------------------------------------------------------------------------------------ |
| Before | The report gives how often a function runs and how long its text is. It does not say what one call computes. |
| After  | The report gives the operations of each function in one run, and the function with the most stands first.    |

### Two examples

The numbers are **measured** on 2026-12-29 (KST) at `00c1dfd4`, with a prototype that is not in this pull request.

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

After (the numbers are measured, and the layout is a proposal):

```text
  functions         line  at most in one run  math calls  arithmetic      WGSL      GLSL
  fs                   5                   1           0         502  288  88%  200  84%
  costly               3                 100         300         200   28   9%   28  12%
  cheap                2                 100         100         100   10   3%   10   4%
  the whole entry                                    400         802  326 100%  238 100%
```

`fs` has 502: the 100 of `* 0.5`, and for each of the two counters 101 comparisons and 100 steps.

**2. A shader of 4261 lines**, `capsule-corp-namek-class`. `Noise.hash12` has the most operations of all functions: 98004 math calls and 163340 arithmetic, of 215262 and 443933. The text of the command does not name it today, because it is number 58 of 73 by the characters of GLSL. `ShipMaterial.shade`, which stands first today, runs once.

**3. A kernel of a real product**, `chooseInst` of `engine/shaders/clusters.shade.ts` in `typeshade/radiance` at `eca8b84`. It is the entry of the scene where the owner asked to try `explain`. It reaches 28 functions, and the compiler cannot count the turns of its loops, because buffers hold them. A first prototype gave `unknown` for the two numbers of nearly every function, so the table had no order. With rule 3 below, the first rows are:

| Function      | Math calls | Arithmetic |
| ------------- | ---------- | ---------- |
| `inView`      | 86         | 118        |
| `throws`      | 60         | 144        |
| `behind`      | 19         | 153        |
| `Quat.rotate` | 36         | 72         |
| `shut`        | 12         | 76         |
| `consider`    | 2          | 57         |
| `chooseInst`  | 0          | 56         |

By characters, `consider` and `chooseInst` stand first today, and neither `inView` nor `throws` is in the first five.

### What each number means

- **Math calls.** Calls of a built-in function that computes a value from its arguments, such as `sin`, `mix`, `dot`, `normalize`, `dpdx` and `unpack4x8unorm`.
- **Arithmetic.** `+ - * / %`, the bit operations, the comparisons, `&&`, `||`, `!`, a minus sign before a value, and an assignment such as `+=`. The counter of a loop counts too.
- **One operation is one operation of the source.** An operation on a `vec4`, on a matrix or on an `f64` counts as one.
- **Not counted**: a conversion such as `f32(i)`, a constructor, a read of a field or of an element, a `?:`, a call of `Map`, `Set` or `push`, atomic and subgroup operations, barriers, and the texture reads, which have their own two rows. The documents list them.

### Rules of the report

1. **The count reads the program as the author wrote it**, before the compiler merges, removes or adds anything. So it is one number, and not one for each target. The number of runs of change 0211 is counted in the same way.
2. **Every branch counts as taken**, as for `at most in one run`.
3. **A loop with unknown turns counts as one turn, and the number says so.** When the compiler cannot count the turns of a loop, or a function calls itself, the operations inside count for one turn or one call. The number then has a `+` after it, as in `86+`, and the text explains the sign once under the table. Such a number is neither a maximum nor a minimum: it compares the functions of one entry. The columns of today do not change: the runs stay `unknown`, with the line and the reason.
4. **No score, no weight and no time.** The report does not print the two numbers as one, and it gives no operation a cost: a `sin` and an `abs` differ by GPU, and the compiler has no measurement of it. The help, `README.md` and the skill say so.
5. **The order.** The table puts the function with the most operations first, the two numbers taken together. The `+` does not change the order. The sum only sorts. Where two are equal, the longer text is first.
6. **Which functions the command shows.** Today it shows the 12 with the most characters. It will show the 8 with the most operations and the 8 with the most characters, so at most 16, and the entry. The second group keeps the use of issue #2638: the text that makes a driver's compiler slow. The tool of the MCP server lists every function, as today.
7. **The whole entry.** The last row gives the totals, so that an author can compare two versions. `no source line known` has operations too: those in functions that the compiler writes, such as the loop of a `reduce`. The rows add up to the totals.
8. **JSON.** Each function of a target gains `operations`, with `mathCalls`, `arithmetic` and `countedOnce`, the list of the loops and the functions that rule 3 counts once, each with its line and its reason. The list is empty when the numbers are a maximum. Each entry gains `operations` and `noSourceLineOperations` of the same shape. No field goes away and the order of the functions does not change, so `version` stays 1.

### Not in this change

- **The kernel functions that a host calls.** The report names them as `not reported yet`. They belong to X4 of `docs/roadmap.md`, with a proposal of its own.
- **A comparison of two versions of a file** as an option of the command. It needs a new name that an author types.
- **The counts of the emitted code** (Alternatives). The owner asked in the work on that engine whether the source is wasteful or the compiler misses an optimization. The count of the source answers the first half only.
- **A value that a turn computes and does not use.** In `chooseInst` the outer loop computes `tp`, `iq` and `tq`, which only the inner loop reads, and the inner loop can have no turn. The count shows the operations and not that waste.

## Why

**Facts**, at `00c1dfd4`:

1. Change 0225 (rule 4 of the tool) and the skill of the server say that the counts do not measure the cost of an operation. This change closes part of that gap.
2. In example 2 the command hides the function with the most operations.
3. The walk that counts the runs (`src/core/explain/runs.ts`) already visits every expression with its number of runs. The prototype adds about 100 lines to `src/core/explain/`.
4. By hand, one call of `Noise.hash12` holds 3 math calls and 5 arithmetic operations. 32668 calls give 98004 and 163340, as the prototype says.

**Limits**, which the documents will state:

- The GPU can do less than the count: the compiler can compute a value once, outside a loop or at compile time.
- The GPU can do more: the compiler can add a guard to an integer division or a conversion, and it emulates `f64` with many `f32` operations.
- An operation of a `vec4` counts as one of an `f32`.

### Alternatives

- **Leave the numbers of rule 3 `unknown`.** The first version of this proposal had this. On the file of example 3 it gave an unknown number for 88 of the 114 rows of functions in 15 entries, so the report said nothing where the author needs it.
- **Count the emitted code of each target.** It sees what the optimizer removed. But the optimizer moves and merges the code of several functions, so many operations have no single function. It needs four columns in place of two, and its numbers change when the compiler changes and the shader does not. It can come later as its own numbers.
- **One score, with a weight for each function.** It gives one column. The weights are not measured, and `docs/computing-platform-plan.md` says that a number with no measurement behind it is not reported.
- **Sort by the number of runs.** It needs no new number. In example 1 `cheap` and `costly` stay equal.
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

- `src/core/explain/operations.ts` (new): which node is which operation. `runs.ts`: the count. `explain.ts`: the numbers of each function and entry.
- `src/compiler/explain/report.ts` and `text.ts`: the record, the columns, the order and the choice of the rows.
- `src/cli/explain/explain.ts` and `src/cli/run.ts`: the limit and the help.
- `README.md`, `docs/dx.md`, `docs/computing-platform-plan.md`, `docs/agents.md`, the skill and the tool description of `packages/mcp/`, `CHANGELOG.md`.

### Draft impact estimate

- **Tests.** (1) Each kind of operation, and each thing that is not counted. (2) Every built-in function of the compiler's tables is a math call or stands on the list of what is not counted, so a new one cannot be missed. (3) Loops, nested calls, branches, unknown turns, a recursion and array methods. (4) The rows add up to the totals in every example. (5) A second count agrees with the report: a small walk of the test that runs each loop turn by turn. (6) The text and the JSON of the command, and the text of the tool. (7) The fields that exist today keep their values.
- **Compatibility.** The text changes. The JSON gains fields. No bundle for a browser holds this code (`src/cli/explain/boundary.test.ts`).
- **Time of the command.** Not measured. The walk exists today, so no visible change is expected.

### Question for the owner

1. **The direction and the two words `math calls` and `arithmetic`.** Answered: yes, 2026-12-29 (Approval and plan record).

### Independent review record

Pending.

### Approval and plan record

The owner approved the direction in the conversation on 2026-12-29 (KST). The agent had shown `costly` and `cheap` of example 1 before and after with these numbers, the two column names, that no single score is made and that the table is sorted by the operations. It asked whether to write the proposal, to merge it after the review and the required checks, and to go on to the implementation. The owner answered: "네, 연산 수 제안서 쓰고 구현까지 진행해주세요" (yes, write the proposal on the number of operations and go on to the implementation).

The owner then asked to use `explain` on the forest engine and on work that is really needed: "실제 제품인 숲 엔진쪽 부분에서 사용해보면서 실제로 필요한 작업에서 한번 봐줘야할 것 같아요". Rule 3 and example 3 come from that trial. The owner has not yet seen rule 3.

The agent decided these points after that, and the merge report names them to the owner: the 8 and 8 functions of rule 6, the last row of rule 7, and the count of the source and not of the emitted code.

### Configuration and validation record

This record does not yet apply. Delivery will require the tests above and a check of the documents.

## What it owes downstream

- `typeshade.github.io`: the report on the page of the command and the coding-agent section, in English and in Korean. Pending.
- `vscode-typeshade`: the text of the skill. Pending.
