---
id: '0218'
title: A declared host function can promise that it is pure
status: implemented
rules:
  - '6.7'
  - '6.12'
  - '7.9'
  - '9.6'
surface:
  - 79
exports:
  - ExternFnDecl
exports-removed: []
codes: []
examples: []
names:
  - pure
downstream:
  - repo: typeshade.github.io
    what: The page on host functions, if it says that every call runs as often as it is written. Not searched. compiler-changes.md records 0218
  - repo: vscode-typeshade
    what: The grammar that lists the attributes. Not searched. compiler-changes.md records 0218
---

**Document control**

| Field                         | Record                                                                                                                                                |
| ----------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------- |
| Identity and status           | Change 0218, `accepted`. The owner answered both questions on 2026-12-24, KST.                                                                        |
| Date and attribution          | 2026-12-24, KST (authorship). Written by an agent session for item 1 of issue #3254, which the owner opened.                                          |
| Applicability / Effectivity   | Rules 6.7, 6.12, 7.9 and 9.6; surface §79; `src/compiler/ts/`, `src/core/passes/`; the language service. All targets. No release version is assigned. |
| Review baseline               | `main` at `0fa402968`, Bun 1.5.0.                                                                                                                     |
| Review and revision authority | Pull request #3275 holds the text. Git records the revisions. Pull request review and merge records hold the decisions.                               |

## What changes

An author can write `@pure` before a `declare function`. The compiler may then share and drop its calls. The
example, before and after, is in "Owner's decisions".

A `declare function` with no mark does not change. Its calls run where they are written, as often as they are
written and in order (Rule 7.9).

**P1. What the author promises.** For one invocation of the shader, the host function:

- writes nothing: no variable of the host's text, no buffer, no texture;
- does not discard, and has no barrier;
- in a fragment entry, takes no derivative and no texture sample with an implicit level of detail;
- gives the same value each time it gets the same arguments.

It may read what does not change during the invocation: a uniform of the host's text, a texture of the host's
text with an explicit level, an input. A function that reads a global which another host function writes does
not give the same value each time. It must not carry the mark.

**P2. What the compiler may do.** It may write a call fewer times than the author wrote:

- share the value of two equal calls, also when an unmarked host call stands between them;
- drop a call whose value nothing uses, a call written as a statement among them;
- share an equal expression, and the read of an `extern<T>`, across the call;
- write a function that calls it into its caller, under the same limits as a function of the file.

It never runs a call for arguments for which the program would run none. It never runs a call more often than
the program does. The same holds for a call of a function of the file that reaches a marked call. So a call in
one branch, or in a loop that can run zero times, does not run ahead of that branch or loop. One call before an
`if` may stand for an equal call in each of its arms, since one of them runs. The reason: the host's text can be
costly, or can loop without an end for such arguments.

This is stricter than what the compiler does with a function of the file. Today it moves an equal call of such
a function ahead of two branches, and an invariant call out of a loop that may run zero times. Cost: where the
compiler cannot prove that the loop runs the call, a call that does not change in the loop runs in each
iteration, unless the author writes `const q = project(…);` before the
loop.

**P3. Where the mark stands.**

- `@pure` stands on a `declare function` only. `@pure export declare function` and `export @pure declare
function` are both read.
- It is refused on a function with a body, since the compiler reads the body.
- It is refused on an entry, a binding, an `extern<T>`, an interface, a class, a class member and a type.
- `@pure()` and `@pure(…)` are refused: the mark takes no argument.
- A second `@pure`, and a stage attribute beside it, are refused.
- On a `void` result it is refused. A function that writes nothing and gives nothing has no use, so the mark or
  the result type is wrong.
- Two files that declare one host function must both write the mark, or both leave it out. Else the program is
  refused, as two signatures of one name are today.

**Loop update.** A marked call may stand in a loop update. So may a call of a function of the file that reaches
marked host calls only. The call runs where the program runs the update: after each iteration, also one that
`continue` ends, and not when `break`, `return` or `discard` ends the loop. So it does not run ahead of a loop
whose body can leave before the first update. An update that reaches an unmarked host call stays "not supported
yet".

**The CPU run.** The number of times the implementation in `externs` runs is not part of the contract for a
marked function. It is never more than the number of times the program runs the call.

