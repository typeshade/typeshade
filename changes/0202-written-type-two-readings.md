---
id: '0202'
title: A tree whose u32 bits and TypeScript value differ is refused where it reaches a written integer type, and the edit is u32(…) or i32(…)
status: draft
rules:
  - '5.1'
surface:
  - 13
exports: []
exports-removed: []
codes: []
examples: []
names: []
downstream:
  - repo: typeshade.github.io
    what: Rewrite each sentence of the language reference and each playground or guide snippet that offers an annotation (`let x: u32 = 3000000000 | 0`) as the remedy of a two-reading tree, or says that an annotation ends the origin; name `u32(…)` or `i32(…)`; record 0202 in compiler-changes.md
  - repo: vscode-typeshade
    what: Rewrite the two-readings bullets of plugins/typeshade/skills/typeshade/references/language.md and the TS8003 row of references/diagnostics.md where they offer an annotation as the remedy; record 0202 in compiler-changes.md
---

**Document control**

| Field                         | Record                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| ----------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Identity and status           | Proposal 0202, `status: draft`. The front matter is the identity and lifecycle authority.                                                                                                                                                                                                                                                                                                                                                            |
| Date and attribution          | Authored 2026-12-21, UTC, by a Claude Code agent, a child session of the orchestrating session `session_017fz53TSWb188dLEb7cns5m`. The date is the authorship date, not an approval date.                                                                                                                                                                                                                                                            |
| Request source                | Issues [#2471](https://github.com/typeshade/typeshade/issues/2471) and [#2472](https://github.com/typeshade/typeshade/issues/2472) (found by the review of pull request #2470) and the open deviation [#1380](https://github.com/typeshade/typeshade/issues/1380) of change 0134 (Amendment A8). The owner asked for the fix on 2026-12-21 (Owner's decisions).                                                                                      |
| Applicability / effectivity   | `docs/language-design.md` (Rule 5.1), `reqs/` (its item), `docs/use-typeshade-surface.md` §13, the two-readings walk of `src/compiler/ts/abstract-const/` and its callers in the front end and the language service, the tests that assert the annotation remedy, and the record of change 0134 (the status of #1380). The IR, the three backends, the exports, the diagnostic codes and the examples do not change. No release version is assigned. |
| Review baseline               | `main` at `e81da5e40894d855c78f24804817070b9cd544e8` (2026-12-21).                                                                                                                                                                                                                                                                                                                                                                                   |
| Review and revision authority | No pull request is assigned when this file is written. Git records the revisions of this file. The merge of its pull request with `status: accepted` records the decision.                                                                                                                                                                                                                                                                           |

## What changes

### Today

**Fact.** Change 0134 (Amendment A6, D2) reads a tree of written integers whose root bit operator
reads a written number that only a `u32` holds as that `u32`'s bits: `3000000000 | 0` is 3000000000. Its TypeScript value is ToInt32 of the bits, -1294967296. D2 refuses each operation
whose result differs between the two readings, with a verified edit. Rule 5.1 then says: "an
annotation ends the origin (the owner's decisions of 2026-11-12, "이대로" and D2)". E1
(Amendment A6) says: "Only a type the author wrote counts as declared". Rule 5.1 also says that
the origin is lost "only where it passes a declared type, an annotation, a declared parameter,
field or result".

**Fact.** Amendment A8 of change 0134 extends the two readings to a signed `i32` tree
(`let a = 1 << 30; let b = a + a;`, wrapped bits -2147483648, TypeScript 2147483648). Rule 5.1
records its gap: "A typed i32 position that such a tree reaches (`let b: i32 = a + a`, an
argument of a parameter `x: i32`) still reads its wrapped value, an open deviation, #1380."

**Observed** on `main` at `e81da5e`, with Bun 1.5.0, `compile()`, the language service and the
CPU oracle at O0. Each program is the body of `export function t(ii: i32, vi: u32)` with the
result type named, called with `(0, 7)`. Both halves give no diagnostic for each program.

| Program                                                                          | Result | Oracle      | TypeScript     |
| -------------------------------------------------------------------------------- | ------ | ----------- | -------------- |
| `const k: u32 = 3000000000 \| 0; return k;`                                      | `u32`  | 3000000000  | -1294967296    |
| `return mk();` with `function mk(): u32 { return 3000000000 \| 0; }`             | `u32`  | 3000000000  | -1294967296    |
| `return g(3000000000 \| 0);` with `function g(x: u32): u32 { return x; }`        | `u32`  | 3000000000  | -1294967296    |
| `const xs = [u32(0), u32(0)]; xs[0] = 3000000000 \| 0; return xs[0];`            | `u32`  | 3000000000  | -1294967296    |
| `const s = new S(); s.v = 3000000000 \| 0; return s.v;` with `v: u32 = u32(0)`   | `u32`  | 3000000000  | -1294967296    |
| `const s: S = { v: 3000000000 \| 0 }; return s.v;` with `interface S { v: u32 }` | `u32`  | 3000000000  | -1294967296    |
| `let a = 1 << 30; let b: i32 = a + a; return b;`                                 | `i32`  | -2147483648 | 2147483648     |
| `let a = 1 << 30; return g(a + a);` with `function g(x: i32): i32 { return x; }` | `i32`  | -2147483648 | 2147483648     |
| `return g();` with `function g(): i32 { let a = 1 << 30; return a + a; }`        | `i32`  | -2147483648 | 2147483648     |
| `let c = (3000000000\|0); let d: u32 = c; return d / 7;`                         | `u32`  | 428571428   | -184995328.57… |

Each later read of such a value differs between the halves: a comparison, `===`, `includes`, `/`,
`%` and `f32()`. Issue #2471 gives `xs[0] === u32(3000000000)` after `xs[0] = mk()`: the oracle
gives true, TypeScript false. Issue #2472 gives the same comparison inside a function that takes
the array as an `array<u32, 2>` parameter. The same comparison written beside the tree itself is
refused with TS8003, so the meaning of the program depends on whether a written type stands
between the tree and its reader.

### Proposed

1. **A written integer type reads both readings.** A tree with two readings (a `u32` tree of
   D2, or a signed `i32` tree of Amendment A8), or a value that carries one, that reaches a
   written integer type is read at that type. The written integer types are:
   - an annotation of a `let` or a `const` (`const k: u32 = …`);
   - a written result type (`function mk(): u32 { return …; }`);
   - a typed parameter, reached by an argument (`g(…)` with `x: u32`);
   - a field whose type is written (`v: u32`, or `v = u32(0)` by Amendment A7), reached by a
     store or an object literal property;
   - an element of an array whose element type is written (`array<u32, 2>`, or `[u32(0), u32(0)]`
     by E1), reached by a store, an element of a literal or an argument of an array parameter;
   - an assignment or a compound assignment to a variable of a written type.

   The position holds the tree's value at that type: its bits read as that type. Where that value
   differs from TypeScript's value, the position is refused with `TS8003` (proposed item 3).
   Where the two agree, the position is accepted and ends the origin, as an annotation does
   today. `const k: u32 = 5 | 0` stays accepted (5 in both readings). `let k: u32 = 0xF0000000 | 0`
   is refused (4026531840 and -268435456). A refusal that exists today for another reason stays:
   `let b: u32 = a + a` with `let a = 1 << 30` is refused as a mismatch of `u32` and `i32`, and
   `let k: i32 = 3000000000 | 0` is refused because 3000000000 is outside `i32`.

2. **A value the compiler cannot prove is refused.** At a written integer type, a value that the
   walk cannot prove agrees is refused, by Rule 5.1's existing sentence "A value the compiler
   cannot prove must be refused, never accepted". The walk, its bounds and its unproven cases do
   not change (Amendments A7 and A8). A written type only adds positions where the walk reads.
3. **The edit is a conversion.** The refusal names the verified edit `u32(…)` at a `u32`
   position and `i32(…)` at an `i32` position, around the tree or the value as the author wrote
   it at that position. `u32()` is ToUint32 and `i32()` is ToInt32 in both halves (Amendment A8,
   "TypeScript 값으로"), so after the edit the two readings agree:
   - `const k: u32 = u32(3000000000 | 0);`
   - `return u32(3000000000 | 0);`
   - `g(u32(3000000000 | 0))`
   - `xs[0] = u32(3000000000 | 0);`
   - `let b: i32 = i32(a + a);`

   Each edit is verified with the module's other edits, as every named edit is (Amendment A6,
   "name only verified edits"). Where no edit verifies, the sentence names none (decision (c) of
   Amendment A8). An array argument whose elements carry two readings has no conversion around
   it, so its refusal names the edit at the store of the element where that edit verifies.

4. **The sentences that offer an annotation change.** Today several TS8003 sentences offer an
   annotation as the edit of a refusal elsewhere: `Write "const acc: u32 = id(3000000000 | 0)" for the u32 value.`
   (`src/compiler/ts/abstract-const/parameter-sources.test.ts`), the declaration of an
   assignment's target with its type, the declaration of a constant with its type (D2,
   Amendment A6), and the edit `let b: i32 = a + a` of `b /= 7` (Amendment A8). Under item 1 such
   an edit no longer compiles, so the verification of Amendment A6 drops it. Each such edit
   becomes the conversion at the same place: `const acc = u32(id(3000000000 | 0))`, or the
   conversion of the stored tree (`a = u32(3000000000 | 0)`, `const K = u32(3000000000 | 0)`). An
   annotation that the author wrote stays.
