---
id: '0170'
title: A run-time vector index past the end gets one value on every target (side A) or a recorded difference (side B)
status: draft
rules:
  - '7.1'
surface:
  - 49
  - 52
exports: []
exports-removed: []
codes: []
examples: []
names: []
downstream:
  - repo: vscode-typeshade
    what: The skill's and the docs' text on indexing a vector follows the new sentence. The repository was not searched (see What it owes downstream).
  - repo: typeshade.github.io
    what: A page that shows a vector index, or quotes surface §49 or §52, follows the new sentence. The repository was not searched (see What it owes downstream).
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

| Field                         | Record                                                                                                                                                                                                                                                                                                                                                                              |
| ----------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Identity and status           | Proposal 0170, `status: draft`. The front matter is the identity and lifecycle authority. `rules: ['7.1']` and `surface: [49, 52]` are the text that the change edits under side A.                                                                                                                                                                                                 |
| Date and attribution          | 2026-12-03, Asia/Seoul. The date is the date of authorship. An AI agent (Claude, for the owner) drafted it on the instruction of the orchestrating session, and revised it the same day after an independent review. The owner has not accepted it. The owner's words of 2026-12-03 approved writing this proposal for issue #1941 part B (Owner's decisions).                      |
| Applicability / Effectivity   | The index of a vector, read or stored, in `"use typeshade"` source, on the CPU oracle, the CPU code generator, WGSL (WebGPU) and GLSL ES 3.00 (WebGL2). The affected files are listed in What it touches. No release version is assigned (OD-6).                                                                                                                                    |
| Review baseline               | Text revised against `origin/main` at `f2b1eefb`. First draft: `bbfbf65c`. Measurements: base `76da0e44`, branch `claude/measure-1941`, head `18a1c38094ed3aafd575e0320cc182041393e122`, 2026-12-03. Probes: `bbfbf65c` and again `f2b1eefb`, 2026-12-03. `scripts/bundle-budget.json`, `scripts/bundle-ceiling.json` and `docs/owner-decisions.md` did not change between the two. |
| Review and revision authority | Issue #1941 (follow-up F1 of proposal 0156). Pull request #2002 is assigned. Git records revisions. PR review and merge records establish decisions. An independent review was done on revision `0199359b`; its record is in "Independent review record".                                                                                                                           |

Pull request: #2002 (draft).

## What changes

Issue #1941 asks what a run-time index past the end of a vector gives. Today the answer differs on
each side. WebGPU, WebGL2 and the CPU oracle give different values for one program. For index -1,
the two software devices differ from each other.

**The owner has not decided the principle that this change rests on.** Two sources point different
ways (see "The conflict of principles"): side A, one answer on every target (Rule 1.6, Rule 1.3),
and side B, a device value may differ (OD-5 addition of 2026-12-03, 0156 D6 and D8). The owner's
words of 2026-12-03 approved writing this proposal. They did not choose A or B. The proposed texts
of Rule 7.1 and surface §49 and §52 below are written for side A only, so that the owner can read
what A would say. Under side B the proposal changes: it records the difference as a recorded
`noClaim` entry and edits no rule (question 1).

Proposal under side A (not implemented). A run-time index of a vector is read as the nearest valid
index on every target and on the oracle:

1. An index below 0 is 0.
2. An index above `n - 1` is `n - 1`, where `n` is the number of components.
3. A read and a store follow the same rule: a store lands on the component that the read gives. A
   compound write (`r[i] += 1.`, `r[i]++`) clamps the one index that its read and its store share.
4. The compiler may leave the clamp out where it proves the index in range. No result changes
   then, so the proof is the compiler's work and not a decision (OD-3, OD-9).

The scope is the index of a `vec2`, `vec3` or `vec4` in `"use typeshade"` source that the author
wrote, for a vector of any element type (the measurement used `f32`; question 4). These are not in
this proposal:

- A constant index of a vector. The front end refuses it today with `TS8016`. Under side A the
  refusal goes (question 7). Under side B it stays.
- A swizzle. Its components are letters. A letter past the end is refused by the front end today
  (`TS8022`, `.w out of range on vec3`, probe at `bbfbf65c`). No run-time swizzle exists.
