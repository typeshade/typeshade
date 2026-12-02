---
id: '0163'
title: A function may call itself where the compiler proves a depth bound; the compiler unrolls it or rewrites it to an explicit stack
status: draft
rules:
  - '8.4'
surface:
  - 4
exports: []
exports-removed: []
codes: []
examples: []
names: []
downstream:
  - repo: typeshade.github.io
    what: The constructs page and the TS8031 listing stop saying that WGSL has no call stack and name the proved-depth rule; compiler-changes.md records 0163
  - repo: vscode-typeshade
    what: The skill's text on TS8031 follows the new sentence; compiler-changes.md records 0163
---

**Document control**

| Field                         | Record                                                                                                                                                                                                            |
| ----------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Identity and status           | Proposal 0163, `status: draft`. The front matter is the identity and lifecycle authority.                                                                                                                         |
| Date and attribution          | 2026-12-02, UTC (the drafting date). A Claude Code agent drafted it. The direction is the owner's, relayed by the orchestrating session `session_017fz53SGjwDwHVKa9RHKiEm`. The owner has not yet read this text. |
| Applicability / Effectivity   | The call-cycle check (`TS8031`) and the inliner of `src/compiler/ts/`, the three backends, the CPU oracle, `src/language-service/`. No release version is assigned.                                               |
| Review baseline               | `origin/main` at `db2979bf9bb9da4e1ac0148f04487e7ac79abf9d`. Every fact below was checked in a worktree of that commit.                                                                                           |
| Review and revision authority | No PR is assigned yet. Git records revisions. PR review and merge records establish decisions.                                                                                                                    |

## What changes

**Fact** (`bothHalves` probe, `origin/main` at the commit above, 2026-12-02). Both halves give one text for every cycle:

| Program                                                           | `compile()` and the editor                                                                                            |
| ----------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------- |
| `fact(n)` calls `fact(n - 1)`; the caller passes the constant `5` | `TS8031: Recursive call: "fact" -> "fact". WGSL has no call stack, so a function must not take part in a call cycle.` |
| `a` calls `b`, `b` calls `a`; the caller passes the constant `4`  | `TS8031: Recursive call: "a" -> "b" -> "a". WGSL has no call stack, …`                                                |
| `r` calls itself in a branch `if (false)` that never runs         | `TS8031: Recursive call: "r" -> "r". …` (Rule 8.4: the check reads the calls before any optimisation)                 |

**Proposal.** Rule 8.4 changes from "a function must not take part in a call cycle" to "a function may take part in a call cycle where the compiler proves how deep the calls go".

