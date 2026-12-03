---
id: '0170'
title: A run-time vector index past the end is clamped to the nearest component on every target and in the oracle
status: draft
rules:
  - '7.1'
surface:
  - 49
exports: []
exports-removed: []
codes: []
examples: []
names: []
downstream:
  - repo: vscode-typeshade
    what: The skill's and the docs' text on indexing a vector follows the new sentence. The repository was not searched (see What it owes downstream).
  - repo: typeshade.github.io
    what: A page that shows a vector index, or quotes surface §49, follows the new sentence. The repository was not searched (see What it owes downstream).
  - repo: radiance
    what: A shader that indexes a vector at run time may change its value past the end. The repository was not searched (see What it owes downstream).
  - repo: typenn
    what: A shader that indexes a vector at run time may change its value past the end. The repository was not searched (see What it owes downstream).
  - repo: typecv
    what: A shader that indexes a vector at run time may change its value past the end. The repository was not searched (see What it owes downstream).
  - repo: typeaudio
    what: A shader that indexes a vector at run time may change its value past the end. The repository was not searched (see What it owes downstream).
---

<!-- doc-refs: skip-file — a proposal names the files it will change -->

**Document control**

| Field                         | Record                                                                                                                                                                                                                                                                                     |
| ----------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Identity and status           | Proposal 0170, `status: draft`. The front matter is the identity and lifecycle authority. `rules: ['7.1']` and `surface: [49]` are the text that the change edits.                                                                                                                         |
| Date and attribution          | 2026-12-03, Asia/Seoul. The date is the date of authorship. An AI agent (Claude, for the owner) drafted it, on the instruction of the orchestrating session. The owner has not accepted it. The owner's words of 2026-12-03 approve the direction as a draft to write (Owner's decisions). |
| Applicability / Effectivity   | The index of a vector, read or stored, on the CPU oracle, the CPU code generator, WGSL (WebGPU) and GLSL ES 3.00 (WebGL2). The affected files are listed in What it touches. No release version is assigned (OD-6).                                                                        |
| Review baseline               | Text drafted against `origin/main` at `bbfbf65c`. Measurements: base `76da0e44`, branch `claude/measure-1941`, head `18a1c38094ed3aafd575e0320cc182041393e122`, 2026-12-03. Probes of this draft: `bbfbf65c`, 2026-12-03.                                                                  |
| Review and revision authority | Issue #1941 (follow-up F1 of proposal 0156). Pull request #2002 is assigned (the line below this table). Git records revisions. PR review and merge records establish decisions. No independent review has been done (Independent review record).                                          |

Pull request: #2002 (draft), opened after the first commit of this text.

## What changes

Issue #1941 asks what a run-time index past the end of a vector gives. Today the answer differs on
each side. WebGPU, WebGL2 and the CPU oracle give different values for one program. For index -1,
the two software devices differ from each other.

Proposal (not implemented). After the change, a run-time index of a vector is read as the nearest
valid index on every target and on the oracle:

1. An index below 0 is 0.
2. An index above `n - 1` is `n - 1`, where `n` is the number of components.
3. A read and a store follow the same rule: a store lands on the component that the read gives.
4. The compiler may leave the clamp out where it proves the index in range (OD-3, OD-9).

The scope is the index of a `vec2`, `vec3` or `vec4` (and the integer and bool vectors, see Q4)
that the compiler cannot fold. These are not in this proposal:

- A constant index. The front end refuses it today with `TS8016`, and this proposal keeps that
  (question 6).
- A swizzle. Its components are letters. A letter past the end is refused by the front end today
  (`TS8022`, `.w out of range on vec3`, fact from a probe at `bbfbf65c`). No run-time swizzle
  exists, so there is nothing to clamp.
- The column index of a matrix, and the index of a fixed-size array. Nobody measured them on a
  device (question 4). The facts about what the oracle and the emit do today are in "What an array
  and a matrix do today".
- `pack2x16float` of a value that no f16 holds. That is part A of the same measurement. It has
  its own decision, and this proposal does not touch it.
- A `Record` indexed by one of its keys. The front end checks the domain of the index there
  (`lowerIndex`, `src/compiler/ts/lower/index-select.ts`), so the index is never past the end.

### Facts: the measurement

Configuration (fact, 2026-12-03). The command was
`TYPESHADE_CHROMIUM=<headless shell 1243> bun scripts/proto-1941/measure.ts` on the branch
`claude/measure-1941` at `18a1c38094ed3aafd575e0320cc182041393e122`, base `76da0e44`, Bun 1.4.4. The
browser was `HeadlessChrome/158.0.8127.36`, with the software flags of `gateBrowserSettings`.

- WebGPU: Dawn and Tint over Vulkan on SwiftShader. Adapter vendor `google`, architecture
  `swiftshader`.
- WebGL2: `ANGLE (Google, Vulkan 1.3.0 (SwiftShader Device (Subzero) (0x0000C0DE)), SwiftShader
driver)`, `WebGL 2.0 (OpenGL ES 3.0 Chromium)`.
- **No hardware GPU was run. Dawn on D3D and on Metal was not run.** Every device value below is a
  value of SwiftShader. Do not read any of them as a hardware value.
