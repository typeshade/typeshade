---
id: '0160'
title: A union of GPU types is a value with a tag, and a narrowing test reads the tag
status: accepted
rules:
  - '5.3'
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
| Identity and status           | Proposal 0160, `status: accepted`. The front matter is the identity and lifecycle authority.                                                                                                                      |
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

**Definitions** (answers to the review of 2026-12-02; each is a rule of the proposal):

1. **Tag from a literal.** A literal written with a decimal point or an exponent is the float member of the union. An integer-written literal is the first integer member (`i32` before `u32`), or the float member where the union has no integer member. Where the union has none of these (`vec3 | mat3x3`), the literal is refused as today.
2. **Tag from an arithmetic result.** The result of an operator takes the tag by the operand tags. Equal tags give that tag. Mixed tags follow the float-wins rule: a float with an integer is a float, as numbers are in TypeScript. An `i32` with a `u32` is refused with `TS8003` (the sentence names both and says to convert one with `i32(n)` or `u32(n)`), since neither holds the other's range.
3. **Division.** `/` on a union with an integer member is refused for that case as OD-7 refuses an integer value that `/` divides: write `f32(n) / m`. A builtin or a conversion applied to a union dispatches on the tag: `f32(n)` of a union converts each case.
4. **The result type.** The type of `n + m` for unions is the union of the case results, in TypeScript's own type. Where every case has one type, the type is that member, and no tag is stored.
5. **Tag from a parameter and a member read.** The tag travels with the value. An argument carries the tag of the value passed. A read of a field or an element that holds a union gives the stored tag. A value of a plain member type written into a union-typed parameter, field or element takes the tag of that member.
6. **A union of structs with no discriminant.** `A | B` of two classes is narrowed by `instanceof` (proposal 0161). A union of object types with a literal-typed field is narrowed by that field. A union of plain structs with neither has no test TypeScript knows, and is held and passed but not tested, as for `f32 | i32` (open point below).

**Intended difference from Rule 5.3.** Rule 5.3 says there is no implicit conversion between concrete types. The compiler's two refusals of the probe (2026-12-02, `origin/main`, both halves alike) are `TS8003: Type mismatch: cannot + f32 and i32 — no implicit int/float conversion. Cast explicitly: …` and `TS8003: Type mismatch: cannot + i32 and u32 — WGSL has no implicit integer conversion. Cast one side: …`. For plain values the types are known at compile time and the author can cast. For union operands the tags are known only at run time, so the compiler cannot refuse a pair of tags that arrives at run time. Float-wins for `f32` with an integer is therefore an intended difference, and the proposal adds one sentence to Rule 5.3 that says so: an operand that is a union value converts an integer tag to the float tag, as a JavaScript number does. The `i32` with `u32` pair is refused at the operator, at compile time, for a union whose members include both: neither holds the other's range, so no single width gives the result. **Cost for the owner:** a union of `i32 | u32` cannot be added to itself without a cast of the whole union (`i32(n)`), and the author has no spelling yet to branch on the member (open point below).

**Semantics.** The WGSL and the GLSL ES 3.00 emit hold the struct and a branch on `tag`. The CPU oracle holds a JS value and the tag the same way, so the three give one result (Rule 11.7). A union that every use narrows at compile time may be reduced to the one member, since OD-9 allows any code with the same result.

**Refusals that remain**, each with its remedy:

| Form                                                                        | Refusal                                                                                                                          | Remedy                                         |
| --------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------- |
| A union in a binding, an entry's I/O or a kernel function's I/O             | `TS8002`: `a union in a binding is not supported yet` (open work, not a design refusal; the host layout of a tag is not written) | Until then, carry a `u32` tag beside the value |
| A union that holds a texture, a sampler, an atomic or an array with no size | `TS8002` as for the optional (the member has no value form)                                                                      | Hold the member apart                          |
| A string-literal union                                                      | unchanged: a key type (Rule 4.1) or `TS8002` for `string`                                                                        | none                                           |

