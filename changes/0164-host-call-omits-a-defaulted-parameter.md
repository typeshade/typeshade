---
id: '0164'
title: A host call may omit a trailing parameter that has a default, as a TypeScript call does
status: draft
rules:
  - '8.20'
  - '8.21'
surface:
  - 14
  - 64
  - 65
exports: []
exports-removed: []
codes: []
examples: []
names: []
downstream:
  - repo: typeshade.github.io
    what: The page on calling a module from host code (surface §64) and the page on kernel functions (§65) show a call that omits a trailing defaulted parameter; each example that passes a default value only to satisfy the declaration is checked; compiler-changes.md records 0164
  - repo: vscode-typeshade
    what: The skill's text on host calls and default parameters follows the new text; compiler-changes.md records 0164
---

**Document control**

| Field                         | Record                                                                                                                                                                                                                                                                                            |
| ----------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Identity and status           | Proposal 0164, `status: draft`. The front matter is the identity and lifecycle authority.                                                                                                                                                                                                         |
| Date and attribution          | 2026-12-02, UTC (the drafting date). A Claude Code agent (a single-task session) drafted it and checked the facts below on 2026-12-02. The orchestrating session `session_017fz53SGjwDwHVKa9RHKiEm` relayed the owner's decision. This author did not read the owner's words (Owner's decisions). |
| Applicability / Effectivity   | `src/compiler/ts/host-view.ts` (the generated declarations), the generated host code of `src/compiler/ts/host-face.ts`, and the call layer that checks the arity of a host call. Kernel functions and other exported functions. No release version is assigned.                                   |
| Review baseline               | `origin/main` at `0245f26e` (merge of pull request #1890). Every fact below was checked in a worktree of that commit.                                                                                                                                                                             |
| Review and revision authority | The pull request is #1897. Git records revisions. PR review and merge records establish decisions.                                                                                                                                                                                                |

Each statement below is labelled where the difference matters: **Fact** (checked, with its
configuration), **Inference**, **Proposal** or **Decision**.

## What changes

**Fact.** A default parameter value is filled in at the call site inside a program
(surface §14, "A default parameter value is filled in at the call site"): `vignette(uv)` calls
`vignette(uv, 0.8, 1.35)`. The same rule does not reach a call from host code. Today the host
declaration lists the parameter as required, and the generated host function refuses a call that
omits it.

**Proposal.** A host call fills a trailing defaulted parameter, as a call in the program does.

1. In the generated declaration (`<module>.shade.typeshade.ts`), the trailing run of parameters
   that have a default is optional: `seed?: f32`. This is how TypeScript's own declaration emit
   writes `seed: number = 0`. The rule that only the trailing run is optional is TypeScript's
   (surface §14: a default before a required parameter keeps both required).
2. Each overload takes the same change: the plain-data overload and each `Buffer` overload
   (`seed?: f32 | Buffer<f32>`).
3. The generated host function fills the default when the argument is omitted or is
   `undefined`, as JavaScript does. Today `scale(3, undefined)` throws.
4. The value filled is the default the compiler already evaluates when the default is a constant
   of the program: a literal, a module `const`, arithmetic of these, or a vector or a struct
   built of these. A `Buffer` overload receives that value as a plain value.
5. A default the host cannot evaluate before the call (it reads a binding, an `override` or a
   module variable, or it calls a function) leaves its parameter required in the declaration.
   The declaration's doc comment says that the call does not fill it yet. This is "not supported
   yet" and open work (OD-12, Q1), not a design.
6. Entry points are not changed: an entry's parameters come from the pipeline (surface §14,
   `TS8020`). `x?: T` on a kernel function's parameter stays `TS8020`: the optional mark is in
   the generated declaration only, never in the source.

### Facts checked on the baseline

All checks ran on 2026-12-02 in a worktree of `origin/main` at `0245f26e`, with Bun 1.4.4,
Vitest 5.0.5 and the repository's TypeScript (`hostFace` of `src/compiler/ts/host-face.ts`, then
`tscDiagnostics` over a host file, as `src/compiler/ts/host-face.test.ts` does). The source was
three exported functions: `fillRandom(xs: array<f32>, seed: f32 = 0): void` (a kernel function),
`scale(x: f32, k: f32 = 2): f32` and `offset(x: f32, k: f32 = base * 2.): f32` (`base` a module
`const`).

