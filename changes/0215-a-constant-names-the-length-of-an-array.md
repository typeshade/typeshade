---
id: '0215'
title: A constant names the length of an array where its type is written
status: draft
rules:
- '5.1'
surface:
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

| Field                         | Record                                                                                                       |
| ----------------------------- | ------------------------------------------------------------------------------------------------------------ |
| Identity and status           | Change 0215, `draft`.                                                                                        |
| Date and attribution          | 2026-12-23, KST (authorship). Written by an agent session for item B1 of issue #2626.                        |
| Applicability / Effectivity   | Surface §63; `src/compiler/ts/type-map/`; the language service. All targets. No release version is assigned. |
| Review baseline               | `main` at `ec154eaea`. The measurements below ran at that commit, with Bun 1.5.0.                            |
| Review and revision authority | The pull request that adds this file. Git records the revisions.                                             |

## What changes

An author computes the size of an array from constants. A function that takes the array, a field with a written type and a
binding must repeat the result as a number.

```ts
"use typeshade";
const A = 4;
const B = 3;
const SIZE = A * B + 1;

function sum(xs: array<f32, SIZE>): f32 {
  let s = 0.;
  for (const x of xs) s += x;
  return s;
}

export function total(): f32 {
  const xs = new Array(SIZE).fill(1.);
  return sum(xs);
}
```

|        | The parameter                                                                                                                                                                                                                 |
| ------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Before | `xs: array<f32, SIZE>` is `TS8002`: `The outer size of a workgroup array must name an integer override with a positive default; "SIZE" does not.` The author writes `array<f32, 13>`, and changes it by hand with `A` or `B`. |
| After  | `array<f32, SIZE>` is `array<f32, 13>`.                                                                                                                                                                                       |

**The rule in one sentence: a constant that stands as the length of `array<T, N>` is the number that `new Array(N)` builds
with.**

### Which names

- A constant of the module, an imported constant, a member of a namespace (`LIMITS.count`) and a `const` of the function
  that encloses the type.
- A constant with a written integer type, `const U: u32 = 12`, too.
- Every place that takes a written `array<T, N>`: a parameter, a result, a local, a field, an alias, a workgroup variable and
  a binding.
- An override keeps its meaning of today: the host can change it, and it stands only as the outer size of a workgroup
  array.
- A type of the same name comes first, as in TypeScript. `type L = 4` gives `array<f32, L>` the length 4, which
  TypeScript accepts and the compiler refuses today.

### What the compiler proves

A length is accepted only with a proof, and the proof is the value itself.

1. **It is one value.** `SIZE` is a `const`, and each constant that it reads is one. So the set of the values that
   it can have holds one element: {4 × 3 + 1} = {13}.
2. **The value is a length.** It is a whole number _n_ with 1 ≤ _n_, and _n_ ≤ 65535 outside storage.
3. **Two lengths agree when their values do.** `array<f32, SIZE>`, `array<f32, 13>` and the type of `new Array(A * B + 1)`
   are one type, since each length is 13.

A refusal gives the step that fails, with the value. The words are a proposal; the implementation chooses the final ones
(OD-14, change 3).

| The author writes                                  | The sentence                                                                                               |
| -------------------------------------------------- | ---------------------------------------------------------------------------------------------------------- |
| `let n = 4`, then `array<f32, n>`                  | `"n" is a let, so it can have more than one value. An array's length is one value: declare it with const.` |
| `const HALF = 5 / 2`, then `array<f32, HALF>`      | `"HALF" is 2.5, and an array's length is a whole number.`                                                  |
| `const NONE = A - 4`, then `array<f32, NONE>`      | `"NONE" is 0, and an array has at least 1 element.`                                                        |
| an `array<f32, SIZE>` passed as an `array<f32, A>` | the mismatch of today, with `array<f32, 13>` and `array<f32, 4>`                                           |

### `typeof SIZE`

TypeScript accepts `array<f32, typeof N>`. Where the constant has a literal type (`const N = 4`), the form has one meaning, the
length 4. It is read too (OD-12, OD-13). Today it is refused as "an array with no size". Where the type of the constant is
no literal (`const U: u32 = 12`, `const SIZE = A * B`), `typeof` gives `u32` or `number`, which is every number and no
length. It is refused, and the sentence names the form that works: `array<f32, SIZE>`.

### What does not change

- An expression in the type, `array<f32, A * B>`, does not parse as TypeScript. It stays refused. The author names the
  value: `const SIZE = A * B`.
- A function for **any** length needs no constant. It works today, and the compiler makes one function for each length:

  ```ts
  function sum<T extends array<f32, number>>(xs: T): f32 { … }
  ```

  Such a function reads its array. A write through the parameter is `TS8018` today.

- The WGSL and the GLSL hold the number, as they do for `new Array(SIZE)`. No shader gets slower or larger.

