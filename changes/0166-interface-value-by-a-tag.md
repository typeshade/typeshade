---
id: '0166'
title: A value typed by an interface that declares a method, and an object literal with a method, are values with a tag; a method call on them is a branch on the tag
status: accepted
rules:
  - '6.9'
  - '8.9'
  - '11.7'
surface:
  - 2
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

| Field                         | Record                                                                                                                                                                                                                                                                                                          |
| ----------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Identity and status           | Proposal 0166, `status: accepted`. The front matter is the identity and lifecycle authority.                                                                                                                                                                                                                    |
| Date and attribution          | 2026-12-03, UTC (the drafting date). A Claude Code agent drafted it for gap register row G-33, for the orchestrating session `session_017fz53SGjwDwHVKa9RHKiEm`. The owner has not read this text.                                                                                                              |
| Applicability / Effectivity   | The interface check of `src/compiler/ts/structs/field-shapes.ts` and the empty-struct and base checks of `src/compiler/ts/structs/add-struct.ts` and `inheritance.ts`, the class lowering that proposal 0161 adds, the three backends, the CPU oracle, `src/language-service/`. No release version is assigned. |
| Review baseline               | `origin/main` at `494023e8792d3bd7fbcd390f013159f284beb8da`. Every fact below was measured on that commit.                                                                                                                                                                                                      |
| Review and revision authority | No PR is assigned yet. Git records revisions. PR review and merge records establish decisions.                                                                                                                                                                                                                  |

## What changes

**Fact** (`bothHalves` of `src/testing/both-halves.ts`, tree of `494023e8792d3bd7fbcd390f013159f284beb8da`, 2026-12-03). `interface Shape { area(): f32 }`, with `class Disc implements Shape` and `class Sq implements Shape`. `compile()` and the language service give the same text for each row. "TS8010 contract" below is the sentence `"Shape" declares a method, so it is a contract a class implements and not a value a shader holds: take the class that implements it, or a type parameter it constrains, "<T extends Shape>(v: T)".`

| Program                                                                                | `compile()` and the editor                                                                                                                                                                                         |
| -------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `function total(s: Shape): f32 { return s.area(); }` called with `new Disc()`          | TS8010 contract                                                                                                                                                                                                    |
| `const s: Shape = new Sq(); s.area()`                                                  | TS8010 contract                                                                                                                                                                                                    |
| `const s: Shape = x > 0 ? new Disc() : new Sq(); s.area()`                             | TS8010 contract                                                                                                                                                                                                    |
| `const a: Shape[] = [new Disc(), new Sq()]; a[0].area()`                               | TS8010 contract                                                                                                                                                                                                    |
| `const s: Shape = { area() { return x; } }; s.area()`                                  | TS8010 contract                                                                                                                                                                                                    |
| `class Tri { … area() }` with no `implements`, passed to `total(s: Shape)`             | TS8010 contract                                                                                                                                                                                                    |
| `class Holder { s: Shape = new Disc(); }` and `h.s.area()`                             | TS8010 contract, then `TS8003: … cannot assign Disc to Shape …` and `TS8035: "Shape" has no method "area".`                                                                                                        |
| `type S = { area(): f32 }`, `function t(s: S)` called with `new Disc()`                | TS8010 contract for `S`, then `TS8035: "S" has no method "area".` and `TS8003: Argument 1 of "t" is Disc, and "t" takes S. …`                                                                                      |
| `function t(s: { area(): f32 })` called with `new Disc()`                              | the same three, naming `{ area(): f32 }`                                                                                                                                                                           |
| `const s = { area() { return x; } }; s.area()`, no annotation                          | `TS8099: Object literals must use identifier fields, e.g. { pos: vec4(...) }.` (a wrong text: the literal has identifier fields)                                                                                   |
| `interface S { area?(): f32 }`, `function t(s: S)` called with `new Disc()`            | TS8010 contract                                                                                                                                                                                                    |
| `interface S { get a(): f32 }`, `class G implements S`, `function t(s: S)`             | `TS8010: Struct "S" has no fields. …`, then `TS8022: Unknown field "a" on S.` and `TS8003: Argument 1 of "t" is G, and "t" takes S. …`                                                                             |
| `interface B<T> { get(): T }`, `function t(s: B<f32>)`                                 | `TS8010: "B" is a generic interface; a generic struct is written as a class, class B<T> { … } (surface §32).`                                                                                                      |
| `interface S2 extends Shape { n(): f32 }`, `function t(s: S2)`                         | TS8010 contract for `Shape`, `TS8010: "S2" extends "Shape", which this file does not declare as a struct. …`, `TS8010: Struct "S2" has no fields, and neither has what it extends. …` and TS8010 contract for `S2` |
| `if (s instanceof Disc) { s.r }` on `s: Shape`                                         | TS8010 contract                                                                                                                                                                                                    |
| `abstract class Base implements Shape`, `class D extends Base`, `function t(s: Shape)` | TS8010 contract                                                                                                                                                                                                    |
| `function total<T extends Shape>(s: T): f32 { … }` called with `new Disc()`            | accepted by both (Rule 8.9, static dispatch)                                                                                                                                                                       |

