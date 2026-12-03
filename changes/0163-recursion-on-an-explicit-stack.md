---
id: '0163'
title: A function may call itself; the compiler unrolls a recursion of known depth and runs any other on an explicit stack
status: accepted
rules:
  - '8.4'
  - '8.19'
  - '12.1'
surface:
  - 4
  - 14
  - 26
  - 68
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
| Identity and status           | Proposal 0163, `status: accepted`. The front matter is the identity and lifecycle authority.                                                                                                                      |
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

**Proposal.** Rule 8.4 changes from "a function must not take part in a call cycle" to "a function may take part in a call cycle". The compiler lowers each cycle in one of two ways, and the author writes nothing for either.

1. **Unroll.** Where the compiler proves a constant depth bound `D` for the calls that enter the cycle, and the inlined size is within the inlining cap, it inlines the cycle `D` times. The emit holds no call cycle (OD-9). The cap is the compiler's tuning; a recursion above it takes the stack.
2. **Explicit stack.** Every other cycle runs as a loop over an explicit stack. The stack lives in storage that the compiler owns (OD-10: the compiler handles the storage; OD-11: no tier lacks it). A frame holds the parameters, the locals live across a call, and the return point. The function body becomes a loop with a `switch` on the return point.
3. **No refusal for depth.** A depth that depends on a run-time value is accepted. The first draft refused it, with "write a loop" as the remedy. That remedy is dropped: it asked the author to do the compiler's work (OD-3).
4. **Stack overflow.** The stack has a capacity, which the compiler chooses and grows where the tier lets it (OD-10). When a call needs a frame and the stack is full, the work item sets the run-time error flag below with a `RangeError` ("Maximum call stack size exceeded", as JavaScript says) and stops. The CPU tier throws the same `RangeError`. The decision of the owner follows this list. The flag is defined in proposal 0161.
5. **No author-stated bound.** The first draft left open whether an author may state a depth. The answer is no: OD-3 puts the compiler's work on the compiler, and a stated bound would be a new form to learn (Rule 1.7). That question is closed and removed.
6. **Rule 8.4's sentence on the dropped branch.** Rule 8.4 says that "a call in a branch the optimizer would drop is a cycle too". The sentence is removed with the refusal. A cycle is still read from the calls as written, before optimisation, and the lowering above runs on that graph. The result of the program does not depend on constant folding, since both lowerings give the value that the call would give (Rule 11.7): `if (false) { return r(n); }` is a cycle whose depth the proof finds to be 0, and the unroll inlines it away.

**Decision (run-time error).** The owner said "승인" on 2026-12-02, on the recommendation, relayed by the orchestrating session `session_017fz53SGjwDwHVKa9RHKiEm`: a GPU run-time error is reported to the host after the call. The shader sets an error flag and stops that work item. After the call the runtime reads the flag and throws, `RangeError` for a recursion stack overflow here and `TypeError` for a failed unproved `a as B` in proposal 0161, naming the source line. The values the failed call wrote are unspecified. The CPU tier throws the same.

**The run-time error flag.** Proposal 0161 owns the definition of the flag: the packed record (a site that names file and line), the `atomicMax` write, the mechanism for each stage and tier, the "not supported yet" cases, the host read after the call, and the changes to Rules 8.21, 11.7 and 11.8 and surface §64. This proposal merges after proposal 0161, which defines the flag it cites. It adds one thing: a stack overflow sets code `1` (`RangeError`). A stack overflow in a vertex stage, or in a WebGL2 pass with no free draw buffer, is refused as 0161 words it ("not supported yet"). The capacity of the explicit stack differs from the capacity of JavaScript's call stack, so the depth at which `RangeError` is raised is not the depth at which JavaScript raises it. Only the error class and the message mirror JavaScript.

**Semantics.** The three targets run the unrolled or the stacked code. The CPU oracle runs the same code, so the three give one result (Rule 11.7), including the overflow error.

**Refusals that remain.** One only: a tier that does not yet provide the stack storage refuses a cycle that needs the stack as `TS8031`: `recursion on this tier is not supported yet`. This is open work (OD-11), not a limit of the design.

**Two examples.** The direct example is under Before and after. A mutual cycle:

```ts
"use typeshade";
function isEven(n: u32): bool {
  return n == 0 ? true : isOdd(n - 1);
}
function isOdd(n: u32): bool {
  return n == 0 ? false : isEven(n - 1);
}
export function f(x: f32): f32 {
  return isEven(u32(x)) ? 1 : 0;
}
```

Before, both halves give `TS8031: Recursive call: "isEven" -> "isOdd" -> "isEven". …` (the same shape as the probe of `a` and `b` above). After, `x` is a run-time value, so no constant depth exists: the pair runs on the stack, and the stack holds one frame for each call.

## Why