**Decision (Q1).** The owner chose on 2026-12-02 with the words "추천안으로" (after the earlier "네" to accept B-3), relayed by the orchestrating session `session_017fz53SGjwDwHVKa9RHKiEm`: accept `f32 | i32`. The tag comes from the value's origin at the assignment, and arithmetic on the union dispatches on the tag (items 3 and 4 above). This proposal therefore does not refuse number-like members that share a TypeScript type.

**Open point (not decided here).** A developer has no spelling to branch on the member of `f32 | i32`: TypeScript's `typeof x === "number"` is true for both. A union of `f32` and `i32` can be built and computed with, but not tested. A later proposal gives that spelling. It adds an author-facing name or a form TypeScript does not know (Rule 1.7), so it needs its own proposal and the owner's decision. Until then, a program that must branch on the member wraps the members in structs with a discriminant field.

## Why

**Fact.** The gap register (item B-3) records for this refusal: "OD-9 allows a tag and a branch, which is how `T | undefined` already works (Rule 7.10)."

**Decision.** The owner answered "네" on 2026-12-02 to the recommendation to accept B-3 with a tag, "as `T | undefined` already works (Rule 7.10)", relayed by the orchestrating session.

**Inference.** The refusal says "the emitted code would have to pick". OD-9 says that a tag and a branch are allowed rewrites, and Rule 7.10 is the working precedent.

**Alternatives.** Keep the refusal: contradicts OD-12. Refuse number-like members that TypeScript cannot tell apart: rejected by the owner's decision (Q1). Accept a union and monomorphise each use: fails where a union is stored in a struct or an array.

## Owner's decisions

This proposal rests on these entries of `docs/owner-decisions.md`. It reverses none.

- OD-9: a tag and a branch are allowed rewrites; the program need not translate one-to-one.
- OD-12 (merged as `d1b8d3b1`): a form TypeScript accepts is not refused for the compiler's convenience.
- OD-3: the tag is the compiler's work, not the author's.
- OD-7 is kept: no default type is added. OD-8 is not touched.

## Why the compiler cannot do it

The compiler cannot accept a union without a rule, since Rule 7.8 refuses it. The author writes no new name and no new form; the narrowing is TypeScript's. The change adds no name, no code and no surface form, and it removes a refusal.

## What it touches

- `rules: 7.8, 7.10`. The edited sentences, by their place: Rule 7.8, first sentence (the list of refusals loses "a union of two GPU types", so "must apply to expressions as they do to types" no longer covers it); Rule 7.10, the narrowing paragraph (the walk reads `typeof` and a discriminant as well as `undefined` and `null`) and the paragraph on a read that nothing narrowed (`TS8003`, now for a union member); Rule 5.3, one added sentence (above); Rule 7.10's first sentence, which names the union's tag beside the optional's flag.
- `surface: 28, 76`. The `f32 | vec3` row of §28 moves out of the refused types. §76 (the optional) gets the tag and the shared absent state.
- `codes`: none. `TS8002` keeps its sentence for the positions that stay refused. `TS8003` gets the new "read a member that nothing narrowed" sentence.
- `names`: none.

**Host view.** A union does not reach a binding until the "not supported yet" work is done, so `reflect()` and the host see no union. **Both halves.** The editor reads TypeScript's union and narrowing natively. The compiler's narrowing walk (Rule 7.10) is extended to `typeof` and a discriminant. A test uses `bothTake` and `bothRefuse` of `src/testing/both-halves.ts` on each row above, and measures against Tint only the WGSL of the emitted branch, with its valid neighbours (Rule 13.3).

### Draft impact estimate

- **Known.** A new internal struct (as change 0088), the narrowing walk of change 0093, three emit paths and the oracle.
- **Estimate** (basis: change 0088, which did the optional for one payload, plus the three definitions of operators, conversions and mixed tags; no measurement): large, one to two weeks. The size of a union of many members and of generic specialization is **unknown**.
- **Compatibility.** No program that compiles today changes.
- **Decisions before acceptance:** none open in this proposal. Q1 is decided (above). The spelling to branch on a number-like member is an open point for a later proposal.