**Fact.** Rule 6.9 gives the reason: "a value of the interface's own type would have to pick the body at run time, which a WGSL function cannot". Surface §26 ("An interface with methods is a contract") repeats it. Rule 8.9 says that a method call is resolved "by a branch on the receiver's tag" where the class is not known (proposal 0161). The reason of Rule 6.9 is the target. OD-9 and OD-12 do not accept it.

**Proposal.** A value typed by a contract that declares a method holds a tag. A call of a method on it is a branch on the tag. The proposal adds no second mechanism. It uses the tag and the union struct of proposal 0161, the lowering of proposal 0162 for captures and cells, and the closed set of proposal 0160.

**The spellings.** Rule 6.9 names four spellings of a struct: `class`, `interface`, a `type` over an object literal and an object type literal. A spelling that declares a method, a getter or an optional method is a contract in all four. The inline `{ area(): f32 }` and the alias `S` name one contract, as TypeScript names one type.

1. **The set.** The set of a contract is every class of the program that TypeScript accepts as that contract. That includes a class with an `implements` clause. It includes a class with the members and no clause (structural typing, as TypeScript decides).
2. **The set is closed.** The compiler reads the whole source (Rule 8.9). A class that is not in the program, such as a host class, is not in the set.
3. **Classes that enter the set.** An abstract class never enters, since `new` cannot build it. Its concrete subclasses enter. A subclass of a member enters, since it is assignable. Each instance of a generic class, for each set of type arguments the program uses, is one class and enters.
4. **The object literal.** An object literal with a method is one anonymous class. Its fields are the fields of the literal. Its methods are the methods of the literal. Each literal site is one class.
5. **The literal in the set.** A literal assigned where a contract is expected enters the set of that contract. A literal with no annotation (`const s = { area() { return x; } }`) has that anonymous class as its own type. The call `s.area()` names one class, so it is a direct call and carries no tag. The `TS8099` of the fact table is gone for it.
6. **Captures of the literal.** A method of the literal captures by value what a local function captures (Rule 8.17), as proposal 0162 stores it. A by-reference capture uses the promoted cell of proposal 0162 (OD-5: the variable is one object; OD-10 and OD-11: the compiler provides the storage). Inside a method, `this` reads and writes the fields of the literal itself.
7. **The tag.** The tag is a `u32`. The contract itself takes tag 0, and the classes of the program follow with tags 1, 2 and on, in the order of proposal 0161's numbering. No program reads a tag. A value of the contract is stored as `{ tag: u32, … }`, with the fields of every class in its set. This is the union struct of proposals 0161 and 0160. The slots of the other classes keep their zero.
8. **The call.** `s.area()` is a `switch` on `s.tag`. Each case calls the concrete method of the concrete class, with static dispatch inside the case (proposal 0161, item 3). A method that a class gets from its base is called as that class calls it.
9. **A getter.** An interface with `get a(): f32` is a contract. A read of `s.a` is a `switch` on the tag to the getter of that class. A setter is called the same way. A setter follows the delivered state of proposal 0161 (its deviation D-3).
10. **An optional method.** The interface `area?(): f32` is a contract. A class of the set that lacks the method reads as `undefined` there. The test `s.area ? s.area() : 0` is a branch on the tag, and each class answers it at compile time. The call `s.area?.()` is row G-30 of the gap register, and it follows that row.
11. **A field of the contract.** A contract that declares fields and methods is read as TypeScript reads it. A read of `s.r` branches on the tag to the slot of that class. A write `s.r = 2` writes the slot of the concrete class and keeps the tag. A reference is a reference (OD-5).
12. **A contract that extends a contract.** `interface S2 extends Shape { n(): f32 }` is a contract. Its set is the set of classes that satisfy `S2`, which is a subset of the set of `Shape`. A value of `S2` passes where a `Shape` is expected, with its tag unchanged. The call `s.area()` and the call `s.n()` both work on an `S2` value.
13. **A generic contract.** `interface Box<T> { get(): T }` has one set for each set of type arguments the program uses, as a generic class has (Rule 8.9, Rule 3.9). Row G-06 of the gap register covers a generic interface of fields alone, and it stays as it is. This proposal covers a generic interface that declares a method, a getter or an optional method.
14. **Where the compiler needs no tag.** Where every use of a value names one class, the compiler emits a direct call and no tag (OD-9, proposal 0161). The same holds where the set has one member. Both give one result.
15. **Assignment.** An assignment of a class to a contract needs no run-time check. TypeScript decides it at compile time.
16. **Narrowing.** `instanceof` narrows a value of a contract only to a class in its set. In `function t(s: Shape): f32 { if (s instanceof Disc) { return s.r; } return 0; }`, the test reads the tag, and `s` is a `Disc` in the block. A test against a class outside the set is false at compile time. An `instanceof` of an interface is no TypeScript, and it stays refused as TypeScript refuses it.
17. **The downcast.** An assertion `s as Disc` that no test proved sets the error flag of proposal 0161 (`TypeError`, "a value of class X is not a Disc"). The rules of that flag (7.8, 8.21, 11.8 and 11.13) apply without change. This proposal adds no flag text.
18. **A set with no member.** A function typed by a contract, in a program with no class and no literal in the set, is compiled. No value of the contract exists, so no call of it can run. The call site lowers to the zero of the result type, and the compiler reports no error, as TypeScript reports none.
19. **`<T extends Shape>`.** This form stays as it is: one function for each class, static dispatch. It is no longer the only remedy. It is the form that needs no tag, and the compiler may pick it for a value that one call binds.

