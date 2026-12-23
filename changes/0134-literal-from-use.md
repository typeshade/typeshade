---
id: '0134'
title: A written number takes its type from where the program uses it, so an author writes `1` and `4` and no cast, decimal point or default type
status: accepted
rules:
  - '5.1'
  - '5.2'
  - '7.4'
  - '8.14'
  - '8.19'
  - '12.7'
  - '13.10'
surface:
  - 12
  - 13
  - 14
  - 22
  - 24
  - 26
exports: []
exports-removed: []
codes:
  - TS8053
examples: []
names: []
downstream:
  - repo: typeshade.github.io
    what: Rewrite the literal-typing text of the language reference; remove the TS8053 entry in apps/typeshade/src/lib/error-codes.ts; rewrite every playground or guide snippet that writes `u32(1)` or `0.` only to type a literal; record 0134 in compiler-changes.md
  - repo: vscode-typeshade
    what: Rewrite the literal-typing bullets of plugins/typeshade/skills/typeshade/references/language.md (lines 205-214 at db3f417); remove the TS8053 row of references/diagnostics.md and the TS8053 mentions in docs/design.md (lines 607 and 612); record 0134 in compiler-changes.md
  - repo: typecv
    what: Optional cleanup of literal casts in shaders (24 grep hits at 5c3f8ce); review each module constant above 2^24, whose value becomes exact; record 0134 in compiler-changes.md when the pin moves
  - repo: typeaudio
    what: Optional cleanup of literal casts in shaders (4 grep hits at 8bd1ab1); review each module constant above 2^24, whose value becomes exact; record 0134 in compiler-changes.md when the pin moves
---

<!-- doc-refs: skip-file — a proposal that names TS8053 and the files of its warning, which change 0134 retired and removed -->

**Document control**

