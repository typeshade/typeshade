---
id: '0215'
title: A constant names the length of an array where its type is written
status: implemented
rules:
- '6.5'
surface:
- 24
- 63
exports: []
exports-removed: []
codes: []
examples: []
names: []
downstream:
  - repo: typeshade.github.io
    what: The text on arrays shows a written number as the length of a parameter. Not searched. compiler-changes.md records 0215
  - repo: vscode-typeshade
    what: The skill's text on arrays shows a written number as the length of a parameter. Not searched. compiler-changes.md records 0215
---

**Document control**

| Field                         | Record                                                                                                                         |
| ----------------------------- | ------------------------------------------------------------------------------------------------------------------------------ |
| Identity and status           | Change 0215, `implemented`.                                                                                                    |
| Date and attribution          | 2026-12-23, KST (authorship). Written by an agent session for item B1 of issue #2626.                                          |
| Applicability / Effectivity   | Rule 6.5, surface §24 and §63; `src/compiler/ts/type-map/`; the language service. All targets. No release version is assigned. |
| Review baseline               | `main` at `ec154eaea`. The measurements below ran at that commit, with Bun 1.5.0.                                              |
| Review and revision authority | Pull request #3111. Git records the revisions.                                                                                 |

## What changes

An author computes the size of an array from constants. The type of a binding, and the parameter of a function that
writes the array, must repeat the result as a number.

```ts
"use typeshade";
const A = 4;
const B = 3;
const SIZE = A * B + 1;

declare const weights: uniform<array<vec4f, SIZE>>;

function clear(xs: array<f32, SIZE>): void {
  for (let i = 0; i < xs.length; i++) xs[i] = 0.;
}
```

|        | The two types                                                                                                                                                                                           |
| ------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Before | Each is `TS8002`: `The outer size of a workgroup array must name an integer override with a positive default; "SIZE" does not.` The author writes `13` in each, and changes it by hand with `A` or `B`. |
| After  | They are `array<vec4f, 13>` and `array<f32, 13>`.                                                                                                                                                       |

**The rule in one sentence: a constant that stands as the length of `array<T, N>` is its value.**

### What needs no change

A function that only reads its array needs no written type today. The compiler makes one function for each length (Rule 4.6).

```ts
function sum(xs) {
  let s = 0.;
  for (const x of xs) s += x;
  return s;
}
```