- An emulated-double vector (`vec3f64`). A run-time index is refused today with `TS8003` ("A
  vec3f64 is indexed by a constant lane …", probe at `f2b1eefb`), so nothing reaches the clamp.
- The column index of a matrix, and the index of a fixed-size array. Nobody measured them on a
  device (question 4). The facts about what the oracle and the emit do today are in "What an array
  and a matrix do today".
- An index in IR that an author did not write through `lowerIndex` (question 6).
- `pack2x16float` of a value that no f16 holds (part A of the same measurement). Surface §38 was
  corrected on `main` by pull request #2001 (`f2b1eefb`): the claim "correctly rounded" now holds
  for an input in the range of a 16-bit float only. That change records no decision about this
  proposal.
- A `Record` indexed by one of its keys. The front end checks the domain of the index there
  (`lowerIndex`, `src/compiler/ts/lower/index-select.ts`), so the index is never past the end.

### Facts: the measurement

Configuration (fact, 2026-12-03). The command was
`TYPESHADE_CHROMIUM=<headless shell 1243> bun scripts/proto-1941/measure.ts` on the branch
`claude/measure-1941` at `18a1c38094ed3aafd575e0320cc182041393e122`, base `76da0e44`, Bun 1.4.4. The
browser was `HeadlessChrome/158.0.8127.36`, with the software flags of `gateBrowserSettings`. The
independent reviewer ran the same command and every read and store cell reproduced (fact, as the
reviewer reported; not re-run by the drafting session).

- WebGPU: Dawn and Tint over Vulkan on SwiftShader. Adapter vendor `google`, architecture
  `swiftshader`. **The column "WebGPU" is a Dawn/Tint result.** Other WebGPU engines were not run.
- WebGL2: `ANGLE (Google, Vulkan 1.3.0 (SwiftShader Device (Subzero) (0x0000C0DE)), SwiftShader
driver)`, `WebGL 2.0 (OpenGL ES 3.0 Chromium)`.
- **No hardware GPU was run. Dawn on D3D and on Metal was not run.** Every device value below is a
  value of SwiftShader. Do not read any of them as a hardware value.
- **Function-local vectors only.** The program builds the vector as a local (`_i0_v = vec3(…)`),
  and the store case writes a local `var`. A vector in a uniform, a storage buffer, workgroup
  memory or private memory was not measured. WGSL gives those a different set of permitted
  outcomes (see "What the WGSL text says").
- Method: one `@fragment` program for each case returns `vec4u`. One source gives the WGSL
  (`rgba32uint` target) and the GLSL (`RGBA32UI` target). The program reads a vector from a
  uniform (x, y, z, w = 10, 20, 30, 40) and an `i32` index from a second uniform. Raw bits are read
  back. The raw store read-back is a `vec4u`, so the table shows the first n components only.
- Oracle: four engines on `compile().module`: `compileModule` and `compileModuleJs`, each in `f64`
  and in `f32`. They agree in every cell below.
- Both halves: `bothHalves()` of `src/testing/both-halves.ts`.
- The table was copied from the measurement report of 2026-12-03. The oracle cells were read again
  at `bbfbf65c` and at `f2b1eefb` (see "What the oracle gives today").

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

| vec | i       | read: Dawn/Tint / WebGL2 / oracle | store: Dawn/Tint / WebGL2 / oracle                           | agree                   |
| --- | ------- | --------------------------------- | ------------------------------------------------------------ | ----------------------- |
| 2   | 1       | 20 / 20 / 20                      | [10,99] / [10,99] / [10,99]                                  | yes (control)           |
| 2   | 2       | 20 / 20 / undefined               | [10,99] / [10,99] / [10,20,99]                               | no (Dawn/Tint = WebGL2) |
| 2   | 3       | 20 / 20 / undefined               | [10,99] / [10,99] / [10,20,undefined,99]                     | no (Dawn/Tint = WebGL2) |
| 2   | 1000000 | 20 / 20 / undefined               | [10,99] / [10,99] / [10,20,undefined\*,99]                   | no (Dawn/Tint = WebGL2) |
| 2   | -1      | 20 / **10** / undefined           | [10,99] / **[99,20]** / [10,20]                              | no, the devices differ  |
| 3   | 2       | 30 / 30 / 30                      | [10,20,99] / [10,20,99] / [10,20,99]                         | yes (control)           |
| 3   | 3       | 30 / 30 / undefined               | [10,20,99] / [10,20,99] / [10,20,30,99]                      | no (Dawn/Tint = WebGL2) |
| 3   | 4       | 30 / 30 / undefined               | [10,20,99] / [10,20,99] / [10,20,30,undefined,99]            | no (Dawn/Tint = WebGL2) |
| 3   | 1000000 | 30 / 30 / undefined               | [10,20,99] / [10,20,99] / [10,20,30,undefined\*,99]          | no (Dawn/Tint = WebGL2) |
| 3   | -1      | 30 / **10** / undefined           | [10,20,99] / **[99,20,30]** / [10,20,30]                     | no, the devices differ  |
| 4   | 3       | 40 / 40 / 40                      | [10,20,30,99] / [10,20,30,99] / [10,20,30,99]                | yes (control)           |
| 4   | 4       | 40 / 40 / undefined               | [10,20,30,99] / [10,20,30,99] / [10,20,30,40,99]             | no (Dawn/Tint = WebGL2) |
| 4   | 5       | 40 / 40 / undefined               | [10,20,30,99] / [10,20,30,99] / [10,20,30,40,undefined,99]   | no (Dawn/Tint = WebGL2) |
| 4   | 1000000 | 40 / 40 / undefined               | [10,20,30,99] / [10,20,30,99] / [10,20,30,40,undefined\*,99] | no (Dawn/Tint = WebGL2) |
| 4   | -1      | 40 / **10** / undefined           | [10,20,30,99] / **[99,20,30,40]** / [10,20,30,40]            | no, the devices differ  |

Reading of the table (fact):

- An index of n or more: Dawn/Tint and WebGL2 read the last component. A store overwrites the last
  component. The two software devices agree.
- Index -1: Dawn/Tint gives the last component, and its store goes to the last component. WebGL2
  gives the first component, and its store goes to the first component. The two devices differ on
  one program.
- The oracle gives `undefined` for every read past the end. For a store at n or more it grows the
  JavaScript array. For a store at -1 it leaves the vector unchanged. The oracle has no vector
  value there.
- Inference, not verified: Dawn/Tint's values fit an unsigned clamp (the index is read as `u32` and
  clamped to `n - 1`). WebGL2's values fit a signed clamp to `[0, n - 1]`. Tint or Dawn may apply
  a robustness transform, so the value at -1 may be a property of that transform and not of the
  device. ANGLE may emulate the access. Nobody read the code that Tint or ANGLE generated.

### What the oracle gives today (fact)

Probe at `bbfbf65c` and again at `f2b1eefb`, 2026-12-03, a scratch script that calls `compile().eval` and is not committed.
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

Probe at `bbfbf65c`, repeated at `f2b1eefb` with the same results (the rows `v[3]`, `const`, `let`, helper, loop, array and matrix, and the oracle values of `pick`). In every row `compile()` and the language service gave the same text.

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

