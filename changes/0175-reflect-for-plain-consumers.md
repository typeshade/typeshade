---
id: '0175'
title: reflect() and the manifest tell a consumer that has only the GLSL, the WGSL and the JSON what it needs to bind them
status: draft
rules:
  - '3.4'
  - '6.8'
  - '11.10'
surface:
  - 62
  - 69
exports:
  - EntryIoField
  - VertexAttr
  - EntryInfo
  - FieldLayout
  - StructLayout
  - Reflection
  - PackIo
  - PackEntry
  - PackBinding
  - BindEntry
exports-removed: []
codes: []
examples: []
names: []
downstream:
  - repo: typeshade.github.io
    what: The API pages of `EntryIoField`, `VertexAttr`, `EntryInfo`, `FieldLayout`, `StructLayout`, `Reflection`, `PackIo`, `PackEntry`, `PackBinding` and `BindEntry`, and the pages that quote surface §62 and §69, follow the accepted options. compiler-changes.md records 0175 (not searched)
  - repo: vscode-typeshade
    what: The skill's text on `reflect()` and the manifest follows the accepted options, if it names these records (not searched). compiler-changes.md records 0175
---

**Document control**

| Field                         | Record                                                                                                                                                                                                                                                                                            |
| ----------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Identity and status           | Proposal 0175, `status: draft`. The front matter is the identity and lifecycle authority.                                                                                                                                                                                                         |
| Date and attribution          | 2026-12-09, UTC (the drafting date). A Claude Code agent (Sonnet) drafted it from issues typeshade/typeshade#2158, #2159, #2160 and #2162 and the brief of the orchestrating session. This row is attribution, not approval.                                                                      |
| Applicability / Effectivity   | `src/core/reflect.ts`, `src/core/reflect/` (`entry-types.ts`, `layout.ts`, `bind-entry.ts`, `reflection.ts`), `src/core/manifest.ts`, `src/core/manifest-types.ts`, `docs/language-design.md` (Rules 3.4, 6.8, 11.10), `docs/use-typeshade-surface.md` (§62, §69). No release is assigned (OD-6). |
| Review baseline               | `origin/main` at `1735215e4d7b3079157a3804cbfc854957f20a02`. Every "today" claim below was measured at that commit on 2026-12-09 with the programs of the four issues.                                                                                                                            |
| Review and revision authority | No PR is assigned when this text is written. The record is updated with the PR reference when the draft PR opens. Git records revisions. PR review and merge records establish decisions.                                                                                                         |

## What changes

This proposal changes no code. It records facts, lists the options for each gap and recommends one option for each. Each new field name is a question for the owner (OD-14), in the section "Questions for the owner".

### Facts at the baseline

All JSON below was produced with `compile()`, `reflect()` and `packModule()` on the program of the named issue.