`reflect().requires` does not change. The mark is a statement about the host's text, not a need of the module.

**Excluded.**

- A loop with a host call does not become a kernel, and the uniformity of the result stays `unknown`
  (change 0209).
- A derivative under a branch whose operand holds a host call keeps its refusal (`TS8052`), with the mark or
  without it. To move it would run the call where the program does not run it.

## Why

Change 0209 lets a file declare a function that the host's shader text supplies. The compiler has no body to
read, so it takes the worst case. Issue #3254 reports the cost, from a port of 72 shader files: one projection
function that became a `declare function` made the minified GLSL of a larger vertex shader 38% longer. This
proposal did not measure that shader again. The example below was measured.

| Alternative                                        | For it                                                                                                                           | Why it is not proposed                                                                                                                                        |
| -------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| S2. A JSDoc tag, `/** @pure */`                    | No new attribute. An editor without TypeShade reports nothing. It is the example of issue #3254, which leaves the spelling open. | Rule 1.8: a construct is a directive, a type or an attribute. Today `/** @prue */` is dropped with no word; a new check would be needed to report it (OD-13). |
| S3. A type of the result, `project(…): pure<vec4>` | No new attribute.                                                                                                                | The result is a `vec4`. The promise is about the function, which Rule 1.8 marks with an attribute.                                                            |
| A smaller promise: "writes nothing" only           | Less for the author to promise. It allows a drop, and the sharing of other expressions across the call, so it helps the example. | Two equal calls still run twice. The author could not say the second half.                                                                                    |
| Pure by default, and a word for the other case     | The author writes nothing.                                                                                                       | A wrong default changes a picture with no diagnostic. It also changes what each `declare function` means today.                                               |
| An option of `compile()`                           | No change of the language.                                                                                                       | The promise belongs to the declaration, which a library can hold in one file for all its users.                                                               |
| No change                                          | Nothing to learn.                                                                                                                | `const q = project(…);` gives one call. It does not let the compiler write the function that holds the call into its caller, nor share `sin(q.x)` across it.  |

**Risk.** The compiler cannot check the promise. When a marked function writes something, or gives another value
the second time, the program runs and the picture is wrong, with no diagnostic. The mark is opt-in, and its
documentation must name the conditions of P1.

The change adds one word for an author to learn, with P1. It removes nothing.

## Owner's decisions

### The example

```ts
"use typeshade";
@pure declare function project(p: vec2, h: f32): vec4;

function place(p: vec2): vec4 {
  return project(p, sin(p.x));
}

@fragment
export function fs(q: location<0, vec2>): vec4 {
  const a = place(q);
  return a * sin(q.x);
}
```

The GLSL today, for the same source without `@pure` (measured; the header lines are left out). `place()` stays a
function, and `sin(q.x)` runs twice:

```glsl
vec4 place(vec2 p) {
  return project(p, sin(p.x));
}
in vec2 q;
layout(location = 0) out vec4 _ret;

void main() {
  vec4 a = place(q);
  _ret = (a * sin(q.x));
}
```

The GLSL proposed, with `@pure` (measured with a prototype in a scratch copy):

```glsl
in vec2 q;
layout(location = 0) out vec4 _ret;

void main() {
  float _cse0 = sin(q.x);
  vec4 a = project(q, _cse0);
  _ret = (a * _cse0);
}
```

The WGSL changes in the same way.

### Entries

The proposal reverses no entry of `docs/owner-decisions.md`.

- OD-3: a construct exists only for what the author must state and the compiler cannot know. What a host
  function's body does is such a thing.
- OD-1: an attribute is the language's own syntax (Rule 1.8). An editor that does not know it decides nothing.
- OD-8 is not touched: `pure` is the compiler's own attribute, as `vertex` is.
- OD-12: a marked call is taken in a loop update, so the mark does not keep that gap.
- OD-13: a mark in the wrong place is refused with its reason.
- OD-14: a new name and its meaning are the owner's decision.
- OD-20: the declaration of `pure` carries TSDoc.