**Semantics.** WGSL, GLSL ES 3.00 and the CPU oracle hold the same tagged struct and the same `switch`, so the three give one result (Rule 11.7). Rule 12.7 (one vocabulary for both halves) is checked and not changed: the editor already reads these forms natively.

**TS8010 sentences that the change affects.**

| Sentence                                                                             | After the change                                                                                                                        |
| ------------------------------------------------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------- |
| `"S" declares a method, so it is a contract a class implements and not a value …`    | Gone for every spelling and every position. No program meets it.                                                                        |
| `"S" is a generic interface; a generic struct is written as a class … (surface §32)` | Stays for a generic interface of fields alone (row G-06). Gone for a generic interface that declares a method (item 13).                |
| `"S2" extends "Shape", which this file does not declare as a struct. …`              | Gone where the base is a contract (item 12). Stays where the base is neither a struct nor a contract.                                   |
| `Struct "S" has no fields, and neither has what it extends. …`                       | Gone for an interface that declares a method, a getter or an optional method, or extends one (items 9, 10, 12). Stays for an empty one. |
| `@align on a field is not applied.` and the other `TS8010` sentences                 | Unchanged.                                                                                                                              |

**Refusals that remain.** Each is open work and no design (OD-11, OD-12). Neither row is measured: both are predicted from the text of proposals 0161 and 0162.

| Form                                                                 | Refusal (predicted)                                                                                                   | Remedy                                                |
| -------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------- |
| A value of a contract in a binding, an entry's I/O or a kernel's I/O | `TS8002`: the tag and the fields of the classes have no host layout. Not supported yet. The same row as proposal 0161 | Use one concrete class, or a struct with a kind field |
| A contract whose set is open (a class the file does not declare)     | `TS8002`: the set of classes must be known in the program, as proposal 0162 words it for functions                    | Declare the classes in the file                       |
| A call cycle through a method of the set                             | `TS8031`, worded by proposal 0163                                                                                     | See proposal 0163 for recursion                       |

