---
id: '0189'
title: An unannotated `let` or `const` initialized by a `select` or a conditional of integer-written values takes its type from its uses, as one initialized by a literal does
status: implemented
rules:
  - '5.1'
  - '8.19'
surface:
  - 13
  - 14
  - 18
  - 24
  - 26
exports: []
exports-removed: []
codes: []
examples: []
names: []
downstream:
  - repo: typeshade.github.io
    what: The language reference text that lists which initializers take their type from their uses. Searched on 2026-12-15 (Amendment A1): `src/i18n/en.ts` line 3474 gains the form.
  - repo: vscode-typeshade
    what: The skill's references/language.md bullets on literal typing gain the `select` and `?:` initializers. Searched on 2026-12-15 (Amendment A1): `references/language.md` lines 200 to 211 gain the form.
  - repo: radiance
    what: An optional cleanup of casts written only for this case, and a line in `compiler-changes.md` when its pin moves. Searched on 2026-12-15 (Amendment A1): no cast to clean up.
  - repo: typenn
    what: An optional cleanup of casts written only for this case, and a line in `compiler-changes.md` when its pin moves. Searched on 2026-12-15 (Amendment A1): no cast to clean up.
  - repo: typecv
    what: An optional cleanup of casts written only for this case, and a line in `compiler-changes.md` when its pin moves. Searched on 2026-12-15 (Amendment A1): no cast to clean up.
  - repo: typeaudio
    what: An optional cleanup of casts written only for this case, and a line in `compiler-changes.md` when its pin moves. Searched on 2026-12-15 (Amendment A1): no cast to clean up.
---

<!-- doc-refs: skip-file — a proposal names members and files that it will add -->

**Document control**

| Field                         | Record                                                                                                                                                                                                                                                                                                                                     |
| ----------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Identity and status           | Change proposal `0189`, `status: implemented`. The front matter is the identity and lifecycle authority.                                                                                                                                                                                                                                   |
| Date and attribution          | Written 2026-12-14 by a Claude Code session that the orchestrating session started. The owner approved drafting it on 2026-12-14 ("네"). A user of the compiler reported the case (`select(0, 1, cond)` is `f32`). This row is attribution, not approval.                                                                                  |
| Applicability / Effectivity   | `src/compiler/ts/local-numeric-inference.ts` (`candidate`), `src/compiler/ts/integer-literal-tree.ts`, `src/compiler/ts/use-inference.ts`, `src/compiler/ts/abstract-const.ts`, the editor hover of an inferred `let`, Rule 5.1, surface §13 and §24. Targets: all three backends and the language service. No release is assigned (OD-6). |
| Review baseline               | `origin/main` at `5087433a4c661fe7d9ddce3f132da6fae38ffb6f`. Every "Measured" line below was run on that commit on 2026-12-14.                                                                                                                                                                                                             |
| Review and revision authority | Pull request #2281. Git records revisions. PR review and merge records establish decisions. This document does not name the hash of the commit that will contain it. One independent review ran on 2026-12-14 (record below).                                                                                                              |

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

The same gap holds for the result of a function with no written result type: `function g(c: boolean) { return select(0, 1, c); }` read as `const i: i32 = g(c)` gives TS8003, and `return 0;` in its place compiles (Measured). `function g(c: boolean) { let a = select(0, 1, c); return a; }` gives the same TS8003 (Measured by the independent review).

Other initializers of Rule 5.1 (Measured by the independent review, both halves agree in each row):

| Source                                                        | Today                                                                             |
| ------------------------------------------------------------- | --------------------------------------------------------------------------------- |
| `const xs = [select(0, 1, c), 2]; return xs[0] + n;`          | TS8002: element 0 is `f32` and element 1 is an integer-written number             |
| `let m = select(0, 1, true)` at module scope                  | TS8033: `"m" needs a constant initializer …; "select(0, 1, true)" is not one`     |
| `let m = true ? 0 : 1` at module scope                        | TS8033, the same sentence                                                         |
| `class S { static v = select(0, 1, true); }`, written by code | TS8033: `"S.v" needs a constant initializer …`                                    |
| `class S { v = select(0, 1, true); }`                         | TS8010: `Field "v" on "S" needs a type, which "select(0, 1, true)" does not name` |
| `for (let i = select(0, 1, c); i < 10; i++) { … xs[i] … }`    | compiles: Rule 7.5 already reads the start as an integer and the counter is `i32` |

The module variable, the static field and the class field are refused by TS8033 and TS8010 before Rule 5.1 is read. A change of Rule 5.1 alone does not make them compile (independent review, finding R2).

### After (Proposal)

The first sentence of Rule 5.1 names the initializers that take their type from their uses. The proposal adds one kind to that list, an _integer-written value_:

> An _integer-written value_ is an integer-written literal, a constant of no fixed type that is one, an unannotated `let` or `const` that is itself such a value (the "another such value" of this rule), `+`, `-`, `*` and `/` over integer-written values, or a call of `select` or a conditional `?:` whose two arms are integer-written values. The condition is no part of it. An arm that has a written type, a float-written arm, or an arm that is any other expression makes the whole expression no integer-written value.

The sentence of Rule 5.1 on the function-local `let` and `const`, and its sentence on a list initializer, say "integer-written values" where they say "integer-written literals and `+`, `-`, `*` and `/` over them" (or "such a literal … or `+`, `-`, `*` and `/` over those"). That covers the function-local `let` and `const` and the elements of a list initializer. With the function-result sentence of Rule 8.19 (question 2), it covers the result of a function that writes no result type.