It reverses a sentence of an accepted proposal. Change 0209, D5, says: "The author states no property, and the
language has no word for one (OD-3)." Its "Owner's decisions" repeats this under OD-3. The owner approved that
proposal on 2026-12-23. The three questions of that day did not ask about this sentence. The new fact is the
measured cost of issue #3254.

### The owner's answer

The owner read the example, P1 and P2 in short, the change of 0209 and both questions in the conversation on
2026-12-24, KST. The session asked: "두 질문 모두 추천대로 `@pure`를 도입하는 것으로 정하고, 제안서 PR을 올려 검사가
통과하면 병합할까요?" (English: "Shall I settle both questions as recommended and introduce `@pure`, open the
proposal pull request, and merge it when the checks pass?"). The owner answered: "네" (English: "Yes"). So the
language gets the word, and it is `@pure` before the declaration.

### Questions for the owner

1. **Does the language get a word for this promise?**
   - The author promises P1: the function writes nothing, does not discard, takes no derivative in a fragment entry
     (a texture sample with an implicit level among them), and gives one value for equal arguments.
   - The compiler may then share and drop calls. It never runs a call that the program would not run, and never
     more often than the program does.
   - Recommendation: yes.
   - Reason: only the author knows what the host's text does.
   - Risk: a wrong mark gives a wrong picture with no diagnostic. It changes D5 of change 0209.
   - Undo: possible until the first release (OD-6).
2. **Is the word `@pure`, before the declaration?**
   - The other spelling is the comment `/** @pure */`.
   - Recommendation: `@pure`.
   - Reason: Rule 1.8 marks a function with an attribute, and a misspelled attribute is refused.
   - Risk: an editor without the TypeShade extension underlines it, as it does `@vertex`.
   - Undo: possible until the first release (OD-6).

## Why the compiler cannot do it

The compiler never sees the text of a host function: the host joins the two texts after the compile. So it
cannot find a write, a `discard` or a derivative in it. Reading the host's text in `compile()` would give the
compiler a GLSL and a WGSL reader, and the host often writes that text at run time.

## What it touches

- Rule 6.7: `pure` joins the list of attributes.
- Rule 6.12: P1, P2, P3 and the CPU run. Its sentence "each written call runs where it is written" gains "with no
  mark". The same sentence of surface §79 gains it too.
- Rule 7.9: a marked call is not a call that writes. The loop update sentence excepts it.
- Rule 9.6: a row `pure` beside `extern`: "promises that a host function writes nothing and gives one value for
  equal arguments". WGSL has no such attribute and ECMAScript no such name, so the source is (c) of Rule 2.1,
  and Rules 9.7 and 13.6 add the row.
- Surface §79: the example, the conditions of P1, the risk and the loop update.
- Export: `ExternFnDecl` gains an optional field for the promise. `externFn()` of the IR builder does not take it
  in this change.
- `names`: `pure`, an attribute.
- Language service: the declaration of `pure` with its TSDoc, completion before a `declare function`, a hover
  that says the function is marked, and the `TS1206` filter (`FUNCTION_ATTRIBUTES` in
  `src/language-service/diagnostics/filter-predicates.ts`).
- Diagnostics: `TS8028` lists the supported attributes, so its text gains `@pure`. A misspelled mark (`@prue`) on
  a `declare function` must name `@pure`; today its text is about a stage attribute.
  `TS8006` for a loop update names a host function with no `@pure`.
- Also: `packages/prettier-plugin` (a test case), `packages/mcp/skills/typeshade/`, `AUTHORING.md`,
  `CHANGELOG.md`, `reqs/`.
- Tests, both halves where an author writes the form:
  - each accepted and refused form of P3;
  - the example's GLSL and WGSL text, through Tint and WebGL2;
  - two branches with one equal call each, a loop that can run zero times, a call in a branch inside a loop,
    `?:`, `&&` and `||`, each also through a function of the file that reaches the call;
  - one test for each pass that moves code;
  - a marked call in a loop update, with `continue`, with a `break` before the first update, and through a function
    of the file;
  - the CPU run gives the same values with the mark and without it.

### Draft impact estimate

- Technical work, estimated from the source and a prototype:
  - one attribute in the front end;
  - one field on the host function's declaration in the IR;
  - a third answer in the passes: a marked call has no effect, and it must not run early. This holds for `cse`,
    `licm` and each other pass that moves code, and for a function of the file that reaches the call.
