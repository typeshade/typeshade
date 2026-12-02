---
id: '0161'
title: A base-typed variable or array can hold a subclass; a method call dispatches over the known subclasses by a tag
status: accepted
rules:
  - '7.8'
  - '8.9'
  - '8.21'
  - '11.7'
  - '11.8'
  - '11.13'
surface:
  - 28
  - 64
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
| Identity and status           | Proposal 0161, `status: accepted`. The front matter is the identity and lifecycle authority.                                                                                                                      |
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
3. A method call on the base type is a `switch` on the tag. Each case calls the concrete method on the concrete class, with static dispatch inside the case.
4. An assignment through a reference (a method that writes `this`) writes the concrete fields and keeps the tag. A reference is a reference (OD-5): two names of one object see each other's writes.
5. The compiler still uses the proof of Rule 8.9 first. A value whose base view is proved read-only and dispatch-equivalent needs no tag.

**Rule 8.9 rewritten** (answer to the review of 2026-12-02). The first sentence of Rule 8.9, "Method dispatch must be static", is false after this change: a call on a base-typed value that holds a tag is dispatched at run time by the tag, as a `switch`. The proposal rewrites it: "A method call must be resolved at compile time where the class of the receiver is known, and by a branch on the receiver's tag where it is not; a generic function or class must be compiled once per set of type arguments the program uses." The rationale of Rule 8.9 ("no general dynamic-dispatch restriction is imposed by WGSL itself") loses its sentence on the refused view and says that the closed set of classes of the program makes the branch finite. The paragraph on the proved read-only base view stays as the case that needs no tag.

**`a as B`.** An assertion `a as B` is accepted where an `instanceof B` test has narrowed `a` to `B`, as TypeScript narrows. An assertion that no test proved reads the tag. If the tag names `B` or a class that extends `B`, the assertion gives `a` as a `B`. If it does not, the work item sets the run-time error flag below with a `TypeError` ("a value of class X is not a B") and stops. The CPU tier throws the same `TypeError`.

**The run-time error flag** (owner decision of 2026-12-02, below). This proposal owns the text. Proposal 0163 cites it. The tiers and the mechanisms are the compiler's choice (OD-3, OD-11).

1. **The record.** The runtime owns one `u32` word for each call, packed as `(code << 24) | site`. Code `1` is `RangeError`, code `2` is `TypeError`, and a word of `0` is no error. A site is the index of a checked operation in a table that the compiler emits with the program: each entry names the source file and the line of the operation, so an import is named by its file (Rule 3.9: the program has one source map). A program with more than 16,777,215 sites is not supported yet. The record is a runtime binding that the compiler adds only to a program that contains a checked operation (a recursion on the stack, or an unproved `a as B`). A program with none gets no record and no read-back.
2. **The write.** A failing work item raises the record with `atomicMax`: the highest code wins, and among equal codes the highest site. `atomicMax` cannot fail by spurious retry, so a lone failing item is always recorded. When several work items fail, which error the call reports is unspecified: a GPU reports the maximum word, and the CPU tier reports the first failure in its own order. The work item then stops. WGSL has no unwinding, so the compiler lowers the stop to a private flag that the work item tests after each call that can fail, and the entry returns when it is set.
3. **The mechanism for each stage and tier.**