## Why

Issue #2626 comes from a shader port that keeps its limits in one table. A generator writes the number into each parameter
type, only to keep it equal to the table. On 2026-12-23 the owner said of a written `array<f32, 13>`: "근데 xs 뒤에 :
array<f32, 13> 을 손코딩하면 의미 없는데" (English: "but writing `: array<f32, 13>` by hand after `xs` makes it pointless").

Measured at `ec154eaea`, with `const N = 4`, `const U: u32 = 4` and `const M = N * 2`. The compiler and the editor agree on each row,
except where it says so.

| The parameter's type                           | Today                                       |
| ---------------------------------------------- | ------------------------------------------- |
| `array<f32, N>`                                | `TS8002`, a sentence about workgroup arrays |
| `array<f32, typeof N>`, `typeof U`, `typeof M` | `TS8020`, "an array with no size"           |
| `array<f32, L>` with `type L = 4`              | `TS8002`, the same sentence                 |
| `array<f32, LIMITS.n>`                         | `TS8020`; the editor adds TS2749            |
| `T extends array<f32, number>`                 | accepted, one function for each length      |

### The choice: `N` or `typeof N`

|                                        | `array<f32, SIZE>` (recommended)              | `array<f32, typeof SIZE>` alone      |
| -------------------------------------- | --------------------------------------------- | ------------------------------------ |
| `const N = 4`                          | read                                          | read                                 |
| `const U: u32 = 12`                    | read                                          | no length: `typeof U` is `u32`       |
| `const SIZE = A * B + 1`               | read                                          | no length: `typeof SIZE` is `number` |
| As WGSL writes it                      | yes, `array<f32, SIZE>`                       | no                                   |
| As TypeShade writes an override's size | yes, `workgroup<array<f32, COUNT>>`           | no                                   |
| As TypeScript writes it                | no: `tsc` says TS2749, a value used as a type | yes                                  |

A size that is computed from several constants is the case that the owner asked about, and `typeof` alone does not
cover it. That `tsc` refuses the first form is no criterion (OD-1), and the form exists already for an override.

The editor expects the first form too. The reason of its TS2749 filter (`src/language-service/diagnostics/ts-filters.ts`) says that
TypeShade "permits an integer module constant or override identifier" there, and the compiler refuses the constant.

## Owner's decisions

This proposal reverses no entry. It rests on these.

- OD-1: what a TypeScript tool accepts is no criterion for the language.
- OD-3: the author writes the constant, and the compiler computes the number.
- OD-4: the example above shows an author's file before and after.
- OD-12 and OD-13: `typeof N` and an alias of a number have one meaning, so they are read.
- OD-14: a new way to write a type stays with the owner.

## Why the compiler cannot do it

For a function's parameter it can: the generic form above takes every length, and the author writes no number. Two needs stay.

- **A layout has no call to read the size from.** The size of a binding (`uniform<array<vec4f, SIZE>>`), of a workgroup
  variable and of a field that a constructor fills is stated by its declaration alone.
- **A function can mean one length.** `array<f32, SIZE>` says that a list of another length is an error at the call. The
  compiler cannot know that intent.

## What it touches

- Rule 5.1: it says how a number takes its type. It gains the sentence that a constant which stands as a length is its value.
- Surface §63: the column "`N` of a written `array<T, N>`" of the table of lengths changes from "no" to "yes" for a constant,
  a constant of a namespace and a constant that is computed.
- Implementation: `src/compiler/ts/type-map/array-arguments.ts` reads the name, with the evaluation of
  `lower/array-constructor/field-length.ts`; `src/language-service/projection/` writes the number where TypeScript reads the type.
- Validation: tests of both halves for each place and each refusal, the compile gate for a uniform and a workgroup array, and
  the CPU value of the example.

### Draft impact estimate

- Compatibility: each form that the change reads is refused today, so no program changes its meaning.
- Dependencies: none. #3093 (a computed length from a file that is not open) can still show in the editor for an imported
  function, as today.
- Risk: the types of a file are read before its constants are lowered. The evaluation from the syntax (#3086) covers
  literals, constants, arithmetic and bit operators. A constant such as `Math.max(A, B)` needs the lowered value, and is refused as "not
  supported yet" until that is delivered.
- Duration and cost: unknown.

### Independent review record

Not yet reviewed.

### Approval and plan record

This record does not yet apply. Acceptance will require the owner's answer on the form and an independent review.

### Configuration and validation record

This record does not yet apply. Delivery will require the implementing pull request, its commits and the results of the gates.

## What it owes downstream

- `typeshade.github.io`: the pages on arrays, and a record in `compiler-changes.md`. Pending; not searched.
- `vscode-typeshade`: the text of the skill, and a record in `compiler-changes.md`. Pending; not searched.
