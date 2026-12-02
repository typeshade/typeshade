---
id: '0160'
title: A union of GPU types is a value with a tag, and a narrowing test reads the tag
status: draft
rules:
  - '7.8'
  - '7.10'
surface:
  - 28
  - 76
exports: []
exports-removed: []
codes: []
examples: []
names: []
downstream:
  - repo: typeshade.github.io
    what: The constructs page and the TS8002 listing stop naming a union of GPU types as refused and describe the tag; compiler-changes.md records 0160
  - repo: vscode-typeshade
    what: The skill drops "one function per type" as the remedy for a union and shows the narrowing forms; compiler-changes.md records 0160
---

**Document control**

| Field                         | Record                                                                                                                                                                                                            |
| ----------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Identity and status           | Proposal 0160, `status: draft`. The front matter is the identity and lifecycle authority.                                                                                                                         |
| Date and attribution          | 2026-12-02, UTC (the drafting date). A Claude Code agent drafted it. The direction is the owner's, relayed by the orchestrating session `session_017fz53SGjwDwHVKa9RHKiEm`. The owner has not yet read this text. |
| Applicability / Effectivity   | The union mapping of `src/compiler/ts/`, the optional lowering of change 0093 and 0098, the three backends, the CPU oracle, `src/language-service/`. No release version is assigned.                              |
| Review baseline               | `origin/main` at `db2979bf9bb9da4e1ac0148f04487e7ac79abf9d`. Every fact below was checked in a worktree of that commit.                                                                                           |
| Review and revision authority | No PR is assigned yet. Git records revisions. PR review and merge records establish decisions.                                                                                                                    |

## What changes

**Fact** (`bothHalves` probe, `origin/main` at the commit above, 2026-12-02). Both halves refuse a union of GPU types in every position, with one text:

| Program                                                          | `compile()` and the editor                                                                                                                                                  |
| ---------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `type N = f32 \| i32; const n: N = x`                            | `TS8002: A union is more than one type and a GPU value has exactly one, so "f32 \| i32" would have to be f32 in one place and i32 in another. Write one function per type.` |
| `function g(x: f32 \| vec3)`, a narrowing with `typeof x`        | the same `TS8002` (one error, the narrowing is not read)                                                                                                                    |
| `class P { a: f32 \| vec3 = 1 }`                                 | the same `TS8002`, then `TS8003: Type mismatch: cannot assign f32 to f32 \| vec3.`                                                                                          |
| `function g(x: f32 \| undefined)`, narrowed with `!== undefined` | accepted by both (Rule 7.10)                                                                                                                                                |

**Proposal.** A union of two or more GPU types is accepted. It is stored as an internal struct with a tag and one slot for each member, as `T | undefined` is stored as `{ value, present }` (Rule 7.10, change 0088).

1. The struct is `__union_<members>`: `{ tag: u32, m0: T0, m1: T1, … }`. A write of a member sets the tag and its slot. The other slots keep their zero.
2. A read of the union as one member needs a narrowing, as an optional needs one (Rule 7.10). A read of a member that nothing narrowed is refused in TypeScript's own place (TS2322 or TS2339) and in the compiler as `TS8003`, in one sentence that names the test to write.
3. **The tag comes from the value's origin.** The value written at an assignment, an argument or a `return` has a known member type (`f32` for `1.5`, `i32` for `i32(3)`), and the compiler sets the tag from it. No test is needed to give a union a tag. The narrowing forms are the ones TypeScript narrows by: `typeof x === "number"` and `typeof x === "boolean"`, a discriminant field of struct members (`x.kind === "a"`), and the same forms in `if`, `?:`, `&&`, `||`, `switch`, and an early `return`. They compare the tag.
4. **Arithmetic dispatches on the tag.** An operator or a builtin applied to a union whose members all admit it (`x + 1`, `abs(x)`) is a `switch` on the tag. Each case computes in the member's own type, and the result is a union of the case results. A member that does not admit the operator is refused in TypeScript's own place and as `TS8003`, with the member named.
5. A union may be a local, a parameter or the result of a function that is no entry point and no kernel function, a field of a function-scope struct, and an element of a fixed-size array: the positions Rule 7.10 gives an optional. A binding, a module variable, an override, an entry point's parameter or result, and a kernel function's parameter or result stay refused with the same `TS8002` sentence as the optional's, since the layout would carry a tag the host did not declare.
6. A union of an optional member (`f32 | vec3 | undefined`) flattens: the absent state is one more tag value.

**Semantics.** The WGSL and the GLSL ES 3.00 emit hold the struct and a branch on `tag`. The CPU oracle holds a JS value and the tag the same way, so the three give one result (Rule 11.7). A union that every use narrows at compile time may be reduced to the one member, since OD-9 allows any code with the same result.

**Refusals that remain**, each with its remedy:

| Form                                                                        | Refusal                                                   | Remedy                             |
| --------------------------------------------------------------------------- | --------------------------------------------------------- | ---------------------------------- |
| A union in a binding, an entry's I/O or a kernel function's I/O             | `TS8002`, the optional's sentence with the union's name   | Carry a `u32` tag beside the value |
| A union that holds a texture, a sampler, an atomic or an array with no size | `TS8002` as for the optional                              | Hold the member apart              |
| A string-literal union                                                      | unchanged: a key type (Rule 4.1) or `TS8002` for `string` | none                               |

