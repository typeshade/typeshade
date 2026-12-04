---
id: '0162'
title: A function is a value an author can hold, return and choose; a call of a function value is a branch on a tag
status: accepted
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
| Identity and status           | Proposal 0162, `status: accepted`. The front matter is the identity and lifecycle authority.                                                                                                                      |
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

| Form                                                                                               | Refusal                                                                                                                                                                                                                     | Remedy                                                             |
| -------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------ |
| A function value in a binding, an entry's I/O or a kernel function's I/O                           | `TS8002`: `a function value in a binding is not supported yet` (open work: the host layout of a tag and captures is not written, so this is no design refusal)                                                              | Branch on a `u32` the host passes                                  |
| A function value whose set is open (an `export` taken by the host, an import the file cannot read) | `TS8002`: the set of functions must be known in the program                                                                                                                                                                 | Declare the functions in the file                                  |
| A call cycle through a function value                                                              | `TS8031`, worded by proposal 0163                                                                                                                                                                                           | See proposal 0163 for recursion                                    |
| `===` or `!==` of two function values                                                              | `TS8002`: `comparing function values is not supported yet` (open work: the identity of a closure has no value form here; next action: a later proposal defines closure identity and its equality, and the owner decides it) | Compare a field the functions share, or the tags the program holds |

**By-reference captures that outlive their scope.** A by-value capture fits in the struct. A by-reference capture (Rule 8.17: a variable that a local function writes) is accepted wherever the function value goes. The compiler promotes the captured variable to a cell: a slot in storage the compiler owns (OD-10: the compiler handles the storage; OD-11: a tier lacks nothing the compiler cannot provide). The function value holds the index of the cell and every access to the variable, in the enclosing body too, goes through it (OD-5: the variable is one object). Where one closure alone holds the variable, the compiler may embed the variable in that closure's slot instead. A cell lives as long as the shader invocation that created it, and ends with it. The count of cells is the number of promoted variables the invocation creates; a loop that creates cells uses the dynamic storage of OD-10. Where a tier does not provide that storage yet, the form is refused as "not supported yet" with no remedy that changes the program's meaning, and the gap is recorded as open work. This closes the question raised in the first draft: it is no owner question.

**Function types with different capture shapes.** The type of a function value is its signature: `(a: f32) => f32`. Two functions of one signature with different captures (`sq`, and `(a) => a * k`) are two members of one set and share one struct. The struct holds the largest capture shape; the layout is the compiler's work.

**The cycle diagnostic.** Proposal 0163 owns it. This proposal only says that a call of a function value is an edge to each function of its set, which Rule 8.4 reads (as proposal 0163 words it). It adds no cycle rule.

**Compiler's choice (not an owner question).** The layout of the captures (one slot for each capture, or one shared array for each type) and the size of the struct are the compiler's work (OD-3, OD-9). Each layout gives one result.

## Why

**Fact.** The gap register (item B-1 and row G-32) records: "No entry requires it. OD-9 lists \"a tag and a branch\" as an allowed rewrite", and that the refusal's stated reason is the target.

**Decision.** The owner answered "네" on 2026-12-02 to the recommendation to accept B-1 (with B-4, B-3, B-5, B-2 and Q-1) by defunctionalisation (a tag per function and a branch), relayed by the orchestrating session.

**Inference.** The refusal says "nothing at run time can hold one". OD-9 names "a tag and a branch" as an allowed rewrite, and OD-12 does not allow a refusal for the compiler's convenience. The existing Rule 8.18 copies are one form of the same lowering that fixes the tag at compile time.

**Alternatives.** Keep the refusal: contradicts OD-12. Only copy per call (today): cannot return, store or choose a function at run time.

## Owner's decisions

This proposal rests on these entries of `docs/owner-decisions.md`. It reverses none.

- OD-9: a function need not remain a function; a tag and a branch are allowed.
- OD-12 (merged as `d1b8d3b1`): a form TypeScript accepts is not refused for the compiler's convenience.
- OD-5: a captured object is a reference.
- OD-3: the lowering is the compiler's work.
- OD-10 and OD-11: the cell of a by-reference capture is storage the compiler provides on every tier.
- OD-7, OD-8 are not touched.