- Method: one `@fragment` program for each case returns `vec4u`. One source gives the WGSL
  (`rgba32uint` target) and the GLSL (`RGBA32UI` target). The program reads a vector from a
  uniform (x, y, z, w = 10, 20, 30, 40) and an `i32` index from a second uniform. Raw bits are read
  back.
- Oracle: four engines on `compile().module`: `compileModule` and `compileModuleJs`, each in `f64`
  and in `f32`. They agree in every cell below.
- Both halves: `bothHalves()` of `src/testing/both-halves.ts`.
- This table was copied from the measurement report of 2026-12-03 and was not measured again for
  this draft. The oracle cells for `eval` were read again at `bbfbf65c` (see "What the oracle gives
  today").

GLSL ES 3.00 emit with the index in a local (fact):

```glsl
  int _i0a3 = k._value_1.x;
  vec3 _i0_v = vec3(_i0a0, _i0a1, _i0a2);
  float _i0ret = _i0_v[_i0a3];        // read
  r[_i0a3] = 99.0;                    // store
```

WGSL: `let _i0ret = _i0_v[_i0a3];` and `r[_i0a3] = 99.0;`.

**A literal index** (n, n+1, 1000000 and -1; vec2, vec3 and vec4; read and store, 12 cases for each
operation): `compile()` and the editor both give `TS8016: Index N is out of range for length M.`
No WGSL or GLSL is emitted. Tint and ANGLE were not run for these cases. Raw WGSL `v[3]` and
`v[-1]` on a `let` `vec3` are refused by Tint: `index 3 out of bounds [0..2]` and
`index -1 out of bounds [0..2]`.

**A run-time index**: no diagnostic in `compile()`, none in the editor, Tint accepts, ANGLE
accepts, in every row. A read cell is the `f32` read. A store cell is the result vector. The oracle
cell of a store is the JavaScript array after the store. `undefined*` is a long run of
`undefined`.

| vec | i       | read: WebGPU / WebGL2 / oracle | store: WebGPU / WebGL2 / oracle                              | agree                  |
| --- | ------- | ------------------------------ | ------------------------------------------------------------ | ---------------------- |
| 2   | 1       | 20 / 20 / 20                   | [10,99] / [10,99] / [10,99]                                  | yes (control)          |
| 2   | 2       | 20 / 20 / undefined            | [10,99] / [10,99] / [10,20,99]                               | no (WebGPU = WebGL2)   |
| 2   | 3       | 20 / 20 / undefined            | [10,99] / [10,99] / [10,20,undefined,99]                     | no (WebGPU = WebGL2)   |
| 2   | 1000000 | 20 / 20 / undefined            | [10,99] / [10,99] / [10,20,undefined\*,99]                   | no (WebGPU = WebGL2)   |
| 2   | -1      | 20 / **10** / undefined        | [10,99] / **[99,20]** / [10,20]                              | no, the devices differ |
| 3   | 2       | 30 / 30 / 30                   | [10,20,99] / [10,20,99] / [10,20,99]                         | yes (control)          |
| 3   | 3       | 30 / 30 / undefined            | [10,20,99] / [10,20,99] / [10,20,30,99]                      | no (WebGPU = WebGL2)   |
| 3   | 4       | 30 / 30 / undefined            | [10,20,99] / [10,20,99] / [10,20,30,undefined,99]            | no (WebGPU = WebGL2)   |
| 3   | 1000000 | 30 / 30 / undefined            | [10,20,99] / [10,20,99] / [10,20,30,undefined\*,99]          | no (WebGPU = WebGL2)   |
| 3   | -1      | 30 / **10** / undefined        | [10,20,99] / **[99,20,30]** / [10,20,30]                     | no, the devices differ |
| 4   | 3       | 40 / 40 / 40                   | [10,20,30,99] / [10,20,30,99] / [10,20,30,99]                | yes (control)          |
| 4   | 4       | 40 / 40 / undefined            | [10,20,30,99] / [10,20,30,99] / [10,20,30,40,99]             | no (WebGPU = WebGL2)   |
| 4   | 5       | 40 / 40 / undefined            | [10,20,30,99] / [10,20,30,99] / [10,20,30,40,undefined,99]   | no (WebGPU = WebGL2)   |
| 4   | 1000000 | 40 / 40 / undefined            | [10,20,30,99] / [10,20,30,99] / [10,20,30,40,undefined\*,99] | no (WebGPU = WebGL2)   |
| 4   | -1      | 40 / **10** / undefined        | [10,20,30,99] / **[99,20,30,40]** / [10,20,30,40]            | no, the devices differ |

Reading of the table (fact):

- An index of n or more: WebGPU and WebGL2 read the last component. A store overwrites the last
  component. The two software devices agree.
- Index -1: WebGPU gives the last component, and its store goes to the last component. WebGL2
  gives the first component, and its store goes to the first component. The two devices differ on
  one program.
- The oracle gives `undefined` for every read past the end. For a store at n or more it grows the
  JavaScript array. For a store at -1 it leaves the vector unchanged. The oracle has no vector
  value there.
- The measuring session's inference, not verified: WebGPU's values fit an unsigned clamp (the index
  is read as `u32` and clamped to `n - 1`). WebGL2's values fit a signed clamp to `[0, n - 1]`. Nobody read the
  code that Tint or ANGLE generated.

### What the oracle gives today (fact)

Probe at `bbfbf65c`, 2026-12-03, a scratch script that calls `compile().eval` and is not committed.
It gave the same values as the table.

| source                                              | index          | oracle                                                                 |
| --------------------------------------------------- | -------------- | ---------------------------------------------------------------------- |
| `pick(v: vec3, i: i32): f32 { return v[i]; }`       | -1, 0, 2, 3, 5 | `undefined`, 10, 30, `undefined`, `undefined` (v = 10, 20, 30)         |
| `put(v: vec3, i: i32) { let r = v; r[i] = 99.; … }` | -1, 2, 3, 5    | `[10,20,30]`, `[10,20,99]`, `[10,20,30,99]`, `[10,20,30,null,null,99]` |

### What an array and a matrix do today (fact)

Read at `bbfbf65c`. The array and the matrix column read alike with the vector in the front end
and in the writers. They differ in the oracle for the matrix.

- Front end. `lowerIndex` (`src/compiler/ts/lower/index-select.ts`) refuses a constant index that
  `foldIndexConst` (`src/compiler/ts/index-bound.ts`) finds, with `TS8016`: `Index N is out of
range for length M.` For an index it cannot fold, it returns a plain `{ op: 'index' }`. The
  test `src/compiler/ts/index-bound.test.ts` is named "leaves runtime xs[i] as a plain index (UB on
  the GPU)". Rule 7.1 says nothing about an index past the end, and no other rule of
  `docs/language-design.md` does (search of the words "out of range", "past the end" and "clamp").
