---
id: '0175'
title: reflect() tells a consumer that has no TypeShade each varying's interpolation, each GLSL attribute and sampler name, each struct's layout and each field's shape
status: draft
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
| Identity and status           | Proposal 0175, `status: draft`. The front matter is the identity and lifecycle authority.                                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| Date and attribution          | 2026-12-09, UTC (the drafting date). A Claude Code agent drafted it from issues #2158, #2159, #2160 and #2162, which a pilot filed on 2026-12-09 against `main` at `1735215e4d7b3079157a3804cbfc854957f20a02`. This row is attribution, not approval.                                                                                                                                                                                                                                                                                            |
| Applicability / Effectivity   | `src/core/reflect.ts`, `src/core/reflect/` (`bind-entry.ts`, `entry-types.ts`, `layout.ts`, `reflection.ts`), `src/core/passes/texture-pairs.ts`, `src/core/manifest.ts`, `src/core/manifest-types.ts`, `src/core/host-pack-binding.ts`, `src/runtime/gl-draw/render-programs.ts`, `src/core/spelling-entry-io.ts`, `src/core/backends/glsl/entry-input-names.ts`, `docs/language-design.md` Rules 3.4, 6.8 and 11.10, `docs/use-typeshade-surface.md` §62 and §69. Targets: WGSL, GLSL ES 3.00 and the manifest. No release is assigned (OD-6). |
| Review baseline               | `origin/main` at `1735215e4d7b3079157a3804cbfc854957f20a02`. Every "today" claim below was read at that commit on 2026-12-09.                                                                                                                                                                                                                                                                                                                                                                                                                    |
| Review and revision authority | No pull request is assigned at the time of writing. The draft pull request is recorded here after it is opened. Git records revisions. PR review and merge records establish decisions.                                                                                                                                                                                                                                                                                                                                                          |

## What changes

A pilot hands emitted GLSL ES 3.00, WGSL and the `reflect()` JSON to plain WebGL2 and WebGPU consumers. These consumers do not have TypeShade. The pilot's program compiled, and the readbacks of both targets matched byte for byte. Four facts of the emitted module were still missing from the JSON. This proposal adds each one to `reflect()`. All four are host-facing fields. None is an author-facing name (`docs/language-design.md` §2.1), so `names: []`.

### Facts at the baseline