**Fact.** The gap register (row A-6 and question Q-1) records: "WGSL: no call stack. Note: bounded recursion could be unrolled", and asks whether the compiler unrolls it (OD-9) or the rule refuses it for good.

**Decision.** The owner answered "네" on 2026-12-02 to the recommendation to accept recursion (with B-4, B-3, B-5, B-2 and B-1): the compiler unrolls or inlines where it proves a depth bound, or rewrites to an explicit stack, relayed by the orchestrating session. The independent review of 2026-12-02 then asked for a stack in compiler-owned storage for every other cycle, a defined error on overflow, and no author-stated bound. The stack and the missing author-stated bound are the proposal's text and not a recorded owner decision; the owner reads them at the merge. The error report is the owner's decision (below).

**Inference.** The refusal says "WGSL has no call stack". OD-9 rejects a target limit as the reason for a refusal, and OD-9 names a rewrite with the same result as allowed. OD-12 does not allow a refusal for the compiler's convenience.

**Alternatives.** Keep the refusal: contradicts OD-12. Accept recursion with an author-stated bound: adds a form and puts the work on the author (OD-3). Accept every recursion with a run-time stack of unknown size: the target cannot hold it.

## Owner's decisions

This proposal rests on these entries of `docs/owner-decisions.md`. It reverses none.

- OD-9: a rewrite with the same result is allowed.
- OD-12 (merged as `d1b8d3b1`): a form TypeScript accepts is not refused for the compiler's convenience.
- OD-3: the proof and the rewrite are the compiler's work.
- OD-10 and OD-11: the stack is storage the compiler provides on each tier; a tier without it says "not supported yet", never "impossible".
- OD-7, OD-8 are not touched.

## Why the compiler cannot do it

The compiler cannot accept a cycle without a rule: Rule 8.4 refuses every cycle. The author writes nothing new: the recursion is TypeScript. The change adds no name, no code and no surface form.

## What it touches

- `rules: 8.4`. The first sentence, the dropped-branch sentence and the rationale ("WGSL has no call stack, and matching the optimizer would make the answer depend on constant folding an author cannot predict") change as items 1 to 6 say; the `Enforced by` line moves from `TS8031 RECURSION` to the new tests.
- `surface: 4`. The line on recursion in §4 changes.
- `rules: 8.19, 12.1` and `surface: 14, 26, 68` (amendment, 2026-12-03). These places still describe every call cycle as refused, and the prose follows the code. Rule 8.19: the sentence "A call back into a body still being lowered is a call cycle, and must be refused as one (Rule 8.4)", the rationale's "which is refused anyway" and the `TS8031` text of its `Enforced by` line. Rule 12.1: the pinned `TS8031` sentence quoted in its `Derives from` line. Surface §14: a default that calls back into the caller ("That is a call cycle, and it is refused as one") and "a function whose type waits on itself, which is a call cycle and refused as one (§4)". Surface §26: "A call cycle through methods" and its `TS8031` listing, and the cycle check through a dotted name. Surface §68: "A call cycle through them is still refused (Rule 8.4)". Each sentence changes to say that the cycle is accepted (Rule 8.4), or, for a form the delivered work does not take yet, that it is not supported yet (OD-11). No rule gains or loses a requirement beyond what items 1 to 6 already state.
- `codes`: none. `TS8031` stays for the tier sentence only; the cycle sentence is removed.
- `names`: none.

**Host view.** `reflect()` is unchanged. A call that overflows the stack rejects with `RangeError` (the flag of proposal 0161): a new error the host can see. **Both halves.** The editor reads TypeScript's recursion natively and accepts it today for any program. The compiler accepts every cycle, so the editor needs no proof: both halves accept a cycle and neither reports `TS8031` (except the tier sentence of Refusals that remain, which only `compile()` reads, since the editor has no tier). A test uses `bothTake` and `bothRefuse` on each row above.

### Draft impact estimate

- **Known.** A new analysis (the measure and the base case), an inliner step, a stack rewrite, the extension of the call-cycle check, three backends and the editor's use of the proof.
- **Estimate** (basis: the register's size class for row A-6; the existing inliner and the optional's walk; no measurement of the stack storage): large, two or more weeks. The power of the proof (which measures it recognises) is **unknown** and sets the size.
- **Compatibility.** No program that compiles today changes.
- **Decisions before acceptance:** none open. The run-time error decision is recorded in this proposal.

### Independent review record

Reviewer: the orchestrating session's reviewer, 2026-12-02, reading the head before this revision. Verdict: blocked. Answers of the author:

1. Record the decision with its words; drop "OD-12 not yet on main"; cite the register's content; give estimate bases. Fixed.
2. Unproved depth: accept with an explicit stack in a storage buffer, or word it "not supported yet". Fixed: the stack, with "not supported yet" only for a tier that lacks the storage. The title no longer says "proved depth". The remedy "write a loop" is dropped.
3. Reject the author-stated bound under OD-3. Fixed: item 5; Q1 is removed.
4. Q2 is an implementation fact. Fixed: it is the compiler's choice (item 4 and the first lines).
5. Define the overflow behaviour. Fixed: item 4, and proposal 0161 defines the flag.
6. Fix Rule 8.4's wording against `if (false)`. Fixed: item 6.
7. Add a mutual-recursion example and an inlining cap. Fixed: the two examples and item 1.

Re-review: the orchestrating session's reviewer, 2026-12-02, reading the head `b427ff32`. Verdict: blocked on one finding.

8. The overflow error is an author-visible choice that was listed as "none open". Fixed: it went to the owner as a question, the owner decided ("승인", above), and proposal 0161 defines the flag.

Second re-review: the orchestrating session's reviewer, 2026-12-02, reading the head `60de4e12`. Verdict: blocking. Findings and the author's answers:

9. The flag has no write for every stage and tier. Fixed in proposal 0161 (the table and the "not supported yet" cases); this proposal cites it.
10. `atomicCompareExchangeWeak` can fail by spurious retry. Fixed in 0161 (`atomicMax`).
11. The host contract changes. Fixed in 0161 (Rules 8.21, 11.7, 11.8, surface §64).
12. Keep the flag text in one proposal. Fixed: 0161 owns it, and this proposal cites it.
13. The read-back cost. Fixed in 0161, item 8.
14. The approval record wording. Fixed: the quotes are as relayed, and "conditional on the independent review" is removed.
15. The `RangeError` capacity. Fixed: the capacity differs from JavaScript's, so the depth differs (above).

Third review: the orchestrating session's reviewer, 2026-12-02, reading the head `cb8543ff`. Verdict: no blocking finding. One note for this proposal:

16. State that it merges after 0161. Fixed: the sentence under "The run-time error flag". The notes on the flag itself are fixed in proposal 0161.

### Approval and plan record

The orchestrating session relayed these owner statements of 2026-12-02: "네 승인할게요", after the owner was told about the B proposals, and "승인" for the recommendation that a GPU run-time error is reported to the host through an error flag (the decision above). This agent did not see the owner's words; it records what was relayed. The status line is `accepted` in this pull request, and the agreement is the merge of this pull request (`changes/README.md`, The lifecycle). Responsibilities and milestones are not assigned. No duration or cost estimate is established.

### Deviations

Part 1 of the implementation is pull request 1937. Each row is a difference between the text above and the delivered work.

| No. | Approved text                                                                                                                                                  | Delivered work                                                                                                                                                                                                                                                                                                              | Disposition |
| --- | -------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------- |
| D1  | Item 1: the compiler unrolls a cycle of proved constant depth, and the emit holds no call cycle. The Before and after example emits `fact` inlined five times. | The unroll is not delivered. Every cycle runs on the explicit stack, so `fact(5)` gives 120 on the stack. The emit holds no call cycle, but it holds the machine.                                                                                                                                                           | open        |
| D2  | A function in a cycle is accepted.                                                                                                                             | A function in a cycle that writes no result type is refused as `TS8031`, "not supported yet": the compiler infers the result from the body, and a cycle gives it no first return to read. This is a gap to close (OD-12).                                                                                                   | open        |
| D3  | A function in a cycle is accepted.                                                                                                                             | A cycle through a function that writes a parameter (an object parameter the function writes, a setter) is refused as `TS8031`, "not supported yet": the frame copies a parameter by value. This is a gap to close (OD-5, OD-12).                                                                                            | open        |
| D4  | Item 2: a frame holds the parameters, the locals live across a call and the return point.                                                                      | A frame holds every local of the function, live or not. The result is the same.                                                                                                                                                                                                                                             | open        |
| D5  | Item 4: the compiler chooses the capacity and grows it where the tier lets it.                                                                                 | The capacity is 128 frames for every cycle and does not grow.                                                                                                                                                                                                                                                               | open        |
| D6  | Refusals that remain: a tier without the stack storage refuses with `recursion on this tier is not supported yet`.                                             | The overflow check is a run-time check of change 0161, so a vertex entry, and a stage that cannot take the record, refuse with the sentence of change 0161: `A run-time check ... is not supported yet (change 0161).`                                                                                                      | open        |
| D7  | Rule 8.4 accepts every cycle.                                                                                                                                  | A cycle through the functions a call hands to a parameter of function type ("calls itself, through the functions it is handed") is still refused as `TS8031`. Change 0162 owns that form.                                                                                                                                   | open        |
| D8  | The prose follows the code.                                                                                                                                    | The sentences that still describe the refusal in Rule 8.19 (line 1041), Rule 12.1, language-design.md line 385, and surface sections 7, 14, 26 and 68 (among them lines 4453 and 10582) are not changed, since this proposal declares only Rule 8.4 and surface section 4. A proposal that widens the scope owes that edit. | open        |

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
