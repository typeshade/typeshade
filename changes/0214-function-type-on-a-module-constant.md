---
id: '0214'
title: A constant at the top of a file and a static field hold a function as a constant inside a function does
status: implemented
rules:
  - '6.3'
  - '8.13'
  - '8.16'
  - '8.17'
  - '8.18'
surface:
  - 7
  - 12
  - 14
  - 26
exports: []
exports-removed: []
codes: []
examples: []
names: []
downstream:
  - repo: typeshade.github.io
    what: The functions guide, en and ko, gains one example of a constant with a function type at the top of a file. Record 0214 in compiler-changes.md when the pin moves.
  - repo: vscode-typeshade
    what: Search the hover and completion tests for the TS8020 sentence on such a constant. Not read in this draft. Record 0214 in compiler-changes.md when the pin moves.
---

<!-- doc-refs: skip-file — a draft proposal names tests that a later implementation adds -->

**Document control**

| Field                         | Record                                                                                                                                                                                                                                                                                                  |
| ----------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Identity and status           | Change proposal `0214`, `status: implemented`. The front matter is the identity and lifecycle authority.                                                                                                                                                                                                |
| Date and attribution          | Drafted 2026-12-23 UTC by a Claude agent. On that day the owner answered "네" to the question whether to write a proposal that allows `const g: F = (a) => a * 2.` at the top of a file. That answer asked for this text. The owner's second answer of that day approved it (Approval and plan record). |
| Applicability / Effectivity   | The front end: `src/compiler/ts/lower/local-functions.ts`, `src/compiler/ts/module-const.ts`, `src/compiler/ts/function-values/` and the editor, which reads the same front end. All targets: WGSL, GLSL ES 3.00 and the CPU tiers. No release version is assigned.                                     |
| Review baseline               | `main` at `30e068e60e03771ef2674a1a00caa182333e033d`. Each measurement below ran at that commit, on both halves (`src/testing/both-halves.ts`) and on both CPU tiers.                                                                                                                                   |
| Review and revision authority | The pull request that holds this file. Git records the revisions. The owner's answer and the merge record the decision.                                                                                                                                                                                 |

## What changes

One example, with `type F = (a: f32) => f32`:

```ts
const double: F = (a) => a * 2.;

@fragment export function fs(): vec4 {
  return vec4(double(3.), 0., 0., 1.);
}
```

- **Before:** `TS8020 "double" is a function; its types are written on its own parameters and after them, not as a type on the const.` The author writes `const double = (a: f32): f32 => a * 2.;`.
- **After:** the program compiles, and `double(3.)` is 6. The emitted shader is the one that the long form gives today.

Four parts, each measured on `main`:

| Part | Form                                                                                                                                                                          | Today                                                                    | Inside a function today                            |
| ---- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------ | -------------------------------------------------- |
| P1   | At the top: `const g: F = (a) => a * 2.;`, also exported, as a function expression, with `satisfies F`, with fewer or optional parameters                                     | `TS8020`; with `satisfies`, `TS8099`                                     | compiles                                           |
| P1   | At the top and inside a function: `const f: F = (n) => n <= 0. ? 0. : n + f(n - 1.);`                                                                                         | `TS8020`                                                                 | `TS8020`; without `: F` it compiles in both places |
| P2   | At the top: `const g = sq;`, `const g: F = sq;`, `const g: Op = sq;` where `sq` takes fewer parameters, `const g = h;` of another such constant, a generic function under `F` | `TS8022 Unknown identifier "sq"`, which is false: the file declares `sq` | compiles                                           |
| P2   | At the top: `const g = K.h;`, a static method                                                                                                                                 | `TS8022 "K" is a class of static members, not a value`                   | compiles                                           |
| P3   | At the top: `const gs: array<F, 2> = [sq, (a) => a + 1.];`, `const gs = [sq, tw];`, `const o: { g: F } = { g: sq };`                                                          | `TS8022`; for an arrow function alone, `TS8099`                          | compiles                                           |
| P4   | In a class: `static g = sq;`, `static g: F = sq;`, `static gs = [sq, tw];`                                                                                                    | `TS8022 Unknown identifier "sq"`                                         | not legal there                                    |
| P4   | In a class: `static g: F = (a) => a * 2.;`, with or without `: F`                                                                                                             | `TS8035`: write `static g(...) { ... }`                                  | not legal there                                    |

"At the top" means the top of a file or of a namespace.