| Stage and tier                                                                                        | Mechanism                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| ----------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| WGSL compute entry and kernel function                                                                | A `read_write` storage buffer of one `u32`, written with `atomicMax`.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                |
| WGSL fragment entry                                                                                   | The same buffer. A fragment stage may bind a `read_write` storage buffer. Where the stage already uses all of `maxStorageBuffersInFragmentStage` or `maxStorageBuffersPerShaderStage` (a compat device may report 0), not supported yet (below).                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| WGSL vertex entry                                                                                     | Not supported yet (below).                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| WebGL2 kernel function (a fragment program, one element for each pixel of an R32UI target, Rule 11.8) | An extra colour attachment of format R32UI, one error word for each element, the packed value, cleared to `0` before the call's passes. A kernel function with several loops runs one fragment program for each loop (Rule 11.8), and each pass has its own cleared error attachment, since an integer target cannot blend. After the call the runtime reads the whole attachment of each pass on the CPU (not a reduction pass) and takes the maximum word over all of them. The cost grows with the number of elements, and a reduction pass is later work. The extra draw buffer is new code: the existing passes call `drawBuffers([COLOR_ATTACHMENT0])` only, and these passes call it with two attachments. If the pass leaves no free draw buffer, not supported yet (below). |
| WebGL2 fragment entry                                                                                 | The same extra attachment.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| WebGL2 vertex entry                                                                                   | Not supported yet (below).                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| The CPU tier                                                                                          | It throws at the first failing operation, with the same class and the same message form.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             |

4. **Not supported yet, and why it is no OD-12 refusal.** A vertex stage cannot write a `read_write` storage buffer, and no mechanism for it is written. OD-12 forbids a refusal for the compiler's convenience. This refusal is a missing mechanism, which OD-11 allows when it says "not supported yet" and records the gap as open work. The diagnostic says "not supported yet" and never "impossible". The next action: an extra output of the vertex stage that the fragment stage writes into the record, or a compute pre-pass. The same wording covers a WebGL2 pass with no free draw buffer. A recursion or an unproved cast in such a stage is refused with this sentence until the mechanism is written.
5. **How the host reads it.** After the call, before the awaited result resolves, the runtime reads the record. If it is not `0`, the call rejects with `RangeError` (code 1) or `TypeError` (code 2), and the message names the source file, the line and the operation of the site. Inside a `fuse` scope (Rule 11.13), the runtime reads the records at the end of the scope's submission and rejects the scope.
6. **What the failed call wrote.** The values that a failed call wrote are unspecified. The host must not read them.
7. **The host contract.** Rule 8.21 gains: a host call may reject with `RangeError` or `TypeError` under this flag. Surface §64 (calling a module from host code) states a call's errors and gains the same. Rule 11.7 gains: the CPU tier throws the same errors. Rule 11.8 gains the mechanism of each tier. Rule 11.13 gains the read at the end of a `fuse` scope.
8. **Cost for the owner (OD-4 style).** A call of such a program waits for one read of the record before it settles. This delays a result that would stay on the GPU, such as a `Buffer` overload or a call in a chain inside `fuse`: the call or the scope must synchronise once. A program with no checked operation pays nothing. `reflect()` does not list the record.

**Two names of one object (OD-5).** `const a: Shape = new Disc(); const b: Shape = a; b.r = 2;` leaves `a.r` equal to `2`: both names hold the one tagged object, and the write reaches the concrete fields. Today the program is refused, because it needs a tag.

**Semantics.** WGSL, GLSL ES 3.00 and the CPU oracle hold the same tagged struct and the same branch, so the three give one result (Rule 11.7). Where every call site names one concrete class, the compiler may emit no tag (OD-9).

**Refusals that remain**, each with its remedy:

| Form                                                                       | Refusal                                                       | Remedy                                                |
| -------------------------------------------------------------------------- | ------------------------------------------------------------- | ----------------------------------------------------- |
| A base-typed value in a binding, an entry's I/O or a kernel function's I/O | `TS8002`: the tag and the subclass fields have no host layout | Use one concrete class, or a struct with a kind field |
| A class that the program does not declare (an `extends` of a host class)   | `TS8002`, as today                                            | Declare the class in the file                         |

**Decision (instanceof).** The owner said "네 승인할게요" on 2026-12-02, relayed by the orchestrating session `session_017fz53SGjwDwHVKa9RHKiEm`: `instanceof` is accepted with the tag, and Rule 7.8 changes for it, under OD-12 (merged as `d1b8d3b1`). The owner also decides at the merge of the whole proposal.

