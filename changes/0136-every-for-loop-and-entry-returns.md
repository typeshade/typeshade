---
id: '0136'
title: A for loop is no longer refused for not being counted, the counted form becomes the compiler's own fact, and an entry's return type is inferred where its body says it
status: implemented
rules:
  - '7.5'
  - '8.19'
  - '8.22'
surface:
  - 3
  - 14
  - 16
  - 17
  - 65
exports: []
exports-removed: []
codes: []
examples: []
names: []
downstream:
  - repo: typeshade.github.io
    what: Rewrite the TS8006, TS8007, TS8008 and TS8021 entries of src/lib/error-codes.ts to the sentences that remain, the guide's control-flow pages (content/guide/ko/control-flow.md and its English twin) that say a for loop must be counted and that an entry writes its return type, and the pages generated from Rule 7.5, Rule 8.19 and surface §17; record 0136 in compiler-changes.md
  - repo: vscode-typeshade
    what: Rewrite the skill's references/language.md (a for loop must be counted; an entry that returns a value needs its annotation, line 444 at db3f417) and references/diagnostics.md (the TS8006, TS8007, TS8008 and TS8021 rows), and record 0136 in compiler-changes.md when the pin moves
---

**Document control**

| Field                         | Record                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| ----------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Identity and status           | Proposal 0136, `status: draft`. The front matter is the identity and lifecycle authority.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| Date and attribution          | Drafted 2026-11-09 (UTC) by an AI agent (Claude Code) at the owner's direction, and revised the same day after the independent review recorded below. The dates are drafting and revision dates. It is not an approval date. Git authorship of the containing commit is not an approval signature.                                                                                                                                                                                                                                                                                                                      |
| Request source                | The owner (Seungup), in a Claude Code session on 2026-11-09, in Korean. The owner asked which parts of the supported surface push onto the author work that the language or the compiler should do, judged against `OD-3`. From an audit of the surface, the owner chose two items for this proposal: the refusals of a `for` loop that is not counted (`TS8006`, `TS8007`, `TS8008`), and the return type an entry must write (`TS8021`). No GitHub issue is recorded.                                                                                                                                                 |
| Applicability / effectivity   | Expected: `docs/language-design.md` Rules 7.5, 8.19 and 8.22 (its R1 clause), §7.1 (the definitions, not a rule) and Appendix B's Rule 7.5 row, `docs/use-typeshade-surface.md` §14 and §17, `reqs/`, `src/compiler/ts/lower/control.ts` (`lowerFor` and the counted analysis it calls), `src/compiler/ts/loop-bound.ts`, `src/compiler/ts/kernel-loops.ts` (the R1 sentence), `src/compiler/ts/lower/function.ts` (the entry return), `src/language-service/` (the recorded inferred return), the IR `for` statement if a header carries two statements (decision F2), `CHANGELOG.md`. No release version is assigned. | <!-- doc-refs: skip — the file as it was; since series S13 it is the directory src/compiler/ts/loop-bound/ --> |
| Review baseline               | `main` at `583891d2` (merge of pull request #1120), 2026-11-09. The measurements of the compiler were made on `2cc98b8f`, the commit before it; `583891d2` changes no file under `src/compiler/` that they read (it adds `OD-5` and part 2b of change 0120). Change 0130 is `accepted` and not yet implemented on either commit.                                                                                                                                                                                                                                                                                        |
| Review and revision authority | Pull request #1124 (draft). Git records the revisions of this file. The merge of that pull request with `status: accepted` will record the decision.                                                                                                                                                                                                                                                                                                                                                                                                                                                                    |

## What changes

The examples in this proposal are written in the final form of change 0130 (accepted, not yet
implemented): an entry is `@vertex export function vs(…)` or `@fragment export function fs(…)`.

### Item 1: a `for` loop is no longer refused for not being counted

Today Rule 7.5 says "A `for` loop must be counted". The front end refuses every other `for`, and
most refusals tell the author to rewrite the loop as a `while`. Measured on `2cc98b8f`, each in a
fragment entry (`compile()`; the editor shows the same `typeshade` diagnostic):

| The `for` an author writes                       | Today                                                                                                                                                        |
| ------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `for (;;) { …; if (c) { break; } }`              | `TS8007 for is missing an exit condition. A for loop is counted; a loop that ends at a break is "while (true) { … }".`                                       |
| `for (let x = 0.; x < 1.; x += 0.25)`            | `TS8003 Type mismatch: cannot compare i32 and f32 …` (the counter is made an `i32` whatever its initializer)                                                 |
| `for (let x: f32 = 0.; x < 1.; x += 0.25)`       | `TS8008 for induction must be i32 or u32, got f32.`                                                                                                          |
| `for (let i = 0, j = 10; i < j; i++, j--)`       | `TS8008 for-init must declare exactly one identifier.`                                                                                                       |
| `for (k = 2; k < 6; k++)`, `for (; k < 6; k++)`  | ``TS8008 for-init must be `let i: i32 = <start>` or `let i: u32 = <start>`.``                                                                                |
| `for (let i = 0; i < 6;) { i += 2; }`            | `TS8008 for-update is required (e.g. i++).`                                                                                                                  |
| `for (let i = 0; i < n; i++) { n -= 1; }`        | `TS8006 for bound reads "n", which the loop body writes, so it does not bound the loop. Read it into a const before the loop, or write the loop as a while.` |
| `for (let i = 0; !done; i++)`                    | `TS8006 for exit must compare "i" to a bound (e.g. i < 16, or i < n). A loop that ends some other way is a while loop.`                                      |
| `for (let i = 0; i < n && acc < 3.; i++)`        | `TS8006 for exit joins the bound "i < n" with "acc < 3.", and a counted loop's exit is its bound alone. … or write the loop as a while.`                     |
| `for (let i = 0; i != n; i++)`, `n` a uniform    | `TS8006 for exit "i != <bound>" with a runtime bound exits only if "i += 1" lands on it exactly. Compare with <, <=, > or >=.`                               |
| `for (let i = 1; i < 100; i = i * 3 + 1)`        | `TS8008 for-update must be i++ / i += <const>, or i *= / /= <const>.`                                                                                        |
| `for (let i = idx; i !== 0; i >>= 1)`            | the same `TS8008`                                                                                                                                            |
| `for (let i = 0; i < 4; v.x += 1.)`              | the same `TS8008`                                                                                                                                            |
| `for (let i = 0; i < 10; i += 0)`                | `TS8007 for step "i += 0" never advances "i": a step of 0 leaves it where it is.`                                                                            |
| `for (let i = 0; i < 10; i--)`                   | `TS8007 for (i = 0; i < 10; i -= 1) does not exit.`                                                                                                          |
| `for (let i: u32 = 0; i <= 4294967295; i++)`     | `TS8006 for (i = 0; i <= 4294967295; i += 1) walks "i" outside the range of u32 before the condition fails.`                                                 |
| `for (;;) { … }` with no `break` and no `return` | `TS8007`, the first sentence above                                                                                                                           |

Proposed (decision F1, decided by the owner on 2026-11-09, "계속 거부"; with F2.1, "받기"):

- A `for` statement means what it means in TypeScript: run the initializer once; before each trip
  test the condition (none is `true`); after each trip, and at each `continue`, run the update.
- The compiler classifies each `for`. A `for` that meets today's counted shape keeps its counted
  fact (the IR `for`'s `counted`, Rule 7.5's analysis, unchanged). Any other `for` is lowered as an
  open loop, as a `while` is today: an IR `for` with no `counted`.
- The counter's type follows today's Rule 7.5 for every header it covers today: an annotation is
  the type; an unannotated counter whose initializer is an integer literal is an `i32`, or a `u32`
  when the literal is non-negative and the bound it is compared with is a `u32`. So
  `for (let i = 0; i < 10; i++)` keeps an `i32` counter, although `let n = 10` alone is not an
  `i32` today. Only a header that is refused today gets a new reading: an unannotated counter whose
  initializer is a float literal (`for (let x = 0.; …)`) or another expression takes that
  initializer's type, as any `let` does. Proposal 0134 (draft, pull request #1121, "a written
  number takes its type from its uses") changes how a written number is typed; if it is accepted,
  the integer-literal counter follows its rule, and this proposal does not decide that rule.
- Kept refusals, for a loop the compiler proves never ends, the same rule as for `while`: a `for`
  with no condition, or a condition that folds to `true`, and no `break` or `return` that leaves
  it; a constant header whose step never moves the counter; a constant header that never reaches
  its bound, or leaves its counter's type first. Their sentences name the loop and stop telling the
  author to write a `while` (a new text for the same codes, Rule 12.5).
- A kernel function's loop (Rule 8.22): a `for` that is not counted is a candidate loop that the
  proof refuses under R1, as a `while` is today. The function runs on the CPU tier, and the host
  view says why, in a sentence that no longer calls it "a while loop".

What stays refused or out of scope after item 1 (measured on `583891d2` where a sentence is
quoted). Each rule below is not Rule 7.5's and is not changed here:

- An increment or a decrement used as a value, in a condition or anywhere: `for (let i = 0; i++ < 5;)`
  is refused today as a missing update (`TS8008`) and after as `while (i++ < 5)` is today,
  `TS8099 ++/-- is a statement, not a value.`; so is `while ((k = k + 1) < 5)`.
- A call that writes in a loop condition, anywhere but as one side of its comparison: `TS8006`
  (surface §7, Rule 7.9) for a `while` today; the same rule applies to a `for` condition and to a
  `for` update that is not a statement the backends take.
- Two declarations of different types in one header (`for (let i = 0, x = 0.; …)`): GLSL ES 3.00
  declares one type in a `for` initializer. Under F2.1, which the owner chose, the compiler moves
  the declarations ahead of the loop in a block of their own, so the header is accepted.
- `for…of`, `for…in` and labels keep their rules (Rule 7.5, surface §17).

### Item 2: an entry's return type is inferred where its body says it

Today Rule 8.19 lets every function infer its return type from its body, and then says "An entry
point writes its return type, which is its output (Rule 8.2)." An entry with no return type that
returns a value is refused, and the sentence already names the answer: `TS8021 Entry function "fs"
returns a value (inferred type vec4) but has no return type annotation; add ": vec4" to the
signature.` (A vertex entry with no return type also gets a false `TS8020` and `TS8010` beside the
`TS8021`. That is a Rule 12.4 bug, filed as issue #1129; it needs no proposal and is not evidence
for this one.)

The return type of an entry carries the output's attribute (Rule 8.2, change 0111 D2). The
compiler already gives the default one from the type: a bare `vec4` vertex result is
`@builtin(position)`, and a bare scalar or vector fragment result is `@location(0)`
(`src/compiler/ts/lower/function.ts`, the entry signature). It cannot give any other one.

Proposed (decision R1, decided by the owner on 2026-11-09, "struct도 추론"):

- An entry that writes no return type returns what its body does, by Rule 8.19, as every other
  function does. A bare result takes the default attribute of its stage; a struct result takes its
  fields' attributes.
- The return type stays required where it says what the body cannot: a result that is another
  built-in value (`builtin<"frag_depth", f32>`, `builtin<"sample_mask", u32>`), the position with
  an option (`builtin<"position", vec4, { invariant: true }>`), or a location option
  (`location<0, vec4, { blend_src: 1 }>`). An entry whose body cannot be read as one of the
  defaults writes it.
- An object literal returned by an entry with no return type takes the struct whose field names
  it matches, the fallback surface §16 already gives a position that declares nothing. The
  candidates are the structs the program declares that are not used as the type of a binding
  (`uniform<T>`, `storage<T>`), of a module variable or of workgroup memory: a resource struct such
  as `Frame` in `examples/gallery/loops-over-data/loops-over-data.shade.ts` is never an entry's result by inference. The
  literal must match exactly one candidate; a literal that matches none or several keeps `TS8022`,
  and its sentence names the remedy, "write the return type".
- The widened table applies to that position only: an entry's result with no return type. Every
  other position keeps today's table, which holds the structs the program uses. Measured: a used
  `P { a, b }` beside an unused twin `Q { a, b }` compiles today, and must still compile; a
  regression test is owed. Measured too: `return { color: … }` from an entry with `Color` named
  nowhere else is `TS8022 Object literal { color } does not match a known struct.` today; the
  widened table finds `Color`.
- With proposal 0135 (draft, #1123), a struct whose fields carry no attribute can be an entry's
  I/O. An inferred result does not make a struct I/O by itself: the candidates above exclude the
  resource structs, and a struct a binding uses is never inferred as a result. An author who wants
  a struct to be a result and also a binding's type writes the return type.
- `TS8021` keeps its two other sentences (a bare `return` in a function that returns `T`; a
  function that returns `undefined` and no value). The entry sentence leaves.

### The example: `examples/gallery/loops-over-data/loops-over-data.shade.ts`

Before (0130's final form, today's rules):

```ts
@vertex
export function vs(vi: builtin<"vertex_index", u32>): VsOut {
  const x = f32(i32(vi) / 2) * 4. - 1.;
  const y = f32(i32(vi) % 2) * 4. - 1.;
  return { pos: vec4(x, y, 0., 1.), uv: vec2(x, y) * 0.5 + vec2(0.5, 0.5) };
}

function isqrt(x: f32): f32 {
  const a = max(x, 0.);
  let r = max(a, 1.);
  while (true) {
    const next = 0.5 * (r + a / r);
    if (abs(next - r) < 0.0001) {
      break;
    }
    r = next;
  }
  return r;
}

@fragment
export function fs(v: VsOut): Color {
  // … unchanged …
  return { color: vec4(ring, fract(n / 7.), s, 1.) };
}
```

After (both forms stay valid; the author may write either):

```ts
@vertex
export function vs(vi: builtin<"vertex_index", u32>) {
  const x = f32(i32(vi) / 2) * 4. - 1.;
  const y = f32(i32(vi) % 2) * 4. - 1.;
  return { pos: vec4(x, y, 0., 1.), uv: vec2(x, y) * 0.5 + vec2(0.5, 0.5) }; // VsOut
}

function isqrt(x: f32): f32 {
  const a = max(x, 0.);
  let r = max(a, 1.);
  for (;;) {
    const next = 0.5 * (r + a / r);
    if (abs(next - r) < 0.0001) {
      break;
    }
    r = next;
  }
  return r;
}

@fragment
export function fs(v: VsOut) {
  // … unchanged …
  return { color: vec4(ring, fract(n / 7.), s, 1.) }; // Color
}
```

The emitted text of the "before" `isqrt` (measured on `2cc98b8f`) is the open loop the IR spells
as a `for` over a counter the compiler made:

```wgsl
fn isqrt(x: f32) -> f32 {
  let a = max(x, 0.0);
  var r: f32 = max(a, 1.0);
  for (var _w: i32 = 0; true; _w = (_w + 1)) {
    let next = (0.5 * (r + (a / r)));
    if ((abs((next - r)) < 0.0001)) {
      break;
    }
    r = next;
  }
  return r;
}
```

GLSL ES 3.00 emits `for (int _w = 0; true; _w = (_w + 1)) { … }` with the same body. The "after"
`for (;;)` lowers to the same IR, so it emits the same text (inference). The entries emit the same
WGSL and GLSL as before, since the inferred types are the written ones (inference; `VsOut` was
measured as the type `TS8021` names today, and `Color` needs the widened table above).

### Exclusions

- `for…of` and `for…in` do not change (Rule 7.5's sentences on them stay, with their `TS8008`,
  `TS8006` and `TS8003` sentences).
- `while` does not change.
- A helper's return type does not change (Rule 8.19 already infers it).
- No name, rule number, diagnostic code or export is added or removed.

## Why

### Problem and evidence

- Item 1 (fact). The compiler already lowers an open loop: a `while` is an IR `for` with no
  `counted` (`lowerWhile`, `src/compiler/ts/lower/control.ts`), and both writers print an IR `for`
  with any condition and any update (`src/core/emit.ts`, `case 'for'`). Every consumer of the
  counted fact treats a `for` without it as a `while`: the kernel proof (R1,
  `src/core/passes/parallel-loop.ts`), the derivative rewrite (`loop-trips`,
  `src/core/passes/derivative-rewrite.ts`) and reverse-mode differentiation (`headerTrips`,
  `src/core/passes/grad-reverse.ts`). The refusals only make the author move the loop into a
  `while`, which the compiler then compiles the same way.
- Item 1 (fact, measured on Tint and ANGLE, see "Measured facts"). WGSL and GLSL ES 3.00 accept
  each `for` shape the table above refuses: an `f32` counter, an empty header, a bound the body
  writes, an update that is not a constant step (with `continue`), a condition that is not a
  comparison, no initializer or update, two counters, an assignment as the initializer.
- Item 1 (inference). Code downstream was written around the refusals. radiance's
  `packages/radiance/src/kernels/sampler.shade.ts` <!-- doc-refs: skip — a path in a downstream repository --> (`sobol1`) writes `let i = index; while (i !== 0)
{ …; i = i >> 1; }` where TypeScript reads `for (let i = index; i !== 0; i >>= 1)`. typecv's
  `src/mvs/gpu/cloud-knn.shade.ts` <!-- doc-refs: skip — a path in a downstream repository --> (`insertSorted`) writes `while (s > 0 && best[s - 1] > d2)`, an
  `&&` exit that a `for` refuses. <!-- doc-refs: skip — paths in downstream repositories -->
- Item 2 (fact). The front end lowers the body, infers the type and prints it in the refusal. The
  only meaning the return type adds beyond the body is a non-default attribute, which this
  proposal keeps as the case that writes it.

### Alternatives

The owner decided F, F2 and R on 2026-11-09 ("Owner's decisions"). The options not chosen are kept
below as rejected alternatives. No option reverses an entry of `docs/owner-decisions.md`.

**F. Item 1.**

- F1 (decided). Lower every `for` that is refused today only for not being counted; keep
  only the refusals of a loop proved never to end, as for `while`. The costs below are costs of
  `OD-3`, shown to the owner as `CLAUDE.md` (The owner's decisions) requires:
  - A `for` no longer promises a reader that it is counted (the reason Rule 7.5's rationale gives
    today).
  - A typing mistake in a counted header passes as an open loop. Measured on `583891d2`:
    `for (let i = 0; i < n; j++)` (the update writes `j`, not `i`) is `TS8008 for-update must be
i++ / i += <const>, or i *= / /= <const>.` today. After F1 it compiles, and the loop never ends
    when `n > 0`: no front-end check reads a runtime bound for that.
  - A kernel function's loop that is not counted moves to the CPU tier, and the author learns it
    only from the `TS8070` warning (`KERNEL_LOOP_ON_CPU`, a warning; the program is correct) and
    the host view. Today the author is refused and rewrites the loop.
  - A derivative rewrite or a reverse-mode gradient that meets such a loop refuses it with today's
    general sentence, `its operand is computed in a loop whose trip count is not a constant`
    (`src/compiler/ts/source-file.ts`, `loop-trips`). Today the `for` itself was refused earlier, in
    the author's words; after F1 the sentence comes later and names less.
- F1b (variant, rejected). As F1, and also lower a constant header that never reaches its bound or leaves
  its type, with WGSL's wrapping arithmetic. Cost: a loop of two billion trips (`i--` from 0 to a
  bound of 10 wraps after 2^31 steps) compiles without a word; the CPU oracle runs it as long.
- F0 (no change, rejected). Cost: the author rewrites each such loop as a `while` and keeps the counter
  outside it (`OD-3`, Rule 1.6).

**F2. A header with two declarations or a comma update** (`for (let i = 0, j = 10; i < j; i++, j--)`).

- F2.1 (decided). Included. The IR `for` holds one initializer statement and one update
  statement (`src/core/ir/nodes.ts`). The implementation carries a list in each, or emits the two
  declarations in a block before the loop and the updates as WGSL's `loop { … continuing { … } }`.
  Measured: Tint accepts that `loop`/`continuing` form, and ANGLE accepts the GLSL ES 3.00 form as
  written (`for (int i = 0, j = 10; i < j; i++, j--)`). Cost: an IR change that the three backends,
  the CPU oracle and every pass that walks a `for` read.
- F2.2 (rejected). Deferred. Such a header stays refused, with a sentence that says it is not supported yet
  and names the reason (one statement in the IR header). Cost: one `for` form TypeScript accepts
  stays refused.

**R. Item 2.**

- R1 (decided). Infer every entry's result that the body says, as above; keep the return type
  for a non-default attribute and for an object literal that does not match exactly one struct.
  Cost: an author who writes no return type reads the output from the body; a reader who wants it
  in the signature writes it. The inferred return feeds the editor's projection (below).
- R2 (rejected). Infer only a bare scalar or vector result; a struct result keeps its return type. Cost: the
  struct case, the common vertex shape (69 of the examples' vertex entries return a struct), keeps
  the annotation. Benefit: no widening of §16's fallback.
- R0 (no change, rejected). Cost: the author copies a type the refusal already prints (`OD-3`).

### Assumptions

- The counted analysis (`analyzeCountedFor`, `src/compiler/ts/loop-bound.ts`) stays and runs as a <!-- doc-refs: skip — the file as it was; since series S13 it is the directory src/compiler/ts/loop-bound/ -->
  classifier. Its results today and after are the same for every loop it accepts today, so every
  counted loop keeps its emit and its kernel proof (inference).
- ECMAScript gives a `let` declared in a `for` header a fresh binding on each trip
  (CreatePerIterationEnvironment). It is observable only by a closure that outlives a trip. A local
  function (Rule 8.17) that reads the counter is called in the trip, so the per-trip binding and
  one variable give the same answer (inference); the implementation tests it.

### Conflicts

None found that this proposal resolves by itself. Two texts are read against `OD-3` and follow it,
and two other proposals are read beside this one:

- Rule 7.5's rationale: "What a counted `for` promises a reader is exactly that shape, so a loop
  that ends some other way is written as a `while`, which says so." The compiler can tell whether a
  `for` is counted; the author does not need to say it (`OD-3`: "a validation the compiler can
  satisfy by rewriting is the compiler's work"). `docs/owner-decisions.md` (Precedence, item 2)
  makes the rule's text the one to fix. The rationale is replaced, and the cost is listed under F1.
- Rule 8.19's sentence "An entry point writes its return type, which is its output (Rule 8.2)."
  The output's default attribute is the compiler's already (Rule 8.2's "a bare `vec4`"). The
  sentence is narrowed to the results whose attribute is not the default.
- Proposal 0134 (draft, pull request #1121) changes how a written number is typed: from its uses,
  with no fixed default (the owner's direction recorded there). This proposal keeps today's
  integer-literal counter (an `i32`, or a `u32` against a `u32` bound) and defers to 0134's rule if
  it is accepted. Neither proposal depends on the other's acceptance.
- Proposal 0135 (draft, pull request #1123) lets a struct whose fields carry no attribute be an
  entry's I/O. Item 2 limits the structs an inferred result can take (no resource struct), so an
  inferred result does not turn a binding's struct into I/O.

## Owner's decisions

- `OD-3` is the entry this proposal rests on. Both items remove work the compiler does already:
  telling a counted `for` from another, and naming an entry's result type.
- `OD-1`: whether a TypeScript tool accepts a form is not the criterion; here TypeScript's meaning
  of `for` and of an inferred return is borrowed (Rule 1.4) and the compiler represents it.
- `OD-2` and `OD-5`: not touched. Stages stay attributes; an entry's I/O stays in its types where it
  is written; a return type that is written keeps `builtin<…>` and `location<…>`.
- `OD-4`: the example and the options with their costs are shown above, before the owner decides.
- `OD-6` (recorded in pull request #1132, not yet on `main`): nothing is released yet; the bundled
  builds were tests. It is cited where the published builds are discussed (Draft impact estimate).
- Decisions on this proposal, by the owner, on 2026-11-09, in the Claude Code session, in Korean:
  - F: "계속 거부" (F1). A loop proved never to end stays refused, as a `while` is; every other
    `for` that is refused today only for not being counted compiles. F1b and F0 are rejected.
  - F2: "받기" (F2.1). Two declarations and a comma update in a `for` header are accepted; the IR
    `for` header carries them (an IR change the backends, the CPU oracle and the passes read).
    F2.2 is rejected.
  - R: "struct도 추론" (R1). An entry's struct result is inferred too, with the exclusions item 2
    writes: no struct used as a binding's, a module variable's or workgroup memory's type is a
    candidate, and a result that is `frag_depth`, `sample_mask`, the position with `invariant`, or a
    location with `blend_src` keeps its written type. R2 and R0 are rejected.

This proposal reverses no entry.

## Why the compiler cannot do it

Not applicable: this proposal adds no author-facing name, no rule, no diagnostic code and no surface
form. It removes refusals and an annotation requirement. The question is answered in reverse under
"Why": the compiler already does both, and the author stops doing them. The one statement left to
the author is a non-default output attribute (`frag_depth`, `sample_mask`, `invariant`,
`blend_src`), which the body cannot say: a returned `f32` is a colour at location 0 unless the
signature says it is the depth.

## What it touches

- `rules` 7.5: "A `for` loop must be counted" becomes a description of the counted fact the
  compiler records when a `for` has the shape; every other `for` is an open loop. The counter-type
  sentence keeps its `u32` case and otherwise reads as a `let`'s. The refusals list shrinks to the
  loops proved never to end. Rationale, "Enforced by" and the Appendix B row follow. §7.1's
  definitions say that a counted loop is a `for` of that shape and an open loop is a `while` or any
  other `for`.
- `rules` 8.19: "An entry point writes its return type, which is its output (Rule 8.2)." becomes
  "An entry point's result is inferred as any function's is; it writes its return type when the
  result carries an attribute other than its stage's default (Rule 8.2), or when an object literal
  it returns matches no single struct." "Enforced by" loses the entry clause of `TS8021`.
- `rules` 8.22: R1, "a `while` and a multiplicative step are refused", becomes "a `while`, a `for`
  that is not counted and a multiplicative step are refused".
- `surface` 3: the entry text says that an entry's return type may be left out where its body
  says the result (Rule 8.19), and that a non-default output attribute is written.
- `surface` 14: "An entry point writes its return type, which is its output (§3)." is rewritten as
  Rule 8.19 is.
- `surface` 16: "Which struct `{ … }` builds comes from the type the position declares" gains the
  entry result with no return type, and its fallback names the candidates (no resource struct) and
  the widened table for that one position.
- `surface` 17: the section opens with the counted fact as the compiler's, shows `for (;;)`, an
  `f32` counter and a bound the body writes as accepted, and keeps the refusals of a loop that never
  ends.
- `surface` 65: a kernel function's loop that is not counted runs on the CPU tier with `TS8070`, as
  a `while` does; the section's R1 text names a `for` that is not counted beside a `while`.
- `codes`: none added, removed or renumbered (`TS8006`, `TS8007` and `TS8008` stay for `for…of`,
  `while` and the kept refusals; `TS8021` stays for its two other sentences). Sentences change
  (Rule 12.5): the `for` sentences in the table above leave, the kept ones lose "write the loop as a
  while", `TS8021`'s entry sentence leaves, `TS8022` gains "write the return type" for an entry's
  object literal, and the kernel R1 sentence of `src/compiler/ts/kernel-loops.ts` changes.
- `examples`: none added or removed, and none edited: every loop and every annotation written
  today stays valid. The new loop forms are tested in `src/compiler/ts/` and on the compile gate
  through test sources, not through an example. An implementing pull request that edits an example
  to the new forms (for example `examples/gallery/loops-over-data/loops-over-data.shade.ts`) changes how an author writes
  that example, and is then not approved in advance (`CLAUDE.md`, Merging): it shows the example
  before and after and waits for the owner to say "merge".
- `exports`, `names`: none.
- `docs/language-design.md` Rule 7.2 (the mappings) and Rule 8.2 are read, not changed.

### Measured facts

| Fact or inference | What                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                |
| ----------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Fact              | The refusal sentences in the table of item 1: `compile()` on `main` at `2cc98b8f`, 2026-11-09, Bun 1.4.4, one scratch source per row. The editor (`createTypeshadeLanguageService().getDiagnostics`) shows the same `typeshade` diagnostic; TypeScript itself reports nothing for any row.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| Fact              | Tint and ANGLE accept the open-loop shapes: a scratch page on 127.0.0.1 in Google Chrome for Testing 153.0.8010.12 with the compile gate's software flags (`--use-angle=swiftshader`, `--use-vulkan=swiftshader`, `--enable-unsafe-webgpu`), adapter "google swiftshader", WebGL 2.0 with GLSL ES 3.0. Each WGSL text went to `createShaderModule` + `getCompilationInfo`; each GLSL ES 3.00 fragment stage to `compileShader` and `linkProgram`. Instrument: a broken text was refused by both. Accepted by both, 10 of 10: an `f32` counter; `for (… ; true; …)` with a `break`; `for (;;)` with a `break`; a bound the body writes; `i = i * 3 + 1` with a `continue`; `!done` as the condition; no initializer and no update; two counters (WGSL `loop`/`continuing`, GLSL `for (int i = 0, j = 10; i < j; i++, j--)`); an assignment as the initializer; a plain counted loop. |
| Fact              | The text is hand-written in the shape `src/core/emit.ts` prints for an IR `for`; it is not the output of the compiler, which refuses these sources today. The compile gate (`bun run gate:compile`) was not run for this draft.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| Fact              | `while (true)` in `isqrt` emits `for (var _w: i32 = 0; true; _w = (_w + 1))` in WGSL and `for (int _w = 0; true; _w = (_w + 1))` in GLSL ES 3.00 (`compile()`, `2cc98b8f`).                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| Fact              | `examples/gallery/loops-over-data/loops-over-data.shade.ts` with `: VsOut` and `: Color` removed: `TS8020`, `TS8021 … (inferred type VsOut) …`, `TS8010` and `TS8022 Object literal { color } does not match a known struct.`, the same four in the editor.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| Fact              | A bare `vec4` vertex result already takes `@builtin(position)` and a bare scalar or vector fragment result `@location(0)` (`src/compiler/ts/lower/function.ts`).                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| Fact (review)     | The reviewer compiled five open-loop shapes through the compiler's own emitters (an IR `for` with no `counted`) and fed the WGSL to Tint and the GLSL ES 3.00 to ANGLE; all five were accepted. This is the reviewer's measurement, relayed by the coordinating session; its exact shapes and configuration are in the review, not repeated here.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| Fact (`583891d2`) | `for (let i = 0; i++ < 5;)`: `TS8008 for-update is required (e.g. i++).`; `while (i++ < 5)`: `TS8099 ++/-- is a statement, not a value.`; `for (let i = 0, x = 0.; i < 4; i++)`: `TS8008 for-init must declare exactly one identifier.`; `for (let i = 0; i < n; j++)`: `TS8008 for-update must be …`.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| Fact (review)     | Hover on an entry's parameter today can show `any` where the compiler has a type (the reviewer's example: `uv: any`), a Rule 12.7 disagreement that an inferred entry return must not widen.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| Fact              | In `examples/**/*.shade.ts` (114 files): 100 `for (…)` headers and 5 `while (` loops; every render entry (172) writes its return type, as Rule 8.19 requires.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| Inference         | No example changes its WGSL or GLSL: every loop written today is counted and keeps its lowering; every annotation written today stays. `bun run bake:goldens` with no golden changed proves it at implementation.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| Estimate          | Implementation: `lowerFor` falls back to the open-loop lowering instead of refusing; the counter type; the kept refusals' sentences; F2's IR header list; the entry return through Rule 8.19's path and the editor's recorded return; the tests in both halves. Duration and cost are unknown.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      |

### The editor (Rule 12.7)

- Today (fact): TypeScript accepts every row of item 1's table and an entry with no return type;
  the editor shows only the compiler's `typeshade` diagnostics.
- After: the refusals leave both halves at once, since the editor shows the compiler's diagnostics.
  The language service records an inferred return for a function that writes none
  (`recordInferredReturn`, `src/compiler/ts/lower/function.ts`, #162) and skips an entry today
  (`stub.stage === undefined`); it records an entry's too, so the projection TypeScript reads gives
  the entry the type the compiler inferred.
- Owed tests, both halves on the same source: each row of item 1's table that is refused today only for not being counted accepted (and its WGSL,
  GLSL and CPU oracle agree on one value), each kept refusal with its new sentence, an entry with no
  return type for a bare `vec4`, a struct value and a matched object literal, and the refusal of a
  literal that matches two structs; rows in `src/language-service/ambient-parity.test.ts`.
- Owed hover tests (`getHover`, Rule 12.7): the counter of `for (let i = 0; i < 10; i++)` is
  `i32`; the counter of `for (let i = 0; i < xs.length; i++)` over a storage array is `u32`; the
  counter of `for (let x = 0.; x < 1.; x += 0.25)` is `f32`; an entry with no return type shows the
  inferred result type; each of its parameters shows the compiler's type, not `any` (the review
  found `uv: any` on an entry today).
- Owed regression test: a used `P { a, b }` beside an unused `Q { a, b }` still compiles in a
  helper's object literal; an entry's object literal that matches both is the one `TS8022`.

### Host-facing reports

- `reflect()` and the manifest read the IR after lowering, so an inferred entry result is reported
  as a written one is (inference). The host face of an entry (Rule 8.24, `src/compiler/ts/host-face.ts`)
  reads the lowered function; the implementation confirms that no host-face path reads the written
  return type before the body is lowered (not measured).
- A kernel function whose loop is not counted reports, in the host view, that it runs on the CPU
  tier, with the new R1 sentence.

### Draft impact estimate

- Known: no source that compiles today is refused, and none changes its emit. Two published
  builds bundle a compiler: vscode-typeshade 0.3.0 on the Visual Studio Marketplace (compiler pin
  `3e1e8420`, 2026-10-27) and `@typeshade/mcp` 0.1.0 and 0.1.1 on npm (2026-09-23). Under `OD-6`
  (the owner, 2026-11-09, recorded in pull request #1132, not yet on `main`) they were test builds
  before any official release, so no warning release is owed because of them. The skill text
  bundled in vscode-typeshade 0.3.0 states the old loop and return rules until that build moves its
  pin ("What it owes downstream").
- Known: Rules 7.5, 8.19 and 8.22 and surface §3, §14, §16, §17 and §65 are rewritten; `reqs/`
  follows.
- Estimate: item 1 without F2 is local to `lowerFor`; F2 changes the IR `for` and every reader of
  it. Item 2 is local to the entry path of `src/compiler/ts/lower/function.ts`, §16's fallback and
  the language service. Duration and cost are unknown.
- Required validation evidence at implementation (not yet applicable): the owed tests above;
  `src/compiler/ts/runtime-loop-bound.test.ts`, `src/compiler/ts/loop-shapes.test.ts` and
  `src/compiler/ts/return-inference.test.ts` updated; the compile gate with the new loop shapes on
  Tint and ANGLE; `bun run gate:differential` for a kernel with a loop that is not counted (CPU
  tier); `bun run bake:goldens` with no golden changed; `bun run reqs:sync` and
  `python scripts/doorstop-check.py -C`; `bun run docs:impact` and `bun run docs:refs`.
- Decisions to resolve before acceptance: none. The owner decided F, F2 and R on 2026-11-09.

### Open questions for the owner

None. The owner answered F (F1), F2 (F2.1) and R (R1) on 2026-11-09; "Owner's decisions" records
each.

No two principles or rules were found that point different ways and that this proposal would have
to choose between; the two texts under "Conflicts" are read against `OD-3`, which takes precedence.

### Independent review record

Reviewer: an AI agent (Claude Code) that did not write this proposal, at the direction of the
coordinating session, on 2026-11-09. Revision reviewed: `dbf4845d`, the head of pull request #1124
when the review was made. The coordinating session relayed the findings. The answers below were
written in the revision that follows.

| #   | Finding                                                                                                                                                                                                                                                             | Answer                                                                                                                                                                                                                                                                                      |
| --- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1   | Blocking: "the counter takes its annotation or its initializer's type" makes `for (let i = 0; i < 10; i++)` an `f32` counter (a bare `let n = 10` is not an `i32` today), breaking counted loops. Keep today's rule; add hover tests; cross-reference 0134 (#1121). | Fixed: item 1 keeps today's integer-literal counter (`i32`, or `u32` against a `u32` bound); only a header refused today gets the new reading; hover tests are owed (The editor); 0134 is cross-referenced in item 1 and "Conflicts".                                                       |
| 2   | Add surface §16, §65 and §3 to `surface:`.                                                                                                                                                                                                                          | Fixed: the front matter and "What it touches" list §3, §14, §16, §17 and §65.                                                                                                                                                                                                               |
| 3   | The widened struct table must apply only to an entry's result with no return type; a used `P { a, b }` beside an unused twin `Q { a, b }` compiles today and must keep compiling; add a regression test.                                                            | Fixed: item 2 limits the widened table to that one position and owes the regression test.                                                                                                                                                                                                   |
| 4   | The title overclaims: `while (i++ < 5)` and `while ((k = k + 1) < 5)` are `TS8099`; two declarations of different types do not fit GLSL's header; the "call that writes" rule holds for conditions and updates.                                                     | Fixed: the title reads "no longer refused for not being counted"; item 1 lists what stays refused or out of scope, measured on `583891d2`.                                                                                                                                                  |
| 5   | R1's "any declared struct" includes resource structs (`Frame`); with 0135 an unattributed struct becomes I/O silently. The `TS8020`/`TS8021`/`TS8010` cascade is a Rule 12.4 bug that needs no proposal; file an issue and cite it.                                 | Fixed: the candidates exclude a struct used as a binding's, a module variable's or workgroup memory's type; 0135 is cross-referenced; the cascade is issue #1129 (no duplicate found among open and closed issues for `TS8021` and `TS8020`), and it is no longer cited as evidence for R1. |
| 6   | Say whether examples are edited; if so the implementing pull request is not approved in advance.                                                                                                                                                                    | Fixed: no example is edited; an implementing pull request that edits one is not approved in advance ("What it touches").                                                                                                                                                                    |
| 7   | Show as costs of `OD-3`: a typo in a counted header passes as an open loop; a kernel moves to the CPU with only `TS8070`; the derivative and gradient refusal sentences become vaguer.                                                                              | Fixed: listed under F1, with the typo case measured on `583891d2` and the `loop-trips` sentence quoted.                                                                                                                                                                                     |
| 8   | Note: the reviewer's emitter-based evidence on Tint and ANGLE (five shapes accepted).                                                                                                                                                                               | Recorded in "Measured facts" as the reviewer's measurement.                                                                                                                                                                                                                                 |
| 9   | Note: hover tests are owed; an entry's hover shows `uv: any` today, a Rule 12.7 disagreement.                                                                                                                                                                       | Recorded in "Measured facts"; the hover tests are owed under "The editor".                                                                                                                                                                                                                  |

### Approval and plan record

Accepted. The owner (Seungup) approved acceptance in the Claude Code session on 2026-11-09, in
Korean ("0136 승인"), after the before and after forms, the options and their costs were shown
(OD-4). The approval is recorded by the merge of pull request #1124 with `status: accepted`. The
approved revision is this file as merged; the approved scope is F1, F2.1 and R1, as written here. The
implementation follows in its own pull requests, each commit with `Change: 0136`. An implementing
pull request that changes how an author writes an example shows one example before and after and
waits for the owner's "merge" (`CLAUDE.md`, Merging). Duration and cost are not estimated.

### Configuration and validation record

**Implementing pull request.** Pull request #1142 (draft), branch
`claude/clever-ramanujan-yrfjsq-impl-0136`, from `main` at `d1ba7283`; each commit carries
`Change: 0136`. Implemented by an AI agent (Claude Code) at the direction of the coordinating
session. The owner accepted deviation D1 on 2026-11-09, and `scripts/changes.ts` lists nothing left to do, so this pull request sets `status: implemented` (`changes/README.md`, lifecycle, step 4). The owner accepted D2 on 2026-11-09 (pull request #1142 merged as 8895c3bd); D3 stays open with its disposition; the downstream work stays pending.

**What was delivered.**

- Item 1 (F1). `lowerFor` (`src/compiler/ts/lower/control.ts`) lowers every `for`. The header is
  first read as a counted loop: `analyzeCountedFor` (`src/compiler/ts/loop-bound.ts`) classifies <!-- doc-refs: skip — the file as it was; since series S13 it is the directory src/compiler/ts/loop-bound/ -->
  it, and a refusal now carries `endless`, true only for a constant header whose step never moves
  the counter, never reaches the bound or leaves its type. A counted header keeps its IR, its
  emit and its `counted` fact. Any other header is an open loop: an IR `for` with no `counted`.
  The `while` rule (`openLoopError`) refuses a `for` with no condition, or one that folds to
  `true`, and no `break` or `return`, its sentence naming the loop as written. A header clause
  that is not a counted step is lowered as the statement it is (`lowerExpressionAsStatement`), so
  an update that is no statement is refused as in a body. The counter type follows Rule 7.5: an
  annotation, or `i32`/`u32` for an integer-written value; a float literal against a non-integer
  bound, or another value, takes its own type. A float literal against an integer bound keeps the
  `i32` it had, so `for (let i = 0.; i < 10; i++)` stays counted and keeps its emit.

  > Deviation, 2026-12-07. This sentence was delivered, and pull request #2100 reverses it. Rule
  > 7.5's text and OD-13 hold: a counter written as a float is an `f32`, so
  > `for (let i = 0.; i < 10; i++)` is an open loop, not a counted one, and its emit is
  > `for (var i: f32 = 0.0; …)`. The orchestrating session decided this under the owner's
  > delegation ("제 답변 말고요, 당신이 결정하세요"). Disposition: closed by #2100. The sentence
  > above stays as written, as the record of what 0136 delivered.

- F2.1. Two declarations and comma updates are accepted. See D1 for the mechanism.
- Item 2 (R1). An entry with no return type is lowered with Rule 8.19's inference
  (`fillFunctionBody`), and `settleInferredEntryResult` (`src/compiler/ts/lower/function.ts`)
  gives the result its stage's default attribute and the checks a written type gets. The entry
  sentence of `TS8021` left; a compute entry that returns a value with no return type keeps a
  `TS8021` refusal with a new sentence (D2). An object literal such an entry returns takes the one
  struct `LoweringScope.entryResultMatches` finds: every collected struct whose fields are its
  names, minus the structs a binding or a module variable holds (`resourceStructsOf`); the
  collector roots each declared interface or alias whose fields an entry literal names
  (`entryResultLiterals`, `src/compiler/ts/structs.ts`). None or several is `TS8022` with
  "write the return type". The editor records an entry's inferred result
  (`recordInferredReturn`), and the projection writes it into the text TypeScript reads for a
  vertex or fragment entry (`src/language-service/projection.ts`), so the hover shows it.
- The kernel R1 sentence (`src/compiler/ts/kernel-loops.ts`) names an open loop.
- Rules 7.5, 8.19 and 8.22, §7.1, Appendix B's Rule 7.5 row, surface §3, §14, §16, §17 and §65,
  `reqs/` and `CHANGELOG.md` follow. No example was edited.

**Deviations.**

| #   | Deviation                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    | Disposition                                                                                                                                                                                            |
| --- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| D1  | "Owner's decisions" (F2) says the IR `for` header carries two declarations and a comma update. The IR `Stmt` type is a public export in `src/__api__/surface.md`, and this proposal declares `exports: []`, so a reshaped header is outside the record (`scripts/changes.ts`). The delivered mechanism is the other one F2.1 names, without an IR change: the declarations run ahead of the loop (each has an IR name no other local has), and the updates run at the end of the body and before each `continue` of the loop, over the counter a `while` uses. The behaviour F2.1 decided is delivered; the IR is unchanged. | Accepted by the owner in the session on 2026-11-09 ("이 방식 수용"): the mechanism stands, with no IR change (OD-3). Closed.                                                                           |
| D2  | A compute entry that returns a value with no return type is refused with `TS8021 Entry function "k" is a compute entry, and a compute entry returns nothing (WGSL): it returns f32. Write the value to a storage binding.` The proposal says `TS8021`'s entry sentence leaves; it does not name the compute case, whose result has no default attribute ("An entry whose body cannot be read as one of the defaults writes it"). Without the refusal the entry would emit WGSL Tint refuses (Rule 12.6).                                                                                                                     | Accepted by the owner in the session on 2026-11-09 ("거부 수용"): the refusal stands. Closed. A written `: f32` on a compute entry still compiles without a word, which is a separate existing defect. |
| D3  | The owed test "its WGSL, GLSL and CPU oracle agree on one value" is met by both CPU engines (oracle and codegen) agreeing on each value, and by the compile gate's open-loop leg compiling the WGSL on Tint and the GLSL ES 3.00 on ANGLE. No GPU run compares a value. `bun run gate:differential` was not run.                                                                                                                                                                                                                                                                                                             | Open.                                                                                                                                                                                                  |
| D4  | The language service's projection does not write an inferred result for a compute entry, since a compute entry returns nothing.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              | Closed: within R1.                                                                                                                                                                                     |

**Validation**, on Linux in the session container, Bun 1.4.4, Playwright 1.64.1 (Chromium for
Testing headless shell, SwiftShader), commits as listed on pull request #1142:

- `bun run gate:compile`, 2026-11-09, at `095d0160` plus the open-loop leg: 204 examples, WGSL
  on Tint 204, GLSL ES 3.00 on WebGL2 141, render pipelines 132, failures 0; `open-loop/shapes`
  passed on Tint, on WebGL2 and as a pipeline.
- `bun run bake:goldens`: no golden changed.
- `bun run build`, `bun run gate:boundary`, `bun run lint`, `bun run format:check`: passed.
- `bun run test`, 2026-11-09, on the second commit's tree: 568 files, 13,496 tests passed, 4
  skipped, 9 failed, all in `scripts/affected-tests.test.ts` and `scripts/doc-test-selection.test.ts`,
  the known environmental failures of this container.
- `bun scripts/changes.ts --base origin/main`: the change touches Rule 7.5, Rule 8.19, Rule 8.22;
  surface §3, §14, §16, §17 and §65, inside what this proposal declares.
- `bun run docs:refs`: 0 dead references. `bun run reqs:sync` and
  `python scripts/doorstop-check.py -C -e -F`: clean after `doorstop review` of RULE-0705,
  RULE-0819, RULE-0822, SURF-003 and SURF-016 and `doorstop clear` of the suspect sections, each
  read.
- Not run: `bun run gate:differential` (D3), the user journeys.

## What it owes downstream

Measured on the local clones on 2026-11-09 (not fetched): typecv `5c3f8ce`, typenn `3a7d66c`,
typeaudio `8bd1ab1`, radiance `3e4efb3`, vscode-typeshade `db3f417`, typeplot `9f20c12` (not in
`DOWNSTREAM_REPOS`), web `990ec50` (`apps/typeshade` is the site, `typeshade.github.io` in
`DOWNSTREAM_REPOS`).

- typeshade.github.io: the `TS8006`, `TS8007`, `TS8008` and `TS8021` entries of its error-code
  list, its control-flow guide page (Korean and English), and the pages generated from Rule 7.5,
  Rule 8.19 and surface §17. Record 0136 in `compiler-changes.md`.
- vscode-typeshade: the skill's language and diagnostics references (a `for` must be counted; an
  entry needs its return type, line 444; the four code rows). Record 0136 in `compiler-changes.md`
  when the pin moves.
- radiance, typenn, typecv, typeaudio: nothing owed; every loop and annotation they write stays
  valid. Each may rewrite a `while` as the `for` it stands for (radiance `sobol1`, typecv
  `insertSorted`). typecv's audit `docs/audits/2026-10-27-typescript-surface-gaps.md` <!-- doc-refs: skip — a path in the typecv repository --> names these
  codes; it is a record and needs no edit. <!-- doc-refs: skip — a path in the typecv repository -->
- typeplot (not in `DOWNSTREAM_REPOS`): nothing owed.