**P1. A function written on the constant.** It is the function that the long form
`const g = (a: f32): f32 => a * 2.` is. A parameter with no written type takes its type from the
function type on the constant. The function may call itself, in both places, as the long form
does. A function that does not fit the type is refused with the sentence that the same mistake
gets inside a function.

**P2. A function named on the constant.** The constant is another name of that function. The order
of the declarations follows JavaScript: a `function` is there before its declaration, and a
`const` is not.

**P3. An array or an object that holds functions.** It is a module constant whose elements are
function values (change 0162). A constant index picks its function at compile time. An index that
the shader computes is a branch on the tag, as inside a function. A write (`gs[0] = tw`) is
refused with `TS8005`, as a write to each module constant is. Inside a function it compiles.

**P4. A static field.** A static field that nothing writes is a module constant (Rule 8.13), so it
takes P1, P2 and P3. An arrow function on it is one function of the
module, as a static method is. `this` in it is the class that declares the field, as in JavaScript,
also where a class that extends calls it. `this` in a static method is the class the call names.

**The cost in the shader.** P1, P2 and P4 emit what the long form or the static method emits today.
A call is a direct call. A function that calls itself needs the stack that Rule 8.4 gives each
recursive function. P3 costs what the same array costs inside a function.

**The host view does not change.** The host cannot call `export const g = (a: f32): f32 => a * 2.`
today: its view is `never`, with the reason "it was not lowered to one function of the module". An
exported constant of P1 or P2 gets the same view. An exported constant of P3 is `never` too,
because the set of functions that the host could give is open (change 0162).

### Excluded

Each form here that TypeScript accepts is a gap. It stays open work under OD-12. This proposal
does not decide to refuse it.

- `const g: F = q > 1. ? sq : tw;` at the top. Rule 6.3 takes no `?:` in any module constant:
  `const k = q > 1. ? 5. : 6.;` is refused too (`TS8003`).
- `const g: F = mk();` at the top, where `mk` returns a function. No module constant calls a
  declared function: `const g: f32 = n2();` is refused with the same `TS8003`.
- `const [g, k] = [sq, tw];` at the top (`TS8014`). It is refused for numbers too.
- `let g: F = (a) => a * 2.;` at the top (`TS8020`), and a static field that the program writes. It
  is a variable that each invocation owns, and a function assigned to it can capture. It needs its
  own measurement.
- A constant with a generic function type, `const g: <T extends f32>(a: T) => T = (a) => a;`. It
  is refused inside a function too, with a poor sentence:
  `Argument 1 of "fs_value" type mismatch.` (`TS8003`).
- A host call of an exported constant that holds a function.
- `===` of two function values. Its meaning is the owner's to decide (change 0162).

## Why