The words of Rule 5.1 on the module variable, the static field that code writes and the class field do not change. A `select` or `?:` initializer of those stays refused by TS8033 and TS8010, as today (the owner's decision on finding R2, option (a); "Follow-up").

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

A `/` whose operands are all integers by inference is refused (Rule 5.1, OD-7 sentence 3). A select value is such an operand once its uses make it an integer. So `let a = select(4, 8, c); const i: i32 = a / 2;` is refused with the same refusal sentence as `let a = 8; const i: i32 = a / 2;`, and its edit names its own initializer (`let a: i32 = select(4, 8, c)` where the literal form names `let a: i32 = 8`). The proposal adds no refusal sentence and no code. Where no use makes `a` an integer, `a / 2` is an `f32` division, as it is today.

The tree refusal for a `/` over "a tree of written integers whose quotient is no integer" (`(1 | 2) / 2`) is about bit operators over literals. `select` and `?:` are not bit operators. The proposal does not extend that refusal to them. A `select(1, 2, c) / 2` written directly in a position that states `i32` is not an initializer of this rule, so the change leaves it: today it is TS8003 (`cannot let/const i i32 and f32`), as `(1 + 2) / 2` in the same position is (Measured by the independent review). Question 3 records the decision.

### Constants of no fixed type

Rule 5.1 already carries the origin of a constant of no fixed type "through every expression and binding: … a builtin (`Math.*` and `select` included) … a conditional … a `let`". The origin is carried today, but the `let` that holds it is typed `f32` before any use is read (Measured: the `K` row above). After the change the `let` is an integer-written value and takes its type from its uses. The read of `K` inside the `select` takes the type of the `let`, as a read of `K` does inside `let a = K`. The rule on the origin does not change.

### Excluded

- A `select` or `?:` in a position that states a type (`const a: i32 = select(0, 1, c)`). It compiles today.
- A conversion in an arm (`select(i32(0), 1, c)`), which states a type.
- An arm that is a call, a member read, a parameter or a typed variable. Such an arm has a type, or it has none that the compiler can read without the call. The expression takes the arm's type, as today.
- A `select` or `?:` written directly in a position that states a type, under a `/` (`const i: i32 = select(1, 2, c) / 2`). It stays as `(1 + 2) / 2` in the same position (question 3).

The function result of `return select(0, 1, c)` is included (question 2): Rule 8.19 reads it as it reads `return 0`.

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

- `rules: 5.1, 8.19`. The first sentence and the array sentence of Rule 5.1 gain "integer-written value" as the name of an initializer. The new definition is above. After the edit of `docs/language-design.md`, `bun run reqs:sync` and `python scripts/doorstop-check.py -C` run, and a person or an agent that read the item runs `doorstop review RULE-0501` (`reqs/README.md`). The function-result sentence of Rule 8.19 ("is an integer-written number, or a value whose type its uses decide (Rule 5.1)") says "is an integer-written value (Rule 5.1), or a value whose type its uses decide" (question 2), and `doorstop review` runs for its item too. No other rule text changes. Rule 12.7 is a constraint, not an edit: the two halves must give the same type (below).
- `surface: 13`. §13 (the paragraph "A local integer literal can take its type from declared uses") says what initializers take a type from their uses. It gains the `select` and `?:` form, for a local and a list element, and one example. §24 (module variables) does not change: a module variable keeps its refusal (finding R2, option (a)).
- `exports`, `exports-removed`, `codes`, `examples`, `names`: none. No example of `examples/*.shade.ts` changes. If one of them writes an annotation or a cast only to avoid this case, it may be simplified, but it need not be.
- Implementation. Fact: `candidate` of `local-numeric-inference.ts` is the gate for the function-local `let` or `const`. The list initializer and the function result (Rule 8.19) have their own gates. The extension is one shared predicate (`isIntegerWrittenValue`) that `integer-literal-tree.ts` exports and that these gates call. The gates of the module variable, the static field and the class field keep the old predicate: TS8033 and TS8010 stand in front of them. The compiler and the editor already share the use-inference tables, so the hover follows the type without a second edit. The implementer confirms that with the tests below. A reader of `abstract-const.ts` finds the origin carried through `select` at lines near 617 and 3135 and through a conditional. The extension reuses those paths and adds none.
- Before the implementation starts, the implementer runs `trace_path` on `candidate` and on `isIntegerLiteralNode` to list each caller. The front end, the three backends and the CPU oracle share the IR, and a caller that reads the old answer is where drift starts.

### Effect on existing programs

Claim (Inference, to be checked by the gates): no program that compiles today changes type. The independent review looked for a counter-example and found none (finding R5): each use of the Rule 5.1 list that it measured refuses an `f32` today (a vector or `array<u32, N>` constructor, a `textureLoad` level, a `switch` selector, a bitwise operand, an index, `max` and a comparison beside a typed `i32`, an assignment to a typed field), a `mat2x2f` argument is a float use, a conversion `u32(a)` decides nothing for a literal either, and an untyped generic (`id(a) + n`) is refused for a literal and a select alike. A function whose result its callers will decide (Rule 8.19) and whose calls are only float uses (`y * g(c) + g(c) / 2`) compiles today and stays `f32`; an exported function keeps the `f32` the host reads. A program with a `select` or `?:` initializer is `f32` today. It compiles today only when no use asks an integer, because an integer use is refused (the Measured rows). After the change, no use that asks an integer exists in such a program, so the value stays `f32`. A program that was refused moves from refused to compiled, or, where an integer use stands beside a float use, stays refused with the Rule 5.1 sentence for that pair.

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
8. The result of a function that writes no result type and returns `select(0, 1, c)`, or a `let` initialized by one: a call that asks `i32`, a call that asks `f32` (a copy, Amendment A5 of change 0134), an exported function (the `f32` the host reads), and a `/` over a call that some call makes an integer (refused). A module variable, a static field and a class field with a `select` initializer: still refused with TS8033 and TS8010, with today's text.
9. A list initializer with select elements.
10. Source order does not matter (the compiler solves all values of the module together): the same program with the use before and after the declaration.
11. The emit and the oracle: the value of `a` for `c` true and false on the CPU oracle, the WGSL under Tint and the WebGL2 tier (Rule 13.3, the compile gate).
12. An existing test that pins the old behaviour of a select initializer, if one exists, moves with its owner's text. The implementer searches `src/compiler/ts/int-lit-conditional.test.ts` and the tests that match `select(0` first.

## Open questions

1. Scope of the extension. Recommendation (as drafted): every initializer that Rule 5.1 lists for a literal (function-local, module variable, static field, class field, list element). Reason: one rule, no spelling that works in one place only. Risk: a gate that reads the old predicate is missed. Undoable: yes.
2. The function result. Recommendation: include `return select(0, 1, c)` of a function with no written result type, so that the callers decide it as they decide `return 0` (Rule 8.19). Reason: it is the same gap (Measured). Risk: Rule 8.19 is read only through one probe in this draft. If the owner prefers, it is a second proposal. Undoable: yes.
3. A `/` over a select value such as `select(1, 2, c) / 2` read where a position states `i32`. Recommendation: the refusal of a `/` over integer-by-inference operands, with no new tree rule. Reason: no new sentence. Risk: a quotient that is no integer is refused later than for `(1 | 2) / 2`. Undoable: yes.
4. Arms that are an unannotated `let` of this kind (`select(a0, 1, c)`). Recommendation: include them, as Rule 5.1 includes "another such value". Reason: source order must not decide. Risk: none beyond question 1. Undoable: yes.

### Owner's decision

The owner answered all four questions on 2026-12-14 with the recommended options, in the words "추천대로 진행해주세요" (English: "proceed as recommended"). The owner gave them in the orchestrating session's conversation.

1. **Decision (2026-12-14):** the owner first accepted every initializer Rule 5.1 lists. The independent review then found that TS8033 and TS8010 refuse the module variable, the static field and the class field before Rule 5.1 is read (finding R2). The owner answered R2 on 2026-12-14 in the words "추천대로 0189 범위 줄여서 진행해주세요" (English: "as recommended, narrow the scope of 0189 and proceed"), option (a). The extension covers the function-local `let` and `const`, the list element and the unannotated function result (question 2). The module variable, the static field and the class field stay refused by TS8033 and TS8010, and their gap is a follow-up ("Follow-up").
2. **Decision (2026-12-14):** the unannotated function result `return select(0, 1, c)` is included. Its callers decide it, as Rule 8.19 decides `return 0`. Rule 8.19's sentence changes with Rule 5.1 (finding R1).
3. **Decision (2026-12-14):** a `/` over such a value uses the existing refusal of a `/` whose operands are integers by inference. No new tree rule and no new sentence. A `select` under a `/` written directly in a typed position is unchanged (finding R3).
4. **Decision (2026-12-14):** arms that are another such `let` are included.

## Draft impact estimate

Known: one shared predicate, three or four call sites, the Rule 5.1 text, two surface paragraphs, the tests above. The work is in the compiler front end only. No backend, no IR change and no baked golden is expected to change (see "Effect on existing programs"). Bundle size: one small predicate. The effect on a budget of `scripts/bundle-budget.json` is not measured. OD-18 and the bundle-budget rule of `CLAUDE.md` govern a rise.

Unknown: the number of call sites that gate the list initializer and the function result. The drafter read `candidate` only. The implementer lists the rest with `trace_path`. Unknown: the number of downstream programs with the form. A downstream search is owed.

Decisions to resolve before acceptance: none. The four questions are answered, and finding R2 is closed by the owner's choice of option (a) (Owner's decision).