- F1. `entries[].io` carries `location` and `builtin` and no interpolation (`src/core/reflect/entry-types.ts`, `EntryIoField`). The manifest adds one, but only where the author wrote one, as a string (`ioOf` in `src/core/manifest.ts:818-841`; `PackIo.interpolate` in `src/core/manifest-types.ts`).
- F2. Both writers derive the interpolation of an integer varying from its type. WGSL gets `@interpolate(flat)` from `flatIntegerVaryings` (`src/core/passes/varying-interpolate.ts`). GLSL gets `flat` from `glslInterpolation` (`src/core/backends/glsl/entry-builtins.ts:63-87`). A float varying with no option gets no attribute on WGSL and no qualifier on GLSL, which both targets read as perspective with `center` sampling. `canonicalInterpolation` (`varying-interpolate.ts`) already fills WGSL's defaults (`flat` takes `first`; `perspective` and `linear` take `center`).
- F3. An integer varying with an interpolation other than `flat` is refused with `TS8003`. Measured 2026-12-09: `a: location<0, u32, { interpolate: "perspective" }>` gives `"VsOut.a" is "u32" at a location, so its interpolation is "flat"; "perspective" is not one an integer has.` So the effective type of an integer varying is always `flat`.
- F4. GLSL ES 3.00 refuses `linear` and the sampling `sample` (`glslInterpolation`, Rule 10.3). WGSL accepts both. `reflect()` takes a module and never a backend, so it reports what the module says, and a target that cannot spell it refuses at emit.
- F5. GLSL names a vertex attribute `a_<name>`, or `a0_<name>` for a name that starts with `_`. A name that collides, or that GLSL cannot spell, gets a fresh spelling (`glslVertexInputName` in `src/core/spelling-entry-io.ts`; `allocateInputNames` in `src/core/backends/glsl/entry-input-names.ts`). The writer decides the final name when it emits the entry (`src/core/backends/glsl/entry.ts:156-163`), and the decision depends on the module's globals. `a_<name>` is therefore not always the name.
- F6. `reflect()` writes `emittedGlsl` on every `BindEntry` (`glslSpelled` in `src/core/reflect.ts`, Proposal 0151). A `sampler` entry gets one too, but GLSL declares no uniform of that name. The GLSL writer skips a `sampler` and a `sampler-comparison` binding (`src/core/backends/glsl/assembly.ts:170-179`), and it declares the combined `sampler2D`, `sampler2DArray` or `sampler2DShadow` under the texture's own name (`assembly.ts:150-156`). `BindEntry`'s doc comment says so in words (`src/core/reflect/bind-entry.ts`, `ResourceKind`). Measured 2026-12-09 with a module of two array textures, one sampler, one depth texture and one comparison sampler: the GLSL declares `uniform sampler2DArray tex;`, `uniform sampler2DArray tex2;` and `uniform sampler2DShadow dtex;`, and no `smp` and no `cmp`.
- F7. The texture-sampler pairing exists as one pass, `texturePairs` (`src/core/passes/texture-pairs.ts`). `reflect()` reads it only as `sampledTextures`, which keeps the textures and drops the samplers. The GLSL writer calls it with `comparison = true` (`assertTextureSamplerPairs`, `assembly.ts:40-58`). It refuses a texture that meets two samplers (`UnsupportedFeatureError`: "a texture with more than one sampler is not supported yet on the WebGL2 tier. Declare the texture twice, one binding per sampler."). The manifest repeats the refusal (`src/core/manifest.ts:360-366`) and records one sampler for each texture in `gl.draws[].samplers`.
- F8. `uniforms` and `storage` hold one `StructLayout` for each bound struct (`src/core/reflect.ts`, the loop over `allBindings`). A struct with no binding has none. Measured 2026-12-09: a module with `export interface Params` and an exported helper, and no entry and no binding, gives `uniforms: []` and `bindGroups: []`. Both emitted texts declare `struct Params`.
- F9. The WGSL emit adds compiler-made structs that are not in `module.structs`. The measured `Params` of an `array<f32, 4>` field comes with `struct _Pad16_f32` (the uniform-array wrapper of the uniform layout pass, §51). The fp64 emulation adds `DF64Vec` and `DF64Mat` structs the same way (`typeLayout` in `src/core/reflect/layout.ts`).
- F10. `FieldLayout` has `name`, `emitted`, `type` (a type key such as `array<vec4<i32>,8>`), `offset`, `align` and `size` (`src/core/reflect/layout.ts`). The element type, the count and the stride of an array are not fields. `typeLayout` computes the stride (`roundUp(el.size, el.align)`, and a further round-up to 16 under std140) and does not publish it.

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
- The manifest's `PackIo.interpolate` (F1) is today a string that exists only where the author wrote it. `ioOf` spreads `EntryIoField` into `PackIo` and then overrides `interpolate`, so the new tuple would leak into a manifest entry that has none. The manifest follows `reflect()`: `PackIo.interpolate` becomes the same `Interpolation` on every varying, and `ioOf` stops reading the authored string. The manifest schema number goes from 3 to 4 (P3 and P6 change the manifest too, so one bump serves all). The reader of `PackIo` in `src/runtime/program/entry-checks.ts` filters on `builtin` and `location` only and does not read `interpolate`.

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
- `Reflection` gets `samplerPairs: readonly SamplerPair[]`, always present, empty when no call pairs a texture with a sampler.

```ts
export interface SamplerPair {
  readonly texture: string; // the texture binding's authored name
  readonly sampler: string; // the sampler binding's authored name
  readonly glsl: string; // the combined uniform the GLSL declares for the pair
}
```

