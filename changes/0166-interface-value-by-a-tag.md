---
id: '0166'
title: A value typed by an interface that declares a method, and an object literal with a method, are values with a tag; a method call on them is a branch on the tag
status: proposed
rules:
  - '6.9'
  - '8.9'
  - '11.7'
surface:
  - 26
exports: []
exports-removed: []
codes: []
examples: []
names: []
downstream:
  - repo: typeshade.github.io
    what: The classes page and the TS8010 listing stop naming a value of an interface with a method as refused and describe the tag; compiler-changes.md records 0166
  - repo: vscode-typeshade
    what: The skill drops "an interface with methods is a contract, not a value" and the remedy "<T extends Shape>" as the only one; compiler-changes.md records 0166
---

**Document control**

| Field                         | Record                                                                                                                                                                                                     |
| ----------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Identity and status           | Proposal 0166, `status: proposed`. The front matter is the identity and lifecycle authority.                                                                                                               |
| Date and attribution          | 2026-12-03, UTC (the drafting date). A Claude Code agent drafted it for gap register row G-33, for the orchestrating session `session_017fz53SGjwDwHVKa9RHKiEm`. The owner has not read this text.         |
| Applicability / Effectivity   | The interface check of `src/compiler/ts/structs/field-shapes.ts`, the class lowering that proposal 0161 adds, the three backends, the CPU oracle, `src/language-service/`. No release version is assigned. |
| Review baseline               | `origin/main` at `494023e8792d3bd7fbcd390f013159f284beb8da`. Every fact below was measured on that commit.                                                                                                 |
| Review and revision authority | No PR is assigned yet. Git records revisions. PR review and merge records establish decisions.                                                                                                             |

## What changes

**Fact** (`bothHalves` probe of `src/testing/both-halves.ts`, `origin/main` at the commit above, 2026-12-03). `interface Shape { area(): f32 }`, with `class Disc implements Shape` and `class Sq implements Shape`. `compile()` and the language service give the same text for each row:

| Program                                                                       | `compile()` and the editor                                                                                                                                                                                   |
| ----------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `function total(s: Shape): f32 { return s.area(); }` called with `new Disc()` | `TS8010: "Shape" declares a method, so it is a contract a class implements and not a value a shader holds: take the class that implements it, or a type parameter it constrains, "<T extends Shape>(v: T)".` |
| `const s: Shape = new Sq(); s.area()`                                         | the same `TS8010`                                                                                                                                                                                            |
| `const s: Shape = x > 0 ? new Disc() : new Sq(); s.area()`                    | the same `TS8010`                                                                                                                                                                                            |
| `const a: Shape[] = [new Disc(), new Sq()]; a[0].area()`                      | the same `TS8010`                                                                                                                                                                                            |
| `const s: Shape = { area() { return x; } }; s.area()`                         | the same `TS8010`                                                                                                                                                                                            |
| `class Tri { … area() }` with no `implements`, passed to `total(s: Shape)`    | the same `TS8010`                                                                                                                                                                                            |
| `class Holder { s: Shape = new Disc(); }` and `h.s.area()`                    | the same `TS8010`, then `TS8003: Type mismatch: cannot assign Disc to Shape. …` and `TS8035: "Shape" has no method "area".`                                                                                  |
| `function total<T extends Shape>(s: T): f32 { … }` called with `new Disc()`   | accepted by both (Rule 8.9, static dispatch)                                                                                                                                                                 |

**Fact.** Rule 6.9 gives the reason: "a value of the interface's own type would have to pick the body at run time, which a WGSL function cannot". Surface §26 ("An interface with methods is a contract") repeats it. Rule 8.9 now says that a method call is resolved "by a branch on the receiver's tag where [the class] is not" known (proposal 0161). The reason of Rule 6.9 is the target. OD-9 and OD-12 do not accept it.