| #   | Fact                                                                                                                                                                                                                                                                   |
| --- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| F1  | `hostFace` reports no diagnostic. The declarations are `fillRandom(xs: Float32Array, seed: f32): Promise<void>`, the two `Buffer` overloads with `seed: f32 \| Buffer<f32>`, `scale(x: f32, k: f32): f32` and `offset(x: f32, k: f32): f32`. No parameter is optional. |
| F2  | A host file that calls `fillRandom(xs)`, `scale(3)` and `offset(3)` gets three `TS2554: Expected 2 arguments, but got 1.` The calls with both arguments (`fillRandom(xs, 1)`, `scale(3, 4)`) are accepted.                                                             |
| F3  | At run time the generated function refuses the same calls: `fillRandom() takes 2 arguments; got 1.`, `scale() takes 2 arguments; got 1.`, `offset() takes 2 arguments; got 1.`                                                                                         |
| F4  | `scale(3, undefined)` throws `scale(): parameter "k" (f32): got undefined undefined.` JavaScript would use the default.                                                                                                                                                |
| F5  | The calls with all arguments run: `scale(3, 4)` gives 12, and `fillRandom(xs, 0)` fills the array.                                                                                                                                                                     |
| F6  | Inside a program the same defaults work: surface §14 says `vignette(uv)` is how such a function is called, and it holds the default as a call-site fill. Nothing in §14, §64 or §65 says what a host call does.                                                        |

**Not run.** The proposal's behaviour (it is not implemented), a call on a WebGPU device, the
language service reading a host file that omits the argument, and the full unit suite did not
run.

**Unknown.** Where the compiler keeps the default of an exported function after lowering, and
whether it keeps it as an evaluated constant, is not read for this draft. The implementation
reads it first (Q1).

### Example: call `fillRandom`, before and after

Before: the author writes the default and the host must write it again.

```ts
// terrain.shade.ts
export function fillRandom(xs: array<f32>, seed: f32 = 0): void { /* a loop */ }

// host.ts
await fillRandom(xs);        // TS2554: Expected 2 arguments, but got 1.
await fillRandom(xs, 0);     // accepted: the host repeats the default
```

After: the host calls it as TypeScript calls a function with a default.

```ts
// generated: export declare function fillRandom(xs: Float32Array, seed?: f32): Promise<void>;
await fillRandom(xs);        // seed is 0
await fillRandom(xs, 7);     // seed is 7
await fillRandom(xs, undefined); // seed is 0, as in JavaScript
```

## Why

**Fact.** The author states a default in the program, and the program honours it where one
function calls another (F6). A host file is TypeScript: a developer who calls a function with a
default and omits the argument expects it to work. Today it fails twice, in the editor (F2) and at
run time (F3).

**Why now.** The owner decided on 2026-12-02 that the call may omit the argument (Owner's
decisions). `docs/dx.md` principle 1 (the unit is the function call) and principle 4 (no
ceremony) ask for the call to look as a call looks.

**Alternatives.**

- Keep the declaration as it is and document that the host passes every argument. This keeps a
  refusal for the compiler's convenience, which OD-12 rejects.
- Fill the default on the GPU side only. A host call that omits an argument still fails before the
  program runs, so it does not meet the need.

## Owner's decisions

The proposal rests on these entries of `docs/owner-decisions.md`. It reverses none.

- **OD-12.** TypeScript accepts `fillRandom(xs)`. The refusal is a gap of the compiler. No rule
  of `docs/language-design.md` and no owner decision refuses it for the program's meaning.
- **OD-3.** The compiler fills the default. The author states it once.
- **OD-9.** The declaration and the host code do not have to match the source form: `seed?: f32`
  stands for `seed: f32 = 0`.
- **OD-7.** The default `0` is a number. The compiler gives it `f32` from the parameter.
- **OD-4.** The example above shows the change before the owner decides.
- OD-1, OD-2, OD-5, OD-6, OD-8, OD-10 and OD-11 do not apply.

**The owner's decision (2026-12-02).** The orchestrating session reports that the owner accepted a
recommendation ("추천대로", 2026-12-02): a host call may omit a trailing parameter that has a
default. This author did not read the owner's own words, only the relay. The owner confirms the
text of this proposal when the owner decides on it. `CLAUDE.md` asks for no new entry in
`docs/owner-decisions.md`: the decision is about one call form and OD-12 already holds the
principle.

## Why the compiler cannot do it

Not applicable: the proposal adds no author-facing name, no rule of the language, no diagnostic
code and no surface form. The author writes nothing new. The proposal changes what the compiler
generates for a host call (Rules 8.20 and 8.21 describe it).