- A row exists for each (texture, sampler) pair that a call of the module makes. The pair comes from `texturePairs` with `comparison = true`, so a depth texture pairs with its comparison sampler, and a call through a helper's parameters or a `let` alias pairs as the writer reads it (F7).
- `glsl` is the GLSL spelling of the texture, the texture entry's `emittedGlsl`. It is read from the same plan the texture entry reads. It is not recomputed. The field is redundant with a join of `texture` to `bindGroups`. It stays because the consumer's complaint (#2159) is that it cannot find the uniform, and a row that names the uniform needs no join. A test holds the two equal.
- All three cases are representable.
  - One texture, one sampler: one row.
  - Two textures, one sampler (the pilot's smoke): two rows with the same `sampler` and a different `texture` and `glsl`. GLSL fuses the sampler into each texture's own uniform, so the program declares two uniforms. Both emit.
  - One texture, two samplers: two rows with the same `texture` and the same `glsl`. `reflect()` is target-neutral and reports both rows. The WGSL emits. The GLSL emit refuses with the sentence of F7, and the consumer can see why from the rows.
  - A depth texture with a comparison sampler: one row. `glsl` names the `sampler2DShadow` uniform.
- Unpaired handles have no row: a texture that is only loaded, and a sampler that no call uses. Both stay in `bindGroups`.
- A module with a `raw` statement in what its entries reach is opaque (`sampledTextures` returns `undefined`). The pairs of such a module are unknown. `samplerPairs` then lists every texture with every sampler of its kind: a plain sampler with each non-depth texture, and a comparison sampler with each depth texture. This is the conservative reading that `sampleType` already takes for the same module ("each of its `f32` textures but a multisampled one is `'float'`"). It is a choice of this draft, and Question 2 asks for it.
- A module with no entry is read whole, as `sampledTextures` reads it.

Before and after, the repro (`tex`, `smp`, one entry):

```jsonc
// before: bindGroups[0].entries, reduced
{ "name": "tex", "emittedGlsl": "tex", "resourceKind": "texture" },
{ "name": "smp", "emittedGlsl": "smp", "resourceKind": "sampler" }
// after
{ "name": "tex", "emittedGlsl": "tex", "resourceKind": "texture" },
{ "name": "smp",                       "resourceKind": "sampler" }
// and, new, at the top level of the reflection
"samplerPairs": [ { "texture": "tex", "sampler": "smp", "glsl": "tex" } ]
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
- The list holds a struct that no binding names. A helper-only module gets its `Params` (F8). A struct that a binding names appears here and in `uniforms` or `storage`, with equal layouts.
- The list leaves out the structs the compiler makes (F9): `_Pad16_*`, `DF64Vec*` and `DF64Mat*`. This is a choice of this draft. The reason: they are not the author's, a plain consumer fills memory by the author's struct, and their bytes are the bytes of the author's field, which `FieldLayout` already gives (an `array<f32, 4>` has stride 16 with or without the wrapper). A field of an emulated-double type has no `shape` (P5). Question 3 asks whether the list should hold them.
- `uniform` is present when the struct has a valid std140 layout. `storage` is present when it has a valid std430 layout. A layout is valid when each field is host-shareable under that rule: no `bool` (WGSL refuses it in host-shareable memory), no handle type, no two-row matrix under std140 (`twoRowStd140Reason`), and no runtime-sized array under std140. A struct with a runtime-sized array as its last field has `storage` and no `uniform`. The implementation tests these facts and does not catch an exception.
- A nested struct is listed too, so that `FieldShape` of kind `struct` (P5) always resolves by `name`.
- `Params` of the repro has both layouts. Measured 2026-12-09 with `wgslLayout` on `main` @ `1735215e`: its std140 size and its std430 size are both 96, with the same offsets. The example below shows the std140 layout only.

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

`FieldLayout` gets `shape?: FieldShape`. The string `type` stays, and it is still the type key that `StructLayout`, `VertexAttr` and `EntryIoField` share.

```ts
export type FieldShape =
  | { readonly kind: 'scalar'; readonly scalar: 'f32' | 'i32' | 'u32' }
  | { readonly kind: 'vector'; readonly scalar: 'f32' | 'i32' | 'u32'; readonly components: 2 | 3 | 4 }
  | {
      readonly kind: 'matrix';
      readonly scalar: 'f32';
      readonly columns: 2 | 3 | 4;
      readonly rows: 2 | 3 | 4;
      readonly stride: number; // bytes from one column to the next
    }
  | {
      readonly kind: 'array';
      readonly element: FieldShape;
      readonly count?: number; // absent for a runtime-sized array
      readonly stride: number; // bytes from one element to the next
    }
  | { readonly kind: 'struct'; readonly name: string } // a name in `Reflection.structs`
  | { readonly kind: 'atomic'; readonly scalar: 'i32' | 'u32' };
```

- The name `shape` is a choice of this draft. `FieldLayout` has no other member of that name. `WorkgroupShape` is a different type of a different record, and no member of `FieldLayout` is called `workgroupShape`.
- `matrix.stride` is an addition to the recommendation. A consumer that fills a `mat3` cannot do it from `columns` and `rows` alone, because a column of a `mat3` takes 16 bytes. Without the number the consumer would rebuild `typeLayout`'s rule, which is the parsing that #2162 asks to remove.
- `array.stride` is the number `typeLayout` already computes and does not publish (F10). The size of the field is `count * stride` for a sized array.
- A field of an emulated-double type (`f64` and its vectors and matrices) has no `shape`. Their bytes are the emulation's (F9), and no plain consumer owns them. This is why `shape` is optional.
- The implementation builds `shape` from the `ShaderType` that `typeLayout` already reads, in the same function, so that the number and the shape cannot disagree. A test walks every field of the layout corpus and checks `shape` against `size`, `align` and the `type` key.

Before and after, `reflect(r.module).uniforms[0].fields[0]` of #2162's `Params` (`ops: array<vec4i, 8>`):

```jsonc
// before
{ "name": "ops", "emitted": "ops", "type": "array<vec4<i32>,8>", "offset": 0, "align": 16, "size": 128 }
// after
{ "name": "ops", "emitted": "ops", "type": "array<vec4<i32>,8>", "offset": 0, "align": 16, "size": 128,
  "shape": { "kind": "array", "count": 8, "stride": 16,
             "element": { "kind": "vector", "scalar": "i32", "components": 4 } } }
```

### Not in this proposal

- N1. `EntryIoField` has no GLSL spelling of a varying. GLSL links varyings by name, and a field's GLSL spelling can differ from the WGSL one (the `members` table of the spelling plan). A consumer that attaches its own vertex stage reads `emitted`, the WGSL name. The pilot's issue says the attribute name "matters less". The varying name is the same gap one level up. Question 4 asks whether to add `EntryIoField.emittedGlsl` in this proposal. The recommendation is to add it, because the same fix reads the same plan.
- N2. A GLSL struct or field spelling. Rule 3.4 says the record of a struct or a field carries `emitted` only (Proposal 0070, D3). That stands.
- N3. Support for a texture with two samplers on GLSL (F7), and for `linear` and `sample` interpolation on GLSL. Both are refused now, with a sentence. Neither is changed here.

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

### Related work in flight

Five open pull requests change GLSL names or the files this proposal edits. None conflicts in meaning.

- #2135 (respell an entry parameter named like a GLSL writer helper) edits `src/core/spelling-plan.ts`, the place that may carry the vertex attribute decision.
- #2137 (give each name the GLSL writer declares a fresh spelling) adds a new file for the names of the GLSL writer.
- #2144 (give an authored module name `_dispatch` a fresh GLSL spelling) edits the host kernel GL files of `src/core/`.
- #2145 (fix compiler temporaries that take an authored name) edits the front end's temporary names.
- #2155 (0174 M1) edits `src/__api__/surface.md`. The rebake of `surface.md` in the implementing pull request will conflict with it. The conflict is mechanical. It is no semantic overlap.

These pull requests make the GLSL name of an attribute or of a combined sampler uniform something that `a_` + the authored name does not give. This is the reason for the rule of P2 and P3: `VertexAttr.emittedGlsl` and `SamplerPair.glsl` are read from the writer's actual decision and are never recomputed.

## Owner's decisions

This proposal rests on these entries of `docs/owner-decisions.md`. It reverses none.

- OD-3 (the language stays small; the compiler's work is not pushed onto the author). The proposal adds no construct. Each field is a fact the compiler knows and publishes, so a consumer does not rebuild it.
- OD-6 (nothing is released yet). The type change of `BindEntry.emittedGlsl` and `PackBinding.emittedGlsl`, and the manifest schema number 4, owe no warning release.
- OD-9 (a program need not translate one-to-one). The pairing of P3 is the compiler's own fusion of a texture and a sampler on GLSL. The proposal reports it and does not ask the author to write it.
- OD-11 (a feature WebGL2 lacks is TypeShade's work). The proposal states a refusal of the GLSL emit (a texture with two samplers, `linear`, `sample`) as "not supported yet", with the existing sentence. It does not call it impossible, and it changes no refusal.
- OD-14 (what stays with the owner). The proposal adds no author-facing name and no construct. It changes what a host reads, so it follows the proposal path, and it shows the owner one example before and after for each part (OD-4).
- OD-17 (the agent decides a merge). The merge of the implementing pull requests follows `CLAUDE.md` (Merging).

## Why the compiler cannot do it

Not applicable: this proposal adds no author-facing name, rule for authors, diagnostic code or surface form. It adds host-facing fields to `reflect()` and the manifest. The compiler does this work, and the author writes nothing new.

## What it touches

### Front matter

- `rules` `3.4`. The sentence "the record of a binding or of an override carries that spelling as `emittedGlsl`, which equals `emitted` where the two spellings agree" gains the exception of a sampler, and the record of a vertex attribute carries `emittedGlsl` as well.
- `rules` `6.8`. The vertex layout that `reflect().vertex` reports gains the GLSL name of each attribute, and `reflect()` reports the layout of every struct, not only of a bound one.
- `rules` `11.10`. The manifest schema number goes from 3 to 4. Each varying carries its effective interpolation. A sampler binding has no `emittedGlsl`. The texture-sampler pairs the text names stay as they are.
- `surface` `62` (a name a target reserves) says that a binding carries `emittedGlsl` "always". It changes for a sampler, and it adds the vertex attribute.
- `surface` `69` (running a compiled program) quotes the manifest's schema number and its binding record.
- `exports`:
  - `Reflection` gains `samplerPairs` and `structs`.
  - `BindEntry` makes `emittedGlsl` optional.
  - `VertexAttr` gains `emittedGlsl`.
  - `EntryIoField` gains `interpolate`.
  - `FieldLayout` gains `shape`.
  - `Pack` changes its `schema` literal to 4.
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
- The bundle budgets: `reflect()` is in the compiler bundle. The implementing pull request measures `scripts/bundle-budget.json` and follows OD-18 and the rule of the bundle budget if a number rises.
- Tests read both halves (`CLAUDE.md`, A test reads both halves). These fields are not something an author writes, so no language service assertion applies. Each part has a test that compares the field with the emitted text of both targets (P1 and P2: the GLSL and WGSL declarations; P3: the `uniform` lines; P4 and P5: the offsets of `wgslLayout` and of the compile gate's measurement of Tint).

### Draft impact estimate

- Known impact, technical. Four additive fields on `reflect()` and two optional-type changes. The manifest changes shape in `PackIo.interpolate` and in the optionality of `PackBinding.emittedGlsl`, and its schema number rises to 4.
- Known impact, compatibility. A reader of schema 3 refuses a schema-4 manifest. Nothing is released (OD-6). Committed manifests are regenerated.
- Known impact, dependencies. #2135, #2137, #2144 and #2145 may change the file that P2 reads. The order of merges decides which pull request rebases.
- Estimate, unknown. No effort or duration estimate is made. The basis would be the implementation's first measurement of the readers above.
- Decisions to resolve before acceptance: Questions 1 to 4 below.

### Questions for the owner

Each item gives the action, the reason, the risk and whether it can be undone. The recommendation is first.

1. The manifest follows `reflect()` for interpolation, and the schema number goes to 4.
   - Action: `PackIo.interpolate` becomes the `Interpolation` tuple on every varying, and `PACK_SCHEMA` becomes 4.
   - Reason: two shapes of one name in two records is a drift, and `ioOf` would leak the tuple otherwise (P1).
   - Risk: a stored schema-3 manifest fails the new reader and is regenerated. The cost is one regeneration.
   - Undone: yes, by a later schema bump.
   - Option: keep the string in the manifest and strip the tuple in `ioOf`. It saves the schema change and keeps two spellings.
2. A module with a `raw` statement lists every texture with every sampler of its kind.
   - Action: `samplerPairs` is the full product by kind for such a module.
   - Reason: `sampleType` takes the same conservative reading for the same module, so the fields agree.
   - Risk: a consumer sets a sampler state on a texture that no call pairs. It does no harm.
   - Undone: yes.
   - Option: `samplerPairs` is empty for such a module. A consumer that needs a pair then has none, and cannot tell why.
3. `Reflection.structs` leaves out the compiler-made structs (`_Pad16_*`, `DF64*`) and the entry IO structs.
   - Action: list the author's structs that are not only an entry's IO.
   - Reason: P4 gives the reasons. The bytes of the author's fields are already complete.
   - Risk: a consumer that wants the wrapper struct's name reads the WGSL text.
   - Undone: yes, by adding the entries later.
   - Option: list everything the WGSL declares, with the layouts of the compiler's structs.
4. `EntryIoField.emittedGlsl` joins this proposal (N1).
   - Action: add the GLSL name of each varying beside `emitted`.
   - Reason: GLSL links a varying by name, and the pilot attaches its own vertex stage.
   - Risk: one more field, read from the plan that P2 reads.
   - Undone: yes.
   - Option: leave it for a later proposal, and keep N1 open.

### Independent review record

No independent review has run. This record does not yet apply to a decision. Before the owner decides, a reviewer that did not write this proposal reviews it against `changes/README.md` (Independent review), and the findings and answers go here: reviewer, date, revision reviewed, each finding, and the answer (fixed, or kept with the reason).

### Approval and plan record

This record does not yet apply. Acceptance will require the actual decision and its review or merge reference, the approved revision and scope, assigned responsibilities, agreed milestones and the validation evidence below. No approver, schedule or estimate is recorded here.

### Configuration and validation record

This record does not yet apply. Delivery will require the accepted proposal revision, the implementing commits and pull requests, the delivered configuration and the observed results. The functional checks to run are: the unit tests of `reflect()`, of the manifest and of the GL runtime; the compile gate (Tint and WebGL2), which measures that the layouts and the declared names match the emitted text; `bun run reqs:sync` and `python scripts/doorstop-check.py -C` after the edit of Rules 3.4, 6.8 and 11.10; and the API surface bake. The document checks to run are `bun run docs:impact`, `bun run docs:refs` and `bun scripts/changes.ts`. The numbers in the example of P4 are measured again then. Required future evidence is not a completed result.

## What it owes downstream

- `typeshade.github.io`: the API reference pages of the seven changed types and the three new ones, in English and in Korean, say what this text says. The pages that quote surface §62 and §69 follow. The pages that print a manifest or a reflection and show `schema` 3 print 4. Not searched in this draft. At acceptance the responsibility is assigned. Its pin pull request fails until `compiler-changes.md` records 0175.
- `vscode-typeshade`: the skill's text on reflection and the manifest follows. Not searched. `compiler-changes.md` records 0175.
- `radiance`, `typenn`, `typecv`, `typeaudio`: no work is expected. A host that reads `emittedGlsl` of a sampler entry, or `PackIo.interpolate` as a string, changes. Not searched. Zero hits there would not be evidence of absence.
- The pilot that filed #2158, #2159, #2160 and #2162 is not a downstream repository of `scripts/changes.ts`. It reads each new field when its pin passes the implementing pull request. This is expected work, not agreed work.