**Proposal.** A value typed by an interface that declares a method holds a tag. A method call on it is a branch on the tag. The proposal adds no second mechanism: it uses the tag and the union struct of proposal 0161, the same lowering as proposal 0162 gives a function value, and the closed set of proposal 0160.

1. **The set.** A value of interface `I` may hold an instance of any class of the compiled program that TypeScript's assignability accepts as an `I`. That includes a class with an `implements I` clause and a class that has the members of `I` with no clause (structural typing, as TypeScript decides). The set is closed by the program, since the compiler reads the whole source (Rule 8.9). A class that is not in the program, such as a host class, is not in the set.
2. **The object literal.** An object literal with a method, assigned where an interface with methods is expected, is a member of the set. The compiler lowers each such literal site as one anonymous class of its own: its fields are the fields of the literal, and its methods are the methods of the literal. A method of the literal captures what a local function captures (Rule 8.17), as proposal 0162 stores it.
3. **The tag.** The tag is a `u32`. It is the number of the class among the classes of the program, the one numbering of proposal 0161. A value of `I` is stored as `{ tag: u32, … }`, with the fields of every class in its set, the union struct of proposals 0161 and 0160. The slots of the other classes keep their zero.
4. **The call.** `s.area()` is a `switch` on `s.tag`. Each case calls the concrete method of the concrete class, with static dispatch inside the case (proposal 0161, item 3). A method that a class gets from its base (Rule 8.9, an `extends` chain) is called as that class calls it.
5. **A field of the interface.** An interface that declares fields and methods is read as TypeScript reads it. A read of `s.r` where `r` is a field of `I` branches on the tag to the slot of that class. A write `s.r = 2` writes the slot of the concrete class and keeps the tag. A reference is a reference (OD-5): two names of one object see each other's writes.
6. **Where the compiler needs no tag.** Where every use of a value names one class, the compiler emits a direct call and no tag (OD-9, proposal 0161). Where the set has one member, the same holds. Both give one result.
7. **The run-time check.** An assignment of a class to `I` needs no check: TypeScript decides it at compile time. A narrowing `s instanceof Disc` reads the tag, and an assertion `s as Disc` that no test proved sets the error flag of proposal 0161 (`TypeError`, "a value of class X is not a Disc"). The flag, its record, its tiers and its read-back are the text of proposal 0161. This proposal adds no flag text. An `instanceof` of an interface is no TypeScript, and it stays refused as TypeScript refuses it.
8. **A set with no member.** A function typed by `I`, where the program has no class and no literal in the set, is compiled. No value of `I` exists, so no call of it can run. The call site lowers to the zero of the result type. The compiler reports no error, as TypeScript reports none.
9. **A generic interface.** `interface Box<T> { get(): T }` has one set for each set of type arguments the program uses, as a generic class has (Rule 8.9, Rule 3.9).
10. **`<T extends I>`.** This form stays as it is: one function for each class, static dispatch. It is not an alternative remedy for a refusal any more. It is the form that needs no tag, and the compiler may pick it for a value that one call binds.

**Semantics.** WGSL, GLSL ES 3.00 and the CPU oracle hold the same tagged struct and the same `switch`, so the three give one result (Rule 11.7).

**Refusals that remain**, each with its remedy. Each is open work, not a design (OD-11, OD-12):

| Form                                                                   | Refusal                                                                                                                                 | Remedy                                                |
| ---------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------- |
| A value of `I` in a binding, an entry's I/O or a kernel function's I/O | `TS8002`: the tag and the fields of the classes have no host layout (the same row as proposal 0161; the host layout is not written yet) | Use one concrete class, or a struct with a kind field |
| A value of `I` whose set is open (a class the file does not declare)   | `TS8002`: the set of classes must be known in the program (as proposal 0162 words it for functions)                                     | Declare the classes in the file                       |
| A call cycle through a method of the set                               | `TS8031`, worded by proposal 0163                                                                                                       | See proposal 0163 for recursion                       |