### Independent review record

Reviewer: a Claude Code agent (Opus) that did not write this proposal, 2026-12-14, on revision `eca83796e` of `claude/proposal-0189-select-inference`, with the tree at `origin/main` `5087433a4`. Measurements: a scratch script outside the repository that calls `bothHalves` of `src/testing/both-halves.ts`. In every measured row the compiler and the editor gave the same diagnostics.

The five questions of `changes/README.md` (Independent review):

- What an author learns. Nothing new. One exception goes: `select(0, 1, c)` and `c ? 0 : 1` no longer differ from `0`. The boundary that stays is the boundary of the literal: an arm with a written type, a call or a member decides the type. After finding R2, a module variable, static field or class field initialized by a `select` is still refused, by another rule.
- Can the compiler do it. Yes, and the proposal is that work. Rule 7.5 already reads `select(0, 1, c)` as an integer start of a `for` counter (Measured), so the compiler reads the form as an integer in one place and as an `f32` in another today.
- Conflicts. With Rule 8.19 (finding R1, fixed), with Rule 6.5, Rule 8.13 and Rule 8.14 through TS8033 and TS8010 (finding R2, open). OD-7 holds: the `f32` choice stays where no use decides. OD-12 reads the TS8033 and TS8010 refusals of a `select` initializer as gaps, which is why R2 goes to the owner and is not narrowed by the reviewer. No name is added (`docs/language-design.md` §2.1, §9): "integer-written value" is a term of the rule text, not a name an author writes.
- Example. The "Before" and "After" tables hold it.
- What it removes. The annotation or the conversion written only to make such a value an integer, and the TS8003 refusals of the "Before" table.

Findings:

- **R1 (should-fix).** Question 2 includes the function result, but the front matter listed only Rule 5.1, and Rule 8.19 (`docs/language-design.md:1066`) names "an integer-written number, or a value whose type its uses decide (Rule 5.1)". `return select(0, 1, c)` is neither under the drafted text. Answer: fixed. `rules` lists `8.19`, and "What it touches" names the sentence and its new words. `function g(c) { let a = select(0, 1, c); return a; }` reaches Rule 8.19 through "a value whose type its uses decide" once `a` is one; it is added to "Before". Such a function then takes copies per result type (Amendment A5 of change 0134) and counts toward the 16 lowerings, as a literal function does; tests owed 8 and 10 cover it with a call that asks `i32` and one that asks `f32`.
- **R2 (blocking for question 1, closed).** The module variable and the static field written by code are refused by TS8033 (`"m" needs a constant initializer …`, Rule 6.5, `TS8033 MODULE_VAR`), and the class field by TS8010 (Rule 8.14, `docs/language-design.md:992`), before Rule 5.1 is read (Measured, the table under "Before"). The drafted change of Rule 5.1 makes none of them compile, so the accepted reason of question 1, "no spelling that works in one place only", does not hold for them. Delivering them changes the initializer set of Rule 6.5 and the field sentence of Rule 8.14, which this proposal does not declare. Answer: open — it needs the owner, because the owner accepted question 1 on the drafted premise. Options: (a, recommended) this proposal changes Rule 5.1 and Rule 8.19 only; the TS8033 and TS8010 refusals of a `select` or `?:` initializer are recorded as OD-12 gaps and get their own proposal (one change per record); (b) widen this proposal to Rules 6.5, 8.13 and 8.14 before acceptance. Undoable: yes, both. Closed: option (a), owner 2026-12-14 ("추천대로 0189 범위 줄여서 진행해주세요"). The words of Rule 5.1 on those three initializers do not change, so the rule does not promise that they compile. Surface §24 left the front matter. The gap is under "Follow-up".
- **R3 (should-fix).** Question 3 asked about `select(1, 2, c) / 2` in a position that states `i32`, but "Excluded" excludes a `select` in such a position, so the recommended answer named a refusal that cannot fire there. Measured: it is TS8003 today, as `(1 + 2) / 2` is, while `(1 | 2) / 2` compiles to 1. Answer: fixed. "The `/` refusals" and "Excluded" say that this form is unchanged, and the owner's answer applies to a `/` over a `let` or other initializer of this rule.
- **R4 (nit).** The drafted gap analysis did not say that Rule 7.5 already reads a `select` start as an integer (Measured: `i * y` in the body is `cannot * i32 and f32`, `xs[i]` compiles). Answer: fixed, a row of "Before". It is not touched by the change.
- **R5 (should-fix).** "Effect on existing programs" claimed no compiling program changes type, with no attempt at a counter-example. The reviewer tried each use of the Rule 5.1 list it could write, an untyped generic, a select result through Rule 8.19 with only float uses, and an exported function. None compiles today and changes type after the change. Answer: fixed, the attempts are listed there. The claim stays an Inference: tests owed 2 and the golden run are the check.
- **R6 (nit).** "The `/` refusals" said the select form gets "the same refusal, text and edit" as `let a = 8`. The measured literal edit is `Write "let a: i32 = 8" for the integer division.`, which names the initializer. Answer: fixed, the edit names its own initializer.

