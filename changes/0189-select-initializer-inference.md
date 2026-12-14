---
id: '0189'
title: An unannotated `let` or `const` initialized by a `select` or a conditional of integer-written values takes its type from its uses, as one initialized by a literal does
status: draft
rules:
  - '5.1'
surface:
  - 13
  - 24
exports: []
exports-removed: []
codes: []
examples: []
names: []
downstream:
  - repo: typeshade.github.io
    what: The language reference text that lists which initializers take their type from their uses. Not searched.
  - repo: vscode-typeshade
    what: The skill's references/language.md bullets on literal typing gain the `select` and `?:` initializers. Not searched.
---

<!-- doc-refs: skip-file — a proposal names members and files that it will add -->

**Document control**

| Field                         | Record                                                                                                                                                                                                                                                                                                                                     |
| ----------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Identity and status           | Change proposal `0189`, `status: draft`. The front matter is the identity and lifecycle authority.                                                                                                                                                                                                                                         |
| Date and attribution          | Written 2026-12-14 by a Claude Code session that the orchestrating session started. The owner approved drafting it on 2026-12-14 ("네"). A user of the compiler reported the case (`select(0, 1, cond)` is `f32`). This row is attribution, not approval.                                                                                  |
| Applicability / Effectivity   | `src/compiler/ts/local-numeric-inference.ts` (`candidate`), `src/compiler/ts/integer-literal-tree.ts`, `src/compiler/ts/use-inference.ts`, `src/compiler/ts/abstract-const.ts`, the editor hover of an inferred `let`, Rule 5.1, surface §13 and §24. Targets: all three backends and the language service. No release is assigned (OD-6). |
| Review baseline               | `origin/main` at `5087433a4c661fe7d9ddce3f132da6fae38ffb6f`. Every "Measured" line below was run on that commit on 2026-12-14.                                                                                                                                                                                                             |
| Review and revision authority | No pull request is assigned yet. Git records revisions. PR review and merge records establish decisions. This document does not name the hash of the commit that will contain it. No independent review has run.                                                                                                                           |

Labels. **Measured** is a result that the drafter observed with a scratch script that calls `bothHalves` of `src/testing/both-halves.ts` (compiler diagnostics and editor diagnostics and hover of one source). **Fact** is read in the tree at the baseline. **Proposal** is not implemented.

## What changes

### Before (Measured)

An unannotated `let` initialized by an integer-written literal takes its type from its uses (Rule 5.1). One initialized by a `select` or a conditional of integer-written literals does not. It is an `f32`.

```ts
'use typeshade';
export function f(c: boolean, n: i32): i32 {
  let a = select(0, 1, c); // hover: let a: f32
  const i: i32 = a; // TS8003: cannot let/const i i32 and f32
  return i + n;
}
```

| Source (inside `f(c: boolean, n: i32): i32`)                                | Compiler                                      | Editor (diagnostics, hover of `a`)    |
| --------------------------------------------------------------------------- | --------------------------------------------- | ------------------------------------- |
| `let a = 0; const i: i32 = a; return i + n;`                                | no error                                      | same, `let a: i32`                    |
| `let a = select(0, 1, c); const i: i32 = a; return i + n;`                  | TS8003 (`i32` and `f32`)                      | same TS8003, `let a: f32`             |
| `const a = select(0, 1, c); const i: i32 = a; return i + n;`                | TS8003                                        | same, `const a: f32`                  |
| `let a = c ? 0 : 1; const i: i32 = a; return i + n;`                        | TS8003                                        | same, `let a: f32`                    |
| `let a = select(0, 1, c) + 1; const i: i32 = a; …`                          | TS8003                                        | same, `let a: f32`                    |
| `const K = 8` at module scope, `let a = select(K, 1, c); const i: i32 = a;` | TS8003                                        | same, `let a: f32`                    |
| `let a = select(0, 1, c); const u: u32 = a; …`                              | TS8003 (`u32` and `f32`)                      | same                                  |
| `let a = select(0, 1, c); return a;` (result `i32`)                         | TS8003 (return type mismatch, declared `i32`) | same                                  |
| `let a = select(0, 1, c); return xs[a];`                                    | TS8003 (`Index must be i32 or u32.`)          | same                                  |
| `const a: i32 = select(0, 1, c); return a + n;`                             | no error                                      | same, `const a: i32`                  |
| `const a = select(i32(0), 1, c); return a + n;`                             | no error                                      | same, `const a: i32`                  |
| `let a = select(0, 1, c); return n;` (no integer use)                       | no error                                      | same, `let a: f32` (the `f32` choice) |