- Removing the entry of `src/core/passes/effects.ts` is not enough. `cse` and `licm` then run the call ahead of a
  branch and of a loop (measured with the prototype).
- The places that ask whether a function reaches the host must still see a marked one: `grad`, the kernel check,
  the host view, the runtime's refusal and the CPU run.
- Dropping an unused marked call is work of its own: the prototype kept it.
- Compatibility: no program changes unless it writes the mark. `@pure` on a `declare function` is refused today
  (`TS8020`, with a sentence about a stage attribute).
- The change adds bytes to the compiler bundles. The number is unknown.
- Duration and cost: unknown.

### Independent review record

An agent session that did not write this proposal reviewed it on 2026-12-24 (UTC). It reviewed the uncommitted
draft, at `223943d6c`. Verdict: not ready for the owner. It found no reversed entry. The author checked the
findings again at `0fa402968`.

| Finding                                                                                            | Answer                                                                                                                                              |
| -------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------- |
| H1. P2 forbids what the compiler does with a function of the file. One effect flag cannot give P2. | Fixed: P2, the estimate, the tests. The author found also that a function of the file which reaches a marked call moves the same way; P2 covers it. |
| H2. Rule 9.6 and the export `ExternFnDecl` are missing. §3 may need an edit.                       | Fixed for the rule and the export. §3 is not listed: `pure` is not a stage attribute, and §79 holds its places.                                     |
| H3. `void`, a repeated mark, `extern<T>`, a global of the host, a statement call have no meaning.  | Fixed: P1, P2, P3.                                                                                                                                  |
| M1. A derivative under a branch is not settled.                                                    | Fixed: "Excluded".                                                                                                                                  |
| M2. The record hides that the owner approved the sentence of 0209.                                 | Fixed: "Entries". The record also says that the owner's three questions did not ask about it.                                                       |
| M3. The alternatives are not balanced, and Rule 1.8 is missing.                                    | Fixed: the table.                                                                                                                                   |
| M4. Question 1 lacks the content of the promise, and question 2 its undo.                          | Fixed: the questions.                                                                                                                               |
| M5. Downstream, editor and skill work are misplaced or missing.                                    | Fixed: the front matter and "What it touches".                                                                                                      |
| M6. The CPU run can count calls.                                                                   | Fixed: "The CPU run".                                                                                                                               |
| L1 to L3. Format, baseline, pull request.                                                          | Fixed.                                                                                                                                              |
| L4 to L6. Implicit level in a vertex entry, "of the host's text", the two orders of `export`.      | Fixed: P1, P3.                                                                                                                                      |
| L7. A marked call in a loop update.                                                                | Fixed: the refusal is lifted for a marked call (OD-12). With the prototype it compiled, with `continue`; no driver ran the text.                    |

The same reviewer read the revised text on 2026-12-24 (UTC). Verdict: mergeable after three fixes.

| Finding                                                                                              | Answer                                                                  |
| ---------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------- |
| R1. The loop update does not say what `break` does. The prototype ran the call ahead of such a loop. | Fixed: "Loop update", the tests.                                        |
| R2. Question 1 said "no implicit derivative", where P1 forbids each derivative in a fragment entry.  | Fixed: the question. The conversation showed the owner "no derivative". |
| R3. The approval record claimed more than the owner was shown.                                       | Fixed: the approval record.                                             |
| R4. The cost sentence of P2 was too absolute.                                                        | Fixed: P2.                                                              |
| R5. The text of `TS8006` changes.                                                                    | Fixed: "Diagnostics".                                                   |
| R6. The pull request number and this record were missing.                                            | Fixed.                                                                  |

No finding is open. Not checked by the review or the author: Tint, ANGLE or a driver on the proposed text; the
38%; the production passes of `src/emit-prod.ts`; the two downstream repositories; bundle growth.

### Approval and plan record

The owner's answer is in "Owner's decisions". It decides the word, its spelling `@pure`, and P1 and P2 in short.
The agent settled the rest under the owner's entries, and reports it after the merge: P3 (OD-13), the loop
update (OD-12) and the exact text of P1 and P2. The merge of the pull request that holds this text is the
acceptance. No milestone and no responsible session is assigned yet.