### Approval and plan record

- Decision. On 2026-12-14 the owner answered Questions 1 to 4 with the recommended options, in the words "추천대로 진행해주세요", and answered finding R2 with option (a), in the words "추천대로 0189 범위 줄여서 진행해주세요". "Owner's decision" records each one.
- PR evidence. Pull request #2281, branch `claude/proposal-0189-select-inference`. Merging it with `status: accepted` is the agreement (`changes/README.md`, Accepted). Git records the approved revision. This document does not name its own commit hash.
- Scope. This document as merged. The impact declarations in the front matter are final: Rules 5.1 and 8.19, surface §13, no export, no code, no example, no name.
- Independent review. One review ran (above). No finding is open.
- Validation required. The tests in "Tests owed", in both halves, the gates of `AGENTS.md#tests` that the change reaches, `bun run docs:impact`, `bun run docs:refs`, `bun run reqs:sync` and `python scripts/doorstop-check.py -C`.
- Resources. Not estimated. See "Draft impact estimate".

### Follow-up

The `select` or `?:` initializer of a module variable, of a static field that code writes and of a class field is refused today: TS8033 (`"m" needs a constant initializer …`, Rule 6.5 and Rule 8.13) and TS8010 (`Field "v" on "S" needs a type …`, Rule 8.14). TypeScript accepts these forms, so OD-12 reads each refusal as a gap. It is out of this proposal by the owner's decision on finding R2, and it is its own future proposal, which changes Rules 6.5, 8.13 and 8.14.

It is recorded here, not in `docs/gap-register.md`. A row of that register needs a probe in `src/testing/gap-register-probes.ts` and an entry in `scripts/gap-register-baseline.json`, which `src/gap-register-ratchet.test.ts` checks. That is a change of code and a test, not a record. The follow-up proposal, or the pull request that adds the register row with its probe, carries it.

### Amendment A1. The surface text names the `select` form, and the downstream searches (2026-12-15)

Status stays `implemented`. This amendment closes deviation 1 and records the downstream searches that "Effect on existing programs" (step 3) and "What it owes downstream" owed. It adds no decision and changes no rule. Where this amendment and an older passage disagree, this amendment holds. Date: 2026-12-15. Author: a Claude Code child session of the orchestrating session, which the owner approved on 2026-12-15 ("네"). Baseline: `origin/main` at `2b2430d`. No PR number is recorded in this text; Git and the PR record it.

1. **The declared surface widens** (deviation 1). The front matter `surface` lists 13, 14, 18, 24 and 26. The approved text says that the function-local `let` or `const`, the list element and the unannotated function result take the form (Rule 5.1, Rule 8.19), and that the module variable, the static field and the class field stay refused. The surface document says the same in each section, in the pull request that follows this one (a pull request may not reach past the proposal on its base):
   - §14, the sentence on the result of a function with no return type: `return select(0, 1, c)` and `return c ? 0 : 1` are a written integer there.
   - §18, the list of integer-written numbers: an element that is a `select` or a `?:` of written numbers is one. Beside a float element it is refused as `[1, 2.5]` is. At module scope the list stays refused.
   - §24, the module variable: `let n = select(0, 1, true)` stays `TS8033`.
   - §26, a field's type from its initializer: a class field with such an initializer stays `TS8010`, and a static field stays `TS8033`.
2. **No behaviour changes.** Each new sentence states what the delivered code does. Each of the four statements is pinned by a test that exists on `origin/main` at `2b2430d`: §14 by `select-result-inference.test.ts`, §18 by "a list at module scope" and "a list of a select or a conditional beside a float", and §24 and §26 by "where it stays refused", all of `select-initializer-inference.test.ts`.
3. **Downstream searches.** Method: a shallow clone of each repository on 2026-12-15 and a search of every file for an unannotated `let` or `const` that a `select(` or a `?:` of written numbers initializes. Results, by repository and commit:
   - `typeshade.github.io` at `bca2134`. No program has the form. The hits are host TypeScript (`cond ? 1 : 0`), not shader source. The reference text owes a change: `src/i18n/en.ts` line 3474 ("An integer-written local initializer can take the `i32` or `u32` …") lists the initializers. It gains the `select` and `?:` form. Open. The downstream pull request carries it.
   - `vscode-typeshade` at `db3f417`. No program has the form. The skill owes a change: `plugins/typeshade/skills/typeshade/references/language.md` lines 200 to 211 (the bullets on literal typing) gain the same sentence. Open.
   - `typenn` at `794aa46`. Every `select` over written numbers in a `.shade.ts` file has a typed arm or a typed position (`dataset.shade.ts` lines 60 and 96: `select(0, sample - first, inShard)`, the arm `sample - first` has a type), so the type does not change. No cast written only for this case.
   - `typecv` at `bf9f37e`. Every such `select` or `?:` sits in a position that states a type (`const k: u32 = select(0, gid.x, active)`, `const step: i32 = c < 4 ? 1 : 5`). Nothing changes. No cast to clean up.
   - `typeaudio` at `714ecbf`. The one hit, `select(-1, 1, …)` in `src/graph/compiler/emitGraphSource.ts` line 33, is an assignment inside generated source, not an initializer. Nothing changes.
   - `radiance` at `a17fd62`. No shader source has the form. The hits are host TypeScript.
   - Limit: the search reads source text. It does not compile each program. The statement "no program changes type" stays an Inference for programs that the text search cannot see. Each repository's own pin pull request compiles them.