- Writers. A probe emits `a[i]` (`array<f32, 4>`), `m[i]` (`mat3`) and `v[i]` (`vec3`) in WGSL and
  in GLSL, with no clamp.
- Oracle. `case 'index'` of `src/core/oracle.ts` returns `base[i]`. The CPU code generator
  (`src/core/cpu-codegen.ts`, `case 'index'`) emits the same through `keyed`. For a matrix both
  call `matColumn` (`src/core/cpu-runtime/matrix.ts`), which is `m.slice(j * rows, j * rows +
rows)`.
- Values at `bbfbf65c` (probe). `at(a: array<f32, 4>, i)` with `a = 1, 2, 3, 4`: index -1, 3, 4, 7
  gives `undefined`, 4, `undefined`, `undefined`. `col(m: mat2, i)` with `m = 1, 2, 3, 4`: index
  -1, 1, 2 gives `[]`, `[3,4]`, `[]`. A store `a[5] = 99.` grows the JavaScript array to
  `[1,2,3,4,null,99]`.
- Not measured: what a device gives for an array index or a matrix column index past the end.
- Rules that exist for an array's store past the end. Surface §65 says "A store whose index is
  past the array's end is dropped on every tier" for a kernel function's array. Surface §33 says a
  store outside a storage texture is dropped and a load outside it reads the nearest texel, "two
  of the results WGSL allows". Those are other forms. They show that the repository has settled
  values of two kinds for an access past the end: the nearest element for a read, and no store for
  a store.

### What a constant index does today (fact)

Probe at `bbfbf65c`. In every row `compile()` and the language service gave the same text.

| form                                                                    | result in both halves                                         |
| ----------------------------------------------------------------------- | ------------------------------------------------------------- |
| `v[3]`, `v[-1]`, `v[1 + 2]` on a `vec3`                                 | `TS8016: Index 3 is out of range for length 3.`               |
| `const k = 3; v[k]`, `const k = -1; v[k]`, a module `const K = 3; v[K]` | the same sentence                                             |
| `m[3]`, `m[-1]` on a `mat3`, and `a[4]`, `a[-1]` on `array<f32, 4>`     | the same sentence                                             |
| `let k = 3; v[k]`                                                       | no diagnostic. The emit is `var k: i32 = 3; … v[k]`.          |
| `g(v, 3)` for `g(v: vec3, i: i32) { return v[i]; }`                     | no diagnostic. The emit keeps `g(v, 3)`.                      |
| a counted loop `for (let i = 0; i < 4; i++) s += v[i]` over a `vec3`    | no diagnostic. The unrolled emit has `let _c5 = 3; … v[_c5]`. |

So a constant index past the end that the front end can fold is refused. The same index through a
`let`, a call or a loop compiles, and the pass that settles constant expressions (Rule 11.27,
`settleConstExprs` in `src/core/passes/const-expr.ts`) binds the unrolled constant to a `let` so
that Tint does not refuse it. After this change, that `let` form takes the clamp as every
run-time index does.

### The bytes (fact and unmeasured)

- Fact. `scripts/bundle-budget.json` at `bbfbf65c` and `scripts/bundle-ceiling.json`: the `bytes`
  of `typeshade/runtime` (181937), `typeshade/emit` (126357) and `typeshade/fuse` (125499) equal
  their ceilings. Room: 0 bytes. `typeshade/algorithms` has 41 bytes of room (71834 against 71875).
  `typeshade/random` has 16 bytes (53252 against 53268). `typeshade/runtime` has 228 bytes of
  `split.initial` room (52335 against 52563).
- Unmeasured. The byte cost of the clamp, for any placement. No prototype was written, and
  `bun scripts/bundle-boundary.ts` was not run. Which bundle holds each placement of question 5 was
  not measured either.