**Rule 6.9 rewritten.** The sentence "An interface that declares a method is a contract and not a struct: a class may name it in `implements` and a type parameter in its constraint (`<T extends Shape>`), and a value typed by it must be refused with the remedy, once, where the interface declares the method" becomes: an interface that declares a method is a contract and not a struct. A class may name it in `implements` and a type parameter in its constraint. A value typed by it is a value with a tag (proposal 0166). The sentence "a call signature, an index signature, and an optional member must be refused" stays. The rationale loses "a value of the interface's own type would have to pick the body at run time, which a WGSL function cannot", and says that the closed set of classes of the program makes the branch finite. An interface of fields alone is a struct as before.

## Why

**Fact.** The gap register (row G-33) records the refusal, its text `TS8010` and its citation, surface §26, and the recommendation "Same as G-32". Row G-32 is proposal 0162, accepted. Item B-2 is proposal 0161, accepted.

**Inference.** The refusal gives the target as its reason. OD-9 names "a tag and a branch" as an allowed rewrite. OD-12 does not allow a refusal for the compiler's convenience. A class value whose static type is a base is the same problem, and proposal 0161 solves it with a tag. An interface is a base that no class has to extend. The mechanism is the same.

**Alternatives.**

- Keep the refusal: contradicts OD-12.
- Monomorphise only (one function for each class, as `<T extends I>` does): cannot hold two classes in one array or choose one by `?:`. It stays as the compiler's choice where it is enough.
- A second tag form for an interface, apart from the class tag of proposal 0161: two mechanisms for one problem, and a value could not move between a base type and an interface type. Not chosen.

## Owner's decisions

This proposal rests on these entries of `docs/owner-decisions.md`. It reverses none.

- OD-9: a class need not become a struct, and a tag and a branch are allowed.
- OD-12: a form TypeScript accepts is not refused for the compiler's convenience.
- OD-5: an object is a reference. A tagged value keeps reference meaning.
- OD-3: the lowering is the compiler's work, and the author writes nothing new.
- OD-10 and OD-11: a tier that lacks a feature gets the compiler's fallback. A gap is "not supported yet".
- OD-7, OD-8 are not touched.

## Why the compiler cannot do it

The compiler cannot accept the form without a rule change: Rule 6.9 and surface §26 refuse it. The author writes nothing new: `s: Shape` and `{ area() {…} }` are TypeScript. The change adds no name, no code and no surface form.

## What it touches

- `rules: 6.9`. The interface sentence and the rationale change (above).
- `rules: 8.9`. Its text stays, since proposal 0161 already rewrote it. Its rationale is checked: the receiver's class set includes the classes of an interface's set.
- `rules: 11.7`. The CPU oracle holds the same tagged struct and the same `switch` for an interface value.
- `surface: 26`. The section "An interface with methods is a contract" changes: a value of the interface is accepted, with an example, and `<T extends Shape>` stays as the form with no tag.
- `codes`: none. `TS8010` loses its sentence for this position. The code stays for other positions: a field `@align`, an unknown location, and `Record<string, f32>` (gap register A-5). The sentence that stays refused is `TS8002`, above.
- `names`: none.

**Host view.** No interface value reaches a binding, so `reflect()` is unchanged. **Both halves.** The editor reads TypeScript's assignability natively and accepts the form; today both halves refuse. A test uses `bothTake` and `bothRefuse` on each row of the fact table and on each refusal row, and a CPU-oracle run against the emitted WGSL and GLSL checks the three targets (Rule 11.7).

### Draft impact estimate

