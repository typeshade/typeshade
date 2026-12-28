---
id: '0175'
title: reflect() tells a consumer that has no TypeShade each varying's interpolation, each GLSL attribute and sampler name, each struct's layout and each field's shape
status: accepted
rules:
  - '3.4'
  - '6.8'
  - '11.10'
surface:
  - 62
  - 69
exports:
  - Reflection
  - BindEntry
  - VertexAttr
  - EntryIoField
  - FieldLayout
  - Pack
  - PackBinding
  - SamplerPair
  - ReflectedStruct
  - FieldShape
  - Interpolation
exports-removed: []
codes: []
examples: []
names: []
downstream:
  - repo: typeshade.github.io
    what: The API reference pages of `Reflection`, `BindEntry`, `VertexAttr`, `EntryIoField`, `FieldLayout`, `Pack` and `PackBinding`, in English and in Korean, and the pages that quote surface §62 and §69. Not searched. Each follows the new text. compiler-changes.md records 0175
  - repo: vscode-typeshade
    what: The skill's text on `reflect()` and the manifest (`emittedGlsl`, `interpolate`, the schema number). Not searched. compiler-changes.md records 0175
---

**Document control**

| Field                         | Record                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| ----------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Identity and status           | Proposal 0175, `status: accepted`. The front matter is the identity and lifecycle authority.                                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| Date and attribution          | 2026-12-09, UTC (the drafting date). A Claude Code agent drafted it from issues #2158, #2159, #2160 and #2162, which a pilot filed on 2026-12-09 against `main` at `1735215e4d7b3079157a3804cbfc854957f20a02`. This row is attribution, not approval.                                                                                                                                                                                                                                                                                            |
| Applicability / Effectivity   | `src/core/reflect.ts`, `src/core/reflect/` (`bind-entry.ts`, `entry-types.ts`, `layout.ts`, `reflection.ts`), `src/core/passes/texture-pairs.ts`, `src/core/manifest.ts`, `src/core/manifest-types.ts`, `src/core/host-pack-binding.ts`, `src/runtime/gl-draw/render-programs.ts`, `src/core/spelling-entry-io.ts`, `src/core/backends/glsl/entry-input-names.ts`, `docs/language-design.md` Rules 3.4, 6.8 and 11.10, `docs/use-typeshade-surface.md` §62 and §69. Targets: WGSL, GLSL ES 3.00 and the manifest. No release is assigned (OD-6). |
| Review baseline               | `origin/main` at `1735215e4d7b3079157a3804cbfc854957f20a02`. Every "today" claim below was read at that commit on 2026-12-09.                                                                                                                                                                                                                                                                                                                                                                                                                    |
| Review and revision authority | The draft pull request is #2165. Pull request #2164 held a duplicate draft and is closed. Git records revisions. PR review and merge records establish decisions.                                                                                                                                                                                                                                                                                                                                                                                |

## What changes

A pilot hands emitted GLSL ES 3.00, WGSL and the `reflect()` JSON to plain WebGL2 and WebGPU consumers. These consumers do not have TypeShade. The pilot's program compiled, and the readbacks of both targets matched byte for byte. Four facts of the emitted module were still missing from the JSON. This proposal adds each one to `reflect()`. All four are host-facing fields. None is an author-facing name (`docs/language-design.md` §2.1), so `names: []`.

### Facts at the baseline

- F1. `entries[].io` carries `location` and `builtin` and no interpolation (`src/core/reflect/entry-types.ts`, `EntryIoField`). The manifest adds one, but only where the author wrote one, as a string (`ioOf` in `src/core/manifest.ts:818-841`; `PackIo.interpolate` in `src/core/manifest-types.ts`).
- F2. Both writers derive the interpolation of an integer varying from its type. WGSL gets `@interpolate(flat)` from `flatIntegerVaryings` (`src/core/passes/varying-interpolate.ts`). GLSL gets `flat` from `glslInterpolation` (`src/core/backends/glsl/entry-builtins.ts:63-87`). A float varying with no option gets no attribute on WGSL and no qualifier on GLSL, which both targets read as perspective with `center` sampling. `canonicalInterpolation` (`varying-interpolate.ts`) already fills WGSL's defaults (`flat` takes `first`; `perspective` and `linear` take `center`).
- F3. An integer varying with an interpolation other than `flat` is refused with `TS8003`. Measured 2026-12-09: `a: location<0, u32, { interpolate: "perspective" }>` gives `"VsOut.a" is "u32" at a location, so its interpolation is "flat"; "perspective" is not one an integer has.` So the effective type of an integer varying is always `flat`.
- F4. GLSL ES 3.00 refuses `linear` and the sampling `sample` (`glslInterpolation`, Rule 10.3). WGSL accepts both. `reflect()` takes a module and never a backend, so it reports what the module says, and a target that cannot spell it refuses at emit.
- F5. GLSL names a vertex attribute `a_<name>`, or `a0_<name>` for a name that starts with `_`. A name that collides, or that GLSL cannot spell, gets a fresh spelling (`glslVertexInputName` in `src/core/spelling-entry-io.ts`; `allocateInputNames` in `src/core/backends/glsl/entry-input-names.ts`). The writer decides the final name when it emits the entry (`src/core/backends/glsl/entry.ts:156-163`), and the decision depends on the module's globals. `a_<name>` is therefore not always the name.
- F6. `reflect()` writes `emittedGlsl` on every `BindEntry` (`glslSpelled` in `src/core/reflect.ts`, Proposal 0151). A `sampler` entry gets one too, but GLSL declares no uniform of that name. The GLSL writer skips a `sampler` and a `sampler-comparison` binding (`src/core/backends/glsl/assembly.ts:177-179`), and it declares the combined `sampler2D`, `sampler2DArray` or `sampler2DShadow` under the texture's own name (`assembly.ts:167-173`). `BindEntry`'s doc comment says so in words (`src/core/reflect/bind-entry.ts`, `ResourceKind`). Measured 2026-12-09 with a module of two array textures, one sampler, one depth texture and one comparison sampler: the GLSL declares `uniform sampler2DArray tex;`, `uniform sampler2DArray tex2;` and `uniform sampler2DShadow dtex;`, and no `smp` and no `cmp`.
- F7. The texture-sampler pairing exists as one pass, `texturePairs` (`src/core/passes/texture-pairs.ts`). `reflect()` reads it only as `sampledTextures`, which keeps the textures and drops the samplers. The GLSL writer calls it with `comparison = true` (`assertTextureSamplerPairs`, `assembly.ts:40-58`). It refuses a texture that meets two samplers (`UnsupportedFeatureError`: "a texture with more than one sampler is not supported yet on the WebGL2 tier. Declare the texture twice, one binding per sampler."). The manifest repeats the refusal (`src/core/manifest.ts:360-366`) and records one sampler for each texture in `gl.draws[].samplers`.
- F8. `uniforms` and `storage` hold one `StructLayout` for each bound struct (`src/core/reflect.ts`, the loop over `allBindings`). A struct with no binding has none. Measured 2026-12-09: a module with `export interface Params` and an exported helper, and no entry and no binding, gives `uniforms: []` and `bindGroups: []`. Both emitted texts declare `struct Params`.
- F9. The WGSL emit adds compiler-made structs that are not in `module.structs`. The measured `Params` of an `array<f32, 4>` field comes with `struct _Pad16_f32` (the uniform-array wrapper of the uniform layout pass, §51). The fp64 emulation adds `DF64Vec` and `DF64Mat` structs the same way (`typeLayout` in `src/core/reflect/layout.ts`).
- F10. `FieldLayout` has `name`, `emitted`, `type` (a type key such as `array<vec4<i32>,8>`), `offset`, `align` and `size` (`src/core/reflect/layout.ts`). The element type, the count and the stride of an array are not fields. `typeLayout` computes the stride (`roundUp(el.size, el.align)`, and a further round-up to 16 under std140) and does not publish it.