**Rule 6.9 rewritten.** The sentence "An interface that declares a method is a contract and not a struct: a class may name it in `implements` and a type parameter in its constraint (`<T extends Shape>`), and a value typed by it must be refused with the remedy, once, where the interface declares the method" becomes this. A spelling that declares a method, a getter or an optional method is a contract and not a struct. A class may name it in `implements` and a type parameter in its constraint. A value typed by it is a value with a tag (proposal 0166). The sentence "A call signature, an index signature, and an optional member must be refused" stays for a struct. An optional method of a contract is read by item 10. The rationale loses "a value of the interface's own type would have to pick the body at run time, which a WGSL function cannot". It says instead that the closed set of classes makes the branch finite. A spelling of fields alone is a struct as before.

**Rule 6.9, "Enforced by", rewritten.** The `TS8010 STRUCT_FIELD` clause keeps the call signature, the index signature and the optional field. It drops the contract sentence. A new clause reads: "`src/compiler/ts/class-syntax.test.ts` and a new test file of the implementation, beside it (`bothTake` and `bothRefuse` on a value of a contract, its set, its tag and its narrowing, held to one value on every CPU path), and `examples/gallery/class-parts/class-parts.shade.ts` in the compile gate."

## Why

**Fact.** The gap register (row G-33) records the refusal, its text `TS8010`, its citation (surface §26) and the recommendation "Same as G-32". Row G-32 is proposal 0162, accepted. Item B-2 is proposal 0161, accepted.

**Inference.** The refusal gives the target as its reason. OD-9 names "a tag and a branch" as an allowed rewrite. OD-12 does not allow a refusal for the compiler's convenience. A class value whose static type is a base is the same problem, and proposal 0161 solves it with a tag. An interface is a base that no class has to extend. The mechanism is the same.

**Alternatives.**

- Keep the refusal: contradicts OD-12.
- Monomorphise only (one function for each class, as `<T extends I>` does): it cannot hold two classes in one array or choose one by `?:`. It stays as the compiler's choice where it is enough.
- A second tag form for an interface, apart from the class tag of proposal 0161: two mechanisms for one problem, and a value could not move between a base type and an interface type. Not chosen.

## Owner's decisions

This proposal rests on these entries of `docs/owner-decisions.md`. It reverses none.

- OD-9: a class need not become a struct, and a tag and a branch are allowed.
- OD-12: a form TypeScript accepts is not refused for the compiler's convenience.
- OD-5: an object is a reference. A tagged value keeps reference meaning.
- OD-3: the lowering is the compiler's work, and the author writes nothing new.
- OD-10 and OD-11: a tier that lacks a feature gets the compiler's fallback. A gap is "not supported yet".
- OD-7, OD-8 are not touched.

Owner's decision of 2026-12-04, words "추천대로", relayed by the orchestrating session `session_017fz53SGjwDwHVKa9RHKiEm`: item 7 states the delivered numbering (the contract takes tag 0, the classes follow). This closes deviation D-7.

## Why the compiler cannot do it

The compiler cannot accept the form without a rule change: Rule 6.9 and surface §26 refuse it. The author writes nothing new: `s: Shape` and `{ area() {…} }` are TypeScript. The change adds no name, no code and no surface form.

## What it touches

- `rules: 6.9`. The contract sentence, the rationale and the "Enforced by" line change (above).
- `rules: 8.9`. Its text stays, since proposal 0161 already rewrote it. Its rationale is checked: the set of a receiver includes the classes of a contract's set.
- `rules: 11.7`. The CPU oracle holds the same tagged struct and the same `switch` for a value of a contract.
- The rules of the flag of proposal 0161 (7.8, 8.21, 11.8 and 11.13) are checked and not changed. Rule 12.7 is checked and not changed.
- `surface: 2`. The paragraph on a struct (about line 222 of `docs/use-typeshade-surface.md`) says "An interface that declares a method is not a struct but a contract, which a class may name in `implements` and a type parameter may take as its constraint". It also says an optional member is rejected. It changes: a contract is a value with a tag, and an optional method is read by item 10.
- `surface: 26`. The section "An interface with methods is a contract" changes: a value of the contract is accepted, with an example, and `<T extends Shape>` stays as the form with no tag.
- `codes`: none. The sentences of `TS8010` that change are in the table above. The code stays for its other positions.
- `names`: none.
- Tests that assert the refusal today, and change with the implementation. `src/compiler/ts/type-structs.test.ts` (line 305, "Bad declares a method"), `src/compiler/ts/class-syntax.test.ts` (the block "an interface with methods is a contract", line 1753, and its `refusal` at line 1773), `src/compiler/ts/honest-refusals.test.ts` (line 952) and `src/compiler/ts/type-map/shapes.test.ts` (line 129, the inline `{ m(): f32 }`).
- Example: `examples/gallery/class-parts/class-parts.shade.ts`. Its header says an interface with a method is a contract, "never a value's type" (lines 10 to 11), and its `example.json` title says "an interface as a contract". Both change. The example may keep `implements` and gain one value of the contract. Adding a form is not planned here, so the set of examples does not change.
- `docs/roadmap.md`, row T21 ("an interface with methods as a contract"): the row records what shipped in #195 and stays true. At implementation it gains "and, after proposal 0166, as a value".