In every row the two halves agreed. The cause is Fact: `candidate` in `src/compiler/ts/local-numeric-inference.ts` accepts a declaration only when `isIntegerLiteralNode(decl.initializer)` holds, and Rule 5.1 names, as initializers, integer-written literals, a constant of no fixed type that is one, and `+`, `-`, `*` and `/` over those. A `select` call and a `?:` are in neither.

The same gap holds for the result of a function with no written result type: `function g(c: boolean) { return select(0, 1, c); }` read as `const i: i32 = g(c)` gives TS8003, and `return 0;` in its place compiles (Measured).

### After (Proposal)

The first sentence of Rule 5.1 names the initializers that take their type from their uses. The proposal adds one kind to that list, an _integer-written value_:

> An _integer-written value_ is an integer-written literal, a constant of no fixed type that is one, an unannotated `let` or `const` that is itself such a value (the "another such value" of this rule), `+`, `-`, `*` and `/` over integer-written values, or a call of `select` or a conditional `?:` whose two arms are integer-written values. The condition is no part of it. An arm that has a written type, a float-written arm, or an arm that is any other expression makes the whole expression no integer-written value.

Everywhere Rule 5.1 now says "integer-written literals and `+`, `-`, `*` and `/` over them" as an initializer, it says "integer-written values". That covers the function-local `let` and `const`, the module variable, the static field that code writes, the class field, and the elements of a list initializer.

Nothing else in Rule 5.1 changes. The value takes its type from the same places it reaches, the same refusals hold for `i32` against `u32` and for an integer use beside a float use, and where no use decides it is an `f32`, "the compiler's choice, and no default type is part of the language".

```ts
'use typeshade';
export function f(c: boolean, n: i32): i32 {
  let a = select(0, 1, c); // hover: let a: i32
  const i: i32 = a; // compiles; a is i32
  return i + n;
}
```

| Source                                                                      | After                                                             |
| --------------------------------------------------------------------------- | ----------------------------------------------------------------- |
| `let a = select(0, 1, c); const i: i32 = a; return i + n;`                  | compiles; `let a: i32` in both halves                             |
| `let a = c ? 0 : 1; const i: i32 = a; …`                                    | compiles; `let a: i32`                                            |
| `let a = select(0, 1, c); const u: u32 = a; …`                              | compiles; `let a: u32`                                            |
| `let a = select(0, 1, c) + 1; const i: i32 = a; …`                          | compiles; `let a: i32`                                            |
| `let a = select(0, select(1, 2, c), c); const i: i32 = a; …`                | compiles; `let a: i32`                                            |
| `const K = 8` at module scope, `let a = select(K, 1, c); const i: i32 = a;` | compiles; `let a: i32`; `K` is read as `i32` there                |
| `let a = select(0, 1, c); return a;` (result `i32`)                         | compiles                                                          |
| `let a = select(0, 1, c); return xs[a];`                                    | compiles; `a` is an integer of no kind, so `i32`                  |
| `let a = select(0, 1, c); const i: i32 = a; const x = a * y;` (`y: f32`)    | TS8003, as for `let a = 0` (an integer use beside a float use)    |
| `let a = select(0, 1.5, c); const i: i32 = a;`                              | TS8003 as before: the `1.5` arm is float-written, so `a` is `f32` |
| `let a = select(0, n, c); …` (`n: i32`)                                     | `a` is `i32` as before: the arm `n` has a written type            |
| `let a = select(0, 1, c); return n;`                                        | `a` is `f32` as before; no use decides                            |

### The `/` refusals

A `/` whose operands are all integers by inference is refused (Rule 5.1, OD-7 sentence 3). A select value is such an operand once its uses make it an integer. So `let a = select(4, 8, c); const i: i32 = a / 2;` is refused with the same refusal, text and edit as `let a = 8; const i: i32 = a / 2;`. The proposal adds no refusal sentence and no code. Where no use makes `a` an integer, `a / 2` is an `f32` division, as it is today.