### Independent review record

Reviewer: the orchestrating session's reviewer, 2026-12-02, reading the head before this revision. Verdict: blocked. Answers of the author:

1. Record the decisions with their words. Fixed ("네", "추천안으로", with date and relay).
2. Drop "OD-12 not yet on main"; cite the register's content. Fixed.
3. Give estimate bases. Fixed.
4. Accept `f32 | i32`; remove the refusal that rests on TypeScript's narrowing. Fixed: the refusal row and Q1 option 1 are gone.
5. Define the tag from a literal, an arithmetic result, a parameter and a member read. Fixed: Definitions 1, 2 and 5.
6. Define mixed-tag arithmetic, `/` and the result type. Fixed: Definitions 2, 3 and 4.
7. Record "no spelling to branch on the member" as open work. Fixed: the open point, now worded as open work for a later proposal.
8. Cover unions of structs with no discriminant. Fixed: Definition 6.
9. Name the edited sentences. Fixed: the `rules` entry of What it touches. The expression refusal is the first sentence of Rule 7.8.
10. A union in a binding or an entry's I/O is "not supported yet". Fixed: the table row.

Re-review: the orchestrating session's reviewer, 2026-12-02, reading the head `2c01c42c`. Verdict: no blocking finding. Non-blocking notes and the author's answers:

11. Record "float wins inside a union, refused for plain values" as intended or fix it. Fixed: the "Intended difference from Rule 5.3" paragraph, with a sentence added to Rule 5.3.
12. Confirm the existing mixed-width refusal's rule text. Fixed: Rule 5.3, and the two probe texts, are quoted.
13. List the `i32 + u32` refusal as a cost for the owner. Fixed: the cost sentence in the same paragraph.

### Approval and plan record

The orchestrating session relayed on 2026-12-02 that the owner approved with the words "네 승인할게요", conditional on the independent review, which found no blocking finding (above). This agent did not see the owner's words; it records what was relayed. The status line is `accepted` in this pull request, and the agreement is the merge of this pull request (`changes/README.md`, The lifecycle). Responsibilities and milestones are not assigned. No duration or cost estimate is established.

### Configuration and validation record

Delivery is in parts. Part 1 delivers the representation (Proposal item 1), the tag from the value's origin for an assignment, an argument and a `return` (item 3, first half), the positions (item 5) and the Rule 7.10, Rule 7.8, Rule 5.3 and surface §28 and §76 text. The observed results of Part 1 are in its pull request.

**Deviations** (the delivered work against the approved text, as of Part 2):