| reading | Dawn/Tint (SwiftShader) | WebGL2 (SwiftShader) | oracle      | what the author may rely on       |
| ------- | ----------------------- | -------------------- | ----------- | --------------------------------- |
| today   | 30                      | 10                   | `undefined` | nothing; the program has 3 values |
| A       | 10                      | 10                   | 10          | one value on every target         |
| B       | 30                      | 10                   | `undefined` | nothing, and the gate says so     |

Under A the value after the change is the signed clamp (question 2). Under B the table keeps the
"today" row and adds a `noClaim` clause to `scripts/gpu-differential.ts` (0 bundle bytes).

**The owner has not decided between A and B.** The proposed texts below are written for A so that
the owner can read what A would say. They are not a recommendation of A.

A note on B's grounds (fact, from the measurement report). OD-5's addition speaks of a number's
value on the device against JavaScript's f64 value. It does not speak of WebGPU against WebGL2.
Index -1 is a difference of the second kind. The oracle's value here is `undefined`. An `f32` has
no `undefined`, so the oracle's cell is no value to differ from. The agent draws no conclusion from
this about which reading holds.

### What the WGSL text says (fact)

Source: `https://gpuweb.github.io/gpuweb/wgsl/`, the editor's draft, fetched by the drafting session
on 2026-12-03 (the independent reviewer read the same sections the same day). The draft can change
after that date. Section numbers are those of the fetched text.

- §8.5.1.1, Vector Single Component Selection, `e[i]` with `e: vecN<T>` and `i: i32 or u32`: "If i
  is outside the range [0,N-1]: It is a shader-creation error if i is a const-expression. It is a
  pipeline-creation error if i is an override-expression. Otherwise an indeterminate value for T
  may be returned."
- §8.5.1.3, Component Reference from Vector Memory View: for `r[i]` with `r` a reference to a
  vector, "If i is outside the range [0,N-1]: … Otherwise, the expression evaluates to an invalid
  memory reference."
- §6.5.7, Out-of-Bounds Access: an access through an invalid memory reference "is a program
  defect". "Executing an out-of-bounds access generates a dynamic error." The listed outcomes
  "include, but are not limited to":
  - Trap: "The shader invocation immediately terminates, and shader stage outputs are set to zero
    values."
  - Invalid load: a value from any location of the bound buffer (uniform or storage variable) or of
    the originating variable, the zero value, or for a vector the value (0, 0, 0, x).
  - Invalid store: a store to any location of the bound buffer (storage variable) or of the
    originating variable, or "not be executed".

What this gives for the design (inference from the quoted text):

- For a read, any value of `T` is permitted, so a component chosen by a clamp is a permitted value
  (Rule 1.3, "one of the permitted answers").
- For a store, a store to a location of the originating variable, and a store that is not
  executed, are both permitted. A store to the nearest component is a store to a location of the
  originating variable.
- The text does not say that an implementation clamps the index. The earlier text of this draft
  said so from memory, and that was wrong.
- A trap is permitted. Today a program with an index past the end may trap on a conforming
  implementation: the invocation ends and its outputs are zero. A store to a storage-buffer vector
  may write another location of the bound buffer. This is a risk of the current behaviour, and it
  bears on side A: a clamp removes it. (Fact: the text permits it. Not measured: whether any
  device does it. The measured software devices did not trap.)
- The text above is about WGSL. GLSL ES 3.00 was not read. From memory, not verified: GLSL ES
  3.00 has `clamp` for integer scalars and vectors, and its value for a vector index past the end
  is undefined.

### What the front end builds for an index (fact)

Read at `f2b1eefb`.

- An assignment target is not a separate path. `src/compiler/ts/lower/statement/lvalue.ts` calls
  `scope.lower.expression(node, …)` on the whole `v[i]` target (line 76), which reaches
  `lowerIndex`. Line 77 then requires `idx.op === 'index'`. A clamp of the index inside that node
  keeps the node an `index`.
- Surface §9 says that a non-constant index of an assignment target is read once. A compound write
  therefore shares one index between its read and its store.
- Other creators of `{ op: 'index' }` do not pass through `lowerIndex`:
  `src/core/ir/node.ts:621` (`Node.at`, the public JavaScript DSL; its first overload is
  `at<T>(idx, elem)` with no restriction to arrays; read as a signature, not run),
  `src/core/fuse-entry.ts:680`, `src/core/passes/kernel-lower.ts:580` and `:606`, and
  `src/core/passes/kernel-lower/lookup-search.ts:37`. The last three build indices of arrays that
  the pass has proved or counted. They were not read further.
- Other readers of an `index` node besides the oracle, the CPU code generator and the two writers:
  `src/core/debug/interp.ts` (lines 270, 361 and 432) and
  `src/core/backends/glsl-legalize.ts` (line 155 and following).

## Why

Facts: see the measurement above. The two software devices differ at index -1, and the oracle has
no value past the end. WGSL permits any value for the read and several outcomes for the store,
a trap included.

Proposal under side A. A settled clamp to `[0, n - 1]` on every target and in the oracle follows
Rule 1.6 and Rule 1.3's "one of the permitted answers". Rule 11.27 settled `smoothstep` with equal
edges in the same way. Textures settle a load outside the texture to the nearest texel (surface
§33), which is the same shape.

Inference. A signed clamp makes -1 give component 0. WebGL2 already does that, and Dawn/Tint does
not. So at least one writer must change. An unsigned reading (any out-of-range index gives the last
component) is the other settled value. Dawn/Tint already gives it at -1, and WebGL2 does not.
Either choice needs a change in one writer. This text writes the signed clamp (question 2).