The tree refusal for a `/` over "a tree of written integers whose quotient is no integer" (`(1 | 2) / 2`) is about bit operators over literals. `select` and `?:` are not bit operators. The proposal does not extend that refusal to them. Which refusal fires on `select(1, 2, c) / 2` read through a position that states `i32` is an open question (below).

### Constants of no fixed type

Rule 5.1 already carries the origin of a constant of no fixed type "through every expression and binding: … a builtin (`Math.*` and `select` included) … a conditional … a `let`". The origin is carried today, but the `let` that holds it is typed `f32` before any use is read (Measured: the `K` row above). After the change the `let` is an integer-written value and takes its type from its uses. The read of `K` inside the `select` takes the type of the `let`, as a read of `K` does inside `let a = K`. The rule on the origin does not change.

### Excluded

- A `select` or `?:` in a position that states a type (`const a: i32 = select(0, 1, c)`). It compiles today.
- A conversion in an arm (`select(i32(0), 1, c)`), which states a type.
- An arm that is a call, a member read, a parameter or a typed variable. Such an arm has a type, or it has none that the compiler can read without the call. The expression takes the arm's type, as today.
- The function result of `return select(0, 1, c)` (the Measured row above): see open question 2.

## Why

The author writes `let a = select(0, 1, c)` for the same reason as `let a = 0`: a number. OD-7 says the compiler infers a number's type from every place it reaches, and no default type is a part of the language to learn. The rule today gives the author a different answer for two ways to write the same number, and the second answer is a refusal that says "cast explicitly". That is the pattern OD-3 and OD-7 exist to remove: the author learns which spelling the compiler reads.

**Rejected alternative A: an `i32` default for such a value.** `let a = select(0, 1, c)` would be `i32` and every integer-written value would be `i32` where no use decides. That reverses OD-7 ("there is no default type to learn"; "where nothing decides, the compiler's choice is `f32`"). It is not offered. The proposal keeps the `f32` choice where no use decides.

**Rejected alternative B: keep the rule and add an annotation hint to the diagnostic.** The author writes `let a: i32 = select(0, 1, c)`. It compiles today. It leaves the two spellings of one number with two rules, and it pushes the compiler's work onto the author (OD-3, OD-7).

**Rejected alternative C: extend the rule to every expression with a number in it.** That includes calls, members and parameters. A call has a type that comes from outside the expression. The compiler would have to solve across it, and Rule 5.1 already solves function results by their callers (Rule 8.19). The rule would change in kind. The proposal keeps to the one extension that the report shows: the arms of `select` and `?:`.

## Owner's decisions

- OD-7. A number's type is inferred from its uses, and there is no default type. This proposal extends the inference to one more initializer and keeps the `f32` choice where no use decides. It reverses no part of OD-7.
- OD-3. The compiler's work is not pushed onto the author. This proposal removes a spelling the author must learn.
- OD-11, OD-12 and OD-13. A form with one meaning is read. `select(0, 1, c)` has one meaning in the language (a number from two written numbers). The proposal reads it as `let a = 0` is read. OD-12 holds: a form TypeScript accepts is not refused for the compiler's convenience.
- OD-14. The proposal changes how an author writes an example only by removing a cast that was needed, and it adds no name and no construct. The owner's go-ahead is still needed to accept it, because it changes a rule.

The proposal reverses no entry.

## Why the compiler cannot do it

Not applicable: the proposal adds no author-facing name, no diagnostic code and no surface form. It changes a rule, so a proposal is required (`changes/README.md`, "When a change needs one": criterion _rules_). The author writes nothing new. The compiler reads one more form as it reads the literal form.

## What it touches