TypeScript accepts each of these forms, and each has one meaning. The compiler takes all of them
inside a function since change 0162, part 2g (#3038). So the same line compiles or fails by the
place where it stands. An author who moves a constant out of a function, to share it, gets an error.

The refusal was not a design. Proposal 0089 measured the form (check 8), left it out as
alternative (d) and named it "a candidate proposal of its own". Its text says that the form gives
the author TypeScript's own check of a function against a published type
(`export const sample: ScalarCurve = (x) => ...`). TypePlot's callbacks are the case that it names.

**Alternatives.**

- P1 alone. It leaves the false sentence of P2 (`Unknown identifier "sq"`) and the difference
  between the two places.
- Keep the refusal with a better sentence. OD-12 excludes it.

## Owner's decisions

- OD-12: a form that TypeScript accepts is not refused because the compiler does not implement it.
- OD-13: a form with one meaning is read.
- OD-3: the author does not write the parameter types twice for the compiler.
- OD-9: P3 has no direct WGSL form, and the compiler provides it.

This proposal reverses no entry. It adds no author-facing name.

## Why the compiler cannot do it

Not applicable: the proposal adds no name, no rule and no diagnostic code. It is compiler work.
It is a proposal because Rules 8.17 and 8.18 and the 0162 record state today's limit.

## What it touches

- **Rule 6.3:** two sentences. A top-level `const` that is a function or names one declares a
  function, not a module constant. A module constant may be an array or an object of functions.
- **Rule 8.13:** a static field that nothing writes may hold a function. An arrow function on it is
  one function, whose `this` is the class that declares the field.
- **Rule 8.16:** the sentence that refuses a static field that holds a function covers only a field
  that the program writes. The rationale and the sentence of `TS8035` follow.
- **Rule 8.17:** the sentence on a `const` with a function type "inside a function's body" covers
  the top of a file and of a namespace. The part that refuses a function that calls itself goes.
- **Rule 8.18:** a function that a module constant names is handed over as the function itself.
- **Surface §12** gains the array of functions. **Surface §14** gains the typed constant. **Surface §26** gains the static field.
- **Surface §7:** the `TS8035` row says that a static field that holds a function is refused. It covers only a field that the program writes.
- **The record of 0162:** the text "one at the top of a module (change 0089, check 8) stay refused" is corrected.

Evidence that the implementation owes:

1. Both halves accept each form of P1 to P4, on one source (`bothTake`).
2. Both CPU tiers give the value that the same text gives as JavaScript. Tint and WebGL2 accept the
   WGSL and the GLSL.
3. For P1, P2 and P4 the emitted shader equals the shader of the long form or of the static method,
   recursion included.
4. A constant that another file exports works through an import, a re-export and a namespace.
5. Each refusal gives one sentence, the same on both halves: a function that does not fit, a type
   that is no function type, and a constant read before its declaration.
6. A program that compiles today emits the same shader.

### Draft impact estimate

- Compatibility: each program affected is refused today, so no program changes its meaning.
- Editor: it reads the same front end. No projection change is expected; this is an inference.
- Bundle: the browser runtime does not import these files, so no budget should move. `bun run gate:boundary` decides.
- Duration: unknown. Cost: see the approval record below.
- Risk: P1 turns a refused constant into a function of the module before the types are known. An
  imported file and a namespace collect their functions in the same step, so both need tests.

### Independent review record

A second agent, which did not write this text, reviewed commit `6360feda` on 2026-12-23. It
measured each row of the table and argued against the proposal. The author measured each finding
again before the answer.

| Finding                                                                                                                                      | Answer                                                                                                                         |
| -------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------ |
| 1. The host view of an exported constant is not stated.                                                                                      | Fixed: "The host view does not change".                                                                                        |
| 2. "P1 and P2 add nothing" is false for a function that calls itself.                                                                        | Fixed in the cost paragraph.                                                                                                   |
| 3. A typed constant that calls itself would compile at the top and stay refused inside a function.                                           | Fixed: P1 takes it in both places.                                                                                             |
| 4. Neighbouring forms are neither in nor out: a static method, an alias of a constant, a generic function, a call, a pattern, static fields. | Fixed: P2 and the new P4 take five of them. The call and the pattern are in "Excluded", because numbers are refused there too. |
| 5. P3 is not writable, and the same array inside a function is.                                                                              | Fixed in P3.                                                                                                                   |
| 6. An arrow function alone in an array gives `TS8099`, not `TS8022`.                                                                         | Fixed in the table.                                                                                                            |
| 7. The line on a module constant in a binding says nothing.                                                                                  | Fixed: removed.                                                                                                                |
| 8. A generic function type gets a poor sentence inside a function.                                                                           | Kept out of scope, and listed in "Excluded".                                                                                   |

The five questions of `README.md`: an author learns nothing new. The compiler does the work. No
entry is reversed. The example stands in "What changes". The change removes the `TS8020` sentence
at the top of a file, a false `TS8022` and a `TS8035`.

### Approval and plan record

On 2026-12-23 the orchestrating session showed the owner the example before and after, the four
parts, what stays the same, the open work and the risk. It asked whether to approve this scope and
to start the implementation in a new session after the merge. The owner answered: "네".

- Approved scope: P1 to P4, at the text of commit `f6b1dd27`. The commit that records this approval
  changes the status and this record only.
- Responsibility: one implementing session works, and the orchestrating session reviews and merges.
- Milestone: none is assigned. The expected cost of the implementing session is 8 to 15 US dollars,
  from the 9.3 dollars of change 0162, part 2g.

### Amendment A1 (2026-12-23)

The review of the implementation (pull request #3116) found two gaps in this text. The approved
scope, P1 to P4, does not change.

1. Rule 8.16 refuses a static field that holds a function. P4 ends that refusal for a field that
   nothing writes, and the first text did not list the rule. The rule is now in `rules`.
2. The first text called an arrow function on a static field "the static method that the author
   would write". The two differ in `this`. With `class S { static k = 10.; static g: F = (a) => a * this.k; }`
   and `class U extends S { static k = 100.; }`, `U.g(2.)` is 20 in JavaScript, and a static method
   gives 200. The rationale of Rule 8.16 states the same difference. TypeScript's meaning holds, as
   it is the one meaning of the form (OD-13).

### Amendment A2 (2026-12-23)

The `TS8035` row of the diagnostics table, in surface section 7, states the refusal that P4 ends. The
first text did not list the section, and `bun run pr:checks` on pull request #3116 found it. The section
is now in `surface`. The approved scope, P1 to P4, does not change.

### Configuration and validation record

**Delivered** (pull request #3116, head `9dd474404`, merged on 2026-12-23 as `75c09aafe`): parts P1 to P4. Amendments: A1 in #3163
(`25a7c763b`), A2 in #3174 (`6c0e68174`). Bun 1.5.0. One Claude Code child session wrote the implementation. The orchestrating session
reviewed it and wrote the fixes of the review and the rule and surface text.

- P1: `lower/local-functions/typed-signature.ts` takes the parameter and result types from the type on the constant, and `collectLocalFunctions` takes the path of the long form. A written function of fewer parameters gets the parameters of the type that it does not take, so a call passes them and runs each argument once. A constant inside a function that calls itself takes the same path.
- P2: `function-constants/` resolves a name, a static method, a namespace member, a generic function under a function type and another such constant, and registers it in the callee table before the defaults are lowered. A wider or elastic function type gets one forwarding function.
- P3: `function-constants/hold.ts` lowers an array or object of functions with the callees in scope, before the bodies are filled. The declarations of its function value structs come from the types of the constants too (`optional/order.ts`).
- P4: a static field that nothing writes takes P2 and P3; an arrow function on it is a static method (`structs/property-member.ts`, `lower/class-methods/method-signature.ts`).
- The host view of an exported constant of P2 or P3 is `never`, as for P1.

Functional checks, run on 2026-12-23 with Bun 1.5.0: both halves and both CPU tiers (`lower/local-functions/module-const-function.test.ts`, `function-constants/function-constants.test.ts`), and Tint and WebGL2 accept the WGSL and the GLSL of one program for each part. The other checks:

1. CI of the merged head `9dd474404` (run 51409926835): `typecheck + unit`, `traceability (Doorstop)`, `compile gate (Tint + WebGL2)` and
   `user journeys (packed tarball, WebGPU)` pass. The merge has the same tree.
2. 2,970 combinations of P1 to P4 at `f9b044ad5`, which has the same compiler sources: 2,873 compile, and each value equals JavaScript on both CPU tiers. Tint and
   WebGL2 accept each of them. The other 97 are refused.
3. 192 programs that write module variables through a constant, at the same commit: each value equals JavaScript, and Tint and WebGL2 accept each one.
4. `bun run gate:boundary` at `f9b044ad5`: no budget and no ceiling changed.

Not run: a device with a real GPU. No reviewer apart from the orchestrating session read the diff line by line. Another session ran 11
programs of P1 to P4 at `1fb570b5d` and found no fault.

Deviations and open items:

- The first text of "What changes" called an arrow function on a static field the static method that the author would write. `this` differs: it is the class that declares the field, as in JavaScript and by Rule 8.13's own reason. So such a field has one function, and a class that extends calls that one, also through `super` and as a value. A `function` expression keeps the `this` of the call, as a static method. Disposition: closed by amendment A1 (#3163).
- A field that the program writes and that holds a named function or an array of functions is refused with `TS8035`, which says that the program writes the field. A write to a constant of this change is `TS8005`.
- A constant of a generic function type stays refused, as "Excluded" says. Its sentence at the top of a file is the one that `main` gives.
- A function type alias that imports from another namespace by a qualified name is not read on a constant, as inside a function.
- An arrow function in an array with no written type is refused (`TS8099`), as inside a function.
- The default of a parameter cannot call through an array that holds an arrow function or a static method (`x: f32 = gs[0](2.)`). A default that hands such a function over is refused on `main` too.
- An object of functions with no written type (`const o = { g: sq, h: tw }`) is refused, as inside a function.
- The editor refuses an array whose functions all take fewer parameters than its type names (`const y: array<Op, 2> = [sq, sq]`), at the top and inside a function; the compiler takes it.

## What it owes downstream

- `typeshade.github.io`: one example in the functions guide, in English and in Korean, and the
  record in `compiler-changes.md`. A search of its `main` at `6ae8a83b` found no text that
  describes the refusal.
- `vscode-typeshade`: the record in `compiler-changes.md`, and a search of its tests for the
  removed sentence. This session has not read that repository.