**Proposal.** `a instanceof B` is accepted. It reads the tag: it is true where the tag names `B` or a class that extends `B`. A downcast `a as B` is TypeScript's assertion and is accepted where a narrowing by `instanceof` has proved the class, as TypeScript narrows. The proposal changes Rule 7.8 for it: the list of refusals loses `instanceof`. The `in` refusal of Rule 7.8 is untouched.

**Decision (run-time error).** The owner said "승인" on 2026-12-02, on the recommendation, relayed by the orchestrating session `session_017fz53SGjwDwHVKa9RHKiEm`: a GPU run-time error is reported to the host after the call. The shader sets an error flag and stops that work item. After the call the runtime reads the flag and throws, `TypeError` for a failed unproved `a as B` here and `RangeError` for a stack overflow in proposal 0163, naming the source line. The values the failed call wrote are unspecified. The CPU tier throws the same.

**Compiler's choice (not an owner question).** Where the class of a value is known at compile time, the compiler monomorphises: it calls the concrete method and emits no tag. Where it is not known, the compiler uses the tagged struct. Both give one result (OD-3, OD-9).

## Why

**Fact.** The gap register (item B-2) records for this refusal: "Rule 8.9 is a rule, not an entry. OD-9 allows a tag and a branch."

**Decision.** The owner answered "네" on 2026-12-02 to the recommendation to accept B-2 (with B-3, B-5, B-1 and Q-1) with a type tag and static dispatch over the known subclasses, relayed by the orchestrating session. The owner's later "네 승인할게요" covers `instanceof` (above). The choice between monomorphising and the tagged struct is the compiler's (OD-3, OD-9).

**Inference.** The refusal text says the base-typed name "is its base". OD-9 names "a tag and a branch" as an allowed rewrite, and OD-12 does not allow a refusal for the compiler's convenience.

**Alternatives.** Keep the refusal: contradicts OD-12. Monomorphise only: fails for an array that holds two classes.

## Owner's decisions

This proposal rests on these entries of `docs/owner-decisions.md`. It reverses none.

- OD-9: a class need not become a struct; a tag and a branch are allowed.
- OD-12 (merged as `d1b8d3b1`): a form TypeScript accepts is not refused for the compiler's convenience.
- OD-5: an object is a reference; the tagged value keeps reference meaning.
- OD-3: the dispatch is the compiler's work.
- OD-7, OD-8 are not touched.

## Why the compiler cannot do it

The compiler cannot accept the form without a rule: Rule 8.9 and surface §28 refuse it. The author writes nothing new: `d: A = new B()` is TypeScript. The change adds no name, no code and no surface form.

## What it touches

- `rules: 7.8, 8.9`. Rule 8.9's last paragraph changes from "remains refused" to the tag and the dispatch above. Rule 7.8 drops `instanceof` from its list of refusals.
- `rules: 8.21, 11.7, 11.8, 11.13`. The host contract of the flag, as item 7 of the flag says; Rule 11.13 (`fuse`) changes because the runtime reads the records at the end of the scope. `surface: 64`: the host-call errors.
- `surface: 28`. The "no runtime type tags, downcasts or general dispatch" line is replaced by the tag, `instanceof` and the narrowed downcast. `in` stays refused.
- `codes`: none. `TS8003` keeps its sentence for the positions that stay refused.
- `names`: none.

**Host view.** No tagged class reaches a binding, so `reflect()` is unchanged. A call that fails an unproved `a as B` rejects with `TypeError` (the flag above): a new error the host can see. **Both halves.** The editor reads TypeScript's assignability natively and accepts the form; today both halves refuse. A test uses `bothTake` and `bothRefuse` on each row above, and a CPU-oracle run against the emitted WGSL checks the three targets.

### Draft impact estimate