5. **The words.** The agent chooses the words (OD-14, change 3), and a test pins each one (Rule
   12.5). The proposed form keeps the sentence of D2 and Amendment A7 and names the written type
   as the reader:
   - with numbers: `"3000000000 | 0" is 3000000000 on its u32 bits and -1294967296 in TypeScript, so the "u32" written for "k" does not say which value it means. Write "u32(3000000000 | 0)" for the u32 value.`
   - unproven: `The compiler cannot prove that the u32 bits and the TypeScript value of "a + a" agree, so the "i32" written for "b" does not say which value it means. Write "i32(a + a)" for the i32 value.`
   - the place is named as `"k"` for a variable, `the result of "mk"`, `"x" of "g"`,
     `the elements of "xs"` and `"v" of "S"`. The numbers follow Amendment A8: a refusal states
     them only where no variable it involves is reassigned after its declaration.

### Values that change

Each program of the table above is refused in both halves. Each named edit gives the value that
TypeScript gives for the edited program. A program that does not reach a written integer type
with two readings that differ does not change.

### Example

```ts
"use typeshade";
function mk(): u32 {
  return 3000000000 | 0;
}
export function t(): u32 {
  return mk();
}
```

- Before (`main` at `e81da5e`): accepted in both halves. The oracle gives 3000000000.
  TypeScript gives -1294967296.