- `CLAUDE.md` (Merging): a rise above a ceiling in `scripts/bundle-ceiling.json` waits for the
  owner. This proposal asks for none, and it does not know whether it needs one.

## The conflict of principles

Two sources point different ways for this change. The measurement report names the same conflict
(`1941-measure.md`, "Two rules point different ways"). The agent does not choose between them.
`CLAUDE.md` ("The language design rules are normative") asks the owner.

**Principle A, the same answer everywhere.**

- Rule 1.6 (`docs/language-design.md`): "TypeShade code is compute code: it computes results from
  data, may run in parallel, and gives the same answer on every target."
- Rule 1.3: the oracle gives, "where WGSL leaves room (§11), one of the permitted answers."
- Reading: a program that gives 30 on WebGPU, 10 on WebGL2 and `undefined` on the oracle breaks
  Rule 1.6. A run-time index past the end is a place where WGSL leaves room, so Rule 1.3 lets the
  language choose the answer.

**Principle B, a device value may differ from the oracle.**

- `docs/owner-decisions.md`, OD-5, the addition of 2026-12-03: "A number's value on the device may
  differ from JavaScript's f64 value."
- `changes/0156-optimizer-makes-no-refused-constant.md`, decision D6 (follow-up F1 "is an issue of
  its own", cost recorded) and decision D8 (a form compiles whose device value is not the
  oracle's). `scripts/gpu-differential.ts` carries a `noClaim` for a value that WGSL lets a GPU
  compute otherwise (line 590 of the baseline of the measurement).
- Reading: the language accepts an index past the end, and the device gives whatever it gives. A
  `noClaim` entry states that no claim is made.

What each does to one example an author writes (fact for the values, at the configuration above):

```ts
"use typeshade";
declare const u: uniform<vec4>;
declare const k: uniform<vec4i>;
@fragment export function fs(): vec4 {
  const v = vec3(u.x, u.y, u.z);
  const c = v[k.x];
  return vec4(c, 0, 0, 1);
}
```

With `u = (10, 20, 30, …)` and `k.x = -1`:

| reading | WebGPU (SwiftShader) | WebGL2 (SwiftShader) | oracle      | what the author may rely on       |
| ------- | -------------------- | -------------------- | ----------- | --------------------------------- |
| today   | 30                   | 10                   | `undefined` | nothing; the program has 3 values |
| A       | 10                   | 10                   | 10          | one value on every target         |
| B       | 30                   | 10                   | `undefined` | nothing, and the gate says so     |

Under A the value after the change is the signed clamp (question 2). Under B the table keeps the
"today" row and adds a `noClaim` clause to `scripts/gpu-differential.ts` (0 bundle bytes).

A note on B's grounds (fact, from the measurement report). OD-5's addition speaks of a number's
value on the device against JavaScript's f64 value. It does not speak of WebGPU against WebGL2.
Index -1 is a difference of the second kind. The oracle's value here is `undefined`. An `f32` has
no `undefined`, so the oracle's cell is no value to differ from. The agent draws no conclusion from
this about which reading holds.

## Why

Facts: see the measurement above. The two software devices differ at index -1, and the oracle has
no value past the end. Rule 1.6 asks for one answer on every target. Today the author gets three.

Proposal. The owner's direction is a settled clamp to `[0, n - 1]` on every target and in the
oracle. The clamp rests on Rule 1.6 and on Rule 1.3's "one of the permitted answers". Rule 11.27
settled `smoothstep` with equal edges in the same way. Textures settle a load outside the texture
to the nearest texel (surface §33), which is the same shape.

Inference. A signed clamp makes -1 give component 0. WebGL2 already does that, and WebGPU does not.
So at least one writer must change. An unsigned reading (any out-of-range index gives the last
component) is the other settled value. WebGPU already gives it at -1, and WebGL2 does not. Either
choice needs a change in one writer. The owner's words name `[0, n - 1]`, so this text writes the
signed clamp (question 2).

Alternatives (not chosen; each is a question below):

- No settled value. A `noClaim` entry only. See Principle B and question 1.
- A refusal of any run-time index that the compiler cannot prove in range. It stands against OD-12
  (TypeScript accepts `v[i]`) and OD-3 (it pushes the work onto the author). It is listed for
  completeness. This proposal does not offer it.
- A store that is dropped when the index is past the end. See question 3.

Assumptions (labelled, not verified):

- From memory, not verified: WGSL does not make a run-time index past the end of a vector an
  error. It may clamp the index, or the load may return a value of an element or zero, and a store
  may be dropped or go to any element in bounds. Nobody read the WGSL text for this draft, and no
  copy of it is in the repository (`docs/use-typeshade-surface.md` cites a `wgsl.txt` that is not
  in the tree). Rule 13.3 asks for a measurement and the owner asks for the text: reading it is an
  open item.
- From memory, not verified: GLSL ES 3.00 has `clamp` for integer vectors and scalars, and gives
  an undefined value for a vector index past the end.

## Proposal: the design

### P1. The value

For a vector `v` of `n` components and an index `i` of type `i32` or `u32` that the compiler cannot
fold:

- Read: `v[i]` is `v[clamp(i, 0, n - 1)]` for `i32`, and `v[min(i, n - 1)]` for `u32`.
- Store: `v[i] = x` is `v[clamp(i, 0, n - 1)] = x`.
- The clamp does not change an index in range. It may be left out where the compiler proves the
  index in range, for example a counted loop over the vector's own length (OD-3, OD-9).

### P2. Where the clamp is applied (question 5)

Facts that the placement rests on, read at `bbfbf65c`:

- The oracle, the CPU code generator and both writers read the IR of `compile().module`. The
  measurement report ran the four oracle engines on it.
- `settleConstExprs` runs in the emit (`src/core/emit.ts`, `src/core/backends/wgsl.ts`). The
  report's oracle did not run it. A pass of that kind therefore does not reach the oracle.
- `smoothstep` with equal edges was settled in two places: the helper of the writers
  (`src/core/backends/smoothstep-helper.ts`) and the oracle's builtin table
  (`src/core/cpu-runtime/builtin-tables.ts`), as Rule 11.27 records.

Placement options (proposal; question 5):

- **F. The front end.** `lowerIndex` wraps the index of a vector in a `clamp` call of the IR. The
  oracle, the CPU code generator and both writers then need no change. One place. The IR no
  longer holds the author's bare index, so a later pass reads a `clamp`. The optimizer must drop
  the clamp where it proves the range. Whether it does today is not measured. The path of an
  assignment target was not read.
- **C. The core.** The oracle (`case 'index'`), the CPU code generator (`case 'index'`), the WGSL
  writer and the GLSL writer each apply the clamp. Four places, as for `smoothstep`. The IR keeps
  the bare index. Each place can be pinned by its own test.

Entries each rests on: both keep the work with the compiler (OD-3) and let the emitted code differ
from the source (OD-9, Rule 1.5). Neither adds a name or a form for the author. Neither is
measured for bytes.

### P3. What stays the same

- `TS8016` for a constant index that the front end folds (question 6).
- The type rules of an index: `i32` or `u32` (`Index must be i32 or u32.`, `TS8003`).
- The editor. The ambient library admits the index (surface §49 row `v[0]` and `v[i]` on a `vec4`:
  "clean"). A run-time index past the end draws no diagnostic in the editor today and none after.
  Both halves stay equal (Rule 12.7).

## Example before and after (OD-4)

The author's source is the one above, with `k.x = -1`, `u = (10, 20, 30, …)`.

Before (fact, `bbfbf65c`; `compile()` and the editor give no diagnostic). The WGSL is
`let c = v[k.x];` and the GLSL is `float c = v[k._value_1.x];` (probe at `bbfbf65c`). Values: WebGPU 30, WebGL2 10, oracle
`undefined`. With `k.x = 5`: WebGPU 30, WebGL2 30, oracle `undefined`.

After (proposal; the written form of the clamp belongs to the implementation, OD-9). The emit
reads, for example, `let c = v[clamp(k.x, 0, 2)];` in WGSL and `float c = v[clamp(k._value_1.x, 0, 2)];` in GLSL. Values (a design target, not a measurement): 10 on WebGPU, WebGL2 and the oracle for
`k.x = -1`, and 30 on all three for `k.x = 5`.

A store, with `r[i] = 99.` on `v = (10, 20, 30)` (fact for before, target for after):

| i   | before: WebGPU / WebGL2 / oracle        | after (target): all three |
| --- | --------------------------------------- | ------------------------- |
| -1  | [10,20,99] / [99,20,30] / [10,20,30]    | [99,20,30]                |
| 3   | [10,20,99] / [10,20,99] / [10,20,30,99] | [10,20,99]                |

## The text that changes

### Rule 7.1 (proposed text)

Before (the first paragraph, verbatim):

> **Rule 7.1.** An operator, a swizzle, an index, and a call must mean what WGSL's typing table
> gives them. A swizzle of distinct components on the left of `=` or `op=` takes the type and the
> operator overloads of the same swizzle read (change 0106). TypeScript's `==` and `!=` are
> accepted as aliases of the typed shader comparisons `===` and `!==`; no JavaScript coercion is
> emitted.

After (one sentence added at the end of the paragraph):

> … no JavaScript coercion is emitted. A run-time index of a vector must give the same component
> on every target and on the oracle: an index below 0 reads component 0, an index above `n - 1`
> reads component `n - 1`, and a store lands on the component that the read gives.

The bullets of Rule 7.1 gain:

- Rationale: "A run-time index past the end of a vector gave the last component on WebGPU, the
  first or the last on WebGL2 and no value on the oracle (change 0170, issue #1941); Rule 1.6, and
  Rule 1.3's one of the permitted answers."
- Derives from: `changes/0170-run-time-vector-index-clamped.md`; #1941.
- Enforced by: the symbol that the implementation adds, and its tests. The names are the
  implementation's and are not invented here.

The wording above holds for a vector only (question 4). If the owner widens the scope, the
sentence names the array and the matrix column.

### Surface §49 (proposed text)

Before: the sub-section "An index only the compiler refuses" ends with the table of two rows
(`m[4]` on a `mat4`, `v[4]` on a `vec4`; `m[j]` with `j: f32`) and the sentence "Each drew TS7053
beside the compiler's sentence while the two types took literal keys only, two sentences for one
mistake, and now draws one." No sentence of the surface says what a run-time index past the end
gives (search of "past the end", "out of range" and "run-time index" in
`docs/use-typeshade-surface.md` at `bbfbf65c`).

After: one paragraph follows the table:

> A vector's index that the compiler cannot fold is not refused when it is past the end. It reads
> the nearest component, 0 for an index below 0 and the last for an index above it, on WebGPU,
> WebGL2 and the CPU, and a store goes to that component (change 0170).

### Other text that the change can make false (proposal; `bun run docs:impact` decides)

The list below was not produced by the tool for this draft. It is the draft's reading.

- `docs/use-typeshade-surface.md` line "A vector and an `f32` matrix take any integer index, a
  runtime one included, as WGSL indexes them": it stays true for a vector. For a matrix it does
  not mention the value past the end.
- `src/compiler/ts/index-bound.test.ts`: the test "leaves runtime xs[i] as a plain index (UB on the
  GPU)" is about an array. It stays if the scope is the vector only.
- `docs/use-typeshade-surface.md` §33 and §65 state the settled values of a texture and of a kernel
  function's array. They stay.

## Owner's decisions

This proposal rests on these entries of `docs/owner-decisions.md`, checked one by one. It reverses
none.

- OD-3. The clamp is the compiler's work. The author writes no new name, form or rule. P1 and P2.
- OD-9. The emitted code need not look like the source, and the compiler may add or remove the
  clamp. P1 (a proof removes it) and P2 (both placements).
- OD-12. A form that TypeScript accepts is not refused for the compiler's convenience. This
  proposal refuses nothing new. The refusal that exists for a constant index is question 6, and
  its cost against OD-12 is recorded there.
- OD-5, the sentence "A program never runs with a meaning JavaScript would not give it", and the
  addition of 2026-12-03 that reads it as a sentence about how an object is passed. JavaScript
  gives `undefined` for `v[5]`, and the clamp gives `v[2]`. Under the narrow reading the owner
  recorded, the sentence is about an object, so the clamp reverses nothing. `docs/owner-decisions.md`
  on `main` at `bbfbf65c` holds the addition. A reader who takes the broad reading would find the
  clamp against the sentence. The owner has said which reading holds (2026-12-03).
- OD-4. The example before and after is above. The options with their costs are in the questions.
- OD-11. Not used. The clamp is the same on every tier, and no tier is dropped.
- OD-1, OD-2, OD-6, OD-7, OD-8 and OD-10. Checked, and not touched. OD-6: nothing is released, so
  no warning release is owed.

The owner's words of 2026-12-03 (the owner decided "남은 결정은 추천안대로", that is, the
remaining decisions follow the recommendations). The orchestrating session relayed this. Its
recommendation for part B of issue #1941 was "a settled clamp of the run-time index to `[0, n-1]`
on every target and in the oracle, brought as a proposal draft". The record of this proposal is
therefore:

- Decision (owner, 2026-12-03, relayed by the orchestrating session): draft this proposal. The
  direction is approved as a draft to write.
- Not decided: the proposal itself. The owner has not accepted it. Questions 1 to 6 are open.

## Why the compiler cannot do it

Not applicable as a request for an author-facing name, form or code: the proposal adds none. The
author writes nothing new, and the compiler applies the clamp (OD-3). What the compiler cannot do
alone is choose which of the permitted values the language gives to an index past the end. That
choice is a definition (Rule 1.3), and the owner decides it (question 1). The proposal edits Rule
7.1 for that reason. The compiler can do all of the rest, and the proposal asks no language form
of the author.

## What it touches

- `rules: 7.1`. One sentence and three bullets (The text that changes).
- `surface: 49`. One paragraph (The text that changes).
- `exports`, `exports-removed`, `codes`, `examples`, `names`: none. `TS8016` stays a code. No code
  is added, removed or renumbered. No example of `examples/` changes (not searched for an example
  that indexes a vector at run time past the end; `bun run docs:impact` and the golden tests will
  show it).
- Implementation (expected, not written): for placement F, `lowerIndex` in
  `src/compiler/ts/lower/index-select.ts`. For placement C, `case 'index'` of `src/core/oracle.ts`
  and of `src/core/cpu-codegen.ts`, the WGSL writer and the GLSL writer. Not read: the passes that
  read an `index` node (`src/core/fuse-entry.ts`, `src/core/passes/grad-reverse.ts`,
  `src/core/passes/uniformity/`, `src/core/passes/parallel-loop/`). `detect_changes` was not run.