- F11. No existing text decides the record of a fused sampler. This is why a pull request that fixes #2159 under `Change: none, Rule N.M` cannot exist, and why P3 carries the whole of #2159. Four sentences meet.
  - Rule 3.4: "A struct, field, override or binding whose GLSL spelling is reserved receives a planned GLSL spelling (Proposal 0070). The record of a binding or of an override carries that spelling as `emittedGlsl`". A sampler has no GLSL spelling (F6), so "that spelling" names nothing for it.
  - Rule 11.10: "a binding and an override also carry `emittedGlsl`, the GLSL spelling, which equals `emitted` where the two agree". The sentence has no exception for a binding with no GLSL declaration.
  - Surface §62: `emittedGlsl` "is always present and equals `emitted` where the two agree".
  - Change 0151, P1: the compiler writes `emittedGlsl` on every `BindEntry`, and its type is `string`, not `string | undefined`.
  - Reading one: the field is the GLSL spelling, a sampler has none, so the field is absent. Reading two: the field is always present, so a sampler carries a name that the GLSL does not declare. The text allows both. Each fix changes an approved sentence or a type: make the field absent (P3), widen it to `string | null`, or add a flag beside it (A7). OD-14 sends a choice of meaning that no entry answers to the owner (Question 5).
- F12. A texture-sampler pair belongs to an entry, not to the module. Measured 2026-12-09 on a module with entry `one` (`t1` and `t2`, both sampled with `s1`) and entry `two` (`t1` sampled with `s1` and with `s2`): the manifest gives `gl.draws.one.samplers` = `{"t1":"s1","t2":"s1"}`, and `gl.draws.two` has no pairs, only the refusal of F7. Taken over the whole module, `t1` meets two samplers, and the module looks unsupported although `one` alone is supported.
- F13. The manifest already has a structured description of a field's shape. `PackBinding.layout` is a `PackLayout` (`src/core/manifest-types.ts:111-143`), with `kind`, `type`, `size`, `columns`, `rows`, `columnStride`, `length`, `stride` and `element`. Measured 2026-12-09, for `ranges: array<f32, 4>` in a uniform: `{"kind":"array","length":4,"stride":16,"element":{"kind":"scalar","type":"f32"}}`. `reflect()` has none of it.
- F14. A struct's layout depends on the address space (Rule 6.8). Measured 2026-12-09 with `wgslLayout` on #2162's `Params` (`ops: array<vec4i, 8>; ranges: array<f32, 4>; m: vec4u`): std140 gives size 208 with `ranges` at 128 of size 64 and `m` at 192. std430 gives size 160 with `ranges` at 128 of size 16 and `m` at 144.

- F15. The manifest's vertex attribute has no `emitted`. Measured 2026-12-09 on the program of #2158: `packModule().entries[0].vertex.attributes[0]` is `{"name":"position","location":0,"offset":0,"format":"float32x2","type":"vec2<f32>"}`. `GpuVertexAttr` (`src/core/vertex-layout.ts:19`) declares `name`, `location`, `offset`, `format` and `type`. Rule 11.10 says the manifest carries each "vertex or varying name the host uses with its authored name and its emitted name". So the manifest deviates from Rule 11.10 for a vertex attribute today. `reflect().vertex.attributes[]` (`VertexAttr`) has `emitted`.
- F16. `PackIo` declares no `emitted`, and the manifest JSON carries it. `ioOf` spreads `EntryIoField` into the record (`src/core/manifest.ts:818`), so `emitted` reaches the JSON, and the type (`src/core/manifest-types.ts`, `PackIo`) does not name it. The type and the JSON drift.
- F17. Rule 3.4 says "The record of a struct or of a field carries `emitted` only (Proposal 0070, D3)". The owner decided 0070 D3 on 2026-10-13. A vertex attribute and a varying are each a parameter or a field of a struct parameter or return value. A yes to P2 or to Question 4 therefore amends a decision of the owner for those records.

### Proposal (not yet implemented)

#### P1. `EntryIoField.interpolate` (issue #2158)

`EntryIoField` gets `interpolate?: Interpolation`, with

```ts
export type Interpolation = readonly [
  type: 'perspective' | 'linear' | 'flat',
  sampling: 'center' | 'centroid' | 'sample' | 'first' | 'either',
];
```

