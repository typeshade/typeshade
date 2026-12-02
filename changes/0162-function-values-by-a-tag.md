---
id: '0162'
title: A function is a value an author can hold, return and choose; a call of a function value is a branch on a tag
status: draft
rules:
  - '8.17'
  - '8.18'
surface:
  - 4
  - 14
exports: []
exports-removed: []
codes: []
examples: []
names: []
downstream:
  - repo: typeshade.github.io
    what: The constructs page and the TS8099 listing stop naming a function value as refused and describe the tag; compiler-changes.md records 0162
  - repo: vscode-typeshade
    what: The skill drops "a shader has no function values"; compiler-changes.md records 0162
---

**Document control**

| Field                         | Record                                                                                                                                                                                                            |
| ----------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Identity and status           | Proposal 0162, `status: draft`. The front matter is the identity and lifecycle authority.                                                                                                                         |
| Date and attribution          | 2026-12-02, UTC (the drafting date). A Claude Code agent drafted it. The direction is the owner's, relayed by the orchestrating session `session_017fz53SGjwDwHVKa9RHKiEm`. The owner has not yet read this text. |
| Applicability / Effectivity   | The local-function and function-parameter lowering of `src/compiler/ts/`, the three backends, the CPU oracle, `src/language-service/`. No release version is assigned.                                            |
| Review baseline               | `origin/main` at `db2979bf9bb9da4e1ac0148f04487e7ac79abf9d`. Every fact below was checked in a worktree of that commit.                                                                                           |
| Review and revision authority | No PR is assigned yet. Git records revisions. PR review and merge records establish decisions.                                                                                                                    |

## What changes

**Fact** (`bothHalves` probe, `origin/main` at the commit above, 2026-12-02). Both halves give one text for each form:

| Program                                           | `compile()` and the editor                                                                                                                    |
| ------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------- |
| `const g = sq; g(x)`                              | `TS8099: "sq" is a function, and a shader has no function values: nothing at run time can hold one, return one or choose between two. …`      |
| `function mk(k): (a: f32) => f32 { … }; mk(2)(x)` | `TS8002: "(a: f32) => f32" is a function type, and nothing a shader holds is a function: …`, then `TS8004: Unknown function "mk(2)".`         |
| `const fs = [sq, neg]` and a call of `fs[0]`      | `TS8099` for each of `sq` and `neg`, then `TS8004: Unknown function "fs[0]".`                                                                 |
| `ap(x > 0 ? sq : neg, x)`                         | `TS8099: "g" of "ap" takes a function, … "x > 0 ? sq : neg" would choose one at run time, and a shader has no function value to choose with.` |
| `ap(sq, x)` with `ap(g: (a: f32) => f32, …)`      | accepted by both (Rule 8.18)                                                                                                                  |

**Proposal.** A function value is a value of its function type. It is defunctionalised: the compiler gives it a tag, and a call of it branches on the tag.

1. The functions of one function type that the program turns into a value are numbered `0..n-1`. The set is closed by the program, since the compiler reads the whole source (Rule 8.9).
2. A function value is stored as `{ tag: u32, c0, c1, … }`. The slots `c0…` hold what the functions of the set capture by value (Rule 8.17). The other slots keep their zero.
3. A call `g(x)` is a `switch` on `g.tag`. Each case calls the concrete function, with the captured values passed as Rule 8.17 passes them.
4. A function value may be held in a local, passed, returned, chosen by `?:`, stored in a field of function scope or in an element of a sized array. The Rule 8.18 copies stay as an optimization where one function reaches a parameter (OD-9): the result is the same.
5. An immediately invoked function (`(() => 1)()`) and a method passed as a callback (`obj.m` as a value) are function values. A method value holds the receiver by the rule of Rule 8.10.

**Semantics.** The WGSL and the GLSL ES 3.00 emit hold the struct and a `switch`. The CPU oracle holds the same struct and the same branch, so the three give one result (Rule 11.7). A function value that the compiler resolves to one function at compile time is emitted as a direct call.

**Refusals that remain**, each with its remedy:

| Form                                                                                                  | Refusal                                                                                    | Remedy                                        |
| ----------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------ | --------------------------------------------- |
| A function value in a binding, an entry's I/O or a kernel function's I/O                              | `TS8002`: a tag and captures have no host layout                                           | Branch on a `u32` the host passes             |
| A function value whose set is open (an `export` taken by the host, an import the file cannot read)    | `TS8002`: the set of functions must be known in the program                                | Declare the functions in the file             |
| A call cycle through a function value                                                                 | `TS8031` (Rule 8.4 reads a call of a function value as a call of each function of its set) | See proposal 0163 for recursion               |
| A closure that stored a variable it writes, or one that escapes its scope with a by-reference capture | `TS8002` naming the variable (see Q1)                                                      | Capture a copy, or keep the call in the scope |