- After: refused in both halves with `TS8003`:
  `"3000000000 | 0" is 3000000000 on its u32 bits and -1294967296 in TypeScript, so the "u32" written for the result of "mk" does not say which value it means. Write "u32(3000000000 | 0)" for the u32 value.`
  The author writes `return u32(3000000000 | 0);`, which both halves read as 3000000000.

The same holds for an author who followed the D2 remedy: `let x: u32 = 3000000000 | 0` was the
form D2 called a `u32`. It is refused, and the author writes `let x: u32 = u32(3000000000 | 0)`,
`let x = u32(3000000000 | 0)` or the written number `3000000000`.

## Why

The table above shows programs that mean one value on the GPU and another in TypeScript, with no
word. OD-13 says that a form with several meanings is refused with its reason, and that no form
is read in a way that is not its meaning. D2 refused this form beside every reader except a
written type, and E1 counted a written type as the end of the question. A written integer type in
TypeScript is a `number`: it converts nothing. So `const k: u32 = 3000000000 | 0` holds
-1294967296 in TypeScript, and the type the author wrote does not choose between the readings.

### Alternatives

**Option A (proposed): refuse at a written integer type, edit `u32(…)` or `i32(…)`.**

- Cost to the author: a form that D2 offered as the remedy (`let x: u32 = 3000000000 | 0`) is
  refused. The author writes a conversion, which states the value in both halves.
- Cost to the compiler: the walk reads one more set of positions. The verification of named
  edits drops the annotation edits, and the edit search gains the conversion at a written type.