**Host view.** No value of a contract reaches a binding, so `reflect()` is unchanged. **Both halves.** The editor reads TypeScript's assignability natively and accepts the form, while today both halves refuse. Measurement uses `bothHalves`. A test uses `bothTake` and `bothRefuse` on each row of the fact table and on each refusal row. A CPU-oracle run against the emitted WGSL and GLSL checks the three targets (Rule 11.7).

### Draft impact estimate

- **Known.** The contract check of `field-shapes.ts` stops refusing. The empty-struct and base checks accept a contract. The set of a contract is computed with the assignability check that the front end already has. The tagged struct, the `switch` emit and the narrowing are those of proposal 0161. The object literal needs an anonymous-class lowering. The three backends and the language service need tests.
- **Estimate** (basis: the register's size class L for row G-33, and the reuse of the union struct and the dispatch of proposal 0161; no measurement): medium to large, one to two weeks after the lowering of proposal 0161 is delivered. The size of the union struct for a contract with many classes is **unknown**.
- **Dependency.** The delivery of proposal 0161 comes first. Its open deviations D-1 to D-5 (named-variable upcast, setters, subclass-only fields and methods) can reach a value of a contract too. They carry over as this proposal's deviations, and never as narrower rule text (OD-12).
- **Compatibility.** No program that compiles today changes. A program that gets `TS8010` or `TS8099` for these forms compiles after the change.
- **Decisions before acceptance.** The owner decisions that proposals 0161 and 0162 carry are inherited and closed: `instanceof` with the tag, the run-time error flag, and the cell for a by-reference capture. The open points below are the only ones.

### Open points for the owner

Each point was a question, with the recommendation first. The owner decided all five on 2026-12-03, on the recommendations, relayed by the orchestrating session `session_017fz53SGjwDwHVKa9RHKiEm`: points 1 to 4 with "추천대로", and point 5 with "네". Each point below is decided as its recommendation says.

1. **Function-valued members.** Question: does this proposal also cover `interface I { f: () => f32 }` (a member that is a function value, not a method)? Recommendation: no. Proposal 0162 gives function values, and a field of function type is its case. Reason: one record carries one change. Risk: an author who writes both forms meets two proposals. It can be undone: a later proposal adds it.
2. **A generic contract and G-06.** Question: does item 13 stay in this proposal, with row G-06 left for a generic interface of fields alone? Recommendation: yes. Reason: Rule 8.9 already compiles a generic class for each set of type arguments. Risk: the work grows if G-06 is not done first. It can be undone: item 13 moves to a later proposal.
3. **A report of the switch.** Question: should `compile()` report, as a note and not as an error, each value of a contract that kept its tag after the compiler could not fold it to one class? Recommendation: no note now. Reason: the compiler owns the lowering (OD-3), and the author does not tune it. Risk: an author cannot see where the switch costs. It can be undone: a report is added without a language change.
4. **The cost of the union struct.** Question: does the owner accept that a value of a contract held by many classes holds the fields of all of them? Recommendation: accept, and let the compiler share slots of equal type between classes (OD-3, OD-9). Reason: it is the choice of proposal 0161. Risk: a large struct for each element of an array. It can be undone: the layout is the compiler's.
5. **The optional call `s.area?.()`.** Question: is the call form with `?.` in this proposal (item 10), or does it follow row G-30 alone? Recommendation: follow G-30. Reason: G-30 covers `?.` before a call for every method, and the test form `s.area ? s.area() : 0` already gives an author the meaning. Risk: an author who writes the `?.` form on a contract meets the refusal of G-30. It can be undone: G-30 closes it for all methods at once.

### Independent review record

Reviewer: the orchestrating session's reviewer, 2026-12-03, reading the head `f868a22d`. Verdict: accept after the listed fixes. The author's answers to the twelve findings:

1. Cover every spelling with methods. Fixed: "The spellings", and fact rows for the alias, the inline type and the unannotated literal.
2. Cover the optional method and the getter-only interface. Fixed: items 9 and 10, with fact rows.
3. List every `TS8010` sentence and the extends chain. Fixed: the sentence table, item 12 and item 13 with its relation to G-06.
4. Name the tests, the example and the "Enforced by" sentence. Fixed in "What it touches" and "Rule 6.9, "Enforced by", rewritten".
5. Add surface §2, check T21 and the example header. Fixed: `surface: 2` and the touched list.
6. By-reference captures and `this`. Fixed: item 6.
7. Narrowing. Fixed: item 16 with an example, and the downcast is item 17.
8. Rules of the flag and Rule 12.7. Fixed: stated as checked and not changed.
9. Abstract class, generic class, subclass. Fixed: item 3.
10. One term for the probe, and predicted rows. Fixed: `bothHalves` measures, `bothTake` and `bothRefuse` test, and the refusal rows say "predicted".
11. Long sentences and one word for the set. Fixed.
12. Inherited decisions. Fixed in "Decisions before acceptance".

### Approval and plan record

Decision: accepted by the owner on 2026-12-03 ("추천대로" on the orchestrator's request to accept proposal 0166 with the recommended answers, and "네" on the added point 5), after the independent review above. Approved revision: the head of pull request #1940 that sets this status. Scope: the front matter and "What it touches". The five open points are decided as their recommendations say. Responsibilities and milestones are not assigned. No duration or cost estimate is established.

### Configuration and validation record

This record does not yet apply. Delivery will require the implementing commits, the delivered configuration and the observed results of the functional and document checks.

### Deviations

Part 1 is pull request #1969 (a named contract with classes). Each row below is open work of a later part. None is narrower rule text (OD-12).

| ID   | Item          | Approved text                                                                                                                                                                  | Delivered in part 1                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         | Disposition                                                                                                                                                                                                              |
| ---- | ------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| D-1  | 4, 5, 6       | An object literal with a method is one anonymous class, with captures and `this`.                                                                                              | Delivered in part 2 for a literal of identifier fields and methods: one anonymous class for each site, a direct call on an unannotated literal, a lift to the tag where a contract is expected, a capture by value of an enclosing local or parameter, and `this` on its own fields. Three forms stay refused as "not supported yet" (D-11).                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                | Closed by part 2, except the rows of D-11. Row G-33 of the gap register is closed.                                                                                                                                       |
| D-2  | The spellings | An object type literal that declares a method names the same contract as the alias.                                                                                            | Part 2b: an inline object type with a method collects as a contract and names the same contract as the alias (`src/compiler/ts/contract-inline.test.ts`).                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   | Closed in part 2b.                                                                                                                                                                                                       |
| D-3  | 9             | A getter or a setter of a contract is a branch on the tag.                                                                                                                     | Part 2b: `interface S { get a(): f32 }` and `set a(v: f32)` are a contract. A class enters the set with a getter or with a field of the same name and type. A read `s.a` is a `switch` on the tag to the getter or the slot of that class. A write `s.a = v` and `s.a += v` call the setter of that class, or write its slot, and keep the tag (`src/compiler/ts/contract-members-kinds.test.ts`).                                                                                                                                                                                                                                                                                                                                                                                                                                          | Closed in part 2b for a getter and a setter of a contract. Open, as proposal 0161 D-3: a setter on a class base still keeps that base untagged.                                                                          |
| D-4  | 10            | An optional method reads as `undefined` in a class that lacks it.                                                                                                              | Part 2b: `interface S { area?(): f32 }` is a contract. A class with the method answers the test `s.area ? s.area() : 0` as true, and a class without it as false. The test is a branch on the tag, and `s.area !== undefined` and `s.area === undefined` are the same test (`src/compiler/ts/contract-members-kinds.test.ts`).                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              | Closed in part 2b. The call form `s.area?.()` stays with gap row G-30 (`TS8099`), as item 10 and open point 5 say.                                                                                                       |
| D-5  | 13            | A generic interface that declares a method has one set for each set of type arguments.                                                                                         | Part 2b: `interface Box<T> { get(): T }` is a contract for each set of type arguments the program writes. `Box<f32>` and `Box<vec2>` are two contracts. A class or a generic class instance enters the set of the instance its `implements` clause or its method types name, and an interface may extend an instance (`src/compiler/ts/contract-members-kinds.test.ts`). A generic interface of fields alone keeps the sentence of row G-06.                                                                                                                                                                                                                                                                                                                                                                                                | Closed in part 2b. Open: a method of a generic contract that returns the contract itself (`Box<T>` inside `interface Box<T>`) is refused with `TS8002`, "written with the type parameter".                               |
| D-6  | 1             | A class with the members and no clause is in the set as TypeScript decides.                                                                                                    | Part 2b: a class with no clause enters the set when each method of the contract has the same name and arity, a parameter type that the contract's parameter fits, and a result type that fits the contract's result (equal shader types, or a subclass). The compiler front end has no ambient library, so it compares shader types and not the language-service checker. A class with `implements` still enters as written.                                                                                                                                                                                                                                                                                                                                                                                                                | Closed in part 2b for method signatures. Open: a field of the contract is still matched by name alone, and a subtype relation between scalar brands is not read (`f32` and `i32` differ).                                |
| D-7  | 7             | The tag is the number of the class among the classes of the program.                                                                                                           | The contract itself takes tag 0, so the first class has tag 1. A tag is internal and no program reads it.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   | Closed by the amendment of 2026-12-04.                                                                                                                                                                                   |
| D-8  | 14            | The compiler emits a direct call and no tag where every use names one class.                                                                                                   | Not delivered in part 3. A value of a contract keeps its tag and the `switch` where the set has one class. Part 3 examined the route (2026-12-04): a contract-typed parameter would be instantiated once for each class that a call passes, as the implicit-parameter copies of `lower/inferred-widths.ts` are made for each argument type. That needs the contract name bound as a type argument for the whole body of the copy, so a local or a field of the same contract inside the body would change type with it, and TypeScript accepts programs that the copy would refuse. A set with one class has no such body, but the set grows when a later pass adds an object literal.                                                                                                                                                      | Open. The parameter case needs a copy rule that binds the contract name for the annotated parameter only, which is a change to the signature collection, and not a small change. Both forms give one result (Rule 11.7). |
| D-9  | 15, 0161 D-1  | An assignment of a class to a contract needs no check, for a named variable too.                                                                                               | A fresh object and a value with no writes lift to the tag. A mutating method on a named variable is refused with TS8073, as it is for a base class.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         | Open. It carries over from proposal 0161 (D-1).                                                                                                                                                                          |
| D-10 | 3             | Each instance of a generic class, for each set of type arguments the program uses, enters the set.                                                                             | Part 2b: `Box<f32>` and `Box<vec2>` enter the sets of the contracts that their instantiated methods satisfy, and two instances share one contract with different field types in one array (`src/compiler/ts/contract-inline.test.ts`).                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      | Closed in part 2b.                                                                                                                                                                                                       |
| D-11 | 6             | A by-reference capture uses the promoted cell of proposal 0162. A method of a literal may call a local function and may read a variable that changes after the literal exists. | Part 3 (2026-12-04): a method of a literal calls a function declared inside the enclosing function. The literal captures by value what the called local functions capture (through the calls they make), and the method scope sees the enclosing function's local function names (`object-classes/captures.ts`, `prologue.ts`; `object-literal-accessors.test.ts`). A getter or a setter in a literal with a method joins the anonymous class beside its methods. Part 4: a variable that a method reads and that the enclosing body or a method writes after the literal exists is held in the cell of proposal 0162 D5. The literal holds the index in a field `captured_<name>` of type `u32`, and the method reads and writes `cells_<type>[index]` (`object-classes/lower-literal.ts`, `prologue.ts`; `object-literal-class.test.ts`). | Closed. The limits of the cell are the open items of 0162 D5 (a cell made in a loop, an array, an object parameter).                                                                                                     |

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