Alternatives under side A:

- A store that is dropped when the index is past the end. See question 3.
- The unsigned view for an index below 0. See question 2.

Under side B nothing in the language changes. A `noClaim` clause states that no claim is made for
such an index (question 1). A refusal of every run-time index that the compiler cannot prove in
range is not an alternative: OD-12 excludes it, since TypeScript accepts `v[i]`.

## Proposal: the design (written for side A)

### P1. The value

For a vector `v` of `n` components and an index `i` of type `i32` or `u32` that is not a constant
of the program:

- Read: `v[i]` is `v[clamp(i, 0, n - 1)]` for `i32`, and `v[min(i, n - 1)]` for `u32`. A `u32`
  index needs no lower clamp. This is a consequence, not a decision.
- Store: `v[i] = x` is `v[clamp(i, 0, n - 1)] = x`.
- Compound write: one clamp of the shared index.
- The compiler may leave the clamp out where it proves the index in range. The result does not
  change.

### P2. Where the clamp is applied (question 5)

Facts that the placement rests on, read at `f2b1eefb`:

- The oracle, the CPU code generator and both writers read the IR of `compile().module`. The
  measurement report ran the four oracle engines on it.
- `settleConstExprs` runs in the emit (`src/core/emit.ts`, lines 489 and 553, and
  `src/core/backends/wgsl.ts`, line 222). The reviewer found no use of it in the oracle or in
  `cpu-codegen`. A pass of that kind does not reach the oracle.
- `smoothstep` with equal edges was settled in two places: the helper of the writers
  (`src/core/backends/smoothstep-helper.ts`) and the oracle's builtin table
  (`src/core/cpu-runtime/builtin-tables.ts`), as Rule 11.27 records.

Placement options (proposal; question 5):

- **F. The front end.** `lowerIndex` wraps the index of a vector in a `clamp` call of the IR. For
  author-written `"use typeshade"` source, the oracle, the CPU code generator, both writers, the
  debug interpreter and `glsl-legalize` then need no change. One place. It does **not** reach an
  `index` that another creator builds: `Node.at`, `fuse-entry.ts`, `kernel-lower.ts` and
  `lookup-search.ts` (question 6). The IR holds a `clamp` that the author did not write, so a later
  pass reads it. The optimizer must drop the clamp where it proves the range. Whether it does
  today is not measured.
- **C. The core.** The oracle (`case 'index'`), the CPU code generator (`case 'index'`), the WGSL
  writer and the GLSL writer each apply the clamp. Four places, as for `smoothstep`. The debug
  interpreter (`src/core/debug/interp.ts`) and `glsl-legalize.ts` also read an `index` node and
  must agree, so the places are at least six. The IR keeps the bare index, so every creator,
  `Node.at` included, gets the clamp. Each place can be pinned by its own test.

Entries each rests on: both keep the work with the compiler (OD-3) and let the emitted code differ
from the source (OD-9, Rule 1.5). Neither adds a name or a form for the author. Neither is
measured for bytes.

### P3. What stays the same

- The type rules of an index: `i32` or `u32` (`Index must be i32 or u32.`, `TS8003`).
- The editor. The ambient library admits the index (surface §49 row `v[0]` and `v[i]` on a `vec4`:
  "clean"). A run-time index past the end draws no diagnostic in the editor today and none after.
  Both halves stay equal (Rule 12.7).
- `TS8016` for a constant index of a matrix and of an array.

## Example before and after (OD-4)

The author's source is the one above, with `k.x = -1`, `u = (10, 20, 30, …)`.

Before (fact, `bbfbf65c`; `compile()` and the editor give no diagnostic). The WGSL is
`let c = v[k.x];` and the GLSL is `float c = v[k._value_1.x];`. Values: Dawn/Tint 30, WebGL2 10,
oracle `undefined`. With `k.x = 5`: Dawn/Tint 30, WebGL2 30, oracle `undefined`.