- OD check: applies OD-13. Reverses no entry. It changes decisions D2 and E1 of change 0134 for
  this case (Owner's decisions).

**Option B: keep the written type as the end of the origin, and document the difference.** This
reads one form two ways with no word, which OD-13 forbids.

**Option C: make the written type convert in the TypeScript half.** A type annotation emits no
code in TypeScript, and TypeShade's TypeScript half is ordinary TypeScript (OD-1). This cannot be
done.

**Option D: fix only #2471 and #2472 (`u32` trees) and leave #1380 open.** The signed `i32` tree
is the same form with the same cause. Two rules for one form are a thing to learn.

## Owner's decisions

- **OD-13** (2026-12-05). A form with several meanings is refused with its reason. This proposal
  applies it. A tree with two readings at a written integer type has two meanings.
- **OD-14** (2026-12-05). Change 3: the agent chooses the words of the diagnostic. What stays with
  the owner: this proposal adds no name and no construct. It changes how an author writes one
  example (the annotation remedy of D2), so the implementing pull request waits for the owner's
  "merge" (`CLAUDE.md`, Merging).
- **OD-12** (2026-12-05). The refusal rests on OD-13 (two meanings), not on the compiler's
  convenience.
- **OD-1** and **OD-3**. The author writes `u32(…)`, a name from WGSL that the language has
  already. Nothing new is learned.
- The owner's words of 2026-12-21:
  - In the orchestrating session (`session_017fz53TSWb188dLEb7cns5m`), about #2471 and #2472:
    "7.1에 올려요 거기서 해달라고". English: "Put it on 7.1; ask them to do it there."
  - In the TypeScript 7.1 migration session (`session_017fz53P5Yed5MbSEvLH41Ki`), after its
    report that the cause is D2 and E1 against OD-13, with no technical overlap with TypeScript
    7.1: "그쪽 세션이랑 얘기좀 나눠봐. 문제는 해결해야지". English: "Talk with that session. The
    problem must be solved."
- **Application of OD-13 over D2 and E1.** D2 ("an annotation ends the origin") and E1 ("Only a
  type the author wrote counts as declared") are decisions of change 0134 (2026-11-12 and
  2026-11-13). OD-13 is an entry of `docs/owner-decisions.md` (2026-12-05), which takes
  precedence over every other document (`docs/owner-decisions.md`, Precedence). This proposal
  applies OD-13 to the one case where D2 and E1 let a form keep two meanings: a written integer
  type. E1 stays for every other use: a written type still decides the type of a `/` (decision
  Q11) and still makes a typed peer (Amendment A7). The owner asked for the fix in the words
  above. This proposal reverses no entry.

## Why the compiler cannot do it

The proposal adds no name, no code and no surface form. It edits Rule 5.1, so this section
applies.

The compiler cannot choose the value. The GPU program computes the `u32` bits, 3000000000. The
TypeScript program computes -1294967296, and TypeScript does not let an annotation convert. Each
choice makes one half wrong. Only the author can state which value the program means, by a
conversion that both halves read the same way. The compiler cannot insert the conversion in the
TypeScript half: the TypeScript half is the author's source, run as written.

## What it touches

- `rules: 5.1`. The sentence "an annotation ends the origin" becomes the reading of item 1. The
  sentence of #1380 becomes the refusal of item 1 with the edit `i32(…)`. The edits that declare a
  target or a constant with its type become the conversions of item 4. The proposed text is in
  "Proposed text of Rule 5.1" below.
- `surface: 13`. The sentence "An annotation ends the origin (the owner's decisions of
  2026-11-12)" and the #1380 sentence of §13 change as Rule 5.1 does.
- `codes: []`. `TS8003` exists. Its sentences change (item 5).
- `reqs/`. The item of Rule 5.1 follows the text (`bun run reqs:sync`).
- Record of change 0134. The implementing pull request records that #1380 is closed by this
  change, in a status line of the record of change 0134, so that its count of open items stays
  true.
- Code, expected: the two-readings walk of `src/compiler/ts/abstract-const/` (the readers of a
  tree: `reading-walk.ts`, `reaching.ts`, `held-use.ts`, `parameter-sources.ts`,
  `element-stores.ts`, `written-syntax.ts` and the edit search), and the language service, which
  reads the same walk. The implementation names the actual files.