- **Known.** A new lowering of a class value as a tagged struct, a `switch` emit, the extension of the proof of Rule 8.9, and three backends.
- **Estimate** (basis: change 0088, which added the optional's struct and walk, and the existing base-view proof of Rule 8.9; no measurement): large, one to two weeks. The size of the tagged struct for a base with many subclasses is **unknown**.
- **Compatibility.** No program that compiles today changes.
- **Decisions before acceptance:** none open. The `instanceof` decision and the run-time error decision are recorded in this proposal.

### Independent review record

Reviewer: the orchestrating session's reviewer, 2026-12-02, reading the head before this revision. Verdict: blocked. Answers of the author:

1. Record the decisions with their words. Fixed ("네", "네 승인할게요", with date and relay).
2. Drop "OD-12 not yet on main"; cite the register's content. Fixed.
3. Give the estimate basis. Fixed.
4. Add Rule 7.8 and the `instanceof` semantics to the front matter and text. Fixed: `rules: 7.8, 8.9`; `instanceof` reads the tag.
5. Remove Q2. Fixed: the compiler chooses monomorphising or the tagged struct.
6. Rewrite Rule 8.9's first sentence and rationale. Fixed: the "Rule 8.9 rewritten" paragraph. The claim that the first sentence stays was false and is removed.
7. Define `a as B`. Fixed: the `a as B` paragraph.
8. Add the OD-5 two-names example. Fixed.

Re-review: the orchestrating session's reviewer, 2026-12-02, reading the head `6c90bd9d`. Verdict: blocked on one finding.

9. (First re-review.) The unproved `a as B` has "a defined error" with no semantics: how a GPU dispatch reports it, who sees it, and what the CPU oracle does. Fixed: the owner decided the report (above), and "The run-time error flag" defines the flag, its layout, how the host reads it, and WGSL, GLSL and CPU behaviour. The error is `TypeError`.

Second re-review: the orchestrating session's reviewer, 2026-12-02, reading the head `2f8e3f53`. Verdict: blocking. Findings and the author's answers:

10. The flag has no write for every stage and tier. Fixed: the table in item 3 gives a mechanism for compute, fragment and the WebGL2 kernel function and fragment entry (an extra R32UI attachment, reduced by maximum), and item 4 states "not supported yet" for the vertex stage and a WebGL2 pass with no free draw buffer, with the OD-11 reason and the OD-12 distinction. It is the compiler's choice.
11. `atomicCompareExchangeWeak` can fail by spurious retry. Fixed: `atomicMax` on a packed word, with the line rule.
12. The host-visible rejection changes the host call contract. Fixed: Rules 8.21, 11.7 and 11.8 and surface §64 are in the front matter and item 7.
13. Keep the flag text in one proposal. Fixed: 0161 owns it; 0163 cites it.
14. Record the read-back as a cost of the decision. Fixed: item 8.
15. Fix the approval record wording. Fixed: the quotes are as relayed, and "conditional on the independent review" is removed.

Third review: the orchestrating session's reviewer, 2026-12-02, reading the head `4bc936e7`. Verdict: no blocking finding. Notes and the author's answers:

16. Several failing items: the GPU reports the maximum, the CPU the first. Fixed: which error is reported is unspecified (item 2); the CPU row no longer claims "the same error".
17. What the line refers to with imports. Fixed: the record holds a site that names file and line (item 1).
18. The WebGPU fragment row at the storage-buffer limit. Fixed: "not supported yet".
19. The WebGL2 attachment. Fixed: cleared to 0, one attachment for each pass, a CPU read of the whole attachment, the extra draw buffer named as new code.
20. Add Rule 11.13. Fixed.

### Approval and plan record

The orchestrating session relayed these owner statements of 2026-12-02: "네 승인할게요", after the owner was told about the B proposals, and "승인" for the recommendation that a GPU run-time error is reported to the host through an error flag (the decision above). This agent did not see the owner's words; it records what was relayed. The status line is `accepted` in this pull request, and the agreement is the merge of this pull request (`changes/README.md`, The lifecycle). Responsibilities and milestones are not assigned. No duration or cost estimate is established.

### Deviations

Part 1 of the implementation is pull request #1924 (head `bf8c34b6`). Each row is a difference between the approved text and the delivered work.

| Id  | Deviation                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  | Disposition                                                                                                                                                                                                                                                                                                                                               | Next action                                                                                                                                                    |
| --- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| D-1 | B-6: an upcast of a named derived variable (`const x = new D(); const d: B = x;`) in a hierarchy that has writes stays `TS8003`. The tag copies the variable, so item 4 (OD-5) is not met for it.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          | Open. Gap register row B-6.                                                                                                                                                                                                                                                                                                                               | Carry the tag in the derived variable itself, so that both names are one object.                                                                               |
| D-2 | B-7: an unproved `a as B` was refused as "not supported yet" (`TS8099`).                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   | Closed by part 2. The cast lowers to a tag test and a call of the internal id `check.cast`. The CPU oracle and the CPU codegen throw `TypeError` ("a value of class X is not a B", file and line). A WebGPU `@compute` entry call rejects (D-6 lists the tiers that remain). The gap register row B-7 is accepted, and its baseline status is `accepted`. | Closed.                                                                                                                                                        |
| D-6 | Part 2 implements the error record for the WGSL of a compute or fragment entry (a `read_write` storage buffer of one atomic `u32`, `atomicMax`, a private stop flag, a return after each call that can fail) and for the runtime read of a WebGPU `@compute` entry call (the call rejects with the `RangeError` or `TypeError` that names file, line and operation). Not implemented: the WebGL2 R32UI attachment and its `drawBuffers` change; the read of a WebGPU fragment draw (`callDraw`), whose WGSL already binds the record, and the draw runtime does not bind it (untested); a kernel function on the GPU (`lowerKernelFor` reports `noGpu`, so the call runs on the CPU tier); the read at the end of a `fuse` scope; the load-time emitter `typeshade/emit` (`repack` of a checked program). A vertex entry and an entry that binds the default number of storage buffers are refused with "not supported yet". The GLSL of a render entry reports "not supported yet" as a `TS8015` warning. | Open.                                                                                                                                                                                                                                                                                                                                                     | Add the WebGL2 attachment and CPU read, the fragment draw read, the kernel function record, the `fuse` read and the `repack` hook (items 3 and 5 of the flag). |
| D-7 | The first part-2 commits (`8466ed2`, `0a54c2c`) added the `check` statement to `Stmt` and `sites` to `CompileResult`. Change 0161 declares no export change.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               | Closed by the commit that carries the check as a call of the internal id `check.cast`, as a console call is. `Stmt` and `CompileResult` are the exports they were. The site table is read from the module with `collectCheckSites`.                                                                                                                       | Closed.                                                                                                                                                        |
| D-8 | Part 2 first raised the budgets of `typeshade/runtime`, `typeshade/emit` and `typeshade/fuse` for the CPU check support.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   | Closed. The check is a call of an existing IR form, the error record pass registers itself on the WGSL backend from the compiler side, and `resolvedOwnFns` is back in `src/core/emit.ts`. The three budgets are the numbers of part 1 (180637, 125645, 124180) and the measured sizes equal them. No ceiling or budget rises.                            | Closed.                                                                                                                                                        |
| D-3 | A setter in a hierarchy keeps the hierarchy untagged, so a base-typed value there stays `TS8003`.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          | Open.                                                                                                                                                                                                                                                                                                                                                     | Dispatch a setter by the tag, with the write-back a mutating method has.                                                                                       |
| D-4 | A subclass-only field written through a name narrowed by `instanceof` is refused (`Unknown field`).                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        | Open.                                                                                                                                                                                                                                                                                                                                                     | Resolve the field to its union field (`Class_field`) in the write.                                                                                             |
| D-5 | A method or getter that only a narrowed class declares, where that class has subclasses, is refused as an unknown member of the base.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      | Open.                                                                                                                                                                                                                                                                                                                                                     | Narrow to a tagged value of that class, so that its own members dispatch.                                                                                      |

An unsized `A[]` literal keeps `TS8002` ("A list needs a fixed size"). That is the size rule of this proposal's own table, not a deviation.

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