## What it touches

| Item                                                                   | Change                                                                                                                                                                                                                                                                                                                 |
| ---------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Rule 8.21 (`docs/language-design.md`)                                  | Adds the sentence of points 1 to 5: a trailing defaulted parameter is optional in the host call, and the call fills the default.                                                                                                                                                                                       |
| Rule 8.20                                                              | Names the case where a default the host cannot evaluate leaves the parameter required.                                                                                                                                                                                                                                 |
| Surface §14, "A default parameter value is filled in at the call site" | Adds one paragraph: the same fill happens for a call from host code (§64).                                                                                                                                                                                                                                             |
| Surface §64 and §65                                                    | State the optional parameter in the declaration, and the `undefined` argument. The kernel function's example may omit `seed`.                                                                                                                                                                                          |
| `src/compiler/ts/host-view.ts`                                         | Writes `?` on each parameter of the trailing defaulted run in each overload.                                                                                                                                                                                                                                           |
| `src/compiler/ts/host-face.ts` and the generated host code             | Fills the default for an omitted or `undefined` argument. Keeps the arity check for a required parameter.                                                                                                                                                                                                              |
| Tests                                                                  | A test of the declaration and of `tsc` over a host file that omits the argument; a run-time test of `scale(3)`, `scale(3, undefined)` and a `Buffer` call; a language-service test of the host file (Rule 12.7). Each reads both halves where an author can write the program (`CLAUDE.md`, A test reads both halves). |
| `docs/language-design.md` requirements (`reqs/`)                       | `bun run reqs:sync` after the rule text changes; a person runs `doorstop review`.                                                                                                                                                                                                                                      |
| `CHANGELOG.md`                                                         | One entry.                                                                                                                                                                                                                                                                                                             |

### Draft impact estimate

**Known.** The change is in generated text and generated host code. It adds no name and no
diagnostic code. A host file that passes every argument keeps working.

**Unknown.** The work and its cost are not estimated. The place where the default survives
lowering is not read (Q1). The effect on the `Buffer` overload's type when the default is a vector
is not checked.

**Decisions to resolve before acceptance:** Q1 and Q2.

### Independent review record

Not yet performed. `README.md` (Independent review) asks for one review by an agent or a person
that did not write this proposal, before the owner decides. The record stays empty until that
review runs.

### Approval and plan record

This record does not yet apply. Acceptance will require the owner's decision on the pull request,
the finalized impact declarations, the independent review and the agreed milestones.

### Configuration and validation record

This record does not yet apply. Delivery will require the evidence below. It is not a completed
result.

1. The declaration test: `seed?: f32` in each overload.
2. `tsc` over a host file that omits the argument: 0 errors. The same file with a required
   parameter that has no default still gives `TS2554`.
3. Run-time tests: omitted, `undefined`, and an explicit value. A `Buffer` call that omits it.
4. The language service on the same host file (Rule 12.7).
5. `bun scripts/changes.ts`, `bun run docs:impact`, `bun run docs:refs`, `bun run reqs:sync` and
   `python scripts/doorstop-check.py -C`.
6. Document audit: surface §14, §64 and §65 and Rules 8.20 and 8.21 agree with the generated
   declarations.

## What it owes downstream

**`typeshade.github.io`.** The page on calling a module from host code (§64) and the page on
kernel functions (§65) show an omitted trailing argument. A page that passes a default value only
to satisfy the declaration is read and may drop it. `compiler-changes.md` records 0164. The
repository was not searched for this draft.

**`vscode-typeshade`.** The skill's text on host calls follows the new text. `compiler-changes.md`
records 0164. The repository was not searched for this draft.

Both obligations stay pending until the proposal is accepted and its compiler pins move.

## Open questions

1. **Q1. Which defaults does the host fill in the first stage?** Recommended: a default that is a
   constant of the program (point 4). A default that reads a binding, an `override` or a module
   variable, or calls a function, stays required and is open work (OD-12). The alternative is to
   evaluate every default on the CPU code of the module before the call. It fills more calls and
   needs the implementation to show that the host can run the expression. Risk of the
   recommendation: a developer meets a second rule ("this default is filled, that one is not"),
   and the doc comment must say which. It can be undone.
2. **Q2. Does `undefined` fill the default?** Recommended: yes, as JavaScript does (point 3).
   The alternative keeps `undefined` an error and fills only an omitted argument. Risk of the
   alternative: `f(a, cond ? 1 : undefined)` fails where TypeScript accepts it. It can be undone.
