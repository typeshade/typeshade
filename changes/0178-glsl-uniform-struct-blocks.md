---
id: '0178'
title: Two uniform bindings of one struct compile for WebGL2, and reflect() names the GLSL block of each uniform binding
status: implemented
rules:
  - '3.4'
  - '11.10'
surface:
  - 62
  - 69
exports:
  - BindEntry
exports-removed: []
codes: []
examples: []
names: []
downstream:
  - repo: typeshade.github.io
    what: The API reference page of `BindEntry` (the new `glslBlock`, the corrected `structName` and `structEmitted`), in English and in Korean; the pages that quote surface §62 and §69; every GLSL sample on the site that shows `layout(std140) uniform <Struct> { … } <name>;`; any WebGL2 host code on the site that calls `getUniformBlockIndex` with a struct name or `getUniformIndices` with `<Struct>.<field>`. Not searched. compiler-changes.md records 0178
  - repo: vscode-typeshade
    what: The skill's text on `reflect()`, on the GLSL emit of a `uniform<T>` and on how a WebGL2 host binds a uniform block; any GLSL preview fixture that shows the old block. Not searched. compiler-changes.md records 0178
---

**Document control**

| Field                         | Record                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| ----------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Identity and status           | Proposal 0178, `status: implemented`. The front matter is the identity and lifecycle authority.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| Date and attribution          | 2026-12-10, UTC (the drafting date). A Claude Code agent drafted it in a child session of the orchestrating session, from issue [#2198](https://github.com/typeshade/typeshade/issues/2198). The owner chose the design in the orchestrating session on 2026-12-10 (Owner's decisions, below). This row is attribution, not approval.                                                                                                                                                                                                                                                                                                                               |
| Applicability / Effectivity   | `src/core/spelling-plan.ts` (`planTarget`, `uniformBlocks`), `src/core/backends/glsl/assembly.ts` (`emitGlslUbo`, the struct candidates of `assembleGlslParts`), `src/core/backends/glsl-block-values.ts`, `src/core/reflect/bind-entry.ts`, `src/core/reflect/module.ts`, `src/core/manifest.ts`, `src/core/manifest-types.ts`, `src/core/passes/gl-compute/uniform-blocks.ts`, `src/core/passes/mangle.ts`, `scripts/compile-gate.ts`, `examples/__emit-goldens__/`, `docs/language-design.md` Rules 3.4 and 11.10, `docs/use-typeshade-surface.md` §62 and §69. Target: GLSL ES 3.00 only. WGSL and the CPU oracle do not change. No release is assigned (OD-6). |
| Review baseline               | `origin/main` at `85ce52e0e4cd72407b635ffc414cb5f106d47ceb`. Every "today" claim below was read or measured at that commit on 2026-12-10.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| Review and revision authority | Pull request #2203. It supersedes draft pull request #2200 (Why, Alternatives). Git records revisions. PR review and merge records establish decisions.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             |

## What changes

### Facts at the baseline

- F1. `emitGlslUbo` (`src/core/backends/glsl/assembly.ts:30-38`) emits a module-owned
  `uniform<P>` binding `a` as `layout(std140) uniform P { <fields of P> } a;`. The block name is
  the struct's name. The struct `P` itself is not declared: `assembleGlslParts` leaves every
  binding struct out of the struct candidates (`assembly.ts:160-162`).
- F2. Two bindings of one struct therefore declare the block name `P` twice. GLSL ES 3.00 refuses
  that. Measured on 2026-12-10 with the repro of #2198: `compile()` gives no diagnostic, and the
  fragment shader holds `layout(std140) uniform P { vec4 k; } a;` and the same block for `b`.
  The issue reports the WebGL2 error `'P' : redefinition of an interface block name`.
- F3. `reflect()` gives `structName: "P"` and `structEmitted: "P"` for both `a` and `b`
  (`src/core/reflect/module.ts:141-144`). The doc of `structName` says that it is "the name a
  GLSL host passes to `getUniformBlockIndex`" (`src/core/reflect/bind-entry.ts:65-66`), and the
  doc of `BindEntry` says the same (`bind-entry.ts:17-25`). `structEmitted` is the WGSL spelling
  of the struct (`plan.wgsl.structs`). No field of `BindEntry` carries the GLSL block name.
- F4. A bare `uniform<f32>` binding `t` is already a private std140 block on GLSL (change 0127):
  `layout(std140) uniform t_block_ { float _value_; } t;` (measured 2026-12-10). The spelling
  plan allocates its block name from `<binding>_block` with `freshSpelling`, before entry
  pruning, from the module's collision set (`src/core/spelling-plan.ts:317-335`). `reflect()`
  does not report that block name either.
- F5. Because `P` is only a block name in GLSL, a value of `P` cannot be spelled `P`. The
  lowering `lowerUniformBlockValues` (`src/core/backends/glsl-block-values.ts`) declares a twin
  struct `P_value` and rebuilds each whole read of the block from its members
  (`P_value(a.k)`). Its header records the ANGLE measurements that forced it.
- F6. The WebGL2 runtime reads each draw's block name from the emitted text with a regular
  expression keyed by the instance name (`src/core/manifest.ts:216-225`,
  `uniform (\w+) \{[^}]*\} ${g};`). It passes the name to `getUniformBlockIndex` through
  `RhiBindLayoutEntry.name` (`src/rhi/webgl2.ts:393-395`). A block that is not found is skipped
  with no error (`webgl2.ts:396`, `continue`).
- F7. The WebGL2 pass program of a kernel names a struct uniform's block by the GLSL spelling of
  the struct (`programUniforms`, `src/core/passes/gl-compute/uniform-blocks.ts:25-46`), and
  `uploadUniforms` binds it by that name (`src/core/gl-compute/uniform-buffers.ts:22`).
- F8. A host-owned struct binding keeps the struct's name and its field names, since the host
  names them (`hostStructs` in `src/core/spelling-plan.ts`). With `glslSpelling: 'loose'`,
  `lowerHostLooseBlocks` (`src/core/backends/glsl/host-loose-blocks.ts`) flattens it into
  default-block uniforms before the assembly, so no block is emitted for it.
- F9. The compile gate looks up the gallery block by the literal name `Uniforms` and its fields
  as `Uniforms.time`, `Uniforms.resolution` and `Uniforms.frame`
  (`scripts/compile-gate.ts:2734-2746`).
- F10. 107 files of `examples/__emit-goldens__/` contain `layout(std140) uniform`.

### Proposed behaviour

P1. **The struct is declared once, and each binding has its own block.** The GLSL ES 3.00 emit of
a module-owned `uniform<P>` binding declares `struct P { … };` once, with the other structs of
the stage, and one std140 block for each binding. The block has no instance name. Its single
member is the binding, spelled as the binding's GLSL spelling (`emittedGlsl`):

```glsl
struct P {
  vec4 k;
};
layout(std140) uniform a_block_ {
  P a;
};
layout(std140) uniform b_block_ {
  P b;
};
```

A block with no instance name puts its members at global scope (GLSL ES 3.00.6, §4.3.7,
Interface Blocks: "If an instance name is not used, the names declared inside the block are
scoped at the global level and accessed as if they were declared outside the block"). So the
shader body still reads `a.k`, and `a` is a value of type `P` in GLSL as it is in WGSL
(`@group(0) @binding(0) var<uniform> a: P;`). The body text of a function does not change.

P2. **The block name comes from the binding.** The block name of a module-owned struct binding is
allocated exactly as change 0127 allocates the block name of a bare uniform: the stem
`<binding>_block`, spelled by `freshSpelling` against the module's GLSL collision set, in the
same loop of `planTarget` and before entry pruning. For a binding `a` it is `a_block_`. One rule
now names every module-owned std140 block of a uniform binding. The plan's `uniformBlocks` table
holds the name. For a struct binding its `member` is the binding's own GLSL spelling.

- The loop visits the bindings in the code-unit order of their authored names, not in the order
  of their declarations. The block name then depends on the module's authored names only.
- Two authored names can give one stem, since `freshSpelling` collapses runs of `_` and replaces
  `$` (`src/core/passes/variable-names.ts:17-23`). Measured on 2026-12-10 for two bare uniforms:
  `x` and `x_` both give the stem `x_block`, and the first one declared takes `x_block_`. The
  sorted order gives `x` the name `x_block_` and `x_` the name `x_block_1` in every order of
  declaration.
- Cost of the sorted order: the bare uniform blocks of change 0127 take the same order. A module
  with two such names, declared in reverse order, changes its block names. Its text and its
  bindings do not change otherwise.
- A clash. GLSL ES 3.00.6 §4.3.7 says "it is an error to use a block name at global scope for
  anything other than as a block name". The collision set of `planTarget` holds every name the
  module declares at any scope. It also holds every name allocated before the loop
  (`respellEntryInterface`).
- `hidesPredeclared` keeps a candidate off a GLSL built-in function and off the writer's own
  globals (`GLSL_WRITER_GLOBALS`). A module that declares `a_block_` gives the block `a_block_1`.
- Every later pass that makes a name avoids `plannedNames(plan.glsl)`. That set already holds
  each `uniformBlocks` entry (`spelling-plan.ts:96-106`). Measured: a vertex input that would be
  spelled `a_block_` beside a bare uniform `a` is already moved to `a_block_0`. The unit test of
  P4 adds the same case for a struct binding.
- Rule 3.5 holds: `freshSpelling` never gives a reserved word, a `gl_` prefix or a `__`.
- One name for both stages. The plan is a pure function of the authored module
  (`spellingsOf`), and the vertex and the fragment emits read the same plan. The block of `a`
  therefore has one name in both stages, as GLSL ES 3.00 linking requires. This also closes the
  open item of #2200: there, the name came from a walk of the pruned stage, so the fallback
  `ownGlsl` could name it differently.

P3. **`reflect()` names the block.** `BindEntry` gains one optional field:

```ts
/** The name of the std140 uniform block that the GLSL ES 3.00 emit declares for this binding:
 *  the name a WebGL2 host passes to `getUniformBlockIndex`. ... */
readonly glslBlock?: string;
```

- The predicate: the field is present exactly where the GLSL writer declares a std140 block for
  the binding. That is one of three cases:
  1. a module-owned struct binding (`a_block_`);
  2. a module-owned bare binding that `lowerBareUniforms` turns into a block, with the same type
     test that `lowerBareUniforms` uses (`t_block_`);
  3. a host-owned struct binding with `glslSpelling: 'std140-block'` (its struct name, P5).
- The field is absent on every other entry. Examples: a host-owned `'loose'` binding, a
  host-owned bare uniform (a default-block uniform), a bare `bool` or two-row matrix uniform, and
  every other resource kind.
- The plan loop also allocates a name for a bare `bool` or two-row matrix uniform
  (`spelling-plan.ts:320-334`). The field does not report that name, since no shader declares it.
  This follows Proposal 0175: a GLSL fact is absent where the tier declares nothing.
- The value is read from the spelling plan, the same source the writer uses. It is never read
  from the emitted text.
- The name follows the existing fields: `glslSpelling` and `glslDataTexture` are facts that only
  the GLSL tier has, and they start with `glsl`. `emittedGlsl` is the GLSL spelling of an
  authored name; a block name is not the spelling of any authored name, so a name of the form
  `…EmittedGlsl` would say something false. `glslBlock` is a host-facing field, not an
  author-facing name (`docs/language-design.md` §2.1), so `names: []`.
- The doc of `structName` becomes: "The struct's type name, for a binding whose type is a struct;
  absent on every other kind." Its sentence on `getUniformBlockIndex` is removed. The doc of
  `structEmitted` says that it is the struct's WGSL spelling. The doc of `BindEntry`
  (`bind-entry.ts:17-25`) tells a GLSL host to pass `glslBlock` to `getUniformBlockIndex`, and
  keeps its warning that a wrong name lands the block at binding point 0.
- The manifest carries the field too. `PackBinding.resource` is built from the rest of the
  `BindEntry` (`manifest.ts:315-327`), so `glslBlock` reaches it with no new code.
  `PackResource` gains the field and its doc. The doc of `PackResource.structEmitted`, which says
  "the GLSL block name a host looks up" (`manifest-types.ts:152-153`), is corrected. The schema
  stays 4: the field is optional, and a reader of schema 4 that does not know it ignores it.
- The WebGL2 draw's `blocks` map (Rule 11.10, "block names") reads the block name of a
  module-owned binding from the plan, not with the regular expression of F6. The text of a
  host-owned `std140-block` binding keeps the instance name, and its existing path stays.
- `programUniforms` and the pass program's text must read one plan. `uniformBlockNames` calls
  `spellingsOf` on the pass module, and the pass module inherits the plan of the authored module
  (`inheritSpellings`, `gl-compute.ts:449`). The unit test of P4 asserts that the block name
  `programUniforms` returns is the one the pass program's text declares.

P4. **The std140 layout does not move.** A member at offset 0 of a std140 block whose type is the
struct `P` has the same member offsets as a block that lists the fields of `P` inline. The
argument, under the standard uniform block layout of the OpenGL ES 3.0 API specification
(§2.12.6.4, "Standard Uniform Block Layout"):

1. Rule 9 lays out a structure member as a block of its own: each field of `P` gets the offset
   that rules 1 to 8 give it, relative to the start of the structure.
2. The base alignment of the structure is the largest base alignment of its fields, rounded up
   to the base alignment of a `vec4` (16 bytes). Offset 0 satisfies every alignment, so the
   structure starts at offset 0.
3. A field's offset in the block is therefore its offset in the structure plus 0, which is its
   offset when the field is a member of the block itself.
4. Nested structs and arrays of structs inside `P` are laid out by the same rules 4 to 10 in both
   forms, relative to the same origin, so their offsets and strides do not change.
5. Rule 9 pads the structure at its end to a multiple of its base alignment. The block's
   `UNIFORM_BLOCK_DATA_SIZE` is therefore `roundUp(16, size of P)`. That is the size WGSL gives a
   struct in the `uniform` address space, and the `size` that `reflect().uniforms[]` already
   reports (surface §51, "rounds the struct up to 16"). Today the inline block's data size is
   what the driver reports and can be smaller. A host that allocates `reflect().uniforms[].size`
   bytes is correct before and after.

Measured on 2026-12-10, `struct Q { vec3 c; float d; }` inside `P { vec4 k; Q q; Q[2] qs;
float[3] w; }` reports `k` 0, `q` 16, `qs` 32 with stride 16, `w` 64 with stride 16, size 112
(`reflect().uniforms`). The GLSL today declares `struct Q` and lists `Q q; Q[2] qs;` inline in the
block, so a nested struct already uses the struct form, and the proposal extends it to the outer
struct only.

The implementation adds a compile-gate job, `uniform struct blocks (std140 offsets)` in
`scripts/compile-gate.ts`. On ANGLE it compiles and links a program with two `uniform<P>`
bindings of that `P` (nested struct, array of structs, array of `f32`), and reads
`UNIFORM_OFFSET` through `getUniformIndices(['a.k', 'a.q.c', 'a.q.d', 'a.qs[1].c', 'a.w[0]'])`,
the array strides through `UNIFORM_ARRAY_STRIDE` and `UNIFORM_BLOCK_DATA_SIZE` through each
block's `glslBlock`. Each number must equal `reflect().uniforms`.

- An array member is named by its first element (`a.w[0]`). The reviewer measured that
  `a.w[2]` gives `INVALID_INDEX` on ANGLE while `a.w[0]` and `a.w` resolve.
- A member the shader does not read is not active and gives `INVALID_INDEX`. The job's shader
  therefore reads every member.

A unit test in a new file `uniform-struct-blocks.test.ts`, beside
`src/core/backends/glsl/assembly.ts`, pins five things: the emitted text, the block names of P2
with a clash and with two stems that collapse to one, `glslBlock`, the block name of the pass
program, and the twin removal (P6). It reads both halves with `bothTake`
(`src/testing/both-halves.ts`).

A larger `UNIFORM_BLOCK_DATA_SIZE` is handled, not refused. The WebGL2 RHI pads an upload to the
block's reported size (`glUniformBytes(b.bytes, slot.minimum)`,
`src/rhi/webgl2/render-pass.ts:215-220`).

Precision is not a regression. The reviewer measured a fragment stage at `mediump` beside a
`highp` vertex stage. Linking fails with "Precisions of uniform block 'a_block_' member
'a_block_.a.k' differ". The inline block fails the same way today, with 'P.k'.

P5. **What does not change.**

- A host-owned struct binding with `glslSpelling: 'std140-block'` keeps
  `layout(std140) uniform <Struct> { <fields> } <name>;`. The host names that block and its
  fields (F8, Rule 3.4). `glslBlock` reports the struct name for it.
- A host-owned struct binding with `glslSpelling: 'loose'` emits no block today and none after.
  Its default-block uniforms keep their field names.
- A bare uniform of change 0127 keeps its text. It only gains `glslBlock`.
- The bare uniform block of a WebGL2 pass program keeps its own name, `_PhU_<binding>` (surface
  §62). A struct uniform of a pass program takes the block name of P2, so `programUniforms`
  reads it from the plan (F7).
- WGSL, the CPU oracle, `reflect().uniforms`, every offset, every authored name and every
  diagnostic stay as they are. A `uniform<array<…>>` binding is not a struct and is not touched.

P6. **What it removes.** For a module-owned block, `P` is now a struct in GLSL, so
`float f(P x)`, `P copy = a;` and `f(a)` are valid GLSL ES 3.00 as written. The twin struct
`P_value` and the rebuild `P_value(a.k)` of `lowerUniformBlockValues` are no longer needed for it.
The lowering stays only for a host-owned `std140-block` binding, whose block keeps the struct's
name (P5). The implementation narrows `lowerUniformBlockValues` to those bindings.

### Example before and after

The repro of #2198, `repro.shade.ts`:

```ts
"use typeshade";
interface P {
  k: vec4;
}
declare const a: uniform<P>;
declare const b: uniform<P>;
@fragment
export function fs(): vec4 {
  return a.k + b.k;
}
```

The author writes the same source before and after. Nothing an author writes changes.

GLSL fragment shader, today (measured 2026-12-10 at the baseline; WebGL2 refuses it, F2):

```glsl
layout(std140) uniform P {
  vec4 k;
} a;

layout(std140) uniform P {
  vec4 k;
} b;
layout(location = 0) out vec4 _ret;

void main() {
  _ret = (a.k + b.k);
}
```

GLSL fragment shader, after (proposed):

```glsl
struct P {
  vec4 k;
};
layout(std140) uniform a_block_ {
  P a;
};

layout(std140) uniform b_block_ {
  P b;
};
layout(location = 0) out vec4 _ret;

void main() {
  _ret = (a.k + b.k);
}
```

`reflect(result.module).bindGroups[0].entries`, today (measured; the fields the issue prints and
the two that change):

```json
[
  { "name": "a", "emittedGlsl": "a", "structName": "P", "structEmitted": "P" },
  { "name": "b", "emittedGlsl": "b", "structName": "P", "structEmitted": "P" }
]
```

After (proposed):

```json
[
  { "name": "a", "emittedGlsl": "a", "structName": "P", "structEmitted": "P", "glslBlock": "a_block_" },
  { "name": "b", "emittedGlsl": "b", "structName": "P", "structEmitted": "P", "glslBlock": "b_block_" }
]
```

A WebGL2 host, today and after:

```ts
// today: one name for two blocks, and the shader does not compile
gl.getUniformBlockIndex(program, entry.structName); // "P"
gl.getUniformIndices(program, ['P.k']);
// after
gl.getUniformBlockIndex(program, entry.glslBlock); // "a_block_", "b_block_"
gl.getUniformIndices(program, ['a.k', 'b.k']);
```

## Why

Issue #2198: a pilot ships the GLSL, the WGSL and the `reflect()` JSON to consumers without
TypeShade. A module with two `uniform<P>` bindings compiles with no diagnostic, and WebGL2 refuses
its GLSL (F2). A form with one meaning on the GPU must be read (OD-13), and the WebGL2 tier must
run what WebGPU runs (OD-11, OD-15). WGSL already declares `struct P` once and two
`var<uniform>` of it.

### Alternatives

- A. **The first binding keeps `P`, a later one takes `P_<binding>`** (draft pull request #2200,
  stopped). Rejected. The block name of a binding depends on the other bindings and on their
  order: adding `declare const z: uniform<P>` before `a` renames `a`'s block. Its own review found
  that the vertex and the fragment stages could name a block differently when `ownGlsl` falls
  back to a pruned module. It keeps `P` as a block name, so the twin lowering (F5) stays. It left
  `reflect()` without the block name (its "Open item").
- B. **One block per binding with inline fields, each named from the binding**
  (`uniform a_block_ { vec4 k; } a;`). It fixes the clash and keeps an instance name. Rejected:
  `P` is still not a type in GLSL, so the twin lowering (F5) stays, and the GLSL `a` is still not
  a value of `P` as the WGSL `a` is. The owner chose the struct form (Owner's decisions).
- C. **Keep the struct name for a single binding and change only a module with two.** Rejected:
  the name of one binding's block would depend on whether another binding of its struct exists,
  and a host would need two rules.
- D. **The block name `P_a` (struct, then binding).** Rejected: it reads two names, and a struct
  rename (Rule 3.4) would rename a block that the binding alone should name. `<binding>_block`
  through `freshSpelling` is the rule change 0127 already uses, so one rule names every
  module-owned block.
- E. **Name the field `blockGlsl` or `emittedGlslBlock`.** Rejected (P3): the `glsl…` prefix is
  the form of the other GLSL-only facts, and "emitted" names the spelling of an authored name.
- F. **Bump the manifest schema to 5.** Rejected: the field is additive and optional. The
  in-tree runtime reads the draw's `blocks` map, which follows the new names. A reader that used
  `resource.structEmitted` as a block name was relying on a doc that this proposal corrects, and
  nothing is released (OD-6).
- G. **Also give a host-owned `std140-block` binding the new form.** Rejected for this proposal:
  the host names that block and its fields (Rule 3.4, `hostStructs`), so the change would break a
  host contract with no gain in the issue. Two host-owned `std140-block` bindings of one struct
  still clash. That is recorded as an open item, not changed here.

### Assumptions and open items

- The GLSL ES 3.00 and OpenGL ES 3.0 section numbers above are cited from the specifications as
  the drafting agent knows them. The implementation re-checks them against the Khronos texts and
  fixes the citation in the rule text if a number differs.
- Open item: a host-owned `std140-block` binding declares a block named by its struct. Two cases
  still fail on WebGL2, as they fail today:
  1. Two host-owned `std140-block` bindings of one struct declare one block name twice.
  2. A struct that is also a host-owned `std140-block` block cannot be declared as a struct. That
     happens when a module-owned binding of the same struct exists, or when a module-owned struct
     nests it. The reviewer measured on ANGLE: `struct P{vec4 k;};` beside
     `layout(std140) uniform P{vec4 k;} h;` gives "'std140' : layout qualifier only valid for
     interface blocks".
     Both are reached only through the IR or `hostBlock` (`src/core/sot.ts`), not through a
     `"use typeshade"` file. The implementation refuses case 2 with an `UnsupportedFeatureError`
     that names the struct and the two bindings (OD-13), in place of a shader the driver refuses. A
     follow-up decides case 1 between a refusal and a host-visible rename.
- Open item: `FragmentDeclares` (`src/core/fragment.ts:29-45`) lists the names a fragment
  declares, so that a composer checks its host prelude against them. Its `structs` doc says that a
  uniform's struct is not listed. After this change, `P` is listed under `structs`, and the doc
  is corrected. A block name is a global name a host prelude can collide with, and
  `FragmentDeclares` has no field for it. A new field would reshape a public export, so it is not
  part of this proposal.
- No question is left for the owner on the design. The owner reviews the example before and
  after (OD-4) before the proposal is accepted.

## Owner's decisions

- The design is the owner's choice. On 2026-12-10, in the orchestrating session, the owner said
  "struct를 만들면 더 좋은거 아닌가 싶어서" (English: "I think it would be better to make a
  struct"), and answered "네" (yes) to drafting one proposal for it. This proposal records the
  decision. Draft pull request #2200 is superseded by it.
- OD-6: nothing is released. The host-visible break below owes no warning release.
- OD-9: the GLSL need not follow the WGSL one to one. Here it comes closer: `a` becomes a value
  of `P` on both targets.
- OD-11 and OD-15: a WebGL2 limit is the compiler's work, not a reason to refuse the form.
- OD-13: the program has one meaning, so it is read. Today it is accepted by `compile()` and
  refused by the driver, which is a form dropped with no word.
- OD-3: the author writes nothing new. The block name is the compiler's choice.
- OD-4: the example before and after is above.
- OD-14: this proposal changes host-facing names that are not author-facing. No new author-facing
  name or construct is added (`names: []`).

This proposal reverses no entry.

## Why the compiler cannot do it

Not applicable: the proposal adds no author-facing name, no rule of its own, no diagnostic code
and no surface form. It is compiler work. It amends the record of Rules 3.4 and 11.10 to name a
host-facing field, `glslBlock`, and it changes the GLSL text that a host binds.

## What it touches

- Rule 3.4. The record of a binding gains `glslBlock`. Proposed added sentence: "The record of a
  uniform binding whose GLSL is a std140 block carries the block's name as `glslBlock`: for a
  module-owned binding, the planned name `<binding>_block` (changes 0127 and 0178), and for a
  host-owned `std140-block` binding, its struct's name." Its "Enforced by" names
  a new test file `uniform-struct-blocks.test.ts` beside `src/core/backends/glsl/assembly.ts` and the compile-gate job of P4.
- Rule 11.10. "its resource in `reflect()`'s vocabulary" now includes `glslBlock`. Proposed
  added words after "block names": "(each also the `glslBlock` of its binding, Proposal 0178)".
  The schema number does not change (Alternative F).
- Surface §62 ("A name a target reserves"). A new paragraph says how a uniform binding is spelled
  on GLSL: the struct once, one nameless block per binding named `<binding>_block_` (or a fresh
  spelling on a clash), and the binding as its member. It says that `reflect()` and the manifest
  carry the name as `glslBlock`.
- Surface §69 ("Running a compiled program"). The sentence on "A binding" adds that a uniform
  buffer's `resource` carries `glslBlock`, the name a WebGL2 host passes to
  `getUniformBlockIndex`, and that the members are named `<binding>.<field>`.
- `BindEntry` (export). Gains `glslBlock`; the docs of `BindEntry`, `structName` and
  `structEmitted` are corrected (P3). `src/__api__/surface.md` changes; run
  `bun run bake:api-surface`.
- `PackResource` (`src/core/manifest-types.ts`, not a public export). Gains `glslBlock`; the doc
  of `structEmitted` is corrected.
- `src/core/spelling-plan.ts`. The 0127 loop allocates a block name for each module-owned struct
  uniform binding, in the sorted order of P2. The file has 393 lines and the limit is 400, so the
  loop probably moves to a file of its own first (CLAUDE.md, File size).
- `src/core/backends/glsl/assembly.ts`. `emitGlslUbo` emits the nameless block for a module-owned
  binding and keeps today's text for a host-owned `std140-block` binding. An authored struct of a
  module-owned struct binding joins the struct candidates. The synthetic struct of a bare uniform
  (`lowerBareUniforms`, `src/core/backends/glsl/lowering.ts:67`) stays out: its name is the
  block's name (`b.type.name` equals the plan's block for `b`), and a struct and a block of one
  name are refused (open items). `declares.structs` (`assembly.ts:292`) follows the same test.
- `src/core/backends/glsl-block-values.ts`. `lowerUniformBlockValues` is narrowed to host-owned
  blocks (P6). Its header and the tests of `src/compiler/ts/glsl-block-value.test.ts` change.
- `src/core/reflect/module.ts`. Sets `glslBlock` from the plan.
- `src/core/manifest.ts`. The draw's `blocks` map reads a module-owned block name from the plan
  and keeps the regular expression for a host-owned `std140-block` binding (`manifest.ts:216-225`).
  The "every uniform the program declares" check (`manifest.ts:258-265`) is rebuilt from the plan:
  its expression ignores a block with no instance name, so it would stop checking struct blocks.
  The file is in `scripts/file-size-baseline.json` at 699 lines, so a move of one responsibility
  comes first, in a commit of its own (CLAUDE.md, File size).
- `src/runtime/host/draw-manifest.ts:118`. It falls back to the binding name when a draw has no
  block name. The fallback stays; the test of P4 asserts that every module-owned uniform of a draw
  has a block name.
- `src/core/fragment.ts`. The doc of `FragmentDeclares.structs` is corrected (open items).
- `examples/emit-reflection-conformance.test.ts` (`glslDeclaredBindings`, lines 56-63, and its pin
  near line 283) and `examples/binding-declared.test.ts` (lines 56-61) parse `} name;`. They read
  the binding name of a nameless block from its member.
- `src/core/coverage/glsl/types-and-qualifiers.ts:159`, `src/core/coverage/wgsl/language-extensions.ts:183`
  and `docs/capability-coverage.md:764` pin evidence strings in `emitGlslUbo`
  (`"layout(std140) uniform"`, `"wgslLayout(struct"`). The emit keeps both strings, or the
  evidence follows the new text.
- `src/core/passes/gl-compute/uniform-blocks.ts`. `programUniforms` names a struct uniform's
  block from the plan (F7). `src/core/gl-compute/uniform-buffers.ts` does not change.
- `src/core/passes/mangle.ts`. Its list of names never renamed says that a block name of the plan
  is host-visible. Struct names stay unrenamed.
- `scripts/compile-gate.ts`. The gallery job reads the block name from `glslBlock` and the
  fields as `<binding>.<field>` (F9). The new job of P4 is added.
- `examples/__emit-goldens__/`. About 107 GLSL goldens change (F10); run `bun run bake:goldens`.
  The WGSL goldens do not change.
- `src/AGENTS.md` (`core/backends/glsl.ts` row, "std140 UBOs") and the header of
  `glsl-block-values.ts` follow the new form.

### Draft impact estimate

- Known: one emit function, one plan loop, one reflection field, the manifest's block lookup, one
  pass-program lookup, the twin lowering's scope, the goldens and two gates. The runtime's RHI
  (`src/rhi/webgl2.ts`) does not change: it takes the name it is given.
- Host-visible break (OD-6, nothing released): a WebGL2 host that calls
  `getUniformBlockIndex(program, structName)` for a module-owned uniform gets `INVALID_INDEX`,
  and must pass `glslBlock`. A host that calls `getUniformIndices` with `P.k` must pass `a.k`.
  `UNIFORM_BLOCK_DATA_SIZE` can grow to the 16-byte rounding that `reflect().uniforms[].size`
  already reports. The in-tree runtime and the gallery follow in the same implementation.
- Downstream: the site and the editor owe the pages and texts in the front matter. Radiance,
  TypeNN, TypeCV and TypeAudio were not searched; they are expected to bind through the runtime.
  If one binds a block by struct name, its pin pull request finds it.
- Bundle budget (OD-18): unknown. The emit changes and the twin lowering narrows, so the size can
  go either way. The implementing pull request measures it under the rule of the bundle budget.
- Duration and cost: unknown. The implementation is expected to be one pull request.

### Independent review record

- Reviewer: a Claude Code sub-agent (Sonnet), which did not write the proposal. Date: 2026-12-10.
  Revision reviewed: `fe0a534048be0bbb14432691b1b26ca906f34029`. It read the code and measured
  the emitted GLSL and the std140 numbers on ANGLE (SwiftShader, headless Chrome).
- Confirmed by the reviewer: the offsets are equal in both forms (`a.k` 0, `a.q.c` 16, `a.q.d`
  28, `a.qs[1].c` 48, size 112). The data size grows as P4 says (`struct{float}` 4 to 16). The
  twin is not needed: `P copy = a; f(a)` links. A function named like a block is refused, and the
  collision set covers it. No entry of `docs/owner-decisions.md` is reversed.
- Answers to the README questions: an author learns nothing new; the compiler does the work; no
  conflict with an entry; the example before and after was reproduced; the change removes the
  twin `P_value` for module-owned blocks, the block name equal to the struct name, and
  `structName` as a block key.

Findings and answers:

1. The name depended on the order of declarations: `x` and `x_` give one stem. Fixed: P2 sorts
   the bindings by authored name, states the collapse, and records the cost for change 0127.
2. A bare uniform's synthetic struct has the block's name; dropping the exclusion would emit a
   struct and a block of one name. `FragmentDeclares.structs` was missing. Fixed: the
   discriminator is named in What it touches, and `FragmentDeclares` is an open item.
3. Missed consumers: two example tests that parse `} name;`, the manifest's "declared" check,
   the host-owned path of the manifest, the coverage evidence strings and the runtime fallback.
   Fixed: each is listed in What it touches.
4. File size and bundle budget were not mentioned. Fixed: `manifest.ts` and `spelling-plan.ts`
   are noted, and the budget is in the estimate.
5. The gate job named `a.w[2]`, which does not resolve; unread members are inactive. Fixed: P4
   names `a.w[0]` and reads every member, and records the RHI padding of the upload.
6. A struct and a block of one name are refused, which the host-owned path can reach. Fixed:
   added as an open item, with a refusal of that case in the implementation (OD-13).
7. The presence of `glslBlock` was under-specified, and the pass program's plan was not checked.
   Fixed: P3 states the predicate and the plan the pass program reads.
8. Precision mismatch across stages fails as it fails today. Fixed: P4 says it is no regression.
9. `glslBlock` is a new public host-facing name. Kept: CLAUDE.md and OD-14 hold back an
   author-facing name only (§2.1), so `names: []` holds. The report to the owner states it, so the
   owner can decide otherwise.
10. Long sentences, and the empty review record. Fixed: the P2 bullets are split, and this record
    is filled.

### Approval and plan record

- Approval: the owner's go-ahead in the orchestrating session on 2026-12-10, after the example
  before and after (GLSL fragment shader and `reflect()` entries) and the costs and open items
  were shown: "승인" (English: "approved").
- The approved design is the merged revision of this file with `status: accepted`, including the
  proposed sentences of Rules 3.4 and 11.10 and of surface §62 and §69 under What it touches.
  The implementation applies them as written, or records each difference as a deviation.
- Plan: one implementing pull request with `Change: 0178`. The moves for room in
  `src/core/spelling-plan.ts` and `src/core/manifest.ts` (CLAUDE.md, File size) go first, each
  in a commit of its own. Draft pull request #2200 is closed as superseded.

### Configuration and validation record

- Delivered by pull request #2205, branch `claude/impl-0178-glsl-struct-blocks`, on `origin/main`
  at `59f8aab5`. The commits say `Change: 0178`, except three that move code to make room
  (`Change: none, room for 0178`). Site and editor delivery is not part of this record.
- Functional checks that ran (2026-12-10, Bun 1.4.4, Vitest 5.0.5): the new
  `src/core/backends/glsl/uniform-struct-blocks.test.ts` (9 tests, both halves through `bothTake`);
  the tests of the files the change touched; the policy tests (file size, comment, test location,
  both halves, vitest isolation, bundle ceiling, code shape); `bunx tsc --noEmit` for
  `tsconfig.json` and `tsconfig.tests.json`; `bun scripts/bundle-boundary.ts`;
  `bun scripts/changes.ts`.
- The compile-gate job `uniform struct blocks (std140 offsets)` ran alone on ANGLE (SwiftShader,
  Chromium from `/opt/pw-browsers/chromium`): offsets 0, 16, 28, 32, 48 and 64, strides 16 and 16,
  size 112 for both blocks, equal to `reflect().uniforms`. The same job fails on the old text.
  The whole `bun run gate:compile` did not run here, since the container's Playwright wants another
  browser build. CI runs it.
- Document audit: `bun run docs:impact` and `bun run docs:refs` worked through;
  `bun run reqs:sync` and `python scripts/doorstop-check.py -C` clean after `doorstop review` of
  RULE-0304, RULE-1110 and RULE-1207 and `doorstop clear` of SURF-003, SURF-026, SURF-049,
  SURF-054, SURF-069, SURF-077 and SURF-078.
- Not run here: `scripts/affected-tests.test.ts`, `scripts/scope-backtest.test.ts`,
  `scripts/doc-test-selection.test.ts` and `scripts/publish-manifest.test.ts` fail the same way on
  `origin/main` in this container (history and `dist/` are missing).
- Deviations and dispositions:
  - D1. A third move for room, `glStageOf` to `manifest/gl-stage.ts`. The baseline holds the exact
    size, so the first move did not leave room. Closed.
  - D2. The doc comments of the moved units (`dataTextureOf`, `constantsReadBy`, `glStageOf`) are
    dropped, as in `54e2d11c`. Closed.
  - D3. The structs the pass program makes for itself (`_PhCtl`, `_PhSize<k>`) keep their named
    block, since the runtime binds `_PhCtl` by that name (`draw-pass.ts`). The plan skips a struct
    uniform whose struct name starts with `_Ph`. Found by CI. Closed.
  - D4. The refusal of case 2 covered the whole module, not one stage. Since #3121 it covers only the
    module-owned bindings that the stage declares. A host block struct that only a field of another
    struct or a function parameter reaches is not refused, and it compiles: the value takes the twin
    `P_value` (measured on WebGL2 on 2026-12-23). Closed.
  - D5. A module-owned struct binding is told from a bare uniform's synthetic struct by
    `planned.member === b.name`, not by the struct name. Closed.
  - D6. `glslBlock` also reports an `f64` uniform, which the writer lowers to a block. Closed.
  - D7. `uniform<vec2<f64>>` (the lowered struct `DF64Vec2`) keeps the old named block and has no
    `glslBlock`. Two of them would clash. Closed by #2801, which holds a bare emulated-double
    vector or matrix as a struct.
  - D8. `PackResource.glslBlock` has no doc comment, since `manifest-types.ts` is at the 400-line
    limit and a doc comment is a banned comment line. Closed.
  - D9. The test of P2's vertex input beside a struct binding and the check that every module-owned
    uniform of a draw has a block name are not written. Open.
  - D10. Bundle budgets set to the measured size (OD-18): `emit` +914 bytes, `runtime` +126,
    `fuse` +32. Closed.

## What it owes downstream

- typeshade.github.io: the API reference page of `BindEntry` in English and in Korean (the new
  `glslBlock`, the corrected `structName` and `structEmitted`); the pages that quote surface §62
  and §69; each GLSL sample that shows `layout(std140) uniform <Struct> { … } <name>;`; any WebGL2
  host code on the site that binds a block by its struct name. Not searched. Its
  `compiler-changes.md` records 0178.
- vscode-typeshade: the skill's text on `reflect()`, on the GLSL emit of `uniform<T>` and on how
  a WebGL2 host binds a uniform block; any GLSL preview fixture that shows the old block. Not
  searched. Its `compiler-changes.md` records 0178.