**Open (Q1).** A by-value capture fits in the struct. A by-reference capture (Rule 8.17: a variable a local function writes) needs a pointer to a variable of the enclosing body, and WGSL has no pointer in a struct. This text allows the by-reference capture only where the function value does not leave the scope of the variable, as Rule 8.18 does now, and refuses the rest. The owner decides whether this stays.

**Compiler's choice (not an owner question).** The layout of the captures (one slot for each capture, or one shared array for each type) and the size of the struct are the compiler's work (OD-3, OD-9). Each layout gives one result.

## Why

**Fact.** The gap register (PR #1890, not yet on `main`: section 4 item B-1 and row G-32) says the refusal's reason is the target, and that no owner-decision text requires it.

**Decision.** The owner answered "네" on 2026-12-02 to the recommendation to accept B-1 by defunctionalisation (a tag per function and a branch), relayed by the orchestrating session.

**Inference.** The refusal says "nothing at run time can hold one". OD-9 names "a tag and a branch" as an allowed rewrite, and OD-12 does not allow a refusal for the compiler's convenience. The existing Rule 8.18 copies are one form of the same lowering that fixes the tag at compile time.

**Alternatives.** Keep the refusal: contradicts OD-12. Only copy per call (today): cannot return, store or choose a function at run time.

## Owner's decisions

This proposal rests on these entries of `docs/owner-decisions.md`. It reverses none.

- OD-9: a function need not remain a function; a tag and a branch are allowed.
- OD-12 (PR #1887, merged as `d1b8d3b1`): a form TypeScript accepts is not refused for the compiler's convenience.
- OD-5: a captured object is a reference.
- OD-3: the lowering is the compiler's work.
- OD-7, OD-8 are not touched.

## Why the compiler cannot do it

The compiler cannot accept the forms without a rule: Rule 8.17 refuses a function named as a value, and Rule 8.18 limits a function type to a parameter. The author writes nothing new: the forms are TypeScript. The change adds no name, no code and no surface form.

## What it touches

- `rules: 8.17, 8.18`. The sentences that refuse a function named as a value, and the last paragraph of Rule 8.18, change to the tag.
- `surface: 4, 14`. §4 (the line "a shader has no function values") and §14 (local functions) change.
- `codes`: none. `TS8099` and `TS8002` keep their sentences for the positions that stay refused.
- `names`: none.

**Host view.** No function value reaches a binding, so `reflect()` is unchanged. **Both halves.** The editor reads TypeScript's function types natively and accepts the forms; today both halves refuse. A test uses `bothTake` and `bothRefuse` on each row above, and the three targets run the same program.

### Draft impact estimate

- **Known.** A new IR value for a function (a tag and captures), a `switch` emit, the extension of the call-cycle check of Rule 8.4, and three backends. The register estimates L.
- **Estimate** (basis: the register's size class; no measurement): large, two or more weeks. The cost of Q1 is **unknown**.
- **Compatibility.** No program that compiles today changes.
- **Decisions before acceptance:** Q1 (author-visible: which by-reference captures are refused).

### Independent review record

This record does not yet apply. No reviewer has read this draft. The review is required before the owner decides.

### Approval and plan record

This record does not yet apply. Acceptance will require the owner's decision, the PR and merge reference, the approved revision and the agreed milestones.

### Configuration and validation record

This record does not yet apply. Delivery will require the implementing commits, the delivered configuration and the observed results of the functional and document checks.

## What it owes downstream

- `typeshade.github.io`: search the constructs page and the TS8099 listing for "no function values". Record 0162 in `compiler-changes.md`.
- `vscode-typeshade`: search the skill for the same text. Record 0162 in `compiler-changes.md`.

## Before and after

```ts
"use typeshade";
function sq(a: f32): f32 {
  return a * a;
}
function neg(a: f32): f32 {
  return -a;
}
export function f(x: f32): f32 {
  const g = x > 0 ? sq : neg;
  return g(x);
}
```

- **Before:** `TS8099: "sq" is a function, and a shader has no function values: …` in both halves.
- **After:** the program compiles. `g` holds a tag (`0` for `sq`, `1` for `neg`); `g(x)` is a `switch` on it.
