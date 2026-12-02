---
id: '0161'
title: A base-typed variable or array can hold a subclass; a method call dispatches over the known subclasses by a tag
status: draft
rules:
  - '7.8'
  - '8.9'
surface:
  - 28
exports: []
exports-removed: []
codes: []
examples: []
names: []
downstream:
  - repo: typeshade.github.io
    what: The classes page and the TS8003 listing stop naming a base-typed value that holds a subclass as refused; compiler-changes.md records 0161
  - repo: vscode-typeshade
    what: The skill drops "keep B as the type" as the only remedy; compiler-changes.md records 0161
---

**Document control**

| Field                         | Record                                                                                                                                                                                                            |
| ----------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Identity and status           | Proposal 0161, `status: draft`. The front matter is the identity and lifecycle authority.                                                                                                                         |
| Date and attribution          | 2026-12-02, UTC (the drafting date). A Claude Code agent drafted it. The direction is the owner's, relayed by the orchestrating session `session_017fz53SGjwDwHVKa9RHKiEm`. The owner has not yet read this text. |
| Applicability / Effectivity   | The class lowering and the base-view proof of `src/compiler/ts/`, the three backends, the CPU oracle, `src/language-service/`. No release version is assigned.                                                    |
| Review baseline               | `origin/main` at `db2979bf9bb9da4e1ac0148f04487e7ac79abf9d`. Every fact below was checked in a worktree of that commit.                                                                                           |
| Review and revision authority | No PR is assigned yet. Git records revisions. PR review and merge records establish decisions.                                                                                                                    |

## What changes

**Fact** (`bothHalves` probe, `origin/main` at the commit above, 2026-12-02; `class B extends A` and `class C extends A`, each overriding `get()`).

| Program                                  | `compile()` and the editor                                                                                                                                                                                                                    |
| ---------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `const d: A = new B(); d.get()`          | `TS8003: Type mismatch: cannot let/const d A and B. … a name typed as the base cannot hold a derived value here without a proven read-only, dispatch-equivalent base view. Keep "B" as the type to preserve its methods and receiver writes.` |
| `function h(a: A)` called with `new B()` | `TS8003: Argument 1 of "h" type mismatch.` and the same sentence                                                                                                                                                                              |
| `const a: A[] = [new B(), new C()]`      | `TS8002: A list needs a fixed size to fill: write the size, e.g. array<A, 2>.` (the size error comes first; a sized array reaches the same `TS8003`)                                                                                          |
| `const d: B = new B(); d.get()`          | accepted by both                                                                                                                                                                                                                              |
| `a instanceof B`                         | `TS8099: "instanceof" asks what a value is at run time. …` (Rule 7.8)                                                                                                                                                                         |

**Fact.** Rule 8.9 already admits a derived value in a base position when its base view is proved read-only and dispatch-equivalent. The refusal above is the case where the proof fails: an override a base-typed call would have to select, or a receiver write.

**Proposal.** Where the proof fails, the value is accepted and carries a tag.

1. A base-typed local, parameter, result, field or array element may hold a value of any class that extends the base, among the classes of the compiled program. The set of classes is closed by the program (Rule 8.9: the compiler reads the whole source).
2. The value is stored as the base's fields plus a tag, `{ tag: u32, … }`, where the subclasses add fields: a union struct that holds the fields of each subclass, in the manner of change 0088's optional and of proposal 0160's union.
3. A method call on the base type is a `switch` on the tag. Each case calls the concrete method on the concrete class, with static dispatch inside the case (Rule 8.9 keeps its first sentence for the case body).
4. An assignment through a reference (a method that writes `this`) writes the concrete fields and keeps the tag. A reference is a reference (OD-5): two names of one object see each other's writes.
5. The compiler still uses the proof of Rule 8.9 first. A value whose base view is proved read-only and dispatch-equivalent needs no tag.

**Semantics.** WGSL, GLSL ES 3.00 and the CPU oracle hold the same tagged struct and the same branch, so the three give one result (Rule 11.7). Where every call site names one concrete class, the compiler may emit no tag (OD-9).

**Refusals that remain**, each with its remedy:

| Form                                                                       | Refusal                                                       | Remedy                                                |
| -------------------------------------------------------------------------- | ------------------------------------------------------------- | ----------------------------------------------------- |
| A base-typed value in a binding, an entry's I/O or a kernel function's I/O | `TS8002`: the tag and the subclass fields have no host layout | Use one concrete class, or a struct with a kind field |
| A class that the program does not declare (an `extends` of a host class)   | `TS8002`, as today                                            | Declare the class in the file                         |