4. **Open after this amendment.** The two downstream text changes above (site and skill). A line in each `compiler-changes.md` when its pin moves. The compile gate (Tint, WebGL2) and the user journeys, which did not run in a container with no GPU.

Verification of this amendment: `bun scripts/changes.ts --base origin/main`, `bun run docs:refs`, `bun run docs:impact`, `bun run reqs:sync`, `python scripts/doorstop-check.py -C -e -F`, `bun run format:check`. The results are in the pull request.

### Configuration and validation record

Implementation: branch `claude/0189-select-initializer-inference`, on `main` at `47d7a8bb8`. Commits of the pull request, in order: `87b1b496f` (the predicate, the gates, the tests, Rules 5.1 and 8.19, surface §13 and the reqs files; implementation), `27afaece0` (this record: status `implemented` and the validation; record), `8f7ab9ef1` (merge of `origin/main` at `1e999b0a`; merge), `a365f3a87` (the const layer row and the merge named in this record; implementation of `intArg` and record), `643ec2ce2` (the review fixes: the retarget at a `return`, at an arrow body and at a list element, the minus over a group, the chain sentence, the module `let` arm; implementation), `a193b174a` (merge of `origin/main` at `d383e13e4`, the reqs hashes, and the word "function-local" in surface §13; merge) and the record commit that holds this text and is the head of the pull request (record). Tool versions: bun 1.4.4, vitest 5.0.5, doorstop 3.2. Date of every check below: 2026-12-15, unless a row says otherwise. The implementing agent was a Claude Code sub-agent; the orchestrating session opens the pull request. A check named "at `87b1b496f`" ran before the later commits and is superseded by the rows of "Results at the review-fix commit".

Scope delivered, by the plan of "What it touches":

| Item | Delivered                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| ---- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1    | `isIntegerWrittenValue` and `isIntegerSelection` of `src/compiler/ts/integer-literal-tree.ts`. An arm may be a literal, a constant of no fixed type, an unannotated `let` or `const` that is itself such a value (found by its declaration, so source order does not matter), arithmetic over those, or a nested `select` or `?:`. `isIntegerSelection` adds that the tree holds a `select` or a `?:`.                                    |
| 2    | The gates call it: `writtenIntegerTree` and `writtenIntegerSelection` of `src/compiler/ts/lower/written-type.ts` (the function-local `let`, the `const` that holds a selection, and the function-result gate of `statement.ts`), `candidate` of `src/compiler/ts/local-numeric-inference.ts`, the list gate of `lower/expression-array/untyped-list.ts` and the arrow-function body gate of `lower/function/arrow-values.ts` (Rule 8.19). |
| 3    | The module variable, the static field and the class field keep the old predicate: TS8033 and TS8010 stand with today's text.                                                                                                                                                                                                                                                                                                              |
| 4    | `docs/language-design.md` Rule 5.1 (the definition of an integer-written value, the `let` and `const` sentence, the list sentence, "Enforced by") and Rule 8.19. `docs/use-typeshade-surface.md` §13 (one paragraph and one example).                                                                                                                                                                                                     |

Results of "Tests owed":

| #   | Item                                                                                                  | Where                                                                                                                                                                    | Result                                   |
| --- | ----------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ---------------------------------------- |
| 1   | Each row of the "After" table, in both halves                                                         | `select-initializer-inference.test.ts`: "takes its type from its uses", "the arms", "a constant of no fixed type", "is no integer-written value where an arm is not one" | Pass                                     |
| 2   | Each use of the Rule 5.1 list, a select and a conditional against a literal                           | the same file, "every place a number reaches": 20 uses, each with the literal, the `select` and the `?:` initializer, asserting one hover type                           | Pass                                     |
| 3   | `u32` against `i32`, an integer use beside a float use                                                | "the refusals a literal gets": the diagnostics of the select and of the conditional equal the literal's                                                                  | Pass                                     |
| 4   | A `/` over a select that its uses make an integer                                                     | "the refusals a literal gets": `bothRefuse` with the sentence and the edit `let a: i32 = select(4, 8, c)`; where no use decides, an `f32` division on the CPU oracle     | Pass                                     |
| 5   | A constant of no fixed type as an arm                                                                 | "a constant of no fixed type as an arm": `K` in the file and in an imported file, as `i32`, `u32` and `f32`                                                              | Pass                                     |
| 6   | Nested forms, parentheses, a leading minus                                                            | "the arms"                                                                                                                                                               | Pass                                     |
| 7   | A float-written arm, a typed arm, a conversion, a call                                                | "is no integer-written value where an arm is not one"                                                                                                                    | Pass                                     |
| 8   | The result of a function, its copies, the export, the `/`; module variable, static field, class field | `select-result-inference.test.ts` (Rule 8.19), and "where it stays refused" in the first file                                                                            | Pass                                     |
| 9   | A list with select elements                                                                           | "a list of select elements", "a list at module scope" (still refused)                                                                                                    | Pass                                     |
| 10  | Source order                                                                                          | a use before the deciding use (`let`), and the order of the functions (Rule 8.19)                                                                                        | Pass                                     |
| 11  | The emit and the oracle                                                                               | the WGSL and GLSL text of the declared type and the value for `c` true and false on `result.eval`, `compileModule` and `compileModuleJs`. Tint and WebGL2: not run       | Pass, except the gate, which did not run |
| 12  | An existing test that pins the old behaviour                                                          | none found: the whole of `src/compiler/ts` passes without an edit of an existing test                                                                                    | Pass                                     |