- F1. **Pull request A is empty.** Issue #2159 asked for a fix of the record of a sampler under existing text. The existing text does not decide it. Rule 3.4 says the record of a binding "carries that spelling as `emittedGlsl`". Surface §62 says `emittedGlsl` "is always present". Change 0151, P1, types the field as `string`, not `string | undefined`. The GLSL of a sampler has no spelling, because the writer fuses the sampler into its texture. Each possible fix makes the field absent, makes its type wider, or adds a field. Each of these changes an approved text. So no commit with `Change: none, Rule N.M` can make the compiler follow the text.
- F2. **The manifest already carries texture-sampler pairs; `reflect()` does not.** `packModule()` gives `gl.draws.<entry>.samplers`, a map from the authored name of a texture to the authored name of its sampler (`src/core/manifest.ts:316-366`, type `PackGlDraw.samplers`, `src/core/manifest-types.ts:267`). Rule 11.10 already says the manifest carries "texture-sampler pairs". For the program of #2159 the map is `{"tex":"smp"}`. For one entry that samples `t1` and `t2` with `s1` it is `{"t1":"s1","t2":"s1"}`. For an entry that samples `t1` with `s1` and `s2` the draw has no pairs: it reads `{"none":"… it samples \"t1\" with \"s1\" and \"s2\", and a texture with more than one sampler is not supported yet on the WebGL2 tier …"}`. `reflect()` has no pair at all. A map keyed by texture holds one sampler for each texture, so it cannot name two.
- F3. **The pair is a property of the calls of an entry.** One module can pair `s1` with `t1` in one entry and with `t2` in another. A pair therefore belongs to an entry, not to a binding. The manifest keeps it under the entry's WebGL2 draw, so a WebGPU consumer and a compute entry get no pair from it.
- F4. **`reflect()` omits interpolation, and the manifest adds it afterwards.** `src/core/manifest.ts:817` documents `entryIo` as "an entry's stage interface with each field's interpolation, which `reflect()` leaves out". `EntryIoField` has `name`, `emitted`, `type`, `location` and `builtin` only (`src/core/reflect/entry-types.ts:40-60`). `PackIo` adds `interpolate?: string`. Change 0135 (the change that made entry IO come from WGSL) keeps `interpolate` as an option of `location<n, T, O>` and records no reason to leave it out of `reflect()`. The agent found no recorded decision. This is an omission, not a decision (fact: no text found; inference: no decision exists).
- F5. **The manifest writes `interpolate` only where the author wrote it, and as one string.** For the program of #2158 the vertex outputs read `"interpolate":"perspective"`, `"interpolate":"flat"` and `"interpolate":"perspective, centroid"`. A program whose `id: location<0, u32>` has no option has no `interpolate` in the manifest, yet its GLSL says `flat out uint id;` and its WGSL carries `@interpolate(flat)` (surface §53: an integer varying has no other choice). A consumer that reads only the JSON cannot tell that `id` is flat.
- F6. **An entry IO field and a vertex attribute have no GLSL spelling in the JSON.** `EntryIoField.emitted` and `VertexAttr.emitted` are the WGSL spelling. For the program of #2158 the GLSL declares `layout(location = 0) in vec2 a_position;` and the JSON says `{"name":"position","emitted":"position","location":0,"type":"vec2<f32>","offset":0}`. Surface §62 says a GLSL vertex input is spelled `a_` and its name, and takes a fresh spelling when a name of the stage collides. A varying can also take a fresh spelling (`v` gives `v_out`), and a fragment output can be `_ret0` where `_ret` is taken. Change 0151, amendment A1, records that `VertexAttr`, `EntryInfo` and the records of a struct and of a field carry `emitted` only. That was a statement of the state then, and no entry of `docs/owner-decisions.md` makes it a rule.
- F7. **A struct that no binding uses has no layout.** For the program of #2160, `reflect().uniforms` and `bindGroups` are empty, and `reflect()` has no `structs` key. The manifest has `structs: [{"name":"Params","emitted":"Params","fields":[{"name":"origin","emitted":"origin","type":"vec2<f32>"}, …]}]` with names and types only, no offset and no size. `wgslLayout(struct, kind)` computes a layout, but it takes a `StructDecl`, so a consumer without TypeShade cannot call it.
- F8. **A layout depends on the address space (Rule 6.8).** Measured with `wgslLayout` on the struct of #2162 (`ops: array<vec4i, 8>; ranges: array<f32, 4>; m: vec4u`): under `std140` (uniform) `ranges` is 64 bytes with a stride of 16 and the struct is 208 bytes; under `std430` (storage) `ranges` is at offset 128 with a size of 16 (stride 4), `m` moves from offset 192 to 144, and the struct is 160 bytes. For the struct of #2160 (`origin: vec2; planeInfo: array<vec4i, 4>; A: vec4`) the two layouts are equal (size 96). Whether two layouts are equal is a property of the struct. A consumer cannot know it from the record of one layout.
- F9. **The manifest already has the structured field description that #2162 asks for, for a bound buffer.** `PackBinding.layout` is a `PackLayout`: `{"kind":"array","length":8,"stride":16,"element":{"kind":"vector","size":4,"type":"i32"}}` for `ops`, and `{"kind":"array","length":4,"stride":16,"element":{"kind":"scalar","type":"f32"}}` for `ranges` (`src/core/manifest-types.ts:111-143`). `reflect().uniforms[].fields[]` (`FieldLayout`) has only the string `type` (for example `"array<vec4<i32>,8>"`), `offset`, `align` and `size`.