- Tests: `bothRefuse` and `bothTake` of `src/testing/both-halves.ts` for each written type of
  item 1, each with its agreeing neighbour, and the value of each named edit on the CPU oracle at
  O0, O1 and O2. The tests that assert an annotation edit or accept an annotation over two
  readings that differ change with this proposal. Known at `e81da5e`:
  `src/compiler/ts/abstract-const/parameter-sources.test.ts` (five sentences
  `Write "const acc: u32 = …"`) and `src/compiler/ts/issue-1363-u32-tree-quotient.test.ts`
  ("accepts the written type, which reads the u32 bits"). The implementation lists every other
  test it changes.

### Proposed text of Rule 5.1

The implementing pull request replaces these sentences of Rule 5.1 at `e81da5e`:

- Replace "; an annotation ends the origin (the owner's decisions of 2026-11-12, "이대로" and D2)."
  with: ". A written integer type that such a tree or a value that carries its two readings
  reaches (an annotation, a written result type, a typed parameter, a field or an array element
  whose type is written, and an assignment to a variable of a written type) holds the bits read
  as that type; where that differs from TypeScript's value, or the compiler cannot prove that it
  agrees, the position must be refused with the verified edit `u32(…)` at a `u32` and `i32(…)` at
  an `i32`, and where the two agree the written type ends the origin (change 0202, OD-13)."
- Replace "and the declaration with its type for an assignment's target or a constant of no fixed
  type" with "and the conversion of the stored tree for an assignment's target or a constant of
  no fixed type (`a = u32(3000000000 | 0)`, change 0202)".
- Replace "A typed `i32` position that such a tree reaches (`let b: i32 = a + a`, an argument of a
  parameter `x: i32`) still reads its wrapped value, an open deviation, #1380. The edit that
  `b /= 7` names, `let b: i32 = a + a`, gives -306783378, where TypeScript gives 306783378. A call
  `div(b, ii)` of a function whose parameters are typed `i32` compiles to the wrapped quotient."
  with "A typed `i32` position that such a tree reaches (`let b: i32 = a + a`, an argument of a
  parameter `x: i32`) is refused with the edit `i32(…)`, as every written integer type above is
  (change 0202)."

The implementing pull request may correct the wording of these sentences. It does not change
their meaning without an amendment of this proposal.

### Draft impact estimate

- Known: the five programs of #2471, #2472 and #1380 listed above change from accepted to
  refused. The tests named above change.
- Not known: how many programs of `examples/` reach a written integer type with two readings
  that differ, or with a value the walk cannot prove. A search with `grep` at `e81da5e` found no
  annotation over a bit operator of written numbers in `examples/`. It is not a measurement. The
  implementing pull request compiles every `examples/**/*.shade.ts` before and after the change
  and lists each new refusal.
- Decision gate: if that measurement finds a program of `examples/` whose new refusal is false
  (both readings agree and the walk cannot prove it), the implementing session stops and reports
  the numbers to the orchestrating session. The proposal does not decide that case.
- Cost estimate: unknown. The work is one implementing pull request with two independent reviews.

### Independent review record

Not yet run when this file is written. It runs before the pull request is marked ready for review.

### Approval and plan record

This record does not yet apply. Acceptance requires the merge of this proposal's pull request with
`status: accepted`, after the independent review. The owner asked for the change on 2026-12-21
(Owner's decisions). The orchestrating session merges the proposal.

### Configuration and validation record

This record does not yet apply. Delivery requires: the implementing pull request with commits
`Change: 0202`; the tests of both halves for each written type of item 1 and their oracle values
at O0, O1 and O2; the measurement over `examples/`; two independent reviews, one of them by a
stronger model; and the gates of `AGENTS.md#tests`.

## What it owes downstream

- typeshade.github.io: each page or snippet that offers `let x: u32 = 3000000000 | 0`, or another
  annotation over a bit operator of written numbers, as the remedy of a two-reading tree. Each
  becomes the conversion. Record 0202 in `compiler-changes.md`.
- vscode-typeshade: the bullets of the skill's language reference (language.md, in that repository)
  and its diagnostics reference (diagnostics.md) that offer an annotation as that remedy. Record 0202 in
  `compiler-changes.md`.

The downstream work is expected. Its pages are not yet searched, because this session's access is
scoped to `typeshade/typeshade`.