After, under side A (proposal; the written form of the clamp belongs to the implementation, OD-9).
The emit reads, for example, `let c = v[clamp(k.x, 0, 2)];` in WGSL and
`float c = v[clamp(k._value_1.x, 0, 2)];` in GLSL. Values (a design target, not a measurement): 10
on all three for `k.x = -1`, and 30 on all three for `k.x = 5`. An author-written
`v[clamp(i, 0, 2)]` compiles in both halves and the oracle gives 10 for i = -1 and 0, and 30 for
i = 3 and 5 (reviewer's probe); that shows the written form is valid, not the device value.

Under side B: the program and the values are the "today" row. Only the gate's record changes.

A store, with `r[i] = 99.` on `v = (10, 20, 30)` (fact for before, target for after under A):

| i   | before: Dawn/Tint / WebGL2 / oracle     | after, side A (target): all three |
| --- | --------------------------------------- | --------------------------------- |
| -1  | [10,20,99] / [99,20,30] / [10,20,30]    | [99,20,30]                        |
| 3   | [10,20,99] / [10,20,99] / [10,20,30,99] | [10,20,99]                        |

## The text that changes (written for side A only)

### Rule 7.1 (proposed text, append)

Before (the first paragraph, verbatim):

> **Rule 7.1.** An operator, a swizzle, an index, and a call must mean what WGSL's typing table
> gives them. A swizzle of distinct components on the left of `=` or `op=` takes the type and the
> operator overloads of the same swizzle read (change 0106). TypeScript's `==` and `!=` are
> accepted as aliases of the typed shader comparisons `===` and `!==`; no JavaScript coercion is
> emitted.

After (one sentence appended to the end of the paragraph):

> … no JavaScript coercion is emitted. An index of a vector that an author writes in a
> `"use typeshade"` file must give the same component on every target and on the oracle: an index
> below 0 reads component 0, an index above `n - 1` reads component `n - 1`, and a store lands on
> the component that the read gives.

Notes on the text:

- It is limited to author-written source. It does not cover IR that `Node.at` or a pass builds,
  under placement F (question 6).
- Under side A with question 7 decided "goes", "an index of a vector" includes a constant index.
  Under question 7 decided "stays", the sentence reads "a run-time index".

Append to the bullets of Rule 7.1 (the existing Rationale, Derives from and Enforced by bullets
stay):

- Rationale: "A run-time index past the end of a vector gave the last component on Dawn/Tint, the
  first or the last on WebGL2 and no value on the oracle (change 0170, issue #1941); Rule 1.6, and
  Rule 1.3's one of the permitted answers (WGSL §8.5.1.1)."
- Derives from: `changes/0170-run-time-vector-index-past-the-end.md`; #1941.
- Enforced by: the symbol that the implementation adds, and its tests. The names are the
  implementation's and are not invented here.

The wording holds for a vector only (question 4). If the owner widens the scope, the sentence names
the array and the matrix column.

### Surface §52 (proposed text) and §49

Why §52. §52 is "Operators, switch and statements: what WGSL spells, and what it does not". It
holds value rules of operators (a shift amount, a division). The new paragraph states a value. §49
("The editor and the compiler agree") is about agreement between the two halves. It holds the
table of `TS8016` that question 7 may change, so §49 stays in `surface` for that row only.

Before: no sentence of the surface says what a run-time index past the end gives (search of "past
the end", "out of range" and "run-time index" in `docs/use-typeshade-surface.md`).

After (§52, a new paragraph):

> **An index of a vector past the end.** An index of a vector that is not a constant of the
> program is read as the nearest valid component: 0 for an index below 0 and the last for an index
> above it. The same holds on WebGPU, WebGL2 and the CPU, and a store goes to that component. A
> compound write clamps its one index. The index of an array and the column index of a matrix are
> not settled by this paragraph: their value past the end is undefined and may differ between
> targets (change 0170).

§49, under side A with question 7 decided "goes": the row "`m[4]` on a `mat4`, `v[4]` on a `vec4`"
(`TS8016`, "Index 4 is out of range for length 4.") loses its `v[4]` half. The row keeps
`m[4]`. Under "stays", §49 does not change.

### Other text that the change can make false (proposal; `bun run docs:impact` decides)

The list below was not produced by the tool for this draft. It is the draft's reading.

- `docs/use-typeshade-surface.md` "A vector and an `f32` matrix take any integer index, a runtime
  one included, as WGSL indexes them": it stays true.
- `src/compiler/ts/index-bound.test.ts`: the test "leaves runtime xs[i] as a plain index (UB on the
  GPU)" is about an array. It stays if the scope is the vector only. The tests of a constant
  vector index (`rejects v[3] on vec3`, and the cases of `src/compiler/ts/const-bind-refusals.test.ts`)
  change under "goes".
- `docs/use-typeshade-surface.md` §33 and §65 state the settled values of a texture and of a kernel
  function's array. They stay.

## Owner's decisions

This proposal rests on these entries of `docs/owner-decisions.md`, checked one by one. It reverses
none. Under both sides the design keeps every entry.

- OD-3. The clamp is the compiler's work. The author writes no new name, form or rule. P1 and P2.
- OD-9. The emitted code need not look like the source, and the compiler may add or remove the
  clamp. P1 and P2. A form is refused only when it is not implemented yet or no compilation can
  give it its meaning. Under side A a compilation gives a constant index its meaning (question 7).
- OD-12. A form that TypeScript accepts is not refused for the compiler's convenience. TypeScript
  accepts `v[3]`. The refusal `TS8016` of a constant vector index is cited today as Tint's refusal
  (Rule 12.6, surface §49). OD-12 says "the target language has no such thing" is not a reason by
  itself. Question 7 is about this.
- Proposal 0156 decision D8 (owner, 2026-12-02, relayed by the orchestrating session): the front
  end no longer refuses a constant call outside a builtin's domain, and the program gets its
  run-time value. Its recorded cost: one program is refused or accepted by where its constants
  are written. The refusal `TS8016` stays in 0156's table with the reason "the oracle has no value
  there" (0156, "The refusals that stay"). Decision D6: F1 (this issue) is "an issue of its own".
- OD-5, the sentence "A program never runs with a meaning JavaScript would not give it", and the
  addition of 2026-12-03 that reads it as a sentence about how an object is passed. JavaScript
  gives `undefined` for `v[5]`, and the clamp gives `v[2]`. Under the narrow reading the owner
  recorded, the sentence is about an object, so the clamp reverses nothing. `docs/owner-decisions.md`
  on `main` at `f2b1eefb` holds the addition. A reader who takes the broad reading would find the
  clamp against the sentence.
- OD-4. The example before and after is above. The options with their costs are in the questions.
- OD-11. Not used. The clamp is the same on every tier, and no tier is dropped.
- OD-1, OD-2, OD-6, OD-7, OD-8 and OD-10. Checked, and not touched. OD-6: nothing is released, so
  no warning release is owed.

The owner's words of 2026-12-03, relayed by the orchestrating session (the drafting session did
not hear them and cannot verify them): "남은 결정은 추천안대로" (the remaining decisions follow
the recommendations). The recommendation was to bring part B as a proposal draft with a settled
clamp of the run-time index to `[0, n-1]` on every target and in the oracle. The record:

- Decision (owner, 2026-12-03, relayed): write this proposal for issue #1941 part B.
- Not decided: side A or side B. The measurement report's own note says the orchestrator chose
  neither. The owner's words do not choose a side, and this text does not read them as one.
- Not decided: the proposal itself, and questions 1 to 7.

## Why the compiler cannot do it

Not applicable as a request for an author-facing name, form or code: the proposal adds none. The
author writes nothing new, and the compiler applies the clamp (OD-3). What the compiler cannot do
alone is choose which of the permitted values the language gives to an index past the end, or
whether the language gives one at all. That choice is a definition (Rule 1.3), and the owner decides
it (question 1). Under side A the proposal edits Rule 7.1 for that reason. Under side B it edits no
rule.

## What it touches

Under side A:

- `rules: 7.1`. One sentence and three bullets (The text that changes).
- `surface: 49, 52`. One paragraph in §52. One row of §49 under question 7 "goes".
- `exports`, `exports-removed`, `codes`, `examples`, `names`: none. `TS8016` stays a code, since a
  constant index of a matrix and of an array keeps it. No code is added, removed or renumbered. No
  example of `examples/` changes (not searched for an example that indexes a vector at run time
  past the end; `bun run docs:impact` and the golden tests will show it).
- Implementation (expected, not written): for placement F, `lowerIndex` in
  `src/compiler/ts/lower/index-select.ts`, and under question 7 "goes" the constant-index check in
  the same file and `foldIndexConst` in `src/compiler/ts/index-bound.ts`. For placement C,
  `case 'index'` of `src/core/oracle.ts`, `src/core/cpu-codegen.ts`, `src/core/debug/interp.ts`,
  `src/core/backends/glsl-legalize.ts`, the WGSL writer and the GLSL writer. Not read: the passes
  that read an `index` node (`src/core/passes/grad-reverse.ts`, `src/core/passes/uniformity/`,
  `src/core/passes/parallel-loop/`). `detect_changes` was not run.
- Tests (expected, not written): a test with `bothTake` of `src/testing/both-halves.ts` for each of
  the vector sizes and of the index types, with the value on both CPU engines
  (`src/core/oracle-backend-parity.test.ts` is the shape); a compound write; a case in
  `scripts/compile-gate.ts`; a generator of a run-time vector index in `scripts/gpu-differential.ts`
  (a `grep` of the baseline found none, so the gate holds no claim today); `bun run reqs:sync` and
  `python scripts/doorstop-check.py -C` after Rule 7.1 changes.
- Goldens: unmeasured. A golden that holds a run-time vector index changes. The count is the
  first step of the implementation (as decision D7 of 0156 did).

Under side B: a `noClaim` clause in `scripts/gpu-differential.ts` (a script, 0 bundle bytes), and
a sentence in the determinism paragraph of surface §38 beside the one that pull request #2001
changed. No rule changes. The proposal would then be rewritten as a recorded difference, and its
`rules` and `surface` front matter would change with it.

### Draft impact estimate

Known: the text edits above; the rows of the table above are the evidence. Estimated: nothing has
a basis, so time and cost are unknown, not zero. Unknown:

- the byte cost of the clamp, and whether any bundle needs a rise above its ceiling;
- the number of goldens that change;
- the cost of a clamp on a device (not measured on any device; SwiftShader only);
- whether the optimizer removes the clamp for a counted loop (not measured).

Decisions that the owner takes before acceptance: questions 1 to 7.

### Verification plan (required evidence, not yet applicable as a result)

1. Run `bothTake` for each vector size, each index type and read and store, in `compile()` and in
   the language service (Rule 12.5, Rule 12.7).
2. Run the four oracle engines on the same cases (`f64` and `f32`, interpreter and code generator).
3. Judge the emitted WGSL on Tint, and the emitted GLSL on ANGLE (Rule 13.3), as the compile gate
   does. State the configuration: commit, browser, adapter.
4. Run the measurement of `claude/measure-1941` again, with the clamp, and compare Dawn/Tint,
   WebGL2 and the oracle for index -1, 0, `n - 1`, `n`, `n + 1` and 1000000, read and store.
5. Add a vector in a uniform, a storage buffer, workgroup memory and private memory to that
   measurement. The first measurement used function-local vectors only.
6. Run the same measurement on a hardware GPU and on another WebGPU engine. **Not available
   here.** It stays an open item. A result on SwiftShader does not stand for a hardware GPU. Dawn
   on D3D and on Metal is not available here either.
7. Run `bun scripts/bundle-boundary.ts` and report the bytes of each placement. This is the first
   measurement of the implementation.
8. Run `bun run docs:impact`, `bun run docs:refs`, `bun run reqs:sync` and
   `python scripts/doorstop-check.py -C`. The document audit is separate from the functional checks.

### Independent review record

Reviewer: an agent that did not write this text (the review was ordered by the orchestrating
session). Date: 2026-12-03. Revision reviewed: `0199359b`. Verdict of the reviewer: needs changes.
The reviewer re-ran the measurement, and every read and store cell reproduced.

| Finding | Subject                                                                 | Answer                                                                                                                 |
| ------- | ----------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------- |
| F1      | side A assumed throughout, while question 1 says the agent chooses none | fixed: neutral title, no recommendation in question 1, the texts marked as written for side A                          |
| F2      | "keep `TS8016`" recommended against OD-9, OD-12 and 0156 D8             | fixed: question 7 puts "goes" first under A; D8 cited                                                                  |
| F3      | the WGSL assumption was wrong in its specifics                          | fixed: sentences quoted with sections, URL and date; the trap risk added                                               |
| F4      | placement F does not reach every creator of `index`                     | fixed: the creators and readers listed; the rule limited to author-written source; the lvalue closed; question 6 added |
| F5      | the measurement is function-local vectors only                          | fixed: stated, and added to the open items and the verification plan                                                   |
| F6      | the "WebGPU" cell is a Dawn/Tint cell                                   | fixed: cells renamed; the robustness inference labelled                                                                |
| F7      | "the text of the surface says so" was untrue                            | fixed: the proposed §52 paragraph says arrays and matrix columns are not settled                                       |
| F8      | compound writes, `u32`, proof, `vec64`                                  | fixed: compound write stated; `u32` and the proof stated as consequences; `vec64` out of scope                         |
| F9      | "cannot fold" ties the surface to the compiler's power                  | fixed: "not a constant of the program"                                                                                 |
| F10     | §49 may be the wrong home                                               | fixed: §52 holds the new paragraph; §49 stays for the `TS8016` row only, with the reason                               |
| F11     | "every core bundle" overstated                                          | fixed: "the `bytes` of `runtime`, `emit` and `fuse`"                                                                   |
| F12     | an option listed that is not a question                                 | fixed: removed; OD-12 excludes it                                                                                      |
| F13     | template, STE, baseline                                                 | fixed: "append" stated; baseline updated to `f2b1eefb`; long sentences shortened where found                           |

This is the record of the review of the first revision. A review of this revision has not been done.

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
comes first, except in question 1, which has none. Each question was checked against OD-1 to
OD-12. No option below reverses an entry. Questions 2 to 7 hold under side A. Under side B only
question 1 and question 7's second branch remain.

1. **Which principle holds for a run-time vector index past the end: A or B?** No recommendation
   of the agent. `CLAUDE.md` ("The language design rules are normative") asks the agent not to
   choose, and the owner has not decided.
   - Side A: Rule 1.6 and Rule 1.3. One answer on every target. The change is the clamp, and
     Rule 7.1 changes.
   - Side B: the OD-5 addition of 2026-12-03, 0156 D6 and D8, and the `noClaim` of
     `scripts/gpu-differential.ts`. The language accepts the index and the device gives what it
     gives. No rule changes.
   - What each does to the example: see "The conflict of principles" (today, A and B on one
     program).
   - What the facts say, without a conclusion: OD-5's addition speaks of a number's value on the
     device against JavaScript's f64 value, not of one target against another. The oracle's
     `undefined` is no `f32` value. WGSL permits any `T` for the read (§8.5.1.1) and a trap
     (§6.5.7).
   - Risk of A: work for every run-time vector index that the compiler cannot prove in range;
     bytes unmeasured; a new sentence for the author. Risk of B: the author relies on nothing for
     such an index, and the editor shows no warning; the program may trap on a conforming
     implementation.
   - Undo: A can be changed by a later proposal. An author may rely on the settled value, so it
     is harder to take back. B can be undone by a proposal.

2. **Under A: for an index below 0, which component?** Recommendation: **the first (signed clamp
   to `[0, n - 1]`).**
   - Action: the WGSL writer emits an explicit signed clamp. WebGL2 already gives the first
     component at -1 (software value).
   - Reason: an `i32` index below 0 is an integer below 0.
   - Risk: Dawn/Tint's own value at -1 is the last component (measured, software). The writer
     overrides it. Not chosen: the last component for any out-of-range index; it needs a change in
     the WebGL2 writer.
   - Undo: a later proposal. For a `u32` index the two choices are equal.

3. **Under A: does a store past the end land on the nearest component or is it dropped?**
   Recommendation: **it lands on the nearest component**, as the read does.
   - Action: the clamp on the target of the store, as on the read.
   - Reason: one rule for a read and a store. Both measured devices already overwrite the last
     component for an index of n or more. WGSL permits both outcomes (§6.5.7).
   - Risk: a kernel function's array (surface §65) and a storage texture (surface §33) drop a
     store past the end. A vector then differs from them. A dropped store needs a branch, not a
     clamp. Not measured for bytes.
   - Undo: a later proposal.

4. **Under A: is the scope the vector only, or also the fixed-size array and the matrix column?**
   Recommendation: **the vector only in this proposal.**
   - Action: write the sentence for a vector. The proposed §52 paragraph says that an array and a
     matrix column are not settled. Open a measurement of both on both devices, then a proposal
     that widens the sentence.
   - Reason: only a vector was measured (Rule 13.3). The oracle differs for a matrix column (`[]`)
     and for an array (`undefined`).
   - Risk: until the follow-up, an array and a matrix column keep a value past the end that
     differs between targets. A vector and an array read alike in the front end and differ in that
     value. Vectors of `bool`, `i32` and `u32`, and vectors in uniform, storage, workgroup and
     private memory, are in the sentence and not in the measurement.
   - Undo: yes, by widening.

5. **Under A: where is the clamp applied: the front end (F) or the core (C)?** Recommendation:
   **F, the front end** (`lowerIndex`). It is one place for author-written source. It rests on
   OD-3, OD-9 and Rule 1.5.
   - Action: wrap the index in `clamp` in `lowerIndex`, and let the optimizer drop it where it
     proves the range.
   - Reason: `settleConstExprs` runs only in the emit, so a core pass does not reach the oracle.
     C is at least six places.
   - Risk: the `bytes` of `typeshade/runtime`, `typeshade/emit` and `typeshade/fuse` are at their
     ceilings in `scripts/bundle-ceiling.json` with 0 bytes of room. The byte cost of F and of C is
     unmeasured. A rise above a ceiling waits for the owner. F does not reach `Node.at` and the
     pass-built indices (question 6).
   - Undo: yes. The placement changes no author-facing text.

6. **Under A: does the clamp reach an `index` that does not come from author-written source
   (`Node.at`, `fuse-entry.ts`, `kernel-lower.ts`, `lookup-search.ts`)?** Recommendation: **not in
   this proposal.** Rule 7.1's sentence is limited to `"use typeshade"` source.
   - Action: place the clamp in the front end and say so in the rule.
   - Reason: the pass-built indices are indices of arrays that the pass has proved or counted. The
     measurement covers author-written source only.
   - Risk: the public JavaScript DSL `Node.at` takes a vector base (read as a signature, not run).
     A program built with it keeps the bare index and the three values. The owner may want the
     clamp there too, which is placement C or a core step added to F.
   - Undo: yes.

7. **Does `TS8016` for a constant vector index go, or stay?**
   - Under A, recommendation: **it goes** (the constant index is bound and clamped as the helper
     form is). It rests on OD-9 (a compilation can give `v[3]` its meaning once the clamp is
     settled), OD-12 (TypeScript accepts `v[3]`) and 0156 D8 (the same kind of refusal went).
   - Action under A: remove the constant-index check for a vector in `lowerIndex` and
     `foldIndexConst`. `TS8016` stays for a matrix and an array.
   - Reason: 0156 kept `TS8016` only because "the oracle has no value there". After the clamp the
     oracle has a value.
   - Cost under A (as D8 recorded it): a typo `v[3]` on a `vec3` compiles with no word and reads
     `v.z`. The tests and the §49 row of a constant vector index change.
   - Under B, recommendation: **it stays**, for the reason 0156 gives. The oracle still has no
     value there.
   - Risk: under A the author loses a refusal that caught a mistake. Under B one program is
     refused or accepted by where its constant is written (D8's cost).
   - Undo: yes. A refusal can come back by a proposal.

## What it owes downstream

The coordinator's repositories `typenn`, `typecv`, `typeaudio` and `typeplot` were present in the
session that revised this text and were searched with a heuristic. The other repositories were not
attached.

- Search (fact, 2026-12-03): the `"use typeshade"` files of `typenn` (10 files, `794aa46`), `typecv`
  (5, `3df1921`), `typeaudio` (40, `714ecbf`) and `typeplot` (16, `e8a0eb9`). A script listed a name
  that a file declares as `vec2`, `vec3`, `vec4` or a typed variant, and each place where that name
  is indexed. Result: one place, `typeplot/shaders/plot.shade.ts:1197`, `packed[lane]` on a
  `vec4u` inside `for(let lane=0;lane<4;lane++)`. The index is in range. The other indexed names
  are arrays. The heuristic does not find a vector that a function returns or that a parameter
  carries without a declared vector type, so it can miss a case. Nothing was found that would change
  value. Not a complete search.
- `vscode-typeshade`: the skill and the docs that describe indexing a vector, and any text that
  says a run-time index past the end is undefined. Not attached; not searched. Search:
  `out of range`, `TS8016`, `v[i]`.
- `typeshade.github.io`: a page that quotes surface §49 or §52 or shows a vector index. Not
  attached; not searched.
- `radiance`: not attached; not searched.
- `typeplot` is not in `DOWNSTREAM_REPOS` of `scripts/changes.ts`, so the front matter cannot name
  it.
- Pins: each pin pull request fails until `compiler-changes.md` records `0170` in the repository
  (`scripts/downstream-impact.ts`).

## Open items

| item                                                                | status         | reason                                                  | next action                                                          |
| ------------------------------------------------------------------- | -------------- | ------------------------------------------------------- | -------------------------------------------------------------------- |
| Question 1 (side A or B)                                            | open, owner    | the owner has not decided                               | the owner decides in the conversation; show the A/B comparison again |
| Questions 2 to 7                                                    | open, owner    | they hold under A                                       | the owner decides after question 1                                   |
| Review of this revision                                             | not done       | the review of `0199359b` is answered; this text changed | review again before the owner decides                                |
| Hardware GPU values; Dawn on D3D and on Metal; other WebGPU engines | not run        | no such device in this container                        | run `measure.ts` with `TYPESHADE_GPU_BACKEND=native` on each machine |
| Vectors in uniform, storage, workgroup, private memory              | not measured   | the measurement used function-local vectors             | extend `measure.ts`                                                  |
| Cause of the value at -1 (robustness transform or device)           | not verified   | nobody read the code that Tint or ANGLE generated       | read Tint's output for the case                                      |
| Bytes of F and of C                                                 | not measured   | no prototype written                                    | prototype, run `bun scripts/bundle-boundary.ts`, report to the owner |
| WGSL text may change after 2026-12-03                               | recorded       | the source is an editor's draft                         | read it again at acceptance                                          |
| GLSL ES 3.00 statement                                              | not verified   | the specification was not read                          | read GLSL ES 3.00 §8.3 and the index rules                           |
| Array index and matrix column on a device                           | not measured   | the measurement covered vectors only                    | extend `measure.ts`, then a widening proposal (question 4)           |
| Vectors of `bool`, `i32`, `u32`                                     | not measured   | the measurement used `f32` vectors                      | add the cases to the measurement                                     |
| `Node.at` on a vector base                                          | not run        | read as a signature only                                | run it, then question 6                                              |
| Optimizer removal of the clamp for a counted loop                   | not measured   | no prototype                                            | measure at implementation                                            |
| Goldens that change                                                 | not measured   | not searched                                            | count as the first step of the implementation                        |
| Passes that read an `index` node (grad, uniformity, parallel-loop)  | not read       | `detect_changes` not run                                | run `trace_path` and `detect_changes` at implementation              |
| `vscode-typeshade`, `typeshade.github.io`, `radiance`               | not searched   | not attached to the session                             | search each, record in `compiler-changes.md`                         |
| The four library repositories                                       | heuristic only | the search does not see untyped vectors                 | a person who knows each repository confirms                          |