- **Known.** The interface check of `field-shapes.ts` stops refusing. The class set of an interface is computed with the assignability check that the front end already has. The tagged struct, the `switch` emit and the narrowing are those of proposal 0161. The object literal needs an anonymous-class lowering. The three backends and the language service need tests.
- **Estimate** (basis: the register's size class L for row G-33, and the reuse of proposal 0161's union struct and dispatch; no measurement): medium to large, one to two weeks after proposal 0161's lowering is delivered. The size of the union struct for an interface with many classes is **unknown**.
- **Dependency.** The delivery of proposal 0161 comes first. Its open deviations D-1 to D-5 (named-variable upcast, setters, subclass-only fields and methods) can reach an interface value too. They carry over as this proposal's deviations, not as narrower rule text (OD-12).
- **Compatibility.** No program that compiles today changes. A program that gets `TS8010` for this form compiles after the change.
- **Decisions before acceptance:** the open points below.

### Open points for the owner

Each point is a question. This draft does not decide any of them. The recommendation is first in each item.

1. **Function-valued members.** Question: does this proposal also cover `interface I { f: () => f32 }` (a member that is a function value, not a method)? Recommendation: no. Proposal 0162 gives function values, and a field of function type is its case. Reason: one record carries one change. Risk: an author who writes both forms meets two proposals. It can be undone: a later proposal adds it.
2. **Generic interface values.** Question: is `interface Box<T> { get(): T }` as a value type in this proposal (item 9), or does it wait for the generic struct row G-06? Recommendation: in this proposal, one set for each set of type arguments. Reason: Rule 8.9 already compiles a generic class per set. Risk: the work grows if G-06 is not done first. It can be undone: item 9 moves to a later proposal.
3. **A report of the switch.** Question: should `compile()` report, as a note and not as an error, each interface value that kept its tag after the compiler could not fold it to one class? Recommendation: no note now. Reason: the compiler owns the lowering (OD-3), and the author does not tune it. Risk: an author cannot see where the switch costs. It can be undone: a report is added without a language change.
4. **The cost of the union struct.** Question: does the owner accept that a value of an interface held by many classes holds the fields of all of them? Recommendation: accept, and let the compiler share slots of equal type between classes as its own choice (OD-3, OD-9). Reason: it is proposal 0161's choice. Risk: a large struct for each element of an array. It can be undone: the layout is the compiler's.

### Independent review record

This record does not yet apply. An agent or a person that did not write this proposal reviews it before the owner decides (`changes/README.md`, Independent review).

### Approval and plan record

This record does not yet apply. Acceptance will require the owner's decision, the review and merge reference, the approved proposal revision and scope, and the answers to the open points above. Responsibilities and milestones are not assigned. No duration or cost estimate is established.

### Configuration and validation record

This record does not yet apply. Delivery will require the implementing commits, the delivered configuration and the observed results of the functional and document checks.

### Deviations

None yet. A gap of a later implementation is recorded here, with its disposition, and never as narrower rule text (OD-12).

## What it owes downstream

- `typeshade.github.io`: search the classes page and the TS8010 listing for "declares a method", "a contract a class implements" and "<T extends". Record 0166 in `compiler-changes.md`.
- `vscode-typeshade`: search the skill for the same text. Record 0166 in `compiler-changes.md`.

## Before and after

```ts
"use typeshade";
interface Shape {
  area(): f32;
}
class Disc implements Shape {
  r: f32 = 1;
  area(): f32 {
    return 3.14159 * this.r * this.r;
  }
}
class Sq implements Shape {
  s: f32 = 1;
  area(): f32 {
    return this.s * this.s;
  }
}
function total(s: Shape): f32 {
  return s.area();
}
export function f(x: f32): f32 {
  const s: Shape = x > 0 ? new Disc() : new Sq();
  return total(s);
}
```

- **Before:** `TS8010: "Shape" declares a method, so it is a contract a class implements and not a value a shader holds: …` in both halves.
- **After:** the program compiles. `s` holds a tag (`0` for `Disc`, `1` for `Sq`) and the fields of both classes. `total` branches on the tag to `Disc.area` or `Sq.area`. Where the compiler proves one class, it emits the call directly.