**Decision (instanceof).** The orchestrating session `session_017fz53SGjwDwHVKa9RHKiEm` relayed on 2026-12-02: under OD-12 (merged as `d1b8d3b1`), write `instanceof` as accepted with the tag. The owner decides at the merge of the whole proposal.

**Proposal.** `a instanceof B` is accepted. It reads the tag: it is true where the tag names `B` or a class that extends `B`. A downcast `a as B` is TypeScript's assertion and is accepted where a narrowing by `instanceof` has proved the class, as TypeScript narrows. The proposal changes Rule 7.8 for it: the list of refusals loses `instanceof`. The `in` refusal of Rule 7.8 is untouched.

**Compiler's choice (not an owner question).** Where the class of a value is known at compile time, the compiler monomorphises: it calls the concrete method and emits no tag. Where it is not known, the compiler uses the tagged struct. Both give one result (OD-3, OD-9).

## Why

**Fact.** The gap register (PR #1890, not yet on `main`: section 4 item B-2) records the refusal as resting on surface §28 and Rule 8.9, and no owner-decision text.

**Decision.** The owner answered "네" on 2026-12-02 to the recommendation to accept B-2 with a type tag and static dispatch over the known subclasses, relayed by the orchestrating session.

**Inference.** The refusal text says the base-typed name "is its base". OD-9 names "a tag and a branch" as an allowed rewrite, and OD-12 does not allow a refusal for the compiler's convenience.

**Alternatives.** Keep the refusal: contradicts OD-12. Monomorphise only: fails for an array that holds two classes.

## Owner's decisions

This proposal rests on these entries of `docs/owner-decisions.md`. It reverses none.

- OD-9: a class need not become a struct; a tag and a branch are allowed.
- OD-12 (PR #1887, merged as `d1b8d3b1`): a form TypeScript accepts is not refused for the compiler's convenience.
- OD-5: an object is a reference; the tagged value keeps reference meaning.
- OD-3: the dispatch is the compiler's work.
- OD-7, OD-8 are not touched.

## Why the compiler cannot do it

The compiler cannot accept the form without a rule: Rule 8.9 and surface §28 refuse it. The author writes nothing new: `d: A = new B()` is TypeScript. The change adds no name, no code and no surface form.

## What it touches

- `rules: 7.8, 8.9`. Rule 8.9's last paragraph changes from "remains refused" to the tag and the dispatch above. Rule 7.8 drops `instanceof` from its list of refusals.
- `surface: 28`. The "no runtime type tags, downcasts or general dispatch" line is replaced by the tag, `instanceof` and the narrowed downcast. `in` stays refused.
- `codes`: none. `TS8003` keeps its sentence for the positions that stay refused.
- `names`: none.

**Host view.** No tagged class reaches a binding, so `reflect()` is unchanged. **Both halves.** The editor reads TypeScript's assignability natively and accepts the form; today both halves refuse. A test uses `bothTake` and `bothRefuse` on each row above, and a CPU-oracle run against the emitted WGSL checks the three targets.

### Draft impact estimate

- **Known.** A new lowering of a class value as a tagged struct, a `switch` emit, the extension of the proof of Rule 8.9, and three backends.
- **Estimate** (basis: change 0088; no measurement): large, one to two weeks. The size of the tagged struct for a base with many subclasses is **unknown**.
- **Compatibility.** No program that compiles today changes.
- **Decisions before acceptance:** none open. The `instanceof` decision is recorded above for the owner at merge.

### Independent review record

This record does not yet apply. No reviewer has read this draft. The review is required before the owner decides.

### Approval and plan record

This record does not yet apply. Acceptance will require the owner's decision, the PR and merge reference, the approved revision and the agreed milestones.

### Configuration and validation record

This record does not yet apply. Delivery will require the implementing commits, the delivered configuration and the observed results of the functional and document checks.

## What it owes downstream

- `typeshade.github.io`: search the classes page and the TS8003 listing for "cannot hold a derived value" and "Keep". Record 0161 in `compiler-changes.md`.
- `vscode-typeshade`: search the skill for the same text. Record 0161 in `compiler-changes.md`.

## Before and after

```ts
"use typeshade";
class Shape {
  r: f32 = 1;
  area(): f32 {
    return this.r * this.r;
  }
}
class Disc extends Shape {
  area(): f32 {
    return 3.14159 * this.r * this.r;
  }
}
export function f(x: f32): f32 {
  const s: Shape = new Disc();
  return s.area();
}
```

- **Before:** `TS8003: … a name typed as the base cannot hold a derived value here …` in both halves.
- **After:** the program compiles. `s` holds a tag; `s.area()` branches on it to `Disc.area`. Where the compiler proves one class, it emits the call directly.