### Per issue: JSON before and after, options, recommendation

Each "after" is what the recommended option gives. Field names in the "after" are provisional until the owner answers the questions.

#### #2158a. Interpolation of an entry input and output

Before (`reflect().entries[0].io.outputs` of the program of #2158): `{"name":"flatId","emitted":"flatId","type":"u32","location":1}`.

After: `{"name":"flatId","emitted":"flatId","emittedGlsl":"flatId","type":"u32","location":1,"interpolate":"flat"}`. The same field is in `PackIo`, where it exists today.

Options:

- 2158a-1. Add `interpolate?: string` to `EntryIoField`, with the spelling `PackIo` already uses. Where the author states no option, write nothing, as `PackIo` does today. Cost: F5 stays: the consumer must know that an integer varying is flat. Additive. Undoable.
- 2158a-2. As 2158a-1, and write the effective interpolation for every `location` field: `"flat"` for an integer, `"perspective"` for a float with no option. The record then matches the GLSL and the WGSL. Cost: `PackIo.interpolate` is now present where it was absent. A reader that took absence to mean "the author wrote none" changes its result. The agent found no such reader in `src/runtime` and `src/core/host-*.ts` (a search of `interpolate` there found none outside `src/runtime/program.ts` imports). The runtime does not read the field. Additive. Undoable.
- 2158a-3. Add a structured form (`{"type":"perspective","sampling":"centroid"}`) beside the string. Cost: two spellings of one fact. A new name for each part.
- 2158a-4. Make no change. Document that the consumer that needs interpolation reads the manifest (`packModule()`), not `reflect()`. Cost: the reply to #2158 is "use the other JSON". The manifest also hides the effective value (F5).

Recommendation: 2158a-2. It states the fact the GLSL states (OD-13: nothing is left out with no word; a record that omits `flat` for an integer says nothing about a fact the GLSL carries). It adds no construct (OD-3). One spelling stays (the existing string). Rule 11.10 already says the manifest carries "interpolation" for each entry input and output, and F4 shows `reflect()` lacks it only by omission.

#### #2158b. The GLSL name of an entry input and output

Before: `{"name":"position","emitted":"position","location":0,"type":"vec2<f32>","offset":0}`.

After: `{"name":"position","emitted":"position","emittedGlsl":"a_position","location":0,"type":"vec2<f32>","offset":0}`. `EntryIoField` gains the same `emittedGlsl`. A builtin field has none, since the GLSL spells it `gl_*`.

Options:

- 2158b-1. Add `emittedGlsl: string` to `VertexAttr`, `EntryIoField` and their manifest twins, with the meaning and the name of the field of a binding (Rule 3.4, changes 0070 and 0151). The GLSL writer's spelling plan gives the value (change 0151: the writer resolves the name; no reader picks). Cost: Rule 3.4 and surface §62 say that a struct and a field carry `emitted` only. The text is amended to say that an entry input, an output and a vertex attribute carry `emittedGlsl` too. Additive for a reader. Undoable.
- 2158b-2. Document the spelling rule (`a_` and the name, fresh spelling on collision) and let the consumer apply it. Cost: the rule has collision cases (§62), and a consumer that re-implements them drifts from the writer. This is the drift that change 0151 removed for bindings.
- 2158b-3. Make no change. The issue itself says binding by location works. Cost: a consumer that looks up an attribute by name (`gl.getAttribLocation`) cannot use the JSON.

Recommendation: 2158b-1, for the reason of change 0151 (the writer resolves the name once, and a reader chooses nothing) and OD-9 (the emitted text need not look like the source, so the record must say what it is).

#### #2159. A sampler has no GLSL uniform, and where the pairs appear

Before (`reflect().bindGroups[0].entries`, the program of #2159): the record of `smp` is `{"name":"smp","emitted":"smp","emittedGlsl":"smp","space":"uniform","resourceKind":"sampler",…}`. The GLSL declares `uniform sampler2DArray tex;` only, and `gl.getUniformLocation(p, "smp")` is `null`.

After: the record of `smp` is `{…,"emittedGlsl":"smp","fusedInGlsl":true,…}`, and the entry `fs` carries `"samplerPairs":[{"texture":"tex","sampler":"smp"}]`. The pair list of an entry that samples `t1` with `s1` and `s2` is `[{"texture":"t1","sampler":"s1"},{"texture":"t1","sampler":"s2"}]`, and the WebGL2 draw keeps its own refusal text (F2).

Options for the record of the sampler:

- 2159a-1. Keep `emittedGlsl`, and add `fusedInGlsl?: true` to the record of a sampler (the pattern of `injected?: true`). Document in Rule 11.10 that a sampler's `emittedGlsl` is the spelling it would take, and that a GLSL host reads the texture's. Cost: `emittedGlsl` still names a uniform that does not exist, and the flag says so. One new name. Additive. Undoable.
- 2159a-2. Omit `emittedGlsl` on a sampler. Cost: it reverses change 0151 P1 and the sentence "always present" (§62). The type of `emittedGlsl` becomes optional on `BindEntry` and `PackBinding`, a reshape of two exports. A reader that follows 0151 reads `undefined` for a sampler. This changes the meaning of an existing field, so `schema` of Rule 11.10 goes from 3 to 4, and the runtime refuses each stored schema-3 manifest (`src/runtime/program.ts:471`). Not additive.
- 2159a-3. Type `emittedGlsl` as `string | null`, `null` for a sampler. Cost: a reshape of the same two exports, and the same schema bump as 2159a-2. A reader that passes it to `getUniformLocation` gets `null`, which is the honest value.
- 2159a-4. Give the sampler the GLSL name of its texture. Cost: a sampler that pairs with two textures has two names. Rejected: the record would say a falsehood in a new way.

Options for the pairs:

- 2159b-1. Add `samplerPairs` to `EntryInfo` (`reflect()`) and `PackEntry` (the manifest). It lists, for each entry, each `{texture, sampler}` pair its calls make, by authored name (F3). It lists a texture that has two samplers twice. It lists no texture that is only loaded or measured. `gl.draws.<entry>.samplers` stays as it is. Cost: one new name, and the same fact in two places in the manifest. Additive. Undoable.
- 2159b-2. Add the pair to the record of the texture and of the sampler (`samplesWith`). Cost: a pair differs by entry (F3), so a binding-level field is a union over entries, or wrong. Rejected.
- 2159b-3. Make no change. The WebGL2 consumer reads `gl.draws`. Cost: a WebGPU consumer, a vertex entry and a compute entry get nothing (F3), and `reflect()` stays without the fact that Rule 11.10 gives the manifest.

Recommendation: 2159a-1 and 2159b-1. The flag is additive and keeps `schema` 3 (2159a-2 and 2159a-3 change meaning and bump it). The pair list is the fact the consumer lacked, in the place where the fact is true (an entry). Rule 11.10 already promises "texture-sampler pairs" in the manifest, so 2159b-1 makes `reflect()` and the manifest say the same (Rule 12.7 one vocabulary). OD-11: a texture with two samplers is "not supported yet" on the WebGL2 tier, not impossible, so the pair list states it and the draw keeps its refusal.

#### #2160. The byte layout of a struct that has no binding

Before (`reflect()` of the program of #2160): `uniforms: []`, `bindGroups: []`, no `structs` key. Manifest `structs[0]` has names and types only.

After: `reflect().structs` is `[{"name":"Params","emitted":"Params","layouts":{"uniform":{"rule":"std140","size":96,"align":16,"fields":[{"name":"origin","emitted":"origin","type":"vec2<f32>","offset":0,"align":8,"size":8}, …]},"storage":{"rule":"std430","size":96,"align":16,"fields":[…]}}}]`. For a struct whose uniform layout is refused (a two-row matrix, `TS8051`), the `uniform` member is `{"refused":"mat2x2 in std140 is not supported"}`, the text the compiler gives at a binding. The manifest `structs[]` entry gains the same `layouts`.

Options:

- 2160-1. Report both layouts for each struct, named by the rule of the address space (`uniform`: std140, `storage`: std430), and a refusal in place of a layout where one space cannot hold the struct. The consumer picks the space its host buffer uses. Cost: a new array `structs` on `Reflection` and a new member on the manifest `structs[]`, and the names `structs`, `layouts`, `uniform`, `storage`, `rule` and `refused`. The two layouts are equal for many structs, which repeats data. Additive. Undoable.
- 2160-2. Report one layout for a struct, `std140`, as for the uniform bindings. Cost: a consumer that puts the struct in a storage buffer reads a wrong offset where F8 shows the layouts differ. This is the failure Rule 6.8 exists to prevent.
- 2160-3. Let the host name the space (`reflect(m, { structs: "uniform" })`). Cost: a new option name, and a consumer without TypeShade cannot call `reflect()` again. The manifest is a fixed JSON and cannot take an option.
- 2160-4. Make no change. Cost: the consumer borrows offsets from another build, as the issue says.

Recommendation: 2160-1. Rule 6.8 says the layout stands "under the rule of its space", so the record names the rule, as `PackBinding.rule` already does. The cost of the repeated data is small. The struct set is the set `structs[]` of the manifest holds today, so no new selection rule is needed. The implementation must state in Rule 6.8 which structs appear (a struct a binding does not use, and a struct a helper takes as a parameter).

#### #2162. Structured field types

Before (`reflect().uniforms[0].fields` of the program of #2162): `{"name":"ranges","emitted":"ranges","type":"array<f32,4>","offset":128,"align":16,"size":64}`.

After: the same field and `"layout":{"kind":"array","length":4,"stride":16,"element":{"kind":"scalar","type":"f32"}}`. The field `m` gets `"layout":{"kind":"vector","size":4,"type":"u32"}`. This is the vocabulary of `PackLayout`, as the manifest gives it for the buffer today (F9).

Options:

- 2162-1. Add `layout?: PackLayout` to `FieldLayout`, with the words of the manifest: `kind`, `length`, `stride`, `element`, `size`, `type`, `columns`, `rows`, `columnStride`. The same member is in each field of the new `layouts` of #2160. One name (`layout`) is new, and no new word. A nested array, a matrix and a struct are all expressible. Cost: the issue's words differ (`count` for `length`, `components` for `size`, `scalar` for `type`, `elementType` for `element`). Additive. Undoable.
- 2162-2. Add the issue's flat fields (`elementType`, `count`, `stride`, `scalar`, `components`) to `FieldLayout`. Cost: five new names. The flat form cannot express an array of arrays, an array of structs or a matrix without more names. It makes a second vocabulary beside `PackLayout`.
- 2162-3. Document the grammar of the string `type` and promise it is stable. Cost: it keeps the consumer's parser, which is the cost the issue names.
- 2162-4. Make no change. The consumer reads `bindings[].layout` of the manifest (F9). Cost: that holds for a bound buffer only, so it does not serve #2160.

Recommendation: 2162-1. It reuses one vocabulary in `reflect()` and the manifest (Rule 12.7), it adds no word the host must learn twice, and it works for the nesting that 2162-2 cannot express.

### Schema and old readers

- The recommended options are additive: new optional or new array members, no existing field changes its type or meaning, one exception below. Rule 11.10's `schema` stays 3. A reader of schema 3 ignores a member it does not know. The runtime's check is an equality on `schema` (`src/runtime/program.ts:471`), so a new member does not stop it.
- The exception is 2158a-2: it writes `interpolate` where it was absent. No reader of the repository takes absence as a signal (F4 search). A reader outside the repository is not known.
- `reflect()` carries no schema number. A reader of the old `reflect()` shape reads the members it knows and ignores the rest.
- Options 2159a-2 and 2159a-3 change the meaning or the type of `emittedGlsl` and need `schema` 4. Under OD-6 nothing is released, so the cost of a bump is the stored manifests that the runtime refuses (change 0151 D2 records the same cost for schema 3).
- No option removes or renames a field.

## Why

Issues #2158, #2159, #2160 and #2162 come from one pilot. A consumer received GLSL ES 3.00, WGSL and the `reflect()` JSON, and had no TypeShade. The pilot passed byte for byte. The four issues are the gaps where that consumer still read the shader text, hard-coded an offset or parsed a type string.

Rule 11.10 already lists most of these facts for the manifest: interpolation, texture-sampler pairs, and "every offset, size and stride". The facts are in the code for the manifest (F2, F4, F9) and not in `reflect()`, or are in neither (F6, F7). The proposal makes the two JSON objects tell the same facts, and adds the GLSL spelling where change 0151 left a gap.

## Owner's decisions

The proposal rests on these entries of `docs/owner-decisions.md` and reverses none of them.

- OD-3. Every option adds JSON that the compiler computes. No option asks the author for a construct. The recommended options add no author-facing name.
- OD-6. Nothing is released. Option costs of a schema bump or a type change count only against stored manifests.
- OD-9. The emitted text need not look like the source. A fused sampler is the compiler's lowering, and the record states it (2159a-1, 2159b-1).
- OD-11. "Two samplers for one texture" is "not supported yet" on the WebGL2 tier. The pair list reports the pairs, and the draw keeps its refusal (2159b-1).
- OD-13. A record that names a uniform the GLSL does not declare, or omits the interpolation the GLSL states, leaves a fact out with no word. The recommendations state the fact.
- OD-14. A new name that a host reads waits for the owner. Each is a question below. The words of a diagnostic are not in this proposal.
- OD-18. A bundle ceiling is set per milestone. The implementation measures the bundles and raises a budget in its own pull request where the manifest types grow.

OD-1, OD-2, OD-4, OD-5, OD-7, OD-8, OD-10, OD-12, OD-15, OD-16 and OD-17 do not bear on this proposal. OD-4 requires that the owner sees the before and after JSON above before deciding.

## Why the compiler cannot do it

Not applicable: the proposal adds no author-facing name, rule construct, diagnostic code or surface form. It adds JSON members that the compiler writes. Rules 3.4, 6.8 and 11.10 and surface §62 and §69 change in text. The compiler does the work in each recommended option; the author writes nothing new.

## Questions for the owner

New names that a host reads. The recommendation is first in each item. The agent asks, since OD-14 keeps new names with the owner.

1. Add `interpolate` to `EntryIoField`, with the spelling of `PackIo`, and write the effective value for each `location` field (2158a-2).
   - Reason: the GLSL and WGSL state it, and the JSON lets a consumer read it (F5).
   - Risk: low. `PackIo.interpolate` appears where it was absent.
   - Undoable: yes, before a release (OD-6).
2. Add `emittedGlsl` to `EntryIoField` and `VertexAttr`, and to their manifest twins (2158b-1).
   - Reason: the writer resolves the name once, and a reader chooses nothing (change 0151).
   - Risk: low. It amends the sentence of Rule 3.4 and §62 that says these records carry `emitted` only.
   - Undoable: yes.
3. Add `fusedInGlsl?: true` to the record of a sampler (2159a-1).
   - Reason: the record says that the sampler has no uniform of its own, and `schema` stays 3.
   - Risk: low. `emittedGlsl` still names a uniform that does not exist, and Rule 11.10 says so. The alternative 2159a-2 is truthful and costs a schema bump.
   - Undoable: yes.
4. Add `samplerPairs` to `EntryInfo` and `PackEntry` (2159b-1). Each pair is `{texture, sampler}`.
   - Reason: a consumer needs the pairs of each entry, on WebGPU and WebGL2.
   - Risk: low. The manifest holds a pair twice (here and in `gl.draws`).
   - Undoable: yes.
5. Add `structs` to `Reflection`, and `layouts` to `structs[]` of the manifest, each with `uniform` and `storage` members that carry `rule` and the fields, or `refused` (2160-1).
   - Reason: Rule 6.8 makes a layout depend on the address space, and the consumer chooses the space (F8).
   - Risk: medium. It adds six names and repeats data where the layouts are equal.
   - Undoable: yes.
6. Add `layout` to `FieldLayout`, with the words of `PackLayout` (`length`, `stride`, `element`, `size`, `type`) and not the words of #2162 (`count`, `components`, `scalar`, `elementType`) (2162-1).
   - Reason: one vocabulary in `reflect()` and the manifest, and it expresses nesting.
   - Risk: low. The issue's author sees other words than the ones asked for.
   - Undoable: yes.
7. Keep `schema` at 3 (all recommended options).
   - Reason: the options are additive, and a bump makes each stored manifest stale.
   - Risk: low. The one risk is 2158a-2 (item 1), which writes a member that was absent.
   - Undoable: yes, a later proposal can bump it.

## What it touches

- Rule 3.4 (the sentence that a struct and a field carry `emitted` only: items 2 and 5 amend it), Rule 6.8 (the layout of a struct that no binding uses, and the names of its two spaces: item 5), Rule 11.10 (the interpolation of `reflect()`, the pairs of an entry, the GLSL spelling of an entry input, an output and a vertex attribute, the layouts of a struct, the structured layout of a field, and the schema number).
- Surface §62 (the GLSL spelling of an entry IO field and a vertex attribute, a sampler's `emittedGlsl`) and §69 (the new members of the manifest).
- Exports (`src/__api__/surface.md`, `bun run bake:api-surface`): `EntryIoField`, `VertexAttr`, `EntryInfo`, `FieldLayout`, `StructLayout`, `Reflection`, `PackIo`, `PackEntry`, `PackBinding` and `BindEntry` gain members. `StructLayout` and `Reflection` change only if item 5 is accepted.
- Tests that the implementation adds: for each item, `compile()`'s emit and the JSON on the same source (the issue's program), and `getDiagnostics` of the language service on that source, since the proposal adds no author-facing name (`bothTake`, `src/testing/both-halves.ts`). A test of the pairs covers a 2D texture, a 2D array texture, two textures with one sampler and one texture with two samplers. A test of the layouts compares `reflect()` with Tint's WGSL reflection for a struct in a uniform and in a storage buffer (Rule 13.3).
- Documents: `docs/language-design.md` Rules 3.4, 6.8 and 11.10, `reqs/` (`bun run reqs:sync`, `python scripts/doorstop-check.py -C`), `docs/use-typeshade-surface.md` §62 and §69, `CHANGELOG.md`.

### Draft impact estimate

- Known: the manifest already holds items 1 (as a string), 4 (per WebGL2 draw) and 6 (per bound buffer). Their implementation in `reflect()` reuses those computations. Items 2, 3 and 5 are new data. Item 2 needs the GLSL writer's spelling plan for entry IO (`src/core/backends/glsl/`), and the agent has not read it in detail.
- Unknown: the effect on the `typeshade/runtime` bundle size (`scripts/bundle-budget.json`) where `PackEntry` and `PackBinding` grow. It is measured at implementation (OD-18).
- Unknown: the number of tests that name `interpolate`, `emitted` or `layout` and change. Change 0151 measured 12 of 238 files for a similar change.
- Unknown: duration and cost. No basis exists yet.
- To resolve before acceptance: the seven questions above.

### Independent review record

Not yet performed. The review of `changes/README.md` (Independent review) is required before the owner decides. This section records the reviewer, the date, the revision, each finding and the answer when the review runs.

### Approval and plan record

This record does not yet apply. Acceptance will need the owner's answers to the questions above, the review and merge reference, the approved revision and scope, and the validation evidence below.

### Configuration and validation record

This record does not yet apply. Delivery will need the accepted revision, the implementing PRs, the delivered configuration, and the results of the functional checks (the tests above, `bun run docs:impact`, `bun run docs:refs`, `bun run reqs:sync`, `python scripts/doorstop-check.py -C`, the compile gate) and the document audit.

## What it owes downstream

- `typeshade.github.io`: the API pages of the ten exports above, and the pages that quote §62 and §69, follow the accepted options. The agent did not search the repository (not reachable from this session). Pending.
- `vscode-typeshade`: the skill's text on `reflect()` and the manifest, if it names these records. Not searched. Pending.
- `compiler-changes.md` of each repository records 0175 at the pin that carries the implementation.
- Radiance, TypeNN, TypeCV and TypeAudio: no use of these records is known. Not searched.