`sum` takes an `array<f32, 13>` and an `array<f32, 4>` in one program. A result needs no written type either, nor does a field with
an initializer (#3086). The generic form `T extends array<f32, number>` works in the same way.

### Which names

- A constant of the module, an imported constant, a member of a namespace (`LIMITS.count`), and a `const` of a function for a
  type in its body. The name resolves as a value name resolves at that place in TypeScript, so a signature does not see the
  constants of its own body.
- A constant with a written integer type, `const U: u32 = 12`, too.
- Every place that takes a written `array<T, N>`: a binding, a workgroup variable, a parameter, a result, a local, a
  field and an alias.
- The value is read from the forms that a class field reads (surface §63): an integer literal, another such constant, and
  arithmetic or bit operators over them, where each step is a whole number that its type holds. Any other constant (`-G`,
  `Math.max(A, B)`, `u32(4)`, an enum member, `T.length`) is "not supported yet". A field and a written type take the
  same forms, and each new form comes to both.

These names keep their meaning of today, or are refused:

| `N` is                                               | Meaning                                                                                                                              |
| ---------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------ |
| an override                                          | as today: only the outer size of a workgroup array, and the host can change it. It is declared with `const`, but it is not one value |
| an override and a type of one name                   | as today: the override                                                                                                               |
| a constant and a type of one name                    | refused: the name has two meanings (OD-13)                                                                                           |
| a type alias of a number, `type L = 4`               | the length 4. TypeScript accepts it, and the compiler refuses it today                                                               |
| a type parameter                                     | refused, as today (Rule 8.9)                                                                                                         |
| a parameter, a `let`, or one that shadows a constant | refused: it is no constant                                                                                                           |

### What the compiler proves

A length is accepted only with a proof, and the proof is the value itself.

1. **It is one value.** `SIZE` is a constant and no override, and each name that it reads is one too. So the set of
   the values that it can have holds one element: {4 × 3 + 1} = {13}.
2. **The value is a length.** It is a whole number _n_ with 1 ≤ _n_. Outside storage _n_ ≤ 65535. In storage the limits of today hold, for
   the count and for the bytes.
3. **Two lengths agree when their values do.** `array<f32, SIZE>`, `array<f32, 13>` and the type of `new Array(A * B + 1)`
   are one type, since each length is 13.

A refusal gives the step that fails, with the value. The words are a proposal; the implementation chooses the final ones
(OD-14, change 3).

| The author writes                                  | The sentence                                                                                               |
| -------------------------------------------------- | ---------------------------------------------------------------------------------------------------------- |
| `let n = 4`, then `array<f32, n>`                  | `"n" is a let, so it can have more than one value. An array's length is one value: declare it with const.` |
| `const HALF = 5 / 2`                               | `"HALF" is 2.5, and an array's length is a whole number.`                                                  |
| `const NONE = A - 4`                               | `"NONE" is 0, and an array with no elements is not supported yet.`                                         |
| `const U: u32 = 4`, then `const W = U - 13`        | `"W" is no length: 4 - 13 is below 0, which a u32 does not hold.`                                          |
| `const BIG = A * 20000`                            | the sentence of today for the count, with 80000                                                            |
| `const K = true`                                   | `"K" is a bool, and an array's length is a whole number.`                                                  |
| `const M = Math.max(A, B)`                         | `"M" is computed by a call, which is not supported yet as a written length.`                               |
| an `array<f32, SIZE>` passed as an `array<f32, 4>` | the mismatch of today, with both numbers                                                                   |

### `typeof SIZE`

TypeScript accepts `array<f32, typeof N>`. Where the constant has a literal type (`const N = 4`), the form has one meaning, the
length 4. It is read too (OD-12, OD-13). Today it is refused as "an array with no size". `const U: u32 = 12` gives
`typeof U` the type `u32`, and `const SIZE = A * B + 1` gives `number`. Each of them stands for many numbers in TypeScript. The
recommendation is to refuse these, with a sentence that names the form that works: `array<f32, SIZE>`. The compiler knows the value,
so it could read them; the cost is a second spelling for each length.

### The editor

A name in the type is a use of the constant. Hover, go-to-definition, find references and rename work on it, for a constant and
for an override. Today none of them does for an override: a rename of `COUNT` leaves `array<f32, COUNT>` as it was, and the program
breaks. This is part of the change, not a follow-up.

### What does not change

- An expression in the type, `array<f32, A * B>`, does not parse as TypeScript. It stays refused. The author names the
  value: `const SIZE = A * B`.
- The WGSL and the GLSL hold the number, as they do for `new Array(SIZE)`. No shader gets slower or larger.

## Why

Issue #2626 comes from a shader port that keeps its limits in one table. A generator writes the number into each type, only to
keep it equal to the table. On 2026-12-23 the owner said of a written `array<f32, 13>`: "근데 xs 뒤에 :
array<f32, 13> 을 손코딩하면 의미 없는데" (English: "but writing `: array<f32, 13>` by hand after `xs` makes it pointless").

Measured at `ec154eaea`, with `const N = 4`, `const U: u32 = 4`, `const M = N * 2`. The compiler and the editor agree on each row,
except where it says so.

| The author writes                                  | Today                                       |
| -------------------------------------------------- | ------------------------------------------- |
| `xs: array<f32, N>`                                | `TS8002`, a sentence about workgroup arrays |
| `uniform<array<vec4f, SIZE>>`                      | `TS8002`, the same sentence                 |
| `xs: array<f32, typeof N>`, `typeof U`, `typeof M` | `TS8020`, "an array with no size"           |
| `xs: array<f32, L>` with `type L = 4`              | `TS8002`, the same sentence                 |
| `xs: array<f32, LIMITS.n>`                         | `TS8020`; the editor adds TS2749            |
| `xs`, with no type, in a function that reads it    | accepted, one function for each length      |
| `xs`, with no type, in a function that writes it   | `TS8018`, not supported yet                 |

### The choice: `N` or `typeof N`

|                                        | `array<f32, SIZE>` (recommended)              | `array<f32, typeof SIZE>` alone |
| -------------------------------------- | --------------------------------------------- | ------------------------------- |
| `const N = 4`                          | read                                          | read                            |
| `const U: u32 = 12`                    | read                                          | `u32` to TypeScript             |
| `const SIZE = A * B + 1`               | read                                          | `number` to TypeScript          |
| As WGSL writes it                      | yes, `array<f32, SIZE>`                       | no                              |
| As TypeShade writes an override's size | yes, `workgroup<array<f32, COUNT>>`           | no                              |
| As TypeScript writes it                | no: `tsc` says TS2749, a value used as a type | yes                             |

A size that is computed from several constants is the case that the owner asked about, and `typeof` alone does not
cover it. That `tsc` refuses the first form is no criterion (OD-1), and the form exists already for an override. The editor expects it
too: the reason of its TS2749 filter (`src/language-service/diagnostics/ts-filters.ts`) says that TypeShade "permits an integer
module constant or override identifier" there.

## Owner's decisions

This proposal reverses no entry. It rests on these.

- OD-1: what a TypeScript tool accepts is no criterion for the language.
- OD-3: the author writes the constant, and the compiler computes the number.
- OD-4: the example above shows an author's file before and after.
- OD-12 and OD-13: `typeof N` and an alias of a number have one meaning, so they are read.
- OD-10: a form that is left for later is "not supported yet".
- OD-14: a new way to write a type stays with the owner.

## Why the compiler cannot do it

For a function that reads its array it can, and does: the author omits the type. Three needs stay.

- **A layout has no call to read the size from.** The size of a binding and of a workgroup variable is stated by its
  declaration alone.
- **A function can mean one length.** `array<f32, SIZE>` says that a list of another length is an error at the call. The
  compiler cannot know that intent.
- **A function that writes its array** needs a written type until stage 2 of change 0142. This need is temporary, and it is
  not the reason for the change.

## What it touches

- Rule 6.5: it names only an override as the count of a workgroup array. It gains the constant, and the sentence that a constant
  which stands as the length of `array<T, N>` is its value, in every place. Rules 3.2, 4.6 and 8.9 are cited and do not change.
- Surface §24: its text on a workgroup array names only an override.
- Surface §63: the column "`N` of a written `array<T, N>`" of the table of lengths changes from "no" to "yes" for a constant,
  a constant of a namespace and a constant that is computed.
- Implementation: `src/compiler/ts/type-map/array-arguments.ts` reads the name, with the evaluation of
  `lower/array-constructor/field-length.ts`. The language service gives the types of the length to TypeScript, and maps the name back for
  hover, definition, references and rename.
- Validation: tests of both halves for each place, each name and each refusal; tests of the four editor features; the compile gate
  for a uniform and a workgroup array; the CPU value of the example.

### Draft impact estimate

- Compatibility: each form that the change reads is refused today. An override with a type of the same name keeps its meaning. So no
  program changes its meaning.
- Dependencies: none. #3093 (a computed length from a file that is not open) can still show in the editor for an imported
  function, as today.
- Risk: the types of a file are read before its constants are lowered, so the value comes from the syntax. A constant outside the
  forms above is refused as "not supported yet", never read as another value.
- Duration and cost: unknown.

### Independent review record

An agent (Sonnet) that did not write this proposal reviewed `f66faa860` on 2026-12-23. The author checked the first two findings by
running them.

| Finding                                                                                                      | Answer                                                                                   |
| ------------------------------------------------------------------------------------------------------------ | ---------------------------------------------------------------------------------------- |
| 1. A parameter with no type works today, and the proposal did not say so                                     | fixed: "What needs no change", the example and the needs                                 |
| 2. "A type of the same name comes first" changes a program that has an override of that name                 | fixed: the override keeps its meaning, and a constant with a type of its name is refused |
| 3. A class field computes fewer forms than a local `new Array(N)`                                            | fixed: the forms are listed, and the others are "not supported yet"                      |
| 4. Hover, definition and rename miss the name, for an override today                                         | fixed: they are part of the change                                                       |
| 5. In the generic form the editor refuses `map`, `reduce` and a returned copy, and the compiler accepts them | kept outside this change: a gap of its own (Rule 12.7)                                   |
| 6. The lookup of the name was not specified, and an override is a `const` too                                | fixed: "Which names" and step 1                                                          |
| 7. The front matter missed Rule 6.5 and surface §24                                                          | fixed; Rule 5.1 is removed                                                               |
| 8. Refusals were missing                                                                                     | fixed: the table and step 2                                                              |
| 9. A refusal of `typeof SIZE` is a choice                                                                    | fixed: it is shown as a recommendation with its cost                                     |

### Approval and plan record

- Decision: the owner accepted the proposal with the form `array<f32, SIZE>` on 2026-12-23 (KST), in the conversation: "네 array<f32, SIZE>로
  승인합니다, 진행해주세요" (English: "Yes, I approve it as `array<f32, SIZE>`; please go on"). The question named the revision
  `48ad811ae` and asked for the merge of this proposal and the start of the implementation.
- Scope: "What changes" of that revision. The question asked whether to accept `typeof SIZE` alone or the name; the text on `typeof` holds as
  it is written.
- Responsibility: the agent session of issue #2626 implements the change.
- Milestones: one implementing pull request, with the compiler, the editor's four features and the documents. No duration is estimated.
- Required evidence: the tests and gates that "What it touches" lists, `bun run docs:impact` and the Doorstop check.

### Configuration and validation record

The work of this repository is complete with the implementing pull request, which holds the results of the gates. The downstream work of the front matter is
still owed.

| Item                 | Where                                                                                                                                                   |
| -------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------- |
| The value of a name  | `src/compiler/ts/array-limits/named-length.ts`, with `length-name.ts` (the forms of the name) and `length-fault.ts` (the step that is no proof)         |
| Names of other files | `src/compiler/ts/link/array-sizes.ts`, `uses.ts` and `plain-uses.ts`: a shader file, `import * as`, and a plain TypeScript file                         |
| The editor           | `src/language-service/projection/length-names.ts` serves the name as `typeof N extends never ? 0 : 13`, so TypeScript reads 13 and resolves `N`         |
| Tests of both halves | `src/compiler/ts/array-limits/named-length.test.ts`: eight places whose WGSL and GLSL equal those of the number, the names, the refusals, the CPU value |
| Tests of the editor  | `src/language-service/projection/length-names.test.ts`: hover, definition, references and rename in nine programs, each compiled again after the rename |
| Compile gate         | The examples `workgroup-tile-2d` (a workgroup array of `SIDE * SIDE`) and `uniform-array` (a uniform) name their lengths                                |

Deviations from the text above. Each is open until the review of the implementing pull request.

1. The sentences of the refusals have one form, `"N" is not the length of an array: <reason>.`, and the reason gives the step and its values.
2. An object of a plain TypeScript file, `LIM.SIZE`, is read too, as its use in an expression is (change 0208).
3. A member of an `enum` is read as the length, where its value is a number, a constant or the next number. The text above counts it as "not supported yet". But
   `array<f32, E.A>` compiled already: an imported `E.A` was the number, and one of the same file gave an array with no size and no word.
4. The compiler reads the name in the constructor `array<f32, N>(…)` too.

An agent (Opus) that did not write the code reviewed the commit `ce5b64741` and reported twelve findings. The two blocking ones are fixed: in a file with an import, the linker
looked a length up at the top of the file and not at its place, and it refused a local constant. Eight others are fixed. Two stay as they are: `typeof N`
of a constant of a plain TypeScript file is refused (`TS8072`), and an author can write the conditional type that the editor uses, which gives the same value.

A second agent (Opus) reviewed the commit `e93e7605e` and reported eight defects. All eight are fixed. The two worst were in programs that hold a name twice: an enum member
that reads an earlier member took a constant of that name, which gave a wrong length, and `LIMITS.COUNT` was refused where an imported file also holds a `COUNT`.
A `<<` whose value `i32` does not hold is now refused as a length. A return type does not see the constants of its body, and there the editor shows the number and does not
resolve the name. A type-only import brings no constant for a length (the owner, 2026-11-10), also through `import type * as lib`: `lib.SIZE` is `TS8022`.
Two gaps stay open. The editor does not offer `SIZE` while its name is not yet complete. In one file, the value `E.B` of
`const A = 10; enum E { A = 2, B = A + 1 }` is 11 in an expression, as before this change, where TypeScript and the length give 3.

## What it owes downstream

- `typeshade.github.io`: the pages on arrays, and a record in `compiler-changes.md`. Pending; not searched.
- `vscode-typeshade`: the text of the skill, and a record in `compiler-changes.md`. Pending; not searched.