### Configuration and validation record

The work of this repository is delivered by pull request #3288, based on `main` at `87313c7dc`. The downstream
work of the front matter is still owed.

| Item of "What it touches"            | Where                                                                                                                                                                                            |
| ------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| P3, each form, both halves           | `src/compiler/ts/host-functions/pure-mark.test.ts`                                                                                                                                               |
| P2, conditional shapes and each pass | `src/core/passes/pure-host-calls.test.ts`, also through one function of the file and through two. `src/core/passes/opt/cse/late.test.ts` holds where `cse` may share a call, on IR built by hand |
| The example, Tint and WebGL2         | `scripts/host-symbol-cases.ts`: `host-symbols/pure`, and `host-symbols/pure-branch` for conditionals beside a derivative                                                                         |
| A marked call in a loop update       | `src/core/passes/pure-host-calls.test.ts`                                                                                                                                                        |
| The CPU run                          | `src/core/passes/pure-host-calls.test.ts`                                                                                                                                                        |
| Excluded                             | `src/core/passes/pure-host-calls.test.ts`: `grad`, a kernel loop, a barrier under the value of a marked call, and `TS8052`                                                                       |

Checks, 2026-12-28 (UTC), Bun 1.5.0.

- On `17cf61b19`, before the last fix of the uniformity analysis: the full suite, `bun run gate:compile` (656 examples,
  0 failures on Tint and WebGL2) and `bun run gate:journeys` passed. The tests of the passes, of the host functions and the policy tests passed after them.
- `bun run build` and `bun run gate:boundary` passed. No bundle passed its ceiling.
- `tsc` for both configurations, `bun run lint`, `bun run docs:refs` and `bun run reqs:sync` reported nothing.
  Doorstop reported no warning after the review of the items.
- A random program check compared the marked calls of 898 programs with the unmarked ones, on the CPU, for the
  emitted WGSL and GLSL, `optimize()`, `inline()` and `obfuscate()`. It found no added call and no different value.

Two independent reviews read the work. They found the missing tests of change 0209, a derivative beside a marked call
that Tint refused, tests that could not see an eager arm, and texts that contradicted each other. A re-review found
the same derivative through a helper that takes an object. All of these are fixed.

Deviations from the text above.

1. **Equal marked calls are not shared across a call of a host function with no mark.** P2 permits sharing and does
   not require it. The same holds for a read of an `extern<T>` and an equal expression in a function that holds such a
   call. Closed: the text of surface §79 says "may share".
2. **`inline()` does not inline a function that reaches a host call.** The default emit does. P2 permits it. Closed.
3. **A `?:` or a `select()` with a marked call in an arm is a branch to the uniformity analysis.** The text above does
   not name it. Without it, a derivative in the other arm was inside an `if`, and Tint refused the text. The same holds in the
   summary of a called function. So `select(dpdx(h(x)), y, c)` is `TS8052` only with the mark. Its text names a `?:`.
   Closed: Rule 6.12, surface §79 and `CHANGELOG.md` say it.
4. **In a file with no `import` and no `export`, `const pure = 1.;` compiles, and the editor reports `TS2451`.**
   `vertex` and `invariant` do the same. Open.
5. **`@pure` on a field of an interface is a syntax error**, not `TS8028`. Open.
6. **Surface §54 still says that a `?:` of a scalar or a vector is always `select`.** With a marked call in an arm it is
   an `if`, as §79 says. This proposal does not declare §54, so the sentence is not changed here. Open: a documentation
   pull request of its own corrects it.
7. **A program can be `TS8052` only with the mark.** In `if (h(k) > 0.) { if (q.x > 0.) { return …; } r += q.x; }`
   with `r = dpdx(r)` after it, `k` a uniform, the unmarked call gets a `let` of its own and the program compiles.
   The marked program is refused. The refusal gives no wrong text. Open.

## What it owes downstream

- `typeshade.github.io`: the page on host functions and the record in `compiler-changes.md`. Not searched yet.
- `vscode-typeshade`: the grammar that lists the attributes and the record in `compiler-changes.md`. Not searched
  yet.
