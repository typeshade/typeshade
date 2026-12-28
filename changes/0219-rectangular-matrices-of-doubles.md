---
id: '0219'
title: An author can write a matrix of doubles of each of the nine shapes
status: accepted
rules:
  - '4.4'
  - '4.8'
  - '6.8'
surface:
  - 39
  - 40
  - 49
  - 64
  - 67
  - 69
exports:
  - mat2x3
  - mat2x4
  - mat3x2
  - mat3x4
  - mat4x2
  - mat4x3
exports-removed: []
codes:
  - TS8027
examples: []
names: []
downstream:
  - repo: typeshade.github.io
    what: Search the pages for the text that a matrix of doubles is square, and for TS8027. Not read in this draft. Record 0219 in compiler-changes.md when the pin moves.
  - repo: vscode-typeshade
    what: Search the hover and completion tests for TS8027 and for a non-square matrix of doubles. Not read in this draft. Record 0219 in compiler-changes.md when the pin moves.
---

**Document control**

| Field                         | Record                                                                                                                                                                                                                                                                                  |
| ----------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Identity and status           | Change proposal `0219`, `status: accepted`. The front matter is the identity and lifecycle authority.                                                                                                                                                                                   |
| Date and attribution          | Drafted 2026-12-24 UTC by a Claude agent.                                                                                                                                                                                                                                               |
| Request source                | Issue [#1119](https://github.com/typeshade/typeshade/issues/1119). On 2026-12-24 (KST) the owner answered "승인" to a report that asked whether to write this proposal. That answer covered the writing only. The owner accepted the proposal on 2026-12-24 (Approval and plan record). |
| Applicability / Effectivity   | The front end, the constant folder, `reflect()`, the ambient library and the host types of the runtime. The release version is unassigned.                                                                                                                                              |
| Review baseline               | `main` at `f7c14bc5e`.                                                                                                                                                                                                                                                                  |
| Review and revision authority | Pull request #3283. Git records the revisions.                                                                                                                                                                                                                                          |

## What changes

This section describes proposed behavior. `main` does not have it.

An author can write `mat2x3<f64>`, `mat2x4<f64>`, `mat3x2<f64>`, `mat3x4<f64>`, `mat4x2<f64>` and `mat4x3<f64>`. Each one takes the forms that `mat3<f64>` takes. A form that needs a square matrix stays refused.

The author writes this:

```ts
"use typeshade";

export function project(basis: mat3x2<f64>, v: vec3f64): vec2f64 {
  return basis * v;
}
```

Before, at the review baseline, `compile()` gives one error:

```text
TS8027 mat3x2<f64> is not supported yet: a matrix of doubles is square (mat2<f64>, mat3<f64> or mat4<f64>). Declare it mat3x2 and narrow, or use a square shape.
```

The language service gives the same error, and `typescript 2315: Type 'mat3x2' is not generic.`

After, `compile()` and the language service give no diagnostic.

The editor also takes the type argument `f32` on these shapes, `mat3x2<f32>`. Today only `compile()` takes it.

### Rule 4.4

The rule lists the matrices of doubles as "`mat2<f64>`, `mat3<f64>`, and `mat4<f64>`". The list becomes:

> each of the nine matrix shapes (`mat2<f64>`, `mat2x3<f64>`)

### Rule 4.8

The second sentence of the rule is now:

> A matrix element must be `f32`, or `f64` on a square shape only.

It becomes:

> A matrix element must be `f32` or `f64`, on each of the nine shapes.

The third sentence names the two-row shapes without an element type. Its first words become:

> A two-row matrix of `f32` (`mat2x2`, `mat3x2`, `mat4x2`) in a uniform block must be refused with the remedy,

The rest of that sentence does not change. This edit matches the review baseline, which takes `mat2<f64>` in a uniform block.

The `Enforced by` bullet for `TS8027` goes. The implementation removes `MAT_UNSUPPORTED` from `src/compiler/ts/codes.ts`, because no code path raises it after the change. The tests of the new forms take its place in the list.

The `Rationale` bullet gets one sentence: a column of doubles has a stride of 16 or 32 on both targets.

### Rule 6.8

The rule says that std140 makes "a two-row matrix" invalid. The words become "a two-row matrix of `f32`". They match the review baseline too, which gives `mat2<f64>` a std140 layout.

## Why

- OD-3: the two `f32` words of a double are the compiler's work. The shape of the emulation is not a thing that an author has to learn.
- OD-9 and OD-12: the program has one meaning, and only the implementation refuses it.
- OD-13: a form with one meaning is read.
- At the review baseline, all 108 measured uses of the six shapes are refused with `TS8027`. There are 18 uses for each shape.
- The change needs a proposal, since the text of two rules names the square shapes: Rule 4.4 and Rule 4.8.

### What the measurements show

A prototype removes the refusal and completes the parts that this showed as missing. It is a scratch for measurement, not a delivery.

With only the refusal removed, the uses with constant arguments give 98 right results of 108. All 10 failures call `transpose`. The result type is right. The constant folder is wrong: `src/compiler/ts/double-value.ts` reads a matrix as a square one. With arguments that the shader computes, the same build gives 108 right results of 108.

With the prototype, both sets give 108 right results of 108. Each use is checked at double precision and on both flavors of the emulated double. The emitters give WGSL and GLSL text for each use.

The prototype also showed these gaps, and it closes them:

| Part                                 | Gap with only the refusal removed                                                        |
| ------------------------------------ | ---------------------------------------------------------------------------------------- |
| `double-value.ts`, `const-matrix.ts` | A constant `transpose` gives a wrong value, or `TS8015`.                                 |
| `src/core/reflect/layout.ts`         | `reflect()` throws "has no layout".                                                      |
| `src/language-service/ambient/`      | The editor does not take `transpose` of the six shapes.                                  |
| `src/runtime/host-types.ts`          | The generated host declaration names `mat2x3<f64>`, but the type takes no type argument. |
| `src/compiler/ts/mixed-precision.ts` | A mix of `f32` and `f64` matrices gets no conversion remedy.                             |

### Layout

`reflect()` with the prototype gives these values for `{ a: f32; m: M; b: f32 }`. A calculation by hand from the emitted WGSL struct gives the same offsets and sizes. The calculation applies the WGSL rules, and it honours each `@align(16)` in the text.

| `M`                          | Uniform: offset and size of `m`, size of the struct | Storage: the same | Column stride |
| ---------------------------- | --------------------------------------------------- | ----------------- | ------------- |
| `mat2<f64>` (baseline)       | 16, 32, 64                                          | 8, 32, 48         | 16            |
| `mat3<f64>` (baseline)       | 16, 96, 128                                         | 16, 96, 128       | 32            |
| `mat4<f64>` (baseline)       | 16, 128, 160                                        | 16, 128, 160      | 32            |
| `mat2x3<f64>`, `mat2x4<f64>` | 16, 64, 96                                          | 16, 64, 96        | 32            |
| `mat3x2<f64>`                | 16, 48, 80                                          | 8, 48, 64         | 16            |
| `mat3x4<f64>`                | 16, 96, 128                                         | 16, 96, 128       | 32            |
| `mat4x2<f64>`                | 16, 64, 96                                          | 8, 64, 80         | 16            |
| `mat4x3<f64>`                | 16, 128, 160                                        | 16, 128, 160      | 32            |

A column of doubles is a struct of two vectors. Its size is 16 or 32, so std140 and WGSL give it the same stride. Therefore a two-row matrix of doubles is admitted in a uniform block, as `mat2<f64>` is today. The six shapes follow one rule: each shape is admitted in each address space that holds `mat3<f64>`.

The independent review measured these layouts on 2026-12-24 with the prototype. Chromium 159.0.8154.112 ran 96 programs on SwiftShader, and none gave a wrong value.

- A struct field of each of the nine shapes, on both flavors of the emulated double: 36 programs on Tint (uniform and storage) and 18 on ANGLE (uniform).
- An element of an array, for `mat2<f64>` and the six shapes: 28 programs on Tint and 14 on ANGLE.
- Each element was exact in both words at the offsets of `reflect()`. The products `m * v` and `v * m` and `transpose(m)` agree with JavaScript's doubles to 46 bits of the largest term.
- ANGLE reported the block offsets of the table.
- With two words swapped on purpose, 9 of 9 programs failed.

No hardware GPU ran them.

### The places

The square column is `mat3<f64>` at the baseline. The `f32` column is `mat2x3` at the baseline. The last column is `mat2x3<f64>` with the prototype. The other five shapes gave the same verdicts as `mat2x3<f64>` in the compiler and editor rows. The host call was run for all six shapes. The kernel rows were read for `mat2x3<f64>` and `mat3x2<f64>`, and the binding row for `mat2x3<f64>`. At the baseline, `mat2x3<f64>` gets `TS8027` in each row, except where the row says otherwise. "Taken" means that `compile()` and the language service give no error.

| Place                                                        | `mat3<f64>`                            | `mat2x3`                                     | `mat2x3<f64>`, prototype                                    |
| ------------------------------------------------------------ | -------------------------------------- | -------------------------------------------- | ----------------------------------------------------------- |
| Module constant, module variable                             | Taken                                  | Taken                                        | Taken                                                       |
| Struct field, array element                                  | Taken                                  | Taken                                        | Taken                                                       |
| Parameter, result, closure, generic function, ternary        | Taken                                  | Taken                                        | Taken                                                       |
| Constructors: zero, columns, components                      | Taken                                  | Taken                                        | Taken                                                       |
| Read and write of a column by a runtime index                | Taken                                  | Taken                                        | Taken                                                       |
| `+=`, `-=`, `*=` scalar, `*=` square matrix                  | Taken                                  | Taken                                        | Taken                                                       |
| `transpose(m) * m`, `console.log`                            | Taken                                  | Taken                                        | Taken                                                       |
| `==` and `!=` of two matrices                                | Taken, and Tint refuses it (#3129)     | The same                                     | The same                                                    |
| A second type argument, `mat3<f64, f64>`                     | Taken by `compile()` only (#3246)      | The same                                     | The same                                                    |
| Class field with an initializer and no type                  | `TS8010`                               | Taken, `m = mat2x3()`                        | `TS8010`                                                    |
| A product whose inner sizes differ                           | No such case                           | `TS8003`, with a false last sentence (#3245) | The same                                                    |
| Truncating constructor from a `mat4` of `f32` or `f64`       | Taken                                  | Taken                                        | Taken                                                       |
| Conversion to the other element type                         | Taken                                  | `TS8027`                                     | Taken, in both directions                                   |
| `workgroup` and `private` memory                             | Taken                                  | Taken                                        | Taken                                                       |
| Uniform block, storage struct field, storage runtime array   | Taken                                  | Taken                                        | Taken                                                       |
| One shape in a uniform and in storage of one module          | Taken; `mat2<f64>` is `TS8015` (#3244) | Taken                                        | Taken; `mat3x2<f64>` and `mat4x2<f64>` are `TS8015` (#3244) |
| Fragment entry reads a uniform, WebGL2 emit                  | Taken                                  | Taken                                        | Taken                                                       |
| Fragment entry reads a storage array, WebGL2 emit            | `TS8015` warning                       | `TS8015` warning                             | `TS8015` warning                                            |
| `determinant`                                                | Taken                                  | `TS8036`                                     | `TS8036`                                                    |
| `-m`                                                         | `TS8003`                               | `TS8003`                                     | `TS8003`                                                    |
| `inverse`, `matrixCompMult`, `outerProduct`                  | `TS8004`                               | `TS8004`                                     | `TS8004`, the same at the baseline                          |
| A matrix in a value between stages                           | `TS8003`                               | `TS8003`                                     | `TS8003`, another text at the baseline                      |
| Host call that takes and gives a matrix                      | Taken, exact doubles                   | Taken                                        | Taken, exact doubles                                        |
| Kernel function that takes a matrix                          | CPU tier                               | GPU                                          | CPU tier                                                    |
| Kernel function that writes an array of matrices             | Not callable from a host               | GPU                                          | Not callable from a host                                    |
| Uniform or storage binding, from a host                      | No host value                          | Host value                                   | No host value                                               |
| `grad` of a function that reads a constant matrix of doubles | Taken                                  | No such case                                 | Taken                                                       |
| `grad` through a matrix of doubles                           | `SD0118`                               | Taken (`f32` matrix)                         | `SD0118`                                                    |

The host rows of the square shapes are gap G-74 of `docs/gap-register.md`. The six shapes join that gap. This proposal does not close it.

Four rows name a defect that `main` has today for other shapes too. Each has an issue: #3129, #3244, #3245 and #3246. The fix of #3244 comes before the implementing pull request, in a pull request of its own. With it, each of the nine shapes compiles in a uniform and in storage of one module. The other three fixes do not wait on this proposal, and it does not wait on them.

The language has no `inverse`, `matrixCompMult` or `outerProduct`, so this proposal adds none. A host has no `grad` form in a `"use typeshade"` file. The `grad` rows call the `grad` export on the compiled module.

## Alternatives

- Keep the refusal. OD-12 does not allow it, because no rule about the meaning supports it.
- Refuse a two-row matrix of doubles in a uniform block, as for `f32`. The measured layouts give no reason.
- Admit the shapes that have three or four rows only. The result is a new exception that an author has to learn.
- Rewrite a rectangular matrix into separate column vectors in the front end. The pass already builds one helper for each shape, so this adds a second path.

## Owner's decisions

This proposal rests on OD-3, OD-9, OD-12 and OD-13. It reverses no entry. OD-14 applies to the merge: `mat2x3<f64>` is a form that an author writes for the first time.

The measurements leave no choice of meaning open. The only decision was to accept the proposal or not. The owner accepted it.

## Why the compiler cannot do it

The proposal adds no name. An author already writes `mat2x3` and `f64`. The compiler cannot choose the precision of a matrix: a double changes the results. The compiler does the rest of the work: the layout, the helpers and the lowering.

## What it touches

| Item                                                                                             | Change                                                                                                                                                                                                                                              |
| ------------------------------------------------------------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Rules 4.4, 4.8 and 6.8                                                                           | The texts above.                                                                                                                                                                                                                                    |
| `docs/language-design.md`, §9 table                                                              | The row for `matN<f64>` names the nine shapes and drops `TS8027`.                                                                                                                                                                                   |
| `docs/language-design.md`, the list of the rules that #166 made                                  | "a two-row matrix in a uniform block" gets the words "of `f32`".                                                                                                                                                                                    |
| Surface §39                                                                                      | The first item of "What is not supported yet" goes. The row `matNxN<f64>` becomes `matCxR<f64>`, with `determinant` for a square shape.                                                                                                             |
| Surface §40                                                                                      | The paragraph "Emulated doubles stay square" becomes a statement of the nine shapes. "`matCx2` in a uniform block is refused" gets the words "of `f32`".                                                                                            |
| Surface §49                                                                                      | "The square aliases take their element as a type argument" becomes a statement on each shape.                                                                                                                                                       |
| Surface §64, §67 and §69                                                                         | Each sentence on a two-row matrix in a uniform gets the words "of `f32`".                                                                                                                                                                           |
| `AUTHORING.md`                                                                                   | The two sentences that say that a matrix of doubles is square.                                                                                                                                                                                      |
| The doc comment of `LayoutKind` in `src/core/reflect/layout.ts`                                  | "A TWO-ROW field" gets the words "of `f32`".                                                                                                                                                                                                        |
| `mat2x3`, `mat2x4`, `mat3x2`, `mat3x4`, `mat4x2`, `mat4x3` in `src/runtime/host-types.ts`        | Each takes `<T extends f32 \| f64 = f32>`. A program that writes no argument keeps its type.                                                                                                                                                        |
| `TS8027`                                                                                         | Removed from `src/compiler/ts/codes.ts`, from the table of `docs/language-service-api.md` and from `packages/mcp/skills/typeshade/references/diagnostics.md`. `src/compiler/ts/code-gaps.ts` records the retired number, and a gap is never reused. |
| `src/compiler/ts/type-map/matrix.ts`                                                             | The refusal goes.                                                                                                                                                                                                                                   |
| `src/compiler/ts/double-value.ts`, `src/core/passes/const-matrix.ts`                             | The constant `transpose` reads the shape.                                                                                                                                                                                                           |
| `src/compiler/ts/mixed-precision.ts`                                                             | The remedy covers each shape.                                                                                                                                                                                                                       |
| `src/core/reflect/layout.ts`                                                                     | A layout for `matCxR<f64>`.                                                                                                                                                                                                                         |
| `matrix-types.ts`, `constructors.ts`, `math-functions.ts` in `src/language-service/ambient/`     | The type argument, the constructors and `transpose`.                                                                                                                                                                                                |
| `matrix-constructors.ts`, `math-declarations.ts` in `src/language-service/docs/parameter-names/` | The names of the new forms.                                                                                                                                                                                                                         |
| Surface snapshot of exports                                                                      | `src/__api__/surface.md`, by its bake.                                                                                                                                                                                                              |
| Gap register                                                                                     | Row G-66 goes, with its probe in `src/testing/gap-register-probes.ts` and its baseline entry.                                                                                                                                                       |
| `reqs/`                                                                                          | `bun run reqs:sync` for the three rules and the six surface sections, then a review of each flagged item.                                                                                                                                           |
| `CHANGELOG.md`                                                                                   | One entry on the shapes, and one under "Removed" for `TS8027`.                                                                                                                                                                                      |

The prototype makes 14 tests in 12 files fail in a run of 72 test files. `bun scripts/run-tests.ts` ran the files that name a matrix of doubles, `TS8027` or a file of the diff. In the same run, 2097 tests pass. Each failure comes from the change that this proposal makes:

- Ten files expect `TS8027`, or use `mat2x3<f64>` as a refused type:
  - in `src/compiler/ts/`: `type-map-invariants`, `type-spelling` (2 tests), `remedy-lines` (2 tests), `context-invariants`, `stage3` and `lower/expression-call/matrix-ctor`;
  - in `src/language-service/`: `ambient-matrix-math-forms`, `ambient/f64-family` and `service-output-and-cache`;
  - in `src/core/`: `reflect-layout-edges`.
- `src/api-surface.test.ts`: the six host types changed.
- `src/language-service/docs/spec-remarks/pinned-forms.test.ts`: `transpose` has six more declarations.

The implementation rewrites each one. A test that needs a refused type takes another one.

The implementation owes these tests and checks:

- A test of each shape in both halves (`src/testing/both-halves.ts`).
- A test of the constant `transpose` of each shape.
- A test of the `reflect()` offsets of each shape against the emitted WGSL.
- A test of `mat2<f64>`, `mat3x2<f64>` and `mat4x2<f64>` in a uniform and in storage of one module (#3244).
- A test of a host call of each shape.
- `bun run gate:compile` on Tint and WebGL2. Not run.
- `bun run gate:differential` for the products and `transpose` of each shape. Not run.

### Draft impact estimate

- The source diff of the prototype has 11 files. Most lines are in the table of parameter names.
- No accepted program changes its meaning. A refused program becomes accepted.
- The code `TS8027` disappears. A tool that reads this code finds nothing.
- Emitted WGSL for one function, with its helpers, measured with the prototype:

| Type             | `m * v`, bytes | `transpose(m) * v`, bytes |
| ---------------- | -------------- | ------------------------- |
| `mat2x3` (`f32`) | 70             | 81                        |
| `mat3<f64>`      | 2168           | 2551                      |
| `mat2x3<f64>`    | 1937           | 2615                      |
| `mat4<f64>`      | 2463           | 3032                      |
| `mat4x3<f64>`    | 2528           | 2779                      |

- `bun run gate:boundary` ran on the baseline and on the prototype. `typeshade/emit` goes from 162308 to 162238 gzip bytes. `typeshade/fuse` goes from 154657 to 154559. `typeshade/runtime`, `typeshade/algorithms` and `typeshade/random` do not change.
- The duration and the cost of the implementation are unknown.

### Independent review record

An AI agent that did not write this proposal reviewed the first text on 2026-12-24 UTC. It read the prototype on `f7c14bc5e`. It found no wrong value: "each value that I ran on a GPU is right". Its GPU run is in "Layout". The author ran findings 1, 3, 4 and 9 again, on `main` and on the prototype.

| #   | Severity   | Finding                                                                                                              | Answer                                                                  |
| --- | ---------- | -------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------- |
| 1   | Must fix   | A module that reads `mat3x2<f64>` from a uniform and from storage is `TS8015`. `main` does the same for `mat2<f64>`. | Fixed in the text: a row of "The places". The fix of #3244 comes first. |
| 2   | Must fix   | Rule 4.4 lists the matrices of doubles, and Rule 6.8 names "a two-row matrix". The front matter had Rule 4.8 only.   | Fixed: the text of both rules, and surface §49, §64, §67 and §69.       |
| 3   | Must fix   | The table called `==` of two matrices "Taken". Tint refuses the emitted text. `main` does the same for each shape.   | Fixed: a row of its own. #3129 holds the fix.                           |
| 4   | Must fix   | `compile()` takes `mat3x2<f64, f64>`, and the editor refuses it. `main` does the same for `mat3<f64, f64>`.          | Fixed: a row of its own. #3246 holds the fix.                           |
| 5   | Should fix | The retirement of `TS8027` was not complete.                                                                         | Fixed: `code-gaps.ts`, the MCP reference and the "Removed" entry.       |
| 6   | Should fix | The text did not list `AUTHORING.md`, two places of the surface, one of the rules and a doc comment.                 | Fixed: "What it touches".                                               |
| 7   | Should fix | A count of 155 of 199 forms had no source.                                                                           | Fixed: the sentence is gone.                                            |
| 8   | Should fix | The list of the failing test files named a file that passes.                                                         | Fixed: the 12 files, from the log of the run.                           |
| 9   | Should fix | A product whose inner sizes differ is refused with "Types must match.", which is not the rule. `main` does the same. | Fixed: a row of its own. #3245 holds the fix.                           |
| 10  | Should fix | The text said that no driver measured the layouts.                                                                   | Fixed: the review measured them.                                        |
| 11  | Note       | The text did not list the 44 places of its count.                                                                    | Fixed: the count is gone, and the table names each place.               |
| 12  | Note       | The editor also takes `mat3x2<f32>` after the change.                                                                | Fixed: "What changes" says it.                                          |
| 13  | Note       | A class field with an initializer and no type is `TS8010`, as for `mat3<f64>`.                                       | Fixed: a row of its own.                                                |
| 14  | Note       | The text did not say which rule texts make a proposal necessary.                                                     | Fixed: "Why".                                                           |

The review did not run the full tests, `gate:compile`, `gate:differential`, the hover, a hardware GPU or a kernel function on a GPU tier.

### Approval and plan record

- **Question and answer.** On 2026-12-24 (KST) the session asked: "제안 0219를 승인하고, 필수 검사가 통과하면 PR #3283을 `main`에 병합해도 될까요?" (English: "May I accept proposal 0219, and merge pull request #3283 into `main` when the required checks pass?"). Its next report named this decision again. The owner answered that report: "해줘" (English: "Do it").
- **Scope.** The text of commit `b81edd385`. The commit that records this approval changes the status and the records only.
- **Plan.** The fix of #3244 comes first, in a pull request of its own. The implementing pull request follows.

The implementing pull request adds a form that authors write. Therefore it waits for the word of the owner before its merge (`CLAUDE.md`, Merging).

### Configuration and validation record

This record does not yet apply. Delivery will require the accepted revision, the commits, the tested configuration and the results of the checks above.

## What it owes downstream

- `typeshade.github.io`: each page that says that a matrix of doubles is square, or that names `TS8027`. No page was read for this draft.
- `vscode-typeshade`: each test or text that expects `TS8027`. No file was read for this draft.

Each repository records `0219` in `compiler-changes.md` when its pin moves.