1. **Proof.** For each cycle, the compiler looks for a bound `D` on the depth of calls at every call site that enters the cycle. The proof uses a measure that decreases at each call of the cycle and a base case that stops the calls. Its inputs are constants and the facts the compiler already evaluates (Rule 7.5's counted loops use the same facts).
2. **Unroll.** Where `D` is a constant and small, the compiler inlines the cycle `D` times. The emit holds no call cycle (OD-9).
3. **Explicit stack.** Where `D` is a constant but large, or the calls are not tail positions and the function has several recursive calls, the compiler rewrites the cycle to a loop over an explicit stack. The stack is an array of `D` frames. The frame holds the parameters, the locals live across a call and the return point.
4. **No proof, no program.** Where the compiler finds no bound, the program is refused, as today, with a new sentence that says the bound was not proved and what the compiler looked at (Rule 12.5).
5. The check of Rule 8.4 still reads the calls before any optimisation, so the proof does not depend on constant folding an author cannot predict. The proof is its own analysis, and the diagnostic names it.

**Semantics.** The three targets run the unrolled or stacked code. The CPU oracle runs the same rewritten code, so the three give one result (Rule 11.7). If the program computes more calls than `D` at run time, the program does not exist: the proof says it cannot.

**Refusals that remain**, each with its remedy:

| Form                                                             | Refusal                                                                                                        | Remedy                                   |
| ---------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------- | ---------------------------------------- |
| A cycle whose depth depends on a run-time value (a storage read) | `TS8031`, new sentence: `No depth bound is proved for "f" -> "f": the depth depends on "n", read at run time.` | Write a loop, or clamp `n` to a constant |
| A cycle with a proved bound above the limit of the stack         | `TS8031`: the bound and the limit                                                                              | Write a loop                             |
| A cycle through a function value (proposal 0162)                 | as the cycle of each function of its set                                                                       | as above                                 |

**Open (Q1).** When the compiler cannot prove a bound, the author could state one, so that the program compiles with a stack of the stated size. That adds an author-facing name or a form TypeScript does not know (Rule 1.7). This draft adds none. The owner decides whether a later proposal adds one.

**Compiler's choice (not an owner question).** The limit of an explicit stack is the compiler's work (OD-3, OD-11). The compiler measures it for each target (private memory in WGSL and GLSL ES 3.00 is small). A cycle above the limit is refused as not supported yet, never as impossible, and the sentence names the bound and the limit.

## Why

**Fact.** The gap register (PR #1890, not yet on `main`: section 4 row A-6 and section 6 Q-1) records the refusal as resting on Rule 8.4 and surface §4, and says that bounded recursion could be unrolled.

**Decision.** The owner answered "네" on 2026-12-02 to the recommendation to accept recursion where the compiler proves a depth bound (unroll or inline), or rewrites it to an explicit stack, relayed by the orchestrating session.

**Inference.** The refusal says "WGSL has no call stack". OD-9 rejects a target limit as the reason for a refusal, and OD-9 names a rewrite with the same result as allowed. OD-12 does not allow a refusal for the compiler's convenience.

**Alternatives.** Keep the refusal: contradicts OD-12. Accept recursion with an author-stated bound: adds a form (Q1). Accept every recursion with a run-time stack of unknown size: the target cannot hold it.

## Owner's decisions

This proposal rests on these entries of `docs/owner-decisions.md`. It reverses none.

- OD-9: a rewrite with the same result is allowed.
- OD-12 (PR #1887, merged as `d1b8d3b1`): a form TypeScript accepts is not refused for the compiler's convenience.
- OD-3: the proof and the rewrite are the compiler's work.
- OD-11: a missing target feature is provided by the compiler, never "impossible"; a recursion without a proved bound is refused as "not proved", not as impossible.
- OD-7, OD-8 are not touched.

## Why the compiler cannot do it

The compiler cannot accept a cycle without a rule: Rule 8.4 refuses every cycle. The author writes nothing new: the recursion is TypeScript. The change adds no name, no code and no surface form.

## What it touches

- `rules: 8.4`. The rule and its rationale change from "no call cycle" to "a proved depth"; the `Enforced by` line names the new sentence.
- `surface: 4`. The line on recursion in §4 changes.
- `codes`: none. `TS8031` stays, with one new sentence for the case where no bound is proved.
- `names`: none.

**Host view.** No recursion reaches a binding. `reflect()` is unchanged. **Both halves.** The editor reads TypeScript's recursion natively and accepts it today for any program. The proof is the compiler's alone, so the editor must report the same `TS8031` where the compiler finds no bound (Rule 12.7): the language service runs the same proof. A test uses `bothTake` and `bothRefuse` on each row above.

### Draft impact estimate

- **Known.** A new analysis (the measure and the base case), an inliner step, a stack rewrite, the extension of the call-cycle check, three backends and the editor's use of the proof.
- **Estimate** (basis: the register's size class; no measurement): large, two or more weeks. The power of the proof (which measures it recognises) is **unknown** and sets the size.
- **Compatibility.** No program that compiles today changes.
- **Decisions before acceptance:** Q1 (author-visible: whether an author may state a bound).

### Independent review record

This record does not yet apply. No reviewer has read this draft. The review is required before the owner decides.

### Approval and plan record

This record does not yet apply. Acceptance will require the owner's decision, the PR and merge reference, the approved revision and the agreed milestones.

### Configuration and validation record

This record does not yet apply. Delivery will require the implementing commits, the delivered configuration and the observed results of the functional and document checks.

## What it owes downstream

- `typeshade.github.io`: search the constructs page and the TS8031 listing for "no call stack". Record 0163 in `compiler-changes.md`.
- `vscode-typeshade`: search the skill for the same text. Record 0163 in `compiler-changes.md`.

## Before and after

```ts
"use typeshade";
function fact(n: u32): u32 {
  if (n <= 1) {
    return 1;
  }
  return n * fact(n - 1);
}
export function f(x: f32): f32 {
  return f32(fact(5));
}
```

- **Before:** `TS8031: Recursive call: "fact" -> "fact". WGSL has no call stack, so a function must not take part in a call cycle.`, in both halves.
- **After:** the program compiles. The compiler proves a depth of 5 from the call `fact(5)` and the measure `n`, and emits `fact` inlined five times, with no call cycle.