| Field                         | Record                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| ----------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Identity and status           | Proposal 0134, `status: draft`. The front matter is the identity and lifecycle authority.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                |
| Date and attribution          | Drafted 2026-11-09 (UTC) by an AI agent (Claude Code) at the owner's direction. Revised the same day (UTC) by the same agent after each of three independent reviews and after the owner's decisions on Q1 to Q11, all recorded below. The dates are drafting and revision dates. They are not an approval date. Git authorship of the containing commit is not an approval signature.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| Request source                | The owner (Seungup) asked on 2026-11-09 which parts of the surface push the compiler's work onto the author, judged against OD-3. From the audit the owner chose item 1, numeric literals, for a proposal. The owner decided Q1 to Q11 in the same session (Decisions of the owner, below).                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| Applicability / effectivity   | Expected compiler work: a new numeric type pass over the module (item 1), the module-constant, function-result, class-field and module-variable lowering, the WGSL and GLSL emitters, the CPU oracle's constant values, `src/compiler/ts/local-numeric-inference.ts`, `src/compiler/ts/lit-coerce.ts`, `src/compiler/ts/numeric.ts`, `src/language-service/hover.ts`. The retirement of `TS8053`: `src/compiler/ts/codes.ts` (the entry and the header list of retired codes), `scripts/numbering.ts` (`CODE_GAPS`), `src/compiler/ts/integer-literal-deprecation.ts` and its test, `src/compiler/ts/field-literal-deprecation.test.ts`, `src/compiler/ts/remedy-lines.test.ts`, `src/compiler/ts/array-literal.test.ts`, `src/compiler/ts/source-file.ts`, `src/language-service/check.ts` and `check.test.ts`, the `--deprecations` help line of `src/cli/run.ts`, the JSDoc of `CompileOptions.deprecations` and `CompileTsSourceOptions.deprecations`. Documents: `docs/language-design.md` (Rules 5.1, 5.2, 8.14, 8.19, 12.7, 13.10, §14), `docs/use-typeshade-surface.md` (§12, §13, §14, §24, §26), `docs/roadmap.md` (T15), `RELEASING.md` (§7), `docs/language-service-api.md`, `docs/benchmark-typescript.md`, `reqs/rules/RULE-1310.md`, `examples/*.shade.ts` (content only), `CHANGELOG.md` (`### Changed`, `### Removed`). No release version is assigned. |
| Review baseline               | First draft on `main` at `2cc98b8f` (merge of pull request #1113). Later revisions merged `main` into the branch at `583891d2`, `77e19b5a`, `984fa069` and `261888a9` (merge of pull request #1125). F1 to F16 were measured on `2cc98b8f` and repeated on `583891d2`, with the same results; F17 to F19 on `77e19b5a`; F20 on `984fa069`; F21 and F22 on `261888a9`. All on 2026-11-09.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| Review and revision authority | Pull request #1121 (draft). Git records the revisions of this file. A merge with `status: accepted` will record the decision.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            |

## What changes

### Today

A written number already takes its type from many positions (Rule 5.1, Rule 5.2, surface §13):

- a declared position: `let j: i32 = -1`, `return 0` in a `u32` function, an argument, a field;
- a typed peer in an operator or a builtin call: `vi & 1` with `vi: u32` is `vi & 1u`, and
  `x * 4 - 1` with `x: f32` is `x * 4.0 - 1.0`;
- an unannotated function-local `let` or `const` initialized by an integer-written literal whose
  declared uses demand one integer type (changes 0036 and 0037): a parameter, a typed
  initialization, a simple assignment.

Where nothing above decides, the number is an `f32` (Rule 5.1, last sentence; Rule 8.14 for a
field; Rule 8.19 for an inferred result). These do not decide today:

- a local whose only uses are operators, builtin calls, conditionals, compound assignments or
  indexes: `let acc = 0; acc += x` (an `f32` by default, so it happens to work),
  `let n = 0; n += vi`, `let j = 0; xs[j]`, `let f = 0; f = f | 4`,
  `let m = 0; m = max(m, vi)` (`TS8036`), `let k = 0; k = c ? vi : k` (refused, `TS8003`);
- a module, local or static `const` of a written number: `const K = 3` is `const K: f32 = 3.0`,
  so `vi * K` is refused and `const N = 8; for (let j = 0; j < N; j++)` is refused;
- a function with no declared result that returns a written number:
  `function g() { return 1; }` is `fn g() -> f32`, so `vi + g()` is refused.

`TS8053` (`INT_LITERAL_DEPRECATION`) warns, under `compile(src, { deprecations: true })`, on
each declaration that takes the `f32` default. Its text says the declaration "will type as
i32", because #148 decided that the default becomes `i32` (§14, roadmap item T15, Rule 13.10).

### Proposed

1. **A number takes its type from every place it reaches (Rules 5.1, 8.14 and 8.19, surface
   §13, §14, §24 and §26).** This applies to an unannotated `let`, a module variable (surface
   §24), a class field and a static field that code writes (Rule 8.14, surface §26),
   initialized by an integer-written literal or by an expression whose leaves are all
   integer-written literals, and to the result of a function with no declared result type that
   returns such a value (Rule 8.19, surface §14). A `const` is item 2. A float-written
   initializer (`let k = 2.0`) keeps its rules, so Rule 5.5 does not change (decision Q7). The
   compiler reads these places, added to the declared uses of Rule 5.1:
   - an operand of an arithmetic operator, a comparison or `==` / `===` beside a typed peer
     (`vi + k`, `k < i`, `x * k`, `k == vi`): the peer's type;
   - an argument of a builtin call beside a typed argument (`max(m, vi)`), as a written number
     takes the peer's kind in Rule 5.2: the peer's type;
   - an argument of a vector or matrix constructor (`vec3u(k, 1, 2)`): its element type;
   - an arm of a conditional (`c ? vi : k`) or of `select`: the other arm's type;
   - a field of an object literal whose struct declares the field: the field's type;
   - an operand of a bitwise or shift operator (`f | 4`, `k << 2`): the typed peer's integer
     type, or an integer of no kind when no operand has a type;
   - an index (`xs[k]`): an integer of no kind;
   - a compound assignment (`k += vi`, `acc += x`) and an assignment from a typed value;
   - a `return` in a function whose result type is declared;
   - an argument passed to a declared parameter (as today), and the result of a function whose
     callers decide it: `function g() { return 1; }` takes the type `vi + g()` gives it;
   - another value that takes its type in the same way:
     `let it = 0; it += 1; return it / 100;` in an `f32` function makes `it` an `f32` through
     `it / 100`.

   An integer of no kind is `i32`, as WGSL concretizes an AbstractInt in an integer-only
   position, unless another use says `u32`. Where a known non-negative value does not fit an
   `i32` (`f | 3000000000`), the compiler takes `u32`, as item 3 takes `f32` for a value an `i32`
   cannot hold. This is the compiler's choice under OD-7, not a rule the author learns. The compiler solves all of these together, as a
   fixed point over the module. The result does not depend on source order. Uses of one value
   that demand two concrete types stay refused with `TS8003` and the annotation remedy, as Rule
   5.1 says today.

   **Division (decisions Q6, Q10 and Q11).** A `/` (and `/=`) is integer division only when one
   operand has an integer type the author wrote: a declared parameter, a builtin such as
   `vi: u32`, an annotated local, a declared field or result. So `vi / k` stays an integer
   division, as `vi / 7` is. Where the integer type of every operand came from inference (a value
   of item 1, a local of changes 0036 and 0037, a constant of item 2 that some read makes an
   integer), the `/` is refused with `TS8003`. The sentence names the two fixes: annotate the
   value (`let k: u32 = 7`, for integer division) or convert it (`f32(k) / 2`). Examples refused:
   `let k = 7; h(k); return r + k / 2;`, `let k = 7; h(k); k /= 2;`,
   `const k = 7; h(k); return f32(k / 2);`. On 2026-11-09 the owner was shown F20, which compiles
   today as `k / 2u`, and confirmed that it is refused (decision Q6). The owner decided the same
   for a `const` (decision Q10) and the rule of the declared operand (decision Q11).

   This is a new numeric type pass over the module and a change to the lowering order. It is not an extension of
   `src/compiler/ts/local-numeric-inference.ts`, which reads one function's declared uses.

   **A function's result decided by its callers (Rule 8.19, new text).** Rule 8.19 says today
   that a function that writes no result type takes the type of its first `return`. The new
   text says: where that `return` is a written number or a value of item 1, its callers decide
   the type. Callers that demand two types get one copy of the function for each type, each a
   function of the module with its own name. The copy's name is the function's name and the
   type, made unique against every name of the module, as the compiler already makes a generic
   instance's name unique (Rule 8.9). Rule 8.9 itself does not change: its copies are per type
   argument the author writes, and these are per result type the callers use. A function whose
   result no caller in the module decides (an exported function only the host or another
   module calls, `export function g() { return 3; }`) takes `f32`, the compiler's choice
   (decision Q5). Reflection, the host view (change 0116) and the CPU tier read that type, as
   they do today.

2. **A `const` of a written number is a constant of no fixed type until a read gives it one
   (Rules 5.1 and 5.2, surface §12 and §13).** This is WGSL's abstract `const`. An
   integer-written constant takes `i32`, `u32`, `f32` or `f64` where it is read. A float-written
   constant (`const C = 0.1`) takes `f32` or `f64` where it is read (decision Q7), so beside an
   `f64` it carries the full double, as the written `x * 0.1` does (F10). It covers a
   module `const`, a function-local `const` and a static field that no code writes (which Rule
   8.13 already folds as a module `const`). Each read of `K` in `const K = 3` takes the type the
   written number `3` would take in the same place, including the `f64` lift of Rule 5.2. So
   `vi * K` is `vi * 3u` and `x * K` is `x * 3.0` in one function, and
   `const N = 8; for (let j = 0; j < N; j++)` compiles. A function-local `const k = 1` read at two
   types is accepted, as a module `const` is. Its edges:
   - A constant that some read makes an integer and that a `/` divides is refused, as a value
     of item 1 is (decision Q10; Division, above).
   - A cast is a read. `u32(K)` converts the written number, as `u32(3)` does. A constant of no
     fixed type therefore never needs the choice of item 3.
   - A `const` initialized from such constants and written numbers (`const M = K * 2`) is one
     too. Its value is the ECMAScript value of the expression (decision Q1).
   - The compiler folds or inlines every read. The WGSL and GLSL text carry only concrete
     values, never WGSL's own untyped `const K = 3;` with `K / 2` left to WGSL. Otherwise the GPU
     would compute WGSL's abstract arithmetic (`1 / 2` is `0`) while the CPU oracle computes the
     ECMAScript value (`0.5`).
   - An exported constant read by another `"use typeshade"` module takes, at each read, the
     type the read gives it. The host view of change 0116 spells it `number`, with no phantom
     scalar name. This is an estimate; the implementation checks reflection and the manifest.
   - A constant that `f32` does not hold exactly (|K| > 2^24) is read at its exact value
     (decision Q4). Today the compiler rounds it to `f32`, and the CPU oracle records that
     rounded value. "Values that change" lists the cases.
   - A float-written constant read where nothing gives a float kind (`u32(C)`, a read that
     decides nothing) is read as the written number, as `u32(0.1)` is.

3. **There is no default type for the author (decision Q2).** Where nothing in the program
   decides a value's type, the compiler chooses one by itself. The author does not see the
   choice and has nothing to learn or write. The compiler chooses `f32` (decision Q5, OD-7), the
   type such a value has today. So item 3 changes no value and moves no golden. Its cost, a cost
   of decision Q2: past 2^24 an `f32` rounds, so a counter that nothing decides stops at 16777216.
   - The choice holds every value known at compile time. `let h = 3000000000; h += 1; return f32(h);` compiles today as an `f32` (F17). It stays an `f32`, so Rule 5.4 does not
     refuse it. Nothing compiling today is newly refused by item 3.
   - A value that no place reads (an unused local, a module variable that is only written) is an
     `f32` too, and no result can see its type.

   This supersedes #148's decision that the default becomes `i32`. `TS8053` loses its subject
   and is retired: no declaration "types as f32 today" and "will type as i32", so no warning
   has a true text. The number is not reused (the header of `src/compiler/ts/codes.ts`). The
   option `compile(src, { deprecations: true })` and `tshc check --deprecations` stay, as the
   mechanism of Rule 13.10 for a later window, and report nothing until one opens.

4. **The editor names the same type (Rule 12.7).** TypeScript types `const K = 3` as the
   literal type `3` and `let k = 0` as `number`. The ambient library's scalar brands are
   optional (`src/language-service/ambient.ts`, the head comment), so a `number` flows into
   every scalar position and TypeScript's half accepts every form above. The compiler's
   `TS8003` reaches the editor through the shared analysis (F7). Expected hover, per case:
   - a local, a field, a module variable: the compiler's type (`let k: u32`), as today;
   - a constant of no fixed type, at its declaration: TypeShade's own words (decision Q3), for
     example `const K = 3 (i32, u32, f32 or f64 where it is read)`;
   - the same constant, at a read: the compiler's type for that read (`K: u32` in `vi * K`).
     `src/language-service/hover.ts` keys a type by declaration today, so this needs a table per
     reference;
   - a float-written constant, at its declaration: `const C = 0.1 (f32 or f64 where it is read)`;
   - a function its callers decide to one type: `function g(): u32`;
   - a function with two copies: at the declaration, its result in TypeShade's words
     (`function g() (u32 or f32 where it is called)`); at a call, the copy's result type;
   - a value whose `/` is refused (decision Q6): the type inference gave it (`let k: u32`), and
     the `TS8003` sentence at the `/`;
   - an imported constant or function: the compiler's type for the read in the importing file.
     Today hover falls back to TypeScript's type for an imported name, so this needs the
     language service to analyse the import as the compiler does (it has `readDocument`);
   - an exported function or constant whose type only importers decide: the language service
     analyses one file, as the compiler's single-file compile does. In the exporting file
     nothing decides, so hover shows the Q3 words for a constant and `f32` for a
     function. A copy made for an importer is visible in the importer only. Rule 12.7 holds,
     because both halves analyse the same file set.

5. **The examples, the surface sections and the guides stop teaching casts and decimal points
   that the compiler does not need.** This item needs no rule change. On today's compiler it
   moves no golden (F2 to F4). After items 1 to 3 land, the same rewrite moves goldens: for
   example `const WIN_N = 12.0` becomes `const WIN_N = 12`, a constant of no fixed type that the
   emitters inline, and `let acc = 0.` becomes `let acc = 0`, whose type follows its uses.
   Proposed default (the draft's, not an owner's decision): item 5 ships first, in its own pull
   request, on today's compiler, with the retirement of `TS8053` in the same or an earlier pull
   request: once the examples drop their decimal points, `TS8053`'s text ("will type as i32")
   would contradict decisions Q2 and Q5 on about 60 lines (F4). Reasons: its goldens stay byte-identical, so its review is about
   text only; it needs no rule; and the later items then review their own golden diffs, each
   against a known baseline. If it ships after, the rewrite is measured again and its golden diff
   is reviewed. Item 5 changes how authors write examples, so
   its implementing pull request waits for the owner's "merge" (Approval and plan record).

### Values that change

The changes below take effect at once, with no warning release (decision Q4). TypeShade has no
official release, and the published artifacts of F11 were test builds (decision Q9, OD-6). The `CHANGELOG.md` entry under `[Unreleased]`,
`### Changed`, names each change, the old value, the new value and the edit that keeps the old
one. `### Removed` names `TS8053`. Each implementing pull request that changes a value or newly refuses a program is not
approved in advance: its body shows each change before and after, and it waits for the owner's
"merge" (OD-4).

- **A constant whose value `f32` does not hold exactly (item 2, decisions Q4 and Q7).** A constant
  of no fixed type (module, function-local, or a static field that no code writes, including a
  constant computed from constants) whose ECMAScript value `f32` does not hold exactly, read
  through a cast or beside an `f64`, reads its exact value. Today the compiler rounds it to `f32`
  (F10, F13, F22):
  - `const PRIME = 2654435761; vi * u32(PRIME)` read 2654435840 and reads 2654435761.
  - `const K = 16777217; vi + u32(K)` read 16777216 and reads 16777217.
  - `const K = -16777219; i32(K)` read -16777220 and reads -16777219.
  - `class S { static K = 16777217; }` with `u32(S.K)` read 16777216 and reads 16777217.
  - `const K = 7; x * (K / 3)` with `x: f64` carried the `f32` quotient (2.3333333) and carries the
    full double of 7 / 3. `const M = K / 3;` read beside an `f64` does the same.
  - `const C = 0.1;` beside an `f64` carried the `f32` value of 0.1 and carries the full double,
    as the written `x * 0.1` does.

  To keep the old value, write the constant's type (`const K: f32 = …`).

- **A value nothing decides (item 3, decision Q5).** No change: it stays an `f32`, with today's
  values, and no golden moves (`let calls = 0` in `loop-on-cpu.shade.ts` among them, F15). A
  function result that no caller decides stays `f32`:
  `function g() { return 16777217; } … u32(g())` still reads 16777216 (F19).
- **Newly refused (Division, decisions Q6, Q10 and Q11).** A `/` or `/=` whose operands are all
  integers by inference only. Each compiles today and is refused with `TS8003` after; the fix the
  sentence names is an annotation (`let k: u32 = 7` or `const k: u32 = 7`, keeps the integer
  division) or a conversion (`f32(k) / 2`, gives 3.5). With `function h(a: u32): u32`:
  - `let k = 7; const r = h(k); return r + k / 2;` emits `k / 2u` today (F20).
  - `let k = 7; h(k); k /= 2;` emits a `u32` division today (F21).
  - `const k = 7; h(k); return f32(k / 2);` emits `3.0` today (F21).
  - `const k = 7; let j: i32 = k; return f32(k / 2) + f32(j);` emits `3.0` today (F21).
  - `const k = 7; const r = h(k); return r + k / 2;` emits `r + 3u` today (F21).
  - `const k = 7; h(k); return xs[k / 2];` emits `xs[3u]` today (F21).

  Still allowed: `let k = 7; h(k); return vi / k;` (`vi` is a declared `u32`), as today (F21).

The CPU oracle's recorded values move with the emitted values, so the GPU and the oracle still
agree.

### Example

Before (`examples/gallery/array-methods/array-methods.shade.ts`, lines 32-36 on `main`):

```ts
export const vs = vertex(function vs(vi: builtin<"vertex_index", u32>): VsOut {
  const x = f32(vi & u32(1)) * 4. - 1.;
  const y = f32(vi >> u32(1)) * 4. - 1.;
  return { pos: vec4(x, y, 0., 1.), uv: vec2(x, y) };
});
```

After:

```ts
export const vs = vertex(function vs(vi: builtin<"vertex_index", u32>): VsOut {
  const x = f32(vi & 1) * 4 - 1;
  const y = f32(vi >> 1) * 4 - 1;
  return { pos: vec4(x, y, 0, 1), uv: vec2(x, y) };
});
```

Fact: the "after" text compiles on `main` today to the same WGSL and the same GLSL ES 3.00,
byte for byte, with no diagnostic in either half. Both targets emit
`let x = ((f32((vi & 1u)) * 4.0) - 1.0);` (WGSL) and `float x = ((float((vi & 1u)) * 4.0) - 1.0);`
(GLSL). Item 5 delivers this example. The stage spelling `vertex(...)` is the one on `main`.
OD-2 restores `@vertex` in its own change, and this proposal does not touch it.

The language change of items 1 and 2 shows in a declaration. Before (refused today, F7):

```ts
const N = 8;
export function sum(xs: array<f32, 8>): f32 {
  let a = 0.;
  for (let j = 0; j < N; j++) {
    a += xs[j];
  }
  return a;
}
```

Today the author writes `const N: i32 = 8` or `j < i32(N)`. After: the text above compiles as
written (item 2), and `let a = 0` may drop its decimal point, since `a += xs[j]` demands `f32`
(item 1).

### The forms an author writes

| What the author means                    | Today                                  | After                                                        |
| ---------------------------------------- | -------------------------------------- | ------------------------------------------------------------ |
| An integer beside a typed peer           | `vi & u32(1)`, `band > i32(2)`         | `vi & 1`, `band > 2` (accepted today; item 5)                |
| A float beside a typed peer              | `f32(n) * 4. - 1.`                     | `f32(n) * 4 - 1` (accepted today; item 5)                    |
| A vector component                       | `vec4(x, y, 0., 1.)`                   | `vec4(x, y, 0, 1)` (accepted today; item 5)                  |
| A float accumulator                      | `let acc = 0.; acc += x`               | `let acc = 0; acc += x` (item 1)                             |
| An integer accumulator                   | `let n: u32 = 0; n += vi`              | `let n = 0; n += vi` (item 1; refused today)                 |
| A running maximum                        | `let m: u32 = 0; m = max(m, vi)`       | `let m = 0; m = max(m, vi)` (item 1; refused today)          |
| A counter used as an index               | `let j: i32 = 0; xs[j]`                | `let j = 0; xs[j]` (item 1; refused today)                   |
| Bit flags                                | `let f: u32 = 0; f = f \| u32(4)`      | `let f = 0; f = f \| 4` (item 1; refused today)              |
| A result the callers decide              | `function g(): u32 { return 1; }`      | `function g() { return 1; }` (item 1; refused today)         |
| A named constant used at two types       | `const K = 3; vi * u32(K)` and `x * K` | `const K = 3; vi * K` and `x * K` (item 2)                   |
| A loop bound                             | `const N: i32 = 8; … j < N`            | `const N = 8; … j < N` (item 2; refused today)               |
| A number nothing decides                 | `let k = 0.` (f32), `let k = 0` (f32)  | `let k = 0.` (f32), `let k = 0` (f32, the compiler's choice) |
| A float constant beside an `f64`         | `const C: f64 = 0.1` (else f32 value)  | `const C = 0.1` (the full double; item 2)                    |
| An integer value divided by `/`          | `let k = 7; h(k); k / 2` (integer `/`) | refused: write `let k: u32 = 7` or `f32(k) / 2` (Q6, Q11)    |
| An explicit type, where the author wants | `u32(1)`, `let k: u32 = 1`, `1.`       | unchanged; every form of today still compiles                |

## Why

OD-3 says that a construct exists only for what the author must state and the compiler cannot
know. A cast on a literal (`u32(1)`) and a decimal point written only to pick `f32` (`4.`) state
a type that the position already states. A default type that the author must learn (`f32`
today, `i32` under #148) is a rule the compiler can replace by reading the program. For the
forms of item 5 the compiler already reads the positions. For the forms of items 1 to 3 it can,
by reading every place a number reaches.

### Measured facts

Each row names its method. The measurements used Bun's runtime and the tree's own
`compile(src, { deprecations: true })` and `createTypeshadeLanguageService()`. The scripts were
scratch files and are not committed.

| #   | Kind      | Finding                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| --- | --------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| F1  | fact      | `examples/` holds 102 `*.shade.ts` files. 101 compile alone. `imported-noise.shade.ts` needs a `readDocument` (`TS8072`) and was left out of F2 to F4.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| F2  | fact      | Code lines (comments excluded) hold 62 casts of an integer-written literal, `u32(N)` or `i32(N)`, on 57 lines in 27 files. Removing every one gives byte-identical WGSL and GLSL in all 27 files, no `compile()` error and no editor error.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| F3  | fact      | Also removing each trailing decimal point (`4.` to `4`) and each `f32(N)` changes 744 lines in 92 files. WGSL and GLSL stay byte-identical, with no error in either half. `TS8053` warnings go from 1 to 45.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| F4  | fact      | Also removing `.0` (`4.0` to `4`) changes 1160 lines in 93 files, with the same result. `TS8053` warnings go from 1 to 60. The 60 are unannotated declarations, most of them accumulators and counters (`let acc = 0`, `let it = 0`, `let sum = 0`) and four module constants in `capsule-corp-namek-class.shade.ts` (`const WIN_N = 12`).                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                |
| F5  | inference | From F3 and F4: the casts and most decimal points in the examples are style that the compiler has not needed since surface §13 landed. The comment at `examples/array-literal-ramp.shade.ts:44-45` ("until then a bare `2` here is an f32") is out of date: `band > 2` and `band = 2` compile.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| F6  | inference | From F4: the 59 new `TS8053` lines are where a fixed default decides the type once the author drops the decimal point. Item 1 decides most of them from their uses, and item 3 the rest. The split is not measured; it needs the implementation.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| F7  | fact      | Refused today in both halves: `let n = 0; n += vi`; `let j = 0; j = j + 1; xs[j]` (`Index must be i32 or u32.`); `let f = 0; f = f \| 4`; `const K = 3; vi * K` at module scope; `const k = 1; i + k`; `const N = 8; … for (let j = 0; j < N; j++)`; `function g() { return 1; }` with `vi + g()` (each `TS8003`); `let m = 0; m = max(m, vi)` (`TS8036`); `let k = 0; k = c ? vi : k` (`TS8003 Ternary arm type mismatch`); `class S { static K = 3; }` with `vi * S.K` (`TS8003`).                                                                                                                                                                                                                                                                                                                                                                                                                      |
| F8  | fact      | Editor hover today: `const m = vi & 1` is `const m: u32`; `const x = f32(vi & 1) * 4 - 1` is `const x: f32`; `let k = 1` passed to `h(a: u32)` is `let k: u32`; `const k = 1` with no deciding use is `const k: f32`. The editor reports no TypeScript error for any form above.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| F9  | fact      | Literal-only arithmetic folds with ECMAScript doubles today: `const h = 1 / 2; return f32(i) * h;` emits `f32(i) * 0.5`. `const q: i32 = 3 / 2` is refused (`TS8003 … i32 and f32`). `let h = 3 / 2; h += i;` with `i: i32` is refused (`TS8003 … += f32 and i32`). Surface §12 states the ECMAScript value for `f64(1 / 3)`.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| F10 | fact      | `const C = 0.1` at module scope beside an `f64` operand emits `vec2<f32>(C, 0.0)` with `C: f32`, the `f32` value of 0.1. The written `x * 0.1` on an `f64` `x` carries the full double (Rule 5.2).                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| F11 | fact      | What is published. npm lists only the placeholder `0.0.0` for `typeshade` (`npm view typeshade versions`); the repository has no tag and no GitHub release (`gh api repos/typeshade/typeshade/releases` returns 0). `CHANGELOG.md` has a dated heading `## [0.1.0] - 2026-09-29` that says the release carries `TS8053`, and `package.json` says `0.1.0`, but no `typeshade` 0.1.0 is on npm. Artifacts that bundle the compiler are published: `@typeshade/mcp` 0.1.0 and 0.1.1 on npm (2026-09-23), and the `vscode-typeshade` extension 0.3.0 on the Visual Studio Marketplace, with compiler pin `3e1e8420` (2026-10-27; figures given by the second reviewer). They carry the `f32` default. Neither passes `deprecations`, so `TS8053` reached no user. The owner said on 2026-11-09 that these were test builds and that TypeShade has no official release (OD-6, proposed in pull request #1132). |
| F12 | fact      | Downstream grep of `u32(N)` / `i32(N)` in `*.ts` and `*.md`: typecv 24 hits at `5c3f8ce`, typeaudio 4 at `8bd1ab1`, typenn 0 at `3a7d66c`, radiance 0 at `3e4efb3`, vscode-typeshade 2 at `db3f417`, typeplot 130 at `9f20c12` (typeplot is not in `DOWNSTREAM_REPOS`). `TS8053` is named in vscode-typeshade (4 lines) and in the site (apps/typeshade/src/lib/error-codes.ts in typeshade/web at `990ec50`).                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| F13 | fact      | A module constant above 2^24 is rounded to `f32` today, also through a cast: `const PRIME = 2654435761; vi * u32(PRIME)` emits `const PRIME: f32 = 2654435761.0;`, whose `f32` value is 2654435840. `const K = 16777217; vi + u32(K)` emits `const K: f32 = 16777217.0;` (the `f32` value is 16777216). Both carry `TS8053` today.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| F14 | fact      | A local that nothing decides is an `f32` today: `let k = 7; let h = k / 2; return u32(f32(h) * 2.);` emits `var k: f32 = 7.0; var h: f32 = (k * 0.5);` (`h` is 3.5). `let c = 0; … c += 1; return f32(c);` emits `var c: f32 = 0.0;`. Both carry `TS8053`.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                |
| F15 | fact      | With the examples as they are on `main`, the only `TS8053` is `let calls = 0` in `examples/loop-on-cpu.shade.ts`, a module variable that `tally` writes with `calls += 1` and that no result reads.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| F16 | fact      | `TS8053` is the only warning `deprecations: true` reports today (`reportIntegerLiteralDeprecations` in `src/compiler/ts/source-file.ts`). An unannotated parameter is refused (`TS8002 Parameter "a" requires a TypeShade type annotation.`), so a value reaches a function only through a declared parameter.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| F17 | fact      | `let h = 3000000000; h += 1; return f32(h);` compiles today: `var h: f32 = 3000000000.0;`, with `TS8053`. An `i32` cannot hold 3000000000 (Rule 5.4).                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| F18 | fact      | `let p = 1; for (let j: u32 = 0; j < n; j++) { p *= 2; } return f32(p);` compiles today with `var p: f32 = 1.0;` and `TS8053`. The values under an `i32` (-2147483648 at n = 31, 0 at n ≥ 32) are WGSL's wrapping `i32` arithmetic (§1.8), not measured on a device.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| F19 | fact      | `function g() { return 16777217; } … return u32(g());` compiles today: `fn g() -> f32 { return 16777217.0; }`, with no `TS8053`. `export function g() { return 3; }` emits `fn g() -> f32`.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| F20 | fact      | `function h(a: u32): u32 { return a; }` and `let k = 7; const r = h(k); return r + k / 2;` compile today: `var k: u32 = 7u;` and `(r + (k / 2u))`, integer division. Measured on `984fa069`.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| F21 | fact      | With `function h(a: u32): u32`, each compiles today with no diagnostic: `let k = 7; h(k); k /= 2;` (`var k: u32 = 7u`, a `u32` division); `const k = 7; h(k); return f32(k / 2);` (`return 3.0;`); `const k = 7; let j: i32 = k; return f32(k / 2) + f32(j);` (`3.0 + f32(j)`); `const k = 7; const r = h(k); return r + k / 2;` (`r + 3u`); `const k = 7; h(k); return xs[k / 2];` (`xs[3u]`); `let k = 7; h(k); return vi / k;` (`vi / k`).                                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| F22 | fact      | `const K = 7;` with `x * (K / 3)` on `x: f64` emits `const K: f32 = 7.0;` and `vec2<f32>((K / 3.0), 0.0)`, the `f32` quotient. `const M = K / 3;` emits `const M: f32 = 2.3333333333333335;` and `vec2<f32>(M, 0.0)`. `class S { static K = 16777217; }` with `u32(S.K)` emits `const S_K: f32 = 16777217.0;`.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            |

### Alternatives

**Option A: item 5 only.** Rewrite the examples, surface §13 and the guides to the forms the
compiler accepts today. Change no rule.

- Cost to the author: the forms of F7 stay refused, and a default type stays to learn.
- Cost to the compiler: none beyond the text.
- OD check: reverses no entry. It meets OD-3 for the forms of item 5 only.

**Option B (chosen in its parts by the owner's decisions): items 1 to 5.**

- Cost to the author: nothing new to learn, and one rule less (the default type). The forms of
  F7 compile. An author who wants another type annotates, as today.
- Cost to the compiler: a new numeric type pass over the module and a change to the lowering
  order (item 1); one copy of a function for each result type its callers demand; a constant of
  no fixed type whose reads the compiler types and folds one by one; the choice of item 3; a
  per-reference hover table, copies and imports in the language service; the removal of
  `TS8053` and its tests; tests on both halves.
- Compatibility: the values of "Values that change" move. Otherwise item 1 decides only values
  whose integer uses are refused today, or whose float uses already take `f32` (inference,
  checked on the cases of F7, F9, F14 and F17).
- OD check: rests on OD-3 and OD-1 (below). Reverses no entry.

**Option C: refuse a written number that no use decides.** The owner's decision Q2 rules it out.
It is kept here as the record of the alternative.

## Decisions of the owner

The owner decided eleven questions on 2026-11-09, in the Claude Code session, in Korean. The
choices below are the owner's; the coordinator of the session relayed them.

- **Q1, the arithmetic of an expression of written numbers.** The owner chose "ECMAScript: 0.5".
  `1 / 2` is `0.5`. The compiler folds every literal-only expression with ECMAScript semantics.
  Under item 2 the emitters fold or inline, and never leave `K / 2` to WGSL.
  `let h = 3 / 2; h += i;` stays refused, because 1.5 does not fit an `i32`. The rejected side
  was WGSL's abstract arithmetic (`1 / 2` is `0`; §1.8, the rationale of Rule 5.1).
- **Q2, the type of a written number that no use decides.** The owner chose "자동추론으로"
  (automatic inference), and confirmed it as: the compiler infers a number's type from every
  place it reaches, including a function's result from its callers and a value passed on to
  where it is received; where truly nothing decides (for example an unused value), the
  compiler picks one silently, without asking the author; there is no default type the author
  has to learn. Items 1 and 3 carry this decision. It supersedes #148's `i32` default and
  retires `TS8053`. The rejected sides were a fixed `i32` default (#148), a fixed `f32` default
  and a refusal (Option C). The cost of this decision: the compiler's choice (`f32`, decision Q5) rounds
  past 2^24.
- **Q3, the hover at the declaration of a constant of no fixed type.** The owner chose "언어
  설명" (the language's description): at the declaration, hover shows TypeShade's own words, for
  example `const K = 3 (i32, u32, f32 or f64 where it is read)`; at a read, the compiler's type
  there. The rejected spelling was TypeScript's literal type, `const K: 3`. Its costs were that
  it is TypeScript's reading and not the language's (OD-1), and that it does not tell the author
  which types the reads take.
- **Q4, a constant that `f32` does not hold exactly.** The owner chose "바로 정확하게" (exact, at
  once). A constant above 2^24 read through a cast or beside an `f64` gives its exact value at
  once, with no warning release, because no version is published (F11; precedent 0131 and
  0132). The rejected sides were a Rule 13.10 window with a warning (4a) and a narrower item 2
  (4b). Decision Q9 confirms its basis.
- **Q5, how the compiler chooses a type that nothing decides.** The owner chose "f32 (추천)":
  option (b), `f32` wherever nothing decides. Today's values stay; no golden moves; the rounding
  past 2^24 is a cost of decision Q2. The rejected options were (a), by the operations (`i32` for
  an integer-only computation, which wraps past 2^31: `p *= 2` gives -2147483648 at n = 31 and 0
  at n ≥ 32, F18), and (c), by a proved range.
- **Q6, a value that an integer demand makes an integer and a `/` divides.** The owner chose
  "거부 (추천)": option (b), a refusal with `TS8003`, whose sentence names the fix. Example:
  `let k = 7; … xs[k]; … return f32(k / 2);` is refused. The rejected options were (a), the
  integer wins (`3`), and (c), two copies of `k`.
  On 2026-11-09 the owner was shown F20 (`function h(a: u32) {…} let k = 7; h(k);
return r + k / 2;`, which compiles today as `k / 2u`) and confirmed that it is refused (third
  review, S1).
- **Q7, the decimal point and a float-written constant.** The owner chose "상수만 확장 (추천)":
  option (c), extend item 2 only. A float-written `const` is a constant of no fixed type among
  `f32` and `f64`; `let k = 2.0` stays an `f32`, and Rule 5.5 for variables does not change. The
  rejected options were (a), keep both as today, and (b), extend items 1 and 2 to float-written
  numbers.
- **Q8, whether Q2 becomes an owner's decision entry.** The owner chose "기록" (record it). The
  session records decision Q2 as OD-7 in pull request #1132: a number's type is inferred from its
  uses; there is no default type to learn; the compiler's choice where nothing decides is `f32`;
  a value made an integer and then divided by `/` is refused.
- **Q9, whether the bundled artifacts count as published releases.** Asked about the artifacts of
  F11, the owner answered: "아직 정식 릴리즈 전이라 문제 없음 테스트용으로 한것뿐이라" (there is no
  official release yet, so there is no problem; those were only test builds). `vscode-typeshade`
  0.3.0 and `@typeshade/mcp` 0.1.x are test builds, TypeShade has no official release, and no
  warning window is owed. The session records it as OD-6 in pull request #1132. Rule 13.10 is
  amended to match (What it touches). The rejected outcome was a Rule 13.10 window for every
  value that changes.
- **Q10, a constant that an integer demand reaches and a `/` divides.** The owner chose "const도
  거부" (refuse a const too). A function-local or any other `const` that an integer demand reaches
  and that `/` divides is refused exactly as a `let` is (decision Q6).
  `function h(a: u32) {…} const k = 7; h(k); return f32(k / 2);` emits `3.0` today (F21) and is
  refused, not read as 3.5. The rejected options were the ECMAScript value 3.5 (the constant's
  abstract fold) and today's integer division.
- **Q11, when `/` is integer division.** The owner chose "선언된 정수만 허용" (allow only a declared
  integer). A `/` performs integer division only when one operand has an integer type the author
  wrote: a parameter, a builtin such as `vi: u32`, an annotated local, a field. Where the integer
  type came only from inference, the `/` is refused. `let k = 7; h(k); return vi / k;` stays
  allowed, as `vi / 7` is; `let k = 7; h(k); k /= 2;` is refused (`/=` counts as `/`). The
  rejected options were integer division for any integer operand, and refusal of every integer
  `/` that an inferred value takes part in.

## Owner's decisions

- **OD-3** (the language stays small; the compiler's work is not pushed onto the author). The
  proposal removes a reason to write a cast or a decimal point and removes the default type an
  author had to learn. It adds nothing an author writes.
- **OD-1** (TypeShade is a language of its own). The typing of a written number is the
  language's, read by its own compiler and language service, and not TypeScript's `number`.
  The declaration hover is in the language's words (decision Q3).
- **OD-4** (show the owner what changes). The examples, the table of forms and "Values that
  change" show each change before and after; the implementing pull request shows its value
  changes to the owner before the merge.
- **OD-6** (no official release yet; test builds owe no window) and **OD-7** (a number's type is
  inferred from its uses, with no default type to learn; `f32` where nothing decides; an
  integer then divided by `/` is refused). Both are proposed in pull request #1132 and are not
  on `main` at the time of writing. The value changes take effect without a warning window on
  the basis of OD-6. Items 1 to 3 carry OD-7.
- **OD-2** and **OD-5** are not touched.

The proposal reverses no entry.

## Why the compiler cannot do it

Not applicable: the proposal adds no author-facing name, no diagnostic code and no surface form.
It retires `TS8053`. It widens Rules 5.1, 5.2, 8.14 and 8.19 so that the compiler, not the
author, decides the type of a written number from every place it reaches. The compiler can do
this because each place is in the same program, with a type the front end already computes for
`TS8003`. The owner made the design choices (Q1 to Q11).

## Open items

The owner decided every question (Q1 to Q11). Two items remain, each with a default this draft
proposes. Neither needs the owner unless the owner wants another order or scope.

1. **Untyped array-literal elements once change 0114 S2 lands** (`const a = [1, 2, 3]; a[i] * x`).
   Proposed default: S2's element type follows Rule 5.1 as this change amends it, by S2's own
   text. An untyped array literal of integer-written elements bound to a `const` has one element
   type, decided by the reads of its elements as one value of item 1, and `f32` where nothing
   decides (decision Q5). Elements read at two types are refused with `TS8003`, because an array
   has one element type. Decisions Q6 and Q7 apply to the elements: an element made an integer by
   inference and divided by `/` is refused, and float-written elements stay floats. Reasons: S2
   already defers to Rule 5.1, so no second rule is needed; and OD-7 asks for inference wherever
   a number reaches. The implementation of S2 carries the work, and S2's pull request shows the
   owner one example before and after (OD-4).
2. **Item 5 ships first.** Proposed default: yes, in its own pull request, on today's compiler,
   with the retirement of `TS8053` in the same or an earlier pull request (item 5 gives the
   reasons). That pull request waits for the owner's "merge" (Approval and plan record).

## What it touches

- **Rule 5.1**: rewritten as items 1 to 3 and the division rule of item 1 say. Its last sentence ("Where no integer type is
  established, the literal must be an `f32`") and the paragraph "The default is _open_" are
  replaced by the compiler's choice of item 3 (`f32`, decision Q5) and the
  refusal of decision Q6. Its "Enforced by" adds the new tests.
- **Rule 5.2**: a read of a constant of no fixed type takes a typed peer's kind, as a written
  number does, including the `f64` lift (item 2).
- **Rule 5.5**: unchanged (decision Q7).
- **Rule 8.14**: its second sentence ("a written number is an `f32` by Rule 5.1") changes: a field
  initialized by an integer-written number takes its type from its uses (item 1).
- **Rule 8.19**: new text for a result that its callers decide, with one copy per result type and
  its naming (item 1).
- **Rule 8.9**: unchanged; the copies of Rule 8.19 are named as its instances are.
- **Rule 12.7**: the editor shows the compiler's type for a local, a field, a function's result
  and each read of a constant of no fixed type, and TypeShade's words at a declaration
  (decision Q3), as item 4 lists.
- **Rule 13.10**: only the edits the retirement of `TS8053` needs. Its "Derives from" and
  "Enforced by" name #148 and `src/compiler/ts/integer-literal-deprecation.test.ts`, which go. A
  test keeps `Verifies: Rule 13.10`: it asserts that `deprecations: true` moves no emitted byte and
  reports no warning on a program today. `reqs/rules/RULE-1310.md` follows. The sentence that no
  window is owed before the first official release (OD-6) is not part of this change. The
  session's coordinator opens it as its own pull request after #1132, with "official release"
  defined by an identifier there.
- **Surface §12**: a module `const` of a written number is a constant of no fixed type
  (integer-written: any scalar where read; float-written: `f32` or `f64` where read).
- **Surface §13**: rewritten for items 1 to 3; the snippets drop needless casts and decimal
  points (item 5); the paragraph "A window is open on the default (#148 …)" and its `TS8053`
  snippet go.
- **Surface §14**: an inferred result decided by its callers (the section that lists inferred
  results).
- **Surface §24**: a module variable initialized by an integer-written number takes its type
  from its uses.
- **Surface §26**: a field, and a static field, initialized by an integer-written number.
- **`docs/language-design.md` §14**: the #148 row leaves, because the decision is made. It is not
  a `**Rule**` paragraph.
- **`docs/roadmap.md` T15** and **`RELEASING.md` §7** (the open-window row): rewritten to say that
  change 0134 replaced the default and closed the window, and why (F11).
- **`docs/language-service-api.md`** (two lines) and **`docs/benchmark-typescript.md`** (line 24):
  the `TS8053` mentions go.
- **Codes**: `TS8053` is retired, and its number is not reused: `src/compiler/ts/codes.ts` (the
  entry and the header list of retired codes) and `CODE_GAPS` in `scripts/numbering.ts`.
  `TS8003` keeps its role for conflicting uses. No code is added.
- **Exports**: none change. `CompileOptions.deprecations`, `CompileTsSourceOptions.deprecations`
  and `CheckOptions.deprecations` stay, and their JSDoc stops naming `TS8053` (F16).
- **Examples**: the set of `examples/*.shade.ts` does not change. Their text drops needless
  casts and decimal points (item 5, with the order condition stated there). No golden moves
  for item 3 (decision Q5).
- **Names**: none.

Required evidence at implementation (not yet applicable): tests that read both halves on one
source for each row of the forms table (`compile()` emit or `TS8003`, editor `getDiagnostics`
and `getHover`); a test for each place of item 1; a test for each edge of item 2 (a cast, a
constant from a constant, an imported constant, a loop bound, a constant above 2^24 at its exact
value); a test for each case of item 3 (`f32` where nothing decides) and for F17; a test of the division rule in both halves, for each case of F20 and F21 and for `vi / k`; a test for a
function result decided by two callers and for one decided by none; a hover test for each case
of item 4; a CPU-oracle test against the GPU for each folded constant; the compile gate on both
targets; `src/language-service/expression-parity.test.ts` with no new divergence; the example
goldens re-baked and reviewed; the `CHANGELOG.md` entries of "Values that change".

### Draft impact estimate

- Known: item 5 touches about 1160 lines in 93 example files (F4).
- Known: no export or name changes. One code, `TS8053`, is retired.
- Estimate: item 1 is a new numeric type pass over the module and a change to the lowering
  order, so that a value's type is known before the lowering of the function that declares it.
  It is larger than change 0037, which extended a one-function inference by declared uses and
  said it was "not general inference through arithmetic". Size unknown.
- Estimate: item 2 is new work in the module-constant lowering, both emitters and the CPU
  oracle. Size unknown.
- Estimate: the language-service work of item 4 (a per-reference hover table, copies, imports)
  is new work in `src/language-service/hover.ts` and the shared analysis. Size unknown.
- Unknown: how many of the 60 `TS8053` lines of F4 item 1 decides, and how many go to item 3
  (F6).
- Downstream: the site and the editor rewrite text and remove `TS8053`; typecv and typeaudio may
  drop casts and review their constants above 2^24.

Decisions to resolve before acceptance: none. The two open items have proposed defaults (Open
items). The proposal is ready for acceptance on the owner's go-ahead.

### Independent review record

**First review.** Reviewer: an AI agent (Claude Code) that did not write this proposal, run by
the session's coordinator. Date: 2026-11-09. Revision reviewed: commit `39eff7be`. The reviewer
reproduced every measurement. Each finding and the author's answer:

1. **Blocking.** Item 2 changes values through a cast (`const PRIME = 2654435761; vi * u32(PRIME)`,
   `const K = 16777217`, `const K = -16777219; i32(K)`). Fixed: F13; the owner decided Q4;
   "Values that change" lists each case. A cast is a read, so a constant of no fixed type never
   needs the choice of item 3.
2. F11 was false: `0.1.0` is not published. Fixed: F11 records npm, tags and releases (and, after
   the second review, the bundled artifacts).
3. Q1 also bears on item 1. Fixed: the decision on Q1 states `let h = 3 / 2; h += i;` stays
   refused (F9).
4. Item 4 chose the declaration hover by itself. Fixed: Q3 went to the owner, who decided it.
5. Item 1's float-written initializers collided with Rule 5.5. Fixed: integer-written only; Q7
   asks the owner about the scope (decided: Q7 (c)).
6. The exclusions of changes 0036 and 0037 were not cited. Fixed: "Answers to changes 0036 and
   0037" below.
7. Item 2 edges were missing. Fixed: item 2 lists them; the loop bound is the second example.
8. Under Q1 Side 1, WGSL's own `const` would compute Side 2. Fixed: item 2 requires the emitters
   to fold or inline every read.
9. The text both kept #148 and asked the owner to confirm it. Superseded by decision Q2.
10. Bitwise and shift operators were not covered. Fixed: item 1 counts them.
11. Untyped array literal elements (0114 S2). Fixed: Open items, item 1, with a proposed
    default.
12. Front matter and approval. Fixed: `rules` adds `5.2`; the Approval and plan record says item
    5's pull request is not approved in advance.
13. OD-5 is on `main`. Fixed: "OD-2 and OD-5 are not touched".
14. "Parts the compiler cannot decide". Fixed: "design choices for the owner".
15. The baseline moved. Fixed: measurements repeated on `583891d2`.

**Second review.** Reviewer: an AI agent (Claude Code) that did not write this proposal, run by
the session's coordinator. Date: 2026-11-09. Revision reviewed: commit `c32d3cf1`. Each finding
and the author's answer:

- **B1 (blocking).** Item 3 made `let h = 3000000000; h += 1; return f32(h)` an `i32` that Rule
  5.4 refuses. Fixed: item 3 requires the choice to hold every known value, and takes `f32`
  otherwise; F17 records the measurement.
- **B2 (blocking, owner choice).** Item 3's rule was the author's own choice with observable
  results (`p *= 2` wraps at n = 31; `3 ** 20` gives -808182895), and "closest to ECMAScript"
  and "counts on" were false past 2^31. Fixed: Q5 presents (a) the rule, (b) `f32`, (c) by known
  range, recommends (b), and records the remaining cost as a cost of Q2; the false sentences are
  withdrawn; F18.
- **B3 (blocking).** Item 1 rewrites Rules 8.14 and 8.19 and surface §14, §24, §26. Fixed: added
  to the front matter; Rule 8.19's new text and the copy naming are described; Rule 8.9 is
  unchanged.
- **S1.** Function results were missing from "Values that change", and an exported function with
  no caller was not covered. Fixed: F19, "Values that change", and item 1 (reflection, host view,
  CPU tier read the Q5 choice).
- **S2.** Missing places and ambiguities. Fixed: item 1 adds builtin arguments, constructor
  arguments, conditional arms, object-literal fields and `==`; "an integer of no kind" is `i32`;
  a function-local `const` is item 2; a static field that no code writes is item 2, one that code
  writes is item 1.
- **S3 (owner choice).** The precedence of an integer demand and a `/`. Fixed: Q6, recommending a
  refusal.
- **S4 (correction).** The bundled artifacts were published. Fixed: F11; the owner decided Q9
  (test builds, no official release, OD-6), so decision Q4 stands. The `## [0.1.0]` heading of
  `CHANGELOG.md` does not make a release (OD-6). This proposal leaves that heading to a separate
  fix, because it is not part of this change.
- **S5.** Rule 13.10 needs a text change and keeps a test. Fixed: "What it touches", Rule 13.10,
  with the owner's answer (OD-6).
- **S6.** The applicability of the `TS8053` retirement was incomplete. Fixed: the document control
  table, "What it touches" and the vscode-typeshade downstream entry.
- **S7.** Item 5's "no golden moves" holds only before items 1 to 3. Fixed: item 5 states the
  order condition.
- **S8.** Hover gaps. Fixed: item 4 states the expected hover per case; the estimate adds the
  language-service work.
- **S9 (owner choice).** The decimal point as the `f32` mark. Fixed: Q7, with float-written
  constants.
- **N1.** Q3's spelling-1 costs. Fixed: recorded with the owner's decision.
- **N2.** Item 1 is a new type pass. Fixed: item 1 and the estimate say so.
- **N3.** Whether Q2 becomes an OD entry. Fixed: Q8.
- **N4.** The implementing pull request shows its value changes to the owner. Fixed: "Values that
  change" and the OD-4 entry.

After the second review, the owner decided Q5 to Q9.

**Third review.** Reviewer: an AI agent (Claude Code) that did not write this proposal, run by
the session's coordinator. Date: 2026-11-09. Revision reviewed: commit `9f00704c`. The owner
answered the review's two questions the same day (Q10, Q11). Each finding and the author's
answer:

- **B1 (blocking).** A function-local `const` that an integer demand reaches escaped the `/`
  refusal through item 2. Resolved by decision Q10: item 1's division rule covers a constant, F21
  lists the cases, "Values that change" lists them as newly refused, and "Answers to changes 0036
  and 0037" says a function-local `const` leaves their inference.
- **S1.** The owner had not seen F20. Fixed: the owner was shown F20 and confirmed the refusal
  (decision Q6); item 1 cites that in place of "because the reason is the same".
- **Q11 (owner question).** When `/` is integer division. Decided: only with an operand of a type
  the author wrote (decision Q11); item 1 states it; `vi / k` stays allowed and `k /= 2` is
  refused (F21).
- **S3.** The constant rows of "Values that change" were narrower than item 2. Fixed: one row for
  every constant of no fixed type whose ECMAScript value `f32` does not hold exactly, with the
  measured examples (F22).
- **S4.** An integer of no kind as `i32` could fail to hold a known value. Fixed: the compiler
  takes `u32` for a known non-negative value above the `i32` range, stated as its choice under
  OD-7.
- **S5.** Approval of the implementing pull requests. Fixed: each one that changes a value or
  newly refuses a program is not approved in advance ("Values that change", Approval and plan
  record).
- **S6.** The OD-6 sentence of Rule 13.10 belongs to its own change. Fixed: removed from this
  proposal; only the edits for the retirement of `TS8053` stay. The session's coordinator opens
  that pull request after #1132.
- **N1.** Hover wording was missing for three cases. Fixed: item 4 adds a float-written constant,
  a function its callers decide to one type, and a refused `/`.
- **N2.** Stale rows and order. Fixed: Date and attribution and Review baseline rows refreshed; F19
  before F20; Q1 to Q11 in order; the broken wrap in item 1 joined.
- **N4.** `scripts/changes.ts` gives no signal on a proposal-only diff ("no proposal needed").
  Kept as a check that ran; reported as not useful for this diff.
- **Open items.** Fixed: the S2 default says an array has one element type (read at two types is
  refused), that decisions Q6 and Q7 apply to elements, and that S2's pull request shows the owner
  an example; the item 5 default retires `TS8053` first or with item 5.

The revision that answers the third review has not been reviewed independently.

### Answers to changes 0036 and 0037

Changes 0036 and 0037 excluded these, and surface §13 states them:

- "Compound assignments and circular inference supply no demand." Item 1 lifts the first: a
  compound assignment beside a typed value states the value's type as a simple assignment does.
  A cycle still supplies no demand by itself: item 1 solves all values as one fixed point, and a
  cycle that reaches no typed peer goes to the compiler's choice of item 3, independent of
  source order.
- "This is not general inference through arithmetic" (change 0037). That was a scope limit, with
  no rule behind it. Item 1 is that general inference.
- "A module constant … keep[s] [its] existing rules." Item 2 changes that rule for a module
  constant of a written number.
- A function-local `const` initialized by an integer-written literal leaves the inference of
  changes 0036 and 0037: it becomes a constant of no fixed type (item 2). A `/` over it follows
  the division rule of item 1 (decision Q10).
- "Where no integer type is established, the `f32` default remains" (changes 0036 and 0037).
  Item 3 replaces the default with the compiler's choice, `f32` (decision Q5).
- Loop induction variables, explicit annotations, casts and float-written initializers keep
  their rules, as in 0036 and 0037.

### Approval and plan record

Accepted. The owner (Seungup) approved acceptance in the Claude Code session on 2026-11-09, in
Korean ("승인"), after the before and after forms and the decisions were shown (OD-4). The
approval is recorded by the merge of pull request #1121 with `status: accepted`; the approved
revision is this file as merged. Duration and cost are not estimated. The
owner's decisions on Q1 to Q11 are recorded under "Decisions of the owner". Item 5 changes how
authors write examples. Its implementing pull request is therefore not approved in advance, even
after acceptance: its body shows one example before and after, and it waits for the owner's
"merge" (`CLAUDE.md`, Merging). Each implementing pull request that changes a value or newly
refuses a program is not approved in advance either: its body shows each change before and
after, and it waits for the owner's "merge" (OD-4).

### Amendment A1. The owner's decisions on five questions of the implementation (2026-11-10)

The implementing agent measured 47 forms on `main` at `d238dc27`, in both halves, and found no
difference from "Today". It then found five places where this text has two readings, or leaves
a choice open. The owner decided each in the Claude Code session on 2026-11-10, after one
example of each option was shown (`OD-4`). Each decision is the agent's recommendation.

- [decision, owner, 2026-11-10] "x / N은 허용". A `/` on a constant of no fixed type. Item 2's
  edge says "a constant that some read makes an integer and that a `/` divides is refused". The
  Division paragraph says a `/` is refused "where the integer type of every operand came from
  inference". The Division paragraph holds. With `const N = 8;` that a loop bound reads as an
  integer, `x / N` with `x` a declared `f32` compiles as float division, and `N` is an `f32` at
  that read. `const HALF = N / 2;` is refused (`TS8003`): no operand has a declared type. The
  cost is recorded: an author who divides a loop-bound constant by a written number writes
  `const N: i32 = 8` or `f32(N)`. Item 2's edge sentence is read with this limit.
- [decision, owner, 2026-11-10] "쓰임에서 추론". The counter of an open `for` (change 0136).
  This text says loop induction variables keep their rules, and change 0136 says the
  integer-literal counter follows this proposal's rule. For a counted `for` the two agree, and
  nothing changes: an `i32`, or a `u32` against a `u32` bound. For a `for` that is not counted,
  the counter is a value of item 1 and takes its type from its uses (`OD-7`): in
  `let a = 0; for (let j = 0; ; j++) { a += j; if (a > x) { break; } }`, `j` is an `f32`. The
  tests of change 0136 that pin an `i32` counter on an open `for` are rewritten to this rule.
- [decision, owner, 2026-11-10] "사본마다 추론". A function whose `return` is a value of item
  1 and whose callers ask for two types. Rule 8.19's new text gives one copy for each result
  type. Each copy infers its own locals: in `function g() { let k = 0; k += 1; return k; }`,
  called as `vi + g()` and as `x * g()`, `k` is a `u32` in one copy and an `f32` in the other,
  and both calls compile (`OD-3`). The hover on `k` (item 4) names each type the copies give
  it.
- [decision, owner, 2026-11-10] "f32 선언 유지". The emitted text of a module constant of no
  fixed type. The compiler keeps the declaration `const K: f32 = 3.0;` and the name at each
  `f32` read, as today, and writes the value at a read of another type (`vi * 3u`, a cast, an
  `f64` read). The text never carries WGSL's untyped `const K = 3;`. A golden changes only
  where a row of "Values that change" applies.
- [decision, owner, 2026-11-10] "별도 PR로 옮기기". Item 5 beyond `examples/*.shade.ts`. The
  shader sources of `journeys/` and of `examples/hosts`, `examples/lib` and `examples/passes`
  (683 sites in 81 files at the measurement) move to the forms of item 5 in a pull request of
  their own, each file with the emit it had before. A literal whose respelling changes the
  emit stays as written (`f32(0.1)` in `journeys/f64-module-constants/constants.shade.ts`).
  Sources written inside tests stay as they are.
- Affects: no front-matter field. Rules 5.1, 8.14 and 8.19 and surface §13, §14, §24 and §26,
  which the front matter declares, carry these readings when items 1 to 3 are implemented.
- Status: `status: accepted` does not change.

### Amendment A2. The owner's decisions on the review of item 2 (2026-11-10)

Pull request #1184 implements item 2. An independent review of it at `827bc9e1` found programs
that this text does not decide, and one place where the delivered sentence differs from this
text. The owner decided each in the Claude Code session on 2026-11-10, after the programs and
their values on `main` and on the pull request were shown (`OD-4`). Each decision is the
agent's recommendation.

- [decision, owner, 2026-11-10] "캐스트도 세기". A cast is a read. With `const K = 7;`,
  `u32(K)` reads `K` as an integer, so `f32(u32(K)) + f32(K / 2)` is refused (`TS8003`), as the
  Division paragraph refuses `h(K); f32(K / 2)`.
- [decision, owner, 2026-11-10] "거부". A `/` that reaches such a constant through an operator,
  a builtin, a conditional or a derived constant. With `const k = 7; h(k);`, each of these
  computed 3 on `main` (the first computed 1) and would compute 3.5 (1.5) with no diagnostic:
  `(k % 4) / 2`, `max(k, 1) / 2`, `abs(k) / 2`, `(x > 0 ? k : 1) / 2`, `(k | 1) / 2`,
  `const m = k * 2;` then `m / 4`, `const m = k;` then `m / 2`. Each is refused (`TS8003`), for
  the reason of the direct `k / 2`: no operand of the `/` has a declared type. No program
  changes its value through a division without a diagnostic.
- [decision, owner, 2026-11-10] "거부". The same through a `let`. With
  `const k = 7; h(k); let y = k;`, `f32(y / 2)` computed 3 on `main`. It is refused
  (`TS8003`), as the derived constant is.
- [decision, owner, 2026-11-10] "규칙대로 두고 기록". Arithmetic that is not a division keeps
  Rule 5.1: each read takes the type the written number would take. With `const k = 7; h(k);`,
  `f32(k - 8)` is -1 (4294967295 on `main`) and `f32(k * 1000000000)` is 7000000000
  (2705032704 on `main`), as `f32(7 - 8)` and `f32(7 * 1000000000)` are. "Values that change"
  is read with these two rows.
- [decision, owner, 2026-11-10] "편집기를 컴파일러에 맞춤". A read in another file is a read.
  With `export const K = 7;` and `x * (K / 2)` in one file, and `vi * K` in a file that imports
  it, the program is refused (`TS8003`), and the editor and `tshc check` report what `compile()`
  reports (Rule 12.7).
- [decision, owner, 2026-11-10] "하나만, 수정안으로 기록". The sentence of the refused `/`.
  The Division paragraph says "The sentence names the two fixes". The review found places where
  one of the two fixes leaves another diagnostic, which Rule 12.5 forbids. The sentence names
  one fix, the one that compiles at that place. Where the other read is an integer position:
  `Write "const k: u32 = 7" for the integer division.` Elsewhere:
  `Write "f32(k) / 2" for the float division.`, with each such constant of the operand
  converted (`(f32(k) + 1) / 2`). A test applies the named fix and holds the result to compile
  in both halves. The Division paragraph's sentence about the two fixes is read with this
  limit.
- [decision, owner, 2026-11-10] "직접 쓴 형태도 컴파일". With `q: u32`, `q += K * 2` compiles
  (6) and the written `q += 3 * 2` is refused on `main`, while `q = q + 3 * 2` compiles. The
  written form is a defect of the compound assignment, which retargets one literal only. A pull
  request of its own fixes it. It is no part of this change.
- [decision, owner, 2026-11-10] "4a, 4b로 나누기". Items 1 and 3 are delivered in two pull
  requests. The first carries a function's `let`, the division refusals and the counter of an
  open `for`. The second carries module variables, class fields and a function's result that
  its callers decide. After the first, the rule text says which declarations still take `f32`.
- Correction of a measured fact. The implementing agent reported that the CPU oracle on `main`
  already computed the exact value of a constant. That holds for the `'f64'` precision oracle
  only. The `'f32'` precision oracle, which the gates hold against a device, recorded the
  rounded value (`const K = 16777217; vi + u32(K)` gave 16777216), as "Today" says.
- Affects: no front-matter field. Rule 5.1 and surface §12 and §13, which the front matter
  declares, carry these readings.
- Status: `status: accepted` does not change.

### Amendment A3. The owner's decisions on the second review of item 2 (2026-11-10)

A second independent review of pull request #1184 at `1abf8fbb` found that values still change
through a `/` with no diagnostic, along paths that Amendment A2 does not list, and that some
shapes this text accepts are refused. The owner decided each in the Claude Code session on
2026-11-10, after the programs and their values on `main` and on the pull request were shown
(`OD-4`). Each decision is the agent's recommendation.

- [decision, owner, 2026-11-10] "수용". Three refusals that the implementation drew from A2's
  sentence "No program changes its value through a division without a diagnostic", each an
  integer division on `main`: with `const k = 7; h(k);`, `let y = k; let z = y + 1;` then
  `z / 2`; `const m = max(k, 1);` then `m / 2`; `let y = k;` then `y /= 2`. Each is refused
  (`TS8003`).
- [decision, owner, 2026-11-10] "지금대로 두고 기록". A `let` that a constant initializes and
  that later takes another value (`let y = k; y = x;` then `y / 2`) stays refused, and a `let`
  that takes the constant only by a later assignment (`let y = x; y = k;` then `y / 2`) stays a
  float division, as on `main`. Item 1 takes this up again.
- [decision, owner, 2026-11-10] "먼저 별도 PR로 고치기". On `main` a scalar cast of a written
  number gives an untyped literal: `u32(7) / 2` is 3.5, and `xs[u32(7) / 2]` fails in the
  backend. A cast gives a value of its type, so `u32(7) / 2` is the integer division 3. A bug
  fix of its own fixes the written form first. Item 2 then reads `u32(K) / 2` the same way.
- [decision, owner, 2026-11-10] "보수적 추적 규칙". A value that comes from a constant of no
  fixed type carries that origin through every expression and binding: an operator, a builtin
  (`Math.*` and `select` included), `as`, `!`, a conditional, a derived constant, a `let`, the
  start of a loop counter, and the result of a function, a method, a getter or a closure that
  returns such a value. It loses that origin only where it passes a declared type: an
  annotation, a declared parameter, field or result, or a cast. A `/` whose operands have no
  declared type, and one of which carries the origin of a constant that some read makes an
  integer, is refused (`TS8003`). A loop counter whose start is such a constant keeps the type
  it has on `main`, as a counter bounded by one does.
- [decision, owner, 2026-11-10] "실수 나눗셈으로 허용". A `/` with a float-written literal or a
  float-written constant in either operand is a float division, and it is accepted: with `N`
  read as an integer elsewhere, `const STEP = 6.283185307179586 / N`, `TAU / N` and `1.0 / W`
  compile. This is the Division paragraph's reading: not every operand's integer type came from
  inference.
- [decision, owner, 2026-11-10] "4a와 이어서 머지". Without item 1, a `let` that a constant
  initializes takes `f32`, so uses that are no division and that compiled on `main` are refused
  (`let y = k;` then `vi + y`, `xs[y]`, `h(y)`). Item 1 types such a `let` from its uses. So the
  pull request of item 2 and the first pull request of items 1 and 3 merge one after the other,
  and `main` does not hold item 2 alone.
- Affects: no front-matter field. Rule 5.1 and surface §12 and §13, which the front matter
  declares, carry these readings.
- Status: `status: accepted` does not change.

### Amendment A4. The owner's decisions on the third review of item 2 (2026-11-10)

A third independent review of pull request #1184 at `345d3ae8` found three places that
Amendments A1 to A3 do not decide. The owner decided each in the Claude Code session on
2026-11-10, after the programs and their values on `main` and on the pull request were shown
(`OD-4`). Each decision is the agent's recommendation. A fourth decision of the same day, on the
counter, is recorded here too.

- [decision, owner, 2026-11-10] "`main`과 같이 u32 유지". A loop counter whose start is an
  expression over a constant of no fixed type, such as `const k = 7; h(k); for (let j = k + 1;
…)`, keeps the type it had on `main` (here `u32`), as A3 says for a counter that starts at the
  constant.
- [decision, owner, 2026-11-10] "선언된 타입으로 보기". A typed constructor (`vec3u(…)`,
  `vec2<u32>(…)`, and the same forms for `i32` and `f32`) is a declared type. Like a cast, it
  ends the origin that A3 carries: with `const k = 7; h(k);`, `f32(vec3u(k, 1, 2).x / 2)` is 3,
  as on `main`.
- [decision, owner, 2026-11-10] "거부 유지하고 목록에 기록". A generic parameter or result
  declares no type, so the origin passes through it: `id(k) / 2` with
  `function id<T>(a: T): T` is refused (`TS8003`). It compiled on `main` (3), and the pull
  request lists it among the programs newly refused.
- [decision, owner, 2026-11-10] "수용하고 수정안 A4로 기록". The quotient's own read is not
  another read. With `const K = 8;`, `let j: u32 = K / 2` is `4u`, as the written `8 / 2` is,
  and so are `h(K / 2)`, `vi + K / 2` and `u32(K / 2)`. A `/` is refused only where a read other
  than the one that holds the quotient makes the constant an integer.
- Affects: no front-matter field. Rule 5.1 and surface §12 and §13, which the front matter
  declares, carry these readings.
- Status: `status: accepted` does not change.

### Amendment A5. The owner's decisions on part 4b (2026-11-11)

Pull request #1264 delivers part 4b. Its first revision left choices that this text does not
decide, and an independent review of it at `d2296760` found defects. The owner decided each in
the Claude Code session on 2026-11-11, after the choices, their costs and one example each were
shown (`OD-4`).

- [decision, owner, 2026-11-11] "이 PR에서 모두 구현". The first revision covered a function
  declared at the top of a file or of a namespace only. A method, a getter, a static function, a
  local function, an arrow function and an instance of a generic function take their result from
  their calls too, in the same pull request, with copies and the inference of each copy. The
  copies of a generic function's instance are that instance's (Rule 8.9). This does not decide
  issue #1256 (the one decision of a `let` in a generic function's body).
- [decision, owner, 2026-11-11] "작성자 기본값 유지". The function keeps the `f32` result under its
  own name, and only the other types get named copies (`g_u32`). Item 1's text for Rule 8.19 names
  every copy after its type; Rule 8.19 and surface §14 are written with this reading.
- [decision, owner, 2026-11-11] "export는 f32 유지". A function the host calls (an export, a member
  of an exported class) keeps the `f32` result the host reads, also where the file's own calls ask
  one other type; those calls take the copy.
- [decision, owner, 2026-11-11] "거부 유지". A `/` over a call of a function that some call makes an
  integer is refused with `TS8003` and the one checked edit, whichever copy the call takes: with
  `x * g()` elsewhere, `f32(vi + g()) + f32(g() / 2)` is refused, and does not compute 3.5 through
  the `f32` copy. The meaning of a division does not depend on other lines (Amendment A2).
- Affects: no front-matter field. Rules 5.1 and 8.19 and surface §14, which the front matter
  declares, carry these readings.
- Status: `status: accepted` does not change.

### Amendment A6. The owner's decision on the named edit of a refused division (2026-11-12)

Pull request #1272 (issue #1261) refuses a `/` over a tree of written integers whose quotient is
no integer (D-b), as Amendment A2 refuses a `/` over a constant of no fixed type. Its ninth
independent review, at `f85c03f8`, found that the search for an edit across several refusals
could name an edit that does not compile, or a sentence that is false. The owner decided in the
Claude Code session on 2026-11-12, after the trade-off was shown (`OD-4`). The tenth and eleventh
reviews (`da92036b`, `56611e85`) fixed the implementation inside that decision. This amendment
records the decision and the readings the implementation needs.

- [decision, owner, 2026-11-12] "name only verified edits".
  - Each refused `/` of a module gets one edit. That covers a tree of written integers, a binding
    that holds one, and a constant of no fixed type.
  - The edit's type comes from the structure of the quotient's use:
    - a declared `let`, a parameter, a result, or a vector constructor;
    - a field of an object literal, by the field's declared type;
    - a typed peer, by its written or inferred type, and the target of an assignment;
    - an index or a bit operator, which takes an integer of either type, through to the place
      where its result flows;
    - a chain of `let`s;
    - the callers of a function with no result type.
  - Where no position decides, the edit is `f32` (Amendment A2).
  - Every edit is made at once, and the module is compiled once. The edits are named only when
    that compile adds no error at a new place. A type error where a quotient flows counts even
    where the unedited program gives it too.
  - If the first set adds an error, one more set is compiled. In it, a refusal that only an
    integer of either type decides takes `u32`, and a refusal that nothing decides takes `i32`.
  - Otherwise, or where one quotient flows to two types or to a place the walk cannot follow, no
    refusal of the module names an edit.
  - At most two edited programs are compiled a module, in `compile()` and in the editor alike.
- [reading, 2026-11-12] The export boundary. An exported function keeps the `f32` result the
  host reads (Amendment A5, "export는 f32 유지"). Every export form counts: `export function g`,
  `export { g }` before or after the declaration, `export { g as h }`, and a re-export, which
  reaches the function through its file's export. A quotient that flows into an exported
  function's result is decided by that `f32`, and no edit changes an exported result. A call from
  another file of a program reaches the function through its export, so the walk stops there. A
  generic function's result is not followed, so a quotient that flows there names no edit.
- [reading, 2026-11-13] An exported constant whose own file refuses its quotient keeps the `f32`
  its importers read, as an exported function's result does (Amendment A5). Only that case: a
  constant of another file of a program is reached through its export, and a refused quotient
  there (`export const LQ = (1|2)/2`) is refused in its own file, with the float edit, and leaves
  the constant an `f32`. Any other exported constant is read as it is: `export const LK = 1 | 2`
  is the integer 3 (a tree, F7), and `export const LB = 0xF0000000 | 0` holds its two readings
  (D2). An importer's mismatch
  (`ii + LQ` in an `i32` function) is the importer's own mistake, the same in `compile()` and in
  the editor, and the importer names no edit that lands in another file. The fourteenth review
  of #1272, F5.
- [reading, 2026-11-13] A function's result carries the origin of what it returns. A function
  with no written result whose returns are integers only by a bit operator (a tree, a binding of
  the function that holds one, a builtin over one: `return 6 ^ 3`, `let x = 6 ^ 3; return x`,
  `return abs(6 ^ 3)`) gives a result that is one too, through a `let`, `abs`, `min`, `sign`,
  `select` and `?:`, for an exported function (whose module calls read its integer copy) and for
  an imported one. So `let a = gg(); a / 2` is refused, as `let a = abs(6 ^ 3); a / 2` is. A
  generic function whose result is its parameter (`function id<T>(a: T): T`) gives its argument's
  origin and its argument's two readings (D2). A shift's origin is its left operand's, whatever
  its amount is (`(1 << 3) << vi`, `gg() << vi`), as its type is. The fourteenth review of #1272,
  F1 and F3, and what its differential test found.
- [reading, 2026-11-13] A module constant whose root is `|`, `&` or `^` over written integers
  (`const K = 1 | 2`) is their integer, as one whose root is `<<` is (`const K = 1 << 1`): one
  tree. It kept the `f32` 3.0 of `main`, so `ii + K` was refused, `f + K` accepted, and `K / 2`
  called `K` an integer. Beside an `f32` it is now refused (decision 1 of #1272). The fourteenth
  review of #1272, F7.
- [reading, 2026-11-12] A written conversion decides the division (decision Q11). A conversion the
  author writes on an operand states its type, also inside the operand's arithmetic. This covers
  `(1 | 2) / i32(2)`, `(1 | 2) / (i32(2) + 1)` and `a /= i32(2)`, and the `/` is that type's
  division. A builtin carries its arguments' origin, as it carries a constant's (Amendment A3).
  So `(1 | 2) / abs(1 << 1)` stays refused.
- [reading, 2026-11-12] A variable whose type its uses decide states no type. A `/` over values
  that are integers only by inference, stored back into such a variable, stays refused:
  `let a = 1 | 2; a = a / 2;` and `a /= K` with `const K = 4` (in a module, a function or
  another file). A read of a constant of no fixed type is its written number, so it states no
  type either.
- [decision, owner, 2026-11-12] D-b truncation, "이대로". A position that states an integer type
  reads a quotient that is no integer truncated toward zero, as Amendment A4 reads one: a
  declaration, a parameter, a result, `i32(…)`, `u32(…)`, and an index (which takes either
  integer type). `let j: i32 = (5 | 0) / 2` is 2. A comparison beside a peer that states no type,
  or beside an `f32`, reads the exact value. Every other position refuses it. The owner kept this
  scope of D-b on 2026-11-12.
- [decision, owner, 2026-11-12] A comparison beside a typed integer, "문서를 코드에 맞춤". A
  comparison whose other operand is a typed `i32` or `u32` states the integer division, so it is
  refused as an arithmetic operand beside that peer is, and names a verified edit:
  `(5 | 0) / 2 > ii` is refused with `Write "i32(5|0)/2" for the integer division.` Beside a
  written number, a constant of no fixed type or an `f32` it reads the exact value:
  `(5 | 0) / 2 > 2` is true and `(5 | 0) / 2 > f` compares 2.5 with `f`. The owner chose the
  text to follow the code on 2026-11-12.
- [reading, 2026-11-12] A compound assignment is no position that states a type for its right
  side: `g *= (5 | 0) / 2` is `g = g * ((5 | 0) / 2)`, whose quotient is an operand beside `g`,
  so it is refused as the written-out form is, with a verified edit. This holds for a variable,
  an array element, a field and a component.
- [decision, owner, 2026-11-12] D2, the two readings of a tree. A tree of written integers whose
  root bit operator reads a written number only a `u32` holds is that `u32`'s bits
  (`3000000000 | 0` is 3000000000, change 0134 item 1), and its TypeScript value is ToInt32 of
  them (-1294967296).
  - Beside a typed `u32`, `+`, `-`, `*`, `&`, `|`, `^`, `<<` and `~` read the bits. They agree with
    TypeScript's value modulo 2^32, so they compile. Beside a typed `i32` the tree is ToInt32 of
    its bits, which is TypeScript's value.
  - Every other operation whose result differs between the two is refused: `/`, `%`, a
    comparison, `max`, `min`, `clamp`, `abs`, `sign`, `f32()`, `>>` by an amount that is no
    written number, `/=`, `%=` and `>>=`, and the result of an exported function, which the host
    reads. The same holds through a binding and every path that carries the value with no
    declared type: `let b = a`, `?:`, `select`, a function's result, a generic function's
    result, a module `let`, arithmetic over a written number (`let c = a + 0`), a compound
    assignment (`s += a`) and a plain assignment to a variable with no written type
    (`a = 3000000000 | 0`, also inside `for` and `if`, and to a module `let`). An annotation ends
    the origin: `let x: u32 = 3000000000 | 0` is a `u32`.
  - A binding that holds two readings is no tree a typed `i32` peer retypes: in `min`, `max` and
    `clamp` beside one it is refused, and the edit takes TypeScript's value, `i32(a)`.
  - The sentence names `u32(…)`, the owner's edit:
    `"3000000000|0" is 3000000000 on its u32 bits and -1294967296 in TypeScript, so the "/" does not say which value it means. Write "u32(3000000000|0)" for the u32 value.`
  - The edit is verified with the module's other edits, as every named edit is ("name only
    verified edits"). Its form follows the structure: `u32(…)` beside a `u32` and where the value
    flows to one; `i32(…)`, which is TypeScript's value, where it flows to an `i32` or into
    `f32()`; the declaration of an assignment's target with its type
    (`let a: u32 = 3000000000 | 0`), since a conversion cannot stand as a target; and the
    declaration of a constant of no fixed type with its type (`const K: u32 = 3000000000 | 0`),
    since a conversion of a constant reads its TypeScript value. A constant of another file names
    no edit. Where no form compiles, in a module where refusals conflict the sentence ends with
    `Write u32(…) or i32(…) around "a" to choose its value.` (D4). In a module with this one
    refusal, whose positions ask one type, it names no form: the sentence states the two readings
    and stops. The fourteenth review of #1272, F4.
  - Beside an `f32` the tree is an integer beside a float, refused as such (decision 1 of #1272),
    not by this sentence. A refused `/` of a binding with two readings by written numbers is
    D-b's refusal, whose float edit reads TypeScript's value: `f32(i32(a)) / 2`.
  - This replaces this amendment's earlier wording, which read the refusal under `/`, `%` and a
    comparison as a reading of the owner's decision of 2026-11-11 on a `>>` root.
- [reading, 2026-11-13] Every edit a refusal names is verified ("name only verified edits"),
  the edit of a `>>` over a written `u32` (`Write "u32(0xF0000000) >> 28" for the u32 shift.`)
  and the value forms (`Write the u32 with the same bits, 0xffffffff.`, `Write the i32 with the
same bits, -2147483648, or declare a u32.`) as the others are. Each is compiled with the
  module's other edits, and named only where that adds no error. Otherwise the sentence states
  what is true and stops: `ii + (0xF0000000 >> 28)` names no `u32` form, and
  `i += (1 << 30) * 2` names no value form while #1274 stands. The fourteenth review of #1272,
  F6.
- [decision, owner, 2026-11-12] D3. `f32((K | 0) / 2)` with `const K = 4` stays refused (Amendment
  A2, OD-7). `K | 0` reads `K` as an integer, and Amendment A2 refuses a `/` over such a constant
  whatever its quotient is, as it refuses `const HALF = N / 2` with `const N = 8`.
- [decision, owner, 2026-11-12] D4. In a module where two refusals conflict, the text that names
  no edit stands as it is. It tells how to choose the division's type, and the conflict that
  remains is the author's own mistake.
- [decision, owner, 2026-11-13] No wrap that would not choose the division, "그 경우 감싸기 안
  제시". Where the structure shows that a wrap the sentence would offer does not choose the
  division, the sentence offers no wrap and says what is true:
  `Declare the type of the division's operands to choose it.` The forms are:
  - an `f32(…)` wrap whose quotient a bit operator reads (`(K >> 4) | (-(M / 9))`);
  - an `i32(…)` or `u32(…)` wrap of a divisor whose integer quotient is 0 (`9 / ((5|0) / k)` with
    `const k = 7`);
  - a `u32(…)` wrap whose quotient a unary minus reads (`-((~(1|2)) / 7)`);
  - a constant's sentence (Amendment A2) over a division that holds a tree too, which wrapping the
    constant leaves undecided (`(-(5|0)) / (c ? (-7|0) : k)`).
    The check compiles nothing more: at most two edited programs a module stay the bound. Found by
    the differential test of #1272 (six programs in 12,132), decided by the owner on 2026-11-13.
- [decision, owner, 2026-11-13] E2: the `?:` form offers its wraps again. The form "an operand
  that is a `?:` with one typed arm" is removed from the forms above: its premise was false, since
  wrapping the other operand (`i32(-(5|0))` in `(-(5|0)) / (c ? (-7|0) : i32(k))`) chooses the
  division. The other four forms stay, and a sentence offers only wraps that choose the division.
- [decision, owner, 2026-11-13] E1, "증명 못 하면 추론으로 봄". The default is inverted: only a
  type the author wrote counts as declared, which is an annotation, a written result type, an
  `i32()`, `u32()` or `f32()` conversion, or a typed parameter, field or element. Every other
  integer is an integer by inference, refused at `/` (D-b) and read with its two readings under
  D2, unless its origin is proven. These are not proven: the result of a call of any kind (mixed
  returns, an arrow, a local function, a method, a getter, a closure), a generic result, a module
  `let`, and a read of a variable assigned anywhere. The two readings of a variable are those of
  every value stored in it wherever it is stored (a module `let` set in another function, a
  reassignment, a compound assignment); those of a call are those of every return, or of every
  argument of a generic. So `function g(c: bool) { if (c) { return 6^3; } return 5; }` gives
  `f32(g(vi > 3) / 2)` the refusal `Write "f32(g(vi > 3)) / 2" for the float division.`, where it
  was 2 (`main` and TypeScript gave 2.5), and `let M = 4; function setm() { M = 3000000000|0; }`
  gives `M / vi` the D2 refusal. A function with a written result type gives a declared type:
  `function h(): i32 { return 5; }` keeps `h() / 2` the `i32` division (decision Q11). This ends
  the tracking of each path that kept missing cases (the fifteenth review of #1272).
- [decision, owner, 2026-11-13] E3, "거부 수용, 목록과 문구 보완". The scope of F7 is accepted: a
  module `const K = 1 | 2` and a local tree are integers, so a position that takes an `f32` refuses
  them (decision 1 of #1272): `return K` in an `f32` function, `let x: f32 = K`, `h(K)` with an
  `f32` parameter, `sin(K)`, `K * 0.5`, `vec3(K, 0.5, 1.0)`, `vec2(6 ^ 3, 1)`, `vec2(f, 6 ^ 3)` and
  `max(6 ^ 3, 1.5)`. Each such refusal names the tree and gives an edit verified with the module's
  others: `"K" is an integer by its bit operator, and this position takes an f32. Write "f32(K)" for the float value.`
  Where the edit does not verify, the sentence stops after its first clause.
- [reading, 2026-11-13] The check of a module's edits compiles an edited copy of a linked program
  on its own, and knows the program's exported constants: an importer's edit that leaves the
  importer's own mismatch with an exported constant is not named (the export boundary above).
- The sentences of a refusal that names no edit. Each names the operands to wrap, and lists only
  the types the quotient's positions take:
  - `Write i32(…), u32(…) or f32(…) around "1 | 2" to choose the division.`, or
    `Write i32(…) or f32(…) around each of "1|2" and "1<<2" to choose the division.`;
  - an operand with two readings (D2) is offered as `f32(i32(…))`, whose float is TypeScript's
    value: `Write i32(…) or f32(i32(…)) around "0x80000000|1" to choose the division.`;
  - for a `/=`: `Declare "a" with i32 or u32 to choose the division.`, and over a constant of no
    fixed type `Declare "y" with i32, u32 or f32 to choose the division.`;
  - for an operand no integer type holds, where the positions take an `f32`, the float form,
    which is the one form that chooses the division (another mistake of the module may remain):
    `No integer type holds "(1<<30)*4" (4294967296), so only the float division chooses it: write "f32(4294967296)/3".`
  - for such an operand where the positions take only integers, no form:
    `No integer type holds "(1<<30)*4" (4294967296), and the quotient is read as an integer here, so no division of it computes this value.`
- Disposition: made part of the approved text by this amendment. For every refused `/`, it
  replaces two things: the check of each edit alone, and the edit that adds fewest errors (the
  third and fifth reviews of #1184). The cost: where refusals interfere, no refusal names an
  edit, even one whose own edit would compile.
- Affects: no front-matter field. Rules 5.1 and 12.7 carry these readings, and the front matter
  declares both. Surface §13, which the front matter declares, says the same. The sentences
  follow Rule 12.5.
- Status: `status: accepted` does not change.

### Amendment A7. The owner's decisions on values the compiler cannot prove (2026-11-16 and 2026-11-17)

Issues #1299 and #1319 found that the D2 walk of Amendment A6 changed values silently. Pull
request #1304 (merged as `97acd619`, 2026-11-16) and pull request #1322 (merged as
`f149b403`, 2026-11-17) restore D2 as Amendment A6 states it. Their reviews left choices that
this text did not decide. The owner decided each in the Claude Code session, after the choices,
their costs and one example each were shown (`OD-4`). This amendment records the decisions and
the readings the code on `main` at `93c3d247` carries. The decision "name only verified edits"
and its readings are in Amendment A6 and are not repeated here.

- [decision, owner, 2026-11-16] "거부: 적은 타입만 인정" (pull request #1304). Only a type the
  author wrote makes a typed peer of a tree. A binding with no written type is no typed peer,
  whatever value it holds. With `let a = (0xF0000000|0);`, `let b = vi; return f32(a + b);` is
  refused. `let b: u32 = vi; return f32(a + b);` is accepted, as D2 says.
- [decision, owner, 2026-11-16] "증명 못 하면 거부 + 메모" (pull request #1304). A value the walk
  cannot prove is refused, and is never accepted. These cases are unproven:
  - a bound: more than 32 values for one node, more than 24 rounds of a group of variables that
    read one another, the work limit, or a stack overflow;
  - a node kind the walk does not know, where a tree can reach it;
  - a store the walk cannot read, beside a tree;
  - a builtin other than `abs`, `min`, `max`, `clamp` and `sign` over a tree.

  The walk is memoized per file. It finds once what a tree can reach, and does not walk a node
  that no tree reaches. A store that reads its own variable reads its earlier value.

- [decision, owner, 2026-11-16] "수정 후 문구 승인" (pull request #1304). The code stays `TS8003`,
  and the edit is verified as Amendment A6 says. The sentence of an unproven value is:
  `The compiler cannot prove that the u32 bits and the TypeScript value of "a + b" agree, so the "f32()" does not say which value it means. Write "i32(a + b)" for the i32 value.`
- [decision, owner, 2026-11-16] "B1·B2·D는 #1304, C는 #1309와 함께". Pull request #1304 delivers
  three readings:
  - B1. A type annotation that the editor's projection writes into an open import is no written
    type. The linked compile marks those annotations, so the editor refuses what `compile()`
    refuses (Rule 12.7).
  - B2. A mask over an unproven value stays unproven. A mask over proven readings is computed:
    `(a & 0xFF) + 1` compiles to 1.
  - D. An element of a destructuring pattern that a tree reaches is unproven
    (`let [a] = [tree]`, `let { v } = s` after `s.v = tree`).

  C, a computed number past `i32` that reaches a bit operator through a variable
  (`const c = 2e9 + 2e9; let d = c | 0; f32(d + d)`), was open with issue #1309 when this
  amendment was written. Pull request #1358 (merged as `b9497706`, 2026-11-23) implements it
  (Amendment A8).

- [decision, owner, 2026-11-16] "두 값 유지, 다르면 거부". The result of `+`, `-`, `*`, `&`, `|`,
  `^`, `<<` and `~` over a tree beside a typed `u32` keeps the tree's two readings. A later
  `f32()`, comparison or `/` whose result differs between them is to be refused with the D2
  sentence. `a + vi` alone still compiles, as D2 says. Status: implemented by pull request #1356
  (issue #1307, merged as `d408254c`, 2026-11-18). On `main` at `93c3d247`, `f32(a + vi)` read
  the `u32` bits (4026531847, TypeScript -268435449). On `main` at `b9497706` it is refused with
  the sentence below and the edit `i32(a + vi)`. Rule 5.1 and surface §13 state this decision
  (Amendment A8).
- [decision, owner, 2026-11-17] "거부: let b = vi와 같게" (pull request #1322). A class field with
  no written type is no typed peer, as `let b = vi` is not. With `s.v = vi`, `f32(a + s.v)` is
  refused with the sentence above. A field with a written `u32` is a typed peer
  (`v: u32 = 0` gives 4026531847).
- [decision, owner, 2026-11-17] "단순 규칙: 타입 없는 필드는 항상 증명 못 함" (pull request #1322).
  This replaces the tracking of each value an untyped field can hold:
  - A field with no written type is unproven where the walk reads it: beside a tree, or in a
    position D2 reads (`f32()`, a comparison, `/`, `%`, the builtins). This holds through a
    property access, an element of an object pattern, `this`, a base class and a parameter or
    variable of a written struct type.
  - An object literal's property is a store by name into every untyped field of that name.
  - A type parameter names no class. Its fields are read by name, and an untyped field of that
    name is unproven.
  - A read whose member the source does not state (`(vi > 2 ? s : s).v`) is unproven where some
    untyped field has its name.
  - An unproven value beside a typed peer stays unproven (`f32(s.v + vi)`).
  - An untyped numeric field in an expression that no tree reaches is unchanged:
    `s.v = 5; f32(s.v / 2)` is 2.5.
  - Cost recorded: four programs that compiled with the right value are refused. An example is
    `let a = (0xF0000000|0); s.v = 5; f32((a & 0xFF) + s.v)`, which gave 5.
- [decision, owner, 2026-11-17] "변환식도 적은 타입" (pull request #1322). A field whose
  initializer is a written conversion or a value-type constructor has a written type, as an
  annotation gives one: `v = u32(0)` is a `u32` field, and `p = vec2u(0, 0)` is a `vec2u` field. A
  field initialized by a written number (`v = 0`) has no written type.
- [reading, 2026-11-17] E1's list of written types (Amendment A6) gains one item: a field
  initializer that is a written conversion or value-type constructor. A call through a field
  that holds a function has a written result where the field's written function type or its
  arrow writes the result (`m = (x: i32): i32 => x`).
- Example, before and after (pull request #1322, case 1):

  ```ts
  class Q { v: i32 = 0; }
  class S2 { v = 0; w = 0; }
  // in t:
  let s = new S2(); s.v = (0xF0000000|0); let { v } = s; return f32(v + v);
  ```

  - Before (`97acd619`): accepted in both halves, 3758096384. TypeScript gives -536870912.
  - After (`main` at `93c3d247`): refused in both halves with
    `TS8003: The compiler cannot prove that the u32 bits and the TypeScript value of "v + v" agree, so the "f32()" does not say which value it means. Write "i32(v + v)" for the i32 value.`
    The edit `f32(i32(v + v))` compiles to -536870912.

- Disposition: made part of the approved text by this amendment. "두 값 유지, 다르면 거부" and C
  were open with issues #1307 and #1309 when this amendment was written. Pull requests #1356 and
  #1358 implement them, and Amendment A8 records the decisions their reviews needed.
- Affects: no front-matter field. Rules 5.1 and 12.7 and surface §13, which the front matter
  declares, carry these readings. The sentence follows Rule 12.5.
- Status: `status: accepted` does not change.

### Amendment A8. The owner's decisions on the bug fixes of the two readings (2026-11-17 to 2026-11-23)

Four bug fixes restore D2 and D-b as Amendments A2 to A7 state them. They are pull request
#1355 (issue #1320, merged as `d856067e`, 2026-11-17), pull request #1354 (issue #1331, merged
as `52f9265d`, 2026-11-18), pull request #1356 (issue #1307, merged as `d408254c`, 2026-11-18)
and pull request #1358 (issue #1309, merged as `b9497706`, 2026-11-23). Their reviews left
choices that this text did not decide. The owner decided each in the Claude Code session, after
the agent showed the choices, their costs and one example each (`OD-4`). This amendment records
each decision with the pull request or issue it came from, and its status on `main` at
`b9497706`, or at `f2dd46a1`, `2c43206b` and `34d65efd` for the decision on #1363. Where the
owner's own words are not recorded, the quotation is the agent's English wording of the option
the owner chose, as the pull request or the issue records it. Each program below is the body of
`export function t(ii: i32, vi: u32, f: f32): f32` unless it names another result, with
`ii = -3` and `vi = 7`.

- [decision, owner, 2026-11-17] "좁게: 트리에서 나온 정수만" (issue #1309, pull request #1358).
  The scope of #1309 is narrow. Only an integer that comes out of a tree, a bit operator over
  operands with no written type, starts a signed `i32` tree. Such an integer keeps two readings,
  its wrapped `i32` bits and TypeScript's value, through a binding, an accumulator, `+`, `-`,
  `*`, `<<` and unary minus. A bit operator and `| 0` over it agree with TypeScript (ToInt32), so
  they compile. A D2 reader refuses it unless the walk proves its range, by a constant fold or by
  a constant trip count. The refusal is the approved A7 sentence with the edit `i32(…)`.
  - A bit operator over an operand of a written type (`vi & 1`) gives that type and starts no
    tree.
  - A computed number past `i32` that reaches a bit operator through a variable starts a `u32`
    tree, as a written one does. This is C of Amendment A7.
  - [reading, 2026-11-18] A loop with a constant trip count bounds the values of a variable
    where its stores, its initializer included, run at most 24 times in all.
  - Example: `let a = 1 << 31; return f32(a + a);` was 0 on `main` at `7513a9af` (TypeScript
    -4294967296). It is refused, and the edit `f32(i32(a + a))` compiles to 0.
  - Cost recorded (pull request #1358): `s += (1|2)` forty times (120) is refused, past the 24
    stores the walk follows. An accumulator in a `while` loop or in a loop with no written bound
    is refused. `let a = 3|0; f32((a << vi) + 0)` (384) is refused.
  - Status: implemented by #1358.
- [decision, owner, 2026-11-17] "TypeScript 값으로" (issue #1320, pull request #1355). A position
  that states an integer type reads a quotient over integers by inference (D-b) as the integer
  division of the operands' own integer type, truncated toward zero, and never through `f32`.
  `i32()` and `u32()` then convert it as ToInt32 and ToUint32 do. A divisor that is zero at run
  time gives TypeScript's value, which is 0, and not WGSL's `x / 0 = x`.
  - This changes the rationale of Rule 7.4 for these quotients. Rule 7.4 says that a run-time
    divisor takes WGSL's answer on every target. A divisor the compiler proves zero stays
    refused (Rule 7.4). A division whose operands have a written integer type keeps WGSL's
    `x / 0 = x`.
  - Example (with `function gg() { return 5 | 0; }`, result `i32`):
    `let a = (-7|0); let z = gg() - 5; return i32(a / z);` was -2147483648 on `main` at
    `7513a9af`. It is 0 on `main` at `b9497706`, as TypeScript gives.
  - Status: implemented by #1355. The deviation of issue #1403 was open when this amendment was
    written: with operands of two integer types the quotient was computed through `f32`. With
    `function pass(v: u32) { return v; }` and `vi = 3`,
    `let a = (-7|0); let b = pass(vi); return u32(a / b);` (result `u32`) emitted
    `u32(f32(a) / f32(b))` and gave 0, where TypeScript gives 4294967294. Amendment A9 records
    that #1465 (merged as `9c47626a`) implements it.
- [decision, owner, 2026-11-17] The scope of the conversion (issue #1320, pull request #1355),
  recorded as "Only `i32()` and `u32()` convert a quotient across integer types". A declaration,
  a parameter or a result of the other integer type stays refused with its verified edit.
  - Example (result `u32`): `let a = (-7|0); return u32(a / 2);` was 0 on `main` at
    `7513a9af`, and is 4294967293, as TypeScript gives.
    `let a = (-7|0); let j: u32 = a / 2; return j;` stays refused, before and after, with
    `"a" is an integer by its bit operator, and no operand of "a / 2" has a declared type, so the "/" does not say which division it is. Write "u32(a) / 2" for the integer division.`
  - Status: implemented by #1355. The deviation of issue #1403 is closed by #1465, as for the
    decision above.
- [decision, owner, 2026-11-17] A mask of low bits (issue #1307, pull request #1356). A result
  beside a typed `u32` keeps its two readings ("두 값 유지, 다르면 거부", Amendment A7). A mask
  of low bits makes the two readings agree, so the masked value is accepted:
  `f32((a + b) & 0xFF)` with `let b: u32 = vi`.
  - [reading, 2026-11-17] A masked value carries the largest value it can take. `+`, `*`, `&`,
    `|`, `^`, `<<` and `>>` by written amounts keep it agreeing while that bound stays at most
    2^31 - 1. A mask over an unproven value stays unproven (B2 of Amendment A7).
  - Example, after `let a = (0xF0000000|0);`: `return f32(a + vi);` was 4026531847 on `main` at
    `7513a9af` (TypeScript -268435449). It is refused with
    `The compiler cannot prove that the u32 bits and the TypeScript value of "a + vi" agree, so the "f32()" does not say which value it means. Write "i32(a + vi)" for the i32 value.`
    `return f32((a + vi) & 0xFF);` is 7, before and after.
  - Status: implemented by #1356.
- [decision, owner, 2026-11-17] D2 holds over the D-b truncation of Amendment A6 (issue #1363).
  A `/` over a binding of a `u32` tree, in a position that states `u32`, is refused with the
  approved A7 sentence and a verified edit. The compiler cannot prove that the two readings
  agree. An example, with result `u32`: `let c = (3000000000|0); let d = c; return d / 7;`.
  - Status: implemented by #1409 (issue #1363, merged as `f2dd46a1`, 2026-11-23). On `main` at
    `b9497706` the example compiled to 428571428. TypeScript gives -184995328, which a `u32`
    stores as 4109971968. On `main` at `e7a11cef` both halves refuse it with
    `"d" is 3000000000 on its u32 bits and -1294967296 in TypeScript, so the "/" does not say which value it means. Write "u32(d)" for the u32 value.`
    The edit `u32(d) / 7` compiles to 428571428. The D2 refusal holds where a `u32` result or
    annotation, `u32()` or `i32()` reads the quotient. An `i32` result or annotation, `f32()` and
    an operand of another operator keep the D-b refusal: `f32(d / 7)` names the edit
    `f32(i32(d)) / 7`.
    Rule 5.1 and surface §13 state this decision.
  - Issue #1412, implemented by #1421 (merged as `2c43206b`, 2026-11-23). A `/` over a signed
    `i32` tree whose two readings differ, in a position that states an integer type, gave the
    wrapped value. With result `i32`, `let a = 1 << 30; let b = a + a; return i32(b / 7);`
    compiled to -306783378 on `main` at `e7a11cef`, where TypeScript gives 306783378. On `main`
    at `2c43206b` both halves refuse it with
    `The compiler cannot prove that the u32 bits and the TypeScript value of "b" agree, so the "/" does not say which value it means. Write "i32(b)" for the i32 value.`
    The edit `i32(i32(b) / 7)` compiles to -306783378, TypeScript's value of the edited program.
  - Issue #1424, implemented by #1427 (merged as `34d65efd`, 2026-11-23). A signed `i32` tree
    whose two readings differ gave the wrapped answer beside a typed `i32` operand. With result
    `i32` and `ii = -9`, after `let a = 1 << 30; let b = a + a;`, `return i32(b / ii);` compiled
    to 238609294 on `main` at `2c43206b`. TypeScript gives -238609294. On `main` at `34d65efd`
    both halves refuse it with the approved A7 sentence and the edit `i32(b)`. The approved A7
    sentence also refuses these programs, after the same two lines:
    - `return i32(ii / b);` and `let r: i32 = b / ii; return r;`.
    - `return i32(b % ii);`, and `<`, `>`, `<=`, `>=`, `===` and `!==` between `b` and `ii`.
    - `let p = 1 << 20; let q = p + p; return i32(b / q);`, a divisor that is an agreeing tree.

    After the same two lines, `let c = 1 << 4; let d = c + c; return i32(b / (d / 4));` is refused
    by D-b with no edit.

  - Issue #1416, implemented by #1440 (merged as `118c0434`, 2026-11-23). A comparison of a D-b
    quotient of a tree whose two readings differ compiled silently. Two D-b edits gave a wrong
    value. On `main` at `118c0434` both halves refuse each of these programs.
    - After `let c = (3000000000|0); let d = c;`, `return d / 7 > 5 ? 1 : 0;` compiled to 1 on
      `main` at `0dc0e7a7`, where TypeScript gives 0. It is refused with
      `"d" is 3000000000 on its u32 bits and -1294967296 in TypeScript, so the "/" does not say which value it means. Write "i32(d)" for the i32 value.`
      The edit `i32(d) / 7 > 5 ? 1 : 0` gives 0.
    - After `let a = 1 << 30; let b = a + a;`, `return b / 7 > 5 ? 1 : 0;` compiled to 0, where
      TypeScript gives 1. It is refused with the approved A7 sentence and the edit `i32(b)`.
      `return b / 7 > f ? 1 : 0;` is refused with the A7 sentence and no edit.
    - With result `u32`, `return d / 7 + vi;` names the edit `u32(i32(d) / 7)`, which gives
      4109971975 as TypeScript does. It named `u32(d) / 7` on `0dc0e7a7`, which gives 428571435.
    - A refusal whose quotient reaches `u32()` or an index through arithmetic names no edit
      (decision (c)). `return u32(d / 7 / 1);` named `f32(i32(d)) / 7` on `0dc0e7a7`, and the
      edited program gave 0. `xs[d / 1000000000]` named `i32(d) / 1000000000`, a negative index.
    - Not changed, and not open deviations: `d / d` and `d / e` name no edit (decision (c)).
    - Observed, with no issue yet: `let a = (-7|0); return u32(a / 2 / 1);` names `f32(a) / 2`.
      The edited program gives 0. TypeScript gives 4294967293.
    - Observed, with no issue yet: with `let a = 1 << 30; let b = a + a;` and result `u32`,
      `return b / 7 + vi;` names `u32(b) / 7`. The edit gives TypeScript's value only for a `b`
      that fits a `u32`.
  - Open deviation, issue #1380: after `let a = 1 << 30; let b = a + a;`, a typed `i32` position reads the
    wrapped value. `b /= 7; return b;` is refused with the edit `let b: i32 = a + a`, and the
    edited program gives -306783378, where TypeScript gives 306783378. With
    `function div(x: i32, y: i32) { return x / y; }`, `return div(b, ii);` compiles to
    238609294, where TypeScript gives -238609294.
- [decision, owner, 2026-11-18] (a) Rule 1.3 against D2 (pull request #1358), recorded as "D2
  holds". A tree whose two readings already differ is refused, also beside a typed `i32`
  operand. Rule 1.3 still governs an integer typed only by its peer (`let s = 0; s += ii`): it
  keeps the arithmetic of its WGSL type and is not refused.
  - Example, with `ii = 3`: `let h = (1 << 30); return f32(h + h + ii);` was -2147483645 on
    `main` at `7513a9af` (TypeScript 2147483651). It is refused, with the edit
    `i32(h + h + ii)`. `let s = 0; s += ii; return f32(s);` is -3, before and after.
  - Status: implemented by #1358 for an operand beside a typed `i32`. A typed `i32` position
    (`let r: i32 = h + h + ii`, an `i32` parameter or result) is not covered yet. That is an
    open deviation, issue #1380.
- [decision, owner, 2026-11-18] (b) An explicit conversion is a written type inside a builtin
  too (pull request #1358). With `let h = 5 | 0`, `f32(abs(i32(h)))` and `f32(max(i32(h), 2))`
  compile to 5. This keeps the value of `main` at `7513a9af`. An earlier head of #1358 refused
  these programs. Status: implemented by #1358.
- [decision, owner, 2026-11-18] (c) A refusal names a suggested edit only where the edited
  program gives TypeScript's value (pull request #1358). A builtin whose edit cannot be verified
  names no edit. `f32(abs(h + h))` with `let h = 1 << 30` is refused with the approved A7
  sentence and no edit, since `abs(i32(h + h))` gives WGSL's -2147483648 and TypeScript gives 2147483648.
  - [reading, 2026-11-18] An `i32(…)` edit inside `abs` is named only where the walk proves that
    the operand's `i32` value is not the `i32` minimum. `max`, `min`, `clamp`, `sign` and a
    `u32(…)` edit inside `abs` give TypeScript's value, so their edits stand.
  - Example: `let h = 1 << 30; return f32(abs(h + h));` was -2147483648 on `main` at `7513a9af`.
    It is refused with
    `The compiler cannot prove that the u32 bits and the TypeScript value of "h + h" agree, so the "abs" does not say which value it means.`
  - Status: implemented by #1358. Deviation, issue #1388, closed by #1473:
    `let h = 1 << 30; return f32(abs(i32(f32(h + h))));` named the edit `i32(h + h)`, and the
    edited program gave -2147483648, where TypeScript gives 2147483648. It names no edit.
- [decision, owner, 2026-11-18] (d) The `i32` minimum under `abs` (pull request #1358). Where the
  compiler proves that the `i32` argument of `abs` is the `i32` minimum, the program is refused
  with no edit. A value known only at run time (`abs(ii)`) keeps WGSL's rule.
  - Example: `let h = 1 << 30; return f32(abs(i32(h + h)));` was -2147483648 on `main` at
    `7513a9af` (TypeScript 2147483648). It is refused with no edit.
  - Cost recorded: `abs(ii)` with `ii` the `i32` minimum gives -2147483648, where TypeScript
    gives 2147483648.
  - Status: implemented by #1358. Deviation, issue #1388, closed by #1473: a binding
    (`let k = i32(h + h); abs(k)`), a constant fold (`abs(i32(-2147483647 - 1))`) and a nested
    conversion (`abs(i32(u32(h + h)))`) compiled to -2147483648. They are refused with no edit.
    The edit named for `abs(i32(f32(h + h)))` is withheld (decision (c) above).
- [decision, owner, 2026-11-18] The numbers of a refusal sentence (pull request #1354), recorded
  as "A refusal sentence states the two readings as numbers only when the variable or expression
  involves no variable that is reassigned after its declaration. Every other case uses the
  approved A7 sentence with its verified edit." This replaces an earlier decision of the same
  day, which held the numbers back only for a variable stored inside a loop. Acceptance and
  refusal do not change, only the sentence.
  - Example: `let a = (0xFFFFFFFF & 5); a *= 0x40000000; return f32(a);` was refused on `main`
    at `7513a9af` with `"a" is 0 on its u32 bits and 2.5684257331779168e+208 in TypeScript, …`,
    a value the program never reaches. It is refused with
    `The compiler cannot prove that the u32 bits and the TypeScript value of "a" agree, so the "f32()" does not say which value it means. Write "i32(a)" for the i32 value.`
    A value that no reassigned variable reaches keeps its numbers:
    `const c = 2000000000 + 2000000000; let d = c | 0; return f32(d + d);` is refused with
    `"d + d" is 3705032704 on its u32 bits and -589934592 in TypeScript, …`.
  - Status: implemented by #1354, and merged into #1358. Open deviation, issue #1386: a
    reassigned variable read through the IR readings, or as a shift amount, still states its
    initializer's numbers.
- [decision, owner, 2026-11-18] (e) A refusal over an expression with more than one possible
  value (a `?:` or `select` arm set, or an operand with several readings) states no numbers. It
  uses the approved A7 sentence.
  - [decision, owner, 2026-11-23] The implementation moves out of #1358 to issue #1399, because
    both implementations that #1358 tried changed acceptance.
  - Status: decided, not implemented. On `main` at `b9497706`,
    `let a = (0xF0000000|0); return f32(abs(vi > 3 ? a + 0x90000000 : a));` states one arm's
    numbers (4026531840 and -268435456). Rule 5.1 and surface §13 do not state this decision
    until issue #1399 is fixed.
- [decision, owner, 2026-11-18] Merge #1354, and fix in issue #1371 the peer forms its re-review
  found: a plain store into the tree variable, an arm of `?:`, an argument of `select` and an
  operand nested under an operator.
- [decision, owner, 2026-11-18] Fix the mask past 2^53 as a bug of its own, issue #1377, after
  #1354, #1356 and #1358 merge. A product past 2^53 is not exact in TypeScript's doubles, so the
  masked-value rule can accept a wrong value.
- [decision, owner, 2026-11-18] Fix the typed `i32` positions, issue #1380, after #1354, #1356
  and #1358 merge.
- Disposition: made part of the approved text by this amendment, except four items that stay
  open:
  - one decision that is not implemented: decision (e) (issue #1399);
  - three open deviations: decision (a) (issue #1380), the numbers of a refusal sentence (issue
    #1386), and the decision on #1363 (issue #1380).
  - This amendment first counted a further open deviation, the decisions on #1320 (issue #1403).
    Pull request #1465 closed it. Amendment A9 records the sibling reads that stay open as
    issue #1467.
- Affects: the front matter gains Rule 7.4 and surface §22. The decision "TypeScript 값으로"
  makes two sentences false for these quotients: Rule 7.4's rationale and surface §22 say that a
  divisor that is zero at run time gives WGSL's answer, `x / 0 = x`, on every target.
  `scripts/changes.ts` reads what a proposal declares on the base branch, so their text changes
  in a pull request of its own after this amendment merges. Rules 5.1 and 12.7 and surface §13,
  which the front matter declared before, carry the other readings. The sentences follow
  Rule 12.5.
- Status: `status: accepted` does not change.

### Amendment A9. The owner's decisions on four issues, and the status of #1403 (2026-11-23)

The owner decided four open readings on 2026-11-23. Each is recorded in its issue body under
"Owner decision (2026-11-23)". The owner answered by choosing an option. The English below is
the agent's wording of that option, as each issue records it. A fifth issue, #1446,
is recorded for a later decision. The status of each item is its status on `main` at `9e1cfef6`
(pull request #1468). This amendment changes no code. Each program below is the body of
`export function t(ii: i32, vi: u32, f: f32): f32` unless it names another result, with
`ii = -3`, `vi = 3` and `f = 1.5`. A line "Before" is the behaviour on `main` at `9c47626a`.
It was read in `compile()`, in the language service and on the CPU oracle at O0, O1 and O2. It is
the same on `main` at `9e1cfef6`, except for the refusal words of issue #1300, which #1468 changed.

- [decision, owner, 2026-11-23] The words of the refusal for an integer by inference (issue
  #1300). The refusal names the real cause. Where the integer comes from a bit operator, the
  sentence keeps "is an integer by its bit operator". Elsewhere it says "is an integer by
  inference". The named edit stays the same. The tests that assert the old text change with it.
  - Example: `let a = ii; a = a / 2; return f32(a);`
    - Before: refused in both halves with
      `"a" is an integer by its bit operator, and no operand of "a / 2" has a declared type, so the "/" does not say which division it is. Write "i32(a) / 2" for the integer division.`
    - After: refused in both halves with
      `"a" is an integer by inference, and no operand of "a / 2" has a declared type, so the "/" does not say which division it is. Write "i32(a) / 2" for the integer division.`
  - Neighbours whose text changes in the same way, with no change of acceptance or edit: `a /= 2`
    in place of `a = a / 2` (the edit is `let a: i32 = ii`), and `let n = xs.length; n = n / 2;`
    over `declare const xs: storage<array<f32>>` (the edit is `u32(n) / 2`).
  - Neighbours that keep their text: `let a = (5|0); a = a / 2;` has a bit operator, so it keeps
    "is an integer by its bit operator". `let a = 5; a = a / 2; return a;` is accepted and is 2.5.
  - [decision, owner, 2026-11-23, second] A subject that is itself a `|` or `&` expression over a
    typed operand says "is an integer by inference". The typed operand decides the integer
    type. Issue #1300 records it under "Owner decision (2026-11-23, second)".
    - Example, with `ii: i32`: `let a = ii | 0; a = a / 2; return a;`
      - Before (`main` at `9c47626a`): refused in both halves with `"a" is an integer by its bit operator, and no operand of "a / 2" has a declared type, so the "/" does not say which division it is. Write "i32(a) / 2" for the integer division.`
      - After (`main` at `9e1cfef6`): refused in both halves with the sentence above, with "is an
        integer by inference" in place of "is an integer by its bit operator".
    - Neighbour that keeps its text: `let a = (5|0); a = a / 2;` has no typed operand.
  - Status: implemented by #1468 (merged as `9e1cfef6`, 2026-11-23). Both halves read the new
    sentence for each example above, with the edit unchanged.
- [decision, owner, 2026-11-23] A `?:` or `select` arm in an `f32` position (issue #1301).
  Rule 5.1 holds as written. In the arm of a `?:` and of `select`, the refusal of a tree of
  written integers names the tree. It offers the verified edit `f32(...)`, as it does in the
  other `f32` positions. The rule text does not change.
  - Example, after `const K = 1 | 2;` at module level: `return f > 1.0 ? K : f;`
    - Before: refused in both halves with `Ternary arm type mismatch: i32 vs f32.`
    - After: refused in both halves with the sentence of the other `f32` positions, which names
      the tree and the edit: `"K" is an integer by its bit operator, and this position takes an f32. Write "f32(K)" for the float value.`
      The edit `f > 1.0 ? f32(K) : f` compiles. The implementing pull request records the exact
      text.
  - Neighbours whose text changes: `return f > 1.0 ? f : K;` (before: `Ternary arm type mismatch: f32 vs i32.`)
    and `return select(f, K, f > 1.0);` (before: `select arm type mismatch: f32 vs i32.`).
  - Neighbour that keeps its text: `return f + K;` is refused today with the sentence above.
  - Status: decided. Implementing pull request #1493 is open and not merged.
- [decision, owner, 2026-11-23] A flow-aware walk for a pair of values (issue #1308). A walk that
  follows the flow accepts a program whose values cannot occur together on any path. A value the
  walk still cannot prove is refused (Amendment A7).
  - Example: `let a = (0xF0000000|0); let c = a; if (vi > 3) { a = 5; c = 5; } return f32(a - c);`
    - Before: refused in both halves with
      `The compiler cannot prove that the u32 bits and the TypeScript value of "a - c" agree, so the "f32()" does not say which value it means. Write "i32(a - c)" for the i32 value.`
      `main` at `ae186570` accepted it and gave 0, which TypeScript also gives.
    - After: accepted, and 0.
  - Neighbour that stays refused: with `if (vi > 3) { a = 5; c = 6; }`, the pair `a - c` differs
    on its two readings on a path that occurs, so the A7 sentence stays.
  - Neighbour that the implementation must measure: with `if (vi > 3) { a = 5; }` and no store
    to `c`, it is refused today. Whether the walk proves it is for the implementing pull request
    to measure and to list.
  - Status: decided, not implemented, and not yet merged. No pull request for it is open on
    `main` at `9e1cfef6`.
- [decision, owner, 2026-11-23] The conversion of a compiler-chosen `f32` (issue #1353). The compiler
  chooses `f32` for a `let` when nothing decides its type. `u32()` and `i32()` of such a value
  read it as the integer TypeScript holds. They wrap, as TypeScript does. This follows the
  direction of the decision of 2026-11-17 on #1320 ("TypeScript 값으로"). This amendment is the
  amendment that the issue says must come before or with the fix.
  - Example, result `u32`: `let k = 5; k -= 8; return u32(k);`
    - Before: 0 in WGSL, in the GLSL helpers and in the oracle (`f32ToU32Sat`). TypeScript
      gives 4294967293.
    - After: 4294967293.
  - Neighbour whose value changes, with `k` an `f32` by choice:
    `let k = 5; k *= 1000000000; k *= 5; return i32(k);` is 2147483520 before. With result
    `u32`, `u32(k)` is 4294967040 before. The decision does not fix the value after.
    TypeScript's ToInt32 and ToUint32 act on the exact 25000000000, and an `f32` `k` holds 24999999488. The implementing pull request #1492 measures and states the value.
  - Neighbours that keep their value: `let k = 5; k -= 8; return i32(k);` is -3, and
    `let k = 5; k += 3; return u32(k);` is 8.
  - Neighbours that the agent reads as outside the decision, because the author wrote the
    float: `return u32(f - 10.0);` is 0 and `return i32(f * 1.0e10);` is 2147483520, both
    before and after. The implementing pull request confirms this reading or asks the owner.
  - Status: decided. Implementing pull request #1492 is open and not merged. The differential
    test that skips this class as "an open item of #1272" is to cover it with the fix.
- [recorded for a later decision] Rule 1.3 against decision (c) for a comparison that reads a
  truncated quotient (issue #1446). The owner chose on 2026-11-23 to record the issue and to
  decide after the owner sees the before and after examples. This is not a decision.
  - The two principles. Rule 1.3 (`docs/language-design.md`) says that an operand with a declared
    integer type follows its type, so a typed `i32` `/` truncates as WGSL does. Decision (c) of
    Amendment A8 (2026-11-18) says that an edit is named only where the edited program gives
    TypeScript's value.
  - Example, with `let c = (3000000000|0); let d = c;` and result `i32`:
    `return d / 3 < -431655765 ? 1 : 0;` is refused with the edit `i32(d)`. The edited program
    `i32(d) / 3 < -431655765 ? 1 : 0` compiles to 0 at O0, O1 and O2. TypeScript gives 1
    (-431655765.33 is below -431655765). `return 7 / d < 0 ? 1 : 0;` names the same edit, and
    its edited program gives 0, where TypeScript gives 1.
  - Example, with `let a = 1 << 30; let b = a + a;`: `return b / ii > 238609294 ? 1 : 0;`
    (#1427) names `i32(b)`. The edited program gives 0 with `ii = -9`, where TypeScript gives 1.
  - A program with no refusal has the same value: `return ii / 3 < -431655765 ? 1 : 0;` with
    `ii = -1294967296` gives 0, where TypeScript gives 1.
  - The issue lists three readings. (1) Rule 1.3 holds and the difference is a recorded cost.
    (2) Decision (c) holds, so no edit is named where a comparison reads a truncated quotient.
    (3) A comparison over a typed `i32` quotient is refused. No reading is recommended here.
  - Status: open question, with no owner decision. No code changes until the owner decides.
- [status] Issue #1403, implemented by #1465 (merged as `9c47626a`, 2026-11-23). This closes the
  open deviation of the two decisions on #1320 in Amendment A8. A quotient of an inferred `i32`
  and an inferred `u32` operand is refused where `u32()` or `i32()` reads it.
  - Example, with `function pass(v: u32) { return v; }`, `let a = (-7|0); let b = pass(vi);` and
    result `u32`: `return u32(a / b);`
    - Before (`main` at `b9497706`): emitted `u32(f32(a) / f32(b))` and gave 0. TypeScript gives 4294967294.
    - After (`main` at `9c47626a`): refused in both halves with
      `"a" is an integer by its bit operator, and no operand of "a / b" has a declared type, so the "/" does not say which division it is. Declare the type of the division's operands to choose it.`
      It names no edit, because `i32(a) / i32(b)` is wrong for a `u32` operand of 2^31 or more.
  - Neighbour: `return u32((a / b) | 0);` names `i32(a) / i32(b)`.
- Open deviation, issue #1467, found by the review of #1465 and not closed by it. A refusal of a
  mixed quotient that a binding, arithmetic or an index reads names an edit that gives a wrong
  value. It was so before #1465. Decision (c) of Amendment A8 asks for no edit here. With the
  setup of the example above:
  - `let q = a / b; return u32(q);` names `f32(a) / f32(b)`. The edited program gives 0.
    TypeScript gives 4294967294.
  - `return u32(a / b + 1);` names the same float edit. The edited program gives 0. TypeScript
    gives 4294967295.
  - `return u32((a / b) | 0);` names `i32(a) / i32(b)`. `xs[a / b]` names it only over
    `declare const xs: storage<array<f32>>`. With `vi = 3` the edited program of the first gives
    4294967294, as TypeScript does. With `vi = 4294967295` it gives 7, where TypeScript gives 0.
  - `let j: u32 = a / b; return j;` names `u32(a) / u32(b)`. The edited program gives 1431655763. TypeScript gives 4294967294. Issue #1467 does not list a typed declaration, so
    this read is recorded as issue #1483.
  - `return i32(a / b);` names `f32(a) / f32(b)` and that edit gives TypeScript's value.
- Disposition: made part of the approved text by this amendment, except six items that stay
  open:
  - three decisions that are not implemented: issue #1301, issue #1308 and issue #1353. The
    decision on issue #1300 is implemented by #1468;
  - one question that the owner has not decided: issue #1446;
  - two open deviations: issue #1467 and issue #1483.

  Amendment A8 keeps four open items: one decision and three deviations. With the six items of
  this amendment, ten items are open in all.

- Affects: surface §13 and §22, and Rule 5.1, said that operands of two integer types are still
  divided through an `f32` (an open deviation, #1403). The pull request of this amendment
  rewrites those sentences, because #1465 made them false. The rule and surface text of the three
  open decisions above changes in the implementing pull requests. The sentence of #1300 (delivered
  by #1468) and the sentences of #1301 follow Rule 12.5. The front matter already declares Rules 5.1 and 12.7 and
  surfaces 13 and 22.
- Status: `status: accepted` does not change.

### Amendment A10. The owner's decision on the boundary of decision (4) of A9 (2026-11-24)

The owner decided the boundary of decision (4) of Amendment A9 (issue #1353) on 2026-11-24. The
issue records it under "Owner decision (2026-11-24, the boundary)". The owner answered by choosing
option A of pull request #1492. The English below is the agent's wording of that option, as the
issue records it. This amendment changes no code. It also records the status of the items of
Amendment A9 on `main` at `af0a3f8e`. Each program below is the body of
`export function t(f: f32, ii: i32): u32` with `f = 1.5` and `ii = -3`, unless it names another
result. Each value was read in
`compile()`, in the language service and on the CPU oracle at O0, O1 and O2, on `main` at
`af0a3f8e`. Both halves gave no diagnostic, and the three levels gave one value.

- [decision, owner, 2026-11-24] The boundary of the conversion of a compiler-chosen `f32`
  (issue #1353, pull request #1492). The rule of #1492 stands (option A). A binding whose type
  the compiler chose wraps, even when an author-typed `f32` was stored into it. An argument
  that reads the author's `f32` itself keeps its WGSL meaning and saturates. The two spellings
  give two answers, and the owner accepted that.
  - Example: `let k = 5; k -= 8; k += f; return u32(k);`
    - Before the decision (`main` at `f0506551`, before #1492): 0, in WGSL, in the GLSL helpers
      and in the oracle.
    - After (`main` at `af0a3f8e`): 4294967295. The binding `k` has a type that the compiler
      chose, so `u32(k)` reads the value that `k` holds and wraps it.
  - Neighbour that keeps its meaning: `let k = 5; k -= 8; return u32(k + f);` is 0 before and
    after. The `f32` type of the argument comes from the author's `f`, so the conversion
    saturates.
  - The two programs above give two answers. TypeScript gives 4294967295 for both. The owner
    accepted the difference, so it is not a deviation. It is a cost of option A.
  - Neighbours that keep their meaning, as the decision of 2026-11-23 left them: `u32(f - 10.0)`,
    `i32(f * 1.0e10)` (result `i32`), `let k: f32 = 5; k -= 8; return u32(k);` and
    `let k = 5.0; k -= 8; return u32(k);`. The author wrote the `f32` or the float, so each
    saturates.
  - The same rule gives the answer of the other two programs that #1492 lists for the owner.
    `let k = 5; k = f - 10.0; return u32(k);` wraps and gives 4294967288. `return u32(f - 10.0);`
    saturates and gives 0.
  - This decision does not settle the two further candidates that #1492 lists: a copy
    `let j = k` of a chosen value and a destructured name. They keep the meaning that
    `main` gives them (`let k = 5; k -= 8; let j = k; return u32(j);` is 0). The owner
    decided the boundary of an author-typed `f32`, and the agent reads no other line into it.
  - Status: decided and implemented. Pull request #1492 is merged as `2ff93cd3` (2026-11-24).
    It holds both sides of this line in `src/compiler/ts/issue-1353-chosen-f32-conversion.test.ts`.
- [status] Decision (4) of Amendment A9 (issue #1353), implemented by #1492 (merged as
  `2ff93cd3`, 2026-11-24). Surface §13 states the new meaning. The decision keeps one value
  open in A9, and #1492 states it.
  - Example: `let k = 5; k *= 1000000000; k *= 5;`. The `f32` value of `k` is 24999999488, because
    `5e9 * 5` rounds in `f32`.
    - A9 said that the value is not fixed after the decision. It read ToInt32 and ToUint32 of
      the exact 25000000000.
    - After (`main` at `af0a3f8e`): `i32(k)` is -769804288 and `u32(k)` is 3525163008. Both are
      the conversion of the `f32` value that `k` holds.
    - Before (`main` at `e96fd47d`): `i32(k)` was 2147483520 and `u32(k)` was 4294967040.
  - [inference] The value follows OD-7 (change 0134 Q5), which chooses `f32` for a `let` that
    nothing decides. It is not a failure of the conversion. A9 states 2147483520 and 4294967040 as the
    values before and states no value after, so this status replaces nothing.
  - Programs where the author's float decides the type keep their saturating meaning, as A9
    reads them.
  - The differential test that skips this class as "an open item of #1272" stays unchanged.
    #1492 records it as not run to cover this class.
- [status] Issue #1301, decided by A9. Implementing pull request #1493 is open and not merged,
  at the time of this amendment (`main` at `af0a3f8e`).
- [status] Issue #1308, decided by A9. Implementing pull request #1498 was open and not merged
  at the time of this amendment (`main` at `af0a3f8e`). Pull request #1734 (`0babb3b6`) merged
  the implementation, and #1498 is closed.
- [recorded for a later decision] Issue #1446 stays as A9 records it. The owner has not decided.
- Open deviations, issue #1467 and issue #1483, stay open as A9 records them.
- Disposition: made part of the approved text by this amendment, except five items that stay
  open. These are the items of Amendment A9 after decision (4):
  - two decisions that are not implemented: issue #1301 and issue #1308. Both have an open pull
    request;
  - one question that the owner has not decided: issue #1446;
  - two open deviations: issue #1467 and issue #1483.

  Amendment A9 counted six open items, with decision (4) among the three decisions that were
  not implemented. #1492 closes that item, so Amendment A9 keeps five. Amendment A8 keeps four
  items: one decision and three deviations. With the five items of A9, nine items are open in
  all. Amendment A10 adds no open item.

- Affects: Rule 5.1 does not state decision (4) of A9 or this boundary. Surface §13 states the
  meaning and the example `u32(f - 10.0)`. It does not say that a binding with a chosen type
  wraps when an author-typed `f32` was stored into it. This pull request edits neither text.
  The rule and surface sentences follow in a pull request of their own, after the owner says
  "merge" for this amendment, and they follow Rule 12.5. The front matter already declares
  Rules 5.1 and 12.7 and surfaces 13 and 22.
- Status: `status: accepted` does not change.

### Amendment A11. The owner's decision on issue #1446 (2026-12-21)

The owner decided issue #1446 on 2026-12-21, in the orchestrating session. The last comment of
the issue records the decision. The owner chose reading 2 ("네"). This amendment records the
status. It changes no rule.

- [decided] Reading 2. Rule 1.3 holds for typed `i32` operands: a typed `i32` `/` truncates as
  WGSL does. Decision (c) of Amendment A8 holds for edits: a refusal over a two-reading tree
  quotient names `i32(…)` or `u32(…)` only where the edited program gives TypeScript's value.
  Elsewhere it names no edit.
- Example: `let c = (3000000000|0); let d = c; return d / 3 < -431655765 ? 1 : 0;` named
  `i32(d)`, and the edited program gave 0 where TypeScript gives 1. It now names no edit.
- Cost recorded: `return ii / 3 < -431655765 ? 1 : 0;` with `ii: i32` keeps Rule 1.3's
  truncation. It gives 0 for `ii = -1294967296`, and TypeScript gives 1.
- Status: implemented by pull request #2500. The question of A9 and A10 on issue #1446 is
  closed. Amendment A10's count of open items of A9 goes from five to four, and the count of
  open items in all goes from nine to eight.
- Status: `status: accepted` does not change.

### Amendment A12. Status of #1380 (2026-12-21)

A status record. No decision of this change is new or different.

- The implementing pull request of change 0202 closes the written `i32` positions of issue #1380: an
  annotation, a written result type, a typed parameter, field or element, a component of an integer
  vector constructor and the stored result of a compound assignment. `let r: i32 = h + h + ii`,
  `vec2i(ii, h + h)`, `div(b, ii)` and `return h + h` in an `i32` result are refused with the edit
  `i32(…)`. `b /= 7` over such a `b` is refused
  with no edit, because the edited program does not give TypeScript's value (Amendment A11).
- Two forms that issue #1380 lists still compile with no diagnostic, because an operand, not a written
  type, reads them: `let h = (0xFFFFFFFF & 0x40000000); f32(h + h + ii)` gives -2147483648 where
  TypeScript gives 2147483648, and `f32(ii + (5|0) * -1e9)` gives -705032704 where TypeScript gives
  -4999999997 before rounding to `f32`.
- Open items. Amendment A8 keeps three: decision (e) (issue #1399), the numbers of a refusal sentence
  (issue #1386) and the two forms of issue #1380 above. With the four items of Amendment A9 after
  Amendment A11, seven items are open in all.
- Status: `status: accepted` does not change.

### Amendment A13. The owner's decision on issue #1510 (2026-12-22)

The owner decided issue #1510 on 2026-12-22, in the orchestrating session. The question was whether
`u32()` and `i32()` of a copy or of a destructured name of a compiler-chosen `f32` give TypeScript's
value. The owner answered: "추천대로" (English: "as you recommend"). The recommendation was that
they wrap as the binding itself does. Amendment A10 left this question open.

- [decision, owner, 2026-12-22] A copy (`let j = k`) and a destructured name
  (`let [a, b] = [5, 6]`) of an `f32` that the compiler chose wrap in `u32()` and `i32()`, as the
  binding `k` does (Amendments A9 and A10). An `f32` that the author wrote keeps WGSL's saturation.
  - Example, result `u32`: `let k = 5; k -= 8; let j = k; return u32(j);`
    - Before (`main` at `c9197b4a`): 0. TypeScript gives 4294967293.
    - After: 4294967293.
  - Example, result `u32`: `let [a, b] = [5, 6]; a -= 8; return u32(a);`
    - Before: 0. TypeScript gives 4294967293.
    - After: 4294967293.
- [reading, 2026-12-22] The origin belongs to the type of a value, and one predicate reads it
  (`f32OriginOf` in `src/compiler/ts/chosen-f32/origin.ts`). An expression is compiler-chosen when
  each `f32` that it reads is compiler-chosen or a written number, and at least one is
  compiler-chosen. Only an operand that gives the value counts, not a condition or an index. A
  declaration with no written type takes the origin of its initializer, and a function with no
  written result takes the origin of its first `return`, which decides its type (Rule 8.19). An
  initializer or a result that holds only integer-written numbers is compiler-chosen
  (`let j = Math.floor(5)`), as `let k = 5` is.
  - The predicate reads an expression from its operands, so it holds no list of forms. The tests
    hold a chain of copies, arithmetic, a builtin, `?:`, `select`, `??`, a list, both patterns, a
    `for` counter, a closure, an object literal and a function result.
  - A GPU type that the author writes ends the origin: `let j: f32 = k`, `f32(k)`,
    `Math.fround(k)`, `vec2f(k, 1).x`, `array<f32, 2>(5, 6)` and a written result.
  - `number` names no GPU type as a written result. On a local it names none either, also through an
    alias, beside `null` or `undefined`, and in a list or a tuple. The origin passes through it.
  - `as`, `satisfies` and `!` do not end the origin. Surface §14 says that `x as T` is a claim, not a
    conversion, and "emits exactly what its operand emits". Rule 5.1 carries the origin of a
    constant through `as` and `!` too. `let j = k as f32; return u32(j);` was 0 and is 4294967293, as
    `u32(k as f32)` was before.
  - The result of a callback parameter is the result of the function that the call hands over.
    `function run(cb: () => f32)` with `run(() => k)` reads the arrow, which writes no result.
  - `f32(-3)` over a written number is that number once the compiler folds it, as
    `u32(k + f32(2))` read it before.
  - A written float beside a chosen value leaves the value chosen: the chosen operand decides, as in
    `u32(k + 0.5)` before. `u32(f > 1.0 ? -3.0 : k)` was 0 and is 4294967293. Beside no chosen value
    a written float saturates: `u32(f > 1.0 ? -3.0 : f)` and `let j = -3.0; return u32(j);` give 0.
- [application of A10, 2026-12-22] A store after the declaration does not change the origin. A10
  decides this for `k`, and by its own words it left the copy and the destructured name open. The
  owner's answer of 2026-12-22 gives them the meaning of `k`. The orchestrating session confirmed
  this application. No program is newly refused.
  - After `let j = k`, the program `j = f - 10.0; return u32(j);` gives 4294967288, as it does for
    `k`. It gave 0 before.
  - `k += f; let j = k; return u32(j);` gives 4294967295, as `u32(k)` does. It gave 0 before.
  - An initializer or an argument that reads the author's `f32` saturates, as A10 decides for
    `u32(k + f)`: `let j = k + f`, `let j = f; j = k` and `u32(c ? k : f)`. Both names of
    `let [a, b] = [f, 6]` saturate too, since `f` decides the type of the list.
- [application of A9 and A10 under OD-13, 2026-12-22] The orchestrating session decided two forms
  that no text names for a chosen `f32`, and reports both to the owner after the merge. Each value
  is that of `let k = 5; k -= 8;` and the program, with `f = 1.5` and a true `c`. TypeScript gives
  4294967293 for each row.

  | Program                            | `main` at `6cc14c4e` | After      |
  | ---------------------------------- | -------------------- | ---------- |
  | `return u32(k as f32);`            | 4294967293           | 4294967293 |
  | `let j = k as f32; return u32(j);` | 0                    | 4294967293 |
  | `let j: f32 = k; return u32(j);`   | 0                    | 0          |
  | `return u32(c ? -3.0 : k);`        | 0                    | 4294967293 |
  | `return u32(c ? -3.0 : f);`        | 0                    | 0          |
  - `as f32` is a claim that emits what its operand emits, and `main` reads the direct form as `k`.
    So the copy follows. The annotation `: f32` stays the author's.
  - `c ? -3.0 : k` is read as `k + 0.5` is, which the test of issue #1353 pins. The step from `+` to
    `?:` is this application.

- [cost] A program that reads the author's `f32` can differ from TypeScript, as A10 already accepted. These
  values do not change with this amendment:
  - `let [a, b] = [f, 6]; a -= 8; return u32(a);` with `f = 1.5` gives 0. TypeScript gives 4294967290.
  - `let k = 5; k -= 8; return u32(f > 1.0 ? k : f);` gives 0. TypeScript gives 4294967293.
- [cost, 2026-12-23] A chosen `f32` just below 2^31 or 2^32 rounds up to that power (Rule 1.3), and the
  conversion then wraps it. The binding does so since A9, and the copy and the destructured name do so
  now. `let [a, b] = [2147483600, 1]; return i32(a);` gave 2147483520 and gives -2147483648, as
  `let a = 2147483600; return i32(a);` does. TypeScript gives 2147483600.
- [open] These forms hold no `f32` that the author wrote, and they can keep the saturating
  conversion. None of them changes with this amendment, except the copy in the first item:
  - a parameter with no written type or typed `number`, with a default or of a generic function, and a parameter of a
    callback: `function g(a) { return u32(a); }` with `g(k)`. One parameter can take a chosen value
    from one call and an author's `f32` from another. On `main` the first call already decides:
    after `g(5)`, `u32(a)` wraps for every call. A copy (`let b = a`) follows its parameter;
  - the elements that a callback returns (`xs.map(() => -3)`), and the result of `reduce`;
  - a module variable or constant whose initializer reads a constant (`let m = M;`, `M + 1`) or holds
    a call (`Math.floor(5)`);
  - a field with no initializer whose type is `number`, of a class or of an interface; a field
    `a: number | null`; a field, a module variable or a module constant whose type is an
    alias or a tuple of `number`;
  - a written result that is an alias of `number`, `number` beside `null` or `undefined`, or `[number, number]`, and a local of type `array<number, 2>`;
  - a component of a vector with no written element type (`vec2(k, 1).x`), `Math.hypot`, and a
    name initialized by a `Math` constant (`let j = Math.PI`).
- Affects: surface §13. No rule text changes.
- Status: implemented by pull request #2642, which is not merged at the time of this amendment.
  `status: accepted` does not change.

### Amendment A15. The owner's decision on issue #2603 (2026-12-22)

The owner decided issue #2603 on 2026-12-22, in the orchestrating session, which passed the words
below to the session that did the work. The question was "#2603(값이 달라지는 수정 방법은 알려 주지
않기)과 #2485의 N12(…)를 모두 추천대로 진행할까요?" (English: "Shall both go as recommended: #2603,
which names no edit that changes the value, and N12 of #2485?"). The owner answered "네" ("yes").

- [decided] A comparison of a quotient beside a typed `i32` or `u32` stays refused. The refusal
  names no edit whose program gives another value than TypeScript. The recommendation that the
  owner accepted also said that an edit that gives the same value is named where one exists.
  This narrows the owner's decision of 2026-11-12 on a comparison beside a typed integer
  ("names a verified edit"). The rest of that decision stays.
- Example: `(5 | 0) / 2 > ii` named `i32(5 | 0) / 2`, and for an `ii` of 2 the edited program gave
  false where TypeScript gives true. It now names `f32(5 | 0) / 2 > f32(ii)`.
- [the agent's choice, OD-14, change 3] The words of the new sentence:
  `Write "f32(5 | 0) / 2 > f32(ii)" for the float comparison.`
- An `ii` past 2^24: `f32(ii)` can round, and the comparison keeps its answer. The edit is named
  only where the quotient, with 2^-20 of its size on each side, lies between two neighbouring
  integers. Then the `f32` quotient lies between the same two, and the rounding of `ii` keeps the
  order of integers.
- Cost: the refusal names no edit in some programs that have one. Examples are a quotient that ends
  in .5 above about 2^19, a quotient that a binding holds, a `let` that is stored again, a static
  field, and a module where another refusal names no edit.
- Open: a named declaration (`const K: u32 = 5`) also types the other reads of the name. The check
  follows the quotient only, so `K - 9 < 0` beside it can change its answer.
- The other operand keeps its typed value (Rule 1.3). For an `ii` of 5, `(5 | 0) / 2 > ii / 2`
  gives false in TypeScript, and `f32(5 | 0) / 2 > f32(ii / 2)` gives true, since `ii / 2` is 2.
- An integer division stays named where its truncation changes no answer: `(5 | 0) / 2 < ii` names
  `i32(5 | 0) / 2`.
- Status: `status: accepted` does not change.

### Configuration and validation record

The change is delivered in parts. `status: accepted` stays until every part is delivered and
audited. Each block below records one implementing pull request.

**Part 1, the retirement of `TS8053`.** Pull request #1170, merged into `main` as `c9eea6ee`.
The code, its reporter and its two test files are removed. `src/compiler/ts/deprecation-window.test.ts`
verifies Rule 13.10 with no window open.

**Part 2, item 5 for `examples/*.shade.ts`.** Pull request #1174, merged into `main` (merge
commit `814496ae`). 94 files, 1166 lines. Each file compiled to the same WGSL and GLSL ES 3.00
and the same diagnostics, in both halves, before and after. No golden changed.

**Part 3, item 2, a constant of no fixed type.** Pull request #1184.

- Delivered: Rules 5.1 and 5.2, surface §12 and §13, `src/compiler/ts/abstract-const.ts`, the
  tests of `src/compiler/ts/abstract-const.test.ts` (both halves) and the journey
  `journeys/untyped-constants/` (WebGPU, WebGL2 and the CPU oracle). `CHANGELOG.md`,
  `### Changed`, names each value.
- [fact, measured 2026-11-10 on `main` at `0a095a24` and on the branch] The CPU oracle has two
  precisions. In `'f32'` precision, which the gates hold against a device, it read each row of
  "Values that change" at the `f32` rounding before part 3 (16777216, 2654435840, the `f32`
  quotient, the `f32` value of 0.1) and reads the exact value after it, as that section says.
  In `'f64'` precision (`compile().eval`) a read of a module constant by its name carried the
  double the author wrote before part 3 too (`ConstDecl.cpuValue`), so those rows read the same
  value there before and after. Two rows move in `'f64'` precision: `const C = 0.1; const D:
f64 = C;` read 0.10000000149011612 and reads 0.1, and `const K = 4294967295; u32(K)` read
  4294967040 and reads 4294967295. An earlier note in this record and in pull request #1184
  said that the oracle's values do not move; that was measured in `'f64'` precision only and
  was wrong as written. The approved text is not rewritten.
- [decision, owner, 2026-11-10] "캐스트도 세기". A cast is a read for the division rule. A
  conversion `i32(K)` or `u32(K)` of a constant of no fixed type reads it as an integer, as an
  argument of that type does. So `const K = 7; return f32(u32(K)) + f32(K / 2);` is refused
  with `TS8003`, in the sentence of the rule. `f32(K)` and `f64(K)` do not make the constant an
  integer, and `f32(K) / 2` is the edit the sentence names. Implemented in part 3. A conversion
  of arithmetic over the constant counts too (`u32(K + 1)`).
- Amendment A4 (PR #1224), "수용하고 수정안 A4로 기록": the quotient's own read is not another
  read, so a conversion of the quotient itself (`u32(K / 2)`) does not refuse it.
- [decision, owner, 2026-11-10] "별도 PR로 결함 수정". `const K = 1e38;` with `f64(K) * 4.` is
  newly refused: `f64(K)` is the written `f64(1e38)`, and the front end folds the product to a
  double that the emulation cannot hold (`TS8015`, as the written form does on `main`). Part 3
  goes on as it is: the constant behaves as the written number. The fold is a defect of its
  own, and it is fixed in its own pull request under an issue that the session's coordinator
  files. `src/core/passes/fp64-lower.test.ts` writes the type of its two `1e38` constants.
- [decision, owner, 2026-11-10] "거부". A `/` that reaches such a constant through an
  operator, a builtin, a conditional or a derived constant is refused for the same reason as
  the direct `k / 2`: `(k % 4) / 2`, `max(k, 1) / 2`, `abs(k) / 2`, `(x > 0 ? k : 1) / 2`,
  `(k | 1) / 2`, `const m = k * 2; … m / 4`, `const m = k; m / 2`. No program changes its value
  silently through a division. Implemented in part 3.
- [decision, owner, 2026-11-10] "규칙대로 두고 기록". Arithmetic other than `/` keeps Rule 5.1:
  with `function h(a: u32): u32`, `const k = 7; h(k); f32(k - 8)` was 4294967295 and is -1, and
  `f32(k * 1000000000)` was a wrapped `u32` and is 7000000000, as the written number gives.
  These rows are added to "Values that change" by this record and by the `CHANGELOG.md` entry.
- [decision, owner, 2026-11-10] "편집기를 컴파일러에 맞춤". A read in another file counts. With
  `export const K = 7;` and `x * (K / 2)` in a library and `vi * K` in the file that imports
  it, `compile()` of the importing file refuses the `/` in the library file, and the editor
  shows the same `TS8003` there (Rule 12.7): `checkDocuments` over the two documents, and the
  language service while the importing document is open. Implemented in part 3.
- The independent review of pull request #1184 at `827bc9e1` (2026-11-10) found F3 to F12, all
  inside the approved text. Each is fixed in part 3 with a test that reads both halves: a
  float-written counter against a constant bound keeps its `f32` (F3); a float-written constant
  is never an integer read (F4); the quotient's own read is not another read (F5, Amendment A4,
  PR #1224); a bitwise
  compound assignment, a typed constant, a derived constant, a conversion of arithmetic and a
  texture level count as integer reads (F6); the sentence names one edit that compiles (F7);
  `k % 8` takes the type of its read (F8); a declared `f64` position is tested (F9); the oracle
  note is corrected (F10); the hover deviation names its rule (F12). F11 is below.
- [decision, owner, 2026-11-10, Amendment A2] "거부", the same through a `let`. With
  `const k = 7; h(k); let y = k;`, `f32(y / 2)` is refused. Implemented in part 3: a variable
  with no annotation whose initializer reaches such a constant with no declared type between
  carries it (`let y = k`, `let y = k + 1`, `const m = max(k, 1)`), a second variable
  initialized from the first carries it too (`let z = y + 1`), and `y /= 2` is a `/` over it.
  The second variable and the `/=` follow the amendment's sentence "No program changes its
  value through a division without a diagnostic". Measured and not decided by the text: a
  variable that carried the constant and is assigned another value later
  (`let y = k; y = x; … y / 2`) is still refused, and a variable that takes the constant by a
  later assignment (`let y = x; y = k; … y / 2`) is not.
- Open deviation, decided by Amendment A2 ("직접 쓴 형태도 컴파일"): `q += K * 2` with a `u32`
  `q` compiles (`6u`), and the written `q += 3 * 2` is refused on `main` and in part 3. The
  written form is a defect of the compound assignment, issue #1205, fixed in a pull request of
  its own. It is no part of this change, and part 3 keeps `q += K * 2` as it is.
- Amendment A3 (2026-11-10), implemented in part 3 after a second independent review of pull
  request #1184 at `1abf8fbb`:
  - "보수적 추적 규칙": `originOf` in `src/compiler/ts/abstract-const.ts` is the one rule. A
    value carries the origin of a constant of no fixed type through an operator (`**`
    included), a builtin (`Math.*`; `select` by its two value arguments), `as`, `satisfies`,
    `!`, a conditional, a member or an element, a derived constant, a `let`, the start of a loop
    counter, and the result of a function, a method, a getter or a closure (an arrow's
    expression body included) that writes no result type. It loses the origin at a declared
    type, a conversion included. A counter started by such a constant keeps the type of the
    constant's emitted declaration (`f32`), as on `main`, and carries the origin.
  - Amendment A4 (PR #1224), "`main`과 같이 u32 유지": a counter whose start carries the
    origin keeps the type it has on `main`. `lowerHeaderCounter` in
    `src/compiler/ts/lower/control.ts` lowers the start again with each function-local constant
    it reaches read at the integer type its declared uses gave it on `main` (changes 0036 and
    0037; `withReadTypes` in `abstract-const.ts`). Two types that disagree make that lowering
    refuse, and the counter keeps its type. `k + 1`, `k * 2`, `k | 1`, `k >> 1`, `k % 2`, `Math.max(k, 1)`,
    `max`, `clamp`, `abs`, a conditional, `select`, `k!` and a derived constant (`kk`, `kk + 1`)
    give a `u32` counter after `h(k)`, with the values `main` gave. The counter carries the
    origin, so a `/` over it is refused as A3 says. A start that `main` refused (`-k` of a
    `u32`, `k ** 2`, `k + 0.5`, `K + k` with a module constant `K`) keeps the `f32` it has
    here. A start through a `let` or a function result (`let y = k;` then `j = y`, `j = g()`)
    is a value of items 1 and 3, and part 4a takes it up.
  - "실수 나눗셈으로 허용": a float-written literal or constant in either operand makes a
    float division, which is accepted.
  - "수용" and "지금대로 두고 기록": the three extra refusals stay; a `let` that takes the
    constant only by a later assignment adds no origin (`let y = x; y = k;` then `y / 2` stays a
    float division), and a `let` initialized from the constant keeps its origin when it is
    assigned another value later.
  - "먼저 별도 PR로 고치기": the fold of a scalar cast is fixed in pull request #1217, which
    this part takes when it is on `main`. Pull request #1217 merged on `main` as `3b242e9b`
    on 2026-11-10, and this part merged it in: the rows of a cast (`u32(K) / 2` is 3,
    `u32(K) - 8` is 4294967295, `u32(A) + 1` is 0) give the typed value, the same as the
    written number, and `abstract-const.test.ts` reads each in both halves.
  - "4a와 이어서 머지": part 3 and the first part of items 1 and 3 merge one after the other.
    The uses that are no division and that a `let` initialized from a constant makes refused
    (`let y = k;` then `vi + y`, `xs[y]`, `h(y)`, `switch (y)`, `xs[g()]`) are that part's to
    fix, and its tests cover them.
  - The review's other findings, each with a test that reads both halves: the named edit
    compiles where the quotient stands (M1: a typed integer position names the declaration
    with the type it asks, an index the other reads' type, else the `/` converted to that type;
    a float position converts, a bitwise operation as a whole); the subject and the edit are
    the author's text across an import (M4: `L.K`, `KK`); the `'f64'` precision moves are
    stated as a rule (M5, below); `checkDocuments` and the language service replace a file's
    own mismatch around a refused `/` as `compile()` does (M6); `n ^= K` out of range is
    refused with §13's sentence; `u32(-C)` with `C = 0.1` is `0u`; and each of the 23
    surviving mutants has a test or its code is removed where no program reaches it.
- The third independent review of pull request #1184 at `345d3ae8` (2026-11-10), and Amendment
  A4 (PR #1224), implemented in part 3, each with a test that reads both halves:
  - F1: a closure or a local function that captures a variable carrying the origin carries it.
  - F2 and F8: a result type that the editor's projection writes is not the author's, so a
    function declaration, an arrow and a function expression infer their result in the editor
    as `compile()` does. A recursive function declaration is the one `TS8031` in both halves.
  - F3: the named edit is checked. The front end compiles the source with each candidate edit
    and names the first that adds no error. Where none does, the program holds a second mistake:
    the edit that adds fewest errors is named. (Changed by the fourth review's decision 1 below:
    a mismatch around the `/` stays only where that edit leaves it.)
    [fact, measured 2026-11-11 with the review's checker over its matrices] 270 of 15,223 named
    edits still leave a diagnostic (321 of 15,215 at `345d3ae8`). Each of their 47 distinct
    shapes was refused on `main` too: a negation of a `u32`, `sign` or `Math.trunc` of an
    integer, a vector constructor of mixed element types, a negative index, `u32` of a negative
    value, and a vector converted by `f32(v)`.
  - F4, "선언된 타입으로 보기": a typed constructor ends the origin.
  - F6 (a conversion that starts a counter declares the counter's type) is not part 3's: see
    the fourth review's decision 2 below.
  - F7: a pattern binding carries the origin of the element it reads.
  - F10, "거부 유지하고 목록에 기록": `id(k) / 2` with a generic `id` stays refused.
  - A variable of written numbers alone (`let w = 3`) declares no type and carries an origin that
    reaches no constant, so `(k + w) / 2` is refused as A3 says, and `let w = 3.5` makes a float
    division.
  - Not changed, and handed back for a decision: F5. A library function that the importing
    program does not keep is not in the linked program, so its `/` is not lowered there.
- The fourth independent review of pull request #1184 at `b53fb228` (2026-11-11). The owner
  decided three findings in the Claude Code session on 2026-11-11:
  - [decision, owner, 2026-11-11] Finding 1, Rule 12.4 against Rule 5.1's sentence on an edit
    that does not compile: "12.4: 진단 하나". Where no edit compiles, a mismatch around the `/`
    stays only where the edit the sentence names leaves it. `xs[-k / 2]`, `f32(h(-k / 2))`,
    `f32(vi + -k / 2)` and `let j: u32 = -k / 2` give one diagnostic each, as on `main` and at
    `345d3ae8`. Rule 5.1's last sentence and surface §13 say so.
  - [decision, owner, 2026-11-11] Finding 2, the third review's F6: "별도 버그 수정 PR로
    분리". Part 3 does not change how a conversion starts a counter; the bug fix is pull request
    #1235 from `main`, which needs nothing of part 3. Until it was merged, part 3 refused every
    counter started by `u32(…)` of a constant of no fixed type, or of arithmetic over one, where
    the counter is used as a `u32` (deviation 13): a module constant (`u32(KM)`, 25), a
    function-local constant with no declared use (25), `u32(k + 1)` after `h(k)` (22), `u32(k)`
    with `j < vi` (7) and `a += f32(j + vi)` (50). Closed: #1235 merged on `main` as `2fae525a`,
    part 3 merged it in, and each of the seven rows of `abstract-const.test.ts` ("a counter
    started by u32(…) of an untyped constant counts in u32") gives `main`'s value in both
    halves.
  - [decision, owner, 2026-11-11] Finding 7, two quotients each the other's other read: "A4대로
    거부 유지". With `const K = 8;`, `let j: u32 = K / 2; let i: u32 = K / 2;` refuses both. It
    is a row of "Newly refused" in `CHANGELOG.md`.
  - Finding 3: an `f32` edit leaves an index and a shift amount integers
    (`vec2(k, 5)[k] / 2` names `vec2(f32(k), 5)[k] / 2`).
  - Finding 4: the edits are checked in rounds. In a round, an edit in an expression statement
    shares a compile with one edit of each other statement, and an error there is the edit's
    whose statement holds it. An edit is compiled alone, as the sentence names it alone, where
    another edit could change what it sees: a declaration edit (it changes every read of the
    constant, and one compile serves every refusal that names it), an edit in a statement that
    declares a name, and an edit of a shared compile that adds an error outside every refused
    statement. The fifth review (at `66f33372`) found that an earlier version charged a
    declaration edit only with the errors outside every refused statement, so it named edits
    that do not compile alone (`f32(vi + k / 2) + x * (k / 3)` named `const k: u32 = 7`).
    [fact, measured 2026-11-11] On the review's 1,890 programs of many `/` (`M.json`), each
    named edit equals the one of checking each edit alone (`b53fb228`); 486 programs report one
    diagnostic fewer, the mismatches of decision 1. At N = 100 refused lines, `compile()` takes
    211 ms and the editor 266 ms (`main`: 124 and 199 ms).
  - Finding 5: the uses that are no division and are refused where the written number is
    (`f32(~k)`, `f32((k | 1) >> 1)`, `f32((k % 4) >> 1)`), and the value move of
    `f32(~(k << 1))` (4294967281 to -15), are rows of `CHANGELOG.md`.
  - Finding 6: a recursive function declaration is the one `TS8031` in both halves. A recursive
    arrow `const` shows `TS7023` beside `TS8031` in the editor, as on `main`. Open item.
  - Finding 8: `tshc check` prints no related site for a refusal that stands on an importing
    file's read. Open item.
- Open deviations recorded after the fifth review, each with the owner's decision of 2026-11-11:
  - [decision, owner, 2026-11-11] Issue #1245, "이슈로 기록하고 진행": the edit check compiles
    each edit in a statement that declares a name alone, so a file where each refused `/`
    stands in such a statement costs N compiles of the file (N² in all).
  - [decision, owner, 2026-11-11] Issue #1246, "이슈로 기록": the named edit compiles where the
    quotient stands, and it can leave a mismatch in a caller of the function that holds it.
- [fact, measured 2026-11-11 on `main` at `cbb72182` merged in] Pull request #1191 (#1186)
  places an error of a program in the first file that reports it when compiled alone. A library
  compiled alone does not refuse its `/` when only an importing file reads the constant as an
  integer, so the refusal of "편집기를 컴파일러에 맞춤" now stands on that read in the importing
  file, with the `/` in the library as its related site, in `compile()`, `checkDocuments` and
  the editor (`noteUse` in `reportAbstractDivisions`). The mismatch the library raises alone
  around the `/` is the same mistake: each reader shows one diagnostic. A library that also reads
  the constant as an integer refuses the `/` itself, where it stands.
- [fact, measured 2026-11-10] M5, the rule of the `'f64'` precision oracle: a read of a module
  constant by its name carried the double the author wrote before part 3, and a value the front
  end folded from the constant at compile time carried its `f32` rounding. A value moves there
  exactly where the front end folded such a read: `const C = 0.1; const D: f64 = C;`
  (0.10000000149011612 to 0.1) and `const K = 4294967295; u32(K)` (4294967040 to 4294967295).
- [fact, measured 2026-11-10] Arithmetic other than `/` through a function result follows the
  row of A2 ("규칙대로 두고 기록"): `function g() { const k = 7; h(k); return k; }` with
  `f32(g() - 8)` was 4294967295 and is -1, and `f32(g() * 1000000000)` was 2705032704 and is 7000000000.
- Deviations of part 3, each open for the audit at the end:
  - Hover is not changed: a declaration and every read still show `const K: f32`, also at a
    read the compiler types `u32`. Until item 4 is delivered this is a deviation from Rule 12.7
    ("The language service and the compiler must name one vocabulary") and from the `getHover`
    row of `docs/language-service-api.md` (line 485: "the COMPILER's type for every name the
    front end declared in this document"). Item 4 is its own part. Closed by part 5
    (pull request #1260).
  - Closed by Amendment A2 ("하나만, 수정안으로 기록"): the refusal sentence names one edit,
    where "Proposed" says that it names the two fixes. It names the one that compiles where
    the quotient stands.
  - `%` is read through a constant of no fixed type (`xs[k % 8]`), which compiled before; the
    written `xs[7 % 8]` stays refused, on `main` and on the branch.
  - An exported constant of no fixed type keeps its `f32` declaration in reflection, the
    manifest and the host view. The estimate of item 2 (the host view spells it `number`) is
    neither implemented nor measured.
  - A position that reads a written number through a check that part 3 did not reach reads the
    constant as an `f32`, as on `main`. Such a program stays refused; it computes no other
    value.
  - Rule 5.1's sentence "the literal must be an `f32`" stays for an unannotated `let`, a field
    and a function's result until items 1 and 3 are delivered.
  - Closed by pull request #1191 (#1186) and the note below: F9 of the third review (the editor
    showed nothing where `compile()` of the importing file refused in the library file).

**Part 4, the first part of items 1 and 3 (4a).** Pull request #1250, which merges right after
#1184 (Amendment A3, "4a와 이어서 머지").

- Delivered: a function-local `let` of integer-written numbers, of a constant of no fixed type
  that is one, or of `+ - * /` over those, takes its type from its uses
  (`src/compiler/ts/use-inference.ts`: each pass records what each use asks, and the module is
  lowered again with the decisions until none is new); where no use decides, it is an `f32`.
  The counter of a `for` that is not counted is such a `let` (Amendment A1); a counter that
  starts at an undecided `let` takes its type from the counter's own uses. A `/` or `/=` whose
  operands are all integers by inference is refused through part 3's rule, with the one checked
  edit (`inferredOrigin`). A function that writes no result type and returns a value over a
  function-local constant returns the type that value had before part 3, as A4 keeps a
  counter's. Rule 5.1 and surface §13 say so; module variables, class fields and a function's
  result that its callers decide remain `f32` until part 4b.
- Part 3's deviation 10 (M3) is disposed of: `let y = k;` with `vi + y`, `xs[y]`, `h(y)`,
  `switch (y)`, `xs[g()]` with `g` returning `k`, and a counter started through a `let` or
  `g()`, give the values they had before part 3, in both halves (`use-inference.test.ts`).
- [fact, measured 2026-11-11] The reviews' matrices A, B and M (the fourth review's scratch),
  against `main` and against part 3 at `774870a7`: every program that changes against part 3 is
  one of these classes. Newly accepted, refused on `main` and on part 3: a `let` its uses type
  beside a declared value (`let y = k; y / vi`, 273). Newly refused, accepted by part 3 and
  refused on `main` for another reason: a `/` over a local that the declared uses of changes
  0036 and 0037 make an integer (`k / n` with `let n = 2; h(n)`, 133). Accepted on `main` and
  on part 3 and refused now: the same with both operands integers by inference
  (`h(k); let n = 2; h(n); k / n`, 18; decisions Q6 and Q11). Back to `main`'s value from part
  3: `g() / vi` (29) and `g() - 8` (4). A value that changes against both: `let j = K; d * j`
  with `d: f64` (16), now the exact double. No division sentence differs between the halves.
- [question, 2026-11-11] Amendment A1 makes the counter of an open `for` a value of item 1,
  an `f32` where its uses decide nothing. A `/` over it then divided floats with no diagnostic:
  `for (let j = 0; ; j++) { a += f32(j / 2); if (j > 5) { break; } }` gave 9 on `main` (an
  `i32` counter) and gave 10.5. Amendment A2 says that no program changes its value through a
  division without a diagnostic. The two pointed different ways for this program.
- [decision, owner, 2026-11-11] "A2 우선: 거부". A2 holds. A `/` over the counter of an open `for`
  that no use gives a type is refused with `TS8003`, as item 3 refuses a `/` over an integer:
  one edit, checked to compile where the quotient stands (A2, "하나만"), in both halves. The
  program above is refused with `"j" is the counter of a "for" that is not counted, and no use
gives it a type. No operand of "j / 2" has a declared type, so the "/" does not say which
division it is. Write "f32(j) / 2" for the float division.` A declared counter,
  `let j: i32 = 0`, keeps the integer division and gives 9 (`use-inference.test.ts`, "an open
  counter that no use gives a type"). Rule 5.1, surface §13 and the CHANGELOG say so.
- Review of #1250, finding 1, is disposed of: a counted `for` whose start or bound reads a value
  its uses type gave that value an `i32` demand from the counter's default type. The default now
  asks an integer of no kind (`counterDefaultI32` in `use-inference.ts`), so the other uses
  decide: `let n = 0; n += vi; for (let j = 0; j < n; j++)` makes `n` and `j` a `u32`, as
  `let n: u32 = 0` does (`use-inference.test.ts`, "a counted for whose start or bound its uses
  type").
- Open items, recorded by the owner's decision and not done in part 4a: issue #1255 (a large
  initializer used only by a bitwise operation or an index settles to `i32`) and issue #1256 (a
  generic function's body shares one decision of inference). The review's low gaps stay open:
  `~f` records no integer demand; `let b = a` with `a` undecided is not a candidate; a chain of
  decisions is capped at `MAX_INFERENCE_PASSES` (16) passes, each a full lowering of the module.

**Part 5, item 4, the hover (first part).** Pull request #1260.

- Delivered: the hover of a constant of no fixed type (Rule 12.7, decision Q3). At the
  declaration and at an import that names it: `const K = 3 (i32, u32, f32 or f64 where it is
read)`, and `const C = 0.1 (f32 or f64 where it is read)` for a float-written constant. At a
  read: the type the compiler gave that read (`const K: u32` in `vi * K`), also in a file that
  imports the constant, in that file's program. In the declaring file of a constant that only
  importers read as an integer, nothing decides, so its reads there show `f32` and its
  declaration the words. A function-local `const`, a derived constant, a member of a namespace
  (`const Tone.GAMMA: f32`) and a static field that no code writes (`static Z = 4 (…)`,
  `(property) S.Z: u32`) read the same way. The front end records each lowering of a read and the
  type a retarget gives it (`noteIntegerRead`, `noteF64Read`, `noteCastRead` in
  `src/compiler/ts/abstract-const.ts`), keeps the table per source file (`abstractConstTableOf`
  in `src/compiler/ts/symbols.ts`), and maps a linked compile's table to the entry
  (`compileLinked`). A lookahead lowering whose result the program does not keep records nothing
  (`peekingReads`). `src/language-service/hover.ts` (`abstractConstLine`) reads the table and
  computes no type. Tests: `src/language-service/abstract-const-hover.test.ts`, both halves on
  each source. The hover tests that pinned `const K: f32` at a declaration now pin the words
  (`hover.test.ts`, `imported-symbol-hover.test.ts`). No emitted text, golden or diagnostic
  changes.
- Already true on `main` and kept: the hover of a local, a field and a module variable is the
  compiler's type, a value whose `/` is refused hovers as the type inference gave it
  (`let k: u32`) beside the one `TS8003` at the `/` (tested here), and an imported function hovers
  as the compiler's type in the importing program (`importedSymbolAt`).
- Closed: part 3's deviation "Hover is not changed" for a constant of no fixed type.
- Deviations, open:
  - The hover cases of a function whose callers decide its result (`function g(): u32`), of a
    function with two copies (the words at the declaration, the copy's type at a call), and of
    a local in each copy (Amendment A1, "사본마다 추론") need part 4b, which makes those
    results and copies. Until 4b such a function returns `f32` in both halves, and its hover
    says `f32`. They are delivered with or after 4b.
  - A read whose lowerings give it two types keeps the words at the read, where item 4 names
    the compiler's type: a read in a generic function's body that two instances type apart, and
    the start of a loop counter that the front end lowers again at its type on `main`
    (Amendment A4, `withReadTypes`). The words are true for every lowering.
- [decision, owner, 2026-11-11] "이대로 수용". Item 4 shows the `const` form only. The owner
  accepted the two spellings this part chose: a static field that no code writes reads
  `static Z = 4 (i32, u32, f32 or f64 where it is read)` at its declaration and
  `(property) S.Z: u32` at a read, and a member of a namespace reads `const Tone.GAMMA: f32` at
  a read. This deviation is closed by the decision.
- The independent review of pull request #1260 at `6838bcd6` (2026-11-11) found three hovers
  that named one wrong type, and one alias shown as the constant's own name. Each is fixed in
  this part with a test in `abstract-const-hover.test.ts` that holds the hover to the type in
  the WGSL:
  - A loop step folded to its counter's type (`j += K` with a `u32` counter emits `j += 2u`)
    and a `switch` label folded to its selector's type (`case 3u:`) are recorded at that type
    (`noteFoldedRead`). The fold is recorded for the hover only and is no integer read for the
    division rule, as before.
  - A generic instance that a lookahead lowering makes and keeps (the bound of a counted `for`
    that calls `g(vi)`) records the reads of its body: a function's body is lowered with its
    reads recorded wherever it is reached (`unpeekedReads` in `fillFunctionBody`), so a body
    read at two types by two instances keeps the words.
  - The name an import or an export gives the constant (`import { K as Q }`) reads
    `(alias) const Q = 4 (…)` at the import, as TypeScript marks an alias.
  - Not part of this change, filed by the session's coordinator: issue #1261 (`K | J` emits an
    `f32` variable) and issue #1262 (a workgroup size given by a module constant is refused with
    `TS8037`).
- The second review of pull request #1260 at `c4f1d3c6` (2026-11-11) found the emit and the
  diagnostics identical to `main` over 295 sources, and three hovers to fix, each with a test in
  `abstract-const-hover.test.ts`:
  - A float-written constant folded to an integer step or label (`j += C` with
    `const C = 2.0`, `i += C * 2` with `const C = 1.5`, `case C`) reads in the declaration
    words, as `u32(C)` does: the fold converts the written number (`noteFoldedRead` checks that
    every written number is integer-written).
  - A `switch` label records the selector's type only once it is accepted: a label refused with
    `TS8017` (`case -K` on a `u32` selector) keeps the `f32` read it was lowered as.
  - Every name an import or an export binds is marked as an alias, as TypeScript marks it:
    `import { K }`, `import { K as Q }`, and `import { R }` of a re-export `export { K as R }`
    read `(alias) const … = 4 (…)` at the import.

**Part 6, the second part of items 1 and 3 (4b), with the hover of item 4 it owes.** Pull
request #1264.

- Delivered: a module variable and a static field that code writes (surface §24, Rule 8.13), and
  a class field (Rule 8.14, surface §26), with no annotation and initialized by integer-written
  numbers, take their type from their uses through part 4a's inference (`inferredModuleVar` in
  `src/compiler/ts/module-vars.ts`, `inferredFieldOf` in `src/compiler/ts/structs.ts`); where no
  use decides, each is an `f32`. A function of the file or of a namespace that writes no result
  type and whose first `return` is an integer-written number or a value no use has decided takes
  its result from its calls (Rule 8.19; `noteCallerDecided`, `callerDecidedCall` and `inCopy` in
  `src/compiler/ts/use-inference.ts`, the copies in `lowerSourceFunctions`). Each call records
  what its own use asks, an `f32` use included. Where every call that decides asks one type, the
  function returns it. Calls that ask two or more types get one copy for each type but `f32`,
  named as an instance of Rule 8.9 is (`g_u32`), and the function keeps the `f32` result. Each
  copy lowers its body under its own key, so its locals and its calls decide apart (Amendment
  A1, "사본마다 추론"). A `/` over such a variable, field or call that only inference made an
  integer is refused through part 3's rule, with the one checked edit. Rules 5.1, 8.14 and 8.19
  and surface §13, §14, §24 and §26 say so.
- Delivered, item 4 (part 5's open deviation 1): `function g(): u32` for a function its callers
  decide to one type; for one with copies, `function g() (u32 or f32 where it is called)` at the
  declaration, the copy's result at each call (`function g(): u32` in `vi + g()`), and
  `let k (u32 or f32 where "g" is called)` at a local the copies type apart
  (`recordResultCopies`, `recordCopyCall` in `src/compiler/ts/symbols.ts`; `resultCopiesLine` in
  `src/language-service/hover.ts`). The language service reads the field type the projection
  wrote as not the author's (`hasNoWrittenType`), as part 3 reads a static field's.
- Tests: `src/compiler/ts/use-inference-module.test.ts`, both halves on each source, the hover
  where the type is the point, and the CPU oracle.
- [fact, measured 2026-11-11 against `main` at `8923b2d0`] Programs that change: newly accepted,
  each refused on `main` for an integer use of an `f32` (`let n = 0; n += vi`,
  `this.m += v`, `vi + g()`). Newly refused: none; each `/` this part refuses stands in a program
  that `main` refused for its integer use. A value that changes: a variable, a field or a function
  result of integer-written numbers whose use is an `f64` is an `f64` (`let n = 16777217; d * n`
  multiplies by 16777217 on a device, where it multiplied by 16777216), as part 4a's `let` is.
  `CHANGELOG.md` names each class.
- The choices the first revision made by default, and its deviation 1 (only a function at the
  top of a file or of a namespace), went to the owner: Amendment A5 decides each. Implemented in
  this part: the result of a method, a getter, a static function, a local function, an arrow
  function and a generic function's instance follows the same rule (`planResult` in
  `lowerSourceFunctions`, the calls in `src/compiler/ts/lower/caller-decided.ts`); a copy is made
  the first time a call asks for its type (`copyOfResult`); an exported function or a member of
  an exported class keeps the `f32` the host reads; a `/` over a call of a function that some
  call makes an integer is refused, whichever copy the call takes (`integerResult`). A call of
  such a function is a value no use has decided as soon as its function is found in the pass,
  and a call's decision reaches its function in the next pass, so a chain takes one pass a link.
  A call in a conversion (`u32(g())`) decides nothing, as F19 requires. Each copy has its own
  local functions (`g_u32_inc`), so what they capture has the copy's types.
- The independent review of pull request #1264 at `d2296760` (2026-11-11), each fixed with a test
  that reads both halves in `src/compiler/ts/use-inference-module.test.ts`:
  - Finding 1: two functions of one short name (`g` and `N.g`) shared their decisions, and dead
    copies were emitted. The calls are now counted for their function's declaration and emitted
    name (`calleeKeyOf`), and a copy is made only where a call asks for it.
  - Finding 2: a write to a static field the file writes (`S.n += vi`, `S.n = vi`) recorded no
    demand. The written field is marked as its read is (`lowerStaticFieldTarget`).
  - Finding 3: a result whose returns give two types where its calls fixed one said "declared
    u32", which the author never wrote. The sentence now names the calls:
    `Function "g" returns u32 where its calls use it and f32 at a "return"; …`. A chain longer
    than `MAX_INFERENCE_PASSES` follows no longer leaves some links decided and others not: the
    last pass switches every such result off (`switchCallersOff`), and the mismatch at a call of
    one says to write its result type. [fact, measured 2026-11-11 at `fdf1364e`] A chain of 10
    links compiled; one of 16 was refused (at `d2296760`, 8 links already failed). See the second
    review below.
  - Finding 5 (information, not fixed here; the session's coordinator files an issue): compile
    time grows fast with the depth of an expression, on `main` too, and part 4b adds passes.
    [fact, measured 2026-11-11 on this branch with the review's `timing2.ts`] One 24-term
    expression over 8 functions with copies takes 30.6 s; over 6, 403 ms; with no copies, under
    100 ms.
- The second independent review of pull request #1264 at `fdf1364e` (2026-11-11) compared its
  corpus against `main` with no difference, and confirmed six findings, each fixed with a test that
  reads both halves in `src/compiler/ts/use-inference-module.test.ts`:
  - Finding 1: the pass cap switched off every function of the file, also one outside the chain
    (`function k() { return 7; }` with `f32(vi + k())` beside a 16-link chain that asks only
    `f32`). A call's `f32` alone now lowers nothing again, so such a chain uses up no pass, and the
    cap switches off only the functions no call has given another type yet (`switchCallersOff`).
    [fact, measured 2026-11-11] `k` is a `u32` beside chains of 10, 16 and 20 such links (eval
    10.5); an integer chain of 16 links compiles, and one of 17 is refused with one diagnostic
    that names `g16`, the first link switched off.
  - Finding 2: `export { g }` did not keep the `f32` the host reads. The front end and the host
    face now read one definition of what the host imports (`src/compiler/ts/host-exports.ts`):
    an `export` modifier and an `export { … }` clause, `export { g as h }` included. The author's
    default export has no host face (Rule 11.10), so it keeps none.
  - Finding 3: the local functions of a copy could take the name of a function the author wrote
    (`g_u32_inc`). A copy whose body declares local functions takes a name that no function of
    the module begins with (`g_u32_1`, `g_u32_1_inc`).
  - Finding 4: one call that decides a method, a getter, an arrow function or a local function
    hovered as `number`, and so did a generic instance's call with copies. Every such decision is
    recorded, and the hover shows `(method) C.m(): u32`, `(getter) C.m: u32`,
    `const m: () => u32`, `(local function) m(): u32`, and at a generic instance's call the copy's
    result.
  - Finding 5: a `return` that reads a captured variable typed apart by the copies was refused under
    the emitted name (`t_inc`). The sentence names the function as written and the variable:
    `… at a "return" that reads "base", a variable of the function around it: every copy of "inc"
reads the one "base", which has one type (Rule 8.19). Write the type of "base", or the return
type of "inc".` The program stays refused, as on `main`, with one diagnostic.
  - Finding 6: a refused `/` over a getter's read named `C.m()`; it names the read as written,
    `c.m`. The note of the pass cap is matched to the calls of the switched-off functions, not to
    a name.
- The third independent review of pull request #1264 at `574b1dc1` (2026-11-11) found no change
  against `main` in its corpus and in the host face of 219 files, and confirmed five findings, each
  fixed with a test that reads both halves (`use-inference-module.test.ts`, and
  `host-face.test.ts` for the host's half):
  - Finding 1: an exported function with copies had no host face (`export declare const g:
never`), since the copy recorded a symbol at the function's name. A copy records none
    (`recordName`), so the host face binds the function itself, with the `f32` the host reads:
    `export declare function g(): f32` for `export { g }`, `export { g as h }` and
    `export function g`, called from the host and type-checked there. An exported arrow function
    (`export const g = () => 3`) has no host face on `main` either, with or without copies, since
    the front end records no symbol at its name; that is not part of this change, and it stays.
  - Finding 2: the hover at a call of a generic function's instance shows the call's type
    arguments and the instance's parameter types (`function m<f32>(a: f32): u32`).
  - Finding 3: the cap switched off a function whose calls asked only `f32`, which then took a
    type its call did not ask. A function whose calls asked only `f32` is decided, and is not
    switched off; the chain's one diagnostic stays.
  - Finding 4: the cap counts the lowerings of the module, which every chain and every other
    inferred value share, not the links of one chain. Counting it per chain would need a fixed
    point for each chain; Rule 8.19 and surface §14 say what the cap counts instead. [fact,
    measured 2026-11-11] The review's program (a 16-link chain beside `let a = 3; let b: u32 = a +
vi;`) compiles now, since a call asks for its copy in the lowering that settles its body.
  - Finding 5: a call inside a body whose result another call fixed (`function q() { return m(); }`
    with `x * q()`) read the result `m` had, and recorded no use, so `m` got no `f32` copy and
    `q` was refused. Such a call records its use until a use decides it (`open`), and `m` keeps
    the `f32` beside its copy `m_u32`, in both directions.
- The fourth independent review of pull request #1264 at `dbec4ba1` (2026-11-11) found two
  findings; the owner decided the same day to fix both in this part. Each is fixed with a test that
  reads both halves:
  - Finding 1: the `f32` ask did not pass through two forwarding links
    (`function r() { return m(); } function q() { return r(); }` with `x * q() + f32(vi + m())`
    was refused). Two causes: a call's `f32` decision lowered nothing again where its function had
    another type, and a call's decision, made while its function's body had one result, stayed
    when a later pass gave that body the `f32` beside copies. A call's `f32` now lowers again
    where its function had another type, and the body of a function whose calls fixed its result
    is lowered under a key of that result (`setHomeTag`), so its calls and locals decide anew
    when the result changes. The ask passes through any number of links: chains of two and three
    links, and asks of `u32` through `q` beside `i32` through `r`, compile.
  - Finding 2: since a copy records no symbol, the hover at a call of a function an imported file
    declares showed the declaration's `f32` where the call takes a copy. The linked compile maps
    the calls of functions with copies to the entry (`mapResultCopies`), and the hover at such a
    call shows the copy's result (`importedCallLine`). The host face does not change.
- The fifth independent review of pull request #1264 at `19ba7837` (2026-11-11) found the corpus,
  the host face and the timing clean, and three findings. The owner decided the same day to fix
  the two hover findings here, each with a test that reads both halves:
  - Finding 1: a call through a namespace import (`ns.g()`) hovered the declaration's `f32`, since
    the linked compile records the call where `ns` starts. The hover looks the call up at the
    name and at the start of what the call names (`importedCallLine`).
  - Finding 2: a call of an imported generic function dropped its type arguments. It shows them
    as a call in the declaring file does (`function g<f32>(a: f32): u32`).
  - On the same path, a call of an imported class's method and of an imported arrow function
    hovers as the copy it takes (`(method) C.m(): u32`).
- Deviations, open:
  - A generic class's field shares one decision across its instances, as issue #1256 records
    for a generic function's body (deferred by the owner).
  - A call of a function with copies inside a body that is itself copied takes two copies; its
    hover keeps the words.
  - Issue #1271 (the owner's decision of 2026-11-11, recorded as open): a local typed from a call
    result that a later pass changes (`function q() { let k = 2; return m() * k; }`) keeps the type
    it took from the earlier result.

Not delivered yet: the document part of item 5, item 5 for `journeys/` and the helper sources of
`examples/` (Amendment A1), and the audit.

## What it owes downstream

Expected work (draft):

- **typeshade.github.io** (repository typeshade/web): the language reference text on literals,
  the removal of the `TS8053` entry in apps/typeshade/src/lib/error-codes.ts, and each snippet
  that writes a cast or a decimal point only to type a literal. Record 0134 in
  `compiler-changes.md`.
- **vscode-typeshade**: plugins/typeshade/skills/typeshade/references/language.md lines 205-214
  at `db3f417` say that "an index and arithmetic decide nothing", that `let i = 0` is an `f32`
  and that the default will change to `i32`; all three change. The `TS8053` row of
  references/diagnostics.md and the `TS8053` mentions in docs/design.md (lines 607 and 612) go.
  The extension 0.3.0 on the Marketplace was a test build with the `f32` default (F11, OD-6); no window is owed to its users. Record 0134
  in `compiler-changes.md`.
- **typecv** and **typeaudio**: dropping casts is optional cleanup. A module constant above 2^24
  now reads at its exact value; review each. Record 0134 in `compiler-changes.md` when the pin
  moves.
- **radiance** and **typenn**: no grep hit (F12); nothing is owed beyond the record of the id
  if a later pin requires it.
- **typeplot** is not in `DOWNSTREAM_REPOS`; it holds 130 hits (F12) and owes nothing under
  this process.