| #   | Difference                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                | Disposition                                                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| --- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1   | The narrowing forms of item 3 are read for `typeof x === "number"`, `"boolean"` and `"object"`, `"undefined"`, a discriminant field (`x.kind === "a"`), `instanceof`, the control-flow forms `if`, `?:`, `&&`, `\|\|` and an early `return`, `switch (typeof x)` and `switch (x.kind)` (each clause takes the members of its labels, and a clause reached by several labels or by an empty clause above it takes their union), and the initial value of a local declared with a union type (`const a: N = x; a`). A write to the tested name, or to a path above it, in the guarded region drops the narrowing, and a write to a member below it does not. A read of a union as one member that nothing narrowed is refused with the `TS8003` sentence of item 2. A clause that falls through into a body is refused as for any `switch`. | closed in Part 3b (`union-switch.test.ts`, `union-assigned.test.ts`). A write to the name after the declaration drops the narrowing of the declaration, so TypeScript, which narrows by the written value, accepts a program that the compiler refuses: open, an OD-12 gap.                                                                                                                                                                                                              | `and an early`return`. A read of a union as one member that nothing narrowed is refused with the `TS8003`sentence of item 2.`switch`on`typeof x` or on a discriminant is not read. A narrowing by assignment (`const a: N = x; a`) is not read, and a write to the tested name inside the guarded region drops the narrowing, so TypeScript accepts a program that the compiler refuses. | partly closed in Part 2. Open: `switch`, and narrowing by assignment. Both are gaps to close under OD-12. |
| 2   | Arithmetic and builtins on a union (item 4, Definitions 2 to 4) are not a `switch` on the tag.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            | closed in Part 3 (`union/dispatch.ts`, `union/binary.ts`, `union/unary.ts`, `union/call.ts`), except rows 9 and 10.                                                                                                                                                                                                                                                                                                                                                                      |
| 3   | A union with `undefined` or `null` (item 6) keeps the old `TS8002` sentence "A union is more than one type…".                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             | closed in Part 3b: `f32 \| vec3 \| undefined` flattens, the absent states follow the members as tags (`undefined`, then `null`), `x === undefined`, `x == null`, `typeof x === "undefined"` and `"object"` read the tag, and a bare `return;` and an uninitialised local give the `undefined` tag (`union-absent.test.ts`). One member beside `undefined` stays the optional struct of change 0088.                                                                                      |
| 4   | A union as a field and as an element is tested, and the tag of an argument that carries a narrowed member is recomputed (Definition 5). The tag of a union passed whole is the stored tag. A function that writes a union parameter does not drop a narrowing of the caller's copy.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       | closed in Part 3b: a function that writes its union parameter rebinds the callee's own copy, so the caller's tag cannot change and its narrowing stays. A callee that writes a field or an element that holds a union, a closure that writes a captured union local, and a call whose callee the compiler cannot resolve and that is given an object above the tested path now drop the narrowing, since TypeScript keeps it and the stored tag would differ (`union-assigned.test.ts`). |
| 5   | A union that holds a texture, a sampler, an atomic or an array with no size is refused with the sentence `"f32 \| atomic<u32>" would hold a tag and one slot for each member, and a union holds what a function-scope struct field may: … "atomic<u32>" has no value form, so hold it apart.` (`TS8002`).                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 | closed in Part 2.                                                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| 6   | A union of struct members with no discriminant (Definition 6) is held and passed. `instanceof` narrows a union of classes. A member access on a union of plain structs is refused with the `TS8003` sentence, which says that TypeScript has no test for the members.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     | closed in Part 2.                                                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| 7   | The CPU oracle runs the narrowed branch and gives the value of the emitted code (`union-narrowing.test.ts`). The WGSL of the branch is not measured on Tint, since the container has no WebGPU.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           | open: the Tint measurement (Rule 13.3) is not run, and the compile gate has no union leg yet.                                                                                                                                                                                                                                                                                                                                                                                            |
| 8   | Part 1 emitted a union of structs that a type alias names (`type U = A \| B`) with the struct declarations of the members missing, since the reachability walk of `structs.ts` did not follow an alias. Part 2 follows the alias there.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   | closed in Part 2 (`reachableCandidates` takes `aliasTargetsOf`).                                                                                                                                                                                                                                                                                                                                                                                                                         |
| 9   | A compound assignment (`n += 1`) and `++` of a union target stay refused with the `TS8003` sentence `cannot += f32 \| i32 and f32`, in both halves. The lowering of a compound assignment has no binary node to dispatch on.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              | open: Part 3 follow-up.                                                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| 10  | A builtin with two union arguments does not apply float-wins to the mixed cases: `min(n, m)` of two `f32 \| i32` is refused in the case of an `f32` with an `i32` with the builtin's own sentence plus the case. Definition 2 names operators only.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       | open: the owner decides whether Definition 2 extends to builtins.                                                                                                                                                                                                                                                                                                                                                                                                                        |
| 11  | The CPU oracle, the WGSL and the GLSL of the dispatch agree (`union-arithmetic.test.ts`). The WGSL of the `switch` is not measured on Tint, since the container has no WebGPU. A dispatch needs a statement to hoist into, so one in a loop's header or a module constant is refused with `TS8099` (the sentence says to take it in a local first), not computed.                                                                                                                                                                                                                                                                                                                                                                                                                                                                         | open: the Tint measurement (Rule 13.3), as for row 7.                                                                                                                                                                                                                                                                                                                                                                                                                                    |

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