- Tests (expected, not written): a test with `bothTake` of `src/testing/both-halves.ts` for each of
  the vector sizes and of the index types, with the value on both CPU engines
  (`src/core/oracle-backend-parity.test.ts` is the shape); a case in `scripts/compile-gate.ts`; a
  generator of a run-time vector index in `scripts/gpu-differential.ts` (a `grep` of the baseline
  found none, so the gate holds no claim today); `bun run reqs:sync` and
  `python scripts/doorstop-check.py -C` after Rule 7.1 changes.
- Goldens: unmeasured. A golden that holds a run-time vector index changes. The count is the
  first step of the implementation (as decision D7 of 0156 did).

### Draft impact estimate

Known: the two text edits above; the rows of the table above are the evidence. Estimated:
nothing has a basis, so time and cost are unknown, not zero. Unknown:

- the byte cost of the clamp, and whether any bundle needs a rise above its ceiling;
- the number of goldens that change;
- the cost on a device with a clamp (not measured on any device; SwiftShader only);
- whether the optimizer removes the clamp for a counted loop (not measured).

Decisions that the owner takes before acceptance: questions 1 to 6.

### Verification plan (required evidence, not yet applicable as a result)

1. Run `bothTake` for each vector size, each index type and read and store, in `compile()` and in
   the language service (Rule 12.5, Rule 12.7).