- `rules: 5.1`. The first sentence and the array sentence of Rule 5.1 gain "integer-written value" as the name of an initializer. The new definition is above. After the edit of `docs/language-design.md`, `bun run reqs:sync` and `python scripts/doorstop-check.py -C` run, and a person or an agent that read the item runs `doorstop review RULE-0501` (`reqs/README.md`). The rule is the only one whose text changes. Rule 12.7 is a constraint, not an edit: the two halves must give the same type (below).
- `surface: 13, 24`. §13 (the paragraph "A local integer literal can take its type from declared uses") and §24 (the paragraph on a module variable's integer-written initializer) say what initializers take a type from their uses. Each gains the `select` and `?:` form and one example.
- `exports`, `exports-removed`, `codes`, `examples`, `names`: none. No example of `examples/*.shade.ts` changes. If one of them writes an annotation or a cast only to avoid this case, it may be simplified, but it need not be.
- Implementation. Fact: `candidate` of `local-numeric-inference.ts` is the gate for the function-local `let` or `const`. The module variable, the static field and the class field have their own gates, which read the same `isIntegerLiteralNode` or `isIntegerLiteralTree`. The extension is one shared predicate (`isIntegerWrittenValue`) that `integer-literal-tree.ts` exports and that these gates call. The compiler and the editor already share the use-inference tables, so the hover follows the type without a second edit. The implementer confirms that with the tests below. A reader of `abstract-const.ts` finds the origin carried through `select` at lines near 617 and 3135 and through a conditional. The extension reuses those paths and adds none.
- Before the implementation starts, the implementer runs `trace_path` on `candidate` and on `isIntegerLiteralNode` to list each caller. The front end, the three backends and the CPU oracle share the IR, and a caller that reads the old answer is where drift starts.

### Effect on existing programs

Claim (Inference, to be checked by the gates): no program that compiles today changes type. A program with a `select` or `?:` initializer is `f32` today. It compiles today only when no use asks an integer, because an integer use is refused (the Measured rows). After the change, no use that asks an integer exists in such a program, so the value stays `f32`. A program that was refused moves from refused to compiled, or, where an integer use stands beside a float use, stays refused with the Rule 5.1 sentence for that pair.

Two kinds of program can still change:

1. A program with a use that does not refuse an `f32` and that the new rule reads as an integer use. The set is empty if every use of the list in Rule 5.1 refuses an `f32` today. The implementer checks that, for each use of the list, with a test that compiles the use beside a select value and reads the type.
2. A program whose diagnostic text changes (TS8003 about `i32` and `f32` becomes the `/` refusal, or the pair refusal). The texts are pinned by tests (Rule 12.5). The merge report shows them before and after (OD-14, change 3).

How to find the programs, in order:

1. Run the golden tests (`bun run test`, the golden projects of `AGENTS.md#tests`). A golden that moves is a program of kind 1. The expected result is no movement.
2. Compile every `examples/*.shade.ts` and read the diagnostics. The expected result is no change.
3. Search the source of each downstream repository for an initializer of the form `let|const <name> = select(` or `= <cond> ? <number> : <number>` whose arms are numbers. Compile each hit before and after, with the compiler pin of the repository. Downstream searches are owed and not done in this draft.
4. Run `bun run bake:*` commands that the gates list. A diff in a baked file is a program of kind 1.

### Both halves (Rule 12.7)

The compiler and the editor read the same program. The tests below use `bothTake` or `bothRefuse` of `src/testing/both-halves.ts`, and `getHover` where the type is the point:

- For each row of the "After" table: `bothTake` or `bothRefuse` with the diagnostic code and text, and `getHover` on `a`. The editor's hover of an inferred `let` shows the type it was given (`let a: i32`), and `let a: f32` where no use decides.
- The type that the hover shows and the type that the emit declares are equal. A test reads the WGSL (`var a: i32` or `let a: i32`) and the GLSL (`int a`), and the CPU oracle's result.
- `src/both-halves-policy.test.ts` already fails a test file that names a `TS8xxx` code and never reads the language service.

### Tests owed

1. Each row of the "After" table, in both halves.
2. Each use of the Rule 5.1 list (operand beside a typed peer, builtin argument, constructor argument, arm, object field, bitwise operand, shift, index, `switch` selector, assignment, `return`, declared parameter, loop counter, another such value) with a select initializer. Each gives the same type as a literal initializer.
3. `u32` against `i32`, and an integer use beside a float use, with a select initializer: the same refusals as the literal.
4. A `/` over a select value that its uses make an integer: refused with the same text and edit as the literal. A `/` where no use decides: an `f32` division.
5. Constants of no fixed type: `select(K, 1, c)` with `K` in the same file and in an imported file, with the `let` as `i32`, `u32` and `f32`. `K` is read at the type of the `let`.
6. Nested `select`, `?:` inside `select`, parentheses and a leading minus in an arm.
7. A float-written arm, an arm with a written type, a conversion in an arm, a call in an arm: each is no integer-written value, and each keeps today's result.
8. A module variable, a static field and a class field with a select initializer, each with an integer use.
9. A list initializer with select elements.
10. Source order does not matter (the compiler solves all values of the module together): the same program with the use before and after the declaration.
11. The emit and the oracle: the value of `a` for `c` true and false on the CPU oracle, the WGSL under Tint and the WebGL2 tier (Rule 13.3, the compile gate).
12. An existing test that pins the old behaviour of a select initializer, if one exists, moves with its owner's text. The implementer searches `src/compiler/ts/int-lit-conditional.test.ts` and the tests that match `select(0` first.

## Open questions

1. Scope of the extension. Recommendation: every initializer that Rule 5.1 lists for a literal (function-local, module variable, static field, class field, list element). Reason: one rule, no spelling that works in one place only. Risk: a gate that reads the old predicate is missed. Undoable: yes.
2. The function result. Recommendation: include `return select(0, 1, c)` of a function with no written result type, so that the callers decide it as they decide `return 0` (Rule 8.19). Reason: it is the same gap (Measured). Risk: Rule 8.19 is read only through one probe in this draft. If the owner prefers, it is a second proposal. Undoable: yes.
3. A `/` over a select value such as `select(1, 2, c) / 2` read where a position states `i32`. Recommendation: the refusal of a `/` over integer-by-inference operands, with no new tree rule. Reason: no new sentence. Risk: a quotient that is no integer is refused later than for `(1 | 2) / 2`. Undoable: yes.
4. Arms that are an unannotated `let` of this kind (`select(a0, 1, c)`). Recommendation: include them, as Rule 5.1 includes "another such value". Reason: source order must not decide. Risk: none beyond question 1. Undoable: yes.

## Draft impact estimate

Known: one shared predicate, three or four call sites, the Rule 5.1 text, two surface paragraphs, the tests above. The work is in the compiler front end only. No backend, no IR change and no baked golden is expected to change (see "Effect on existing programs"). Bundle size: one small predicate. The effect on a budget of `scripts/bundle-budget.json` is not measured. OD-18 and the bundle-budget rule of `CLAUDE.md` govern a rise.

Unknown: the number of call sites that gate the module variable, the static field and the class field. The drafter read `candidate` only. The implementer lists the rest with `trace_path`. Unknown: the number of downstream programs with the form. A downstream search is owed.

Decisions to resolve before acceptance: the open questions of the pull request that holds this draft (scope of the extension, the function result, the quotient refusal).

### Independent review record

None yet. Before the owner decides, an agent or a person that did not write this proposal reviews it against `README.md` (Independent review). The reviewer, the date, the revision, each finding and the author's answer go here.

### Approval and plan record

This record does not yet apply; acceptance will require the evidence in `changes/TEMPLATE.md` (Approval and plan record).

### Configuration and validation record

This record does not yet apply; delivery will require the evidence in `changes/TEMPLATE.md` (Configuration and validation record). Nothing was implemented. The "Measured" rows are the only results of this draft, and they came from a scratch script outside the repository.

## What it owes downstream

- typeshade.github.io: the language reference text for literal typing lists the initializers that take a type from their uses. It gains `select` and `?:`. Any guide snippet that writes `i32(0)` or an annotation only to type such a value may be simplified. Not searched.
- vscode-typeshade: `plugins/typeshade/skills/typeshade/references/language.md` has bullets on literal typing. They gain the same sentence. Not searched.
- Other downstream repositories (`radiance`, `typenn`, `typecv`, `typeaudio`): an optional cleanup of casts written only for this case. Not searched. Record the change in each `compiler-changes.md` when its pin moves.
- All of these obligations are pending. None is delivered by this draft.