**Decision (Q1).** The owner chose on 2026-12-02 with the words "추천안으로", relayed by the orchestrating session `session_017fz53SGjwDwHVKa9RHKiEm`: accept `f32 | i32`. The tag comes from the value's origin at the assignment, and arithmetic on the union dispatches on the tag (items 3 and 4 above). This proposal therefore does not refuse number-like members that share a TypeScript type.

**Open point (not decided here).** A developer has no spelling to branch on the member of `f32 | i32`: TypeScript's `typeof x === "number"` is true for both. A union of `f32` and `i32` can be built and computed with, but not tested. A later proposal gives that spelling. It adds an author-facing name or a form TypeScript does not know (Rule 1.7), so it needs its own proposal and the owner's decision. Until then, a program that must branch on the member wraps the members in structs with a discriminant field.

## Why

**Fact.** The gap register (PR #1890, not yet on `main`: section 4 item B-3) lists the refusal as resting on Rule 7.8, with no owner-decision text behind it.

**Decision.** The owner answered "네" on 2026-12-02 to the recommendation to accept B-3 with a tag, "as `T | undefined` already works (Rule 7.10)", relayed by the orchestrating session.

**Inference.** The refusal says "the emitted code would have to pick". OD-9 says that a tag and a branch are allowed rewrites, and Rule 7.10 is the working precedent.

**Alternatives.** Keep the refusal: contradicts OD-12. Accept a union and monomorphise each use: fails where a union is stored in a struct or an array.

## Owner's decisions

This proposal rests on these entries of `docs/owner-decisions.md`. It reverses none.

- OD-9: a tag and a branch are allowed rewrites; the program need not translate one-to-one.
- OD-12 (PR #1887, merged as `d1b8d3b1`): a form TypeScript accepts is not refused for the compiler's convenience.
- OD-3: the tag is the compiler's work, not the author's.
- OD-7 is kept: no default type is added. OD-8 is not touched.

## Why the compiler cannot do it

The compiler cannot accept a union without a rule, since Rule 7.8 refuses it. The author writes no new name and no new form; the narrowing is TypeScript's. The change adds no name, no code and no surface form, and it removes a refusal.

## What it touches

- `rules: 7.8, 7.10`. Rule 7.8 drops "a union of two GPU types" from its list. Rule 7.10 names the union's tag beside the optional's flag.
- `surface: 28, 76`. The `f32 | vec3` row of §28 moves out of the refused types. §76 (the optional) gets the tag and the shared absent state.
- `codes`: none. `TS8002` keeps its sentence for the positions that stay refused. `TS8003` gets the new "read a member that nothing narrowed" sentence.
- `names`: none.

**Host view.** A union never reaches a binding, so `reflect()` and the host see no union. **Both halves.** The editor reads TypeScript's union and narrowing natively. The compiler's narrowing walk (Rule 7.10) is extended to `typeof` and a discriminant. A test uses `bothTake` and `bothRefuse` of `src/testing/both-halves.ts` on each row above, and measures against Tint only the WGSL of the emitted branch, with its valid neighbours (Rule 13.3).

### Draft impact estimate

- **Known.** A new internal struct (as change 0088), the narrowing walk of change 0093, three emit paths and the oracle.
- **Estimate** (basis: change 0088, which did the optional for one payload; no measurement): large, one to two weeks. The size of a union of many members and of generic specialization is **unknown**.
- **Compatibility.** No program that compiles today changes.
- **Decisions before acceptance:** none open in this proposal. Q1 is decided (above). The spelling to branch on a number-like member is an open point for a later proposal.

### Independent review record

This record does not yet apply. No reviewer has read this draft. The review is required before the owner decides.

### Approval and plan record

This record does not yet apply. Acceptance will require the owner's decision, the PR and merge reference, the approved revision and the agreed milestones.

### Configuration and validation record

This record does not yet apply. Delivery will require the implementing commits, the delivered configuration and the observed results of the functional and document checks.

## What it owes downstream

- `typeshade.github.io`: search the constructs page and the TS8002 listing for "union" and "one function per type". Record 0160 in `compiler-changes.md`.
- `vscode-typeshade`: search the skill for the same text. Record 0160 in `compiler-changes.md`.

## Before and after

```ts
"use typeshade";
type N = f32 | i32;
function twice(n: N): N {
  return n + n;
}
export function f(x: f32): f32 {
  const a: N = x;
  const b: N = i32(3);
  const c = twice(a);
  const d = twice(b);
  return x;
}
```

- **Before:** `TS8002: A union is more than one type and a GPU value has exactly one, so "f32 | i32" would have to be f32 in one place and i32 in another. Write one function per type.`, in both halves.
- **After:** the program compiles. `a` holds tag `0` and the `f32` slot, `b` holds tag `1` and the `i32` slot, and `n + n` is a `switch` on the tag: `f32` addition in case `0`, `i32` addition in case `1`. `c` and `d` are unions again, with the tag of their own operand. The narrowing example of `f32 | vec3` with `typeof` stays valid too.