- The field is present on each user-defined `location` field of an inter-stage value: the outputs of a `@vertex` entry and the inputs of a `@fragment` entry.
- The field is absent on a builtin, on a vertex input (a buffer's bytes), on a fragment output (a draw buffer) and on every field of a `@compute` entry.
- The value is the effective interpolation, with both members always written. It is the authored value with WGSL's defaults filled in by `canonicalInterpolation`. A varying with no option is `['perspective', 'center']`. An integer varying is `['flat', 'first']` (F2, F3). A `flat` float with no sampling is `['flat', 'first']`.
- This differs from the recommendation the agent was given, which wrote `sampling?` as optional. The deviation is that the second member is always present. The reason is the issue's own request: a consumer "need not know WGSL defaults", and an optional member gives it back that duty.
- The vertex output and the fragment input of one varying carry one value after the interstage rule compares them by `canonicalInterpolation`. A pair that differs is already a lint refusal (`src/core/passes/lint/rules/interstage-io.ts`), so the two sides of a compiled pair are equal.
- The value is target-neutral (F4). A consumer that picks GLSL reads `['linear', …]` or `[…, 'sample']` and knows the GLSL emit refused it. `flat` means the first vertex of the primitive on WGSL. On WebGL2 the runtime sets the provoking vertex to match (`WEBGL_provoking_vertex`, `src/rhi/webgl2/state.ts`). A plain WebGL2 consumer owns that call. This proposal states it in the reference text and changes nothing else about it.
- The manifest's `PackIo.interpolate` (F1) is today a string that exists only where the author wrote it. `ioOf` spreads `EntryIoField` into `PackIo` and then overrides `interpolate`, so the new tuple would leak into a manifest entry that has none. The manifest follows `reflect()`: `PackIo.interpolate` becomes the same `Interpolation` on every varying, and `ioOf` stops reading the authored string. The manifest schema number goes from 3 to 4 (P3 changes the manifest too, so one bump serves both). The reader of `PackIo` in `src/runtime/program/entry-checks.ts` filters on `builtin` and `location` only and does not read `interpolate`.

Before and after, the pilot's repro (`VsOut` of `flatId` and `nsp`), `entries[0].io.outputs`:

```jsonc
// before
{ "name": "uv",     "emitted": "uv",     "type": "vec2<f32>", "location": 0 },
{ "name": "flatId", "emitted": "flatId", "type": "u32",       "location": 1 },
{ "name": "nsp",    "emitted": "nsp",    "type": "vec2<f32>", "location": 2 }
// after
{ "name": "uv",     "emitted": "uv",     "type": "vec2<f32>", "location": 0, "interpolate": ["perspective", "center"] },
{ "name": "flatId", "emitted": "flatId", "type": "u32",       "location": 1, "interpolate": ["flat", "first"] },
{ "name": "nsp",    "emitted": "nsp",    "type": "vec2<f32>", "location": 2, "interpolate": ["perspective", "centroid"] }
```

The GLSL of the same module reads `smooth out vec2 uv;`, `flat out uint flatId;` and `smooth centroid out vec2 nsp;`. The `pos` builtin field keeps no `interpolate`.

#### P2. `VertexAttr.emittedGlsl` (issue #2158)

`VertexAttr` gets `emittedGlsl: string`. It is always present, and it is the name the GLSL vertex shader declares for the attribute, as `BindEntry.emittedGlsl` is for a binding.

- The compiler does not compute `"a_" + name` for it (F5). The value is the GLSL writer's decision. The implementation puts that decision in one function that the writer and `reflect()` both call, or reads it from the spelling plan if the open pull requests below move it there. A second copy of the rule is the drift that Proposal 0151 removed for bindings.
- `emitted` keeps its meaning, the WGSL spelling (Rule 11.10).
- The manifest follows `reflect()` (Rule 11.10, Rule 12.7). Each attribute of `GpuVertexAttr` gets `emittedGlsl`, and also `emitted`, which Rule 11.10 already promises and the manifest lacks (F15). A consumer that has only the manifest JSON stays where #2158 left it without this. Question 9 asks.
- A yes amends Rule 3.4 for a vertex attribute (F17). Question 9 says so.

Before and after, `vertex.attributes[0]` of the repro:

```jsonc
// before
{ "name": "position", "emitted": "position", "location": 0, "type": "vec2<f32>", "offset": 0 }
// after
{ "name": "position", "emitted": "position", "emittedGlsl": "a_position", "location": 0, "type": "vec2<f32>", "offset": 0 }
```

The GLSL declares `layout(location = 0) in vec2 a_position;`.

#### P3. A sampler has no GLSL name, and the pairs are listed (issue #2159)

- `BindEntry.emittedGlsl` becomes optional: `emittedGlsl?: string`. It is absent on a `resourceKind: 'sampler'` entry, which covers a plain and a comparison sampler, because the GLSL declares no uniform for either (F6). It is present on every other kind, including a `texture` and a `storage-buffer` (the data texture's name). A storage texture has no GLSL form at all, and the GLSL emit refuses it. Its entry keeps `emittedGlsl`, because the name is the one a host would use were the form supported, and reflection describes the module and not an emit. `PackBinding.emittedGlsl` follows in the same way, which is the type change to the manifest. Nothing is released (OD-6).
- `Reflection` gets `samplerPairs: readonly SamplerPair[]`, always present, empty when no call pairs a texture with a sampler. It also gets `pairsUnknown?: true` (below).

```ts
export interface SamplerPair {
  readonly entry?: string; // the authored name of the entry whose calls make the pair (F12); absent for a module with no entry
  readonly texture: string; // the texture binding's authored name
  readonly sampler: string; // the sampler binding's authored name
  readonly glsl?: string; // the combined uniform the GLSL declares for the pair; absent where the GLSL emit refuses the texture (more than one sampler)
}
```

- A row exists for each (entry, texture, sampler) triple that the calls of an entry make (F12). A pair that two entries make has two rows. The pair comes from `texturePairs` with `comparison = true`, so a depth texture pairs with its comparison sampler, and a call through a helper's parameters or a `let` alias pairs as the writer reads it (F7).
- `glsl` is absent on each row of a texture that has two samplers in one entry, since the GLSL emit refuses that entry (F7, `TS8015`) and declares no uniform for it. A row must not name an undeclared uniform. Everywhere else `glsl` is the GLSL spelling of the texture, the texture entry's `emittedGlsl`. It is read from the same plan the texture entry reads. It is not recomputed. The field is redundant with a join of `texture` to `bindGroups`. It stays because the consumer's complaint (#2159) is that it cannot find the uniform, and a row that names the uniform needs no join. A test holds the two equal.
- All three cases are representable.
  - One texture, one sampler: one row.
  - Two textures, one sampler (the pilot's smoke): two rows with the same `sampler` and a different `texture` and `glsl`. GLSL fuses the sampler into each texture's own uniform, so the program declares two uniforms. Both emit.
  - One texture, two samplers: two rows with the same `texture` and no `glsl`. `reflect()` is target-neutral and reports both rows. The WGSL emits. The GLSL emit refuses with the sentence of F7, and the consumer can see why from the rows.
  - A depth texture with a comparison sampler: one row. `glsl` names the `sampler2DShadow` uniform.
- Unpaired handles have no row: a texture that is only loaded, and a sampler that no call uses. Both stay in `bindGroups`.
- A module with a `raw` statement in what its entries reach is opaque (`sampledTextures` returns `undefined`). The pairs of an entry that reaches such a statement are unknown, and `reflect()` does not guess them (OD-13: a guess can show a refusal that the real program does not have).
  - `samplerPairs` has no row for an entry that reaches a `raw` statement. The rows of every other entry stay exact.
  - `Reflection` gets `pairsUnknown?: true`. It is present when at least one entry reaches a `raw` statement, and absent otherwise. It is one flag of the whole `Reflection`, not a member of a row or of an `EntryInfo`.
  - A consumer reads the flag so: where it is present, an entry with no row has pairs that are unknown or none, and the record does not tell which. Where it is absent, an entry with no row has no pair. The cost: with the flag present, the consumer cannot tell which entry reached the statement. A per-entry marker would tell it. Question 2 asks.
  - A module with no entry and a `raw` statement has no row and the flag.
- A module with no entry is read whole, as `sampledTextures` reads it, and its rows have no `entry`.

Before and after, the repro (`tex`, `smp`, one entry):

```jsonc
// before: bindGroups[0].entries, reduced
{ "name": "tex", "emittedGlsl": "tex", "resourceKind": "texture" },
{ "name": "smp", "emittedGlsl": "smp", "resourceKind": "sampler" }
// after
{ "name": "tex", "emittedGlsl": "tex", "resourceKind": "texture" },
{ "name": "smp",                       "resourceKind": "sampler" }
// and, new, at the top level of the reflection
"samplerPairs": [ { "entry": "fs", "texture": "tex", "sampler": "smp", "glsl": "tex" } ]
```

#### P4. `Reflection.structs` (issue #2160)

`Reflection` gets `structs: readonly ReflectedStruct[]`, always present.

```ts
export interface ReflectedStruct {
  readonly name: string; // authored
  readonly emitted: string; // the WGSL spelling (Rule 11.10)
  readonly uniform?: StructLayout; // std140, where that layout is valid
  readonly storage?: StructLayout; // std430, where that layout is valid
}
```

- The list holds each struct of the module (`module.structs`) that is not only the interface of an entry. A struct that has a field with `location` or a builtin is an entry's IO struct. `entries[].io` flattens it, and the GLSL emit does not declare it. It is left out.
- The manifest's `structs[]` entry gets the same `uniform` and `storage` members, so that a consumer with only the manifest JSON has the offsets of a helper-only module (F7). Question 8 asks. The closed pull request #2164 proposed the same.
- The list holds a struct that no binding names. A helper-only module gets its `Params` (F8). A struct that a binding names appears here and in `uniforms` or `storage`, with equal layouts.
- The list leaves out the structs the compiler makes (F9): `_Pad16_*`, `DF64Vec*` and `DF64Mat*`. This is a choice of this draft. The reason: they are not the author's, a plain consumer fills memory by the author's struct, and their bytes are the bytes of the author's field, which `FieldLayout` already gives (an `array<f32, 4>` has stride 16 with or without the wrapper). A field of an emulated-double type has no `shape` (P5). Question 3 asks whether the list should hold them.
- `uniform` is present when the struct has a valid std140 layout. `storage` is present when it has a valid std430 layout. A layout is valid when each field is host-shareable under that rule: no `bool` (WGSL refuses it in host-shareable memory), no handle type, no two-row matrix under std140 (`twoRowStd140Reason`), and no runtime-sized array under std140. A struct with a runtime-sized array as its last field has `storage` and no `uniform`. The implementation tests these facts and does not catch an exception.
- A nested struct is listed too, so that `FieldShape` of kind `struct` (P5) always resolves by `name`.
- `Params` of the repro has both layouts. Measured 2026-12-09 with `wgslLayout` on `main` @ `1735215e`: its std140 size and its std430 size are both 96, with the same offsets. The example below shows the std140 layout only. The two layouts are not always equal: #2162's `Params` has size 208 under std140 and 160 under std430 (F14). A record with one layout would give a consumer that fills a storage buffer a wrong offset for `m` (192 against 144). This is why both are listed.

Before and after, the helper-only module of #2160 (`reflect(r.module)`):

```jsonc
// before
{ "uniforms": [], "storage": [], "bindGroups": [] }
// after, reduced to the std140 layout of Params
{ "uniforms": [], "storage": [], "bindGroups": [],
  "structs": [ { "name": "Params", "emitted": "Params",
    "uniform": { "name": "Params", "emitted": "Params", "size": 96, "align": 16, "fields": [
      { "name": "origin",    "type": "vec2<f32>",        "offset": 0,  "size": 8,  "align": 8  },
      { "name": "planeInfo", "type": "array<vec4<i32>,4>", "offset": 16, "size": 64, "align": 16 },
      { "name": "A",         "type": "vec4<f32>",        "offset": 80, "size": 16, "align": 16 } ] },
    "storage": { "name": "Params", "emitted": "Params", "size": 96, "align": 16, "fields": [ "…the same three fields" ] } } ] }
```

The numbers above are the measured `wgslLayout` output. The implementing pull request measures them again (see the validation record). The `emitted` and `shape` members of each field are left out of the example for space.

#### P5. `FieldLayout.shape` (issue #2162)

`FieldLayout` gets `shape?: FieldShape`. The string `type` stays, and it is still the type key that `StructLayout`, `VertexAttr` and `EntryIoField` share. `FieldShape` uses the words of `PackLayout` (F13), so that `reflect()` and the manifest describe one shape in one vocabulary (Rule 12.7). The issue asked for other words (`elementType`, `count`, `scalar`, `components`). Question 7 asks which words hold.

```ts
export type FieldShape =
  | { readonly kind: 'scalar'; readonly type: 'f32' | 'i32' | 'u32' }
  | { readonly kind: 'vector'; readonly type: 'f32' | 'i32' | 'u32'; readonly size: 2 | 3 | 4 }
  | {
      readonly kind: 'matrix';
      readonly columns: 2 | 3 | 4;
      readonly rows: 2 | 3 | 4;
      readonly columnStride: number; // bytes from one column to the next
    }
  | {
      readonly kind: 'array';
      readonly element: FieldShape;
      readonly length: number | null; // null for a runtime-sized array, as in PackLayout
      readonly stride: number; // bytes from one element to the next
    }
  | { readonly kind: 'struct'; readonly name: string } // a name in `Reflection.structs`
  | { readonly kind: 'atomic'; readonly type: 'i32' | 'u32' };
```

- `struct` and `atomic` differ from `PackLayout`. `PackLayout` inlines a struct with its fields and offsets, and has no atomic. `shape` names a struct, since `Reflection.structs` lists it (P4). The manifest keeps its own `PackLayout` and is not changed by P5.
- The name `shape` is a choice of this draft. `FieldLayout` has no other member of that name. `WorkgroupShape` is a different type of a different record.
- `columnStride` is `PackLayout`'s word. A consumer that fills a `mat3` cannot do it from `columns` and `rows` alone, because a column of a `mat3` takes 16 bytes. Without the number the consumer would rebuild `typeLayout`'s rule, which is the parsing that #2162 asks to remove.
- `array.stride` is the number `typeLayout` already computes and does not publish (F10). The size of the field is `length * stride` for a sized array.
- A field of an emulated-double type (`f64` and its vectors and matrices) has no `shape`. Their bytes are the emulation's (F9), and no plain consumer owns them. This is why `shape` is optional.
- The implementation builds `shape` from the `ShaderType` that `typeLayout` already reads, in the same function, so that the number and the shape cannot disagree. A test walks every field of the layout corpus and checks `shape` against `size`, `align` and the `type` key.

Before and after, `reflect(r.module).uniforms[0].fields` of #2162's `Params`, two fields:

```jsonc
// before
{ "name": "ops",    "emitted": "ops",    "type": "array<vec4<i32>,8>", "offset": 0,   "align": 16, "size": 128 },
{ "name": "ranges", "emitted": "ranges", "type": "array<f32,4>",       "offset": 128, "align": 16, "size": 64 }
// after
{ "name": "ops",    "emitted": "ops",    "type": "array<vec4<i32>,8>", "offset": 0,   "align": 16, "size": 128,
  "shape": { "kind": "array", "length": 8, "stride": 16,
             "element": { "kind": "vector", "type": "i32", "size": 4 } } },
{ "name": "ranges", "emitted": "ranges", "type": "array<f32,4>",       "offset": 128, "align": 16, "size": 64,
  "shape": { "kind": "array", "length": 4, "stride": 16,
             "element": { "kind": "scalar", "type": "f32" } } }
```

The consumer reads the stride 16 of `ranges` from the record. Before, it inferred it as `size / count`.

### Not in this proposal

- N1. `EntryIoField` has no GLSL spelling of a varying. GLSL links varyings by name, and a field's GLSL spelling can differ from the WGSL one (the `members` table of the spelling plan). A consumer that attaches its own vertex stage reads `emitted`, the WGSL name. The pilot's issue says the attribute name "matters less". The varying name is the same gap one level up. Question 4 asks whether to add `EntryIoField.emittedGlsl` in this proposal. The recommendation is to add it, because the same fix reads the same plan.
- N2. A GLSL struct or field spelling. Rule 3.4 says the record of a struct or a field carries `emitted` only (Proposal 0070, D3). That stands for the struct and the field of the author's own types. It does not stand for an entry input or output and a vertex attribute, which are parameters or fields of an entry's interface. P2 and Question 4 ask to give those records `emittedGlsl`. A yes amends 0070 D3 for them (F17, Questions 4 and 9).
- N3. Support for a texture with two samplers on GLSL (F7), and for `linear` and `sample` interpolation on GLSL. Both are refused now, with a sentence. Neither is changed here.

### Schema and old readers

- `PACK_SCHEMA` goes from 3 to 4 (Rule 11.10). P1 changes the type of `PackIo.interpolate` from a string to a tuple. P3 makes `PackBinding.emittedGlsl` absent on a sampler. Each is a change of an existing field, so it is not additive.
- A reader of schema 3 that is the program runtime refuses a schema-4 manifest with a `TypeError` that names both numbers (`src/runtime/program.ts:471`, the check is an equality). A plain consumer has no such check. It reads `interpolate` as a string and finds an array, and it reads `emittedGlsl` of a sampler and finds nothing. Nothing is released (OD-6), and the committed manifests are regenerated.
- Precedent: change 0151 D2 bumped the schema from 2 to 3 for an `emittedGlsl` that became always present, for the reason that a refusal is safer than a silent misbind. The owner approved it on 2026-11-25. The same reason holds here.
- `reflect()` has no schema number. A reader of the old `reflect()` shape reads the members it knows and ignores the new ones: `interpolate` on `EntryIoField`, `emittedGlsl` on `VertexAttr`, `samplerPairs`, `structs` and `shape`. The one change it can see is the absent `emittedGlsl` of a sampler.
- An additive variant keeps the number at 3. It keeps the string in the manifest (Question 1, option) and flags the sampler (Question 5, option). It costs two spellings of interpolation and a record that names a name that does not exist.
- No option removes or renames a field.

## Why

The pilot gives a plain consumer three files: the GLSL, the WGSL and the JSON. A consumer that reads the JSON only has to choose names and sizes by itself in four places. Each place was found by a failed lookup, a hard-coded table or a regex.

- For #2158, the varying contract has to be read back out of the shader text. A host that attaches its own vertex stage needs it.
- For #2159, `gl.getUniformLocation(p, "smp")` is `null`, although the JSON gives `"emittedGlsl": "smp"`. The JSON promises a name that does not exist. The consumer also hard-coded its pairs.
- For #2160, a host that embeds the helpers borrowed offsets from a different build.
- For #2162, a consumer fills a UBO by parsing `array<vec4<i32>,8>`, which ties it to TypeShade's type notation.

Each fact is already known to the compiler. The writers and the layout engine use it. The change publishes it.

### Alternatives

- A1. Leave the facts in the manifest and not in `reflect()`. The manifest has the authored interpolation only (F1), and it is a larger object that a plain consumer must also parse. `reflect()` is the target-neutral record that the issues name. The manifest follows `reflect()` (P1).
- A2. For P3, a field `fusedInto: "tex"` on the sampler entry (the issue's second wording). It holds one texture and cannot represent two textures with one sampler from the sampler's side, or two samplers with one texture from the texture's side. A list can.
- A3. For P3, keep `emittedGlsl` on a sampler and document that GLSL ignores it. The issue's own words reject this: the JSON promises a name that does not exist. An absent field states the truth.
- A4. For P4, add structs only when a binding names them, as `uniforms` does. This leaves #2160 open: the helper-only module has no binding.
- A5. For P5, replace the string `type` by the structured one. The key is shared by four records and read by the manifest's packer. A removal is a larger change with no consumer asking for it.
- A6. For P2, document `a_<name>`. The writer allocates a different name when one collides (F5). A documented rule would be wrong for those names, and a host that binds by name fails then.

- A7. For P3, keep the field on a sampler and flag it (`fusedInGlsl?: true` beside `emittedGlsl`), or type it `string | null`. The flag is additive and needs no schema bump on its own account. The record still names a uniform that does not exist, with a flag that says so. `string | null` reshapes the same two exports as P3 and bumps the schema as P3 does. P3 states the truth by absence, and the consumer's complaint is the name that does not exist.
- A8. For P3, put `samplerPairs` on `EntryInfo` instead of a top-level list with an `entry` member. The same data, in the place where the fact belongs (F12). It costs a second list for a module with no entry, which has no `EntryInfo`. The top-level list serves both with one shape.
- A9. For P5, the issue's own words (`elementType`, `count`, `scalar`, `components`). They make a second vocabulary beside `PackLayout` (F13), with a mapping that a reader must learn.

### Related work in flight

Five open pull requests change GLSL names or the files this proposal edits. None conflicts in meaning.

- #2135 (respell an entry parameter named like a GLSL writer helper) edits `src/core/spelling-plan.ts`, the place that may carry the vertex attribute decision.
- #2137 (give each name the GLSL writer declares a fresh spelling) adds a new file for the names of the GLSL writer.
- #2144 (give an authored module name `_dispatch` a fresh GLSL spelling) edits the host kernel GL files of `src/core/`.
- #2145 (fix compiler temporaries that take an authored name) edits the front end's temporary names.
- #2155 (0174 M1) edits `src/__api__/surface.md`. The rebake of `surface.md` in the implementing pull request will conflict with it. The conflict is mechanical. It is no semantic overlap.

These pull requests make the GLSL name of an attribute or of a combined sampler uniform something that `a_` + the authored name does not give. This is the reason for the rule of P2 and P3: `VertexAttr.emittedGlsl` and `SamplerPair.glsl` are read from the writer's actual decision and are never recomputed.

## Owner's decisions

This proposal rests on these entries of `docs/owner-decisions.md`. It reverses none. The review of 2026-12-09 checked it against OD-1 to OD-18. OD-1, OD-2, OD-4 (applied in the questions below), OD-5, OD-7, OD-8, OD-10, OD-12, OD-16 and OD-18 do not bear on it, except where named here.

- OD-3 (the language stays small; the compiler's work is not pushed onto the author). The proposal adds no construct. Each field is a fact the compiler knows and publishes, so a consumer does not rebuild it.
- OD-6 (nothing is released yet). The type change of `BindEntry.emittedGlsl` and `PackBinding.emittedGlsl`, and the manifest schema number 4, owe no warning release.
- OD-9 (a program need not translate one-to-one). The pairing of P3 is the compiler's own fusion of a texture and a sampler on GLSL. The proposal reports it and does not ask the author to write it.
- OD-11 (a feature WebGL2 lacks is TypeShade's work). The proposal states a refusal of the GLSL emit (a texture with two samplers, `linear`, `sample`) as "not supported yet", with the existing sentence. It does not call it impossible, and it changes no refusal.
- OD-13 (nothing is dropped with no word). A sampler record that names a uniform the GLSL does not declare, and an integer varying whose `flat` the record omits, leave a fact out with no word. P1 and P3 state each one.
- OD-15 (the WebGL2 tier reaches parity). A texture with two samplers is refused on the GLSL emit today, and parity needs it to work. P3 lists both rows, so the gap shows, and N3 leaves the fix to other work.
- OD-14 (what stays with the owner). The proposal adds no author-facing name and no construct. It changes what a host reads, so it follows the proposal path, and it shows the owner one example before and after for each part (OD-4).
- OD-17 (the agent decides a merge). The merge of the implementing pull requests follows `CLAUDE.md` (Merging).

## Why the compiler cannot do it

Not applicable: this proposal adds no author-facing name, rule for authors, diagnostic code or surface form. It adds host-facing fields to `reflect()` and the manifest. The compiler does this work, and the author writes nothing new.

## What it touches

### Front matter

- `rules` `3.4`. The sentence "the record of a binding or of an override carries that spelling as `emittedGlsl`, which equals `emitted` where the two spellings agree" gains the exception of a sampler, and the record of a vertex attribute carries `emittedGlsl` as well. Before: "The record of a struct or of a field carries `emitted` only (Proposal 0070, D3)." After: the same sentence, "except the record of an entry input or output and of a vertex attribute, which also carries `emittedGlsl`, the GLSL spelling (Proposal 0175)" (Questions 4 and 9; a yes amends 0070 D3 for these records, F17).
- `rules` `6.8`. The vertex layout that `reflect().vertex` reports gains the GLSL name of each attribute, and `reflect()` reports the layout of every struct, not only of a bound one.
- `rules` `11.10`. The manifest schema number goes from 3 to 4. Each varying carries its effective interpolation. A sampler binding has no `emittedGlsl`. The texture-sampler pairs the text names stay as they are. The text of an interpolation says that `first` holds on a plain WebGL2 consumer only where it sets `WEBGL_provoking_vertex` (OD-13). A vertex attribute carries `emitted` and `emittedGlsl` in the manifest (F15).
- `surface` `62` (a name a target reserves) says that a binding carries `emittedGlsl` "always". It changes for a sampler, and it adds the vertex attribute.
- `surface` `69` (running a compiled program) quotes the manifest's schema number and its binding record.
- `exports`:
  - `Reflection` gains `samplerPairs` and `structs`.
  - `BindEntry` makes `emittedGlsl` optional.
  - `VertexAttr` gains `emittedGlsl`. The manifest's vertex attribute (`GpuVertexAttr`, reached through `PackEntry`; it is not exported itself) gains `emitted` and `emittedGlsl`.
  - `PackEntry` changes through its members: `inputs` and `outputs` carry `PackIo` with `interpolate` as a tuple (and `emitted` named in the type, F16, and `emittedGlsl` if Question 4 is yes), and `vertex` carries `GpuVertexAttr`. `PackIo` is not exported itself.
  - `EntryIoField` gains `interpolate`, and `emittedGlsl` if Question 4 is yes.
  - `FieldLayout` gains `shape`.
  - `Pack` changes its `schema` literal to 4, and its `structs[]` entries gain `uniform` and `storage` (Question 8).
  - `PackBinding` makes `emittedGlsl` optional.
  - `SamplerPair`, `ReflectedStruct`, `FieldShape` and `Interpolation` are new, each exported from `typeshade` as the types around them are.
- `exports-removed`, `codes`, `examples` and `names` are empty. No diagnostic changes, and no example of `examples/` changes.

`scripts/changes.ts` checks rules, surface sections, exports, codes, examples and names, as it states. It declares no list of files. The list below is the work this proposal owes, so that a reviewer can read what the implementation touches.

### Work owed, by part

- P1. Add `interpolate` to `ioField` in `src/core/reflect.ts`, from the same `StructField.interpolate` and `FuncParam.interpolate` that the writers read. The value is `canonicalInterpolation` split into two members, and `isIntegerVarying` gives `flat`. `ioOf` in `src/core/manifest.ts` drops its own reading and passes the field through. `PackIo.interpolate` in `src/core/manifest-types.ts` takes the `Interpolation` type. `PACK_SCHEMA` becomes 4. The committed manifests and the benchmark artifacts that hold schema 3 are regenerated, as Proposal 0151 did.
- P2. Put the vertex attribute allocation (`allocateInputNames`) behind one call that `emitGlslEntry` and `reflect()` share. Its inputs today include the writer's `globals`. A caller that has less than the writer gives a different name for a colliding attribute. If #2135 moves the decision to the spelling plan, `reflect()` reads the plan, and the writer reads it as well. Add a test that compares `VertexAttr.emittedGlsl` with the `in` declarations of the emitted GLSL for a module with a colliding name, a name that starts with `_` and a reserved word.
- P3. Make `emittedGlsl` optional in `src/core/reflect/bind-entry.ts` and write it only for a kind that is not `sampler`. Add `samplerPairs`, from a new function beside `sampledTextures` in `src/core/passes/texture-pairs.ts` that shares its reach and its `raw` handling. The internal readers of `emittedGlsl`:
  - `src/runtime/gl-draw/render-programs.ts` reads `b.emittedGlsl` at the texture slot (line 182) and at the data slot (line 200). Both are `PackBinding` records of a texture or a storage buffer, which keep the field. The type is now `string | undefined`, so each read needs the field proven present. The reader may read it from the texture and data records only. It adds no `??`, since Proposal 0151 removed that choice from the readers.
  - `src/core/manifest.ts` copies the field at lines 430 and 442 and reads the override's at 766. The copy keeps the field absent for a sampler.
  - `src/core/manifest-types.ts` declares `PackBinding.emittedGlsl` (line 182). `PackOverride.emittedGlsl` (line 247) stays required.
  - `src/core/host-pack-binding.ts` writes it for every binding at line 33 (`packBindingOf`). The sampler form omits it.
  - `src/core/console-slot-names.ts`, `src/runtime/host/error-slot.ts` and `src/runtime/limits.ts` write it on a buffer. They keep it.
  - `scripts/bare-uniform-cases.ts` reads it at line 186 for the `_fp64` guard, a texture. It keeps it, and its read needs the same proof of presence.
  - A search for further readers (`manifest-types.ts` consumers, `typeshade/runtime`, the CPU host) is part of the first step of the implementation. This list is what the search found on 2026-12-09.
- P4. Add `structs` to `reflect()`. Add one predicate for "this struct has a valid layout under this rule" beside `typeLayout` in `src/core/reflect/layout.ts`, so that `reflect()` does not catch an exception to learn it. The `uniforms` and `storage` lists stay as they are.
- P5. Build `shape` in `structLayout` from the `ShaderType` that `typeLayout` reads. The `StructLayout` that `wgslLayout` returns gets `shape` too, since it is the same record.
- The file-size rule (400 lines for a file of `src/` that is not a test) applies. `src/core/reflect.ts` has 305 lines and `src/core/reflect/layout.ts` 262, so the implementation may need a move first (`CLAUDE.md`, File size). Types go to a types file of `src/core/reflect/`.
- The bundle budgets: `reflect()` is in the compiler bundle. The implementing pull request measures `scripts/bundle-budget.json` and follows OD-18 and the rule of the bundle budget if a number rises. <!-- doc-refs: skip — the budget file is gone since 2026-12-24 (OD-18) -->
- Tests read both halves (`CLAUDE.md`, A test reads both halves). These fields are not something an author writes, so no language service assertion applies. Each part has a test that compares the field with the emitted text of both targets (P1 and P2: the GLSL and WGSL declarations; P3: the `uniform` lines; P4 and P5: the offsets of `wgslLayout` and of the compile gate's measurement of Tint).

### Draft impact estimate

- Known impact, technical. Four additive fields on `reflect()` and two optional-type changes. The manifest changes shape in `PackIo.interpolate` and in the optionality of `PackBinding.emittedGlsl`, and its schema number rises to 4.
- Known impact, compatibility. A reader of schema 3 refuses a schema-4 manifest. Nothing is released (OD-6). Committed manifests are regenerated.
- Known impact, dependencies. #2135, #2137, #2144 and #2145 may change the file that P2 reads. The order of merges decides which pull request rebases.
- Estimate, unknown. No effort or duration estimate is made. The basis would be the implementation's first measurement of the readers above.
- Decisions to resolve before acceptance: Questions 1 to 9 below.

### Questions for the owner

Each item gives the action, the reason, the risk and whether it can be undone. The recommendation is first.

1. The manifest follows `reflect()` for interpolation, and the schema number goes to 4.
   - Action: `PackIo.interpolate` becomes the `Interpolation` tuple on every varying, and `PACK_SCHEMA` becomes 4.
   - Reason: two shapes of one name in two records is a drift, and `ioOf` would leak the tuple otherwise (P1).
   - Risk: a stored schema-3 manifest fails the new reader and is regenerated. The cost is one regeneration.
   - Undone: yes, by a later schema bump.
   - Option: keep the string in the manifest and strip the tuple in `ioOf`. It saves the schema change and keeps two spellings.
2. An entry that reaches a `raw` statement has no row, and `Reflection.pairsUnknown` says so.
   - Action: `samplerPairs` has no row for such an entry, and `Reflection` gets `pairsUnknown?: true`.
   - Reason: a guessed product can show a refusal that the real program does not have (OD-13).
   - Risk: where the flag is present, a consumer cannot tell which entry reached the statement, and an entry with no row has pairs that are unknown or none. One new name.
   - Undone: yes.
   - Option (the first draft): list every texture with every sampler of its kind for such an entry. It agrees with `sampleType` and can show a refusal that does not exist.
   - Option: leave `samplerPairs` empty for such a module with no marker. A consumer cannot tell why.
3. `Reflection.structs` leaves out the compiler-made structs (`_Pad16_*`, `DF64*`) and the entry IO structs.
   - Action: list the author's structs that are not only an entry's IO.
   - Reason: P4 gives the reasons. The bytes of the author's fields are already complete.
   - Risk: a consumer that wants the wrapper struct's name reads the WGSL text.
   - Undone: yes, by adding the entries later.
   - Option: list everything the WGSL declares, with the layouts of the compiler's structs.
4. `EntryIoField.emittedGlsl` joins this proposal (N1). A yes amends a decision of the owner.
   - Warning: Rule 3.4 now says "The record of a struct or of a field carries `emitted` only (Proposal 0070, D3)", and the owner decided 0070 D3 on 2026-10-13. A yes changes the sentence for entry inputs and outputs.
   - Rule 3.4, before: "The record of a struct or of a field carries `emitted` only (Proposal 0070, D3)."
   - Rule 3.4, after: "The record of a struct or of a field carries `emitted` only (Proposal 0070, D3), except the record of an entry input or output and of a vertex attribute, which also carries `emittedGlsl`, the GLSL spelling (Proposal 0175)."
   - Action: add the GLSL name of each varying beside `emitted`, in `reflect()` and in the manifest's `PackIo`.
   - Reason: GLSL links a varying by name, and the pilot attaches its own vertex stage.
   - Risk: one more field, read from the plan that P2 reads. The owner changes a past decision of 2026-10-13.
   - Undone: yes.
   - Option: leave it for a later proposal, and keep N1 open.

5. A sampler record has no `emittedGlsl` (P3, F11).
   - Action: `BindEntry.emittedGlsl` and `PackBinding.emittedGlsl` become optional and are absent on a sampler.
   - Reason: the GLSL declares no uniform of that name, and an absent field states it. This amends "always present" of surface §62 and change 0151 P1.
   - Risk: a reader that passes the field to `getUniformLocation` without a check gets `undefined` for a sampler, which fails at the lookup it already failed.
   - Undone: yes, by a later schema bump.
   - Option: keep the field and add `fusedInGlsl?: true` (A7). It is additive and the schema number does not need it. The record still names a name that does not exist.
6. `samplerPairs` rows carry `entry` (F12).
   - Action: a row says which entry makes the pair, and a pair that two entries make has two rows.
   - Reason: a consumer sets a sampler state on the program of one entry, and a module-wide union shows a texture with two samplers where each entry has one.
   - Risk: one more name, `entry`.
   - Undone: yes.
   - Option: put the list on `EntryInfo` (A8).
7. `FieldShape` uses the words of `PackLayout` (P5, F13).
   - Action: `length`, `stride`, `element`, `type`, `size`, `columns`, `rows`, `columnStride`.
   - Reason: one vocabulary in `reflect()` and the manifest.
   - Differences from `PackLayout`, so that the claim of one vocabulary is not read as identity: a `struct` is a name that `Reflection.structs` resolves, where `PackLayout` inlines the fields. `atomic` is new. `f64` is not in `FieldShape`, since an emulated double has no `shape`. `vector.size` is a count of components, and `FieldLayout.size` is a size in bytes, so the word `size` has two meanings in one record.
   - Risk: the issue's author sees other words than the ones asked for (`count`, `components`, `scalar`, `elementType`).
   - Undone: yes.
   - Option: the issue's words (A9).
8. `Reflection.structs` lists both layouts, `uniform` and `storage` (P4, F14).
   - Action: a struct carries each layout that is valid under its rule.
   - Reason: Rule 6.8 makes a layout depend on the address space, and #2162's `Params` has two different sizes.
   - Risk: repeated data where the two layouts are equal.
   - Undone: yes.
   - The manifest's `structs[]` gets the same members, so a helper-only module has offsets in the manifest too. Without it the manifest still has no offset for such a struct.
   - Option: std140 only. It is wrong for a consumer that uses the struct in a storage buffer.
   - Option: `reflect()` only. The manifest keeps names and types for a struct with no binding.

9. `VertexAttr.emittedGlsl`, and the manifest's attribute gets `emitted` and `emittedGlsl` (P2, F15). A yes amends a decision of the owner.
   - Warning: Rule 3.4 says a struct and a field carry `emitted` only (0070 D3, decided on 2026-10-13). A yes gives a vertex attribute `emittedGlsl`. The sentence after is the one of Question 4.
   - Action: add `emittedGlsl` to `VertexAttr` and to the manifest's `GpuVertexAttr`, and add `emitted` to `GpuVertexAttr`.
   - Reason: the writer decides the name, and a consumer with only the manifest JSON needs it. `emitted` closes an existing deviation from Rule 11.10.
   - Risk: low. The owner changes a past decision of 2026-10-13.
   - Undone: yes.
   - Option: `reflect()` only. The manifest keeps no GLSL name for an attribute, and the deviation of F15 stays.
   - Option: make no change. #2158 says binding by location works.

The new names that a host reads are `interpolate`, `Interpolation`, `emittedGlsl` on `VertexAttr`, `GpuVertexAttr` and (Question 4) `EntryIoField` and `PackIo`, `emitted` on `GpuVertexAttr`, `pairsUnknown` (Question 2), `samplerPairs`, `SamplerPair` and its members `entry`, `texture`, `sampler` and `glsl`, `structs`, `ReflectedStruct` with `uniform` and `storage`, `shape` and `FieldShape`. Questions 1 to 9 ask for them. An answer to a question covers the names it holds (OD-14).

### Independent review record

- Reviewer: a Claude Code agent, Sonnet, which did not write this draft. A session of the owner (Opus) wrote the draft at `da35e4ec`. The reviewer also wrote a separate proposal 0175 on the same issues before it knew of this draft (PR #2164). That text was closed. The review below compares the two.
- Date: 2026-12-09, UTC.
- Revision reviewed: `da35e4ec` of branch `claude/brave-heisenberg-iaxohu-0175`, against `origin/main` at `1735215e`.
- Checks run: each file named in the facts was opened and each cited symbol was found. The programs of #2158, #2159, #2160 and #2162 were compiled, and `reflect()`, `packModule()` and `wgslLayout` were measured. `bun scripts/changes.ts`, `bun run docs:refs` and `bun run docs:impact` ran on the head of this branch.

Findings and answers:

1. R1. The draft did not say why pull request A for #2159 is empty (F6 gave the fact, no text said what the rules decide). Answer: fixed. F11 quotes the four sentences and names the two readings.
2. R2. P3 listed pairs for the module. A pair belongs to an entry, and a union over entries shows an unsupported texture where each entry is supported (measured, F12). Answer: fixed. Each row has an `entry`. A8 records the other place. Question 6 asks.
3. R3. P5 invented a second vocabulary beside `PackLayout`, which the manifest already uses for a bound buffer (F13). The draft did not mention it. Answer: fixed. `FieldShape` takes the words of `PackLayout`. A9 records the issue's words. Question 7 asks.
4. R4. P4 gave an example where the std140 and std430 layouts are equal, so it did not show why both are listed. Answer: fixed. P4 and F14 give #2162's `Params`, which has sizes 208 and 160.
5. R5. P5 gave one field in the example, and it was not the field the issue complains about (`ranges`, stride 16 from a size of 64). Answer: fixed. The example shows `ops` and `ranges`.
6. R6. The questions did not ask for the choices that change an existing field or add a record (the absent `emittedGlsl`, the `entry` member, the vocabulary of `shape`, the two layouts). OD-14 keeps a new name that a host reads with the owner. Answer: fixed. Questions 5 to 8 and the list of new names.
7. R7. The text had no section on the schema number and on what a reader of the old schema does. Answer: fixed. See "Schema and old readers".
8. R8. Citations of `assembly.ts` were off by about 10 lines (the sampler skip is at lines 177-179 and the texture declarations at 167-173). The reader of `PackIo` (`entry-checks.ts`) was confirmed to ignore `interpolate`. Answer: fixed for the line numbers. The other citations were checked and hold: `varying-interpolate.ts`, `entry-builtins.ts` (`glslInterpolation`), `entry.ts:156-163`, `render-programs.ts:182` and `:200`, `host-pack-binding.ts:33`, `scripts/bare-uniform-cases.ts:186`.
9. R9. P1 could use `emittedInterpolation` (`src/core/passes/varying-interpolate.ts`), which already answers "what a varying is emitted with" including `flat` for an integer, together with `canonicalInterpolation`. Answer: kept for the implementation. The draft names `canonicalInterpolation` and `isIntegerVarying`, which give the same value. The implementing pull request chooses.
10. R10. Against Rule 3.4, 6.8 and 11.10 and OD-1 to OD-18: no entry is reversed. OD-13 and OD-15 bear on P1, P3 and N3 and are now cited. Rule 3.4 and surface §62 say a struct and a field carry `emitted` only, and change 0151 A1 records the same for `VertexAttr`. P2 amends the sentence for `VertexAttr`. The "What it touches" section lists it. Answer: no change needed.
11. R11. The reviewer's own text recommended additive fields and schema 3, and the draft recommends schema 4. The draft's reason holds: P1 changes the type of an existing field and P3 removes a field from a record. Question 1 and Question 5 keep the additive variant as an option. Answer: kept, with the cost recorded in "Schema and old readers".

Open: the draft's front matter lists `exports` for new types that the implementation names (`SamplerPair`, `ReflectedStruct`, `FieldShape`, `Interpolation`). `scripts/changes.ts` passes. The `names` of the `emittedGlsl` family are not author-facing, so `names: []` stands.

**Second review.**

- Reviewer: a Claude Code agent, Opus, an independent reviewer of the orchestrating session. It did not write the draft and did not write the first review.
- Date: 2026-12-09, UTC. Revision reviewed: `9337a765`. It re-measured every measured fact above, and each holds.
- The orchestrating session relayed the findings. The agent that holds this proposal fixed them in one commit.

Findings and answers:

1. B1 (blocking). Question 4 recommended `EntryIoField.emittedGlsl` while N2 said Rule 3.4 stands, and a yes amends 0070 D3, which the owner decided on 2026-10-13. Answer: fixed. F17 states it. Questions 4 and 9 say it in a warning and show the Rule 3.4 sentence before and after. N2 is reconciled. "What it touches" lists Rule 3.4 with the sentence.
2. B2 (blocking). The manifest had no twin for P2, and its attributes carry no `emitted` (F15). Answer: fixed. P2 extends to `GpuVertexAttr`, Question 9 asks, and F15 records the deviation from Rule 11.10. The front matter lists `PackEntry`. `PackIo` and `GpuVertexAttr` are not in `surface.md`, so they are named in the text and not in `exports`.
3. N-1. `SamplerPair.glsl` named an undeclared uniform where GLSL refuses. Answer: fixed. `glsl` is optional and absent on those rows.
4. N-2. The `raw` product could show a refusal the program does not have, and its link to `entry` was not stated. Answer: fixed. The product is per entry that reaches the statement, rows carry no `glsl`, and Question 2 has the option `pairsUnknown`.
5. N-3. `FieldShape` is not `PackLayout`'s vocabulary exactly. Answer: fixed. Question 7 lists the differences.
6. N-4. `first` needs `WEBGL_provoking_vertex` on a plain WebGL2 consumer. Answer: fixed. The Rule 11.10 text in "What it touches" says so (OD-13).
7. N-5. `PackIo` declares no `emitted`. Answer: recorded as F16.
8. N-6. Cite 0151 D2. Answer: fixed in "Schema and old readers".
9. N-7. The manifest `structs[]` has no offsets. Answer: fixed. P4 and Question 8 give the manifest the same members.
10. N-8. The downstream search result. Answer: fixed in "What it owes downstream".

### Approval and plan record

- Decision: the owner answered Questions 1 to 9 on 2026-12-09 with "추천대로". The orchestrating session showed each question in the conversation with its recommendation first, the Rule 3.4 sentence before and after, and the JSON before and after, and it wrote this record. The recommendation shown for each question is its first line (Action) above. For Question 2 that is the marker `pairsUnknown`, which the orchestrating session recommended after the second review in place of the draft's full product.
- What the answer decides: (1) the `Interpolation` tuple in `reflect()` and in the manifest, and `PACK_SCHEMA` 4; (2) `pairsUnknown` and no row for an entry that reaches a `raw` statement; (3) `Reflection.structs` holds the author's structs only; (4) `emittedGlsl` on `EntryIoField` and `PackIo`; (5) no `emittedGlsl` on a sampler record; (6) `entry` on each `samplerPairs` row; (7) `FieldShape` in the words of `PackLayout`; (8) the `uniform` and `storage` layouts in `reflect()` and in the manifest's `structs[]`; (9) `emittedGlsl` on `VertexAttr`, and `emitted` and `emittedGlsl` on the manifest's attribute.
- Amended decision: answers 4 and 9 amend Proposal 0070, D3 (decided by the owner on 2026-10-13) for an entry input or output and a vertex attribute. The owner saw the warning and the sentence of Rule 3.4 before and after. Answer 5 amends "always present" of surface §62 and of Proposal 0151, P1.
- Names: the answer covers each host-facing name that the list under "Questions for the owner" gives (OD-14).
- Evidence: this pull request, #2165. The merge with `status: accepted` records the acceptance (OD-14, change 4).
- Approved revision: the text of this pull request at its merge. The orchestrating session reads the final head.
- Scope: P1 to P5 with the nine answers. N3 and every item of "Not in this proposal" that no answer names stay outside.
- Responsibilities and dates: a new session implements the proposal. No date is agreed.
- Plan: "Work owed, by part". The implementing pull requests say `Change: 0175`, measure the bundle (OD-18) and report one example before and after to the owner after each merge.

### Amendment record, 2026-12-09 (delivery of P1 and P2)

The orchestrating session made these decisions under OD-17 while pull request #2168 delivered P1 and P2. Each one narrows a sentence of this proposal. The session reported each one to the owner in the conversation on 2026-12-09, before the merge of #2168. Where this record and an earlier sentence of this proposal differ, this record holds.

- A1. Which entry record carries `emittedGlsl`. Before (Question 4, "What it touches"): the record of an entry input or output carries `emittedGlsl`. After: the record of a varying of an entry carries it, that is a vertex output and a fragment input that have a `location`. `EntryIoField.emittedGlsl` and `PackIo.emittedGlsl` are present exactly where `interpolate` is present. Reason: a built-in (`position`, `front_facing`, `vertex_index`) has no declaration in the GLSL text, so it has no name to report.
- A2. The sentence of Rule 3.4. Before: "except the record of an entry input or output and of a vertex attribute, which also carries `emittedGlsl`". After: "except the record of a varying of an entry and of a vertex attribute, which also carries `emittedGlsl`". Answers 4 and 9 still amend Proposal 0070, D3, for these two records only.
- A3. `emittedGlsl` is optional on every record of P1 and P2. Before (P2): "`VertexAttr` gets `emittedGlsl: string`. It is always present." After: `VertexAttr.emittedGlsl`, `GpuVertexAttr.emittedGlsl`, `EntryIoField.emittedGlsl` and `PackIo.emittedGlsl` are present where the GLSL tier gives that entry a shader, and absent where it refuses the entry. `interpolate` stays in both cases. Reason: OD-13. A name for a refused entry is a name that no GLSL text declares. A module with a `linear` or `sample` varying, or with one texture and two samplers in one entry, is such a case.
- A4. One-sided refusal. When the GLSL tier refuses only the fragment entry, the vertex output keeps its name and the fragment input has none, and the reverse. This is a cost of A3.
- A5. The names of the two sides can differ. A vertex struct field `uv` and a loose fragment parameter `tex` at one location give `out vec2 uv;` and `in vec2 tex;`, and each record reports its own name. GLSL links by name, so that pair does not link on WebGL2. That limit is older than this proposal.
- A6. Cost of `reflect()`. `reflect()` runs the GLSL lowering to learn the names. Measured on 2026-12-09 at `819290cc` against `ae16584d`: 0.13 ms before and 2.1 ms after for one entry, 0.19 ms and 7.5 ms for 16 entries.
- Status: A1 to A6 are made part of the approved text by this amendment. The owner alone can change them back.

### Amendment record, 2026-12-09 (delivery of P4 and P5)

The orchestrating session made this decision under OD-17 and OD-13 while pull request #2172 prepared P4 and P5. Pull request #2177 replaced #2172 and delivered them. It reported the decision to the owner in the conversation on 2026-12-09.

- A7. A struct that holds an `atomic` has no `uniform` layout. Before (P4): the list of fields that make a layout invalid does not name `atomic`, so a struct with an `atomic` field got a `uniform` (std140) layout. After: a struct that holds an `atomic`, directly, in an array or in a nested struct, gets no `uniform` layout and keeps its `storage` layout. Reason: WGSL does not allow an atomic in the `uniform` address space. Measured with Tint on 2026-12-09: "'atomic' variables must have 'storage' or 'workgroup' address space".
- A8. Two forms that the list also does not name need no branch. Tint refuses an override-sized array as a field of a `uniform` or `storage` struct ("'array' with an 'override' element count can only be used as the store type of a 'var<workgroup>'") and an array of size 0 ("array count (0) must be greater than 0"). The front end refuses both sources with TS8002 before `reflect()` reads the module, so the predicate has no case for them.
- Status: A7 is made part of the approved text by this amendment. A8 is a measured fact, closed with no change.

### Amendment record, 2026-12-09 (reviews of P3, P4 and P5)

The orchestrating session made these decisions under OD-17 and OD-13 after the independent reviews of pull requests #2174 (P3) and #2172 (P4 and P5). Pull request #2177 replaced #2172 and carries its work. It reported each decision to the owner in the conversation on 2026-12-09.

- A9. `emitGlslEntries` keeps a `ValidationError` as a refusal only where `validate()` refuses the module that it was given. Before (A2): each `ValidationError` of the GLSL lowering was a refusal, so the entry had no `emittedGlsl`. After: where the given module passes `validate()`, the error is thrown again, from `reflect()` too. Reason: such an error is a defect of a lowering pass, and a silent refusal hides it. Delivered by pull request #2174.
- A10. A row of `samplerPairs` has `glsl` only where the emitted GLSL of the entry of the row declares that uniform. P3 says that a row must not name an undeclared uniform, and names one case, a texture with two samplers. The review found two more: the GLSL emit refuses the entry for another reason (a sampler that is passed to a helper, `linear` interpolation), and a sample call that is dead code. In each case the row stays and has no `glsl`. A module with no entry has no GLSL of an entry to read, so its rows keep the `emittedGlsl` of the texture. Delivered by pull request #2174.
- A11. `Reflection.structs` lists each struct of the module as the author wrote it, also one whose name begins with `DF64Vec`, `DF64Mat` or `_Pad16_`, and it never lists the `_Console` struct that the compiler makes for `console: 'gpu'`. The first delivery chose by name. Each `struct` name of a `FieldShape` resolves in `Reflection.structs`. Delivered by pull request #2177.
- A12. A struct that holds an array of arrays has no `uniform` layout. Before (P4): such a struct got a `uniform` (std140) layout. After: a struct that holds an array whose element is an array, at any depth, directly, in an array or in a nested struct, gets no `uniform` layout and keeps its `storage` layout. Reason: the compiler refuses the `uniform` binding of such a struct (`padUniformArrays`, surface §51, TS8015), and GLSL ES 3.00 has no array of arrays. The session of pull request #2172 measured Tint on 2026-12-09: Tint accepts `array<array<f32, 2>, 3>` and `array<array<vec4<f32>, 2>, 3>` as a field of a `uniform` struct. The layout follows the refusal of the compiler, not Tint. Delivered by pull request #2177.
- Cost recorded: the compiler refuses an array of arrays in a `uniform` where Tint accepts one. The refusal is older than this change, and this change does not move it. Whether it agrees with Rule 13.3 is an open item for a separate record.
- Status: A9 to A12 are made part of the approved text by this amendment.

### Configuration and validation record

This record does not yet apply. Delivery will require the accepted proposal revision, the implementing commits and pull requests, the delivered configuration and the observed results. The functional checks to run are: the unit tests of `reflect()`, of the manifest and of the GL runtime; the compile gate (Tint and WebGL2), which measures that the layouts and the declared names match the emitted text; `bun run reqs:sync` and `python scripts/doorstop-check.py -C` after the edit of Rules 3.4, 6.8 and 11.10; and the API surface bake. The document checks to run are `bun run docs:impact`, `bun run docs:refs` and `bun scripts/changes.ts`. The numbers in the example of P4 are measured again then. Required future evidence is not a completed result.

## What it owes downstream

- `typeshade.github.io`: the API reference pages of the seven changed types and the three new ones, in English and in Korean, say what this text says. The pages that quote surface §62 and §69 follow. The pages that print a manifest or a reflection and show `schema` 3 print 4. Search of 2026-12-09, code search only (the contents of the repository are not readable from this session): `typeshade/web` holds the API pages `bindentry.json`, `packbinding.json`, `overrideinfo.json`, `entryiofield.json`, `vertexattr.json`, `fieldlayout.json`, `structlayout.json`, `wgsllayout.json`, `reflection.json` and `packentry.json` (`apps/typeshade/content/api/ko/`), the guides `emitting-and-reflection.md`, `layouts-and-resources.md` and `migrating-a-glsl-shader.md`, and its `compiler-changes.md`, which names `EntryIoField` and `VertexAttr`. Its code reads `emittedGlsl` as the block name of a bare uniform (apps/typeshade/src/lib/bare-uniform.ts, a binding that is not a sampler) and binds a vertex attribute by `a.location` (apps/typeshade/src/lib/shader-runtime-webgl2.ts, unaffected). playground/cpu-program.ts and playground/reflection-view.ts read `reflect()` results, and their use of the new members is unchecked. At acceptance the responsibility is assigned. Its pin pull request fails until `compiler-changes.md` records 0175.
- `vscode-typeshade`: the skill's text on reflection and the manifest follows. The search of `typeshade/vscode-typeshade` on 2026-12-09 found no file that names `reflect` or `emittedGlsl`. `compiler-changes.md` records 0175.
- `radiance`, `typenn`, `typecv`, `typeaudio`: no work is expected. A host that reads `emittedGlsl` of a sampler entry, or `PackIo.interpolate` as a string, changes. Not searched. Zero hits there would not be evidence of absence.
- The pilot that filed #2158, #2159, #2160 and #2162 is not a downstream repository of `scripts/changes.ts`. It reads each new field when its pin passes the implementing pull request. This is expected work, not agreed work.