2. Run the four oracle engines on the same cases (`f64` and `f32`, interpreter and code generator).
3. Judge the emitted WGSL on Tint, and the emitted GLSL on ANGLE (Rule 13.3), as the compile gate
   does. State the configuration: commit, browser, adapter.
4. Run the measurement of `claude/measure-1941` again, with the clamp, and compare WebGPU,
   WebGL2 and the oracle for index -1, 0, `n - 1`, `n`, `n + 1` and 1000000, read and store.
5. Run the same measurement on a hardware GPU. **Not available here.** It stays an open item. A
   result on SwiftShader does not stand for a hardware GPU. Dawn on D3D and on Metal is not
   available here either.
6. Run `bun scripts/bundle-boundary.ts` and report the bytes of each placement. This is the first
   measurement of the implementation.
7. Run `bun run docs:impact`, `bun run docs:refs`, `bun run reqs:sync` and
   `python scripts/doorstop-check.py -C`. The document audit is separate from the functional checks.

### Independent review record

Does not yet apply. No agent or person that did not write this text has reviewed it. `changes/README.md`
(Independent review) requires one before the owner decides. The record goes here, with each finding
and its answer.

### Approval and plan record

Does not yet apply. Acceptance will require: the owner's decision and the review or merge
reference, the approved revision and scope, the responsibilities and milestones where they are
agreed, and the validation evidence above. No responsibility, schedule or approval is recorded
here.

### Configuration and validation record

Does not yet apply. Delivery will require the accepted revision, the implementing commits and pull
requests, the delivered configuration, and the results of the verification plan with their
configuration. Nothing here is a completed result.

## The questions for the owner

Each item gives the action, the reason, the risk and whether it can be undone. The recommendation
comes first. Each question was checked against OD-1 to OD-12. No option below reverses an entry.

1. **Which principle holds for a run-time vector index past the end: A or B?**
   - Recommendation: **A. Settle the value (the clamp).** It rests on Rule 1.6 and Rule 1.3's
     "one of the permitted answers". The agent does not choose between A and B. This is the
     recommendation the owner approved as a draft on 2026-12-03.
   - Action: accept proposal 0170 with the text above. B instead: record a `noClaim` clause in
     `scripts/gpu-differential.ts` and change nothing in the language.
   - Reason for A: the three values of one program are not a number differing from JavaScript's
     f64 value (OD-5 addition). The two targets differ from each other, and the oracle has no
     value. B's grounds (OD-5 addition, D6, D8) are about the device against the oracle's value.
   - Reason for B: D6 and D8 accepted a device value that is not the oracle's, and the gate
     already carries `noClaim` for such values at no byte cost.
   - Risk of A: it adds work for every run-time vector index that the compiler cannot prove in
     range. Bytes are not measured. The author reads a new sentence. Risk of B: the author relies
     on nothing for such an index, and the editor shows no warning.
   - Undo: A can be changed by a later proposal; an author may rely on the settled value, so it
     is harder to take back. B can be undone by a proposal.

2. **For an index below 0, which component?**
   - Recommendation: **the first (signed clamp to `[0, n - 1]`)**, as the owner's words name it.
   - Action: WebGPU's writer emits an explicit signed clamp. WebGL2 already gives the first
     component at -1 (software value).
   - Reason: it matches the owner's direction, and an `i32` index below 0 is an integer below 0.
   - Risk: WebGPU's own value at -1 is the last component (measured, software). The writer must
     override it. Not chosen: the last component for any out-of-range index (the unsigned view);
     it needs a change in the WebGL2 writer.
   - Undo: a later proposal. For a `u32` index the two choices are equal, since a `u32` is never
     below 0.

3. **For a store past the end, does it land on the nearest component or is it dropped?**
   - Recommendation: **it lands on the nearest component**, as the read does (P1).
   - Action: write the clamp on the target of the store as on the read.
   - Reason: one rule for a read and a store; both measured devices already overwrite the last
     component for an index of n or more.
   - Risk: a kernel function's array (surface §65) and a storage texture (surface §33) drop a
     store past the end. A vector then differs from them: a store changes a component where those
     forms change nothing. A dropped store needs a branch, not a clamp. Not measured for bytes.
   - Undo: a later proposal.