The array layer of a texture builtin (issue #2293, the row `const layer = select(0, 1, far)` then `layer`) is tested in `select-initializer-inference.test.ts`, "an array layer of a texture builtin", in both halves with the hover.

Results of the checks:

| #   | Check                                                                                                                                | Result                                                                                                                                                                                                                                                                       |
| --- | ------------------------------------------------------------------------------------------------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1   | `bunx vitest run src/compiler/ts --maxWorkers=2`, then `bunx vitest run src/language-service --maxWorkers=2`, at `87b1b496f`         | 587 of 587 files (11,439 tests) pass, and 109 of 109 files (2,030 tests) pass. An earlier run on a loaded machine timed out `issue-1261-differential.test.ts` and `host-draw.test.ts` and lost a worker to memory; both pass alone.                                          |
| 2   | `bunx vitest run examples --exclude examples/mnist-training.test.ts --maxWorkers=2`, `emit-goldens.test.ts` included, at `87b1b496f` | 31 files, 1,906 tests pass. No golden moved.                                                                                                                                                                                                                                 |
| 3   | `bunx tsc -p .`, `bunx tsc -p tsconfig.tests.json`, `bun run format:check`, `bun run lint`                                           | Pass.                                                                                                                                                                                                                                                                        |
| 4   | `bunx vitest run scripts/*policy*.test.ts src/*policy*.test.ts scripts/code-shape src/both-halves-policy.test.ts src/reqs.test.ts`   | Pass (file-size, comment, layer, both-halves, reqs).                                                                                                                                                                                                                         |
| 5   | `bun scripts/bundle-boundary.ts`                                                                                                     | Exit 0. No budget of `scripts/bundle-budget.json` changes. The compiler is no part of the measured bundles.                                                                                                                                                                  |
| 6   | `bun scripts/changes.ts --base origin/main`, `bun run docs:refs`, `bun run docs:impact`                                              | Pass. `docs:refs`: 0 dead references. `docs:impact`: no must-fix item. The review list holds earlier proposals and directory-map rows; each still holds.                                                                                                                     |
| 7   | `bun run reqs:sync`, `python scripts/doorstop-check.py -C -e -F`                                                                     | Pass. `doorstop review` ran for RULE-0501 and RULE-0819. `doorstop clear` ran for SURF-003, SURF-013, SURF-014, SURF-016, SURF-018, SURF-024, SURF-026, SURF-063 and SURF-076. The agent read the two rules, the new tests and the sentences of each section that cite them. |
| 8   | The compile gate (Tint, WebGL2) and the user journeys on the packed tarball                                                          | Not run. This container has no GPU.                                                                                                                                                                                                                                          |

Measured effect on existing programs ("Effect on existing programs", kind 1): no golden, no example and no existing test changed. The diagnostic text of a refusal that moves (kind 2): a `select` or `?:` initializer of an integer use beside a float use now gets the sentence a literal gets; the texts are pinned in `select-initializer-inference.test.ts`.

Deviations, each with its disposition:

1. Surface §14 (the sentence on the result of a function: "a written integer (`return 1`) or a value no use has decided"), §18 (the list sentence), §24 and §26 did not name the `select` and `?:` form. The proposal declared surface §13 only, and `scripts/changes.ts` stops a commit that edits §14 or §18. Disposition: closed by Amendment A1 (2026-12-15), which widens `surface` to 13, 14, 18, 24 and 26 and adds the words.
2. `src/compiler/ts/retarget-integer-selection.ts` is a file that the plan does not list. Without it, `let a = select(0, 1, c) + 1` (a row of the "After" table) did not compile, because the arms of a select, and the arithmetic around one, are not retyped to the type that a position states. The file acts at a declaration (`declaration-kind.ts`), at a `return` and at the body of an arrow function whose result type is decided (`lower/statement.ts`, `lower/function/arrow-values.ts`) and at a list element (`lower/expression-array/element.ts`). It reads a `select`, `+`, `-`, `*` and a unary minus over integer-written values, as the predicate does. It also lets `const a: i32 = select(1 + 2, 3, c)` and `const a: i32 = select(0, 1, c) + 1` compile, which were refused before (issue #2206 names the arithmetic arm). Disposition: closed. This is no change of the approved text. It is the first sentence of Rule 5.1 ("an integer-written literal must take the integer type the position around it declares") applied to a position that states a type, and it needs no proposal (`Change: none, Rule 5.1` kind, OD-14 change 2). The text of Rule 5.1 and Rule 8.19 already says that these forms compile, so the earlier wording "not done at a return" is withdrawn.
3. `intArg` of `lower/expression-call/args.ts` (an integer argument of a texture builtin: the array layer, a mip level) asks an integer of no kind from an inferred `let` or `const`. The plan does not list it; the row `const layer = select(0, 1, far)` needs it. It also lets `let layer = 1` compile, which was refused with TS8041 before. Disposition: closed. This is no change of the approved text. It follows Rule 5.1, "an argument of a builtin beside a typed argument": the layer of a texture builtin is a typed argument, and a literal there takes its type. It needs no proposal (`Change: none, Rule 5.1` kind).
4. `candidate` of `local-numeric-inference.ts` keeps its narrow test for a literal (`isIntegerLiteralNode`) and adds `isIntegerSelection`. It does not take the wider tree of the shared predicate, so a program of literals only keeps its path. Disposition: closed.
5. A `const` takes the inferred path only where its initializer holds a `select` or a `?:`. A `const` of written numbers stays a constant of no fixed type. Disposition: closed.
6. Where an arm is another unannotated `let` or `const`, the arm is found by the declaration of its name, and not by the scope of the lowering; a `let` that code reassigns still counts. Disposition: closed.
7. A `u32` select now wraps at run time. `let a = select(0, 1, c) - 2; const k: u32 = a;` compiles and gives 4294967295 (`c` true) and 4294967294 (`c` false), as WGSL does for a `u32` that goes below zero. The literal form `let a = 1 - 2; const k: u32 = a;` is refused for its range (TS8003, `The value has to fit: -1 is outside u32, which holds 0 to 4294967295 (§13).`), because the compiler sees the value. The compiler cannot see the value of a select, so the range check cannot refuse it. The CPU oracle (`compileModule`, `compileModuleJs`) and `result.eval` agree with WGSL. Disposition: closed. The behaviour follows WGSL and the proposal's "the same type and value as the literal form" reaches the type, not a range check of an unknown value. The test "a u32 select that its arithmetic takes below zero" of `select-initializer-inference.test.ts` pins it.
8. A module list that holds a select element changes its refusal. `const L = [select(0, 1, true), 2];` at module scope was TS8002 (`Module const "L" takes its type from its list, whose elements must share one type: element 0 is f32 and element 1 is an integer-written number. Declare the type: const L: array<f32, 2> = [...].`). It is now TS8003 (`Module const "L" must be constant: a literal, a whole earlier module const, a constructor over those, or arithmetic over those. It may call a math builtin over those, but not a declared function or a derivative, and it cannot read a resource or take a component, field or element.`), because `untyped-list.ts` now reads the element as an integer-written value and the module-const check refuses the `select` call. The list stays refused, as the proposal says ("a list at module scope"). Disposition: closed. Only the sentence moves, and the test pins the new sentence exactly.
9. An arm that names a `let` reads only a function-local `let`. A module-scope `let` as an arm (`let m = 2` at module scope, `let a = select(m, 1, c); const i: i32 = a;`) was typed `i32` by the first delivery and made `m` an `i32` for the module. Rule 5.1 says "an unannotated function-local `let` or `const`". The predicate now refuses a module `let` as an arm, and a module `const` of no fixed type stays allowed. The row keeps the text of `origin/main`: `Type mismatch: cannot let/const i i32 and f32 — no implicit int/float conversion. Cast explicitly: f32(intVal) or i32(floatVal) / u32(floatVal).` Disposition: closed, a defect of the first delivery fixed.
10. An arm that names a function-local `let` that its own use made a `u32` (`let b = 2; const k: u32 = b; let a = select(b, 1, c); const i: i32 = a;`) gave the sentence `"a" is an i32 by its uses, and its value "select(b, 1, c)" is not one.` and the hover `let a: number`. It now gives the sentence of the literal form `let a = b`: `Type mismatch: cannot let/const i i32 and u32 — WGSL has no implicit integer conversion. Cast one side: i32(…) or u32(…), e.g. a + i32(b).` Both are pinned. Disposition: closed, a defect of the first delivery fixed.

11. A list that holds a `select` or a `?:` of integer-written values beside a float is refused. This is a deviation from "Effect on existing programs", which says that no program that compiles today changes. `const ys = [select(0, 1, c), y];` and `const ys = [c ? 0 : 1, 1.5];` (`y` is an `f32`), read as `ys[0] * y`, compile on `origin/main` (hover `const ys: array<f32, 2>`). With this change they are refused with TS8002: `"const ys" takes its type from its list, whose elements must share one type: element 0 is an integer-written number and element 1 is f32. Declare the type: const ys: array<f32, 2> = [...].` The literal form `[0, 1.5]` gets the same refusal on `main`. Before: compiles, `array<f32, 2>`. After: TS8002 with the text above. Disposition: closed, follows the approved text of Rule 5.1 (the list sentence and the new definition of an integer-written value, which now includes a `select` and a `?:`). The test "a list of a select or a conditional beside a float" of `select-initializer-inference.test.ts` pins the text in both halves.
12. A negated group as the arm of a select (`let a = select(-(1 + 2), 3, c); const k: u32 = a;`) gave `"a" is a u32 by its uses, and its value "select(-(1 + 2), 3, c)" is not one. Write the type, ...` and the hover `let a: number`, while `select(-1, 3, c)` gave the Rule 5.4 fit sentence. The lowering does not fold a negated group, so the retarget refused the arm. It now folds the arm (`retypeLeaf` of `retarget-integer-selection.ts`) and gives `The value has to fit: -3 is outside u32, which holds 0 to 4294967295 (§13).` with the hover `let a: u32`. `select(-(-(1 + 2)), 3, c)` (value 3) compiles as a `u32`. Disposition: closed, a defect of the first delivery fixed. The tests "a minus over a group, as the arm of a select that a u32 use decides" pin both texts in both halves.
13. A negative arm of a select that reaches a `u32` through arithmetic, or at a typed array element, gave a backend failure and no editor diagnostic (a Rule 12.7 disagreement) after the fix of deviation 12. `let a = select(-1, 3, c) + 0; const k: u32 = a;` gave TS8015 (`Backend emit failed … [SD0017] … u32 literal -1`) in the compiler and nothing in the editor. On `origin/main` it was TS8003 (a `u32` and an `f32`) in both halves. Disposition: closed, a defect of the delivery fixed. `outOfRangeIntLit` now reads the operands of arithmetic over a select (`out-of-range-arithmetic.ts`), and `typeArrayElement` reports the range of a select element. The forms `select(-1, 3, c) + 0`, `select(-1, 3, c) * 2`, `(c ? -1 : 3) + 0`, a typed `const`, a `return`, and a typed array element give `The value has to fit: -1 is outside u32, which holds 0 to 4294967295 (§13).` in both halves. `select(1, 3, c) - 2` keeps its run-time wrap (deviation 7). The test "a negative arm that reaches a u32 through arithmetic" pins the texts. `doorstop review RULE-0501` ran for the new reference, and `doorstop clear` ran for SURF-013, SURF-018, SURF-024, SURF-026 and SURF-063; the agent read Rule 5.1 and the sentences that cite it.

Other functional checks: `bunx vitest run` over the rest of the tree (every file outside `src/compiler/ts`, `src/language-service` and `examples`) at `87b1b496f`: 1,443 of 1,448 files pass (26,292 tests). The three files that fail, `scripts/affected-tests.test.ts` (5 tests), `scripts/doc-test-selection.test.ts` (4) and `scripts/publish-manifest.test.ts` (2, no `dist/`), also fail on `main` in this container and are no tests of this change. `examples/mnist-training.test.ts` was left out for the same reason.

After the merge of `main` at `1e999b0a` (change for #2293, PR #2300) into the branch (merge commit `8f7ab9ef1`), the checks were run again on the merged tree: `bunx tsc -p .`, `bunx tsc -p tsconfig.tests.json`, lint, format, the policy tests, `src/compiler/ts` in two shards (4,793 and 6,676 tests), `src/language-service` and `examples` (3,936 tests), `bundle-boundary`, `docs:refs`, `docs:impact`, `reqs:sync`, `doorstop-check -C -e -F` and `scripts/changes.ts`, all passing. The earlier results above were measured before that merge. The test `args.test.ts` of #2300 that kept `const layer = select(0, 1, far)` refused "until change 0189" now takes it, as 0189 owes.

Results at the review-fix commit. These rows replace the rows of "Results of the checks" for every check that they name. They ran on `a193b174a`, the merge of `origin/main` at `d383e13e4` over `643ec2ce2`, on 2026-12-15, with the proposal file as committed at `a365f3a87`. The record commit changes only this file, and its own checks follow the table.

| #   | Check                                                                                               | Result at `a193b174a`                                                                                                                                                                                                                                     |
| --- | --------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1   | `bunx tsc -p .`, `bunx tsc -p tsconfig.tests.json`                                                  | Exit 0 both.                                                                                                                                                                                                                                              |
| 2   | `bun run format:check`, `bun run lint`                                                              | Exit 0 both.                                                                                                                                                                                                                                              |
| 3   | `bunx vitest run scripts/*policy*.test.ts src/*policy*.test.ts src/reqs.test.ts scripts/code-shape` | 13 files, 78 tests pass (comment, file-size, test-location, both-halves, bundle-ceiling, isolation and layer policies included).                                                                                                                          |
| 4   | `bunx vitest run src/compiler/ts --shard=1/2`, then `--shard=2/2`                                   | 295 files (4,787 tests, 1 todo) and 295 files (6,737 tests) pass.                                                                                                                                                                                         |
| 5   | `bunx vitest run src/language-service`                                                              | 109 files, 2,030 tests pass.                                                                                                                                                                                                                              |
| 6   | `bunx vitest run examples/emit-goldens.test.ts examples/shade-examples.test.ts`                     | 2 files, 309 tests pass. No golden moved.                                                                                                                                                                                                                 |
| 7   | `bun scripts/bundle-boundary.ts`                                                                    | Exit 0. No budget changes.                                                                                                                                                                                                                                |
| 8   | `bun run reqs:sync`, `python scripts/doorstop-check.py -C -e -F`                                    | 0 errors after `doorstop review RULE-0501` and `RULE-0819` and `doorstop clear` for SURF-013, SURF-018, SURF-024, SURF-026 and SURF-063. The agent read Rule 5.1 and Rule 8.19 as merged, and the sentences of §13, §18, §24, §26 and §63 that cite them. |
| 9   | The compile gate (Tint, WebGL2) and the user journeys on the packed tarball                         | Not run. This container has no GPU.                                                                                                                                                                                                                       |

The tests of the review fixes are in `select-initializer-inference.test.ts` ("a select that holds arithmetic over a group, a minus or a name, at a position that states a type", "a name that holds a number as an arm", "a u32 select that its arithmetic takes below zero", "a list at module scope") and in `select-result-inference.test.ts` (arithmetic over a select, a group in an arm, and an arrow function, at a `return`). Each row reads both halves with `bothTake`, `bothRefuse` or `bothHalves`.

The checks `bun scripts/changes.ts --base origin/main`, `bun run docs:refs` and `bun run docs:impact` ran on the head of the pull request after the record commit. Their result is in the report of that commit and on the pull request. `docs:impact` lists no must-fix item, and its review items are directory-map rows and earlier proposals that name Rule 5.1, Rule 8.19 or a changed file in passing. Each still holds.

Results at the third review-fix commit. These rows replace the rows above for each check that they name. They ran on the head of the pull request after the record commit, on 2026-12-15, over `3d0d40977` merged with `origin/main`.

| #   | Check                                                                                               | Result                                                                |
| --- | --------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------- |
| 1   | `bunx tsc -p .`, `bunx tsc -p tsconfig.tests.json`                                                  | Exit 0 both.                                                          |
| 2   | `bun run format:check`, `bun run lint`                                                              | Exit 0 both.                                                          |
| 3   | `bunx vitest run scripts/*policy*.test.ts src/*policy*.test.ts src/reqs.test.ts scripts/code-shape` | 13 files, 78 tests pass.                                              |
| 4   | `bunx vitest run src/compiler/ts --shard=1/2`, then `--shard=2/2`                                   | 295 files (4,787 tests, 1 todo) and 295 files (6,752 tests) pass.     |
| 5   | `bunx vitest run src/language-service`                                                              | 109 files, 2,030 tests pass.                                          |
| 6   | `bunx vitest run examples/emit-goldens.test.ts examples/shade-examples.test.ts`                     | 2 files, 309 tests pass. No golden moved.                             |
| 7   | `bun scripts/bundle-boundary.ts`, `bun run docs:refs`, `bun run docs:impact`                        | Exit 0; 0 dead references; no must-fix item.                          |
| 8   | `bun run reqs:sync`, `python scripts/doorstop-check.py -C -e -F`                                    | No file changed after the review and clear of deviation 13; no error. |
| 9   | `bun scripts/changes.ts --base origin/main`                                                         | Pass.                                                                 |
| 10  | The compile gate (Tint, WebGL2) and the user journeys on the packed tarball                         | Not run. This container has no GPU.                                   |

Open items: the compile gate (Tint, WebGL2) and the user journeys did not run (no GPU in this container). Deviation 1 is closed by Amendment A1. The downstream searches ran (Amendment A1); the downstream text changes that they found stay owed.

## What it owes downstream

- typeshade.github.io: the language reference text for literal typing lists the initializers that take a type from their uses. It gains `select` and `?:`. Any guide snippet that writes `i32(0)` or an annotation only to type such a value may be simplified. Not searched.
- vscode-typeshade: `plugins/typeshade/skills/typeshade/references/language.md` has bullets on literal typing. They gain the same sentence. Not searched.
- Other downstream repositories (`radiance`, `typenn`, `typecv`, `typeaudio`): an optional cleanup of casts written only for this case. Not searched. Record the change in each `compiler-changes.md` when its pin moves.
- All of these obligations are pending. None is delivered by this draft.
