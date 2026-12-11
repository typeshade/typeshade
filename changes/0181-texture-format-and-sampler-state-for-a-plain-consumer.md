---
id: '0181'
title: reflect() tells a consumer that has no TypeShade the texel format of each sampled texture and the state of each sampler
status: accepted
rules:
  - '11.10'
surface:
  - 15
  - 69
exports:
  - CompileOptions
  - BindEntry
  - BindingDecl
  - ResourceDeclaration
  - SamplerState
exports-removed: []
codes: []
examples: []
names: []
downstream:
  - repo: typeshade.github.io
    what: The reflection page and the API reference of `CompileOptions.resources`, `BindEntry.textureFormat` and `BindEntry.samplerState`, in English and in Korean. Not searched yet.
  - repo: vscode-typeshade
    what: The skill's text on `reflect()` and on the options of `compile()`. Not searched yet. The editor shows nothing new under the recommended option.
---

**Document control**

| Field                         | Record                                                                                                                                                                                                                                                                                                       |
| ----------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Identity and status           | Change proposal `0181`, `status: accepted`. The front matter is the lifecycle authority. The front matter declares the recommended option (B). Another option changes it (see "What it touches").                                                                                                            |
| Date and attribution          | Drafted 2026-12-11 UTC by a Claude agent for the orchestrating session. The date records authorship. It is not an approval date. The need comes from issue #2214.                                                                                                                                            |
| Applicability / Effectivity   | `reflect()` and `BindEntry` (`src/core/reflect/`), `packModule()` and `PackBinding` (`src/core/manifest-types.ts`), `compile()` and `CompileOptions` (`src/compiler/ts/compile.ts`). Targets: WebGPU and WebGL2 hosts that build their resources from the JSON alone. No release version is assigned (OD-6). |
| Review baseline               | `origin/main` at `a7264c024b16a606c70530e99b610acd53181116` (merge of pull request #2135). Issue #2214 names `85ce52e0` as its environment. The repro below ran on `a7264c0`.                                                                                                                                |
| Review and revision authority | Git records revisions. PR review and merge records establish decisions. The pull request of this draft is #2216. The independent review ran on 2026-12-11 (see "Independent review record").                                                                                                                 |

## What changes

Issue #2214 asks for two facts in the `reflect()` JSON. The first is the texel format of each sampled texture (`rgba8unorm`, `r32uint`). The second is the state of each sampler (filter, address mode). A host that has no TypeShade builds its textures and samplers from that JSON alone.

This draft gives six options (A to F) and one recommendation. Nothing is implemented. The recommended option is B.

### Facts at the baseline

Each fact below was read or run on `a7264c0` on 2026-12-11.

- F1. `reflect()` gives a sampled texture `textureDim`, `textureElem` and `sampleType`. It gives a sampler only `resourceKind`. The output of the repro of the issue (`diagnostics: []`):

  ```text
  {"group":0,"binding":0,"name":"distances", ... "resourceKind":"texture","owner":"module","textureDim":"2d-array","textureElem":"f32","sampleType":"float","stages":["fragment"]}
  {"group":0,"binding":1,"name":"bits", ... "resourceKind":"texture","owner":"module","textureDim":"2d-array","textureElem":"u32","sampleType":"uint","stages":["fragment"]}
  {"group":0,"binding":2,"name":"smooth","emitted":"smooth_", ... "resourceKind":"sampler","owner":"module","stages":["fragment"]}
  samplerPairs: [{"entry":"fs","texture":"distances","sampler":"smooth","glsl":"distances"}]
  ```

  The three fields are in `src/core/reflect/bind-entry.ts` (`textureDim`, `textureElem`, `sampleType`). A comparison sampler also gets `samplerComparison: true`. No other field describes a sampler.

- F2. A storage texture is written `texture_storage_2d<"rgba8unorm", "write">`. Its format is part of the type, as WGSL's `texture_storage_2d<rgba8unorm, write>` puts it there. `reflect()` gives `storageFormat` and `storageAccess`, in WebGPU's own spelling. The same run on a compute entry gave `"storageFormat":"rgba8unorm","storageAccess":"write-only"` (`src/compiler/ts/type-map/storage-texture.ts`, surface §33).
- F3. A sampled texture has no format in its type. WGSL spells it `texture_2d<f32>`, and the type parameter is the sample type only. The set of formats that fit `texture_2d<f32>` is large. The 17 names of `StorageTextureFormat` (`src/core/ir/types/storage-texture.ts`) are the formats that a device measurement showed to be storage-capable. `bgra8unorm` is not core (review finding 12). The other `GPUTextureFormat` names (for example `r8unorm`, `rg16float`, `rgba8unorm-srgb`) are WebGPU names. I did not re-read the WGSL specification in this session. The comment on `StorageTextureFormat` records the same split.
- F4. A sampler has no state in its type. WGSL has `sampler` and `sampler_comparison` only. `GPUSamplerDescriptor` has these members: `addressModeU`, `addressModeV`, `addressModeW`, `magFilter`, `minFilter`, `mipmapFilter`, `lodMinClamp`, `lodMaxClamp`, `compare` and `maxAnisotropy` (`src/core/coverage/webgpu-dictionaries/sampler-and-shader-module.ts` lists the first ones). The words of F4 are from the WebGPU specification, not re-read in this session.
- F5. GLSL ES 3.00 has neither a format nor a sampler state in its source. The writer fuses a sampler into the texture's combined uniform. A plain consumer reads `samplerPairs` and "sets the sampler state on the texture's `glsl` uniform" (`src/core/reflect/sampler-pairs.ts`). WebGL2 takes a format at `texStorage2D` or `texImage2D`, and a state at `samplerParameteri` or `texParameteri`. The WebGL2 words are from the WebGL2 specification, not re-read in this session. `createSampler` of `src/rhi/webgl2.ts` maps `minFilter` to `NEAREST` or `LINEAR` only (change 0177, F12).
- F6. The runtime has its own host vocabulary. `rt.texture({ size, format })` takes a `GPUTextureFormat` string. `rt.sampler({ filter, address, compare })` takes `SamplerOptions`, which has one `filter` and one `address` for all axes (`src/runtime/resources.ts`; the coverage table records "per-axis address modes have no spelling", #637). Change 0177 adds `mipmapFilter`, `lodMinClamp` and `lodMaxClamp`. Change 0180 gives the CPU oracle `setBinding('foam', { format, width, height, levels })` and `setBinding('smp', { filter, address })`.
- F7. A decorator on a binding is refused today (`TS8028`, "a decorator nothing reads"; Rule 6.7 and the `@group`, `@binding` text). Change 0153 (a library-declared decorator, OD-8) is a draft in pull request #1254. It is not on `main`.
- F8. A format can make a program wrong with no word at compile time. `BindEntry.sampleType` says `'float'` needs "a filterable format only", and `r32float` and `rgba32float` are not one. A host that creates `distances` as `rgba32float` without the `float32-filterable` feature, and binds it as a `'float'` texture, fails at `createBindGroup`. A filtering sampler used with an `unfilterable-float` texture fails at pipeline creation (review finding 3). Nothing in the module can tell the host so today.

### The need, stated once

- N1. The shader does not need the format or the sampler state to mean what it means. Any compatible format and any state give the same program.
- N2. The host that builds a resource needs both. A host with TypeShade learns them from its own code. A host without TypeShade has only the JSON (issue #2214).
- N3. The compiler cannot know the format or the state. They are facts about the resource, and no program text decides them.

## Options

Each option is a way to put the two facts into `reflect()`. Each one shows the example of the issue, before and after. The "before" is the same in all of them: the repro of F1.

### Option A. Type arguments in the shader

An author writes the format as a second type argument of the texture type, and the state as a type argument of `sampler`.

```ts
// after
declare const distances: texture_2d_array<f32, "rgba8unorm">;
declare const bits: texture_2d_array<u32, "r32uint">;
declare const smooth: sampler<{ magFilter: "linear"; minFilter: "linear"; addressModeU: "clamp-to-edge" }>;
```

- `reflect()` emits: `textureFormat: "rgba8unorm"` on each texture and `samplerState: { … }` on the sampler, with the defaults filled in.
- New author-facing names or forms: a second type argument of every sampled texture type, and a type argument of `sampler` and of `sampler_comparison`, with the object keys `magFilter`, `minFilter`, `mipmapFilter`, `addressModeU`, `addressModeV`, `addressModeW`, `lodMinClamp`, `lodMaxClamp`, `compare`, `maxAnisotropy`.
- Source (Rule 2.1). WGSL spells none of them: its sampled textures take one argument (F3) and `sampler` takes none (F4). ECMAScript has none. The only source left is a row of §9.3 under Rule 9.6, Rule 9.7 and Rule 13.6. The format strings that WGSL does name (F3) are from source (a). The other format strings and the sampler keys are WebGPU's names, and WebGPU is not one of the three sources. Each would need its row.
- Emit. WGSL and GLSL carry none of it. The compiler erases the arguments (OD-9 allows it).
- Editor (Rule 12.7). The ambient library declares each texture type with a second, optional type parameter, and `sampler` as a generic type. Hover shows the format. The language service must refuse a wrong format with the compiler's text.
- Site. The surface §15, the constructs page, the type reference and the Korean pages.
- Cost. The language grows by a construct that exists only for a consumer (N1). A type argument that is optional means a shader that omits it compiles and reflects nothing. A type argument that is required breaks every existing shader. This option strains OD-3.

### Option B. A declaration beside the shader, checked by `compile()` and carried on the module (recommended)

The build script that calls `compile()` passes the declaration. The `.shade.ts` is unchanged. `compile()` checks the declaration against the program. The module carries it. `reflect()` and `packModule()` report it.

```ts
// before: the build script of the issue
const result = compile(source, { fileName: 'repro.shade.ts' });

// after
const result = compile(source, {
  fileName: 'repro.shade.ts',
  resources: {
    distances: { format: 'rgba8unorm' },
    bits: { format: 'r32uint' },
    smooth: { magFilter: 'linear', minFilter: 'linear', addressModeU: 'clamp-to-edge', addressModeV: 'clamp-to-edge', addressModeW: 'clamp-to-edge' },
  },
});
```

`reflect(result.module)` then emits, as a proposal of the shape and not as a delivered output:

```text
{"group":0,"binding":0,"name":"distances", … "sampleType":"float","textureFormat":"rgba8unorm", …}
{"group":0,"binding":2,"name":"smooth", … "resourceKind":"sampler","samplerState":{"magFilter":"linear","minFilter":"linear","mipmapFilter":"nearest","addressModeU":"clamp-to-edge","addressModeV":"clamp-to-edge","addressModeW":"clamp-to-edge","lodMinClamp":0,"lodMaxClamp":32,"maxAnisotropy":1}, …}
```

- Spelling. The input and the output use `GPUTextureFormat` strings and `GPUSamplerDescriptor` members, so a consumer passes the output to `createTexture` and `createSampler` with no translation. This follows `storageFormat` and `storageAccess`, which use "WebGPU's own spelling" (F2). Every member of `samplerState` is present, with WebGPU's defaults filled in, as change 0175 filled in an interpolation's defaults. The default values shown are from the WebGPU specification, not re-read in this session.
- A binding with no declaration reports no new field. This keeps every existing `reflect()` output as it is.
- The checks of `compile()` (each one is a refusal with a text, pinned by a test, Rule 12.5; OD-13: nothing is dropped with no word):
  1. A name that is no binding of the module, or a declaration of the wrong kind (`format` on a sampler).
  2. A format that is no `GPUTextureFormat`.
  3. A format that does not fit the texture's element (`r32uint` for `texture_2d<f32>`) or its `sampleType`.
  4. A texture with `sampleType: 'float'` and an unfilterable format (F8). The text names the format and the fix.
  5. `compare` on a `sampler`, and a `sampler_comparison` with none.
  6. `maxAnisotropy` above 1 with any of `magFilter`, `minFilter` and `mipmapFilter` not `linear`. The WebGPU `createSampler` validation (read on 2026-12-11) also requires `lodMinClamp >= 0`, `lodMaxClamp >= lodMinClamp` and `maxAnisotropy >= 1`. Each is a refusal with a text. `compare` has no default, so `samplerState` leaves it out on a plain sampler.
- GLSL. `samplerPairs` joins a texture row to a sampler row by name, so a WebGL2 host reads the format from the texture row and the state from the sampler row. The proposal adds no copy of the state to the pair row.
- New names. Public names of a host, not author-facing names: `CompileOptions.resources`, `ResourceDeclaration`, `SamplerState`, `BindEntry.textureFormat`, `BindEntry.samplerState`, and the same two fields on `PackBinding.resource`. `names: []`.
- Editor. The editor reads the `.shade.ts` alone and has no build options. It owes nothing. The compiler's refusals of the declaration are not a program an author writes, so "A test reads both halves" does not apply. The cost is that hover shows no format.
- Site. The reflection page and the API reference.
- Cost. The facts live in the build script, not in the file the reporter reads. A second place to keep in step. Check 1 turns a rename into a refusal and not into a stale fact.

### Option C. A declaration merged when `reflect()` runs

The build script passes the declaration to `reflect()` and to `packModule()` and not to `compile()`.

```ts
// after
const rf = reflect(result.module, { resources: { distances: { format: 'rgba8unorm' } /* … */ } });
```

- `reflect()` emits the same fields as option B.
- Names. `ReflectOptions.resources` and a `PackOptions` field, with the same output fields as B.
- Checks. `reflect()` has no diagnostics list at the baseline. It would throw, or it would drop a wrong declaration with no word (OD-13 forbids that). The checks 3 to 6 of option B need `sampleType`, which `reflect()` computes, so they can run there.
- Cost. The build script must pass the same object to two calls, and the two can differ. `reflect(result.module)` with no option gives different JSON from the one `packModule` wrote. The module does not carry the declaration, so `reflect()` of a stored module loses it. The result is smaller than B (no IR change) and weaker.

### Option D. A decorator that a library declares (OD-8)

```ts
// after (illustrative; the decorator names belong to a library, not to the compiler)
@texelFormat("rgba8unorm") declare const distances: texture_2d_array<f32>;
```

- Today a decorator on a binding is `TS8028` (F7). Change 0153, the OD-8 proposal, would let a library declare a decorator, and the compiler would record it and report it to a tool. This option would use that: the compiler learns no name, and `reflect()` reports the recorded decorators.
- Blocked. Change 0153 is a draft and is not on `main`. The record of the decorator's arguments and a report of it in `reflect()` are not designed. This option cannot be implemented before 0153.
- Cost. The facts return to the `.shade.ts` (the reporter's wish), but the file depends on an extra library. `reflect()` would report an opaque record, and a consumer would need to know each library's keys. Checks 3 to 6 cannot run, since the compiler does not know the name.
- Not offered as a choice today. It is a later route if the owner wants the facts in the file.

### Option E. Report only what the shader forces

`reflect()` adds `compatibleFormats` to a texture (the formats that fit its element and `sampleType`) and `filtering: true` to a sampler that a `textureSample` pairs.

- Example after: `{"name":"bits", … "sampleType":"uint","compatibleFormats":["r32uint","rg32uint", …]}`. The list is illustrative; the table is not built.
- No author input and no new name for an author. The compiler derives everything.
- It does not meet the need. N3: the host needs the one format the data has, and the shader allows many. The consumer in issue #2214 still reads the format from another document.
- It may be a later addition beside B, since check 3 of B uses the same table.

### Option F. Take no change

The consumer keeps a separate document. Issue #2214 says that this is the state it wants to leave. Nothing is spent. Each consumer repeats the work, and F8 stays: a wrong format is a failure at the bind group.

## Why

The facts are in F1 to F8. The choice rests on three points.

- P1. A storage texture's format is part of its type in WGSL (F2). A sampled texture's format is not (F3). Option A copies the storage form, but it copies a form that the source language does not have for a sampled texture. A type argument that WGSL does not spell has no source (Rule 2.1).
- P2. The facts are not part of the program's meaning (N1). A construct that exists for a consumer is the case OD-3 warns about. The compiler cannot know the facts (N3), so some person must state them. The build script that builds the resources is where a person who knows them already works.
- P3. A declaration that the compiler reads can be checked (F8, B checks 3 to 6). A declaration that a consumer only reads cannot. Checks are the part of the request that helps every host, TypeShade or not.

Assumptions:

- S1. The consumer in issue #2214 owns a build script that calls `compile()` and `reflect()`. The repro of the issue is such a script. Change 0179 gives that script a Node entry, `typeshade/compiler`.
- S2. One declaration of a texture's format is enough. A texture that two bindings share is not considered.

Open points that the questions ask:

- The spelling of the input (WebGPU's, or the runtime's `SamplerOptions`).
- Whether the facts must be in the `.shade.ts`.

## Owner's decisions

This proposal rests on these entries of `docs/owner-decisions.md`. The agent checked each option against OD-1 to OD-18. No option reverses an entry. Option A strains OD-3, and option D waits on OD-8.

- OD-1 (TypeShade is a language of its own). It lets A spell a form that TypeScript does not know. It does not let A skip Rule 2.1, which the sources decide.
- OD-3 (the language stays small). B, C, E and F add no construct. A adds one for a fact that the program does not need (N1). That is the strain. A also adds a name that the owner must approve (OD-14).
- OD-4 (show the owner what changes). Each option shows an example above.
- OD-6 (nothing is released yet). B and C add fields to `reflect()` and the manifest. They owe no warning release. Rule 11.10 says the manifest carries a `schema` number. An added optional field needs no change of it (the same as change 0175; the implementing pull request checks this).
- OD-8 (a library declares a decorator). Option D rests on it. D waits on change 0153.
- OD-9 (a program need not translate one-to-one). A erases its arguments from the emit. This is allowed.
- OD-11 and OD-15 (no tier is dropped for what an API lacks). The fields hold for WebGL2: the format and the state are reported for the texture row and the sampler row, and the pair row joins them (F5). B checks the facts that WebGL2 also needs (the filterable formats). No WebGL2 gap is created.
- OD-13 (nothing is dropped with no word). B's checks 1 to 6 refuse a wrong declaration with a text. C has no channel for a refusal and would drop or throw.
- OD-14 (what stays with the owner). Each new public name is shown to the owner. Option A adds author-facing names, which wait for the owner's "merge". B adds host names. The owner asked for a decision on a host name in change 0179, so the questions below name each one.
- OD-17 and OD-18. The agent that orchestrates merges after the owner answers. A rise of a bundle budget follows OD-18. The size of the change in the bundles is unknown.

OD-2, OD-5, OD-7, OD-10, OD-12 and OD-16 do not bear on this proposal.

## Why the compiler cannot do it

The proposal adds no author-facing name under the recommended option (`names: []`). It adds host options and host fields (B) and a rule sentence in Rule 11.10.

- The compiler cannot decide the format of the texture that a host creates, or the state of the sampler (N3). The program text allows any compatible choice.
- The compiler can decide what the shader forces (E): the element, the `sampleType` and the need of a comparison sampler. B uses these to check the declaration.
- For issue #2214, the downstream need: the workaround is to write the formats and the state in a separate document. The issue records no device measurement. The need is a documentation gap and is not a defect (the issue says so). Compiler work alone cannot meet it, since the facts are not in the program.
- Option A adds an author-facing name. Its section above says what the author must write that the compiler cannot decide: the same two facts. It says too that the program does not need them (N1), so OD-3 asks for the other place.

## Recommendation

Choose option B. Reasons:

1. It adds no author-facing name and no construct (OD-3, Rule 2.1).
2. The compiler can refuse a wrong declaration with a text (OD-13, F8). Option C cannot.
3. The module carries the declaration, so `reflect()`, `packModule()` and the stored IR agree.
4. It meets the need of issue #2214 for a consumer that owns a build script (S1).

The cost of B: the facts are not in the `.shade.ts`, and the editor shows nothing. If the owner wants the facts in the file, option A is the one that does it. It needs the owner's approval of each new name, and it strains OD-3.

## What it touches

This list is for option B. A different option changes the front matter and this list.

- `rules: ['11.10']`. Rule 11.10 lists what the manifest and `reflect()` carry. It gains the sentence that a declared texture format and a declared sampler state are reported, with the checks of B. After the edit, run `bun run reqs:sync` and `python scripts/doorstop-check.py -C`, and review `reqs/rules/RULE-1110.md` after a person reads it. Option A also touches Rules 2.1, 9.6 to 9.7, 12.7 and 13.6, §9.3 and the `author-names` snapshot.
- `surface: [15, 69]`. §15 (textures, samplers and overrides) gains a section that says what a host declares and what `reflect()` reports. §69 (running a compiled program) gains the manifest fields.
- `exports`. `CompileOptions` gains `resources`. `BindEntry` and `PackBinding` gain the two fields. `ResourceDeclaration` and `SamplerState` are new types. `src/__api__/surface.md` and `src/api-surface.test.ts` change (`bun run bake:api-surface` or the command that `AGENTS.md#tests` names).
- `codes: []`. The refusals reuse an existing code of `src/compiler/ts/codes.ts` (`TS8003` is `TYPE_MISMATCH`, `TS8022` is `UNKNOWN_NAME`). The words are the agent's choice under OD-14, change 3. If a new code is needed, the proposal is amended first.
- `examples: []`. No example file is added. An example of a texture with a declared format is optional.
- IR and manifest. `ModuleDecl` gains an optional record of the declarations. The IR JSON in the manifest carries it (Rule 11.10). The three backends ignore it.
- Docs. `docs/use-typeshade-surface.md` (§15, §69), `docs/language-design.md` (Rule 11.10), `docs/capability-coverage.md` (rows of `GPUSamplerDescriptor` members and of `GPUTextureFormat`, which the declaration now names), `CHANGELOG.md`, `AGENTS.md` where it lists `reflect()` fields.
- The editor and the language service. Nothing under option B. Under option A: the ambient library (`SHADE_DTS`), hover and diagnostics, in both halves.
- The CPU oracle. Nothing. Change 0180 takes its data from `setBinding`. A later change may let `setBinding` check its format against the declaration. This proposal does not.
- The runtime. Stage 2 (optional): `load(pack)` refuses a texture whose format differs from the declared one, as it refuses a storage texture of another format today. The proposal does not decide it. Question 4 asks.
- Budgets. The code lives in the compile and reflect bundles. The size is unknown. OD-18 and `CLAUDE.md` (Merging) govern a rise.

### Draft impact estimate

Known:

- B needs: a declaration type, a check module (one responsibility, at most 400 lines per file), one field on the module, two fields on `BindEntry`, two on `PackBinding.resource`, the doc changes above and tests.
- The compatibility table (check 3 and 4) needs a measurement. Rule 13.3 says a design that a target might refuse is measured. `StorageTextureFormat` was measured on a device ("a real device was asked to build a bind group layout for each format"). The same method applies to the sampled formats. Without a device in this session, the measurement is not done.
- Every existing `reflect()` output and every manifest is unchanged when no declaration is given.

Unknown:

- The bundle growth in bytes.
- The number of formats that the table lists. The first list is the formats `rt.texture()` accepts.
- Whether the manifest `schema` number must change.
- The time of the work. No basis exists to estimate it.

Must be decided before acceptance: the questions below.

### Independent review record

Reviewer: an Opus sub-agent that did not write this proposal. Review date: 2026-12-11. Reviewed revision: `cc6c132`. The reviewer read the WebGPU specification (w3.org/TR/webgpu) on that date. No finding reverses an owner answer. Findings 1 and 10 add public names that question 2 did not list. They are open items for the owner (O1, O2 below).

| #   | Severity   | Finding                                                                                                              | Disposition                                                                                                                                                                                                                                                                                                                                                  |
| --- | ---------- | -------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| 1   | blocker    | `ModuleDecl` is a public export, and `src/core/ir/nodes.ts` is in the file-size baseline (620 lines).                | Accepted. The record goes on `BindingDecl` (`src/core/ir/nodes/host-interface-decls.ts`), one optional field for each binding. This adds a public field name that question 2 did not list: open item O1. The implementer adds `BindingDecl` to `exports` when O1 is answered.                                                                                |
| 2   | should-fix | `PackResource` is not exported, so `PackBinding` never shows as reshaped.                                            | Accepted. Implementation note: `PackResource` changes and is not a public export. The `PackBinding` entry in `exports` is the owner's approved wording, and the implementer checks that `scripts/changes.ts` reports it as done or removes it with a recorded deviation. The fields reach the manifest through `packBindings` with no extra code.            |
| 3   | should-fix | F8 names the wrong call.                                                                                             | Fixed in F8.                                                                                                                                                                                                                                                                                                                                                 |
| 4   | should-fix | The unfilterable set is incomplete (`rg32float`; `*16unorm`, `*16snorm`; depth formats).                             | Accepted. Check 4 refuses a `'float'` texture whose format the spec table does not list as filterable. For the three 32-bit float formats, the implementer takes the route that Rule 10.2 allows: add `float32-filterable` to `requiredFeatures`. If that route is taken, Rule 10.2 joins `rules:`. The implementer states the choice in the pull request.   |
| 5   | should-fix | Check 4 refuses valid programs: a `raw` module, and a `non-filtering` sampler.                                       | Accepted. `sampleType` keeps coming from the element and the calls (Rule 11.10). Check 4 does not run for a module with `raw`. The `non-filtering` case is a known cost: a declared `rgba32float` that a module samples with a sampler of all-`nearest` filters is valid, and check 4 reads the paired sampler's declared state before it refuses.           |
| 6   | should-fix | Check 6 wording and missing sampler checks.                                                                          | Fixed in check 6.                                                                                                                                                                                                                                                                                                                                            |
| 7   | should-fix | The check 2 and 3 table is underspecified (feature formats, depth, stencil, srgb, packed, multisample, view format). | Accepted as an implementation requirement. The table covers every `GPUTextureFormat`. A format that needs a feature folds into `requiredFeatures` (Rule 10.2) or is refused with a text. The declared format is the texture's format, and `viewFormats` is not declared. The device measurement of Rule 13.3 covers the table.                               |
| 8   | should-fix | The diagnostics have no location, and "does not apply" fails `src/both-halves-policy.test.ts`.                       | Accepted. Each refusal points at the binding's declaration (checks 3 to 6) or at the `resources` key (check 1). A refusal leaves `wgsl` undefined (Rule 12.3). The tests use `bothTake` to assert that the editor accepts the source, plus the refusal of `compile()`. `TS8022` and `TS8003` stay (`codes: []`), and their meaning extends to build options. |
| 9   | should-fix | "No WebGL2 gap" is overstated.                                                                                       | Accepted. The claim is withdrawn. The implementer lists how each declared member maps to WebGL2. A member with no mapping (`mipmapFilter`, `maxAnisotropy`, `bgra8unorm`, 32-bit float filtering) is open work under OD-11, and the reflection page says so. The extension facts are unverified.                                                             |
| 10  | should-fix | The Vite host import and the EDSL `module()` path have no route to `resources`.                                      | Accepted as a scope statement. Both are out of scope for this proposal. Adding `TypeshadeViteOptions.resources` is a new name: open item O2.                                                                                                                                                                                                                 |
| 11  | should-fix | The manifest `schema` question can be resolved.                                                                      | Fixed. No bump: the fields are optional and additive (the same as `PackResource.sampleType`). The implementer adds a test that `repack` keeps the manifest byte for byte with a declaration present.                                                                                                                                                         |
| 12  | nit        | F3 sentence on `StorageTextureFormat`.                                                                               | Fixed in F3.                                                                                                                                                                                                                                                                                                                                                 |
| 13  | nit        | `surface` should name §34 and §64.                                                                                   | Accepted. The implementer adds §34 and §64 to `surface` if the diff touches them.                                                                                                                                                                                                                                                                            |
| 14  | nit        | `docs/capability-coverage.md` is generated; subpaths of the new types.                                               | Accepted. The implementer edits `src/core/coverage/webgpu-dictionaries/*` and runs `bun run bake:capability-coverage`. `ResourceDeclaration` and `SamplerState` are exported from `.` and `./compiler`.                                                                                                                                                      |

Unverified by the reviewer: the quote of F7, the WebGL2 extension facts of finding 9, and the feature that `r16unorm` and its family need.

Open items for the owner:

- O1. Finding 1. The declaration is stored on `BindingDecl`. Question 2 listed no name for this field. Action: approve a field name on `BindingDecl`, or give another one. The undo is free before release (OD-6). Closed 2026-12-11: the field is `BindingDecl.declaration?: ResourceDeclaration` (see the approval record).
- O2. Finding 10. Decide whether `TypeshadeViteOptions.resources` is added now, or stays out of scope. The recommendation is out of scope. Closed 2026-12-11: out of scope (see the approval record).

### Approval and plan record

Owner decision, 2026-12-11. The orchestrating session relayed that the owner answered all five questions with the words "추천안으로" (take the recommendations). The record of the owner's words is the orchestrating session's relay. This agent did not read them in the conversation.

| Question                        | Answer by "추천안으로"                                                                                                                                                                                                                 |
| ------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1. The option                   | Option B: a declaration in `compile()`'s options, carried on the module.                                                                                                                                                               |
| 2. The public names             | Approved as listed: `CompileOptions.resources`, `ResourceDeclaration`, `SamplerState`, `BindEntry.textureFormat`, `BindEntry.samplerState`, and the same two fields on `PackBinding.resource`. The names of O1 and O2 are not covered. |
| 3. The spelling                 | WebGPU's own spelling for input and output: `GPUTextureFormat` strings, `GPUSamplerDescriptor` members, per-axis address modes.                                                                                                        |
| 4. The runtime check            | Not done now. Stage 2 (`load(pack)` refusing a mismatched format) is not part of this change.                                                                                                                                          |
| 5. The facts in the `.shade.ts` | Not now. Options A and D stay unbuilt.                                                                                                                                                                                                 |

Options not chosen:

- A (type arguments in the shader): not chosen. It adds author-facing names and strains OD-3.
- C (a declaration merged when `reflect()` runs): not chosen. It has no channel for a refusal, and the module does not carry the facts.
- D (a decorator that a library declares): not chosen. It waits on change 0153.
- E (report only what the shader forces): not chosen. It does not meet the need (N3). It may come later beside B.
- F (take no change): not chosen. The consumer keeps a separate document and F8 stays.

Owner decision on the open items, 2026-12-11. The orchestrating session recommended the field name `declaration` for O1 and "out of scope" for O2. The owner answered in the conversation: "추천안으로".

| Open item                            | Answer by "추천안으로"                                                                                                                                                                                   |
| ------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| O1. The field on `BindingDecl`       | `BindingDecl.declaration?: ResourceDeclaration`, one optional field for each binding. `BindingDecl` joins `exports`. The name `resource` was not used, because the function `resource()` already exists. |
| O2. `TypeshadeViteOptions.resources` | Out of scope. The Vite host import and the EDSL `module()` path get no route to `resources` in this change. A later proposal may add one.                                                                |

The approved revision is the one that the merge of this pull request records.

### Amendment 1 (2026-12-11)

The independent review of pull request #2224 found four defects. This amendment makes each change part of the approved text. The proposal stays `accepted`.

1. Check 4 refuses an unfilterable format on a texture whose reported `sampleType` is `'float'`, whatever the sampler is. Review finding 5 of this proposal allowed a sampler of all-`nearest` filters. That allowance is removed: `reflect()` still reports `sampleType: 'float'` and a filtering sampler layout for such a texture, and WebGPU refuses that bind group at `createBindGroup`. A depth format on a `texture_2d<f32>` is refused too, since a depth texture is a `texture_depth` type. A texture that no sampler reads is laid out `'unfilterable-float'` and takes an unfilterable format.
2. The words "unless the module enables `float32Filterable`" leave check 4 and surface §15. `"enable float32Filterable"` is refused (`TS8050`), so that route could not be taken. Deviation D1 closes with this change.
3. A format name that is a property of `Object.prototype` (`toString`, `constructor`, `__proto__`) gets the unknown-format diagnostic, and a declaration that is not an object (`null`) gets a diagnostic. Before, both threw a `TypeError` from `compile()`.
4. Check 4 refuses a declared format that the texture's dimension or multisampling cannot take: a depth or stencil format on a `1d` or `3d` texture, and a format without multisample support (`rgba8snorm`, `rg32float`, `rgba32float`, `r32uint`, and the like) on a `texture_multisampled_2d`.

The refusals keep the code `TS8003`. The text of each is pinned by `src/compiler/ts/resources/declared-resources.test.ts`.

### Amendment 2 (2026-12-11)

The document audit after the merge of pull request #2224 (merge commit `809cff68`) found two lines that do not match the delivered configuration. This amendment corrects them. The proposal stays `accepted`.

1. `PackBinding` leaves `exports`. The two fields reach the manifest on `PackResource`, which is not a public export, so the public type `PackBinding` does not change. `bun scripts/changes.ts` reported `PackBinding` as still to do. Review finding 2 of this proposal allowed this disposition. `PackBinding.resource` still carries `textureFormat` and `samplerState` in the manifest.
2. The downstream site is `typeshade/web` (`apps/typeshade`). `typeshade/typeshade.github.io` has been archived since 2026-10-29. The front matter keeps the key `typeshade.github.io`, because `DOWNSTREAM_REPOS` of `scripts/changes.ts` names the site by that key. A change of that key is a change of the tooling and of every proposal, outside this record.

### Configuration and validation record

This record does not yet apply. Delivery will require the accepted revision, the implementing commits and pull requests, the delivered configuration and the observed results. Required validation, in future:

1. Functional. A test of each check (1 to 6) that pins its code and its text (Rule 12.5). A test of `reflect()` and of `packModule()` on the repro of issue #2214, with the output above. A test that a module with no declaration reflects as before.
2. Functional. A device measurement of the format and `sampleType` table (Rule 13.3), with the device named. A measurement on a WebGL2 driver for the filterable formats.
3. Document. `bun run docs:refs`, `bun run docs:impact`, `bun run reqs:sync`, `python scripts/doorstop-check.py -C`, and the gates that `AGENTS.md#tests` lists for the touched code.

## Questions for the owner

Answers of 2026-12-11: "추천안으로" for each of the five questions (see "Approval and plan record"). Each question below keeps its text. Its answer is the recommended action.

1. Choose the option.
   - Action: accept option B (a declaration in `compile()`'s options, carried on the module). Recommended.
   - Reason: it adds no author-facing name (OD-3, Rule 2.1), and the compiler can check it (F8).
   - Risk: the facts are not in the `.shade.ts`, which is what issue #2214 asked for, and the editor shows nothing.
   - Undone: yes. Nothing is released (OD-6). Option A can be proposed later on top.
2. Approve each new public name of option B.
   - Action: approve `CompileOptions.resources`, the types `ResourceDeclaration` and `SamplerState`, `BindEntry.textureFormat`, `BindEntry.samplerState`, and the same two fields on `PackBinding.resource`. If the owner prefers other words, give them.
   - Reason: a new name that a host reads is the owner's decision (OD-14, as change 0179 treated `typeshade/compiler`).
   - Risk: the names become a promise on the public surface.
   - Undone: yes, before the first release (OD-6).
3. Choose the spelling of the declaration.
   - Action: accept WebGPU's own spelling for the input and the output (`GPUTextureFormat` strings, the members of `GPUSamplerDescriptor`, per-axis address modes, `clamp-to-edge`). Recommended.
   - Reason: a consumer passes the output to `createSampler` unchanged, as `storageFormat` does. The alternative is the runtime's `SamplerOptions` (`filter`, `address: 'clamp'`), which has one address for all axes (F6).
   - Risk: two vocabularies stay in the repository (the runtime's and WebGPU's). A host with TypeShade writes the sampler twice.
   - Undone: yes, before implementation. After it, a spelling change breaks each consumer of the JSON.
4. Decide whether the runtime checks the declared format.
   - Action: decide that stage 2 (an optional second pull request) makes `load(pack)` refuse a texture whose format differs from the declared one. Recommended: not now.
   - Reason: it uses the declaration for a host that has TypeShade, as storage textures already do. It adds a refusal at run time and a bundle cost in `typeshade/runtime`, where the room is small (OD-18).
   - Risk: a texture that worked with a different compatible format starts to fail to bind. This follows OD-13, and it is a behaviour change.
   - Undone: yes.
5. Decide whether the facts must also be written in the `.shade.ts`.
   - Action: decide "no" for now, which leaves option A and option D unbuilt. If the answer is "yes", a proposal for option A (new names, §9.3 rows, Rule 13.6) or for D (after change 0153) follows.
   - Reason: A strains OD-3 and has no WGSL source (P1). D has no design until change 0153 merges.
   - Risk: the reporter keeps the facts outside the file.
   - Undone: yes. Option A or D can still be proposed.

## What it owes downstream

For option B. In the draft, this is the expected work. At acceptance, the agreed responsibilities are recorded. Actual downstream changes, compiler pins and `compiler-changes.md` records are tracked separately after implementation.

- `typeshade/web`: the reflection page, the API reference of `CompileOptions.resources`, `BindEntry.textureFormat`, `BindEntry.samplerState` and `PackBinding`, in English and in Korean. The new section of surface §15. Not searched yet.
- `vscode-typeshade`: the skill's text on the options of `compile()` and on `reflect()`. No hover or completion work under option B. Not searched yet.
- The consumer of issue #2214 (the composition-shader pilot): replace the separate document with the `resources` option. This repository does not track it.