## Why the compiler cannot do it

The compiler cannot accept the forms without a rule: Rule 8.17 refuses a function named as a value, and Rule 8.18 limits a function type to a parameter. The author writes nothing new: the forms are TypeScript. The change adds no name, no code and no surface form.

## What it touches

- `rules: 8.17, 8.18`. The edited places: Rule 8.17, the sentence "so must a function named where a value is read (held in a variable, returned, compared or chosen at run time) …" and its Rationale ("a function is no value here: nothing can return one, store one or choose one at run time"), whose "Enforced by" line moves to the new tests; Rule 8.18, its last paragraph ("A function type anywhere else … must be refused"), which keeps only the refusals of this proposal, and its sentence "Inside the function that takes it, a parameter of function type may only be called or handed on", which now allows a store, a return and a choice.
- `surface: 4, 14`. §4 (the line "a shader has no function values") and §14 (local functions) change.
- `codes`: none. `TS8099` and `TS8002` keep their sentences for the positions that stay refused.
- `names`: none.

**Host view.** No function value reaches a binding, so `reflect()` is unchanged. **Both halves.** The editor reads TypeScript's function types natively and accepts the forms; today both halves refuse. A test uses `bothTake` and `bothRefuse` on each row above, and the three targets run the same program.

### Draft impact estimate