4. **Is the scope the vector only, or also the fixed-size array and the matrix column?**
   - Recommendation: **the vector only in this proposal.**
   - Action: write the sentence for a vector. Open a measurement of an array index and a matrix
     column on both devices, then a proposal that widens the sentence.
   - Reason: only a vector was measured (Rule 13.3). The oracle differs for a matrix column
     (`[]`) and for an array (`undefined`), so both are known to differ at least in the oracle.
   - Risk: until the follow-up, an array and a matrix column keep a value that the oracle does not
     give on the device. A vector and an array then read alike in the front end and differ in the
     value past the end. The text of the surface says so.
   - Undo: yes, by widening.
   - Also open here: the vectors of `bool`, `i32` and `u32` (the same IR index). They are in the
     scope of the sentence and not in the measurement.

5. **Where is the clamp applied: the front end (F) or the core (C)?**
   - Recommendation: **F, the front end** (`lowerIndex`). It is one place, and the oracle, the
     CPU code generator and both writers read its IR. It rests on OD-3, OD-9 and Rule 1.5.
   - Action: wrap the index in `clamp` in `lowerIndex`, and let the optimizer drop it where it
     proves the range.
   - Reason: `settleConstExprs` runs only in the emit, so a core pass does not reach the oracle.
     Placement C is four places.
   - Risk: every core bundle is at its ceiling with 0 bytes of room (`scripts/bundle-ceiling.json`).
     The byte cost of F and of C is unmeasured. A rise above a ceiling waits for the owner. The
     IR holds a `clamp` that the author did not write, so a later pass reads it.
   - Undo: yes. The placement changes no author-facing text.

6. **Does `TS8016` for a constant index stay?**
   - Recommendation: **it stays in this proposal.** One record carries one change, and the owner's
     direction names the run-time index.
   - Action: keep the refusal and its tests. Decide a lift in a separate proposal if the owner
     asks.
   - Reason: proposal 0156 left it out ("the oracle has no value there", row of its table).
     After the clamp the oracle has a value for a run-time index. The reason of 0156 then holds
     for the constant index no longer.
   - Risk and cost against OD-12 and OD-9: TypeScript accepts `v[3]`, and the clamp gives a
     constant index a meaning. OD-12 lets a refusal stand only when a rule refuses it for the
     program's meaning. The refusal is cited today as Tint's refusal (Rule 12.6, surface §49). The
     agent does not decide whether that meets OD-12's test. The same index through a `let`, a
     call or a loop compiles already, so one program is refused or accepted by where its constant
     is written (the same cost that D8 of 0156 recorded). This is a cost of keeping the refusal.
     It is not a reason to change the design.
   - Undo: yes. A lift removes a refusal and a code row, and needs its own proposal.

## What it owes downstream

None of the six repositories was searched. The search is not possible from this session: only
`typeshade/typeshade` is attached. The work below is expected, not found.

- `vscode-typeshade`: the skill and the docs that describe indexing a vector, and any text that
  says a run-time index past the end is undefined. Search: `out of range`, `TS8016`, `v[i]`.
- `typeshade.github.io`: a page that quotes surface §49 or shows a vector index. Search the same
  names.
- `radiance`, `typenn`, `typecv`, `typeaudio`: a shader that indexes a vector at run time may
  have read a value past the end. After the change that read gives the nearest component on every
  target. Search each repository for a vector indexed by a variable.
- `typeplot` is not in `DOWNSTREAM_REPOS` of `scripts/changes.ts`, so the front matter cannot name
  it. Its `CLAUDE.md` says that its shaders are TypeShade callbacks. Whether any of them indexes a
  vector past the end is not known.
- Pins: each pin pull request fails until `compiler-changes.md` records `0170` in the repository
  (`scripts/downstream-impact.ts`).

## Open items

| item                                                      | status       | reason                                                    | next action                                                          |
| --------------------------------------------------------- | ------------ | --------------------------------------------------------- | -------------------------------------------------------------------- |
| Questions 1 to 6                                          | open, owner  | the owner has not decided them                            | the owner decides in the conversation                                |
| Independent review                                        | not done     | `changes/README.md` requires one before the owner decides | give the review to an agent that did not write this text             |
| Hardware GPU values; Dawn on D3D and on Metal             | not run      | no such device in this container                          | run `measure.ts` with `TYPESHADE_GPU_BACKEND=native` on each machine |
| Bytes of F and of C                                       | not measured | no prototype written                                      | prototype, run `bun scripts/bundle-boundary.ts`, report to the owner |
| WGSL text on a run-time index past the end                | not verified | no copy offline                                           | read the specification online and record the sentences               |
| Array index and matrix column on a device                 | not measured | the measurement covered vectors only                      | extend `measure.ts`, then a widening proposal (question 4)           |
| Vectors of `bool`, `i32`, `u32`                           | not measured | the measurement used `f32` vectors                        | add the cases to the measurement                                     |
| Optimizer removal of the clamp for a counted loop         | not measured | no prototype                                              | measure at implementation                                            |
| Goldens that change                                       | not measured | not searched                                              | count as the first step of the implementation                        |
| Passes that read an `index` node                          | not read     | `detect_changes` not run                                  | run `trace_path` and `detect_changes` at implementation              |
| Assignment target path of an index                        | not read     | only `lowerIndex` was read                                | read it before the placement F is accepted                           |
| Six downstream repositories and `typeplot`                | not searched | not attached to this session                              | search each, record in `compiler-changes.md`                         |
| `pack2x16float` of a value no f16 holds (part A of #1941) | out of scope | another decision; it rests on B                           | the owner decides it separately                                      |