- **Known.** A new IR value for a function (a tag and captures), a `switch` emit, the extension of the call-cycle check of Rule 8.4, and three backends. The register estimates L.
- **Estimate** (basis: the register's size class L for row G-32, and the Rule 8.18 copy machinery, which is reused; the cell storage is not measured): large, two or more weeks. The cost of the cell storage on the WebGL2 tier is **unknown**.
- **Compatibility.** No program that compiles today changes.
- **Decisions before acceptance:** none open. The by-reference question is closed by the cell (above).

### Independent review record

Reviewer: the orchestrating session's reviewer, 2026-12-02, reading the head before this revision. Verdict: blocked. Answers of the author:

1. Record the decision with its words; drop "OD-12 not yet on main"; cite the register's content; give estimate bases. Fixed.
2. By-reference captures beyond scope: accept by a cell. Fixed: the cell paragraph, with OD-10 and OD-11 cited. Q1 is closed.
3. Drop Q2. Fixed (the compiler's choice).
4. Name the Rule 8.17 rationale and "Enforced by" edits. Fixed in What it touches.
5. Define function-value types with different capture shapes. Fixed.
6. Define `===`. Fixed: "not supported yet", recorded as open work.
7. Say which proposal owns the cycle diagnostic. Fixed: proposal 0163.

Re-review: the orchestrating session's reviewer, 2026-12-02, reading the head `b0166fb8`. Verdict: no blocking finding. Non-blocking notes: say a cell lives as long as the shader invocation; record `===` and `!==` as open work with its next action; word the binding refusal as "not supported yet". Fixed: the cell sentence, the `===` row with its next action, and the binding row, now worded "not supported yet" with the reason as open work.

### Approval and plan record

The orchestrating session relayed on 2026-12-02 that the owner approved with the words "네 승인할게요", conditional on the independent review, which found no blocking finding (above). This agent did not see the owner's words; it records what was relayed. The status line is `accepted` in this pull request, and the agreement is the merge of this pull request (`changes/README.md`, The lifecycle). Responsibilities and milestones are not assigned. No duration or cost estimate is established.

### Configuration and validation record

Delivery is in parts. Pull request #1970 is part 1. The functional and document checks of each part are recorded on its pull request.

**Delivered, part 2b (D1)**: the struct of a signature holds the slots `c0…` of the captures of its functions (`src/compiler/ts/function-values/captured.ts`, `state.ts`). The functional checks are recorded on the pull request of part 2b.

**Delivered, part 1** (`src/compiler/ts/function-values/`): a function of the file that captures nothing and returns a value is a function value. It is held in a local, chosen by `?:` and called. The value is a struct `{ tag: u32 }` for each signature. A call is a `matchExpr` over the tags, so the WGSL emit, the GLSL ES 3.00 emit and the CPU oracle share one lowering. The set of a signature is the functions the program reads as a value. `settleFunctionValues` repeats the lowering pass until the set holds still, as `settleTags` does for class tags.

### Deviations

| ID  | Approved text                                                                                       | Delivered in part 1                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  | Disposition                                              |
| --- | --------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------- |
| D1  | A function value holds what its function captures by value in slots `c0…` (Proposal, items 2 and 3) | Part 2b: a function value holds the values its function captures in slots `c0…` of the struct of its signature. Functions of one signature share the slots by type. A call of a held value passes the slots to the concrete function. A capture the value holds is a number, a vector, a matrix, a `bool`, an optional of those or a function value of another signature, and no write to it follows the value.                                                                                                                                      | Closed for these captures; the rest is D5                |
| D2  | A function value may be returned, passed, stored in a field or an element of a sized array (item 4) | Part 2, first pull request: a written function type maps to the function-value struct; a function value is returned, held, stored in a field and in an element of a sized array, called through a call result, an element or a field, handed to a parameter of function type of a function of the file, and an arrow function written where a function value is expected is lifted.                                                                                                                                                                  | Closed for these forms; the forms of D2a stay open       |
| D2a | A function value is handed to every parameter of function type (Rule 8.18)                          | A held value, a choice with `?:`, a call result and an element are handed to a parameter of function type of a function of the file. A method, a constructor, a local function and an array's method (`xs.map(g)`) take a name or an arrow function only, and a written function type with an optional or rest parameter is refused with `TS8002`                                                                                                                                                                                                    | Open, part 2                                             |
| D3  | A void function is a function value                                                                 | Part 2a: a void function is a function value. A held void value is called by a `switch` statement over the tags; a written `() => void` type maps to the struct of its signature.                                                                                                                                                                                                                                                                                                                                                                    | Closed                                                   |
| D4  | An immediately invoked function and a method value are function values (item 5)                     | Not delivered                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        | Open, part 2                                             |
| D5  | The by-reference capture lives in a cell (By-reference captures that outlive their scope)           | Part 2b: not delivered. A function that holds a variable which it or the code around it writes after the value exists, an object (a struct, an array, a class instance, `this`), or a function value of its own signature is refused as "not supported yet" (`TS8099`) with a sentence that names D5                                                                                                                                                                                                                                                 | Open, part 2                                             |
| D6  | The refusals of the table (binding, open set, `===`, `!==`) carry their sentences                   | Part 2a: `===` and `!==` of two function values, and a function value in a binding, an entry's I/O or a kernel function's I/O, are refused with `TS8002` and the sentences of the table, in both halves. The open-set row has no reachable form: a function the file cannot read is refused earlier (`TS8020` for an ambient declaration, `TS8072` for an unreadable import), so no separate sentence exists for it.                                                                                                                                 | Closed, except the open-set sentence: no form reaches it |
| D7  | A function whose result type is inferred by its callers is a function value                         | Part 2a: a function whose result its callers infer (Rule 8.19) is a function value held, chosen, returned, stored and handed under a written function type; the result the type names is the result computed, by the per-result copy. A generic function named under a contextual function type becomes the instance of that signature. Still refused: a generic function read with no contextual type (`TS8099`), and a value held from an unannotated `const g = f` of such a function that is later handed to a parameter of another result type. | Closed for these forms; the two forms named stay open    |
| D8  | Surface §26, "A field that holds a function", states the full design                                | It still says "A shader has no function value to hand anywhere". Surface §26 is not declared by this proposal, so the edit waits for a pull request that widens the proposal to §26                                                                                                                                                                                                                                                                                                                                                                  | Open: scope widening                                     |
| D9  | Rule 8.16 (a field that holds a function) states the full design                                    | Its rationale still says "a shader has no function value to hand anywhere". Rule 8.16 is not declared by this proposal; the edit waits for the same widening as D8                                                                                                                                                                                                                                                                                                                                                                                   | Open: scope widening                                     |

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
