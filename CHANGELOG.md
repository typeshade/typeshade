# Changelog

All notable changes to `typeshade` are recorded here. The format follows
[Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and the project follows
[Semantic Versioning](https://semver.org/spec/v2.0.0.html). Before `1.0.0` the minor is the breaking
position: a breaking change ships only in a new `0.N.0`, and a `0.N.P` only fixes and adds.
What counts as breaking, and the deprecation window a change of meaning takes, are design rules
13.9 and 13.10 (`docs/language-design.md`; the procedure is `RELEASING.md#7-versions-and-deprecations`).
A released version is headed `## [X.Y.Z] - YYYY-MM-DD`.

This file starts where TypeShade was separated from the X-GIS monorepo. Everything before that
— the IR, the three backends, the pass pipeline, and the breaking changes that shaped them — is
in [`docs/HISTORY.md`](docs/HISTORY.md), kept as its generator produced it. `0.1.0` is the first
official release (Rule 13.9 defines one). Before it, the `typeshade` package on npm held only the
placeholder `0.0.0`, and the builds that bundled the compiler were tests (`docs/owner-decisions.md`
OD-6).

## [Unreleased]

### Changed

- **The bundle ceilings are set again** (OD-18, amended 2026-12-14). `bun run bake:bundle-ceiling` ran on the merge commit `bf93eb7fc` of 2026-12-23 (reference of `scripts/bundle-ceiling.json`), because the batch of fixes of pull request #2891 measured `typeshade/emit` at 140503, past its ceiling of 140385. The owner approved it on 2026-12-23. Ceilings, before to after: `typeshade/runtime` bytes 121349 to 121981, split.initial 70225 to 70545, split.total 125880 to 126432; `typeshade/emit` bytes, split.initial and split.total 140385 to 143246; `typeshade/fuse` bytes 135626 to 135637, split.initial 18501 to 18500, split.total 135175 to 135183; `typeshade/algorithms` bytes 75057 to 75499, split.initial 72552 to 72977, split.total 74366 to 74791; `typeshade/random` bytes 55356 to 55651, split.initial 54622 to 54946, split.total 55051 to 55374. Measured sizes since the reference `6cc14c4e`: `typeshade/emit` 136297 to 139074, `typeshade/runtime` 117815 to 118429. No budget changes.
- **`configure()`, `device.load()` and `device.fuse()` refuse a key that they do not take** (OD-13). Each dropped a misspelled key with no word: `configure({ perfer: ['cpu'] })` counted as `configure({})` and restored the default tier order and the automatic flavor, `device.load(m, { consle: true })` recorded nothing, and `device.fuse(body, { chunck })` ran with no chunk. Each is now a `TypeError` that names the call, the key and the keys taken, also for a key that holds `undefined`. A refused `configure()` changes no state, `load()` refuses on every tier, also a second argument that is neither an object nor `undefined` (`device.load(): the second argument takes an object, { console }.`), and `fuse()` checks its second argument and `chunk` and rejects its promise. The eager-runtime slack of `scripts/bundle-boundary/eager-runtime.ts` rises from 8340 to the measured 8464 raw bytes. The `typeshade/runtime` budgets of `scripts/bundle-budget.json` rise to the measured gzip bytes: `bytes` 118167 to 118429, `split.initial` 68319 to 68491, `split.total` 122574 to 122750 (ceilings 121349, 70225 and 125880).
- **`createDevice()` refuses a key that `DeviceOptions` does not take** (OD-13). `createDevice({ runtime: { device } })` from JavaScript, or through a cast, opened on the default `prefer` and never used the host's device; a misspelled key (`preffer`, `timeBudget`) was dropped the same way. Each is now a `TypeError`: `createDevice() sets runtime, which DeviceOptions does not take; DeviceOptions takes the keys limits, features, poolBytes, fp64Flavor, subgroups, timeBudgetMs, programs, console, consoleBytes, emit, prefer and device.` A key that holds `undefined` is refused too, as `device.texture()` refuses it. A host that adds keys of its own with `DeviceOptions & { … }` takes them off before the call. The eager-runtime slack of `scripts/bundle-boundary/eager-runtime.ts` rises from 8338 to the measured 8340 raw bytes. The `typeshade/runtime` budgets of `scripts/bundle-budget.json` rise to the measured gzip bytes: `bytes` 117815 to 117922, `split.initial` 68180 to 68258, `split.total` 122214 to 122285 (ceilings 121349, 70225 and 125880).

### Added

- **A shader module imports the value of a constant from a plain TypeScript file** (change 0208, issue #2638). `import { LAYOUT } from "./layout"` of a file without `"use typeshade"` compiles: the shader reads each number, boolean, field, enum member and array as if the author had written the value there. The compiler computes the value as ECMAScript does, from the file's syntax, and never runs the file. What has no such value is `TS8072` with its own sentence, and what the compiler does not compute, such as `Math.random` or a `Math` that a plain file writes, is refused rather than guessed. A numeric enum member is also an array size. A `.tsx` file is read, and the editor reports no literal-type error where the compiler takes the program. Before, every such import was `TS8072` `is not a shader module`. The Vite plugin compiles the shader again when the plain file changes.
- **Function values: loop tests, optional arguments and setters** (change 0162, part 2f). A call of a held function value that drops an argument with an effect runs in the test of a `while` or `for` loop: the argument runs once for each test. An optional value, or a written `undefined`, that reaches a default parameter takes the default, and is evaluated once. A setter takes a function.
- **Function values: shared objects and counted loops** (change 0162, part 3b). A function value reads `this`, an object or array parameter, a fixed-size array and an outer variable of a nested function: the value and its caller hold one object, as in TypeScript. A counted loop that makes such values makes a new variable on each trip. A form that cannot hold one object, a loop with no count the compiler knows, and cells above 4096 bytes are `TS8099`, not supported yet. Three programs that computed a wrong value with no diagnostic are now right: a function value that writes an object parameter wrote a copy, a `for` counter read by an arrow function was one variable for all trips, and an object that a value holds and its maker returns was a copy. No bundle of `typeshade` changes.

- **`typeshade/wasm`: `compile()` in a browser** (change 0198, Decisions 4, 12 and 13). `await initCompiler()` once starts the compiler on the TypeScript wasm build of `@typescript/typescript-wasip1-wasm`, an optional peer dependency at the exact version of `typescript` (`7.1.2`). After it `compile()` stays synchronous, on the main thread and in a Worker. A `compile()` before the init, and one after an internal failure of the wasm build, gives the new error `TS8081`, in `compile()` and in the language service's `getDiagnostics`; the other requests of the language service give no answer. After an internal failure of the wasm build only the failing `compile()` reports `TS8081`, and the compiler starts again by itself (in the background on a browser main thread); a source that nests too deeply for the wasm build gets its own `TS8081` sentence, and so does a missing or wrong wasm build on Bun or on Node without the platform package. `hostFace()` reports `TS8081` in its diagnostics. `isTypeshadeSource`, `hasUseTypeshadeDirective` and `findUseTypeshadeDirective` read the directive with the TypeScript scanner and start no compiler, so they answer before the init; `findUseTypeshadeDirective`, `hasUseTypeshadeDirective` and `isTypeshadeSource` take no file name any more, since the read does not use one. On Node with the native binary `initCompiler()` loads nothing. Under Bun, and on Node without the platform package, the compiler starts the installed wasm build by itself. The Vite plugin's `config()` adds `optimizeDeps.exclude: ['@typescript/typescript-wasip1-wasm']`, so `vite dev` serves `tsc.wasm`. A build of a page that never imports `typeshade/wasm` holds no `tsc.wasm` (53.7 MB, 13.5 MB with gzip). No bundle budget changes: no budgeted subpath reaches the compiler.
- **`@typeshade/prettier-plugin`: Prettier formats a `"use typeshade"` file** (change 0197). A new package at `packages/prettier-plugin/`, not released (OD-6). It registers the parser `typeshade` and the language `TypeShade` for `.shade.ts`, so `{ "plugins": ["@typeshade/prettier-plugin"] }` in `.prettierrc` formats a shader file that stock Prettier refuses with `Decorators are not valid here`. A stage attribute (`@vertex`, `@fragment`, `@compute([8, 8])`, `@workgroup_size([4])`) before a declaration takes its own line; one written after `export`, and an attribute on a parameter, stays inline. Comments around and inside an attribute stay before the declaration. A file with no such decorator formats as the parser `typescript` formats it. A decorator the plugin cannot place makes it throw, and it never drops one. Prettier 3.6 and later select the parser by the name `.shade.ts`; Prettier 3.5 needs an `overrides` entry with `"parser": "typeshade"`. The root adds `prettier` 3.10.3 and 3.5.3 as devDependencies for its tests. No bundle of `typeshade` changes.
- **`group<G, T>`: a `declare` binding in a bind group of the author's choice** (change 0190, part of #2358, item 5). `declare const obj: group<1, uniform<Obj>>` puts `obj` in group 1, at the next free slot of that group, on the WebGPU, WebGL2 and CPU tiers; a binding with no `group<…>` stays in group 0, so a program that exists today compiles to the same bytes. The compiler keeps one slot counter for each group, which moves the slots of a program that mixes a call-form binding of another group with a plain `declare` (the second binding of group 0 takes slot 1, not the number the first group left). A bad `G`, or one above 2147483647 (the largest `i32`, which is what Tint reads an `@group` literal with no suffix as), is `TS8028`; `group<…>` on a local, an override or a second `group<…>` is `TS8002`; the `@group` decorator is still `TS8028` and its text now names `group<G, T>`. The portable kernel runner takes a binding outside group 0 on the WebGPU tier instead of rejecting it.
- **The CPU-tier form of a generated module is a second module in a build** (change 0195, stage 1). In `vite build`, the plugin writes the body of each kernel and each entry, the CPU-tier form, to a second module of the same file with the query `typeshade-cpu`. The generated module keeps the host form (helpers, constants, class members, parameter defaults, and the range, tail and stores of a kernel), which stays synchronous (Rules 8.20, 8.21), and imports the second module through `cpuForm` of `typeshade/runtime/internal`. The CPU tier awaits it before its first call of a kernel, a compute entry or a draw, and a call on WebGPU or WebGL2 never waits for it. The second module installs the full builtin and libm tables with `withFullTables`, so a host form that calls no builtin that reads the libm runs over `createHostRuntime`. The CPU device (`rhi/cpu`) loads by dynamic import in `cpuRuntimeOf` and in the CPU entry path. `vite dev`, `tshc sync` and `hostFace` without `cpuModule` keep the whole form in the module. Measured on the page of `src/bundle-cpu-lazy.test.ts` (Vite 7.3.7, minified): the first load of a splitting build is 320,156 to 276,438 bytes (gzip 109,914 to 92,619), and no module of `rhi/cpu`, `core/libm` or `cpu-runtime/builtin-tables` is in it, against 273,723 bytes for a build with `tiers: ['webgpu', 'webgl2']`. A build that does not split holds the same modules in one file, 719,457 to 721,355 bytes. Bundle budgets (OD-18), gzip bytes, each set to the measured number under `scripts/bundle-ceiling.json`, which is not edited: `typeshade/fuse` 132,657 to 132,668 and split initial 18,195 to 18,200; `typeshade/algorithms` 73,414 to 73,426, 70,700 to 70,709 and 72,439 to 72,448; `typeshade/random` split initial 53,582 to 53,588 and split total 53,993 to 53,999.

- **`tiers` of the Vite plugin: a build that opens only GPU tiers leaves out the CPU tier** (change 0195). `typeshade({ tiers: ['webgpu', 'webgl2'] })` writes the host form of each generated module (helpers, constants, class members, parameter defaults, and the range, tail and stores of a kernel) and leaves out the body of each kernel and entry, which only a CPU call runs. The plugin replaces `rhi/cpu`, `rhi/cpu/format`, `rhi/cpu/mipmaps` and `core/cpu-in-build` of the package with stubs of the same exports, so the CPU device, the CPU runtime and the libm stay out of the bundle, in a bundler that splits and in one that does not. A host form that calls no builtin that reads the libm runs over `createHostRuntime` of `typeshade/runtime/internal`; one that does keeps `createCodegenRuntime`. `createDevice({ prefer })` skips a tier the build left out with the reason "not in this build", and a call that only the CPU tier can run fails the build with the call's name. The list always keeps `'webgpu'` and `'webgl2'`; the default keeps every tier, and `vite dev` keeps every tier. A page of `createDevice`, one kernel, one helper, one constant and one fragment entry, built with Vite 7.3.7 and minified (the page of `src/bundle-gpu-only.test.ts`): split 425,728 to 377,381 bytes, not split 719,927 to 671,001. Bundle budgets (OD-18), gzip bytes, each set to the measured number: `typeshade/runtime` split initial 70,430 to 70,554; `typeshade/fuse` 132,574 to 132,657 and split initial 18,173 to 18,195; `typeshade/algorithms` 73,064 to 73,414, split initial 70,482 to 70,700 and split total 72,221 to 72,439; `typeshade/random` 54,261 to 54,508, split initial 53,336 to 53,582 and split total 53,747 to 53,993. The cause is `createRuntimeOver` and the tier helpers of `core/tiers.ts`, which every build carries.
- **A `for` counter with no written type stands where a float is wanted** (change 0207, Rules 5.1,
  5.3 and 7.5). `for (let i = 0; i < n; i++) { s += a[i] * i; }` compiles: `i` stays an `i32` or a
  `u32`, and it is read as `f32(i)` beside a float, in a float argument, in a float constructor and
  in a place whose type is a float. An `f64` place and `f64(i)` hold its exact value. `+`, `-`, `*` and unary `-` carry the reading to each counter.
  An annotated or cast counter keeps its refusal, a parameter `f32 | i32` still takes the integer,
  and `i / 2` where a float is wanted is `TS8003` with `f32(i) / 2` in its sentence. No program that
  compiled before changes.
- **`atomic<vec2u>`: the WebGL2 pass program** (change 0194, milestone c). On the WebGL2 tier each `atomicStoreMax` and `atomicStoreMin` in a `@compute` entry is a cut of the pass program of change 0054. The request record already holds the element's word and two operand words, so it is not wider; the resolve folds the requests of one phase element by element, by the order of the 64-bit value, so the result equals the CPU oracle's. A request in a loop is one pass for each iteration, and is not refused. A fragment entry that stores to an `atomic<vec2u>` is not supported yet on WebGL2, as every atomic in a fragment entry is (#2338); its `gl.draws` entry names the stage and never the feature. The coverage rows of `atomicStoreMax`, `atomicStoreMin` and the extension leave `planned` on WebGL2. Bundle budgets (OD-18) rise to the measured gzip bytes: `typeshade/runtime` bytes 217015 to 217121, split initial 69912 to 69917 and split total 219713 to 219840; `typeshade/fuse` bytes 131786 to 131795 and split total 132329 to 132341; `typeshade/algorithms` bytes 72778 to 72795, split initial 70255 to 70267, split total 71994 to 72006; `typeshade/random` bytes 54005 to 54007, split initial 53134 to 53139, split total 53545 to 53550. `typeshade/emit` measures 136190 against its budget of 136195, so it does not rise.
- **`atomic<vec2u>`: the WebGPU fallback form** (change 0194, milestone b). A device without the `atomic-vec2u-min-max` feature runs the second module of the program (`Pack.atomicFallback`): each `atomicStoreMax` and `atomicStoreMin` appends a request to a log that the runtime owns, and a resolve entry for each compute entry folds the requests into the elements in the one submission of the call. `compile({ atomicFallback: true })` returns that form. Not supported yet, each with its issue: a fragment entry (#2338), a request in a loop with no compile-time bound (#2339), an indirect dispatch (#2345), a log past the device buffer limit (#2346). Bundle budgets (OD-18) rise to the measured gzip bytes: `typeshade/runtime` bytes 216432 to 217015, split initial 69365 to 69912, split total 219175 to 219713; `typeshade/emit` bytes, split initial and split total 133187 to 136195; `typeshade/fuse` split initial 17978 to 17981 and split total 132326 to 132329. The eager-runtime slack of `scripts/bundle-boundary/eager-runtime.ts` rises from 6505 to 6685.
- **`atomic<vec2u>`, `atomicStoreMax` and `atomicStoreMin`, native form** (change 0194, milestone a).
  An `atomic<vec2u>` in a `"read_write"` storage binding holds a 64-bit unsigned value, `x` the low
  word and `y` the high word. `atomicStoreMax(p, v)` and `atomicStoreMin(p, v)` store the larger or
  the smaller of the element and a `vec2u`, comparing the two words as one 64-bit number, in a compute
  or a fragment entry. The type derives the capability `atomicVec2uMinMax`, so the WGSL begins
  `enable atomic_vec2u_min_max;`; the string directive stays `TS8050`. The device feature
  `atomic-vec2u-min-max` is an optional feature: `reflect().optionalFeatures` and the manifest's
  `optionalFeatures` list it apart from `requiredFeatures` and `features`, the runtime asks the
  adapter for it where the adapter has it and refuses no device for lacking it, and `load()` on a
  WebGPU device without it says the form for such a device is not supported yet. `compile()` takes
  `atomicFallback: true`, which is `TS8099` for a program with the type until the fallback form
  lands. The CPU oracle, the CPU codegen and the debug stepper compare the two words, `y` first.
  The editor declares the type and the two functions and reports the compiler's own sentences. WebGL2
  has no pass-program form of the type yet: its manifest entry says so (`gl.computes`). Bundle
  budgets rise to the measured gzip bytes (OD-18): `typeshade/runtime` split initial 69199 to 69365
  and split total 218688 to 219175; `typeshade/emit` 132834 to 133187 (all three numbers);
  `typeshade/fuse` 131558 to 131786, split initial 17963 to 17978, split total 132086 to 132326;
  `typeshade/algorithms` 72672 to 72778, split initial 70157 to 70255, split total 71896 to 71994;
  `typeshade/random` 53898 to 54005, split initial 53026 to 53134, split total 53437 to 53545.

- **The texts of an indirect draw and a journey for it** (change 0185, step I3). Surface §69 and
  Rule 11.11 now say how `{ indirect, offset? }` of `Geometry` works on the three tiers: the record
  layout (four `u32` elements, five with `indices`, the base vertex an `i32` in a `Buffer<u32>`),
  the refusals of `draw()` and of the pass, and the order of a host `set()` and the pass. WebGPU and
  the CPU tier see the record as `draw()` uploaded it, and WebGL2 reads the host copy when the pass
  runs. A record whose first instance is not 0 needs the device feature `indirect-first-instance` on
  WebGPU. The coverage rows `drawIndirect()` and `drawIndexedIndirect()` are `typed` on both
  targets, and `docs/capability-coverage.md` is regenerated. `journeys/indirect-draw` runs a compute
  entry that writes a record and a pass that draws it in the same frame, on WebGPU and WebGL2.
  `src/runtime/draw-record.order.test.ts` pins the order on the three tiers. Proposal 0185 gets its
  Amendment A1 and the records of steps I0 to I4. No change to code that ships, so no budget changes.
- **The bundle ceilings are set again** (change 0177, milestone 4; OD-18, amended 2026-12-14). `bun run bake:bundle-ceiling` ran on the merge commit `4fba1160c` of 2026-12-15 (reference of `scripts/bundle-ceiling.json`), because the `typeshade/runtime` `split.initial` of 76813 passed its ceiling of 76112 on that merge. Ceilings, before to after: `typeshade/runtime` bytes 218116 to 221482, split.initial 76112 to 79117, split.total 219860 to 223122; `typeshade/emit`, `typeshade/fuse`, `typeshade/algorithms` and `typeshade/random` are unchanged.
- **The records of change 0177** (milestone 6). The coverage rows of F18 are `typed` on both targets:
  `GPUTextureDescriptor.mipLevelCount`, `GPUTexture.mipLevelCount`, the `baseMipLevel` and
  `mipLevelCount` of a view, `GPUSamplerDescriptor.mipmapFilter`, `lodMinClamp` and `lodMaxClamp`,
  `GPUMipmapFilterMode` and `GPUTexelCopyTextureInfo.mipLevel`, with the sub-gap that a view has no
  format, dimension, aspect or layer range. The journey `journeys/mip-chain` makes a chain,
  generates it, reads each level and samples it trilinear on WebGPU and WebGL2. Surface §46 states
  the level of `textureLoad` and `textureDimensions` on the CPU oracle. The proposal records the
  implementing pull requests, the validation, the deviations of M1 to M5 with their disposition and
  the open items, and its status is `implemented`. No bundle number changes (no file of the bundles is
  edited; `bun scripts/bundle-boundary.ts` passes).
- **The bundle ceilings are set again** (change 0177, milestone 4; OD-18, amended 2026-12-14). `bun run bake:bundle-ceiling` ran on the merge commit `4fba1160c` of 2026-12-15 (reference of `scripts/bundle-ceiling.json`), because the `typeshade/runtime` `split.initial` of 76813 passed its ceiling of 76112. Ceilings, before to after: `typeshade/runtime` bytes 218116 to 221482, split.initial 76112 to 79117, split.total 219860 to 223122; `typeshade/emit`, `typeshade/fuse`, `typeshade/algorithms` and `typeshade/random` are unchanged.
- **A texture fills its mip levels** (change 0177, milestone 4). `texture.generateMipmaps()` and
  `frame.generateMipmaps(texture)` fill levels 1 and up from level 0 on the three tiers. A texel of a
  level is the mean of the texels of the level before it that it covers, taken on each axis alone,
  with 3 taps where the level before is odd, so every texel is read (Decision 4). WebGPU and WebGL2
  draw one blit pass into each level that reads the level before with `textureLoad` or `texelFetch`
  and never with a sampler, and the CPU tier runs the rule over the bytes (`src/core/mip-filter.ts`).
  `r8unorm`, `rg8unorm`, `rgba8unorm`, `bgra8unorm` and `rgb10a2unorm` give the same bytes on every
  tier (conformance cases `mip-generate-*`, run on WebGPU and WebGL2 in Chromium on SwiftShader on
  2026-12-15). The tolerance of the other formats is measured by `scripts/rhi-mip-tolerance.ts`
  (change 0177, Deviations of milestone M4). A snorm, integer, depth, stencil or compressed format, a
  float format on a WebGL2 context without `EXT_color_buffer_float`, and `rg11b10ufloat` on a WebGPU
  device without `rg11b10ufloat-renderable` are refused with a `TypeError`. `RhiDevice` gains
  `createRenderPipelineSync`, because a frame records into an encoder that cannot wait for a
  pipeline, and the WebGL2 render pass restores the level range of a ranged view when it ends.
  `SamplerImpl` moves to `src/runtime/sampler-impl.ts`. Bundle (OD-18), measured on 2026-12-15 on
  the merge with `main` at `ee58aae4` (changes 0186 C3 and 0185 I2, I3): `typeshade/runtime` `bytes` 212954 to 215934 (+2980), `split.initial` 74795 to 77527 (+2732),
  `split.total` 214645 to 217566 (+2921). The eager-chunk slack is set from 6464 to 6452, the measured number.
- **The texts, the coverage rows and a journey of compressed textures** (change 0186, step C4).
  Rule 11.11, surface sections 15 and 69 and the coverage rows say what a compressed texture is on
  each tier: `device.textureCompression`, the features the runtime requests, the sampled-and-written
  texture, the block write and each refusal. The compressed texture row is `typed` on WebGPU and on
  WebGL2 with the journey `journeys/compressed-texture`, which writes known BC1, ETC2 and ASTC blocks
  of each held family, draws them into an `rgba8unorm` target and reads them back within 8 in 255. A
  tiers host of the journey harness may return `skipped`, with a reason, and the harness prints the tier as
  skipped and not run. `bun run gate:compressed-rows` runs `scripts/compressed-row-order.ts`, and the
  compile gate job of CI runs it. The proposal's record is written and its status is `implemented`.
  No code of `src/` changed, so no budget changed. Issue #2309 holds the decode to `rgba8unorm`.
- **A `TextureView` is a pass target and a binding** (change 0177, milestone 3). `PassTargets.color`
  and `DepthAttachment.target` take a `Texture` or a `TextureView` of exactly one level, and the pass
  has the size of that level. A sampled binding takes a view of any range, and a storage binding
  takes a view of one level, on WebGPU and WebGL2. On WebGL2 the runtime sets `TEXTURE_BASE_LEVEL`
  and `TEXTURE_MAX_LEVEL` of a texture it made before each draw and each pass program, picks the mip
  sampler for a texture of more than one level, and refuses a draw that samples two ranges of one
  texture. The storage texture of a pass program reads and writes the level of its view. A view of
  more than one level as a pass target or a storage binding, and a `Texture` of more than one level
  there, are refused with texts that name `view({ baseMipLevel, mipLevelCount: 1 })` (Decision 6;
  deviation D4 of milestone 2 is closed). Bundle (OD-18), measured on 2026-12-15 on `main` at `dbecd5d7`
  plus this change: `typeshade/runtime` `bytes` 209727 to 210565 (+838), `split.initial` 72490 to
  72715 (+225), `split.total` 211465 to 212256 (+791). `typeshade/fuse` `bytes` 131244 to 131263 (+19),
  `split.total` 131747 to 131753 (+6). `typeshade/algorithms` `bytes` 72344 to 72353 (+9),
  `split.initial` 69836 to 69863 (+27), `split.total` 71575 to 71602 (+27). `typeshade/random`
  `bytes` 53552 to 53558 (+6), `split.initial` 52692 to 52719 (+27), `split.total` 53103 to 53130
  (+27). No ceiling is passed.
- **The bundle ceilings are set again** (change 0186, step C3; OD-18, amended 2026-12-14). `bun run bake:bundle-ceiling` ran on the merge commit `d030c3be4` of 2026-12-15 (reference of `scripts/bundle-ceiling.json`), because the `typeshade/runtime` `split.initial` of 73896 passed its ceiling of 73738. Ceilings, before to after: `typeshade/runtime` bytes 214921 to 218116, split.initial 73738 to 76112, split.total 216675 to 219860; `typeshade/emit` unchanged; `typeshade/fuse` bytes 135181 to 135504, split.initial 18451 to 18501, split.total 135699 to 136048; `typeshade/algorithms` bytes 74514 to 74852, split.initial 71931 to 72261, split.total 73722 to 74052; `typeshade/random` bytes 55158 to 55514, split.initial 54272 to 54616, split.total 54696 to 55040.
- **`device.textureCompression` and compressed textures on the host** (change 0186, step C3). A
  `Device` reports the families of compressed formats it holds (`'bc'`, `'etc2'`, `'astc'`), from
  `rhi.caps.hasFeature`: the three `texture-compression-*` features on WebGPU, the extensions on
  WebGL2 (`'bc'` needs all four BC extensions), and `[]` on the CPU tier and on a device made
  without the features. The device that `createDevice()`, `configure()` and `createRuntime()`
  request asks for each compression feature its adapter offers. `device.texture()` makes a
  compressed texture of a held family, sampled and written only, and `texture.write()` writes whole
  blocks and levels. A family the device lacks, a size that is not whole blocks, `storage`,
  `sampleCount` and `dimension: '3d'`, a cut block and a data length are refused with pinned
  texts, and `Runtime.texture()` refuses a compressed format. The WebGPU frame `pass()` refuses a
  compressed target at the call. Measured on 2026-12-15 on the merge with `main` at `e5b0c851`
  (changes 0177 M3 and 0185 I1): `typeshade/runtime` rises by 1209 bytes (`bytes` 210855 to 212064),
  1193 in `split.initial` (72933 to 74126) and 1225 in `split.total` (212508 to 213733); `typeshade/fuse`
  by 295, 49 and 333 (to 131558, 17963, 132086), `typeshade/algorithms` by 319, 294 and 294 (to
  72672, 70157, 71896), `typeshade/random` by 340, 307 and 307 (to 53898, 53026, 53437). The
  slack of the eager chunk rises by 42 bytes (6411 to 6453). The `split.initial` of 73896 on the merge with `955e9674` passed
  its ceiling of 73738, so the ceilings are set again (the entry below; OD-18, amended
  2026-12-14).
- **Compressed blocks on the WebGL2 RHI** (change 0186, step C2). The WebGL2 RHI asks for the six
  compression extensions (`WEBGL_compressed_texture_s3tc`, `_s3tc_srgb`,
  `EXT_texture_compression_bptc`, `_rgtc`, `WEBGL_compressed_texture_etc`, `_astc`), makes a
  compressed texture with `texStorage2D` and writes whole blocks with `compressedTexSubImage2D`.
  A format whose extension the context lacks is refused with a pinned text. A compressed texture is
  not a pass target and is not read back. No host member is added yet. `typeshade/runtime` rises
  by 1135 bytes (`bytes` 207208 to 208343), 636 in `split.initial` (70375 to 71011) and 826 in
  `split.total` (209021 to 209847). The slack of the eager chunk rises by 6 bytes (6404 to 6410).
- **The bundle ceilings are set again** (change 0177, milestone 2; OD-18, amended 2026-12-14). `bun run bake:bundle-ceiling` ran on the merge commit `0dab7d822` of 2026-12-15 (reference of `scripts/bundle-ceiling.json`), because the `typeshade/runtime` `split.initial` of 71591 passed its ceiling of 71192. Ceilings, before to after: `typeshade/runtime` bytes 211389 to 214921, split.initial 71192 to 73738, split.total 213336 to 216675; `typeshade/emit` bytes, split.initial and split.total 136796 to 136819; `typeshade/fuse` bytes 134827 to 135181, split.initial 18448 to 18451, split.total 135354 to 135699; `typeshade/algorithms` bytes 74137 to 74514, split.initial 71573 to 71931, split.total 73364 to 73722; `typeshade/random` bytes 54800 to 55158, split.initial 53925 to 54272, split.total 54348 to 54696.
- **A texture takes a mip level count, a sampler takes mip options, and a texture gives a view of its levels** (change 0177, milestone 2). `device.texture({ mipLevelCount })` makes a 2D texture of one layer with that many levels on the three tiers, and `texture.mipLevelCount` reads them; `device.sampler({ mipmapFilter, lodMinClamp, lodMaxClamp })` sets the mip filter (the value of `filter` when omitted) and the level clamps; `texture.view({ baseMipLevel, mipLevelCount })` gives a `TextureView`, which a binding and a pass target refuse until milestone 3. `resize()` keeps the count, and `read({ mipLevel })` refuses a level past it. `TextureImpl` reads its `RhiTexture` for the shape by `shapeOf` (`src/runtime/texture-shape.ts`). A `Texture` of more than one level is refused as a pass target and as a storage binding with one text that names `view({ baseMipLevel, mipLevelCount: 1 })` (Decision 6). Bundle (OD-18), measured on 2026-12-15 on the merge with `origin/main` `a4753eec` (changes 0186 C1 and C2, 0177 M5): the budgets rise to the measured sizes. `typeshade/runtime` `bytes` 208343 to 209719 (+1376), `split.initial` 71011 to 72490 (+1479), `split.total` 209847 to 211465 (+1618). `typeshade/fuse` `bytes` 131146 to 131244 (+98), `split.initial` 17912 to 17914 (+2), `split.total` 131640 to 131747 (+107). `typeshade/algorithms` `bytes` 72210 to 72344 (+134), `split.initial` 69706 to 69836 (+130), `split.total` 71445 to 71575 (+130). `typeshade/random` `bytes` 53438 to 53552 (+114), `split.initial` 52572 to 52692 (+120), `split.total` 52983 to 53103 (+120). The `typeshade/runtime` `split.initial` passed its ceiling of 71192 on the earlier merge (the ceilings are set again in the entry below) (OD-18, amended 2026-12-14). The eager-chunk slack of `scripts/bundle-boundary/eager-runtime.ts` rises from 6410 to 6411, the measured number.
- **A draw takes its counts from a `Buffer<u32>`** (change 0185, step I2). `Geometry` is now
  a type alias of `DirectGeometry | IndirectGeometry` and no longer an interface, so `extends Geometry`
  and declaration merging no longer compile. `{ indirect: buffer, offset? }` replaces `count` and
  `instances`: the record is four `u32` elements, or five with `indices`. WebGPU and the CPU tier
  record `drawIndirect` or `drawIndexedIndirect` with the resident buffer. WebGL2 reads the host copy
  of the `Buffer` when the frame runs and draws the record's first vertex, first index, base vertex
  and first instance as a direct draw does: the same uniform, extension and rebased-index calls, and
  the same refusals. The CPU tier draws the record's first instance too. Both refuse counts past the
  vertex or index buffer. `draw()` refuses a bad `indirect` before it
  records. Bundle budgets set to the measured size (OD-18, ceilings hold): `typeshade/runtime`
  bytes 212954, split initial 74795, split total 214645 on `main` `f9b3cac` with steps I1 and I2.
  `EAGER_SLACK_BYTES` is 6464, the measured number.
- **The table of compressed texture formats and a block write on the WebGPU RHI** (change 0186,
  step C1). `src/rhi/compressed/formats.ts` lists the 52 BC, ETC2 and ASTC names with their block
  and feature. The WebGPU RHI makes such a texture (sampled and written only) and writes whole
  blocks. A texture that `device.texture()` makes in a compressed format takes the sampled and
  copy-dst usages only. No host member is added yet. `typeshade/runtime` rises by 949 bytes
  (`bytes` 206019 to 206968), 931 in `split.initial` (69153 to 70084) and 963 in `split.total`
  (207735 to 208698). The slack of the eager chunk rises by 2 bytes (6390 to 6392).
- **A CPU texture has mip levels in kernels and the oracle** (change 0177, M5). `CpuTexture` takes a
  level count. `textureLoad(t, c, level)` reads that level and `textureDimensions(t, level)` gives
  `max(1, size >> level)`, where both dropped the level before. A level past the last one reads the
  last level. `CpuMemoryTexture` exposes every level as kernel memory. Bundle budgets set to the
  measured numbers, against `main` after change 0186 C1: `typeshade/runtime` `bytes` +240,
  `split.initial` +291, `split.total` +323; `typeshade/fuse` `bytes` +246, `split.initial` +1,
  `split.total` +228; `typeshade/algorithms` `bytes` +232, `split.initial` +217, `split.total` +217;
  `typeshade/random` `bytes` +234, `split.initial` +217, `split.total` +217. `EAGER_SLACK_BYTES`
  6392 to 6404.

- **The texts of `Texture.write()` and a journey for it** (change 0050, step W3). Surface §15 and
  §69 and Rule 11.11 now say how `write(data, { layer, mipLevel, origin, size })` and the `layer`
  option of `read()` and `readFloats()` work on the three tiers, what they refuse and how a write is
  ordered. The API reference text of `Texture.write()` and `read()` names the one layer of the WebGL2
  tier and the one level of a texture that `device.texture()` makes, and the error that a queued write leaves on the texture.
  The coverage rows of `GPUQueue.writeTexture()`, the origin members, the texel-copy members and the
  `Textures 2D`, `Textures 3D / array` and pixel store rows of WebGL2 no longer say "planned (0050)" or
  "not supported yet on the WebGL2 tier", and `docs/capability-coverage.md` is regenerated. The
  journey `journeys/texture-write` writes a layer and a region, reads them back by layer and loads a
  written texel in a compute entry, on WebGPU and WebGL2, and the harness gains the run kind `tiers`.
  Before: `atlas.read()` gave layer 0 only, and the texts called a write "planned". After:
  `atlas.write(tile, { layer: 2, origin: [64, 64], size: [32, 32] })`, then `await atlas.read({ layer: 2 })`.
  No behaviour of `src/` changes, and no bundle budget changes: `typeshade/runtime` bytes 205969, split
  initial 69153 and split total 207735 stay as step W2 left them.
- **The five strict options are in `tsconfig.base.json`** (change 0182, stage S7). `noUncheckedIndexedAccess`, `exactOptionalPropertyTypes`, `noPropertyAccessFromIndexSignature`, `verbatimModuleSyntax` and `isolatedModules` now hold for `tsconfig.json` and the four `examples/*/tsconfig.json`. `tsconfig.tests.json` turns them off for tests and scripts. The examples `loop-fuse` (`host.ts`, `check.ts`) and `_reference.ts` change how they index. No bundle budget changes: on the tree merged with `main` the eager chunk is 6384 bytes over the runtime alone, under the 6390 allowed. `README.md` no longer tells a strict consumer to build declarations.
- **The texts of the draw offsets** (change 0188, step D6). Surface §69 and Rule 11.11 now say how
  `firstVertex`, `firstIndex`, `baseVertex` and `firstInstance` of `Geometry` work on the three
  tiers and what `draw()` refuses. The coverage rows of `GPURenderCommandsMixin.draw()`,
  `drawIndexed()`, the WebGL2 draw calls and `WEBGL_draw_instanced_base_vertex_base_instance` no
  longer carry "gap inside: group 2 (#633)", and `docs/capability-coverage.md` is regenerated. The
  journey `journeys/draw-offsets` holds the four offsets, alone and together, to a plain-JavaScript
  reference on WebGPU and WebGL2. No code of `src/` changes, and no bundle budget changes.
- **A draw on the WebGL2 tier can start at a base vertex** (change 0188, step D5). The WebGL2 RHI
  calls `drawElementsInstancedBaseVertexBaseInstanceWEBGL` with a base instance of 0 when the
  context has `WEBGL_draw_instanced_base_vertex_base_instance`. Without it, the RHI draws a rebased
  copy of the indices, widened to `uint32` when a value reaches 65535. An index that the base vertex
  takes below 0 is refused when the frame runs, on WebGL2 and on the CPU tier: `geometry.baseVertex
${n} gives the index ${i} a value below 0.` The flat-input path adds the base vertex too.
  - Before: `pass.draw(rocks, bindings, { indices, count: 6, baseVertex: 100 })` threw `A draw with
baseVertex 100 is not supported yet on the WebGL2 tier (Rule 11.11).`
  - After: the same draw runs on WebGL2, and reads vertex `100 + index`, as on WebGPU.
  - Bundle budgets set to the measured size (OD-18, ceilings hold): `typeshade/runtime` bytes
    203719 to 204394, split initial 67663 to 67722, split total 205580 to 206173 (ceilings 207952,
    68261, 209866).
- **A host starts a direct draw at a first vertex, a first index, a base vertex and a first
  instance** (change 0188, step D4). `Geometry` gains four members of WebGPU's own spelling:
  `firstVertex`, `firstIndex`, `baseVertex` and `firstInstance`. Each is a count of elements, and
  each is 0 when omitted. The WebGPU, CPU and WebGL2 draws pass them to the RHI. On WebGL2 a
  `baseVertex` other than 0 stays refused until D5 (lifted by D5, above). `draw()` refuses a bad offset before it records. A WebGL2 draw copies its
  offsets when `draw()` runs, and `draw()` refuses a `baseVertex` other than 0 and a `firstVertex`
  above 2147483647 there. A slice check counts the bytes of a buffer.
  - Before: `pass.draw(rocks, bindings, { vertices: pool, count: 6 })` always starts at vertex 0.
  - After: `pass.draw(rocks, bindings, { vertices: pool, count: 6, firstVertex: 3 })` starts at
    vertex 3 of the pooled buffer.
  - Bundle budgets set to the measured size (OD-18, ceilings hold): `typeshade/runtime` bytes
    203054 to 203719, split initial 67026 to 67663, split total 204780 to 205580 (ceilings 207952,
    68261, 209866). `EAGER_SLACK_BYTES` rises from 6386 to 6388, the measured number.
- **The RHI writes a texture region** (change 0050, step W1). `writeTexture(texture, data, region)` takes a layer, a level, an origin and a size, on the WebGPU, WebGL2 and CPU backends. Conformance cases cover a region, a level, a layer and a BGRA write. No author-facing name changes. `EAGER_SLACK_BYTES` 6255 to 6262, the measured number (the owner chose on 2026-12-14 to re-measure the ceilings and to raise it here, "네"). Bundle budgets set to the measured size (OD-18, ceilings hold): `typeshade/runtime` bytes 202099 to 202809, split initial 66294 to 67026, split total 203929 to 204618 (ceilings 207952, 68261, 209866).
- **A host writes bytes into a texture** (change 0050, step W2). `Texture.write(data, { layer, mipLevel, origin, size })` writes a region of one layer and one mip level on the WebGPU, WebGL2 and CPU tiers, and `read()` and `readFloats()` take `{ layer, mipLevel }`. Before: `atlas.read()` gave layer 0 only, and a host had no way to write a texture region (on WebGPU it called `atlas.texture` itself). After: `atlas.write(tile, { layer: 2, origin: [64, 64], size: [32, 32] })` then `await atlas.read({ layer: 2 })`. A refusal is a `TypeError` with a pinned text. Not done in this step: a compressed format is refused as "not supported yet" (change 0186 is not implemented); the coverage rows, surface sections and API reference text belong to W3. `EAGER_SLACK_BYTES` 6388 to 6390, the measured number. Bundle budgets set to the measured size, and the ceilings re-baked in this pull request as the amendment of 2026-12-14 under OD-18 says (`bun run bake:bundle-ceiling`, reference `07371df2` to `d38d26c3`): `typeshade/runtime` bytes 204394 to 205969, split initial 67722 to 69153, split total 206173 to 207735 (after 0188 D5) (ceilings 207952 to 211389, 68261 to 71192, 209866 to 213336); `typeshade/fuse` bytes 129814 to 130900, split initial 17873 to 17911, split total 130176 to 131412 (ceilings 133704 to 134827, 18403 to 18448, 134052 to 135354); `typeshade/algorithms` bytes 71234 to 71978, split initial 68001 to 69489, split total 70343 to 71228 (ceilings 72859 to 74137, 70041 to 71573, 71832 to 73364); `typeshade/random` bytes 52166 to 53204, split initial 51101 to 52355, split total 51391 to 52766 (ceilings 53528 to 54800, 52421 to 53925, 52845 to 54348); `typeshade/emit` budgets hold (ceilings 136636 to 136796).
- **A draw on the WebGL2 tier can start at a first instance** (change 0188, step D3). A GLSL vertex
  shader that reads `instance_index` declares `uniform highp uint typeshade_first_instance` and
  reads the built-in as `(uint(gl_InstanceID) + typeshade_first_instance)`. The WebGL2 RHI sets the
  uniform before each draw, to the `firstInstance` of the draw or to 0. It refuses a `firstInstance`
  other than 0 when the vertex text reads `gl_InstanceID` and does not declare the uniform (a
  manifest from an older compiler, a hand-written program), and it ignores the value when the
  program does not read it, or declares the uniform and the linker left it inactive. The CPU and
  WebGPU tiers already draw with `firstInstance` (D2). No author-facing name changes, and no
  `Geometry` member is added yet (D4). Bundle budgets set to the measured size (OD-18, ceilings
  hold): `typeshade/runtime` bytes 202809 to 203054, split total 204618 to 204776; `typeshade/emit`
  bytes, split initial and split total 132657 to 132794; `typeshade/fuse` bytes 129810 to 129811,
  split total 130148 to 130176 (ceilings 207952, 209866, 136636, 133704, 134052).
  `EAGER_SLACK_BYTES` rises from 6262 to 6326: the eager chunk with the compiler holds 64 more
  bytes than the runtime alone.
- **The RHI render pass takes the draw offsets** (change 0188, step D2). `RhiRenderPass.draw` gains
  trailing `firstVertex` and `firstInstance`, and `drawIndexed` gains `firstIndex`, `baseVertex` and
  `firstInstance`. The CPU RHI draws with all of them. The WebGL2 RHI draws with `firstVertex` and
  `firstIndex`, including its flat-input path, and refuses a `baseVertex` or `firstInstance` other
  than 0 when the pass runs. No author-facing name changes. Bundle budgets set to the measured size
  (OD-18, ceilings hold): `typeshade/runtime` bytes 201896 to 202099, split initial 66273 to 66294, split total 203754 to 203929 (ceilings 204830, 66882, 206846).
- **A production build writes WGSL and GLSL with no comment and only the whitespace that
  separates tokens** (change 0187). `HostFaceOptions.compact` writes every shader text of a face and
  of its manifest through `minifyShaderText(text, { numbers: false })`: no comment, no trailing
  comma before a closer, a space only where two tokens would merge, and a preprocessor line on its
  own line. No identifier is renamed and no literal is re-spelled. The Vite plugin sets it in
  `vite build`. `vite dev`, `tshc` and a face built with `ir: true` keep the readable text (Rule
  11.10). The bake of `typeshade/algorithms` and `typeshade/random` sets it, so both baked faces
  hold compacted text. Measured on the packed bundles: `typeshade/algorithms` 71,140 to 70,737
  bytes, split total 70,125 to 69,740; `typeshade/random` 52,064 to 51,969 bytes, split total
  51,391 to 51,306. No budget of `scripts/bundle-budget.json` rises. A driver error in a production
  build names a column of one line, and no longer a line.

- **`compile()` takes the format of each sampled texture and the state of each sampler, and
  `reflect()` reports them** (change 0181, issue #2214). `CompileOptions.resources` maps a binding
  name to `{ format }` for a sampled texture, a `GPUTextureFormat` string, or to the members of
  `GPUSamplerDescriptor` for a sampler (`ResourceDeclaration`). `compile()` checks each entry
  against the program and refuses one that does not fit (`TS8022`, `TS8003`). The module carries
  it as `BindingDecl.declaration`. `reflect()` reports `BindEntry.textureFormat` and
  `BindEntry.samplerState` (`SamplerState`, every member with WebGPU's default filled in), and
  `packModule()` carries both on `PackBinding.resource`. A binding with no declaration reports
  neither, and the emitted WGSL and GLSL do not change. A format that WebGPU cannot bind as the
  texture's `sampleType`, or that its dimension or multisampling cannot take, is refused. Before: the consumer kept the formats and
  the sampler states in a separate document. After: `compile(source, { resources: { distances: {
format: 'rgba8unorm' }, smooth: { magFilter: 'linear' } } })`. Bundle budgets set to the
  measured size on `main` at `d4ae417d` merged (OD-18): `typeshade/runtime` split initial 64912 to
  64913 (+1) and split total 200795 to 200800 (+5), `typeshade/emit` bytes, split initial and split
  total 132378 to 132583 (+205).
- **`createDevice({ device })` takes a WebGL2 context** (change 0174, milestone 2). A `Device` on a
  host WebGL2 context runs its frames, textures and kernel calls on that context, and `dispose()`
  never destroys it. A kernel call or an entry call of the device whose owner has a context uses
  it (`CallOwner.gl`, `glOf` of `src/core/owner.ts`); a call with no such owner keeps the call
  layer's own context. `device.lost` resolves when the context is lost, and a later call of the
  device takes the CPU tier, and a lost Device stays lost after the context is restored. A kernel call sets the WebGL2 state it depends on before it draws, and on a host context each stretch of an entry call drains the host's pending GL errors. `limits` or `features` with a WebGL2 context, and a context that is
  already lost, are a `TypeError`. The refusal "a WebGL2 context is not supported yet" of milestone 1
  is gone. Before: `createRuntime({ device: gl })`. After: `createDevice({ device: gl })`. Bundle
  budgets set to the measured size (OD-18): `typeshade/runtime` bytes 196364 to 197286, split
  initial 63557 to 64448, split total 198627 to 199568; `typeshade/fuse` bytes 127945 to 128398,
  split total 128205 to 128772; `EAGER_SLACK_BYTES` 6142 to 6192.

- **`reflect()` lists the layout of every struct, and each field has a shape** (change 0175, part C of #2160 and #2162). `Reflection.structs` is a list of `ReflectedStruct`, always present: each struct of the module that is not only an entry's interface, whether a binding names it or not, with `name`, `emitted`, `uniform`, its std140 `StructLayout`, and `storage`, its std430 one. A layout is present where every field is host-shareable under that rule: a `bool`, a handle type and a runtime-sized array that is not the last field give none, and std140 gives none for a two-row matrix or a runtime-sized array, so a struct with a runtime-sized last field has `storage` and no `uniform`, and so has a struct that holds an `atomic`, directly or in a nested struct or an array, since WGSL allows none in the uniform address space (decided 2026-12-09, OD-17, OD-13). A struct that no binding names (a module of helpers) and a nested struct are listed. The list reads the module as the author wrote it, so the structs the compiler adds (`_Pad16_*`, `DF64Vec*`, `DF64Mat*`, and `_Console` under `console: 'gpu'`) are not listed, and an author's struct is, whatever its name; every `shape` of kind `struct` names a listed struct. An array of arrays has `storage` and no `uniform`, since the compiler refuses it in a uniform (`TS8015`, §51) and GLSL ES 3.00 has no arrays of arrays; Tint accepts it, and the layout follows the compiler. `uniforms` and `storage` are as they were, and a struct that a binding names has the same layout there and here. `FieldLayout.shape` is a `FieldShape`: `scalar`, `vector` (`type`, `size`), `matrix` (`columns`, `rows`, `columnStride`), `array` (`element`, `length`, `null` for a runtime-sized array, and `stride`), `struct` (`name`, a name in `structs`) and `atomic`, in the words of the manifest's `PackLayout`. `structLayout` builds it from the same type as `size` and `align`, so they cannot disagree, and `wgslLayout` returns it too. A field of an emulated-double type, a `bool` and an array of those have no shape. The manifest's `structs[]` entries carry the same `uniform` and `storage`, from the same function, so a helper-only module has its offsets in the manifest (the schema stays 4). `hasValidLayout` in `src/core/reflect/layout.ts` answers the validity, so `reflect()` catches no exception. Measured on this tree: the `Params` of #2160 is 96 bytes under both rules, and the `Params` of #2162 is 208 bytes under std140 (`ranges` at 128 of size 64, `m` at 192) and 160 under std430 (`ranges` at 128 of size 16, `m` at 144). The cost of listing both layouts: where the two are equal, the data is repeated. The struct records of the manifest move to `src/core/manifest/structs.ts`. Bundle, parts A, B and C together (gzip, the measured sizes, set on the merge of `origin/main` c61dbefd): `typeshade/emit` `bytes`, `split.initial` and `split.total` rise from 129856 to 130326; `typeshade/runtime` `bytes` from 197286 to 197428, `split.initial` from 64493 to 64494 and `split.total` from 199568 to 199719; `typeshade/fuse` `bytes` from 128398 to 128506 and `split.total` from 128772 to 128899. Each ceiling holds.
- **`reflect()` and the manifest give each varying's interpolation and GLSL name and each vertex attribute's GLSL name** (change 0175, part A of #2158). `EntryIoField.interpolate` is
  the effective interpolation of a user-defined varying, a pair of the type and the sampling with WGSL's defaults filled in: `["perspective", "center"]` for a varying with no option, `["flat", "first"]` for an
  integer varying, `["perspective", "centroid"]` for `{ interpolate: ["perspective", "centroid"] }`. It is present on the outputs of a `@vertex` entry and the inputs of a `@fragment` entry that carry a
  `location`, and absent on a builtin, a vertex input, a fragment output and every field of a `@compute` entry. `VertexAttr.emittedGlsl` is the name the GLSL vertex shader declares for the attribute
  (`a_position`, `a0_p` for `_p`, `a_p0` where `a_p` is taken), and `EntryIoField.emittedGlsl` is the name the GLSL shader declares for a varying (`class_` for `class`, `tint_` beside a module constant
  `tint`). The varying field carries it on exactly the fields that carry `interpolate`. One function decides each name for the writer and for
  `reflect()`, over the lowered module the writer reads. Where the GLSL tier refuses the shader of an entry (`linear` interpolation, a texture with two samplers; a `@compute` entry that the GLSL tier cannot lower does not take the names of the vertex and fragment entries with it, since each entry is read from the module that wrote its GLSL: the module whole, then pruned to what the entries reach, then the entry alone), the
  writer declares no name, so `emittedGlsl` is absent on the attribute and the varyings of that entry, and `reflect()` does not throw. Rule 3.4 names the two records. The manifest follows: `PackIo.interpolate`
  is the pair on every varying, `PackIo` names `emitted` and `emittedGlsl`, and each attribute of a vertex entry's `vertex` and of `vertexLayout` carries `emitted` and `emittedGlsl`. **`PACK_SCHEMA` is 4**: `interpolate` was a string and only where the author wrote one, so a reader of schema 3 refuses a
  schema-4 manifest. The manifests of `typeshade/algorithms` and `typeshade/random` are baked again. `emitModuleWithReflection` moves from `src/core/emit.ts` to `src/core/emit-reflection.ts`, so that
  `reflect()` reads the GLSL lowering without a cycle of files in `src/core`. Bundle: the budget of `typeshade/emit` rises in `bytes`, `split.initial` and `split.total` from 129142 to 129443 bytes (gzip), the measured size, and its ceiling holds (133016, `scripts/bundle-ceiling.json`). The other budgets hold, and each bundle measures at or under its budget.

- **`reflect()` lists the texture-sampler pairs of each entry, and a sampler has no GLSL name** (change 0175, part P3 of #2159). `BindEntry.emittedGlsl` and `PackBinding.emittedGlsl` are absent on a
  `sampler` entry, plain or comparison, since the GLSL declares no uniform for it, and present on every other kind, a storage texture and a storage buffer included. `Reflection.samplerPairs` lists
  one `SamplerPair` for each (entry, texture, sampler) triple that the calls of an entry make: `{ entry: "fs", texture: "tex", sampler: "smp", glsl: "tex" }`. A depth texture pairs with its comparison
  sampler, a call through a helper's parameters or a `let` alias pairs as the GLSL writer reads it, a pair that two entries make has two rows, and a module with no entry is read whole with rows that have no
  `entry`. `glsl` is the `emittedGlsl` of the texture entry, and it is present only where the emitted GLSL of the row's entry declares that uniform: it is absent where the GLSL emit refuses the entry (a texture with two samplers in one entry, a sampler passed to a helper, `linear` interpolation) and where the entry's calls do not reach the texture once the dead code is gone. An entry that reaches a `raw` statement
  has no row, and `Reflection.pairsUnknown` is `true`. The manifest keeps `gl.draws[].samplers`. `SamplerPair` is exported from `typeshade`. The schema number stays 4 (the bump of P1 serves both). Bundle:
  `typeshade/emit` `bytes`, `split.initial` and `split.total` rise from 129443 to 129856 bytes (OD-18), 413 bytes over part A. `typeshade/runtime` `split.initial` rises from 64448 to 64493 bytes, the measured number. Each number is under its ceiling (`scripts/bundle-ceiling.json`: 133016 for `typeshade/emit`, 65292 for `typeshade/runtime` `split.initial`), and no ceiling changes. `emitGlslEntries` hides a `ValidationError` only for a module that `validate()` rejects as authored, so a `ValidationError` of a lowering pass on a valid module is thrown. `reflect()` throws the plain `Error` of a lowering that refuses (a `matchExpr` in a `for` header). That is unchanged since part A, which reads the GLSL names from the emit path (cost A6 of change 0175), and `src/core/reflect-glsl-refusals.test.ts` pins it.

- **`compile()` gives a module with no stage entry its GLSL as one embeddable text** (change 0176,
  issue #2161). `CompileResult.glsl` gains the optional `library: string`: the declarations and
  helpers of such a module, with no `#version`, no `main` and no `precision <p> float;` or
  `precision highp int;` line, and with the `precision highp <T>;` line of each sampler type that has
  no default precision first. A host declares `#version 300 es`, `precision highp float;` and
  `precision highp int;` before the text, and the text is then the program that `glsl.fragment`
  holds. A module with a stage entry has no `library`. A module that needs an `#extension` line or a
  host symbol (`externFn`, `externVar`) has none either, and `compile()` adds one `TS8015`
  warning. `vertex` and `fragment` do not change. No bundle number changes: `typeshade/runtime`,
  `typeshade/emit`, `typeshade/fuse`, `typeshade/algorithms` and `typeshade/random` reach no file of
  `src/compiler/`, so `compile.ts` is in none of them (`bun scripts/bundle-boundary.ts`, 2026-12-09).
  The second GLSL emit costs 0.16 ms on a one-helper module (`compile()` takes 1.9 ms) and 0.8 ms on
  an `f64` helper (3.6 ms), measured with `bun` 1.4.4 over 300 runs. `emitGlslFragment(module).declares`
  does not list `_popcnt` and the other bit helpers: it is a partial list of the names a host collides
  with.

- **A `Device` records frames, passes and draws** (change 0174, milestone 1). `device.load`, `device.texture(TextureOptions | object)`, `device.sampler`, `device.frame()`, `device.submit(...encoders)` and `device.native` join `Device`, and `createDevice` takes `programs`, `console`, `consoleBytes` and `emit`. A `Device` holds one program runtime (`GlRuntimeImpl` on `glContext()` for a `webgl2` device with no host context), made at the first use. On the CPU and webgl2 tiers a texture serves a kernel call and a frame. Behaviour changes for an existing caller: `device.texture()` accepts a size of three numbers, `dimension` and `sampleCount`; on `webgl2` and `cpu` it returns the program runtime's texture, not the call layer's `CpuTexture` (a format only that memory holds stays one); `dispose()` also releases the frame layer. `createRuntime()` and `runtime()` stay. Bundle, with the budgets and the ceilings re-baked as the amendment of 2026-12-08 under OD-18 says (`bun run bake:bundle-ceiling`, reference `5e5b12ec` to `bd3a85be`); `EAGER_SLACK_BYTES` 6000 to 6142:

| Bundle                 | Number        | Budget before | Budget after | Ceiling before | Ceiling after |
| ---------------------- | ------------- | ------------- | ------------ | -------------- | ------------- |
| `typeshade/runtime`    | bytes         | 187357        | 196364       | 192977         | 202065        |
| `typeshade/runtime`    | split.initial | 54135         | 63557        | 55759          | 65292         |
| `typeshade/runtime`    | split.total   | 189120        | 198627       | 194793         | 204376        |
| `typeshade/fuse`       | bytes         | 127628        | 127945       | 131456         | 131783        |
| `typeshade/fuse`       | split.initial | 17839         | 17839        | 18374          | 18102         |
| `typeshade/fuse`       | split.total   | 127975        | 128205       | 131814         | 132047        |
| `typeshade/algorithms` | bytes         | 71234         | 71234        | 71234          | 71574         |
| `typeshade/algorithms` | split.initial | 70343         | 70343        | 70343          | 70594         |
| `typeshade/algorithms` | split.total   | 70343         | 70343        | 70343          | 70594         |
| `typeshade/random`     | bytes         | 52166         | 52166        | 52166          | 52480         |
| `typeshade/random`     | split.initial | 51101         | 51101        | 51101          | 51340         |
| `typeshade/random`     | split.total   | 51101         | 51101        | 51101          | 51340         |

- **An options object written as a named type is read as the options** (change 0171, closes #2015).
  `builtin<"position", Pos>` with `type Pos = { invariant: true }` and `location<0, vec4, Flat>` with
  `interface Flat { interpolate: "flat" }` give the options that the same object gives in place. An alias,
  a chain of aliases, an interface (with `extends`), a class of option fields, a generic alias with its
  constraint and default, an intersection and an imported type are read, in a vertex position result,
  a struct field, a fragment parameter and a location. The module holds no struct for a type that stands
  only where options stand. A name in the second argument of `builtin<…>` that resolves to an object
  type is the options on every builtin. A member that is not an option name, in a named type or in
  place, a union of option types, an intersection that gives one option two different values and a form
  not supported yet (`Readonly<O>`, `Partial<O>`, `Required`, `Pick`, `NonNullable`, `Map`, a `typeof`
  query, a conditional type, a class with a method) are refused with one `TS8028` each. A type that is
  no object type where `location<n, T, O>` takes options (`true`, `null`, an enum, a vector, an array)
  is refused with one `TS8028` of its own text. No form is dropped with no word. `{ interpolate: "flat", color: 1 }` compiled before and
  is refused now. The gap register has rows G-57 to G-61. No bundle number rises: the reader is in the
  compiler only (`bun scripts/bundle-boundary.ts` passes with the budgets of `main`).
- **A module constant or a module variable whose initializer holds a call outside the domain of its
  builtin, a float division or remainder by a constant zero, or an operation past the range of
  f32 compiles** (change 0169). The constant is computed in each function that reads it, and the
  variable is set at the start of each entry. The value on a device may differ from the oracle's.
  An integer constant with such an initializer stays refused, and so does the scalar `f64`
  constant divided by a proven zero.
  The lift adds code to three bundles. The budgets and ceilings rise to the measured numbers (before on `main` at `a7c5949e`, after): `typeshade/runtime` bytes 182649, 183170 and split total 184169, 184690; `typeshade/emit` bytes, split initial and split total 126505, 127025; `typeshade/fuse` bytes 125499, 126005 and split total 125958, 126457 (change 0169, deviation D-cap).
  A local or a parameter named like a predeclared callable of its target, or like a struct of the
  module, is now respelled whether its function calls the name or not (`distance` to `distance_`),
  so that a call the compiler adds keeps the builtin. The emitted text of five examples moves by
  such names only.
- **The differential gate runs kernel functions on WebGL2** (`scripts/gl-kernel-arm.ts`, arm
  `glkernel`). Each kernel function whose loops the WebGL2 tier runs (Rule 11.8), from a set of map
  kernels, the examples and the generated seeds, is run by the runtime's own loop runner on a real
  WebGL2 context, and every element it writes is held bit for bit to the `f32` oracle. A control
  kernel run with one uniform changed on the page must be reported. The kernels the tier refuses
  are counted by reason: they are the work of proposal 0172.
- **WebGL2 tests for 20 capability cells that were typed in code and read by no test** (#645,
  Rule 11.18). A compute program runs every storage atomic, `storageBarrier` and `num_workgroups`
  on WebGL2 through the pass program of change 0054 (`src/core/testing/compute-programs/group-15.ts`,
  in the compute arm of `bun run gate:differential` and in `src/core/testing/gl-model.test.ts`), and
  `src/compiler/ts/glsl-builtin-spellings.test.ts` reads the GLSL of `instance_index`,
  `front_facing`, `frag_depth`, `dpdxFine`, `dpdyCoarse`, `bool()`, a type alias and the offset
  form of `textureLoad` in both halves. The cells are `typed` now.
- **Twenty WebGL2 cells of coverage tables A and D name the RHI conformance case that reads them**
  (#645, Rule 11.18): blending, culling and winding, the strip topology and the vertex attribute
  layout are drawn on WebGL2 by the compile gate's RHI leg (change 0120), which the cells' notes
  had not caught up with. The cells are `typed` now.
- **RHI conformance cases for the colour write mask and linear filtering** (#645, Rule 11.18,
  `src/rhi/rhi-conformance/state-cases.ts`): a draw under each write-mask bit and under all four
  over a cleared target, and a two-texel texture filtered linearly between texel centres and over
  one pixel. The compile gate's RHI leg runs them on WebGPU and WebGL2; the CPU tier runs the mask
  case and refuses the sampled ones. Ten WebGL2 cells of tables A and D (`GPUColorWrite`,
  `writeMask`, `colorMask`, `magFilter`, `minFilter`, `GPUFilterMode`) are `typed` now.

### Changed

- **The command is `typeshade`, and `@typeshade/cli` installs it** (change 0204). `tshc` is gone, with no alias (OD-6), and the package `typeshade` installs no command. Install both, `npm install -D typeshade @typeshade/cli`, and run `npx typeshade check`; with nothing installed, run `npx @typeshade/cli check`. The two packages have one version, and the command stops when the project's `typeshade` has another. In a script of `package.json`, replace `tshc sync` with `typeshade sync`: `typeshade init` rewrites what an earlier `init` wrote and adds the two packages to `devDependencies`. The diagnostics that named `tshc migrate` name `typeshade migrate`, and the first line of a host view names `typeshade sync`, so run `typeshade sync` once. A project that installs the compiler from a source archive runs `bun node_modules/typeshade/src/cli/bin.ts`.
- **A written integer type no longer chooses between the two readings of a tree** (change 0202, Rule 5.1). A tree whose u32 bits and TypeScript value differ (`3000000000 | 0`), or a signed `i32` tree (`let a = 1 << 30; a + a`), is refused with `TS8003` where it reaches an annotation, a written result, a typed parameter, field or array element, an integer vector constructor, or a component of an integer vector that a store writes (`v.x = …`). So is a value the compiler cannot prove. Before: `function mk(): u32 { return 3000000000 | 0; }` compiled. After: write `return u32(3000000000 | 0);`, which both halves read as 3000000000. The sentences that named an annotation now name the conversion (`const K = u32(…)`). A type assertion (`(3000000000 | 0) as u32`) and an argument of an atomic builtin are such positions too. A consumer of such a value that no rule names is refused (the closed default, Amendment 4). `u32()` and `i32()` make the two readings one only where they are congruent modulo 2^32, so `u32(firstLeadingBit(3000000000 | 0))` is refused (#2756). A refusal over a `Math` call, and an edit that the edited program would answer differently from TypeScript (`min(h + h, 1)`), name no edit. A tree that agrees at its type is taken beside a typed argument of `min`, `max` or `clamp`, and beside `&`, `|` or `^` over a typed `i32`.
- **The bundle ceilings are set again** (OD-18, amended 2026-12-14). `bun run bake:bundle-ceiling` ran on the merge commit `6cc14c4e` of 2026-12-22 (reference of `scripts/bundle-ceiling.json`), because the fix of issue #2382 (pull request #2522) measured `typeshade/emit` at 136834, past its ceiling of 136819. The owner approved it on 2026-12-22. Ceilings, before to after: `typeshade/runtime` bytes 222924 to 121349, split.initial 79889 to 70225, split.total 224645 to 125880; `typeshade/emit` bytes 136819 to 140385, split.initial 136819 to 140385, split.total 136819 to 140385; `typeshade/fuse` bytes 135504 to 135626, split.initial 18501 unchanged, split.total 136048 to 135175; `typeshade/algorithms` bytes 74852 to 75057, split.initial 72261 to 72552, split.total 74052 to 74366; `typeshade/random` bytes 55514 to 55356, split.initial 54616 to 54622, split.total 55040 to 55051. The ceilings of `typeshade/runtime` fall, since change 0174 took code out of that bundle. Its budget had stayed at the size before that change, so it is set to the measured size: bytes 217656 to 117815, split.initial 70554 to 68180, split.total 220353 to 122214.

- **The declarations of `typeshade` load the lib `esnext.disposable`** (change 0198). They import `typescript/ast` and `typescript/sync`, and TypeScript 7.1.2's declarations use `Symbol.dispose` and `Symbol.asyncDispose`. `dist/src/compiler/ts/diagnostic.d.ts` begins with `/// <reference lib="esnext.disposable" preserve="true" />`, so a consumer with `skipLibCheck: false` and a `lib` below ESNext gets no `TS2550` from them. Before, the entries `typeshade`, `typeshade/compiler`, `typeshade/language-service` and `typeshade/examples` gave 15 `TS2550` errors on TypeScript 5.9.3, 6.0.3 and 7.1.2. The consumer gate (`scripts/consumer-gate.ts`) checks that consumer on each run. The lowest consumer TypeScript that reads the declarations with `skipLibCheck: false` and no error is 5.7: 5.6.3 gives 3 `TS2315` errors (`Float32Array<ArrayBuffer>`, `dist/src/core/resident.d.ts`).

- **The GLSL writer leaves out an integer helper that no input needs** (#2638, item 3; Rule 11.12, surface §22 and §11). The compiler computes the range of each integer operand, and of each float computed from integers, through `min`, `max`, `clamp`, the arithmetic and bit operators, a `const`, and the counter of a `for` loop. Where the range cannot reach an input that GLSL ES 3.00 leaves undefined, the emit is the bare operator or scalar conversion: with `const n = max(grid.x, 1)`, `(cell + i) / n` was `_udiv((cell + i), n)` and is `((cell + i) / n)`; `u32(f32(i) * 0.5)` was `_f2u((float(i) * 0.5))` and is `uint((float(i) * 0.5))`; a shift amount held below 32 loses its mask. A divisor that can be zero, and a float that can be NaN (a varying, a uniform or a texture value, clamped or not), keep their helper; so do a vector conversion, a conversion under `floatPrecision: 'mediump'`, and the whole output of `emitGlslFragment`, whose host states the precision. The WGSL and the CPU oracle do not change, and an author writes nothing new. One example golden changes (`rng-method.fragment.glsl`). Bundle (gzip): `typeshade/emit` `bytes`, `split.initial` and `split.total` rise from 136364 to 139074, under the ceiling of 140385.

- **GLSL ES 3.00 reads a struct or array local that a call takes as a place by its name** (change 0199, #2358 item 2). A struct or fixed-size array local that a call takes as a place (a Rule 8.28 argument, or a reference the callee writes through) is declared at module scope under a compiler name, `Acc fs_acc;`, and each callee is a copy that reads and writes it by that name, `Acc_add_fs_acc(i, x)`, as for a module variable. No call copies it in or out. Its declaration becomes an assignment of its initializer or of the zero of its type (Rule 7.6). WGSL and the CPU tiers do not change. Over the 250 GLSL goldens, struct and array parameters fall from 74 to 3 (the three take an argument that is no place), and the emitted text grows from 323707 to 331691 bytes, because a callee is emitted once for each local it reaches. No speed is claimed: the ANGLE D3D11 link time of the form is not measured (the owner's decision, 2026-12-21). Bundle budget (OD-18): `typeshade/emit` bytes, split initial and split total rise from 136253 to 136297, under the ceiling of 136819.

- **The hover, signature help and completion show one text for one name** (change 0201, batch 2; Rule 12.7). A hover has four sections: the signature, the compiler's facts, the summary of the TSDoc of the declaration, and its tags in written order. The signature line of a builtin is written in the compiler's types, and at a call it is the form that the compiler's argument types select (`normalize(v: vec3): vec3`, `mix(a: vec3, b: vec3, t: f32): vec3`, `(method) Math.sin(x: f32): f32`), where it read `normalize<vec3>(v: vec3): vec3 (+1 overload)` and `(method) MathObject.sin(x: number): number`. Signature help lists one signature for each form, and a completion item of a builtin, a GPU type, an attribute or a built-in value's id carries `detail` and `documentation`. A vector or a matrix is spelled by the name the ambient library declares (`vec3`, `vec3i`, `mat4x4`, `vec3f64`), where it read `vec3<f32>`. `@remarks` is not shown. The `@remarks` of a declaration of `SHADE_DTS` writes each parameterization line as a paragraph, with `vecN<S>` in a code span. Bundle budgets (OD-18), gzip bytes, each set to the measured number, under `scripts/bundle-ceiling.json`, which is not edited: `typeshade/algorithms` 73,426 to 73,715, split initial 70,709 to 70,991 and split total 72,448 to 72,730; `typeshade/random` 54,508 to 54,603, split initial 53,588 to 53,667 and split total 53,999 to 54,078. The cause is `resolveBuiltinRow` and `instantiateRowType` of `src/core/builtins/resolve.ts`, which those bundles carry.

- **Bun 1.4.4 to 1.5.0** (`.bun-version`). The toolchain changes only; no source file changes. Bun 1.5.0 compresses with other libraries, so each gzip number of `bun scripts/bundle-boundary.ts` falls on the same tree. Measured on one tree, Linux, gzip bytes, 1.4.4 to 1.5.0: `typeshade/runtime` 119,544 to 118,559, split initial 70,554 to 70,085, split total 124,822 to 124,088; `typeshade/emit` 136,190 to 135,215; `typeshade/fuse` 132,668 to 131,753, split initial 18,200 to 18,164, split total 132,271 to 131,317; `typeshade/algorithms` 73,426 to 72,668, split initial 70,709 to 70,169, split total 72,448 to 71,930; `typeshade/random` 54,505 to 53,717, split initial 53,588 to 53,062, split total 53,999 to 53,478. No budget rises and `scripts/bundle-budget.json` is not edited. Records that name Bun 1.4.4 stay as the measurements of their date.

- **A page that imports only `createDevice` carries no fuse planner** (change 0196). A page with no
  fuse planner installed runs every scope in order, through `src/core/fuse-inorder.ts`, for
  `device.fuse()`, `device.chunk()` and `fuse()`. The bits are the planned scope's (Rule 11.13).
  `import 'typeshade/fuse'` installs the planner for the page, in `fuseSlot.planner`, which
  replaces the legacy `fuseSlot.open`. `FuseReport` gains the optional `inOrder?: true`, present
  when the plan ran in order for want of a planner. A build of the Vite plugin that mentions `fuse`
  keeps the planner reachable, as before. This reverses a sentence of change 0085: a host with no
  plugin that relied on `device.fuse` planning with no import adds `import 'typeshade/fuse'`.
  Bundle bytes (OD-18, gzip, `scripts/bundle-boundary.ts`): `typeshade/fuse` 132038 to 132574; `typeshade/algorithms` 73061 to 73064, split initial 70476 to 70482, split total 72215 to 72221; `typeshade/random` 54258 to 54261; the eager slack of `scripts/bundle-boundary/eager-runtime.ts` 6703 to 6830. A bun build of `createDevice` that does not split falls by about 310,000 bytes (measured 664,036 with `typeshade/fuse`, 352,772 without). Before and after, for a host with no plugin:
  `await device.fuse(body)` planned the scope in the page, and now runs it in order until the page
  imports `typeshade/fuse`.

- **A page that opens only GPU tiers no longer loads the CPU tier with `createDevice`** (#1259).
  `src/runtime/device/runtimes.ts` loads `src/rhi/cpu.ts` behind a dynamic import, as it does for the
  WebGL2 tier, so a split build leaves the CPU device in a chunk that a page loads only when
  `prefer` reaches `'cpu'`. The static closure of `createDevice` falls from 221,987 to 197,760 bytes
  minified. Budgets of `typeshade/runtime` (gzip): `split.initial` 77,563 to 69,199, `split.total`
  218,102 to 218,688 (a chunk boundary), eager slack 6,452 to 6,505. A bundler that does not split
  still inlines the chunk. The CPU runtime, `intrinsics` and the fuse planner are still to move (#1259).

- **The bundle ceilings are set again at the end of the milestone of changes 0188, 0050, 0177, 0186 and 0185** (2026-12-15, OD-18 and its amendment of 2026-12-14). The amendment suspended the ceilings in that milestone, and it ends with this entry. `bun run bake:bundle-ceiling` measures `main` at `49404d93` (after #2324). Reference `4fba1160` to `49404d93`. Ceilings before and after, gzip bytes: `typeshade/runtime` bytes 221482 to 222924, split initial 79117 to 79889, split total 223122 to 224645. The ceilings of `typeshade/emit`, `typeshade/fuse`, `typeshade/algorithms` and `typeshade/random` do not change. No budget changes. Cumulative rise of the milestone, from its reference `07371df2` (2026-12-14) to `49404d93`: `typeshade/runtime` bytes 201896 to 216432 (+14536, +7.2%), split initial 66273 to 77563 (+11290, +17.0%), split total 203754 to 218102 (+14348, +7.0%); `typeshade/emit` bytes 132657 to 132834 (+177); `typeshade/fuse` bytes 129810 to 131558 (+1748, +1.3%); `typeshade/algorithms` bytes 70737 to 72672 (+1935, +2.7%), split initial 68001 to 70157 (+2156, +3.2%); `typeshade/random` bytes 51969 to 53898 (+1929, +3.7%), split initial 50895 to 53026 (+2131, +4.2%). Causes of the rise of `typeshade/runtime` split initial, from the budget of each merge: change 0177 +4727 (M2 #2287 +1479, M3 #2304 +225, M4 #2307 +2732, M5 #2289 +291); change 0186 +2760 (C1 #2290 +931, C2 #2298 +636, C3 #2303 +1193); change 0050 +2163 (W1 #2257 +732, W2 #2262 +1431); change 0185 +887 (I1 #2299 +218, I2 #2302 +669); change 0188 +717 (#2254, #2259, #2265, #2274); the H1 fix #2324 +36. Risk the owner accepted: every bundle gets 3% of room again from its size on `49404d93`.

- **The `typeshade/runtime` bytes budget is 209727** (change 0185, step I0, #2297). On `main` `4110311`
  the moves of step I0 measure 209727 bytes, 8 over the budget of 209719. The budget is set to the
  measured size (OD-18), under the ceiling of 211389. `split.initial` and `split.total` keep their budgets.
- **The `typeshade/runtime` budgets for the RHI members of an indirect draw** (change 0185, step I1).
  `RhiRenderPass` gains `drawIndirect` and `drawIndexedIndirect`, and the CPU RHI reads the record when
  its pass runs. Measured on 2026-12-15 on `main` `955e967` with step I1: `bytes` 210855 (budget 210565
  before), `split.initial` 72933 (72715), `split.total` 212508 (212256). Each budget is set to the
  measured size (OD-18), under the ceilings 214921, 73738 and 216675.
- **The `typeshade/runtime` bytes budget is 206999** (change 0185, step I0, #2297). On `main` `730d709`
  (after change 0186 C1) the moves of step I0 measure 206999 bytes, 31 over the budget of 206968. The
  budget is set to the measured size (OD-18), under the ceiling of 211389. `split.initial` and
  `split.total` keep their budgets.
- **The `typeshade/runtime` bytes budget is 206019** (change 0185, room for step I0). Step I0 moves
  the geometry buffer binding out of `src/runtime/program.ts` and the texture binding helpers out of
  `src/rhi/webgl2/render-pass.ts` (#2288). The move changes the module boundaries, and
  `typeshade/runtime` measures 206019 bytes on `main` merged with that pull request, 50 over the
  budget of 205969. The budget is set to the measured size (OD-18), under the ceiling of 211389.
  `split.initial` (69088) and `split.total` (207640) fall and keep their budgets.
- **The consumer gate holds `exactOptionalPropertyTypes` at 0 errors in `src/core`** (change 0182,
  stage S5). The optional members that the IR, its passes and the emit and reflect options assign
  `undefined` to now say `x?: T | undefined`. No key changes its presence and no behaviour changes.
  `Stmt`, `Expr`, `FuncDecl`, `ModuleDecl`, `StructField`, `EmitOptions`, `ReflectOptions` and
  `TypeShadeError` are among the widened definitions. Bundle budgets set to the measured numbers
  (the module boundaries of `core/ir/nodes.ts` changed): `typeshade/runtime` split total 204776 to
  204780, `typeshade/emit` 132794 to 132805, `typeshade/fuse` 129811 to 129814, and the eager slack
  6326 to 6386 raw bytes.

- **The bundle ceilings are re-measured on `main` at `07371df2`** (2026-12-14). Change 0050 step W1 (#2257) measures `typeshade/runtime` split initial 66962 bytes, 80 over its ceiling of 66882. The owner chose the recommended way on 2026-12-14 ("네"): `bun run bake:bundle-ceiling` re-measures every ceiling on `main` now, ahead of the end of the milestone, as on 2026-12-11. Reference `7b2682c8` (2026-12-11) to `07371df2` (2026-12-14). Ceilings before and after, gzip bytes: `typeshade/runtime` bytes 204830 to 207952, split initial 66882 to 68261, split total 206846 to 209866; `typeshade/emit` bytes, split initial and split total 136613 to 136636; `typeshade/fuse` bytes 133328 to 133704, split initial 18406 to 18403, split total 133872 to 134052; `typeshade/algorithms` bytes 72411 to 72859, split initial 71296 to 70041, split total 71296 to 71832; `typeshade/random` bytes 53337 to 53528, split initial 52157 to 52421, split total 52157 to 52845. One budget goes down: change 0187 made the initial chunk of `typeshade/algorithms` 68001 bytes, so its new ceiling of 70041 is under its budget of 70343, and the budget is set to the measured 68001. No budget rises. Risk the owner accepted: every bundle gets 3% of room again from its size on `07371df2`.

- **The named input types that an option reaches accept `undefined` too** (change 0182, stage S6c). Under `exactOptionalPropertyTypes`, `resources: { s: { magFilter: x ? 'linear' : undefined } }`, an `EmitPlugin` with `transformIR: undefined`, a `LintConfig` with `severity: undefined` and a `DebugBreakpoint` with `file: undefined` were refused with TS2375 or TS2379; they are accepted now, and each reads as absent (a sampler member that is `undefined` takes its default). Output types such as `Pack` keep `x?: T` where the producer omits the key. `scripts/consumer-gate/option-members.test.ts` walks the named types from the TypeScript API and fails when one is left. Bundle (OD-18): the budget of `typeshade/emit` (`bytes`, `split.initial`, `split.total`) rises from 132812 to 132834 bytes (gzip), the measured size, under its ceiling of 136636 (`scripts/bundle-ceiling.json`); `samplerStateOf` drops an `undefined` member before it merges.

- **Every optional member of an exported input `*Options` type accepts `undefined`** (change 0182, stage S6b). Under `exactOptionalPropertyTypes`, `compile(src, { fileName: undefined })` was refused with TS2379; it is accepted now, as are the other 87 members of 23 types (`CompileOptions`, `PackOptions`, `DeviceOptions`, `RuntimeOptions`, `TypeshadeViteOptions`, `HostFaceOptions` and the rest), the two members of `EmitIdentityInput` and the exclusive branches of `DeviceOptions` (`prefer`, `device`, `runtime`). Each reader treats `undefined` as absent, and no key changes its presence. The named input types that these options reach follow in stage S6c (deviation B2 of 0182). `scripts/consumer-gate/option-members.test.ts` lists the members with the TypeScript API and fails when one does not accept `undefined`. No bundle budget changes (OD-18): the types leave no byte.

- **The consumer gate fails on any error, and `scripts/consumer-gate-baseline.json` is deleted** (change 0182, stage S6). The last 4 files under `exactOptionalPropertyTypes` (`src/debug/config.ts`, `src/language-service/signature.ts`, `src/runtime/gl-draw/record-pass.ts`, `src/runtime/runtime/frame.ts`) type-check by widening `x?: T` to `x?: T | undefined`. The public input `*Options` types are not all widened yet; that is stage S6b (deviation B1 of 0182). Widened here: `DebugSessionOptions`, `TypeshadeSignatureHelp`, `Fp64FlavorSignals.rendererString`, and the internal `LowerOptions`, `Recording.scope` and the constructor parameter of `GlPass`. No key changes its presence, and each reader treats `undefined` as absent. No bundle budget changes (OD-18): the types leave no byte.

- **The consumer gate holds `noUncheckedIndexedAccess` at 0 errors** (change 0182, stage S3).
  190 sites in 21 files read an index or a destructured element without proving it, and each now
  proves it by a guard, a tuple, `for…of` or a named throw. The documentation records of the
  language service are read through `docOf`, and a struct constructor reads its field values
  through `structFieldValues`; both throw a named error for a missing entry, where the code
  crashed later. The list of that option in `scripts/consumer-gate-baseline.json` is empty, so the
  gate fails on any new error. Bundle (OD-18): the budgets rise to the measured sizes (gzip):
  `typeshade/runtime` bytes 199132 to 199142, `typeshade/emit` bytes, `split.initial` and
  `split.total` 132650 to 132657, `typeshade/fuse` bytes 129802 to 129810 and `split.total` 130132
  to 130148, `typeshade/random` `split.total` 51378 to 51391. Each is under its ceiling
  (`scripts/bundle-ceiling.json`).

- **`Geometry` and the first-vertex-last buffers move to files of their own** (change 0188, step D0). `typeshade/runtime` `bytes` rises from 199142 to 199196 (+54), under the ceiling of 204830. No author-facing change.

- Change 0177 M1 (RHI mip levels on WebGPU, WebGL2 and the CPU tier) raises the `typeshade/runtime` budget to its measured size: `bytes` 199196 to 201896, `split.initial` 64934 to 66273, `split.total` 201027 to 203754 (ceilings 204830, 66882, 206846). `scripts/rhi-mip-measure.ts` is the kept re-measurement of the proposal's facts F20 to F32.

- **The consumer gate holds `noPropertyAccessFromIndexSignature` at 0 errors** (change 0182, stage
  S2). 270 sites in 30 files read a property of an index signature as `o.k`, and they now read
  `o['k']`; the emitted code is the same. The list of that option in
  `scripts/consumer-gate-baseline.json` is empty, so the gate fails on any new error. `layoutEntry`
  moves from `src/runtime/program.ts` to `src/runtime/program/layout-entry.ts` to keep
  `program.ts` under its file-size baseline. Bundle (OD-18): the budget of `typeshade/runtime`
  `bytes` rises from 199104 to 199132 bytes (gzip), the measured size, under its ceiling of 204830
  (`scripts/bundle-ceiling.json`). The other budgets hold.

- **A WebGPU page loads no GLSL of a face, and a build that mentions no `fuse` carries no fuse
  planner** (change 0183, stage 1, OD-19). The generated module of a shader file holds the GLSL of
  each kernel loop and each fragment entry in a second module, which the Vite plugin serves as the
  same file with the query `typeshade-gl` (the baked faces of `typeshade/algorithms` and
  `typeshade/random` hold it in `face.gl.ts`). The WebGL2 tier loads it once, before the first
  program of the module, in `tierFit` for a kernel call and in the draw's pipeline for a fragment
  entry. A call keeps its contract, and the manifest stays one JSON object at schema 4. The Vite
  plugin, in `vite build`, drops the planner chunk (`fuse-plan`) and the chunks only it reached
  when no module outside the package mentions `fuse`: the lazy import then names the in-order
  executor (`src/core/fuse-inorder.ts`), which runs each call as it runs outside a scope and
  gives the same bits (Rule 11.13). The module `src/core/fuse-run.ts`, which the planner and the
  in-order executor share, imports no WGSL emitter. Compute entries keep their GLSL in the face.
  Before: a host that never fused still emitted `fuse-plan-*.js` and carried the GLSL of its
  faces. After: that build has `fuse-inorder-*.js` and the GLSL in a chunk that a WebGPU page
  never fetches. Bundle budgets set to the measured size (OD-18): `typeshade/runtime` bytes
  198865 to 199104 (+239) and split total 200822 to 201027 (+205); `typeshade/fuse` bytes 129448 to
  129802 (+354) and split total 129977 to 130132 (+155), each measured on `main` at `7b2682c8` merged
  with 0182 S1. `typeshade/random` split total 51101 to 51378 (+277), under its new ceiling of 52157.
- **The bundle ceilings are re-measured on `main` at `7b2682c8`** (2026-12-11). `typeshade/random` `split.total` measured 51378 bytes under change 0183 stage 1 (#2237), 38 over its ceiling of 51340. The owner approved raising it on 2026-12-11 ("네"), and then chose the recommended way ("추천대로"): the tool of the ceilings holds every ceiling to `floor(measured * 1.03)` of one reference commit, so `bun run bake:bundle-ceiling` re-measures all of them on `main` now, ahead of the end of the milestone. Reference `bd3a85be` (2026-12-09) to `7b2682c8` (2026-12-11). Ceilings before and after, gzip bytes: `typeshade/runtime` bytes 202065 to 204830, split initial 65292 to 66882, split total 204376 to 206846; `typeshade/emit` bytes, split initial and split total 133016 to 136613; `typeshade/fuse` bytes 131783 to 133328, split initial 18102 to 18406, split total 132047 to 133872; `typeshade/algorithms` bytes 71574 to 72411, split initial and split total 70594 to 71296; `typeshade/random` bytes 52480 to 53337, split initial and split total 51340 to 52157. No budget changes here. Risk the owner accepted: every bundle gets 3% of room again from its size on `7b2682c8`.

- **A consumer with `lib: ["ESNext"]` and `types: []` meets no DOM name in the Node entries, and a
  gate holds the options of a consumer** (change 0182, stage S1, issue #2199).
  `src/core/gl-types.ts` gives `WebGL2RenderingContext` and its handle types: the host's own type
  where the DOM lib is loaded, a structural type of the members `src/core` uses where it is not.
  `console`, `URL` and `navigator` are read through `globalThis` at each call
  (`src/core/host-globals.ts`). `bun run build` runs `scripts/consumer-gate.ts`: each export of
  `package.json` type-checks with 0 errors under `strict`, `verbatimModuleSyntax` and
  `isolatedModules`, and `noUncheckedIndexedAccess`, `exactOptionalPropertyTypes` and
  `noPropertyAccessFromIndexSignature` are held by `scripts/consumer-gate-baseline.json`, which a
  later stage shrinks. Bundle budgets rose by the measured bytes: `typeshade/runtime` +130
  (`split.initial` +21, `split.total` +22), `typeshade/emit` +51, `typeshade/fuse` +52 (`split.initial` +34,
  `split.total` +293); the eager slack of the lazy compiler rose from 6192 to 6255 raw bytes.
- **A texture format that a WebGL2 Device does not hold is refused with the formats that the CPU holds** (change 0174, milestone 3, part 7). The refusal now lists the formats that a kernel call can hold in CPU memory. Bundle (gzip): `typeshade/runtime` `bytes` rises from 197850 to 197921, `split.initial` from 64881 to 64906 and `split.total` from 200069 to 200093. `typeshade/fuse` `bytes` rises from 128592 to 128597 and `split.total` from 128965 to 128967. Each number is under its ceiling (`scripts/bundle-ceiling.json`), and no ceiling changes.
- **`createDevice` keeps the device-limit behaviour of `createRuntime`** (change 0174, milestone 3, part 6). It raises `maxBufferSize` to cover a named binding size, drops a named limit for an adapter or host device that reports none, and gives the Runtime the real adapter limits, so "This adapter supports no more." is reachable. A texture format that a WebGL2 Device does not hold is refused naming the `webgl2` tier, not the CPU tier. Bundle (gzip): `typeshade/runtime` `bytes` rises from 197675 to 197850, `split.initial` from 64729 to 64881 and `split.total` from 199932 to 200069. `typeshade/fuse` `bytes` rises from 128506 to 128592 and `split.total` from 128899 to 128965. Each number is under its ceiling (`scripts/bundle-ceiling.json`), and no ceiling changes.
- **The refusal texts of `configure()` and of the option keys name the Device** (change 0174, milestone 3, part 5). A text that told a host to pass `createRuntime(…)` tells it to open a device with `createDevice(…)` and pass `{ device: device.native }`, and the unknown-key refusals of `sampler()` and `texture()` say `device.`. Bundle (OD-18, measured on `typeshade/runtime`): `bytes` 197666 to 197675, `split.initial` 64715 to 64729 and `split.total` 199918 to 199932. Each is under its ceiling.
- **`createRuntime()` and `runtime()` print a deprecation warning** (change 0174, milestone 3).
  Each prints one warning for the process, with the form that replaces it. `createRuntime()`:
  "typeshade: createRuntime() is deprecated (change 0174). Open a device with createDevice() and
  call load, texture, sampler, frame and submit on it. createDevice({ device }) takes a GPUDevice,
  and createDevice({ prefer: ['webgpu', 'webgl2'] }) matches the old default." `runtime()`:
  "typeshade: runtime() is deprecated (change 0174). Open a device with await createDevice() and
  keep the object." `warnDeprecated` takes the change number as an optional third argument,
  default "0138", so the warning of `configure()` is unchanged. `configure({ runtime })` is not
  deprecated. The texts of `limitRemedy` and of the load refusals now name `createDevice({ programs })`,
  `createDevice({ limits })` and `createDevice({ emit })` (deviation D7). The host of `examples/hosts/host-program` opens its device with
  `await createDevice()` and disposes it. Before: `const rt = await runtime();`. After:
  `const device = await createDevice();`. Bundle budgets
  set to the measured size (OD-18, ceilings unchanged): `typeshade/runtime` bytes 197428 to 197613
  (+185), split initial 64494 to 64667 (+173), split total 199719 to 199870 (+151).
- **The limit refusal of a device that `createDevice()` opened names `createDevice({ programs })` and `createDevice({ limits })`** (change 0174, milestone 3 part 4, deviation D41). Before, it said "Request the limit in requestDevice({ requiredLimits }) for the device the runtime was given." After: "Pass the program in createDevice({ programs }), or raise the limit with createDevice({ limits })." A device that the host gave keeps the old text. Bundle budgets set to the measured size (OD-18, ceilings unchanged): `typeshade/runtime` bytes 197613 to 197666 (+53), split initial 64667 to 64715 (+48), split total 199870 to 199918 (+48).
- **`barrierOutsideDispatch` moved to `src/core/barrier-error.ts`** (`Change: none`, internal cleanup). `src/core/cpu-codegen-runtime.ts` imported it from `src/core/intrinsics.ts`, which builds its tables at module scope, so every host bundle carried the whole module for one function. The name, the type and the import path `typeshade` do not change. Bundle bytes before on `main` at `847792a5`, after: `typeshade/algorithms` 71973, 69160; `typeshade/random` 53395, 50647; `typeshade/emit` 128578, 128579 (budget 128579); `typeshade/runtime` 186798, 186798; `typeshade/fuse` 127495, 127495. No budget or ceiling changes.
- **Three budgets of `scripts/bundle-budget.json` are set to the measured size of `main`** (`Change: none`). `bun scripts/bundle-boundary.ts` failed on `main` at `aff222b9`. Pull requests #2116, #2114 and #2115 each passed alone and measure more together. Before, after: `typeshade/runtime` `bytes` 187057, 187060; `typeshade/fuse` `split.initial` 17837, 17839 and `split.total` 127823, 127830. Each number is under its ceiling (188665, 18300, 130250). No ceiling changes.
- **Four budgets of `scripts/bundle-budget.json` are set to the measured size of the pull request that closes five gaps of the two halves** (`Change: none, Rule 12.4`, OD-18). The editor filters, the readonly table of an interface, the check of the default of a local function and the return after a `discard` add code to three bundles. Before on `main` at `77143843`, after (all at or under the ceilings of `scripts/bundle-ceiling.json`): `typeshade/runtime` `bytes` 187102, 187108 and split total 188889, 188893 (ceilings 188665 and 190230); `typeshade/emit` `bytes`, split initial and split total 129042, 129072 (ceiling 130835); `typeshade/fuse` `bytes` 127567, 127568 and split total 127867, 127881 (ceilings 129785 and 130250). `typeshade/runtime` split initial stays 54001, under its budget 54004 and ceiling 54010. No ceiling changes.
- **The budget of `typeshade/fuse` `bytes` rises by two bytes** (`Change: none, Rule 12.4`). The check of a missing return now reads every statement of a body, and a body that ends in a loop that never exits has its own sentence. Before on `main` at `7f32d285` merged into this branch, after: `typeshade/fuse` `bytes` 127565, 127567 (budget 127567, ceiling 129785). No ceiling changes.

- **A host that dispatches or draws into its own pass names the encoder that began the pass**
  (change 0173, closes OUT-D19 for host passes). `ComputePipeline.dispatch(pass, bindings,
workgroups, { encoder })` and `RenderPipeline.draw(pass, bindings, geometry, { encoder })` take
  the `GPUCommandEncoder` of the pass as a fourth argument, and the runtime holds the buffers of the
  record until that encoder is submitted. Before, a submit of any encoder released the buffers of
  every host pass that was not submitted yet, and another encoder could write over a uniform that
  the first still read (the output of B was `[100, 100, 100, 100]`, not `[10, 10, 10, 10]`). A call
  into a host pass with no `{ encoder }` is refused outside `frame.pass`; `{ encoder }` with a
  target that is not a host pass, a pass given another encoder than before and an encoder that
  `rt.submit` took already are refused. This narrows an escape hatch of Rule 11.17 (OD-6: no
  warning release is owed). `typeshade/runtime` rises by 657 gzip bytes (`bytes` 186127 to 186784), 540
  (`split.initial` 53228 to 53768) and 593 (`split.total` 188007 to 188600), measured with
  `bun scripts/bundle-boundary.ts` on the merge of `main` at the cleanup of PR #2109 and this change;
  the budgets are set to these numbers, at or under the ceilings 188665, 54010 and 190230. The
  proposal estimated 150 to 350 bytes; the measured rise is above that estimate. The six refusal
  sentences are about 230 of the bytes (their gzip size alone); the rest is the code of the encoder
  option, the check of a frame's pass and the WebGL2 refusals. A pass that a frame did not begin needs
  `{ encoder }` inside `frame.pass` too, and WebGL2 refuses `{ encoder }`. To keep `program.ts` and
  `runtime.ts` at their file-size baselines, this change also moves `workgroupsOf` and `targetsOf` to
  `src/runtime/program/entry-checks.ts` and `NO_CPU_PROGRAM` to
  `src/runtime/runtime/no-cpu-program.ts`.

- **The pass-call checks and the WebGL2 loader leave `program.ts` and `runtime.ts`** (internal
  cleanup, no author or host change). `viewportOf`, `scissorOf`, `blendConstantOf` and `shown` move to
  `src/runtime/program/pass-calls.ts`, and `onGl` to `src/runtime/runtime/gl-tier.ts`. The file-size
  baseline of `program.ts` falls from 2150 to 2038 and of `runtime.ts` from 596 to 590. The new module
  boundary changes the gzip size of `typeshade/runtime`: `bytes` 186588 to 186127 (under its budget),
  `split.initial` 53177 to 53228 and `split.total` 187912 to 188007 (budgets set to these numbers, under
  the ceilings 54010 and 190230).

- **The file that go to definition opens is shorter and shows no diagnostic** (change 0201, amendments 11 and 12). `AMBIENT_LIB_FILE_TEXT` starts with `// @ts-nocheck`, then the `no-default-lib` line and a comment for a reader of the file; `SHADE_DTS` and `dist/shade.d.ts` get neither line. The picks of two to four components of the 15 vector interfaces come from one helper type, `VecSwizzles`, in place of one line for each. The names and types of the components do not change. `VecSwizzles` is a row of type machinery of Rule 9.6, which no author writes, and completion does not offer it. Go to definition on such a pick opens the declaration of the vector's interface, and its hover still reads `(property) vec3.xy: vec2`. The hover of a swizzle on a `uniform` or read-only `storage` value spells the vector by name: `u.tint.rgb` reads `(property) vec4.rgb: vec3`, where it wrote out every member of the vector's type. On the declaration of a name that destructures a pick, `const { xy } = v`, go to definition opens the vector's interface in place of the name itself, and the editor refuses the rename, which wrote `const { other } = v` before. A call of a builtin that `compile()` refuses spells such an argument by name too. Signature help spells a parameter or a result that is such a vector or matrix by name: `both(x: vec4, y: vec4): vec4`. It still writes the whole type out inside a function type (`ap((x) => x, g)`) and for a whole struct (`id(u)`). `compile()` answers a `VecSwizzles` that no one declared with `TS8002`, `"VecSwizzles" is not a shader type: the library declares it for TypeScript's own use.`, where it said `Unknown type`. Limit: a top-level type that an author names `VecSwizzles` in a file with no `import` or `export` is a duplicate identifier in the editor, as one named `VecElemOf` is; `compile()` takes it.
- **The bundle ceiling is set for each milestone, not raised in each pull request.** The owner decided
  this on 2026-12-07 (`CLAUDE.md`, Merging). Each ceiling of `scripts/bundle-ceiling.json` is
  `floor(measured * 1.03)`, where `bun scripts/bundle-boundary.ts` measured the number on
  `2f68890e066b13b3079de35a67062286b27d4a9a`, the reference commit of the current milestone. The
  earlier ceilings were 1% above the numbers at `c4a12d3fa2d4847809eeba52a1278dbedee2346c`, plus the
  rises of `OWNER_RAISED`, which `src/bundle-ceiling-policy.test.ts` no longer holds. Inside a ceiling,
  any pull request sets a budget of `scripts/bundle-budget.json` to the measured number.
  `bun run bake:bundle-ceiling` sets the ceilings again at the end of a milestone. No budget and no
  floor changes. Each ceiling before, measured, and after:

  | Bundle                 | Number          | Ceiling before | Measured | Ceiling after |
  | ---------------------- | --------------- | -------------: | -------: | ------------: |
  | `typeshade/runtime`    | `bytes`         |         183170 |   183170 |        188665 |
  | `typeshade/runtime`    | `split.initial` |          52563 |    52437 |         54010 |
  | `typeshade/runtime`    | `split.total`   |         184690 |   184690 |        190230 |
  | `typeshade/emit`       | `bytes`         |         127025 |   127025 |        130835 |
  | `typeshade/emit`       | `split.initial` |         127025 |   127025 |        130835 |
  | `typeshade/emit`       | `split.total`   |         127025 |   127025 |        130835 |
  | `typeshade/fuse`       | `bytes`         |         126005 |   126005 |        129785 |
  | `typeshade/fuse`       | `split.initial` |          17780 |    17767 |         18300 |
  | `typeshade/fuse`       | `split.total`   |         126457 |   126457 |        130250 |
  | `typeshade/algorithms` | `bytes`         |          71875 |    71834 |         73989 |
  | `typeshade/algorithms` | `split.initial` |          70844 |    70781 |         72904 |
  | `typeshade/algorithms` | `split.total`   |          70844 |    70781 |         72904 |
  | `typeshade/random`     | `bytes`         |          53268 |    53252 |         54849 |
  | `typeshade/random`     | `split.initial` |          52353 |    52252 |         53819 |
  | `typeshade/random`     | `split.total`   |          52353 |    52252 |         53819 |

### Removed

- **`isUseTypeshadeDirective`** (change 0198). The accepted record removes this export. `findUseTypeshadeDirective(text)` returns the span of the first directive, and `hasUseTypeshadeDirective(text)` says whether the text has one. **Migration:** compare a span with the result of `findUseTypeshadeDirective(text)`. No release carried the export (OD-6).
- **`createRuntime()`, `runtime()`, `Runtime`, `RuntimeOptions` and `createDevice({ runtime })`** (change 0174, milestones 3 and 4, one pull request by the owner's decision of 2026-12-16). A host opens one object, `createDevice()`, and calls `load`, `texture`, `sampler`, `frame` and `submit` on it; `rt.device` is `device.native` and `rt.destroy()` is `await device.dispose()`. Nothing deprecated stays: no shim, no warning, no alias. `configure({ runtime })` stays and takes `{ device: device.native }` or `null`; it refuses a WebGL2 context as a device. The refusals of a Buffer or a texture of another GPU device in a frame name the Device. A call of the call layer runs on the Device of its texture, so the call-layer refusal of a texture of another GPU device is gone; two Devices in one call get the owner refusal. The budgets of `scripts/bundle-budget.json` are unchanged. Measured with Bun 1.5.0 on the tree merged with `372aa5ca`, this change saves 744 (`bytes`), 1868 (`split.initial`) and 1838 (`split.total`) gzip bytes of `typeshade/runtime`: `main` there measures 118559 bytes and this change 117815. `EAGER_SLACK_BYTES` of `scripts/bundle-boundary/eager-runtime.ts` rises from 6830 to 8334, the measured number, because its entry is `createDevice` now; the standalone eager chunk goes from 36785 to 62198 gzip bytes for the same reason.

### Fixed

- **A method of an object literal writes the caller's object** (#2902; OD-5, Rule 8.25). A method, a
  getter, a setter or a nested function of an object literal that wrote an object parameter of the
  function around it wrote a copy, with no diagnostic. Where
  `const o = { bump(): void { p.k += 1.; } }` stands in `w(p: P)`, the caller's `p.k` stayed at 3 after
  `o.bump()`, and TypeScript gives 4. The parameter takes the index of the caller's cell now, as a function value's does (change 0162). A
  read of a parameter that is written after the literal exists follows the write in the same way. A
  form that cannot hold the caller's object is `TS8099`, not supported yet: a field, an element or a
  module variable of the caller, an exported function, a parameter that is also returned or assigned
  as a whole, one that a method gives back, and one object that a call reaches two ways. A call of
  `Math.min` beside a function `min` that takes a cell stays a call of the builtin.
- **The hover text of `atomicStoreMax` and `atomicStoreMin` states where they run** (change 0194). It said that a WebGPU device without the `atomic-vec2u-min-max` feature, and WebGL2, are not supported yet. A `@compute` entry runs on both through added passes, with the same result.

- **The uniformity analysis follows an object that a call writes, and a derivative that a helper returns** (part of #2584; Rules 8.5, 12.6). After `set(a, id.x)` or `a.add(id.x)`, a barrier under `if (a.n > 1)` passed both halves and Tint refused the WGSL; it is now TS8052, with the cause named. The same holds for a branch, in a function that writes its object parameter, on a field of that parameter. A `dpdx` after such a branch, or after a branch on a helper that returns a derivative (`if (change(1.5) > 0.25) { return …; }`), is now computed before the branch, where Tint refused the WGSL before. A write of a constant or a uniform keeps the object uniform, as Tint reads it. The analysis follows the order of the statements: an early `return` under a non-uniform condition reaches the writes after it, and a value that is overwritten before the `return` does not count, so two forms that were TS8052 and that Tint accepts are taken. A closure that writes an object, and a helper that takes the whole stage input, are followed too. The result of a recursive helper is non-uniform, since the WGSL hands it back in a module variable: a `dpdx` under `if (fact(g) > 1.)` is now computed before the branch, where Tint refused the WGSL. A derivative whose operand itself calls a recursive helper is TS8052, where `compile()` and the editor threw a `RangeError`. The condition and the body of an `else if` after a non-uniform condition are now non-uniform too, as the body of an `else` was.
- **A kernel loop holds the element it works on in a local, on WebGPU** (#1128; Rules 1.3, 8.22). `for (let v: u32 = 0; v < lanes.length; v++) { for (…; n < block; n++) { out[…] = lanes[v].tick(…); } }` passed a pointer to the storage element, so each field access of `tick` was a load or a store of the storage buffer in each frame. The WGSL now loads `lanes[v]` into a local before the inner loop and stores it once after it. This holds for an array of structs that the kernel loop counts to its length, whose element nothing else in the kernel loop reads or writes, of at most 256 words, and where the loop touches enough of the element for the two copies to be fewer accesses. No value changes, and the CPU tier's code does not change. A kernel whose inner loop only adds to a field of the element (`lanes[v].n += 1;`) ran on the CPU and now runs on WebGPU. A lane whose loop does little work copies the whole element twice, where it made a few accesses. These are counts of the emitted code, not times.
- **The CPU oracle's `dispatch` keeps what a method writes to memory** (#2579; Rule 1.3). `lanes[0].env.a = 2.; lanes[0].env.step(5.);` on a storage binding gave `a = 2`, where TypeScript gives 7: the write of a method or a function to an object in storage or workgroup memory was lost when the same invocation had written a field of it before. `dispatch` runs each invocation against memory as the phase found it and then applies its writes; the writes that a call made to its object were not among them, so another invocation of the phase could also read them too early. Both are fixed. Each write inside the call is recorded, as a write in the entry is. A write into a vector or an array that an earlier invocation of the phase replaced now goes to the new one. The WGSL, the GLSL, `compile().eval` and the generated CPU code do not change.
- **A producer loop with a local of its own is expanded in a fused helper** (#2218). When a helper reads some elements of an array that another helper builds, the compiler joins the two and expands the producer's loop, so the elements that nothing reads are not computed. A loop whose body declares a local (`const k = input[base + i]; p[i] = k * k;`) was never expanded: the test for a name collision ran after the names of the copies were recorded, so it met them. The names of the copies are already chosen apart from every other name, and the test is gone. For the producer above with 12 elements and a consumer of 2, the helper loads 2 elements where it loaded 12. The compiler takes the expanded helper only when it has fewer storage loads, or as many loads and no array left where the loop form has one, and when it is at most 256 expression nodes larger than the loop form. A module has at most 8 such helpers. In the measured shapes the module went from 0.87 to 1.85 times its size; the largest growth removes one array and no load. These are counts of the emitted code, not times. No value changes.
- **A value that the derivative rewrite computes early is not computed again** (#2334; Rule 8.5). The rewrite copies the operand of a derivative to a place before a non-uniform early return, and the later declaration of the same value computed it a second time. When the value came from a helper that returns a class or another struct, the emitted WGSL and GLSL held the whole helper call twice. The later declaration now reads the early copy, for a value whose expression has no effect and samples no texture with an implicit level of detail, and whose variable and inputs nothing assigns. A value that differs at the later place is still computed there. For `const froth = look(uv); const slope = dpdx(froth.height);` after such a return, the entry holds 1 call of `look` where it held 2. An invocation that returns early now also computes the fields that only the later code reads. These are counts of the emitted code, not times. No value changes.
- **A list assignment that is the body of an arrow function runs its right-hand side once** (#2747; Rule 7.9). In `const h = () => [ga[0], ga[1]] = [count(), 5.]`, each place held a copy of the list, so `h()` ran `count()` twice, on every target and with no diagnostic. A swap (`() => [ga[0], ga[1]] = [ga[1], ga[0]]`) read `ga[0]` after the first store. The list is held in one temporary now, as it is in a statement. A list that is an array whose elements the assignment itself writes (`[ga[1], ga[0]] = ga`, also as an arm of `?:`) is read element by element, one before each store, as JavaScript iterates it: that statement gave `[2, 1]` for `ga = [1., 2.]`, and it gives `[1, 1]`. Three forms that gave a wrong value with no word are refused with `TS8099` (#2781): a place whose call may write into the list (`[gz[poke()], n] = ga`), a list from a call that may give back an array with a name (`[ga[1], ga[0]] = whole()`), and a choice of such lists with a `??` in one arm. The sentence names the edit.
- **The fields of an object literal run in the written order** (#2936; Rule 7.9). They ran in the declared order of the type: with `let n = 1.`, `{ b: g(), a: n }` for `interface R { a: f32; b: f32 }` read `n` before `g()` ran, with no diagnostic. A struct literal, a `Record` literal and the fields after a spread run as written now, and a value that a later field replaces still runs in its place: `{ a: g(), ...q }` left `g()` out. A place that holds no statement keeps the declared order and leaves a replaced call out: the bare body of an arrow function (`() => ({ b: g(), a: n })`), a default value of a parameter and a loop test.
- **A lowering that only asks for a type leaves no statement behind** (#2896; Rule 7.9). `ls[h() ?? 0].v.x = 7.` ran `h()` six times, and `f({ a: e() ?? 1., b: n }).b` ran `e()` twice, with no diagnostic. Each call runs once now.
- **A call behind `??`, `?.`, `?:`, `&&` or `||` runs at its place in the expression** (#2746; Rule 7.9). The compiler holds such a call in a temporary, and it put the temporary ahead of the whole statement. In `out[0] = ga[0] + (maybe() ?? 3.)`, where `ga` is `[1, 2]` and `maybe()` does `ga = [31., 41.]` and returns 7, the result was 38 on every target, with no diagnostic. It is 8 now, as in JavaScript. The same holds for a call that writes on the left of the temporary, for the earlier stores of an array pattern, for the declarations of one `const`, for a test after `else if` (it ran also when the first test was true), for an argument that the called function does not take, and for an index in a swizzle write (`gw[gi].xy = vec2(f(), 9.)`). A read gets a temporary only where a later call writes what it reads. Three more orders are corrected with it, also for a plain call: a function sees what a later argument writes into an object it is passed (`acc.mul(acc.add(2.))`, where `add` adds to `v` and `mul` reads it, used the old `v`; a later argument that may write into the object and also replace it is refused with `TS8099`), a local function reads a captured variable when it runs, and the operands of an operator on a union run from left to right (`n + u(1.)`). The emit of the 241 `.shade.ts` files of the repository does not change.
- **A copy of a read-only storage array reads its data texture on GLSL ES 3.00** (#2483; Rule 8.8, OD-11). `const c = B.slice()` on `storage<array<T, N>, "read">` emitted `B[0u]`, and a written copy emitted `float[4] c = B;`. Both index or assign the sampler that stands in for the buffer, so the shader did not compile on WebGL2. A copy that the program only reads now reads the buffer in place (`_sfetch(B, i)`). Every other whole read calls a function that fetches each element once. A parameter or local named like a storage binding takes a fresh GLSL name first: a function that wrote such a parameter lost the write. The WGSL of a default build does not change.
- **A default value reads the module variable that a parameter of the caller hides** (#2586, Rule 3.2). The default of `function d(i: f32, v: f32 = B)` was written at the call. In `function g(B: f32) { return d(1); }` the name `B` was then the parameter of `g`, on every target and on the CPU oracle, with no diagnostic. The call now reads such a default through a function of the module, `d_default_v()`. A program where no parameter has the name does not change. Where the function writes a default object that is hidden so, the call is refused with TS8099: it wrote another object before.
- **A call that writes a module variable runs after an earlier call that reads it, also where a parameter hides the variable** (#2625, Rule 7.9). In `function g(B: f32) { return d() + w(); }`, where `d` reads the module variable `B` and `w` writes it, `w` ran first.
- **`inline()` keeps a helper whose module variable a caller hides** (#2585, Rule 3.2). The plugin puts the body of a helper into its caller by name. Where the helper reads the module variable `G` and the caller has a parameter `G`, the read became the parameter, with no diagnostic. Such a helper now stays a function, as the default optimizer already decides. Other programs do not change.
- **`inline()` lifts a helper that only reads its class, struct or array parameter on WGSL again** (#2382, Rule 8.28). WGSL passes such a parameter as a pointer, and since #2365 the plugin kept every helper of several statements that takes one. It now keeps a helper that writes through the parameter. A helper that only reads it is lifted, and its body reads the caller's place (`a.s`), with no copy of the object and a computed index evaluated once.
- **`inline()` settles the constant expressions that it makes** (#2517, Rule 11.27). A constant argument lifted into a helper's body gave `1u / 0u`, an index past the end of an array, or a `smoothstep` with equal edges, which Tint evaluates and refuses. The plugin now settles the module that it changed, as the writers do before the plugins.
- **An object argument is a reference that a later argument of the call may write** (#2544, Rule 8.8). `f(a, bump(a))`, where `bump` writes `a`, passed a copy of `a` taken before `bump` ran, on every target and on the CPU oracle, with no diagnostic: 14 where TypeScript gives 18. The call now passes the object itself. A later argument that puts a new object in the place (`A = new P()`) still leaves the first object to `f`, and `a.slice()` is still a copy. A call whose later argument may change the object and may also replace it is now refused with TS8099, not supported yet (change 0142, stage 3): it gives a wrong value where the first object changes.
- **A field read of a constructed value stays ahead of a call that writes its source** (#2627). The optimizer read `r.a` of `const r = mk(q, 5)` as the expression that built it, also after `bump(q)` had written `q.a`: the default WGSL and GLSL gave 445 where TypeScript and the CPU oracle give 435. `memberFold` now sees the writes that a call makes, as `copyProp` does.
- **A parameter named like a module object is not taken for that object on GLSL ES 3.00** (#2628, Rule 3.2). With `let A: P` in the module, `function g(A: P) { return bump(A); }` wrote the module's `A` and not the argument: a silent wrong value in the default emit. A parameter or a local that has the name of a module variable, a binding, an override or a field of a `loose` host block now takes a fresh GLSL name before the first GLSL pass that finds an object by its name. A function with a raw statement keeps its names, since the raw text spells them. Other programs do not change. Bundle budget of the third batch of fixes (OD-18), gzip bytes, set to the measured number: `typeshade/emit` `bytes`, `split.initial` and `split.total` 139074 to 140503 (ceiling 143246), and `typeshade/runtime` `bytes` 118429 to 118481 (ceiling 121981). `EAGER_SLACK_BYTES` rises from 8464 to 8477, the measured number.
- **The derivative rewrite writes no variable of the author** (#2569; Rules 1.3 and 8.5). The rewrite repeats the statements that the operand of a derivative needs at a place before a non-uniform early return. A repeated whole assignment (`k = 4.;`) wrote the author's own `k`, so `let k = 1.; if (…) { return vec4(k); } if (…) { k = 4.; … dpdx(b) … }` returned 4 where TypeScript returns 1, with no diagnostic; where `k` was declared after the return, Tint refused the WGSL. The repeated assignment now writes a copy. An operand that loads a `"read_write"` storage texture that the module writes had the value from before the write, and is now refused with TS8052 (`its operand reads "acc", which the branch writes`), as a written storage buffer is. An operand that depends on a subgroup operation is refused with a sentence of its own. Two more silent wrong values of the same rewrite are now refused with TS8052 (`its operand depends on a value the compiler cannot recompute there`): a call inside an expression or a condition that writes the object the operand reads, also another field of it (`const r = p.up(); dpdx(p.height)`), and a `switch` case that an `if` leaves with `break` before an assignment that the operand needs. Write the call or the choice before the return.
- **Nested vector constructors and nested reference arguments no longer take exponential time to
  compile** (#1266, with #2874). The emit walk spelled each operand once for each position only for an
  operator. A vector constructor with one argument (`length(vec3(length(vec3(x))))`) was still spelled
  twice at each level on GLSL ES 3.00, and an argument that a callee writes through twice on WGSL, so 12
  levels spelled one literal 4,096 times. Each node is now spelled once for each position. The emitted
  text does not change, and no bundle budget rises. A chain of float `%` on GLSL ES 3.00 (#2552) and
  a chain of property reads or methods (#2551) still grow.
- **Two draws that read one indirect record show the same copy on all three tiers** (change 0185,
  V19 closed; OD-15). A host `set()` of the record `Buffer` between two `draw()` calls, in one pass
  or in two frames, now shows the later copy to both draws on WebGPU, on WebGL2 and on the CPU tier,
  when the frame of the first call is not submitted before the second call.
  Before, WebGPU did this, and WebGL2 and the CPU tier gave each draw its own copy. The CPU tier keeps
  one buffer for each record `Buffer` (`src/runtime/indirect-geometry.ts`), and WebGL2 keeps one host
  copy of it (`GlDrawing.recordedNow`), which a frame seals when it submits, so a later frame's draw
  cannot change the copy of a frame that was submitted. A `set()` that changes the length of the record is the open
  deviation V20. Bundle (OD-18), measured on 2026-12-22 against `main` `7305bb2a5`:
  `typeshade/runtime` `bytes` 117922 to 118167 (+245), `split.initial` 68258 to 68319 (+61),
  `split.total` 122285 to 122574 (+289). Each budget rises to the measured number, under its ceiling.
- **The editor's hover of an `f64` parameter that its function writes no longer throws** (OD-1, Rule 12.7). A parameter such as `vs: array<f64>` of a kernel function failed `getHover` with SD0040, so the editor showed nothing, at the declaration and at each use. It now shows `(parameter) vs: array<f64>` and the line about the caller's object. That line no longer says how WGSL and GLSL ES 3.00 take the object, since the form differs with the call: a kernel function's array is a storage buffer, not a `ptr<function, array<f32>>`, and in GLSL a function that an entry calls is a copy with no `inout` parameter. A fixed-size array, a tuple and a `Record` of `f64` threw too, and arrays of `vec3f64` and of `mat2x2<f64>`. No emitted code changes.
- **A long sum compiles in a time that grows with its length** (part of #2856). The GLSL writer spelled both operands of each operator twice, so each further term doubled the time: `a + 1. + 1. …` with 22 terms took 2 to 3 seconds, and 150 levels did not finish in 10 minutes. Each operand is now spelled once for each position, and 22 terms take under 0.1 seconds. The emitted text does not change. `typeshade/emit` grows by 67 gzip bytes, from 136,297 to 136,364 (`bytes`, `split.initial` and `split.total`).
- **A chain of property reads or method calls no longer takes exponential time to compile** (#2551).
  To ask whether `a.b` names a method or holds a function value, the front end lowered `a`, and then
  lowered it again to read `a.b`, so each step of a chain doubled the work, in `compile()` and in the
  editor: eight nested `new P(…).add(1.)` asked for 327,696 lowerings and now ask for 77. The read now
  takes the first lowering of `a`. A method taken as a value (`ap(new P(x).add)`), nested, still grows
  (#2622).
- **The effect of a receiver that hoists a value happens once** (#2551, OD-13). With
  `function tick(): vec3 | undefined { count += 1.; … }`, `(tick() ?? v).x` called `tick` twice, since
  each lowering of the receiver wrote its own temporary: `f` gave 4 where TypeScript gives 6.
- **A refusal inside a function written in the receiver of a chain is no longer lost** (#2551, OD-13).
  `f32(ps.map((e) => { e.v = 2.; return e.v; }).length)` compiled and left the write out with no word,
  since only the first lowering of `ps.map(…)` reads the function, and its diagnostics were thrown
  away. It is now refused with TS8018, as the same code is when a `const` holds the list. This holds
  for each refusal of such a function, a type error and a second name of an object (Rule 8.8) among
  them, so a program that compiled can now be refused. The loss remains for `new P(…)` at the head of a
  chain (#2611) and for a method taken as a value (#2622).
- **A local function that calls itself, or that a copy reaches, keeps its captures** (#2432, #2433, Rule 8.17). The compiler makes a copy of a local function from its declaration and no longer from its call, so a call inside the copy finds the variables of the function around the declaration. A captured variable takes no name that the function reads. A generic local function that calls itself with a type made anew each time is refused (`TS8031`).
- **A local function gets an emitted name that nothing else has** (#2422, #2792, Rule 3.2). A local `g` of `f` beside a function `f_g` of the file ran `f_g`, with no diagnostic.
- **The refusal of a recursion that writes names what the author wrote** (#2435, Rule 12.5). `TS8031` said `Recursion in "N_set_v" that writes the parameter "self_"`. It says `"N.v" is in a call cycle that writes "this"` now.
- **A type argument is checked against the constraint of its type parameter** (#2434, Rule 8.9). `id(x)` of an `f32` where `id<T extends vec2>` compiled with no diagnostic. It is `TS8003` now.
- **A write through a `const` that a function of a namespace or a local function gives is not lost** (#2524, Rule 6.10, Rule 8.8). `const a = mk(v); a.x = 5.;` with `function mk(p: vec2): vec2 { return p; }` in the namespace around the call dropped the write with no word. It is `TS8005` now, as for a function of the file. An instance of a class is a second name of `v`, and the write reaches it.
- **A function that takes a function may have a default or an optional parameter** (#2606, Rule 8.18). A call of `function g(h: (p: f32) => f32, k: f32 = 2.)` that omits `k` threw a `TypeError` in `compile()`. A default that calls the function parameter is `TS8020`.
- **A default of a local function that reads a local is refused also where the module declares the name** (#2644, Rule 8.17, OD-13). `const g = (v: f32, q: f32 = k): f32 => v * q;` with a local `k` beside a `const k` of the module read the module's `k`: a wrong value with no diagnostic. It is `TS8099` now, as with no `k` in the module.
- **A method no longer shares its emitted name with a class, a constant or a variable** (#2645, Rule 3.2). `class Box { get() … }` beside `class Box_get` emitted `struct Box_get` and `fn Box_get`, which Tint and ANGLE refuse. The method takes a fresh spelling (`Box_get_`), by the same plan as #2577.
- **A variable that holds a function hides the function of the file with its name where it is handed over** (Rule 8.17, Rule 8.18). `const g: (y: f32) => f32 = k; return ap(g, 41.);` beside `function g` of the file handed over the function of the file: a wrong value with no diagnostic, for a function, a method and an array method that take one.
- **A class or a function of a namespace is not read as a module value of its emitted name** (Rule 3.2). Inside `namespace N`, `A.x` with `static x` in `class A` read and wrote the `x` of a module vector `N_A`, with no diagnostic.
- **A held function that shares an emitted name with another function is refused** (#2731, Rule 3.2). `namespace N { export const g = (x: number): f32 => … }` beside `function N_g(x: number)` ran `N_g` for both calls, with no diagnostic. It is `TS8023` now, as it was where both functions write their types. A held function with written types beside an `N_g` that is generic or takes a number is `TS8023` too; most of those programs ran right.
- **The editor's semantic tokens give each called name one type** (`getSemanticTokens`, `docs/language-service-api.md` §4). A method was `property`, so an editor gave `at` in `r.at(1)` and in its declaration the colour of a variable. It is now `function`, and so is a field that holds a function. A name that is a type alias and a function (`f32`, `u32`, `vec2f`, `mat4x4`, `array`) was `type` also where the program calls it, while `vec2(1, 2)` was `function`. Each is now `function` at a value position and stays `type` at a type position. No token type is added, and no bundle budget changes
- **A host view is not written through a symbolic link at its path** (surface §64). When a view is missing or stale and a symbolic link stands at its path, the Vite plugin fails the build and `tshc sync` exits 1. The error names the link: `a.shade.typeshade.ts is a symbolic link, and a host view is not written through one. Remove the link, then write the view again.` `tshc sync --check` gives the same error. A link to a view that is current is read as before, and `tshc sync` still writes the views of the other modules. No bundle budget changes.
- **`tshc` matches a `.gitignore` pattern in bounded time, and reads a bracket as Git reads it** (#1001). The work of one match is at most the length of the pattern times the length of the path. A range whose ends are reversed (`[z-a]`) adds no character to its bracket, and `z` stays a member. These forms now read as in Git too: a named class (`[[:digit:]]`), a `**` after a literal start (`a**/b`), `?` and a bracket, which take one byte of the UTF-8 name, a pattern that ends in a lone `\`, which matches nothing, and a blank after `\\`, which is trimmed. The verdicts equal those of `git check-ignore` on generated patterns and paths. No bundle budget changes.
- **A write at an index out of range keeps a vector, a matrix or a fixed-size array whole on the CPU** (#2468; Rule 1.3). On the CPU oracle (`compile().eval`, `compileModule`), the generated CPU code (`compileModuleJs`) and the debugger, a write at a run-time index out of range lengthened the value: `a[j] = vec2(x, x)` with `j = 3` on a `mat2x2` gave a list of 8, `v[i] = x` with `i = 3` on a `vec2` a list of 4, and an index of `-1` added a property `"-1"`. The three engines now drop such a write, as #2467 did for an element of a matrix column, which is one of the results WGSL permits; an atomic update out of range is dropped too. The WGSL and the GLSL do not change. An array with no size (a storage array of run-time size) keeps the plain write (#2484).
- **Two declarations of different kinds no longer share one emitted name** (#2577, Rule 3.2). `namespace A { const K: f32 = 2.; … }` beside `function A_K(…)` passed both halves, and the WGSL held `const A_K` and `fn A_K`, which Tint refuses (`redeclaration of 'A_K'`). ANGLE refused the GLSL too. One of the two takes a fresh spelling now (`A_K_`): a function beside a constant, a variable, an override or a struct; a struct beside a value; and a value beside an entry point or a struct the host names. In a program, an entry point, an override and a struct of a binding keep their names. A helper function can be the one that takes the fresh spelling, exported or not, as an exported `fract` already became `fract_`. `typeshade/emit` grows by 190 gzip bytes, from 136,364 to 136,554 (`bytes`, `split.initial` and `split.total`), under its ceiling of 140,385.
- **A static member is read from the class that declares it** (#2698, #2806, Rule 3.2). With `class A extends B { }` and `static K` in `B`, `A.K` read a constant or a variable of the file named `A_K`: a wrong value with no diagnostic. The same held for a static getter or setter `A.K` beside `A_K`, and for `A_N.K` beside a constant `K` of `namespace A { namespace N { … } }`. Each reads and writes its own declaration now. A static getter, setter or method of a class hides a static field of the same name in a base, as in TypeScript. A member that the class, the enum or the namespace does not declare is refused in both halves (`TS8022`); `compile()` read `A_K`. `super.K` reads a constant of a namespace merged with the base before a static field further up; it read the field. Inside a namespace, `A.K` reads a static that `A` inherits; it was refused (`TS8022`). The import of a class that a namespace is merged with still loses the namespace (#2729).
- **A constant of a nested namespace and a function of a namespace held as a value are read** (#2578, Rule 3.2, Rule 8.18). `A.N.K` was refused with `Unknown identifier "A"`, and `const g: (y: f32) => f32 = N.k` with `Unknown identifier "N"`. Both compile. The function may be held, chosen, returned, stored in a field, and handed to a function or to an array method. An assignment to `A.N.K`, to `N.K` or to an element or a component of one says that it is a constant of a namespace (`TS8005`); it said that `A` is unknown, or that an assignment makes `N.K` a module variable. A function whose body is refused has no second diagnostic (`TS8099`) where it is held, and a generic function held with no type that picks an instance says so (`TS8099`).
- **An integer that a namespace member gives with no written type does not count as typed** (#2580, Rule 3.2, Rule 5.1). `f32(A.g() / 2)` with `function g() { return 5 & 3; }` in `namespace A` passed both halves and divided as integers: 0, where TypeScript gives 0.5. The result has no written type, so the division is refused with `TS8003`, as `f32(g() / 2)` is at the top of the file. The same holds for an arrow function of a namespace, for a constant such as `A.K` whose bits have two readings, and for what a call hands to a parameter with no written type. A generic function of a namespace is one of them, and so is a member of an imported namespace or of one merged with a class, a function or an enum. `N.mk(a)` that builds a new object is taken where it was refused (`TS8099`). A member no longer has the readings of another declaration of its name.
- **A name inside a namespace reads the declaration that TypeScript reads** (#2493, Rule 3.2). A function, a constant, a nested namespace, a class body or a function value inside `namespace A` read the declaration of the file before the one of `A` with the same name, with no diagnostic: `function k(y) { return y + 1.; }` and `namespace A { function k(y) { return y * 100.; } export function f(x) { return k(x); } }` gave 6 for `A.f(5)`, and TypeScript gives 500. An author name equal to an emitted name (`C_m`, `A_k`) read the member of the other declaration. A name now resolves by its declaration (`declaredNameAt`). A member that one block of a namespace does not export is no longer read from another block: it is the declaration of the file, or an unknown name (`TS8004`, `TS8022`) in both halves. The passes beside the lowering read the same declaration: the object a function gives back or writes (`b = mk(a)` in a namespace gave a copy, with no diagnostic), a mixin and its base, and the readings of a number. A generic function whose emitted name another function has is refused (`TS8023`), as a plain one was; `A.id(x)` called the author's `A_id`. An import alias no longer reads a class or a namespace of the entry's namespace, and an exported function of an imported namespace may have the name of a function of the entry.
- **`inline()` keeps a helper's own names apart from its temporaries** (#2381, Rule 3.2). A helper of several statements that declares a local named `a0` (or `aN`, `ret`, `_a0`, `_ret`) made `emitModule` and `emitGlslModule` throw SD0112 with `inline()`: the lifted local took the name of the plugin's own temporary (`_inl0_a0`). The local now takes the next free name (`_inl0_a0_1`). Two locals `_a` and `a` gave `_inl0__a`, which WebGL2 refuses (two underscores in a row are reserved); they are now `_inl0_a` and `_inl0_a_1`. An output with no such name does not change. No bundle budget changes.
- **The first line of a generated file stays one line for any file name** (surface §64). A line terminator in the name of a shader file (`\n`, `\r`, U+2028 or U+2029) is written as its escape, such as `\u000a`, in the comment that begins the host module, the CPU-tier module and the host view, so each of the three parses. No bundle budget changes.
- **A variable, a constant, an enum member or an override named like a member of `Object.prototype` keeps its value on the CPU tier** (#2719; Rule 11.7). A workgroup or `private` variable, an exported constant or an enum member named `__proto__` keeps its value: the generated module gives the name as a computed key, and the generated code, the oracle and the debugger hold variables and bindings in tables with no prototype, in a dispatch with a barrier too. An override named `constructor`, `toString`, `valueOf`, `hasOwnProperty` or `__proto__` reads its default and the value that a host call gives, in the generated code and in the `#define` that pins it in GLSL. The emitted WGSL does not change. Bundle budgets (OD-18), gzip bytes, each set to the measured number under its ceiling: `typeshade/runtime` bytes 118,167 to 118,292, split initial 68,319 to 68,357 and split total 122,574 to 122,628; `typeshade/emit` bytes, split initial and split total 136,364 to 136,380.
- **A search of an array after a store of two-reading elements is refused** (#2456, Rule 5.1). After `xs.fill(3000000000 | 0)` or `xs[i] = 3000000000 | 0` (also in a loop), `xs.includes(u32(3000000000))` passed both halves: the CPU oracle compared the u32 bits and gave `true`, TypeScript gave `false`. `includes`, `indexOf` and `lastIndexOf` now read the elements that a store wrote, as `xs[0] === u32(3000000000)` does, and refuse with TS8003. Where u32 elements have proven readings, the sentence now names them ("An element of "xs" is 3000000000 on its u32 bits and -1294967296 in TypeScript, …"), as `===` does; the "cannot prove" sentence stays for unproven readings. No bundle budget changes.
- **A bare array uniform on GLSL ES 3.00 is wrapped in a std140 block** (#2358, item 3; OD-11, OD-13). A bare sized array of vec, mat or struct elements, such as `uniform<array<vec4u, 3>>`, passed `compile()` and then threw SD0030 in `emitGlslModule`. The GLSL backend now gives it the same private one-member block as a bare scalar, vector or matrix (change 0127). The authored module, the reflection and the host layout keep the array. A list of lists stays TS8015 in both halves. Bundle budgets (OD-18), gzip bytes, each set to the measured number under `scripts/bundle-ceiling.json`, which is not edited: `typeshade/emit` bytes, split initial and split total 136,218 to 136,253 (after #2362); `typeshade/fuse` bytes 132,668 to 132,763.
- **No whole struct or array copy from LICM or the small-function inliner** (#2358, item 2; Rule 8.28). LICM no longer hoists a whole struct or fixed-size array out of a loop, and the small-function inliner reads a struct or array argument that is a place (a member or index chain over a parameter or variable, with plain indices) in place, where it copied it into a local. The copy stays where the body assigns the parameter, where an index is any other expression, and where the statement has an effect. `rt-renderer-class` fragment GLSL: 9 whole struct or array copies to 0, 13,279 to 12,998 bytes. These are counts of emitted text, not times; the ANGLE D3D11 link time is not measured. Bundle budgets (OD-18), gzip bytes, each set to the measured number under `scripts/bundle-ceiling.json`, which is not edited: `typeshade/emit` bytes, split initial and split total 136,195 to 136,218.
- **A write past the end of a run-time-sized array, or through an element that is not there, is dropped on the CPU** (#2484; Rule 1.3). On the CPU oracle (`compile().eval`, `compileModule`), the generated CPU code (`compileModuleJs`) and the debugger, `vs[i] = 5.` with `i = 2` on a storage array of 2 made the host's array longer, and `vs[i].x = 5.`, `items[i].list[0] += 1.` and `bump(items[i])` threw a `TypeError`. The three engines now drop each such write, atomic updates included. A fixed-size binding takes its bound from its type when the host binds a longer list. A path through an element that is not there reads the last element, as decision D4 of change 0042 says. The generated code tests an index only where a loop or a type does not already keep it in range. The WGSL and the GLSL do not change. The entry of #2468 says that an array with no size keeps the plain write; that no longer holds.
- **A read at an index out of range gives a value of its type on the CPU** (#2485; Rule 1.3; decision D4 of change 0042). On the CPU oracle, the generated CPU code and the debugger, such a read gave `undefined`, or an empty list for a matrix column, and the value spread: `vec2(v[i], x)` with `i = 3` on a `vec2` returned `[undefined, 5]`. The three engines now read the last element. The index counts as an unsigned number, so `-1` reads the last element too, and an array with no element reads the zero value of its element type. WGSL permits each of these values; a GPU may give another one that it permits. The generated code tests no index that a loop, a mask, a remainder or a type keeps in range. A bug that such a read hid behind `NaN` no longer shows on the CPU (change 0042 records that cost). The WGSL and the GLSL do not change. No bundle budget changes.
- **A `Buffer` or a texture of one GPU device given to a draw or an entry of another is refused,
  where it drew nothing** (#1267, Rule 11.8, Rule 12.5). A `Buffer` of `device.array()` bound in a
  `draw()` or a `dispatch()` of a runtime on another GPU device (a `Device` opened before `runtime()`,
  or a `Device` that `createDevice({ runtime })` did not make) throws a `TypeError` that names the
  binding, the `Device` and the remedy. A texture of `rt.texture()` given to an entry of the call
  layer that runs on another device throws one too. A `Device` made with `createDevice({ runtime })`
  and the call layer of `configure({ runtime })` still take them. The batched kernel path, the entry
  calls and a `Texture` bound in a runtime's draw refuse a texture of another device in the same way.
  The bundle budgets rise to the measured numbers (OD-18), in gzip bytes, from the numbers of `main`
  at 7913c1ea: `typeshade/runtime` `bytes` 217121 to 217656, `split.initial` 69917 to 70430 and
  `split.total` 219840 to 220353; `typeshade/fuse` `bytes` 131795 to 132038, `split.initial` 17981 to
  18173 and `split.total` 132341 to 132535; `typeshade/algorithms` `bytes` 72795 to 73061,
  `split.initial` 70267 to 70476 and `split.total` 72006 to 72215; `typeshade/random` `bytes` 54007
  to 54258, `split.initial` 53139 to 53336 and `split.total` 53550 to 53747; and the eager slack of
  `scripts/bundle-boundary/eager-runtime.ts` from 6685 to 6703 bytes.

- **A WebGL2 draw reads every resident `Buffer` as the host held it when `draw()` recorded** (bug fix,
  OD-15 and OD-11; H1, V1 of the I1 record of change 0185). A host `set()` of a resident `Buffer`
  between `draw()` and `submit()` was seen by the WebGL2 draw, and not by WebGPU or the CPU tier. It
  holds for the indirect record, the vertices, the indices and the storage and uniform bindings. The
  three tiers now agree for a `Buffer` that the host alone writes. A `Buffer` that a call of the
  frame writes before the draw, and a `set()` that waits behind queued calls, are still read when
  the pass runs. WebGL2 and WebGPU share one device buffer per `Buffer`, so two draws with a `set()`
  between their `draw()` calls both show the later copy; a resize between them no longer binds a
  deleted buffer. The counts of an indirect record are checked against the buffer that the pass binds. Surface §69 and Rule 11.11 say so. Bundle budgets
  set to the measured size (OD-18, ceilings hold, reference `4fba116`): `typeshade/runtime` bytes
  215934 to 216432 (+498, ceiling 221482), split initial 77527 to 77563 (+36, ceiling 79117), split
  total 217566 to 218102 (+536, ceiling 223122), measured on `main` `a5503d3` and on this change.

- **A kernel loop that multiplies by a matrix no longer folds it component by component** (#2673, Rule 8.22). `for (const x of xs) { v *= m(x); }` on an outer `v`, and `v = v * m`, `v = m * v` and `a = a * m` the same way, were proven as a `*` reduction and gave a wrong value on the CPU and on WebGPU (`[60, 2]` for `[58, 2]`). A matrix product depends on its order, so the loop now runs on the CPU in the order of the iterations, with a TS8070 warning that says so. An outer matrix multiplied by a number, `a = a * x` or `a = x * a`, gave `NaN`; it runs on the CPU too, with a warning of its own.
- **`v *= m` with a vector and a square matrix compiles** (#2673, Rule 7.1). `a *= m` with `a: vec2f` and `m: mat2x2f`, and `q.xz *= m`, were `TS8003`, `Types must match.`, while `a = a * m` compiled. It means `v = v * m`, never `m * v`. A matrix times a matrix follows the same rule, so `a *= m` with `a: mat2x3f` and `m: mat2x2f` compiles, and so does `a *= x` with a matrix and an `f32`, which was `TS8003` too. A matrix whose product has not the target's type stays refused, with a sentence that names the matrix `*=` takes. The CPU oracle, the CPU codegen and the debug stepper computed `m *= n` on two matrices component by component; they now compute the matrix product, as WGSL and GLSL ES 3.00 do. The editor no longer reports TS2363 for `v *= c ? m : n`. `compile().determinism` counts a compound assignment as its written-out form, so `v *= m` and `s /= x` are listed.
- **A vertex shader that reads `instance_index` has a WebGL2 program again** (bug fix, change 0188 step D3). The manifest check of the WebGL2 stage refused each program whose GLSL declares `typeshade_first_instance`, so the manifest held no WebGL2 program for such a vertex entry. The check now skips that one name, which the RHI sets before each draw. Bundle budget set to the measured size (OD-18, ceiling holds): `typeshade/emit` bytes, split initial and split total 132805 to 132812 (ceiling 136636).

- The GLSL vertex text of a module with a fragment entry and no vertex entry no longer holds the helpers of the fragment stage, among them a helper that holds `discard` (Rule 7.7). `typeshade/emit` grows from 132634 to 132650 bytes gzipped (`bytes`, `split.initial`, `split.total`; +16).

- **A parameter of the tail of a kernel no longer takes the name of an authored name** (bug fix, Rule 3.2; closes #2228).
  Before, `lowerKernel` named the folded values that the CPU tail takes `_t<j>_<var>` and `_t<j>_push_<arr>`. A
  scalar parameter or a local of that spelling gave two names to one tail parameter, and the tail read the folded
  value for both. `f(xs, _t0_s)` that returns `s + f32(_t0_s)` gave 12 on the lowered plan and 106 on the CPU tier
  (xs = [1, 2, 3], `_t0_s` = 100); `list.length + _t0_push_list` gave 4 and 102 (xs = [1, -1, 3]). A folded value
  now takes the first free spelling `<name>`, `<name>_1`, `<name>_2` that no parameter, local, module name or entry
  field of the function has, and the plan gives 106 and 102. A `Set` or `Map` parameter of that spelling is
  covered too: a tail that gave 6000 for the sum 6 and the Set `{5, 6}` plus the adds of [1, 2, 3] now gives 6005
  (`src/core/passes/kernel-lower/collections.ts`). The host passes the folded values by position, so no
  host-facing name changes. A program without these names emits the same plan (`src/core/passes/kernel-lower/folded-names.ts`,
  `src/compiler/ts/kernel-tail-names.test.ts`).
- **A kernel local no longer takes a name the kernel lowering adds** (bug fix, Rule 3.2; closes #2139). Before,
  a host-kernel local or loop counter named `_k`, `_kc`, `_live`, `_gid`, `_nwg` or `_wid`, before the loop or
  in it, collided with the name of the same spelling in the `@compute` entry. The module failed validation
  (`SD0112`), so the kernel lost the WebGPU tier ("its WGSL did not emit: SD0020") and the WebGL2 tier. A local
  `_out` that the loop assigns made the WebGL2 portable tier count a second write and drop that tier. A local or
  counter named `_p` or `_c` in a loop that pushes onto an array, or adds to a `Set`, took the name of the
  store entry's cursor or the count function's counter (`SD0112`, no WebGPU tier). Only the CPU tier ran. Now
  `respelledKernel` (`src/core/passes/kernel-lower-ir/respell-locals.ts`) gives such a local the next free
  spelling `<name>_<n>` in the lowering's own copy of the function and of its proof, at the start of
  `lowerKernel` and `lowerKernelGl`. The authored IR is not changed, so the CPU oracle, the diagnostics and the
  debugger keep the name the author wrote: a pause shows `_k` and a watch of `_k` evaluates. A refusal of the
  lowering quotes the authored name. Each tier keeps its place. A program without these names emits the same
  shaders as before. A scalar kernel parameter named `_start` still has no WebGL2 tier: the parameter and the
  loop's own start uniform share the name the host binds. Bundle (OD-18): four budgets rise to the measured sizes. `typeshade/runtime`: `bytes` 198732 to 198735 and `split.total` 200794 to 200795. `typeshade/emit`: `bytes`, `split.initial` and `split.total` 132353 to 132378. `typeshade/fuse`: `bytes` 129377 to 129396. Each is under its ceiling (`scripts/bundle-ceiling.json`).
- **A helper that the compiler adds is not hidden by an author name** (bug fix, Rule 3.2; closes #2141).
  Before, `_smoothstep_f32`, `_smoothstep_vec2` (`smoothstep-helper.ts`) and `_mod_f32` (`wgsl-mod.ts`) took
  a name that no module name had, but a local, a helper parameter, an entry parameter or an entry field of
  that spelling hid the helper where it was called. WebGL2 and Tint refused the shader (`let _mod_f32 = 0.25;`
  beside `mod(sin(st[0]), 0.5)`: `cannot use 'var _mod_f32' as call target`). A module constant, module
  variable, helper function, struct or uniform binding named `_phLoad`, `_phStore`, `_phx_pc`, `_phx_run`,
  `_phx_wg`, `_phx_ln`, `_phx_ctl` or `_phx_t0` beside a `@compute` entry made ANGLE refuse the WebGL2 pass
  program (`redefinition`, `l-value required`). Now `namesInModule` of `src/core/passes/fresh-names.ts` lists
  the names of every function of the module, and the two helpers take the first name past it (`_mod_f32_1`;
  `_smoothstep_f32_`, then `_smoothstep_f32_1`, never a name with two underscores). A name that the pass
  program fixes cannot move, so `clearEmulationNames` (`src/core/passes/gl-compute/emulation-names.ts`) gives
  an authored module name that begins `_ph` or `_Ph` a fresh GLSL spelling (`ts_phx_wg_`) before the split,
  and a call by name with no `declRef` to such a helper follows it. A uniform, texture, sampler or storage-texture binding takes the spelling too,
  and the `uniforms`, `textures`, `storageTextures` and `roots` records of the pass program keep its authored
  `name`, and the `uniforms` record gives the new `block`. The size uniform of a storage texture takes a key
  that no authored uniform or storage buffer has (`_phx_size0_` beside an authored `_phx_size0`), so the host gives each its own
  value. WGSL, the
  CPU oracle, the diagnostics and the debugger keep the authored name. A program with none of these names
  emits the same bytes. Not covered: an override named like a name of the emulation (`_phx_pc`), which the
  host sets by that name, so the pass program of that module still fails to compile. A cost: a module with a
  `raw` statement and an authored name that begins `_ph` now throws `raw text cannot be rewritten` in
  `buildGlCompute`, where it built before; only the IR API reaches it, since `raw` is not a `"use typeshade"`
  form. Rule 3.2 and surface section 62 say which helper moves and which author name moves. Bundle (OD-18): the budget of `typeshade/emit` rises in `bytes`, `split.initial` and `split.total` from 131845 to 132353 bytes (gzip), and `bytes` of `typeshade/runtime` from 198717 to 198732, the measured sizes. Each is under its ceiling (133016 and 202065, `scripts/bundle-ceiling.json`).
- **A return-into pointer no longer takes an authored name** (bug fix, Rule 3.2; closes #2148). Before,
  `src/core/backends/wgsl-return-into.ts` named the pointer parameter of each `_into` copy `_dst` and
  checked only the parameters of the callee. A module constant `_dst` that the callee returned was hidden
  by it: the WGSL read `(*_dst) = (*_dst);`, and WebGPU drew 0,0,0,0 where the CPU oracle and WebGL2 drew
  64,128,64,128. A module function `_dst` called in the callee made Tint refuse the shader. Now the
  pointer is `_dst` only when `namesVisibleIn` of `src/core/passes/fresh-names.ts` does not list it for the
  callee, and otherwise `freshTemp` gives the next free `_dst` name. A program with no authored `_dst`
  emits the same bytes. The `_st` and `_out` names of other passes are not covered, tracked apart.
  The call of the allocator adds bytes, so five budgets rise to the measured numbers (OD-18; before on
  `main` at `cb6783bb1`, after): `typeshade/runtime` `bytes` 198716, 198717; `typeshade/emit` `bytes`,
  `split.initial` and `split.total` 131843, 131845; `typeshade/fuse` `split.total` 129660, 129684. Each is
  under its ceiling.
- **An optimizer temporary no longer takes an authored name** (bug fix, Rule 3.2; closes #2140). Before, the
  passes that bind a repeated value seeded their counter past the locals of the function only. A temporary
  `_cse0` (GLSL), `_lc0` (WGSL), `_licm0` or `_gv0` took the name of an authored parameter, entry parameter,
  vertex input, uniform, module constant or module variable of that spelling. A kernel scalar parameter of
  such a name was a host uniform on WebGL2, and a temporary hid it. WebGL2 drew 191 for an entry parameter
  `_cse0`, and WebGPU drew 191 for a module constant `_lc0`, where the CPU oracle and the right value are 159. The CPU oracle never had the bug, so the tests read the emitted names. A helper parameter of such a
  name made ANGLE or Tint refuse the shader. Now `namesVisibleIn` and `freshTemp` of
  `src/core/passes/fresh-names.ts` give each temporary a name that no name visible in its function has.
  `inline-small` and `inline-linear` keep their own index and skip each index of their family that a
  name uses. `unroll` and `loop-load-reuse` give `tryUnroll` the names that `namesVisibleIn` lists as its
  reserved set (#2149), so a copy also skips the name of an entry field. `scalarize-locals` keeps the set
  that it builds itself. A program with no authored name of these families emits the same bytes. An authored
  name equal to a temporary (`_cse0`, `_lc0`, `_licm0`, `_gv0`, `_load0`) moves that temporary to the next
  index. An authored name equal to an unroll copy (`_u0_t` beside a loop local `t`) moves the copies of that
  loop, and an authored name with the prefix of an inline copy (`_i0`) moves the inline index. The
  programs of `_dh`, `_inlN_`, `_av`, `_pl` and `_mr_` have no test: no source program fires them, so
  pass tests hold them. Not covered, and tracked apart: `_st`,
  `_dst` (#2148), the `_spec` and `_flow` entry fields, `_k` and `_gid` (#2139), helper names (#2141).
  The allocator and its readers add bytes to three bundles, so seven budgets rise to the measured numbers
  (OD-18; before on `main` at `34148fdaa`, after): `typeshade/runtime` `bytes` 198511, 198716 and
  `split.total` 200672, 200794; `typeshade/emit` `bytes`, `split.initial` and `split.total` 131715, 131843;
  `typeshade/fuse` `bytes` 129179, 129377 and `split.total` 129519, 129660. Each is under its ceiling.
- **A module name `_dispatch` no longer makes a host kernel write nothing on WebGL2** (bug fix, Rule 3.2;
  closes #2138). Before, `const _dispatch: f32 = 3.;` or a helper or a struct of that name took the GLSL
  spelling of the writer's own uniform, so the program declared `uniform uvec4 _dispatch_;` and the host set
  `_dispatch`. The uniform stayed 0, every fragment was discarded, and the call reported nothing. Now the
  authored name is `_dispatch_` on GLSL and the uniform the host sets keeps `_dispatch`. WGSL, the CPU
  oracle, the diagnostics and the debugger keep `_dispatch`. A program with no such name emits the same bytes.
  The host names and their check add bytes to three bundles, so eight budgets rise to the measured numbers
  (OD-18; before on `main` at `180ff2b60`, after): `typeshade/runtime` `bytes` 198464, 198511,
  `split.initial` 64910, 64912 and `split.total` 200580, 200672; `typeshade/emit` `bytes`, `split.initial`
  and `split.total` 131647, 131715; `typeshade/fuse` `bytes` 129109, 129179 and `split.total` 129468, 129519. Each is under its ceiling.

- **A name of the integer and bit helpers is not hidden by an author name** (bug fix, Rule 3.2;
  closes #2134). Before, a local, a helper parameter, a module `const`, an entry parameter or an entry
  struct field named `_idiv`, `_irem`, `_udiv`, `_urem`, `_popcnt`, `_brev`, `_msb`, `_lsb`, `_clz`, `_ctz`,
  `_xbits`, `_ibits` or `_idot`, in a program that calls that helper, failed on WebGL2 (ANGLE:
  `function name expected` or `redefinition`). WebGPU drew the right value. Now each takes a fresh GLSL
  spelling (`_idiv_`). `GLSL_WRITER_DECLARED` of `src/core/glsl-writer-names.ts` lists these names, and
  `glsl-int.ts`, `glsl-bits.ts` and `GLSL_WRITER_GLOBALS` read it. WGSL, the CPU oracle, the diagnostics and
  the debugger keep the authored name. The list and its readers add bytes to three bundles, so seven budgets
  rise to the measured numbers (OD-18; before on `main` at `f84784145`, after): `typeshade/runtime` `bytes`
  198355, 198464 and `split.total` 200479, 200580; `typeshade/emit` `bytes`, `split.initial` and
  `split.total` 131596, 131647; `typeshade/fuse` `bytes` 128994, 129109 and `split.total` 129387, 129468.
  Each is under its ceiling.
- The GLSL backend no longer copies a whole uniform or storage array into a local before a loop that only indexes it (#2215). Loop-invariant code motion now leaves a whole-aggregate read whose root is a binding in place, so `u.edges[i]` reads the block in GLSL as it does in WGSL. A whole-aggregate read of a parameter or a local is hoisted as before. Bundle: `typeshade/emit` `bytes`, `split.initial` and `split.total` rise from 131492 to 131596 bytes (gzip), `typeshade/fuse` `bytes` from 128877 to 128994 and `split.total` from 129288 to 129387, `typeshade/runtime` `bytes` from 198281 to 198355 and `split.total` from 200368 to 200479, each the measured number and under its ceiling (`scripts/bundle-ceiling.json`).

- **A named integer constant and an enum member take the `u32` of the operand beside them** (#2669; OD-7, Rule 5.1). With `w: u32`, `const S = (1 << 7) - 1; w & S`, `w & Flag.Lit`, `w & (Flag.Lit | Flag.Shadow)` and `max(w, Flag.Shadow)` were refused with TS8003 or TS8036 "u32 and i32", while the inline `w & ((1 << 7) - 1)` compiled. An enum member, and an unannotated `const` or a static field that no code writes that a bit or shift operator makes an `i32`, is now read as its value beside a `u32`, as a `u32` vector's element kind and where a `u32` is declared: `w & 127u`. The step of a `for` loop whose counter is written `u32` takes such a constant and an inline bit tree too: `for (let i: u32 = 0; i < w; i += 1 << 2)`. A negative value (`1 << 31`, `~0`), an annotated constant, a variable of the enum's type and an `f32` beside such a constant stay refused, and no program that compiled is meant to change its type, value or text (none of 78732 generated programs did, over the operators, places, class forms, builtin arguments, zero divisors and literals past an `i32`, against `6cc14c4e` and again on TypeScript 7.1 against `b54d73fa`). A quotient of such constants where a `u32` is declared has the value of its `i32` twin, 0 for a divisor constant that is 0. No bundle budget changes.
- **Unrolled copies of the loop locals `t` and `_t` no longer share one name** (#2149, Rule 3.2). The copy name stripped one leading underscore, so `t` and `_t` both became `_u0_t`, and WebGL2 and WebGPU drew 51 where the CPU oracle drew 46. Each copy local now takes a distinct stem, with no leading or trailing underscore. A copy name also skips every name that the function can see: its parameters, its locals and the names of the module (consts, structs, bindings, functions, vars, externs, overrides). Before: a parameter `_u0_t` or a module const `_u0_t` gave `let _u0_t = a; r += (_u0_t + _u0_t);`, and the GPU read the copy (15 where the CPU oracle gives 19; WGSL read 35 where it gives 219). After: the copies are `_u1_t` and `_u2_t`. Bundle budgets set to the measured size (OD-18): `typeshade/runtime` bytes 198072 to 198279, split total 200145 to 200368; `typeshade/emit` bytes, split initial and split total 131271 to 131456; `typeshade/fuse` bytes 128678 to 128869, split total 129050 to 129278.

- **A Node build script that imports `compile()` and `reflect()` from their source files type-checks with no DOM lib** (#2199, `Change: none`, bug fix). `src/core/device-info.ts` read a WebGL2 context as `WebGL2RenderingContext`, the one DOM name in the compiler's import graph. It now reads the four members it uses through a structural interface. No export changes. `src/node-consumer-policy.test.ts` type-checks `src/compiler/ts/compile.ts` and `src/core/reflect.ts` with `strict`, `lib: ["ESNext"]` and `types: ["node"]`. The `.` entry still reaches the WebGL2 runtime, because it exports `createDevice`; proposal 0179 (#2204) drafts a compiler-only entry. Eight type-only imports also carry `type` now, for a consumer with `verbatimModuleSyntax`. Bundle budgets set to the measured size (OD-18, ceilings unchanged): the minifier gives other short names, at the same raw size. `typeshade/runtime` split initial 64906 to 64910 (+4), split total 200093 to 200097 (+4); `typeshade/fuse` split total 128967 to 128969 (+2).
- **Two `uniform<P>` bindings of one struct compile for WebGL2, and `reflect()` names the GLSL
  block of each uniform binding** (change 0178, #2198). The GLSL ES 3.00 emit of a module-owned
  `uniform<P>` binding declares `struct P` once and one nameless std140 block for each binding,
  named `<binding>_block_`, so the body still reads `a.k`. `BindEntry` and the manifest's
  `resource` gain `glslBlock`, the name a WebGL2 host passes to `getUniformBlockIndex`, and the
  members are `<binding>.<field>`. `structName` is no longer that name. The draw's `blocks` map
  follows. A host-owned `std140-block` binding keeps its text. Before:
  `layout(std140) uniform P { vec4 k; } a;` twice, which WebGL2 refuses. After:
  `struct P { vec4 k; }; layout(std140) uniform a_block_ { P a; };`. Bundle budgets set to the
  measured size (OD-18): `typeshade/runtime` bytes 197921 to 198072, split total 200097 to
  200145; `typeshade/emit` 130326 to 131271 (initial, total and bytes); `typeshade/fuse` bytes
  128597 to 128678, split total 128969 to 129050.
- **A WebGL2 kernel program is compiled once for each context** (change 0174, milestone 2). The
  program cache of `src/core/host-kernel-gl.ts` was keyed by the loop alone, so a second context
  reused a program made on the first and WebGL2 refused it. It is keyed by context and loop.

- **`rt.sampler()` and `rt.texture()` refuse a key they do not take** (bug fix, OD-13; `Change: none`). Before,
  `rt.sampler({ addressMode: 'repeat' })` was taken and the key was dropped with no word: the option is `address`, and
  the sampler clamped. `RenderState` refused an unknown key and the sampler did not. Now both tiers throw
  `TypeError: rt.sampler() sets addressMode, which SamplerOptions does not take; SamplerOptions takes the keys filter, address and compare.`,
  and `rt.texture({ size, format, usage })` throws the same sentence for `usage` (`TextureOptions`). The TypeScript
  type of `rt.sampler()` refuses the key in an object literal at compile time, where `SamplerOptions | object` took it.
  A host's own `GPUSampler` or `WebGLSampler` is still taken. Two tests passed `minFilter` and `magFilter`, which were
  dropped, so their two samplers were one; they now pass `filter`. Bytes (gzip, `bun scripts/bundle-boundary.ts`): `typeshade/runtime` +183, split initial +131,
  split total +138. Budgets of `typeshade/runtime` set to the measured numbers: bytes 187174 to 187357, `split.initial` 54004 to 54135,
  `split.total` 188982 to 189120. The ceilings are baked again on the head (`scripts/bundle-ceiling.json`, reference
  `5e5b12ec402ae2b608c6cfefb7925eeaac35ed3a`, 2026-12-08; ceiling before to after): `typeshade/runtime` bytes 188665 to 192977,
  `split.initial` 54010 to 55759, `split.total` 190230 to 194793; `typeshade/emit` 130835 to 133016 (each of the three);
  `typeshade/fuse` bytes 129785 to 131456, `split.initial` 18300 to 18374, `split.total` 130250 to 131814;
  `typeshade/algorithms` bytes 73989 to 71234, `split.initial` and `split.total` 72904 to 70343; `typeshade/random` bytes
  54849 to 52166, `split.initial` and `split.total` 53819 to 51101. A budget above its new ceiling is set to the ceiling:
  `typeshade/algorithms` bytes 71973 to 71234, `split.initial` and `split.total` 70872 to 70343; `typeshade/random` bytes
  53395 to 52166, `split.initial` and `split.total` 52359 to 51101. The owner's words of 2026-12-08 are the authority for
  editing the ceiling in this pull request, a departure from CLAUDE.md ("a pull request never edits
  `scripts/bundle-ceiling.json`"): "이번에는 여유를 무조건 올리면서 진행해줘요 어차피 한번은 해야하는 작업이고 저번처럼
  여유없다고 이상하게 구현하면 오히려 복잡해져요", then "추천대로", then "#2153에서 번들 예산과 천장을 다시 구우세요".

- **The editor reports a binding that two modules declare, and a relative file name reads its imports** (bug fix,
  Rule 12.7, Rule 3.9; `Change: none`). Before, with `export declare const V: uniform<View>` in module A and
  `declare const V: uniform<View>` in the module B that imports A, `compile()` reported `TS8023` and the editor
  reported nothing, because the diagnostic was located in A and the editor lists the diagnostics located in the open
  file. Now `TS8023` is located at the declaration in the entry file when the entry is one of the two declarers
  (a binding, an override, an entry point), so both halves report one diagnostic with one text. Also, a file named
  relative to the working directory (`sub/b.shade.ts`) imported `./a.shade.js` through the editor as TypeScript 2307,
  because the host asked `readDocument` for `/sub/a.shade.ts`. Now it asks for `sub/a.shade.ts`, as `compile()` does.
  An absolute file name reads absolute names, as before; closing a relative document makes the host read absolute names again. Open: two modules that the entry imports and that clash with
  each other are still located in the later one, and the editor of the entry does not show them.

- **An entry parameter named like a name the GLSL writer declares takes a fresh GLSL spelling in `main()`**
  (bug fix, Rule 3.2; closes #2132). Before, a vertex parameter `_sfetch: location<0, f32>`, a builtin-typed
  parameter of that name, or a parameter of that name that a helper `v_impl` or `f_impl` took, hid the helper
  `_sfetch(...)` in the stage that reads `storage`. ANGLE refused the shader with a "function name expected"
  error. The parameter now joins the GLSL `members` table, as one named like a built-in function does, so
  the attribute reads `a0_sfetch_` and the copy `_sfetch_`. WGSL, the manifest, the CPU oracle and the
  diagnostics keep the authored name. A program without such a parameter emits the same bytes. Rule 3.2
  and surface §62 now state the entry parameter and the entry struct field in two sentences: a vertex
  input struct field of such a name keeps its spelling, since its attribute `a0_sfetch` hides nothing.
  The predicate adds bytes to three bundles, so budgets rise to the measured numbers (OD-18; on `main` at
  `964f110`, before to after): `typeshade/runtime` `bytes` 198279 to 198281; `typeshade/emit` `bytes`,
  `split.initial` and `split.total` 131456 to 131469; `typeshade/fuse` `bytes` 128869 to 128877 and
  `split.total` 129278 to 129288. Each is under its ceiling (202065, 133016, 131783, 132047).

- **A function that ends in a loop that never exits needs no `return` after it** (bug fix, OD-13, Rule 12.6, left by
  #2124). Before, `export function f(x: f32): f32 { while (true) { return x; } }` and `for (;;) { return x; }` were
  refused in both halves with `TS8021`, whose sentence says the body holds a loop that never exits and asks for a `return` after it,
  because Tint refuses the emitted `for (…; true; …)` at the end of a
  function with "missing return at end of function". Now both halves take the program, and the lowering ends the function
  with a `return` of the zero value of the result, as it does after a `discard`. The emit of a loop is unchanged. A
  loop with a `break` that leaves it still needs a `return` after it, with the `TS8021` fall-through sentence. The
  refusal sentence goes away on OD-13 (the program has one meaning) and Rule 12.6 (the refusal stood in for a Tint
  error). Measured 2026-12-08 in Chromium: Tint takes the emit of 16 programs, among them a `return` or a `break` under
  a constant-false `if`. WebGL2 takes the six programs whose loop has an exit, and says "Infinite loop detected" for
  the nine whose loop a constant leaves with no exit, as it did on `main` for the four of them that a `return`
  follows.

- **Three budgets of `scripts/bundle-budget.json` rise for the closing return after a loop** (`Change: none, Rule 12.6`, OD-18). The `for` case of the return analysis adds code to three bundles. Before on `main` at `cd49ca9a`, after (all under the ceilings of `scripts/bundle-ceiling.json`): `typeshade/runtime` `bytes` 187108, 187174 and split total 188893, 188982 (ceilings 188665 and 190230); `typeshade/emit` `bytes`, split initial and split total 129072, 129142 (ceiling 130835); `typeshade/fuse` `bytes` 127568, 127628 and split total 127881, 127975 (ceilings 129785 and 130250). `typeshade/runtime` split initial 54001, 54000. No ceiling changes.

- **A field that a derived type declares again without `readonly` is writable** (bug fix, Rule 12.4, OD-13). Before,
  `interface B { readonly r: f32 }` with `interface S extends B { r: f32 }` and a write to `t.r` was refused with `TS8005`,
  and so was the same shape with classes on `main`, where TypeScript takes both. Now the struct table drops the base's
  readonly mark for a field the derived type declares without `readonly`, as it already did for a restricted field. A
  derived type that keeps `readonly`, and a base field it does not declare again, stay refused.

- **The default of a local function that reads a local is checked against its parameter's type** (bug fix, Rule 12.4,
  OD-13, left by #2115 and #2124). Before, `const n: i32 = 1; const f = (a: f32 = n): f32 => a; return f(3.);`
  compiled in both halves, because the compiler reads such a default only where a call omits the argument, and no call
  did. A module-level function and a local function whose default reads a module constant gave `TS8003` for the same
  mismatch. Now the compiler lowers the default inside the local function, where `n` is visible, and gives `TS8003`,
  `The default for "a" is i32, and the parameter is f32.`, at the default, in both halves. A call that omits the
  argument still gets the `TS8099` "not supported yet" sentence beside it. A default of the right type is unchanged.

- **The editor takes a list of vector operations passed to an optional array parameter** (bug fix, Rule 12.7, left
  by #2123). Before, `function h(a?: array<vec3, 2>): vec3 { … }` with `const w = h([v * 2., q]);` compiled while the
  editor said `TS2322` ("Type 'number' is not assignable to type 'vec3'") on `v * 2.`, because TypeScript reports an
  optional parameter at the element and #2123 read a report at the whole argument. Now the editor drops the report on an
  element of a list argument whose own shape is the shape of its slot. A wrong sibling keeps its own sentence:
  `h([v * 2., 1.])` gives one `TS8003` for element 1, and `h([v * 2.])` gives one `TS8019`, where each had a
  `TS2322` beside it.

- **`Math.fround(x)` is `f32(x)`** (Rule 9.4). The compiler gave the call the type of `x`, and `compile()` and the editor's hover both showed that type, while the documentation of the member said `f32`. For an `f64`, `i32` or `u32` argument the emit held an `f32` where the program's type said another one, and the CPU tier did not round an `f64`: `x - f64(Math.fround(x))` was 0. The result is now an `f32`. A `bool` argument is refused (`TS8003`, `Math.fround takes a number.`), as the editor already refused it, and the arity sentence names `Math.fround` instead of `Math.f32`. An argument with two readings (`Math.fround(3000000000 | 0)`) is refused (`TS8003`) as `f32()` refuses it, in a sentence that names `Math.fround()`. One difference stays: a `for` counter started at `Math.fround(0)` is an `f32`, as before and as Rule 7.5 says, while one started at `f32(0)` still counts in `i32` (#1242).
- **A write to a readonly field of an interface or a type alias is refused, and so is `??=` on a readonly field** (bug fix,
  Rule 12.4, OD-13). Before, `interface S { readonly r: f32 }` with `let t = s; t.r = 3.;` (or `+=`) and
  `class S { readonly r: f32 | undefined; … }` with `t.r ??= 3.;` compiled with no word while the editor said
  `TS2540`, and `||=` or `&&=` on an interface field gave `TS8099`. Now both halves give `TS8005` naming the field, with
  no `TS2540` beside it: `Cannot assign to "t.r" — "r" is readonly, and an interface has no constructor that may assign
it.` for an interface, `… and an object type has no constructor that may assign it.` for a type alias, and the sentence of a class field for a class. A `readonly` field is still
  written where the value is created.

- **A function whose last path is `discard` is taken by the editor, and the emit returns after it** (bug fix,
  Rule 7.10, Rule 12.7, OD-13). Before, `@fragment export function fs(p: builtin<"position">): vec4 { if (p.x > 1.) { discard; } else { return vec4(1.); } }`
  compiled while the editor said `TS2366` (and `TS2355` for a body that is only `discard;`). Tint refuses the
  old emit with "missing return at end of function", because WGSL reads `discard` as a statement that falls
  through. Now the editor takes the form, and WGSL and GLSL end the function with `return` of the zero value of
  the result when every path ends in a `return` or a `discard` and one of them is a `discard`. A path that
  reaches the end with neither is still `TS8021`. The editor reads a `switch` with a `default` as the compiler does:
  every clause ends in a return, a throw or a discard.

- **A default of a local function that reads a name nothing declares is refused where it is written** (bug fix,
  OD-13, left by #2115). Before, `const f = (a: f32 = nope): f32 => a; return f(3.);` inside a function
  compiled, because the default of a local function is read where a call omits it and a name it could not find
  was taken for a local of the enclosing function, while the editor said `TS2304`. Now both halves give `TS8022`,
  `Unknown identifier "nope".` (or `TS8004` for a call), at the default. A name that the enclosing function does
  declare (a local, a later local, a local function) still waits for a call that omits the default, which is
  refused as `not supported yet`. A default that reads a declared local and an unknown name gives the sentence
  for the unknown name only. The change adds 0 bytes to each bundle.
- **A ternary over a texture, a sampler or a runtime-sized array is refused** (bug fix, Rule 12.6, Rule 12.7, OD-13,
  the ternary half of #2115). Before, `compile()` took `c ? a : b` over two textures, two samplers or two
  runtime-sized arrays, as `textureLoad(c ? a : b, …)` or `(c ? a : b)[0]`, and emitted a `var` of that type, which
  Tint refuses (`function-scope 'var' must have a constructible type`, `runtime-sized arrays cannot be used in
the <function> address space`). Now both halves refuse it with `TS8003`, `A ternary cannot take texture_2d<f32>
arms: a resource handle is not a value, and no variable can hold one. Read each resource where it is used, and
select between the results.` A struct that holds a runtime-sized array has its own sentence, as for `select`.
  A vector, a matrix, a fixed-size array and a struct still lower to an `if`. Measured on Tint (Chromium,
  SwiftShader, 2026-12-08): the three refused forms fail, and their neighbours pass. The change adds 0 bytes to
  each bundle.
- **A function that reaches the end of its body with no `return` is refused by the front end** (bug fix, Rule 12.6,
  OD-13). Before, `function f(x: f32): f32 { if (x > 0.) return 1.; }` gave `TS8015` from the backend, `Backend emit
failed: … all-paths-return (fn f): fn 'f' returns non-void but a code path falls through without return`, in
  `compile()`, and `typescript 2366` in the editor. Now both halves give `TS8021`, `Function "f" returns f32 but a
path reaches the end of its body without a "return". Return a value on every path.`, at the result type.
  A function with an optional result, a `void` function and a body that ends in a `return` or a `discard` are
  unchanged. The change adds 0 bytes to each bundle.
- **A wrong option of `location<…>` reads as one sentence in the editor** (bug fix, Rule 12.4, OD-13, closes
  OUT-D27). Before, `location<0, vec4, { invariant: 1 }>` showed the `TS8028` sentence of the compiler and, beside it,
  `TS2344`, `Type '{ invariant: 1; }' does not satisfy the constraint …`. The same held for `interpolate: "bad"`,
  `blend_src: 2` and an enum member. Now the editor shows the sentence alone, as `compile()` gives it. A
  `TS2344` stays where the compiler takes the form (a generic alias whose constraint the argument breaks).
  This reverses the line of the OUT-D27 entry below that says the `TS2344` of `location<…>` stays. The change
  adds 0 bytes to each bundle.
- **`||=` and `&&=` on a read-only target give the sentence of `=`** (bug fix, Rule 12.5, OD-13, closes
  the `||=` row of OUT-D11). Before, `t.r ||= 3.` on a `readonly` field, `frame.time ||= 3.` on a uniform
  and `t ||= true` on a `const` gave `TS8099`, `Unsupported expression statement "t.r ||= 3.;".`, which does
  not name the field. Now both halves give the sentence that `=` gives: `TS8005`, `Cannot assign to "t.r" —
"r" is readonly, so only the constructor of "S" may assign it.`, `Cannot assign to "frame" — it is a
read-only resource.` or `Cannot assign to "t" — it is declared with const.` A writable target keeps
  `TS8099`. The change adds 0 bytes to each bundle.

- **`mix` of a vector of doubles refuses a scalar as its second argument** (bug fix, Rule 5.3, Rule 12.7
  and surface section 10; finding OUT-D22 of `docs/audits/2026-12-outer-duplication.md`). Before,
  `mix(d2, f, f)` with a `vec2f64` `d2` and an `f32` `f` compiled, and the editor drew `typescript 2769`.
  Now both halves give the one `TS8036`: _mix takes arguments of one type; the first is vec2f64, this one
  f32. Splat the scalar to the vector's size as doubles: vec2f64(f64(x))._ An `f64` scalar names
  `vec2f64(x)`. `mix` of an `f32` vector with a scalar had this refusal already, and `mix(d2, d2, f)` is
  still taken. Tint accepted the WGSL that the old form emitted, so the refusal rests on the language rule
  and not on Tint. The change adds 0 bytes to each bundle.

- **The editor takes an array literal argument that holds an operation on a vector** (bug fix, Rule 12.7,
  OD-12 and OD-13; finding OUT-D8 of `docs/audits/2026-12-outer-duplication.md`). Before,
  `h([v * 2., q])` with `h(a: array<vec3, 2>)` compiled, and the editor drew `typescript 2345` on the list
  (the editor read `v * 2.` as a `number`). Now both halves take it. The same list with an element of the wrong
  size, `h([w * 2., q])` with a `vec2` `w`, is still refused by both halves with the one `TS8003`. The compiler
  is unchanged, and no diagnostic text changes. The change adds 0 bytes to each bundle.

- **A host kernel with a local named `typeshade_frag_pos` keeps the WebGL2 tier** (bug fix, Rule 3.2;
  closes #2133). Before, the WebGL2 lowering of a kernel added an entry parameter named
  `typeshade_frag_pos`. A local or a helper local of that name made `k_gl0` declare it twice
  (SD0020 / SD0112 `no-shadowed-local`), so the kernel lost the WebGL2 tier; the other tiers ran it. Now
  the entry parameter takes a fresh GLSL spelling (`typeshade_frag_pos0`) when the module declares that
  name, and the local becomes `typeshade_frag_pos_`. WGSL, the CPU oracle, the diagnostics and the
  debugger keep the authored name. Measured on 22 names (the `GLSL_WRITER_GLOBALS` and the names the
  kernel lowering adds), as a kernel local, a kernel helper local and a kernel helper parameter, with
  `fuse` off and on: only `typeshade_frag_pos` lost the WebGL2 tier, and the values on WebGL2 and WebGPU equal
  the CPU oracle. No name, diagnostic or export is added. A program with no such name emits the same
  bytes. The change adds bytes to one bundle, so three budgets rise to the measured number (OD-18; on `main` at
  `a7264c0`, before to after): `typeshade/emit` `bytes`, `split.initial` and `split.total` 131469 to 131492, under
  the ceiling 133016.
- **A local named like a name the GLSL writer declares takes a fresh GLSL spelling** (bug fix, Rule 3.2;
  closes #2129). Before, `let _sfetch = 0.25;` in a vertex or fragment entry, or a local or a parameter of
  that name in a helper that stays a function, hid the helper `_sfetch(...)` that the writer declares for a
  `storage` read. ANGLE refused the shader (`'_sfetch' : function name expected`), and `compile()` and the
  editor said nothing. The same held for `_sfetchU`, `_sfetchI`, `_f2u` and `_f2i`. Now such a local or
  parameter is `_sfetch_` on GLSL, and WGSL, the CPU oracle, the diagnostics and the debugger keep
  `_sfetch`. A program with no such local emits the same bytes. The change adds 9 bytes to `typeshade/emit`:
  `bytes`, `split.initial` and `split.total` of `scripts/bundle-budget.json` rise from 129033 to 129042, and
  the ceiling is 130835. No other bundle changes.
- **A module `const` with a declared integer array type takes an untyped module list constant** (bug fix,
  Rule 5.1; audit finding CMP-003, sibling). Before, `const xs = [1, 2, 3]; const ys: array<u32, 3> = xs;` at
  module scope was refused with `TS8003` (_Module const "ys" is declared array<u32, 3> but its value is
  array<f32, 3>._), while the same copy into a module `let` or inside a function compiled. Now the copy
  compiles, and `xs` is `array<u32, 3>`. The change adds 0 bytes to each bundle. It closes the gap that the
  entry of CMP-003 above leaves open.
- **`b += -1` on an integer takes the literal as the integer** (bug fix, Rule 5.1, OD-12; audit finding
  CMP-005, sibling). Before, `let b = a; b += -1;` with `a: i32` was refused with `TS8003` (_cannot += i32 and
  f32_), while `b = b + -1` compiled. Now `+=`, `-=` and `*=` take a negated integer literal as the type of the
  target. A literal that the target does not hold says the range sentence (`b += -1` on a `u32`: _The value has
  to fit: -1 is outside u32, which holds 0 to 4294967295 (§13)._; `b += -2147483649` on an `i32`) in place of
  the mismatch sentence. The plain form `b = b + -2147483649` keeps its sentence: that gap stays open. The
  change adds 0 bytes to each bundle.
- **The hover and signature help of a call give the types the compiler gives** (bug fix, Rule 12.7,
  change 0201). A literal argument shows the type the call was compiled with: the lane of
  `subgroupBroadcast(1., 0)` was `sourceLaneIndex: i32` and is `u32`, and a texture layer, a mip
  level, a gather component and a `Math` argument beside a `u32` follow. Signature help showed
  `array(...values: readonly T[]): array<T, N>` where the hover showed
  `array(...values: f32[]): array<f32, 2>`; it shows the hover's line. `storage<array<f32>>(0, 1)`
  read as `array<f32, f32>` and reads as `array<f32>`. At `@compute([8])` and the other attributes
  written as a call, signature help showed TypeScript's types and shows the parameter names,
  `@compute(workgroupSize)`. `bun run check:wgsl-anchors` lists each anchor of the WGSL
  specification that the live Editor's Draft does not hold.
- **An entry struct field named like a GLSL built-in function takes a fresh GLSL spelling** (bug fix, Rule
  3.2; closes #2128). Before, a field `sqrt`, `abs`, `mix` or `texelFetch` of an entry struct emitted `in float
sqrt;` and `out float sqrt;`, as a bare entry parameter of that name was already respelled (`sqrt_`). When
  the stage called that built-in (directly, through a helper, or `texelFetch` through `textureLoad`), ANGLE
  refused the shader with _function name expected_, and `compile()` said nothing. Now the field follows the
  parameter: the vertex `out` and the fragment `in` of the slot are `sqrt_` in every module shape, since GLSL
  links a varying by name. WGSL, the manifest, the reflection and the CPU oracle keep `sqrt`. A program with
  no such field emits the same bytes. The change adds 26 bytes to `typeshade/runtime`, 7 to `typeshade/emit`
  and 24 to `typeshade/fuse`. The budgets rise from 187076 to 187102 (`typeshade/runtime`), from 188847 to
  188889 (its split total), from 129026 to 129033 (`typeshade/emit`, three numbers) and from 127541 to
  127565 (`typeshade/fuse`), and from 127830 to 127867 (its split total).
- **An entry parameter named like a name the GLSL writer declares takes a fresh GLSL spelling** (bug fix,
  Rule 3.2; closes #2121). Before, `fs(_sfetch: location<0, f32>)` in a module that reads a `storage<f32[]>`
  emitted `float _sfetch(sampler2D t, int i) {` and `in float _sfetch;`. GLSL ES 3.00 refused it as a
  redefinition, and `compile()` and the language service said nothing. Now the input is `in float _sfetch_;`
  and the vertex output of that slot is `out float _sfetch_;`. A struct field of an entry takes the same
  spelling. WGSL, the manifest, the reflection and the CPU oracle keep `_sfetch`. A program with no such
  name emits the same bytes. The change adds 16 bytes to `typeshade/runtime`, 11 to `typeshade/emit` and 15
  to `typeshade/fuse`. The budgets rise from 187060 to 187076 (`typeshade/runtime`), from 188837 to
  188847 (its split total), from 129016 to 129026 (`typeshade/emit`, three numbers) and from 127526 to
  127541 (`typeshade/fuse`).
- **A return sentence names a local function and a namespace function as the author wrote them** (bug fix,
  Rule 12.5; audit finding CMP-007). Before, `function t(a: f32): f32 { return true; }` inside `g` gave `TS8003`
  _Function "g_t" return type mismatch: declared f32, got bool._, and a function `t` of `namespace N` gave
  _Function "N_t" …_, which name the emitted symbols. Now the sentences say `"t"` and `"N.t"`, as the sentences
  of a method say `"P.m"`. The change adds 0 bytes to each bundle. It closes the gap that the entry of
  CMP-007 above leaves open.
- **The sentence of an unknown attribute lists `@workgroup_size`** (bug fix, Rule 12.5, OD-13). The
  sentence of `TS8028` listed `@vertex, @fragment, @compute, @builtin, ...` and left out `@workgroup_size`,
  which the compiler reads. It now lists `@vertex, @fragment, @compute, @workgroup_size, @builtin, @location,
@interpolate, @invariant, @blend_src`, and `@workgroup_siz` gets `Did you mean "@workgroup_size"?`. The
  change adds 0 bytes to each bundle.
- **`select` over a texture, a sampler or a runtime-sized array is refused** (bug fix, Rule 12.6, Rule 12.7,
  OD-13). Before, `compile()` took `select(a, b, c)` over two textures, two samplers or two runtime-sized
  arrays and emitted a `var` of that type, which Tint refuses (`function-scope 'var' must have a constructible
type`, `runtime-sized arrays cannot be used in the <function> address space`). Now both halves refuse it with
  `TS8003`, `select cannot take texture_2d<f32> arms: a resource handle is not a value, and no variable can
hold one. Read each resource where it is used, and select between the results.` A struct or an array that
  holds a runtime-sized array has its own sentence. A matrix, a struct and a fixed-size array still lower to an
  `if`. The editor showed `TS2769` for these forms since #2081; it now shows the sentence of the compiler alone.
  The change adds 0 bytes to each bundle.
- **The default of a parameter of a local function is filled in at the call** (bug fix, OD-13).
  Before, `function f(a: f32, b: f32 = 2.)` or `const f = (a: f32, b: f32 = 2.) => a + b` inside a
  function was read with the default dropped: `f(x)` was refused with `TS8019` (_"f" expects 2
  argument(s), got 1._), and a default of the wrong type was not checked. Now `f(x)` is `f(x, 2.0)`, as
  for a top-level function, and a default of the wrong type is refused with `TS8003`. A call with too few
  arguments says `"f" takes 1 to 2 argument(s), got 0.` A default of a local function is lowered in the module's scope (surface
  §14), so it cannot read a local of the enclosing function or another local function yet: the function
  compiles where every call passes the argument, and a call that omits it is refused once, at the default,
  with `TS8099` (_… not supported yet. Pass the argument at each call that omits "b"._). Before, such a
  default was dropped with no word, and a call that omitted it was refused as too short. A default of a
  function that captures a local lands on its own parameter (the hidden capture parameters no longer move
  it). The editor showed `TS2322` beside the
  compiler's sentence for a default of the wrong type in a local function; it shows the sentence alone
  now. The change adds 0 bytes to each bundle.
- **A module variable with a declared integer array type takes an untyped module list constant**
  (bug fix, Rule 5.1; audit finding CMP-003). Before, `const xs = [1, 2, 3];` with
  `let ys: array<u32, 3> = xs;` at module scope was refused with `TS8033` (_"ys" is declared
  array<u32, 3> but its initializer is array<f32, 3>._), while the same copy inside a function
  compiled: the read of `xs` in a module initializer did not carry the list that the declared type
  decides. Now the module copy compiles as the local one does, and `xs` is `array<u32, 3>`. The same
  copy into a module `const` is still refused with `TS8003`; that gap stays open.
- **A bare `return` in a method names the method as the author wrote it** (bug fix, Rule 12.5; audit
  finding CMP-007). Before, `class P { m(x: f32): f32 { if (x > 0) { return; } return x; } }` gave
  `TS8021` _Function "P_m" returns f32 but has a bare "return"._, which names the emitted symbol. Now
  the sentence says _Function "P.m" …_, as the other return sentences of a method do; a getter and
  a static method follow. The sentence of a plain function is unchanged. A local function and a
  function of a namespace still show their emitted names (`t_g`, `N_g`), as every return sentence
  does for them; that gap stays open.
- **A host that draws a vertex entry and a fragment entry of a module with several entries is told when a slot
  has another name** (bug fix, Rule 6.6, closes #2111). GLSL ES 3.00 links a varying by name, and WGSL
  and the CPU oracle link it by location. `compile()` reads the pair only when a module has one vertex entry and
  one fragment entry, so with two vertex entries the pair `va` and `fs` drew 191 on WebGL2 and 64 on WebGPU, with
  no diagnostic. `planOf` now reads the pair that `render()` is given, on both tiers. It runs at each `render()` call and not at
  each draw. It throws a `TypeError` before any program is built:
  `@location(0) leaves "va" as "z" and enters "fs" as "y"; GLSL ES 3.00 links a varying by name, so the two sides of a slot carry one name. Rename one of them, or draw another pair.`
  A fragment input with no vertex output at its location has its own sentence:
  `"fs" reads @location(0), which "vb" does not produce. Give it an output there, or draw another pair.`
  A builtin is not read. A slot of one name and two types is left to the backends, which refuse it. A pair that matches changes nothing, and no emit changes. A cross pair
  that WebGPU drew by location now throws on WebGPU too. WebGL2 refused it at link time before. WebGPU
  `render()` rejects and WebGL2 `render()` throws, as for their other pair errors. The runtime budget rises
  (OD-18): `bytes` 186841 to 187057, `split.initial` 53768 to 54004 and `split.total` 188600 to 188837. Each
  number stays under its ceiling in `scripts/bundle-ceiling.json`.
- **A GLSL input and an output of one name in one stage are given two names** (bug fix, Rule 3.2,
  Rule 3.4, Rule 6.6 and Rule 13.1; part of #2103). The reflected GLSL spelling of an entry output
  stays open: it needs a new public field of `EntryIoField`, so it needs a proposal.
  Before, a vertex entry `vs(x: location<0, f32>)` that returned a struct with a field
  `a_x: location<0, f32>` declared one name twice, and ANGLE refused it (`redefinition`):

  ```glsl
  layout(location = 0) in float a_x;
  out float a_x;
  ```

  The same held for a parameter `_x` beside a field `a0_x`. It held for a parameter `x` beside a
  field `x` of a struct parameter. Now `emitGlslEntry` spells the vertex inputs together
  (`glsl/entry-input-names.ts`). It checks them against the module names, the outputs and each
  other. The output keeps `a_x`, because the fragment input links to it by name:

  ```glsl
  layout(location = 0) in float a_x0;
  out float a_x;
  ```

  A second vertex input of one name takes the next free spelling (`a_x`, `a_x0`). A fresh spelling
  never takes the default spelling of another input. The host binds a vertex input by its
  `location`, so no host reads these names.

  A fragment entry with two user-defined (location) inputs of one name at two locations is refused
  once for the name (`TS8010`, Rule 6.6), and the interstage sentences of that entry are not given
  as well:
  `"x" names inputs of "fs" at locations 1 and 0: a value between stages is linked by its name, so a fragment entry has one location input of a name. Rename all but one of them.`
  WGSL takes that program. GLSL ES 3.00 would declare the name twice, which it refuses, and a
  second spelling could not link by name, so the compiler refuses the program. On `main`
  ANGLE refused it with `redefinition`. A program with two inputs of two names is taken as before.

  A bare uniform of a WebGL2 pass program whose name starts with `_` had the block type `_PhU__x`.
  ANGLE refused it, since GLSL reserves two consecutive underscores. Now the block is `ts_PhU_x`,
  or the next free spelling. The host reads it from `uniforms[].block`, as before.

  Measured with ANGLE and Tint (Chromium 1243 headless shell on SwiftShader), 3745 of 3785
  generated programs reach GLSL. The 3671 that ANGLE took before keep every byte of GLSL and WGSL. The
  73 that it refused now link. One program, the fragment form above, is now refused by the front
  end. The other names of the issue's second list reach no GLSL text with two underscores. The
  `_phx_len_` names are built from the planned spelling (`_x` is `x_` there). The `_t…_`, `_v_`
  and `_…_keys` names belong to the WGSL kernel lowering, and Tint takes a parameter `_x` there.
  A WebGL2 kernel with a reduction or a collection is refused by the tier. `typeshade/emit`
  rises from 128579 to 129016 bytes gzipped (`bytes`, `split.initial`, `split.total`), its ceiling
  is 130835. `typeshade/runtime` rises from 186798 to 186841 (`bytes`; ceiling 188665) and
  `typeshade/fuse` from 127495 to 127526 (`bytes`) and from 127785 to 127823 (`split.total`).

- **An enum member as the value of `invariant` is refused, and says why** (bug fix, Rule 6.6 and
  OD-13, pull request #2106). Before, `builtin<"position", { invariant: E.A }>` at a vertex result
  compiled with the `invariant` promise dropped and no diagnostic in either half, with
  `enum E { A, B }` in the file. Now both halves give `TS8028`:
  `invariant is written "E.A", which the compiler does not read as true or false. …`
  The same holds for a `const enum`, a member with a value and an alias of a member, at a vertex
  result, a struct field and a fragment parameter. A string enum keeps its `TS8003` beside it.
  `true`, `false` and their aliases are read as before. The same holds at a `location<…>` in `compile()`, for an imported or exported enum and for a computed or mixed enum. No code or name is added.
- **An entry parameter named like a struct of the module is respelled, so its entry can build the
  struct** (bug fix, Rule 3.2 and Rule 13.1, closes #2053). Before, `interface P { a: f32; b: f32 }`,
  `const O: P = { a: sqrt(-1.), b: 3. }` and `@fragment function fs(P: location<0, f32>)` gave
  `fn fs(@location(0) P: f32)` with `var _k_O: P = P(sqrt(_c2), 3.0);`, and Tint refused it (`cannot
use parameter 'P' as type`). A vertex parameter `P` gave `float P = a_P;` beside `P _k_O = P(...)`,
  and ANGLE refused that (`'_k_O' : syntax error`). Now the plan gives the parameter a fresh spelling
  on both targets (`P_`), as it does for a parameter named like a helper function. The WGSL parameter
  is `@location(0) P_: f32`, the GLSL fragment input stays `in float P_;` and the vertex output of the
  link stays `out float P_;`. Reflection keeps `name` `P` and says `emitted` `P_`. Every valid program whose entry parameter is named like a struct of the module
  changes that spelling, and so does each struct field of that name, whether or not the entry builds
  the struct (the plan reads the authored module, so it cannot tell); a review measured 46 of 72
  programs of a corpus built for this: on WGSL the entry
  parameter and each struct field of that name take `P_` (`fn fs(@location(0) P_: f32)`,
  `@location(0) P_: f32,` in `VO`, and `P_` in the body), for a fragment, a vertex, a compute and a
  struct-typed parameter alike; on GLSL a vertex input `a_P` is `a_P_` and its local `P` is `P_`, and a
  fragment input is `P_` as before. Every other program keeps its text. No name or diagnostic is added.
  `typeshade/runtime` rises from 186559 to 186588 bytes gzipped (`split.total` 187903 to 187912),
  `typeshade/emit` from 128419 to 128437 (`bytes`, `split.initial`, `split.total`), and `typeshade/fuse`
  from 127410 to 127433 (`split.initial` 17836 to 17837, `split.total` 127751 to 127785); each stays
  under its ceiling.
- **A kernel parameter or a module name that hides a GLSL built-in function is respelled, so the
  call of the builtin stays valid** (bug fix, Rule 3.2 and Rule 13.1, closes #2052). Before,
  `const K: f32 = sqrt(-1.)` and a kernel `addK(out: array<f32>, sqrt: array<f32>)` gave the GLSL
  `uniform sampler2D sqrt;` with `float _k_K = sqrt(_c5);`, and ANGLE refused it with
  `'sqrt' : function name expected`. Now the plan gives the name a fresh spelling on GLSL, as it
  does on WGSL: `uniform sampler2D sqrt_;` and `float _k_K = sqrt(_c5);`. `reads[].glsl` of the face
  and `emittedGlsl` of the reflection say `sqrt_`, and the runtime binds the sampler by that name.
  The same rule holds for a scalar parameter (`mix` gives the uniform `mix_`, and `uniforms[].glsl`
  of the face says so), for a storage binding, a module constant, a module variable and a struct.
  The family was measured on Tint and on ANGLE: 360 kernel programs (array, written array, scalar
  and length parameters named like a built-in function, a helper, a struct, a module constant or
  variable, a reserved word, or a name the writer makes), on the device path and the fuse path,
  with and without a lifted constant, and 96 entry-module programs. A kernel array parameter named
  like a module constant, a struct or a helper that the module keeps (`MC`, `S`) gave
  `redeclaration` on Tint and `redefinition` on ANGLE; the binding takes `MC_` now. A kernel array
  named `_sfetch`, `typeshade_frag_pos`, `_k`, `_dispatch`, `_out` or `_start`, and a scalar named
  `gl_x`, `a__b` or `texture`, were refused or hid a name of the program; the scalar of a reserved
  name no longer drops the WebGL2 face. A kernel scalar parameter `_k` was silently wrong on
  WebGL2 (the loop's own local hid the uniform) and is right now. A kernel scalar parameter named
  like a field that the call's WGSL args struct really holds (`_n` always; `_in`, `_out`, `_at<j>`
  and `_off<k>` only in a kernel that holds that field) gave WGSL that Tint refused. That call has
  no WebGPU tier now (`noWebgpu` names the parameter), and WebGL2 and the CPU tier give the
  value. A scalar named `_start` has neither GPU tier, because the loop's own start uniform
  holds the name on WebGL2 (`noWebgl2` says why); it was a wrong value there. Any other
  such name keeps both tiers. Every valid program whose
  emitted GLSL changes: a module constant, module variable, struct or non-host binding named like
  one of the 89 GLSL ES 3.00 built-in functions (`step`, `length`, `sign`, `mix`, …) takes the
  suffix (`const float step = 0.5;` gives `const float step_ = 0.5;`, `uniform sampler2D length;`
  gives `length_`), whether or not the module calls the builtin (the plan reads the authored
  module); a kernel scalar parameter of such a name takes it in the face's uniform; a non-host
  binding named like another module-scope name or like `_sfetch`, `_sfetchU`, `_sfetchI`, `_f2u`,
  `_f2i`, `_start` or `typeshade_frag_pos` takes it on both targets (only a program that Tint or
  ANGLE refused has such a pair). WGSL text is unchanged except for those pairs and for a kernel
  array named `_n`, `_start`, `_out` or `_dispatch`. No name or diagnostic is added.
  `typeshade/emit` rises from 128437 to 128579 bytes gzipped (`bytes`, `split.initial`,
  `split.total`) and `typeshade/fuse` from 127433 to 127495 (`bytes`), `typeshade/algorithms` from 71934 to 71973
  (`bytes`; `split.initial` and `split.total` 70846 to 70872) and `typeshade/random` from 53362 to
  53395 (`bytes`; `split.initial` and `split.total` 52318 to 52359); `typeshade/runtime` rises from
  186784 to 186798 (`bytes`, measured on the merge with `main` at `38a6c7571`; ceiling 188665). Each stays under its ceiling.
  The other locals of the kernel lowering (`_lo`, `_hi`, `_sg…`) are not kept apart from array
  parameters; that stays open.
- **A refused `blend_src` or `interpolate` value gives one diagnostic, and says why**
  (bug fix, Rule 12.4 and Rule 6.6, closes #2061). Before, `{ blend_src: N.Z }` (a namespace
  member) gave the `TS8014` of the namespace and the `TS8010` slot sentence of its struct, and
  `{ interpolate: N.Z }` gave it beside the sentence of `interpolate`: two diagnostics for one mistake. `blend_src: A & 0`, `blend_src: Id<0>`, `interpolate: "flat" & string`
  and `interpolate: Id<"flat">` were refused as "not read as 0 or 1" or with the sentence of an
  `interpolate` that is no string. `interpolate: ["linear", "centroid"?]` and
  `["linear", ...string[]]` gave that same sentence, and `[type: "linear", sampling?: "centroid"]`
  compiled in `compile()` while the editor refused it (`typescript 2344`); `compile()` now refuses it too. Now the namespace member gives the `TS8014`
  alone for both options, and the other forms give the not-supported-yet sentence of their option. Example:
  `{ blend_src: Id<0> }` gave `blend_src is written "Id<0>", which the compiler does not read as 0
or 1. …` and now gives `blend_src is written "Id<0>", which is not supported yet. Write the
literal 0 or 1, or an alias of one: { blend_src: 0 } or { blend_src: 1 }.` No form is newly
  read, and no code or name is added.
- **A `blend_src` or `invariant` value that is no readable value is refused, and says why** (bug fix, Rule 6.6
  and Rule 12.4, closes #2098). Before, `class P { a: location<0, vec4, { blend_src: Q.Z }>; }` where
  the file declares no namespace `Q` compiled with no `@blend_src` in the output, and the editor gave
  only `typescript 2503`. The same value in a pair of fields gave the `TS8010` slot sentence. The
  same hole was open for `N.Z` where `N` declares no `Z`, for `globalThis.X`, for a class of a namespace
  (`N.B`), and for `{ invariant: Q.Z }` on `builtin<"position">`. Now each gives one `TS8028` in both halves, in one field and in a
  pair:
  `blend_src is written "Q.Z", which the compiler does not read as 0 or 1. It reads the literal 0 or 1, or an alias of one: write { blend_src: 0 } or { blend_src: 1 }.`
  (the slot sentence is
  hidden, as for every refused value), or the `invariant` sentence for a value that is not read as
  true or false. A namespace member inside a union (`interpolate: N.Z | "flat"`, `blend_src: N.B | 0`,
  `invariant: N.Z | true`, and a type at any depth, `N.I.B`) now gives the `TS8014` alone, and `interpolate: [N.Z, string]` gives the
  `TS8014` and the sentence for `string`, as before change 0167. No form is newly read, and no code or
  name is added.
- **A GLSL fragment output no longer clashes with a fragment input of its name** (bug fix, Rule 3.2 and
  Rule 3.4, closes #2093). Before, `interface FO { v: location<0, vec4>; }` with
  `@fragment function fs(v: location<0, f32>): FO` gave `in float v;` and `out vec4 v;`, and ANGLE
  refused it (`redefinition`); a module `let v` beside them gave `v_` for both. Now the output takes a
  spelling of its own (`v_out`) when its name is the name of an input of that stage or of a name it
  declares at global scope (a module value, an emitted helper, a struct or a uniform block type). The
  new spelling avoids all of those names, and an entry function's name is not one of them, so `fs`
  stays `fs`. The temporary of a multi-exit entry no longer takes the name of an output spelled
  `_out`. Two spellings of valid programs change with it: that temporary is `_out0` when a struct, a
  parameter or a module value is named `_out`, and the helper `fs_impl` keeps its name when the other
  stage's entry is named `fs_impl`. The varying link between the vertex `out` and the fragment `in` stays by name, and the WGSL
  is unchanged. `typeshade/emit` rises from 128110 to 128215 bytes gzipped (budget `bytes`,
  `split.initial` and `split.total`; the ceiling is 130835).
- **GLSL no longer gets a name that WebGL reserves** (bug fix, Rule 3.2 and Rule 3.4, closes #2094).
  Before, ANGLE refused `let webgl_x: f32 = 2.;` (`'webgl_x' : reserved built-in name`), a vertex
  parameter `_x` (spelled `a__x`: `identifiers containing two consecutive underscores (__) are
reserved`), a fragment output field `gl`, `webgl` or `_webgl` named like its input (spelled
  `gl_out`, `webgl_out`, `_webgl_out`), an entry named `gl` (`gl_impl`), and a host-owned binding
  `_ret` beside a fragment that returns a `vec4` (`'_ret' : redefinition`). The WGSL was valid each
  time. Now one predicate, `glslCannotSpell` (`src/core/reserved-words.ts`), decides what GLSL cannot
  spell: the reserved words as before, the prefixes `gl_`, `webgl_` and `_webgl_`, and any `__`. The
  spelling plan and every fresh GLSL name use it. Example: `let webgl_x` is `float ts_webgl_x_` on
  GLSL and `webgl_x` on WGSL; `_x` is `a0_x`; the output `gl` is `ts_gl_out`; a host `_ret` keeps its
  name and the fragment output is `_ret0`. A host-owned name of that shape (`webgl_h`) is refused with
  the sentence that `gl_h` had. Spellings of programs that linked before change in these cases only: a vertex input struct field named `webgl_…` (`interface VI { webgl_x: location<0, f32> }`: `in float a_webgl_x;` becomes `in float a_ts_webgl_x_;`, since one table spells a field in both stages); an extern named like a writer temporary (`_out`: `FO _out = fs_impl(v)` becomes `FO _out0 = …`). A host-owned binding `webgl_h` or `_webgl_h` is refused now even when no entry reads it, as `gl_h` and `h__x` already were. A host `_ret` that the stage reads moves the output to `_ret0`; one the stage does not declare leaves it `_ret`. Also fixed: `interface FO { gl: location<0, vec4> }` beside a module `let gl` made `compile()` loop forever (`gl_`, `gl_1`, … were all refused); it ends now. The example goldens are unchanged. Budgets rise to the measured numbers (before on `main` at `089087661`, after): `typeshade/runtime` bytes 186454, 186559 and split total 187838, 187903; `typeshade/emit` bytes, split initial and split total 128215, 128419; `typeshade/fuse` bytes 127338, 127410, split initial 17832, 17836 and split total 127642, 127751; each is under its ceiling.
- **The declaration of `textureDimensions` for a `texture_depth_multisampled_2d` takes no `level`** (Rule 12.7). The ambient library listed the type in the depth overload that takes `level?`, so signature help showed a parameter that `compile()` and the editor refuse (`TS8019`). The type has its own declaration with the texture alone, and its own hover text. Signature help at a refused call with a `level` still shows one, from the closest other overload, as it does for `texture_multisampled_2d`.
- **Rule 6.6 and surface §53 name an options type that `extends` another** (documentation, change 0171,
  deviation 3). `interface A { interpolate: "flat" } interface B extends A {}` with
  `location<0, vec4, B>` has always given the options of the whole chain, and a derived type that
  gives one option a different value has always been refused with `TS8028`. The sentence of the rule
  did not say so. Now it does. No behaviour changes. `option-object-extends.test.ts` reads both halves.
- **A type alias of an attribute type with options is refused where no entry input or output stands**
  (bug fix, Rule 4.2 and Rule 6.6, refs #2090). With `type P = builtin<"position", { invariant: true }>`,
  `function h(): P`, `const x: P`, a local `let v: P`, `P | vec4` at an entry result and `W<P>` took
  the alias with no word, and `P | vec4` emitted `@builtin(position)`. Each now gets the `TS8028`
  that the written form gets, in `compile()` and in the editor, with one diagnostic on the alias.
  An alias with no options in those places is taken as the written form is. An alias at an entry
  parameter, an entry result and a struct field is read as before.
- **A GLSL entry input, output or field named like a module name is respelled** (bug fix, Rules 3.2
  and 3.4, closes #2025). Before, `let v: f32 = 2.;` with `@fragment export function fs(v: location<0, f32>)`
  gave a GLSL fragment shader with `float v = 2.0;` and `in float v;` at one scope, and WebGL2 refused
  it (_'v' : redefinition_). The same held for a field of an entry struct, a vertex output, a vertex input
  whose `a_` spelling is a module variable (`a_v`), a module const, binding, override, struct or helper of
  the name, and a module name `_ret` beside the fragment output. Now the GLSL plan respells the member
  in both stages of a varying (`in float v_;`, `out float v_;`), the body reads it, and a helper reads the
  module variable. The module name `_ret` is respelled. The WGSL, the CPU value and every program with no
  such name are unchanged. The budgets of `scripts/bundle-budget.json` rise to the bytes measured on this head, against `origin/main` 4c65a9201 (gzip): `typeshade/runtime`
  185897 to 186454 and split total 187303 to 187838, `typeshade/emit` 127702 to 128110 (bytes, split initial and split total),
  `typeshade/fuse` 126764 to 127338 and split total 127139 to 127642. Each is at most its ceiling.
- **A built-in or a location that one entry uses twice is refused, in both halves** (bug fix, Rules
  12.6 and 6.6; audit finding CMP-006). Before, `fs(a: builtin<"position">, b: builtin<"position">)`
  compiled with two `@builtin(position)` parameters, and `class FIn { a: location<0, f32>; }` with
  `fs(s: FIn, b: location<0, f32>)` compiled with `@location(0)` in the struct and on the parameter;
  neither half said a word, and Tint refuses both modules (_'@builtin(position)' appears multiple
  times as pipeline input_; _'@location(0)' appears multiple times_). The checks that existed saw
  two fields of one struct and two bare parameters only. Now every entry, a `@compute` entry
  included, is `TS8010` when a built-in stands twice among its inputs or twice among the fields of
  its result struct (_"fs" puts "a" and "b" both at builtin<"position">; an entry takes each
  built-in once._; two fields of one struct are one diagnostic at the struct, _Struct "VOut" puts
  "a" and "b" both at builtin<"position">; an entry takes each built-in once._), and when a field of a struct parameter shares its location with a bare parameter
  or with a field of another struct parameter (_"fs" puts "s.a" and "b" both at location<0, …>;
  each slot carries one value._). The same location on an input and on an
  output of one entry still compiles, as do two entries at one location and a dual-source pair.
- **`textureSample`, `textureSampleLevel`, `textureSampleBias` and `textureSampleGrad` refuse a
  value that is no sampler where the sampler stands, in both halves** (bug fix, Rules 12.6 and 12.7;
  audit finding OUT-D23). Before, with `tex: texture_cube<f32>`,
  `textureSampleLevel(tex, vec2(0., 0.), vec3(0., 0., 0.), 0.)` compiled with no diagnostic and the
  call went into the WGSL, which Tint refuses (_no matching call to 'textureSampleLevel(…)'_); the
  editor showed TypeScript's 2769. Now both halves give `TS8003` _textureSampleLevel reads through
  an ordinary sampler; got vec2. Write textureSampleLevel(tex, smp, coords...) with a "sampler"
  binding second._ A `sampler_comparison` in `textureSampleBias` or `textureSampleGrad` compiled
  too, and now gets the `TS8003` that `textureSample` and `textureSampleLevel` already gave
  (_filters a texel through an ordinary sampler …_). Tint takes each of the four functions with a
  `sampler` on a 2D, a cube and a 2D array texture, and their emit is unchanged.
- **The host module of a `@fragment` entry holds its GLSL record once** (bug fix, Rule 11.10; audit
  finding CMP-008). Before, the entry of a fragment export carried the members of its `gl` record a
  second time at the top (`frag`, `blocks`, `samplers`, or a stray `none` beside `noGl`), so the
  GLSL fragment text shipped twice in each host module. No reader used the stray keys: the runtime
  reads `gl.frag`, `gl.blocks` and `gl.samplers`. Now the entry holds `name`, `fn`, `params`, `out`,
  `bindings` and `gl` (or `noGl`), as a `FragmentEntry` declares.
- **A `for` counter written `1.0` or `1e1` no longer becomes a `u32` counter with no word** (bug
  fix, Rules 7.5 and 5.1; audit finding CMP-002). Before, `for (let i = 1.0; i < n; i++)` with a
  `u32` `n` compiled to `for (var i: u32 = 1u; …)` with no diagnostic in either half: the test of
  "written as an integer" read the literal's normalised text. Now it reads the written form, as the
  rest of the header does, and both halves give `TS8003` _Type mismatch: cannot compare f32 and u32
  — no implicit int/float conversion. Cast explicitly: f32(intVal) or i32(floatVal) / u32(floatVal)._
  (This entry first gave the sentence _cannot compare i32 and u32_, because the counter was still an
  `i32`; the next entry corrects it.) `1.5` keeps the same `TS8003`. `let i = 1` beside a `u32` bound
  is still a `u32` counter, and `let i = 1.0` beside an `f32` bound is still an `f32`.
- **A `for` counter written as a float is an `f32`, also beside an integer bound** (bug fix, Rule 7.5
  and OD-13). Before, `for (let i = 1.0; i < 10; i++)` emitted `for (var i: i32 = 1; (i < 10); …)`
  with no word in either half: an integer bound made the compiler read the float start as an
  integer. Now it emits `for (var i: f32 = 1.0; (i < 10.0); i = (i + 1.0))` and the editor shows
  `let i: f32`. `+1.0` and `+(1.0)` are floats too. An integer-written start (`1`, `+1`) keeps its
  `i32`. Rule 7.5 makes a counter that is not an `i32` or a `u32` an open loop, so:
  - A kernel loop with such a counter (`for (let i = 0.; i < 64; i++) { out[u32(i)] = … }`) runs on
    the CPU, and both halves warn with `TS8070`. With `let i = 0` it stays counted, on the GPU.
  - `xs[i]` (_Index must be i32 or u32._), `i & 3`, and `i + n` or `i < m` with a `u32` or `i32`
    value now refuse with `TS8003`. They compiled before, with an integer counter.
  - The remedy is an integer-written start (`let i = 0`) or an explicit conversion (`u32(i)`).
- **A list assignment that writes a `readonly` field is refused, in both halves** (bug fix, Rule
  12.7; audit finding OUT-D9). Before, with `class S { a: f32; readonly r: f32; }`,
  `[s.r] = [5.]` compiled with no diagnostic and wrote the field, while the editor showed
  TypeScript's 2540. Now both halves give the `TS8005` of `s.r = 5.`: _Cannot assign to "s.r" — "r"
  is readonly, so only the constructor of "S" may assign it._ A constructor still writes its own
  `readonly` field through a list (`[this.r] = [x]`), and a list assignment to other places keeps
  its emit.
- **`a op= literal` refuses a literal outside the target's range in the front end, in both halves**
  (bug fix, Rules 12.6 and 5.1; audit finding CMP-005). Before, `a += 4294967295` with an `i32`
  `a` gave `TS8015` (_Backend emit failed: typeshade [SD0017]: literal cannot be spelled by the
  target — i32 literal 4294967295_) from `compile()` and nothing in the editor, while
  `a = a + 4294967295` gave `TS8003`. The same held for `-=`, `*=`, `/=`, `%=`, `|=`, `&=` and `^=`
  with an `i32` target and for a literal past `4294967295` with a `u32` target. Now every one of
  these operators gives `TS8003` _The value has to fit: 4294967295 is outside i32, which holds
  -2147483648 to 2147483647 (§13)._ for a literal written as an integer. A negative literal out of
  range (`a += -2147483649`) keeps the `TS8003` it had (_Type mismatch: cannot += i32 and f32 …_).
  Tint refuses each of these forms and takes the neighbours
  that still compile (`a += 2147483647`, `u += 4294967295`, `a &= -1`).
- **The zero of a `bool` vector field of a class is `false`** (bug fix, Rule 12.6; audit finding
  CMP-001). Before, a class with a field `m: vec3b` that is built as a member of a tagged base, or
  by its own constructor, emitted `vec3<bool>(0u, 0u, 0u)` with no diagnostic, and Tint refuses that
  text ("no matching constructor for 'vec3<bool>(u32, u32, u32)'"). Now the emit is
  `vec3<bool>(false, false, false)`. The zero of a float vector and of an integer vector is
  unchanged. A matrix field in such a class is still refused with a `TS8003` that does not name the
  cause; that gap stays open.
- **A loop variable or a destructured name that shadows a module constant is read as itself** (bug
  fix, Rules 3.2 and 5.1; audit finding CMP-004). Before, with `const a = -7 | 0;` at module scope,
  `for (let a: i32 = 0; a < 4; a++) { s += a / 2; }` and `const [a]: [i32] = [3]; s += a / 2;` were
  refused with `TS8003` ("a" is an integer by its bit operator), in both halves: the lookup of a
  name's declaration saw parameters and the variable statements of a block only. Now it also sees a
  `for` initializer, a `case` block, a `catch` variable and a binding pattern, and both programs
  compile. A loop variable with no written type shadows the constant too, and reads as the same
  loop does under a name that shadows nothing: the counter of a counted `for` keeps the type Rule
  7.5 gives it, so `for (let i = 0; i < n; i++) { s += i / 2; }` compiles as before. The refusal of
  the module constant itself in `a / 2` is unchanged.
- **Seven lifetime defects of the program runtime** (bug fixes, audit
  `docs/audits/2026-12-outer-duplication.md`: OUT-D19, OUT-D1, OUT-D20, OUT-D21, OUT-D2, OUT-D3, OUT-D5).
  - OUT-D19: two encoders of the host on one runtime shared the pooled buffers, so `rt.submit(a)` gave the
    buffers of an encoder `b` that was not yet submitted back to the pool, and `b` read the data of a later
    record. Each encoder now has its own pooled buffers and console rows, and `rt.submit(...encoders)` returns
    only those of the encoders that it is given. A record into a pass of the host (`GPUComputePassEncoder`,
    `GPURenderPassEncoder`) still uses the one shared list.
  - OUT-D1: `rt.destroy()` destroys the pooled buffers of a frame or an encoder that was recorded and not
    submitted, and a release that settles after the destroy destroys its buffers.
  - OUT-D20: a frame opens its validation scope around each record and around its submit, not for its whole
    life. A frame that is made and dropped leaves no scope open, and two open frames no longer take the errors
    of each other. A validation error that the host's own code causes between two records of a frame is no
    longer reported as "The frame did not validate".
  - OUT-D21: a pending clear of a `Device` array that was given out again as zeros is kept when the call fails
    before its submit, for a call alone and for a call in `fuse()`.
  - OUT-D2: a dispatch or a draw that is refused leaves no console row `{ entry, lines: 0, dropped: 0 }`.
  - OUT-D3: a pipeline creation that the device rejected is tried again by the next `compute()`, `render()` or
    entry call.
  - OUT-D5: `rt.destroy()` destroys the textures of `rt.texture()` that are still live and the guard texture, on
    WebGPU and on WebGL2. A `Texture` that wraps a texture of the host is left alone, and a texture is destroyed
    one time only.

  The fixes add code to four bundles. The budgets rise to the measured numbers (before on `main` at `8b0824a1`,
  after; `bytes`, split initial, split total): `typeshade/runtime` 184572, 185443 and 52437, 53177 and 186069,
  186884; `typeshade/fuse` 126273, 126348 and 17770, 17830 and 126649, 126709; `typeshade/algorithms` 71834,
  71934 and 70781, 70846 and 70781, 70846; `typeshade/random` 53252, 53362 and 52252, 52318 and 52252, 52318.
  Each number is under its ceiling of `scripts/bundle-ceiling.json`.

- **An attribute type written in place with options where no entry input or output stands is refused with `TS8028`, in both halves** (bug fix, Rule 6.6, OD-13, closes #2023). Before, the options of `builtin<…>` and `location<…>` written in the result of a helper function or a method, a local or module variable, an accessor, an arrow function, a type assertion or a type parameter constraint were dropped with no diagnostic. Now each is one `TS8028` on the options, and the editor reports the same sentence and no `typescript` error on that span. An entry's parameter, result and struct field, a type alias target and a parenthesised or nested attribute type at those places read as before. Scope: an attribute type written behind a type alias (`type P = builtin<"position", { invariant: true }>` used as an entry parameter, result or field) still loses its options with no word; reading it is open work. The options of an unused interface field are still read by nothing. `checkDeclarationDecorators` moved to `builtin-check/declaration-decorators.ts`, and the baseline of `builtin-check.ts` fell by 16 lines. No bundle number rises.
- **A module constant of matrix type with a run-time value is computed in each function that reads it** (#2026, Rule 11.27). The check that finds a constant expression Tint refuses did not read a matrix: a product of a matrix with a scalar, a vector or a matrix, a sum or a difference of two matrices and `transpose` of one had no value at compile time. A division by a lane of such a product stayed a module `const`, and Tint refused the WGSL. The lift of change 0169 now covers these forms. A lane of a matrix product that is not a number, such as an infinity minus an infinity, marks the product as one that the target may refuse, as it does for a vector. The bundle budgets rise by the matrix evaluator (before on `main`, after): `typeshade/runtime` bytes 185443, 185897 and split total 186884, 187303; `typeshade/emit` bytes, split initial and split total 127317, 127702; `typeshade/fuse` bytes 126348, 126764, split initial 17830, 17832 and split total 126709, 127139. Each is the measured number and is under its ceiling in `scripts/bundle-ceiling.json` (188665, 190230; 130835; 129785, 130250).
- **The bundle budgets rise by what the fixes of findings D-1, D-2, D-6 and D-7 add** (the audit of
  `src/core/` of 2026-12; `CLAUDE.md`, Merging, The bundle budget and its ceiling). Each number is the
  measured one. `typeshade/runtime`: `bytes` 183170 to 183395 (+225), `split.total` 184690 to 184904
  (+214). `typeshade/emit`: `bytes`, `split.initial` and `split.total` 127025 to 127317 (+292).
  `typeshade/fuse`: `bytes` 126005 to 126273 (+268), `split.total` 126457 to 126649 (+192). Each new
  number is under its ceiling of `scripts/bundle-ceiling.json` (188665, 190230, 130835, 129785 and 130250),
  and no ceiling changes. The other numbers do not change.
- **`compileModule(m).dispatch` reads and writes a bound CPU texture** (bug fix, finding D-4 of the audit of
  `src/core/` of 2026-12). With a `CpuTexture` bound to a storage texture, `textureLoad`, `textureStore` and
  `textureDimensions` ran in `fns` and in `compileModuleJs`, and `dispatch` of the oracle threw
  "'textureLoad' is GPU-only and not computable here". The stepping walk now takes the bound texture first,
  as the other two walks do. A call with no CPU texture bound keeps its error text, and `gpuStubs: true`
  keeps its placeholder values.
- **`compileModule(m).dispatch` gives each invocation its own copy of a private variable** (bug fix,
  finding D-3 of the audit of `src/core/` of 2026-12). A module variable whose initializer is a vector, a
  matrix, a struct or an array (`let p: vec2 = C`) was one shared value in the stepping walk, so a write of
  one invocation was read by the next: `out[gid.x] = p.x; p.x = p.x + 10.` gave `[1, 11, 21, 31]` from
  `dispatch` of the oracle and `[1, 1, 1, 1]` from `fns` and from `compileModuleJs`. The stepping walk, its
  lockstep scheduler and its phased run now copy the initializer for each invocation, and `dispatch` gives
  `[1, 1, 1, 1]`.
- **A `let` or a `var` that inlining or unrolling renames keeps its source span** (bug fix, finding D-8 of
  the audit of `src/core/` of 2026-12). `renameStmt` of `inline-linear.ts` and `renameLocals` of
  `opt/unroll/copies.ts` built the statement again from its name, type and value, and lost the `span`.
  Both now keep every field of the statement. The emitted text does not change (the goldens are equal). The
  stepped debugger skips a statement with no span, so such a declaration can now be a stop and take a
  breakpoint, and a diagnostic that reads the span of such a statement now gives its position.
- **`lowerComputeToFragment` refuses a compound write of the output** (bug fix, finding D-6 of the audit of
  `src/core/` of 2026-12; the path of the IR, which no `"use typeshade"` source reaches through `compile()`).
  The lowering read a plain assignment as the output write and not a compound one. `out[gid.x] += 1` was
  refused with a wrong count ("expected exactly ONE output write to 'out', found 0"), and
  `out[gid.x] = 1; out[gid.x] += 1` gave a module whose body wrote a binding that it no longer declared. Both
  are now refused, also through a member (`out[gid.x].x += 1`), with one sentence: "glsl-es300 compute-emul: output write 'out[…]' is a compound
  assignment, which reads the output; a read of the output is not supported yet in the fragment form of a
  compute entry". A kernel with one plain write lowers as before.
- **A forward-mode derivative keeps the qualifiers of the parameters that it copies** (bug fix, OD-5,
  finding D-5 of the audit of `src/core/` of 2026-12). `grad(m, 'f', 'k')` of a function that writes a
  parameter (`p.a = p.a + 1`) copied each parameter as its name and type only, so the derivative lost
  `mode: 'inout'`: its WGSL took the struct by value and wrote it, and the caller's object did not change.
  `grad` and the tangent of a callee (`<name>_jvp`) now copy the name, the type and the `mode`. The
  derivative takes `ptr<function, P>` and writes the caller's object, as the function does. An attribute of
  an entry parameter (`builtin`, `location`) is not copied, as before: the derivative is no entry.
- **`lowerModule` refuses a `matchExpr` in a compound `for` update, and its slot avoids the declared names**
  (bug fix, Rule 3.2, finding D-7 of the audit of `src/core/` of 2026-12; `matchExpr` is a form of the IR
  builder, not of a `"use typeshade"` source). The guard of the `for` header read a plain assignment only,
  so `i += matchExpr(…)` passed `lowerModule` and failed later in the emit with another sentence. The guard
  now reads every expression of the update. The slot `_mr_<n>` took no test against other names, so a
  module variable `_mr_0` was hidden by the slot. The slot now avoids the parameters and the locals of its
  function and every name that the module declares.
- **A conditional between two objects compiles beside a local named `_sel0`** (bug fix, Rule 3.2, finding
  D-2 of the audit of `src/core/` of 2026-12). `const r = c ? r1 : r2` between two class instances takes a
  slot `_sel<n>`. The slot took no test against other names, so a program that declares a local or a module
  variable `_sel0` was refused with `TS8015` (`SD0112`, "a local name is declared twice in one function"),
  or emitted a local that hid the module variable. The slot now avoids the parameters and the locals of its
  function and every name that the module declares. A program with no such name emits the same text.
- **A temporary of `if-convert` no longer hides a module variable of its name** (bug fix, Rule 3.2,
  finding D-1 of the audit of `src/core/` of 2026-12). A module variable named `_ifc0` beside an `if` that
  the compiler turns into `select` gave `let _ifc0 = …` inside the function, which hid the variable: the
  WGSL was invalid and `compile()` reported nothing. The temporary now avoids every name that the module
  declares (a function, also one that is not the function being optimized, a binding, a constant, a struct,
  a module variable, an extern and its spellings, an override), so it
  is `_ifc1` there. A program with no such name emits the same text as before.
- **The budget of `typeshade/runtime` rises for the fixes of the RHI audit defects** (OUT-D17,
  OUT-D18, OUT-S5, OUT-RHI-1 of `docs/audits/2026-12-outer-duplication.md`; `CLAUDE.md`, Merging,
  The bundle budget and its ceiling). The fixes below add code to the WebGL2 RHI, which is in
  `typeshade/runtime` only. The budget rises to the measured numbers (before on `main` at
  `0234e7b8`, after, ceiling, gzip bytes): bytes 183395, 184572, 188665 and split total 184904,
  186069, 190230. Split initial measures 52434 and its budget stays 52437. The other four bundles
  measure what they measure on `main`. By finding, measured commit by commit on `b65e6a27` (bytes,
  split total): OUT-D17 14, 16; OUT-D18 511, 535; OUT-S5 216, 191; OUT-RHI-1 387, 383; the move of
  the buffer methods out of `src/rhi/webgl2.ts` that the file size rule asks for 21, 39. The sum
  there is 1149 and 1164 bytes; on `main` at `0234e7b8` it measures 1177 and 1165.
- **A storage buffer bound twice with two sizes in one draw keeps both data textures on WebGL2** (bug
  fix, OUT-D18). Before, the data texture of a buffer was keyed by one size, so the second binding
  deleted the texture that the first binding had just bound. Now `GlBuffer.textures` holds one data
  texture for each bound size, all of them are dropped when the bytes change, and `destroyBuffer`
  deletes them.
- **A buffer read after `destroyBuffer` rejects on WebGL2 and on the CPU RHI** (bug fix, OUT-RHI-1,
  row G). Before, both returned the bytes of the destroyed buffer, where WebGPU rejects the `mapAsync`
  of a destroyed buffer. Now `readBuffer` rejects with `readBuffer: the buffer was destroyed.` (a
  `TypeError`) on both. `GlBuffer` carries the flag that `CpuBuffer.destroyed` already had.
- **The WebGL2 RHI rejects a texture read whose bytes per texel are not the bytes of the format**
  (bug fix, OUT-RHI-1, row E). Before, `readTexture(texture, 2)` of an `rgba8unorm` texture returned
  half the bytes of each texel, and `readTexture(texture, 8)` returned zero-filled texels. Now the
  promise rejects with `readTexture: a "rgba8unorm" texel is 4 bytes, not 2.`, as the CPU RHI does,
  before any call to the context. The WebGPU adapter is unchanged: it computes the row from the
  argument and has no table of the bytes of each format.
- **The WebGL2 and CPU RHIs refuse a colour clear value that has not four numbers** (bug fix,
  OUT-RHI-1, row A). Before, `beginRenderPass` with `clearValue: [0.2, 0.4, 0.6]` cleared alpha to 0
  on WebGL2 and to 1 on the CPU, where WebGPU throws a `TypeError` at `beginRenderPass`. Now both
  throw `beginRenderPass: clearValue has 3 numbers; a colour has 4.` at `beginRenderPass`, and the
  target does not change. A `clear` of `pass()` that holds fewer numbers than its type declares is
  an error on every tier now.
- **A buffer copy past the source or past the destination on WebGL2 is refused and reported in the
  scope** (bug fix, OUT-RHI-1, row B). Before, `copyBufferToBuffer` copied the part that fitted with no
  error (or threw a `RangeError` past the destination), where WebGPU records a validation error and
  copies nothing. Now the call throws `copyBufferToBuffer: 8 bytes from 4 of 8 to 0 of 8 do not fit.`
  when it is recorded, the destination does not change, and the open scope gives the message.
- **The editor and the surface document give `random` and `fract` the range [0, 1]** (WGSL, `fract`; surface §55). WGSL gives `fract` the closed interval, since `x - floor(x)` of a very small negative `x` rounds to 1.0, and `random(seed)` is a `fract`. The hover, completion and signature text of `fract` and `Math.random`, and one sentence of §55, said [0, 1). No behaviour and no bundle budget changes.
- **A write past the end of a buffer on WebGL2 is a `TypeError` that the validation scope reports**
  (bug fix, OUT-RHI-1, row C). Before, `writeBuffer` threw a `RangeError` from `TypedArray.set` and
  the scope stayed empty. Now it throws `writeBuffer: 8 bytes at 4 do not fit a buffer of 8.`, the bytes
  do not change, and `popValidationScope()` gives that message, as the CPU RHI does and as WebGPU
  reports a validation error in its scope. The scope stack is `webgl2/validation.ts`.
- **The WebGL2 RHI reads the 8-bit, 16-bit and half-float vertex formats as what they are** (bug fix,
  OUT-S5). Before, every format that was not `float32…` went to `vertexAttribIPointer` as a 32-bit
  integer, so `unorm8x4`, `snorm16x2`, `uint8x4` and `float16x2` read wrong values. Now
  `webgl2/vertex-format.ts` maps each name to its GL type, with `normalized` for `unorm` and `snorm`,
  `HALF_FLOAT` for `float16`, and the integer call for `uint` and `sint`. A name outside the table is
  refused when the pipeline is made: `Vertex format "x" is not supported yet on the WebGL2 tier.`

- **The WebGL2 RHI binds the first `size` bytes of a storage buffer** (bug fix, OUT-D18, OD-11). Before,
  a bind group entry `{ buffer, size }` made a data texture of the whole buffer, so `arrayLength` of the
  array that WebGPU and the CPU RHI read as `size / 4` words read as the length of the buffer. Now the
  data texture holds the first `size` bytes and is made again when the bound size changes.

- **The WebGL2 RHI refuses a depth bias clamp on a context without `EXT_polygon_offset_clamp`** (bug
  fix, OUT-D18, Rule 11.11). Before, `createRenderPipeline` took a bias with a non-zero `clamp` and the
  first draw threw `TypeError: null is not an object`, and `end()` did not run. Now the promise rejects
  with a `TypeError`: `a non-zero clamp is not supported yet on the WebGL2 tier without
EXT_polygon_offset_clamp`. With the extension the draw uses `polygonOffsetClampEXT` as before.

- **The WebGL2 RHI refuses a render pipeline whose targets blend or mask apart** (bug fix, OUT-D18,
  Rule 11.11). Before, `createRenderPipeline` took two targets with different `blend` or `writeMask` and
  applied the state of the first target to both. Now the promise rejects with a `TypeError`: `targets
that blend or mask apart are not supported yet on the WebGL2 tier`. Targets that agree draw as before.
  The blends are compared as normalised state, so a key order or a written-out default (`operation:
'add'`) is no difference, and an integer-format target (`r32uint`) takes no blend, as WebGPU
  forbids one there, so it does not count as apart (a write mask apart is still refused).
  Per-target state needs `OES_draw_buffers_indexed` (OD-15) and is not part of this fix.

- **The WebGL2 RHI refuses a render pipeline with `multisample.count` other than 1** (bug fix,
  OUT-D18, Rule 10.5, Rule 11.11). Before, `createRenderPipeline` took `multisample: { count: 4 }`
  and drew it as a single-sample pipeline, where `createTexture` of the same RHI refuses a
  multisampled texture. Now the promise rejects with a `TypeError`: `a multisampled target is not
supported yet on the WebGL2 tier`.

- **The WebGL2 RHI refuses a render pipeline with an unknown topology, blend factor or blend operation**
  (bug fix, OUT-D18). Before, `createRenderPipeline` took `topology: "triangle-fan"` and gave
  `undefined` to the GL call. Now the promise rejects with a `TypeError` that names the value
  (`the pipeline of the test: "triangle-fan" is not a topology; WebGPU's are …`), as the runtime does
  before it reaches the RHI. The name is looked up as an own property of the table, so `constructor`,
  `toString` and `valueOf` are refused too. The WebGPU dual-source factors (`src1`, `one-minus-src1`,
  `src1-alpha`, `one-minus-src1-alpha`) are WebGPU names: they are refused with `the blend factor "src1"
(dual-source blending) is not supported yet on the WebGL2 tier (Rule 11.11).`

- **A WebGL2 buffer copy into an index buffer marks the first-vertex-last list stale** (bug fix,
  OUT-D17). Before, on a context without `WEBGL_provoking_vertex`, a `flat` pipeline that drew indexed,
  then had new indices copied into the index buffer with `copyBufferToBuffer`, drew again with the
  reordered list of the old indices. Now `writeBuffer` and `copyBufferToBuffer` both call
  `GlBuffer.markChanged`, and the second draw reorders the new indices.
- **An attribute type behind a type alias is read as its target** (bug fix, Rule 4.2 and Rule 6.6,
  closes #2083). Before, `type L = location<3, vec4>` lost its number (`@location(0)`),
  `type P = builtin<"position", { invariant: true }>` lost `@invariant`, `type I = builtin<"vertex_index">`
  as a parameter became `@location(0)`, `type FD = builtin<"frag_depth">` as a result became
  `@location(0) f32`, and an alias with an invalid option (`{ interpolate: "bogus" }`,
  `{ blend_src: 5 }`) was read with no word in `compile()`. Now an alias, a chain of aliases and an
  imported alias whose target is `builtin<…>` or `location<…>` give, at an entry parameter, an entry
  result and a struct field, the module and the refusals of the attribute type written in place, in
  both halves. A vertex result written as an alias of `location<…>` is `TS8020` with the alias name:
  `The result is written L, which is location<3, …>.` A name that a generic parameter or an inner
  declaration binds is not read as the alias. Programs that compiled before and are refused now: an
  alias of `builtin<…>` or `location<…>` as the parameter of a helper function or of a compute entry
  (`function h(p: P): vec4`) was accepted and its attribute dropped with no word; it is `TS8028`
  (on a compute entry, `TS8029` for a location alias and `TS8025` for a builtin alias that the stage does not have) now, as the written form is. Write the plain type, `p: vec4`. Left as
  it is: a generic alias (`type B<N> = builtin<N>`, `TS8002`), an alias inside a union, an
  intersection or an array, and `typeof`, an indexed access and `Pick` (issue #2090).

- **`builtin<"position">` refuses `interpolate` and `blend_src`, in both halves** (bug fix, Rule 6.6,
  closes #2022 and #2059). Before, a vertex result `builtin<"position", { interpolate: "flat" }>` was
  read with no diagnostic and the option was dropped, and a struct field
  `builtin<"position", { blend_src: 0 }>` was emitted as `@blend_src(0) @builtin(position)`. Now both
  forms are `TS8010` with a sentence that says where the option belongs, and the editor reports the
  same sentence and no `typescript` error. `invariant` is still the one option of the position. Scope: the struct-field refusal of
  `blend_src` holds for every built-in, and the bare-result refusal of `interpolate` and `blend_src`
  held for `builtin<"position">` only; the next entry widens it to every built-in.

- **A bare `builtin<…>` result refuses `interpolate` and `blend_src` for every built-in, and the
  three-argument form of a refused option reads as one diagnostic** (bug fix, Rules 6.6 and 12.4,
  closes #2066). Before, `builtin<"frag_depth", { interpolate: "flat" }>` and
  `builtin<"sample_mask", { blend_src: 0 }>` as a fragment result were read with no diagnostic and
  the option was dropped. Now each is `TS8010`, with the sentence of the position result, in both
  halves. The same holds for a name of an object type (`builtin<"frag_depth", O>`). Before,
  `builtin<"position", vec4, { blend_src: 0 }>` read as `TS8010` in `compile()` and as `TS8028`,
  `typescript 2559` and `TS8010` in the editor. Now it is the one `TS8010` in both halves, as are
  `builtin<"clip_distances", array<f32, 2>, { blend_src: 0 }>` on a struct field and
  `builtin<"frag_depth", f32, { interpolate: "flat" }>`. The ambient `builtin<>` takes the three
  options in its third parameter, and the migration warning of a written built-in type is not
  given beside a refusal of the place that holds it. A vertex result that is a built-in other than
  the position keeps its own `TS8020`.
- **The editor follows `compile()` in six places that the audit of the outer directories found**
  (bug fix, Rule 12.7, Rule 12.4 and OD-13; findings OUT-D8, OUT-D22, OUT-D11, OUT-D27, OUT-D25 and OUT-S11 of
  `docs/audits/2026-12-outer-duplication.md`). The compiler is unchanged, and no diagnostic text changes.
  - OUT-D8: an operation on a vector in `as`, `satisfies`, `!`, parentheses, an arrow body, a parameter
    default, a field initializer, an array element, an argument, `===`, `!==` and a numeric index draws no
    `typescript` error where `compile()` takes it. Before, `const f = (): vec3 => (v * 2.);` drew `TS2322`.
    A wrong type in the same places is still reported: by both halves where the compiler checks the place,
    and by the editor's `TS2322` for the default of a local function, which the compiler does not check.
  - OUT-D22: the ambient library takes `mod(vecN, f32)`, `min` and `max` of an f64 vector with a vector or a
    scalar, and the copy form `vecNf64(v)`, as the compiler does. The overloads of `min`, `max` and `mod` are
    read from the compiler's `MATH_ARG_SPECS`.
  - OUT-D11: the editor shows the refusal alone for `a++` on a vector, `xs.reverse()`, `ys.sort()`,
    `frame.time ||= 3`, `frame.size!.x = 3`, `for (n of xs)` on a `const`, `delete o.a`, a comma expression
    and `with`. Before, each also drew a `typescript` report (`TS2356`, `TS2339`, `TS2540`, `TS2588`, `TS2790`,
    `TS2695`, `TS1101`, `TS2410`).
  - OUT-D27: a wrong options type in the second argument of `builtin<…>` reads as the one `TS8028` of the
    compiler, with no `TS2741`, `TS2739` or `TS2322` beside it. `builtin<"position", Foo>` with a named
    options type draws no `typescript` error. The `TS2344` beside a wrong option value in the third argument
    of `location<…>` stays: `option-value-refusals.test.ts` pins it.
  - OUT-D25: the completion after `@` offers `@workgroup_size`. The completion and the hover read one list,
    which comes from `STAGE_DECORATORS` and `ATTRIBUTE_DECORATORS` of the compiler.
  - OUT-S11: the editor takes `select(f, t, c)` over a matrix, a struct or a fixed-size array with a `bool`
    `c`, which `compile()` lowers to an `if` (OD-13: the form has one meaning, so it is read). Before, the
    editor refused it with `TS2769`. A texture, a sampler, a function and a runtime-sized array keep the
    `TS2769` of the editor.

    The text of `SHADE_DTS` changes (327515 to 334463 characters). No bundle number rises: no module of the
    language service is in a budgeted bundle (`bun scripts/bundle-boundary.ts` passes with the budgets of `main`).

## [0.1.0] - 2026-12-06

The first official release. It also carries the entries recorded on 2026-09-29 under a test build
of the same number, which was never published to npm.

### Added

- **A kernel function that reaches a run-time check runs on WebGPU, and a `fuse` scope keeps a
  checked call in its batch** (change 0161, deviations D-10 and D-9). The bundle budgets rise to
  the measured sizes. The owner approved raising the ceilings of `typeshade/runtime` and
  `typeshade/fuse` on 2026-12-03 (option 1 of the orchestrator's request, "추천대로"). Each number
  (old budget, old ceiling, new number, gzip bytes): `typeshade/runtime` bytes 181426, 181426,
  181937 and split total 183077, 183077, 183500; `typeshade/fuse` bytes 124933, 124933, 125499
  and split total 125450, 125450, 125958; `typeshade/algorithms` bytes 71386, 71875, 71834 and
  split initial and total 70341, 70844, 70781; `typeshade/random` bytes 52789, 53268, 53252 and
  split initial and total 51889, 52353, 52252. Only the four runtime and fuse ceilings change.
- **An unproved `a as B` throws a `TypeError` when the value is not a `B`** (change 0161, part 2).
  The CPU tier throws it at once. A WebGPU `@compute` entry call and a WebGPU fragment draw reject
  with it after the call: the WGSL binds one atomic `u32` record, raises it with `atomicMax`, and
  the runtime reads it and names the file and line of the operation. A WebGL2 fragment draw writes
  the packed word to a second `R32UI` attachment, which the runtime reads on the CPU. A checked
  entry call in a `fuse` scope runs in a submission of its own. A kernel function, a WebGL2
  compute entry, a vertex entry and a manifest of such a program are not supported yet. Two bundle
  budgets rise, inside the ceilings of `scripts/bundle-ceiling.json`: `typeshade/emit` bytes,
  split initial and split total from 125811 to 125862 (ceiling 125895), and `typeshade/fuse` split
  total from 124858 to 124859 (ceiling 124888). The numbers are those of `origin/main` at
  `79bb187a` plus the measured rise of this change.

- **An object type literal stands wherever a type stands** (change 0165, Rule 4.2). A parameter, a
  result, a local, a field, an array element, a type argument and the argument of `uniform<…>` or
  `storage<…>` take `{ width: f32; height: f32 }` with no alias. The compiler makes one anonymous
  struct for each set of field names and types, and a literal of the fields of a named struct is
  that struct. `TS8002` no longer says that an object type needs a name.
- **A host call may omit a trailing parameter that has a default** (change 0164, Rules 8.20 and
  8.21). `export function fillRandom(xs: array<f32>, seed: f32 = 0): void` is declared
  `seed?: f32` in each overload, and `fillRandom(xs)` or `fillRandom(xs, undefined)` runs with the
  default, as JavaScript does. A constant default is a literal, a module `const`, arithmetic of
  these, or a vector or struct built of these. A default that reads a binding, an `override` or a
  module variable, or calls a function, keeps its parameter required; the declaration and the
  arity error say so (`docs/gap-register.md` G-43).
- **The learning path sums an array with a kernel function before it shows workgroup memory** (change 0158).
  New step 14, `sum-array`: `export function sum(xs: array<f32>): f32` with a `for…of` loop, and a host
  that calls `const total = await sum(numbers)`. `parallel-sum` becomes step 15 and `histogram`
  step 16; `ray-tracer` stays step 17. The step lists `webgpu`, `webgl2` and `cpu`; the WebGL2 tier
  runs the loop that reduces on the CPU tier (Rule 11.8).

- **A kernel function grows the array it returns with `push`** (change 0114, S5d).
  `const out: f32[] = []` at the top of an exported kernel function's body, `out.push(v)` in its
  top-level `for` and `for…of` loops, and `return out` resolve the call to a new `Float32Array`
  (`Int32Array` for `i32[]`, `Uint32Array` for `u32[]`) of exactly the elements pushed, in the
  order of a sequential run. The compiler computes the capacity from the loops' trip counts and
  the pushes in one iteration; the host reserves it before the call. `out.length` in the body
  reads the number pushed so far. It runs on WebGPU and on the CPU tier, and WebGL2 falls back to
  the CPU tier. Not supported yet (`TS8099`): a push outside every loop, a push in a loop that is
  no `for` at the top level, a loop whose trip count the call cannot compute before it runs, an
  element of a vector or a struct, and a read or a write of an element of the array.
- **A kernel function makes and returns an array whose length its arguments give** (change 0114,
  S5, slice 1). `export function render(k: vec4, size: u32): f32[]` with
  `const out = new Float32Array(size * size)` at the top of its body and `return out` is a kernel
  function; `await render(k, 512)` resolves to a new `Float32Array` (`Int32Array` for `i32[]`,
  `Uint32Array` for `u32[]`, with `new Array(n).fill(v)`). The host evaluates the length before
  the call, throws a `RangeError` for a negative or fractional one, and checks each loop's writes
  against it as for an array parameter; a length of 0 gives an empty array. It runs on WebGPU and
  on the CPU tier, and WebGL2 falls back to the CPU tier. Not supported yet (`TS8099`): an element
  of a vector or a struct, a helper or an entry that makes its result, an array made under a
  branch or after a loop, a length that reads another operand, `Array.from` with such a length,
  another `return`, and a use of the array as a value. A call on a resource or inside `fuse()`
  throws a `TypeError`.
- **`new Array(N).fill(v)`, `new Float32Array(N)` and `Array.from({ length: N }, f)` build a
  sized array** (change 0114, S2). With a constant `N` (an integer literal, a module constant or
  a constant of no fixed type) each is an `array<T, N>`: `N` copies of `v`, `N` zeros of `f32`,
  or `f(undefined, i)` for each index. A class field takes its size from such an initializer,
  `weights = new Array(16).fill(0.)`. The editor's hover shows `array<f32, 16>`. `fill` now gives
  back the array it fills, as ECMAScript does; `xs.fill(v)` as a statement is unchanged, and a use
  of its value on an array that already exists is `TS8099`, not supported yet. `new Array(N)`
  with no `fill`, an array of holes, is `TS8099` in place of `TS8035`. A length that is no
  constant, a length of 0, an integer-written `v` that nothing types, and `Array.from` outside a
  function's body or with a function that reads `undefined` are `TS8099`, not supported yet
  (surface §63). `Float32Array` and `Array.from` are author-facing names.
- **An untyped list takes its element type and its length from its elements** (change 0114,
  S2). `const a = [1., 2., 3.]` is `array<f32, 3>` in a function body and at module scope, for a
  `const` and a `let`; it emits what `const a: array<f32, 3> = [1., 2., 3.]` emits, and the
  editor's hover shows `const a: array<f32, 3>`. `const T = [1., 2.] as const` at module scope is
  the same sized array, read-only. Elements that do not share one type are refused with the
  types found (`element 0 is f32 and element 1 is bool`), and so is an integer-written number
  beside a float (`[1, 2.5]`, decision D2). An empty list is refused, and a list of
  integer-written numbers alone still asks for its type (surface §18).
- **`f32[]` and `Array<f32>` are the array with no size** (change 0114, S1). They are accepted
  where `array<f32>` is: a storage binding's value type (`storage<f32[]>`), the last field of a
  storage struct, and a kernel function's parameter (`scale(xs: f32[], k: f32)`). They give the
  emit, the CPU result and the host face of `array<f32>`. Where `array<f32>` is refused, they get
  the same code and sentence in the compiler and the editor. `xs.length` on one is a `u32` in both
  halves.
- **`readonly f32[]` and `ReadonlyArray<f32>` are the array with no size that nothing writes**
  (change 0114, S1, Amendment A2). They are accepted where `f32[]` is and give its emit, CPU
  result and host face. A write through one (an element, `+=`, `++`, `push`, `fill` or another
  mutating method) is `TS8005` in the compiler and the editor, with one sentence that names the
  writable spelling. The editor's library declares `ReadonlyArray<T>`, a new author-facing name.
  `readonly array<f32>` stays `TS8002`.
- **Data decides the device of a call** (change 0138, milestone 3, R3; Amendment A5, default 6).
  `zeros()`, `array()` and `uniform()` make what they make on the device in use
  (`using _ = (await createDevice(…)).use()`), or on the default owner when none is in use, and
  what they make stays that device's after the block. A kernel call or an entry call runs on the
  device of its owned resources (`Buffer`s, `Resident`s, device textures); with none (plain values,
  exported bindings) it runs on the device in use, where it ran on the default owner before. A
  `Uniform` takes no part in the choice, since its value is copied at each call, so it joins a call
  on any device. A call that mixes devices is a `TypeError` at the call that names both, and
  changes no `Buffer`. An exported binding belongs to no one device: a storage array keeps a device
  copy for each device whose call reads it, and each copy takes every dirty range the host set
  since its own last call, and the whole array after `read()` lands another copy's values. Between
  a call that writes an exported storage array and its `read()`, a call on another device is
  refused with a `TypeError` that says to await `read()` first; a device disposed in that time
  lands the values first and drops its copy. On WebGL2 the end of a submission of recorded calls
  flushes the context, and `read()` of what such a call wrote waits on a fence
  (`core/gl-fence.ts`); a lost context ends the wait, since the values are on the host already. A
  call with plain data places no flush and no fence. A draw and a `fuse()` scope keep the default
  owner (deviation D-h of change 0138). Measured bundle budgets move
  (`scripts/bundle-budget.json`, gzip bytes): `typeshade/runtime` 166484 to 167177,
  `typeshade/fuse` 113593 to 113898, `typeshade/algorithms` 64741 to 64878 and `typeshade/random`
  46043 to 46200: the call layer each one carries settles a call's device at the call now.

- **A call on a resource does not block** (change 0138, milestone 3, R2; Amendment A5). A kernel
  function that returns nothing, or a `@compute` entry, called with a `Buffer` or a `Uniform`
  (an exported binding among them) is checked at the call, recorded, and returns nothing:
  `age(ps, dt)` then `await ps.read()`. A call refused at the call site leaves each `Buffer` as it
  was. The runtime submits the recorded calls in the next task after the call (the end of the
  microtask checkpoint, as near as JavaScript can see it), at a `read()`, and before a call or a
  draw with plain data only. Each call sees the values of its own call. On WebGPU each dirty range
  of a `Buffer` is one `writeBuffer`. Between a call that writes a `Buffer` and its `read()`, the
  array's `get`, `set`, `set(data)`, `resize` and `needsUpdate` throw a `TypeError` that says to
  await `read()` first. A recorded call that fails throws at the next `read()` or call, with the
  line of the call; a `Buffer` it wrote throws the same error at each later call that takes it and
  at its `read()`, until `set(data)` or `resize()` gives it new values; the pending copy of the error
  is still thrown once at the next `read()` or call anywhere, and after the failure `get()` gives
  the values from before the failed call. A call with plain data keeps
  its meaning. Not yet: a kernel that returns a value on a resource, a written plain array, a
  `Resident`-only call as a call on a resource, a held length `{ array, length }`, a sized storage binding, `using device.use()` for
  calls (R3), `show` and its back-pressure (Q14). Measured bundle budgets move
  (`scripts/bundle-budget.json`, gzip bytes): `typeshade/runtime` 165142 to 166484,
  `typeshade/fuse` 113354 to 113593, `typeshade/algorithms` 62515 to 64741 and
  `typeshade/random` 43790 to 46043: the call layer each one carries records calls now and copies
  their plain arguments (`copyOf`, which tree shaking dropped from the last two before).

- **An entry's I/O without what the compiler knows** (change 0135). A built-in value takes its
  type from WGSL: `vi: builtin<"vertex_index">` is a `u32`, and an option is the second
  argument, `builtin<"position", { invariant: true }>`. `builtin<"clip_distances", array<f32, N>>`
  keeps its type. A user-defined input or output takes its location from the compiler:
  `uv: vec2` on an entry I/O struct, a bare vertex or fragment parameter and a field of a
  fragment result are numbered as Rule 6.6 says, per entry for a vertex attribute and a render
  target, per struct for a vertex result, and by name from the vertex results for any other
  fragment input. `location<n, T>` stays to fix a number or to carry an option. The emitted
  WGSL and GLSL ES 3.00, `reflect()` and the manifest keep their shapes, and report each
  location, written or given.

- **The hover shows the location of a user-defined input or output** (change 0135, amendment
  A1). Under the type, the editor's hover names what the value is and the location it stands
  at, written or given by the compiler: `value between stages at @location(0)` on `uv: vec2`,
  `vertex attribute at @location(1)`, `render target at @location(0)`, and
  `returns a render target at @location(0)` on a fragment entry with a bare result. The number
  is the one `reflect()` reports, read off the same IR. A built-in value, a field of a struct
  no entry uses and a value refused with `TS8010` show no such line. A field of a struct that
  another file declares shows the line too, in the importing file and in the declaring file,
  with the number of the linked program (Rule 3.9). When two open programs that import the
  declaring file give the field two numbers, the declaring file shows one line for each
  program, with its file: `vertex attribute at @location(1) in a.shade.ts` and
  `vertex attribute at @location(2) in b.shade.ts`. A program that refused the field has the
  line `no location in b.shade.ts (TS8010)`.

- **Every `for` loop, and an entry's inferred result** (change 0136). A `for` that is not
  counted compiles as an open loop, as a `while` does (Rule 7.5): `for (;;)` with a `break`, an
  `f32` counter, a bound the body writes, an exit with another test, a header with no
  initializer or update, two declarations and comma updates. A loop proved never to end stays
  refused, and the kept sentences no longer say to write a `while`. An entry that writes no
  return type returns what its body says (Rule 8.19): a bare result takes its stage's default
  attribute, and a returned object literal takes the one declared struct whose fields are its
  names, a resource struct excluded (surface §16). A kernel function's open `for` runs on the
  CPU with `TS8070`, whose R1 sentence now names an open loop (Rule 8.22). No source that
  compiled before changes its emit.

- **Host resources** (change 0138, milestone 1). `typeshade/runtime` exports `uniform(Class,
init?)`, `zeros(Class, n)` and `array(Class, data)`, which make a `Uniform<T>` or a
  `Buffer<T>` of a class a shader module exports. Each uniform and storage array is a byte range
  of one memory region, laid out by Rule 6.8 (resizable where the runtime allows). Each field has
  an accessor: `camera.pos.set(0, 2, 5)`, `camera.view.set(m)`, `camera.set({ time })`,
  `ps.at(i).vel.set(v)`. `set` allocates nothing, writes only a changed number and widens the
  resource's dirty byte range; `get` returns the field's typed view, and `needsUpdate = true`
  marks a write through it. `await ps.read()` gives the elements as instances of the class. A
  resource is freed by `dispose()` or by the garbage collector (and by `[Symbol.dispose]()` where
  the runtime has one), and an accessor of a freed one throws a `TypeError` that names it. The generated module puts each exported class's
  layouts on the class. No call takes a resource yet: the upload of a dirty range at submission is
  milestone 3. `array` is now a function as well as the family's type.
  The caps of `scripts/bundle-budget.json` take the measured gzip sizes: `typeshade/runtime`
  single file 159,626 to 163,157 (+3,531), split initial 41,562 to 45,178 and split total 161,758
  to 165,360; `typeshade/fuse` split initial 16,000 to 16,001 and split total 113,833 to 113,835
  (the one-time warning `resident()` and `configure()` import). The floors and the other caps do
  not change.

- **Exported bindings, `device.use()` and `texture()`** (change 0138, milestone 1b). A shader
  module's `export declare const camera: uniform<Camera>` is a host resource: a host that
  imports `camera` gets a `Uniform<Camera>` and sets it with `camera.pos.set(0, 2, 5)`; an
  `export declare const ps: storage<array<Particle, 64>>` is a `Buffer<Particle>` of 64
  elements. The generated module makes each one once, from the exported class's layouts, and
  refuses its `dispose()`. A storage array with no size, a binding of a type no exported class
  declares, one `storage<T>`, a texture and a sampler stay `never` in the view, with the reason.
  An entry call still takes the binding's value in its bindings object; binding the resource at
  a call is milestone 3. `Device` gains `use()`, so `using _ = device.use()` makes a device the
  default of a block (Amendment A2), and `typeshade/runtime` exports `texture(options)`, which
  makes a texture on that device. Error messages that told a host to make an array with
  `resident()` name `array()` now. The caps of `scripts/bundle-budget.json` take the measured gzip
  sizes, measured after `main` with the WebGL2 first-vertex fix (#1153): `typeshade/runtime` single
  file 164,037 to 164,207 (+170), split initial 45,178 to 45,353 and split total 166,221 to
  166,395. The floors and the other caps do not change.

- **An exported storage array with no size is sized by the host** (change 0138, Amendment A3).
  `export declare const ps: storage<array<Particle>>`, which was `never` in the host view, is a
  `Buffer<Particle>`. The host sets its length: `ps.resize(n)` gives it `n` elements, keeps the
  ones that fit and zeroes the others, and `ps.set(data)` gives it the length of `data` and its
  values. Until then `ps.length` is 0, and `ps.at()` and `ps.read()` throw a `TypeError` that
  names the binding and says to call `resize` or `set`. Every `Buffer<T>` has `resize` and `set`,
  one from `zeros()` or `array()` among them. An exported `storage<array<T, N>>` keeps its `N`
  elements and refuses another length with a `TypeError`. A resize gives the buffer another
  range of the region and marks its whole range dirty; an accessor made before reads the new
  range. No call takes a resource yet (milestone 3). The caps of `scripts/bundle-budget.json` take
  the measured gzip sizes: `typeshade/runtime` single file 164,207 to 164,811 (+604), split
  initial 45,353 to 45,961 and split total 166,395 to 167,003. The floors and the other caps do
  not change.

- **Host resources before non-blocking calls** (change 0138, milestone 3, Amendment A5, D1 to
  D7). A field of the class of an exported binding named like a member of its host accessor is
  refused with the new code `TS8079`, in the compiler and in the editor with the same text:
  `set` on the class and on every struct it holds, and `needsUpdate` or `dispose` on the class of
  an exported `uniform<T>`. The host's editor reports `TS8079` in the text of the type error on
  `uniform(Class)`, `zeros(Class, n)` and `array(Class, data)` for such a class, and the runtime
  keeps its `TypeError`. Only a binding that is a host resource is read (an exported class, not
  abstract, with the layout), by the predicate the host view uses, and the refusal stands on the
  field's declaration, in the class that declares it. Cost: a generic wrapper such as
  `<T extends object>(c: abstract new (...args: never) => T) => uniform(c)` is now TS2345, since
  the refusal stays unresolved for its `T`; type the parameter as
  `Parameters<typeof uniform<T>>[0]` (or cast) instead. A storage array keeps a dirty range for
  each element written, joined when two touch, and joined into one past 16 ranges; a uniform keeps its one widened range. The
  types of `Uniform` and `Buffer` declare `[Symbol.dispose]` where the host's `lib` has
  `Symbol.dispose`, so `using u = uniform(Camera)` type-checks. An exported binding's type has
  no `dispose()`: the view declares `Omit<Uniform<Camera>, 'dispose' | keyof Disposable>`.
  `HostExport` has the kind `resource`, so `HostFace.exports` reports an exported binding with
  its class and length, not as `never`. A scalar field's `get()` returns its number (an `f64`
  its joined number) and a vector, matrix or array field its `Readonly` view, as before. The caps
  of `scripts/bundle-budget.json` take the measured gzip sizes: `typeshade/runtime` single file
  164,896 to 165,142 (+246), split initial 45,961 to 46,217 and split total 167,078 to 167,335.
  The floors and the other caps do not change.

- **WebGPU scratch acquisition counts** (change 0128, #992). New fuse reports include
  `webgpuScratch` allocation and reuse counts and their buffer descriptor bytes. Empty scopes,
  fused locals and CPU or WebGL2 plans report zero. Older reports may omit the member;
  `mergeReports` preserves that unknown state instead of treating it as zero.

- **Pure shader root aliases** (change 0126, #780). A file containing only the shader directive
  and one value export-star retains its terminal target's private declarations, module
  directives and binding slots through alias chains. Ordinary imports remain selective.
  Named host exports, requested-path identity and existing package naming remain unchanged.

- **Optional empty fragment bindings** (change 0125, #454). A full-screen fragment entry
  that reaches no host-supplied binding accepts `fs(canvas)`, `fs(canvas, undefined)` or
  `fs(canvas, {})`. Runtime-owned guards do not require an argument; reached authored bindings
  remain required. Compute argument positions and existing invalid-value checks are unchanged.

- **A statement budget in debug launch configurations** (change 0124, #215).
  `DebugLaunchConfig.maxSteps` accepts a positive integer and forwards it to the debugger's
  existing session budget. The resolver and JSON Schema reject invalid values. Omission
  remains unbounded; stepping and resume share the same budget.

- **Scalar `f64` module constants** (change 0123, #967). Literal expressions, earlier constants
  and permitted builtin calls fold to a double for the CPU and a literal pair for both GPU
  targets. Explicit `f32` boundaries are preserved, and nonfinite or unrepresentable results
  are diagnosed at the declaration. Namespace constants and unwritten static fields share
  the same behavior. An earlier `f32` constant contributes its recorded compile-time value,
  which need not reproduce its GPU builtin expression. The editor now gives `Math` constants
  the compiler's `f32` type, while literal `f64` contexts retain their double values.

- **Portable fusion identities** (change 0122, #805). `hostFace` accepts an exact `origin`
  independent of its source `fileName`. Vite's opt-in `originNamespace` combines a package
  namespace with each module's path relative to the project root. Distinct packages need
  distinct namespaces. Defaults, source paths and shader behavior remain unchanged.

- **The subgroup variant of a kernel function's WGSL** (change 0119, stage 1). A kernel function
  whose loop reduces a `u32` or an `i32` with any operator, or an `f32` with `min` or `max`, or
  scatters into an integer array with a write a lane makes at most once, gets a second text
  beside its WGSL, `wgslSubgroup` on the face (and `wgslSubgroupInteger` when the module emulates
  `f64`), in which each subgroup folds first with the subgroup function of the operator: a
  reduction takes one barrier in place of the tree's eight, and a scatter folds the lanes that
  share a key before one lane adds. The text needs the `subgroups` feature; the bits it writes
  are the tree's and the atomics', so a float sum stays on the tree in both texts. The face marks
  each loop the variant folds (`subgroupFold`). Measured on Tint (Chrome for Testing 153,
  SwiftShader, subgroup size 4): both texts of a `u32` sum, an `i32` `min`/`max` pair and two
  histograms compile and write equal bits. Nothing an author writes changes; the runtime's
  selection of the text is the next stage.
- **The runtime selects the subgroup variant by feature and probe** (change 0119, stage 2). When
  a WebGPU device opens, through `createDevice()` or on the call layer's first call, and the
  adapter has the `subgroups` feature, the call layer requests it (never requires it) and runs a
  known-answer probe: one workgroup of 256 lanes folds a reduction and a scatter in the exact
  shape the variant emits, and the host compares the folds with their answers. Where the probe
  passes, every kernel call of that owner dispatches the subgroup variant of a face that has one;
  where it fails, or the feature is absent, or `createDevice({ subgroups: 'off' })` keeps it
  off, the call runs the tree text. `device.info.subgroups` records what the probe saw: the
  adapter's size range, the subgroup size and count one workgroup had, and whether a subgroup's
  lanes were consecutive. `device.statistics.variants` names the text the last call of each
  kernel function dispatched, `'subgroup'` or `'tree'`. Measured on SwiftShader (subgroup size 4) by the `subgroup-folds` journey: a sum, a histogram and a min/max pair over 1000 integers
  write the bits the plain-JavaScript reference computes.
- **The rules of the subgroup variant** (change 0119, stage 3). Rule 8.22 names the variant of a
  reduction and a scatter and the operators it is emitted for; Rule 10.2 keeps a feature a
  variant alone needs out of `requiredFeatures`; Rule 11.23 (new) says what a variant is, that
  its bits are equal, and that the runtime selects it when a device opens by feature and probe.
  Surface §38, §65 and §69 and the authoring guide describe it. The proposal's draft called the
  rule 11.22, which change 0107's numerical contract took first.
- **The numerical contract of change 0107 is withdrawn before any release** (change 0131; Rule 6.7,
  Rule 9.6, Rule 11.22, surface §3, §38 and §78). `numerics(...)`, the `numerics` option of a stage
  call, the classes `finite-math` and `reassociate`, `TS8078` (retired, never reused),
  `FuncDecl.numerics`, the exported type `NumericsClass` and the determinism report's `contract`
  rows are gone, with the passes that served them; §9.3 loses its `contracts | numerics` row. No
  official release had the construct, so no migration release follows (Rules 13.9 and 13.10 bind
  an official release; OD-6). Rule 11.22 now says that no source construct
  opts a function into a floating-point rewrite, and that the optimizer applies a rewrite a NaN,
  an infinity or the sign of a zero can observe only where it proves the rewrite exact. A
  leftover `numerics(...)` is `TS8004` in both halves; `workgroup_size` takes no options, and a
  third argument to it is `TS8028` in both halves. The default `-O2` output does not change.
- **The subgroup built-in functions and values** (change 0117; Rule 11.21, surface §50 and
  §77). The 21 functions of WGSL's `subgroups` extension (`subgroupAdd`, `subgroupBallot`,
  `subgroupElect`, `subgroupBroadcast` and the rest) and the built-in values `subgroup_id` and
  `num_subgroups` are authorable, with WGSL's signatures from `core.def` through the overlay. A
  call derives `enable subgroups;` and the host feature, as the two existing built-in values do.
  On the CPU oracle and on GLSL ES 3.00 a subgroup is one invocation, so a program stays usable
  on WebGL2; the determinism report lists a float fold as `order` and a float broadcast or
  shuffle as `target`. The front end refuses an argument no row takes, a computed
  `subgroupBroadcast` lane, a vertex entry and a call outside uniform control flow, each in a
  sentence. `examples/subgroup-reduce.shade.ts` is the use #536 asked for. No code or export is
  added; `subgroupMatrix*`, the `quad*` functions and `@subgroup_size` stay out.
- **Each group of a `fuse` report names the tier it ran on** (change 0118; Rule 11.13, surface
  §71). Every group of `FuseReport.groups` has `tier`, `'webgpu'`, `'webgl2'` or `'cpu'`, and the
  plan's `tier` stays the best of them. A group that ran on a later tier than its plan's, and that
  the planner gives no other reason, says why in `why`: `b runs on the CPU, ` or
  `b runs on WebGL2, `, then the reason of each tier of the owner's policy before its own, in the
  words the `Error` of a call that no tier can run gives that tier. With
  `configure({ prefer: ['webgl2', 'cpu'] })` a reduction says `total runs on the CPU, it runs on
the CPU, loop 1 reduces, which WebGL2 has no workgroup memory for`. The plan settles each call's
  tier with the checks the call layer runs (`tierFit` and `entryTierFit`, one place for each
  reason), a WebGL2 program the driver refuses among them. So a call that WebGPU refuses after the
  device check (a texture of the CPU tier's memory, stores or a device-held range past the device's
  storage buffers, pushes after a held length that only the CPU tier starts from) reports the tier
  it ran on and no `workgroupShapes`. `mergeReports` keeps each group as its report held it. A
  host or a test that writes a `FuseReport` literal by hand adds `tier` to each group. The tier
  checks and the sentence add code to the call layer and the executor, so four caps of
  `scripts/bundle-budget.json` take the measured gzip sizes, single file: `typeshade/runtime`
  149,943 to 150,134 (+191), `typeshade/fuse` 111,283 to 111,461 (+178), `typeshade/algorithms`
  47,986 to 48,084 (+98) and `typeshade/random` 31,816 to 31,901 (+85). The split totals of the
  runtime and fuse move from 151,804 to 152,037 and from 111,762 to 111,902, and the runtime's
  split initial from 36,465 to 36,469; the floors and `typeshade/emit` do not change.

### Deprecated

- **A built-in value's written type** (change 0135, decision D1.2). `builtin<"vertex_index", u32>`,
  a type that WGSL fixes, compiles with a `TS8028` warning that names `builtin<"vertex_index">`
  and `tshc migrate`, which rewrites it. The release after this one refuses the written type.

### Changed

- **The values of `interpolate` and `blend_src` are read through type aliases, a union and a form not supported yet are refused, and a quoted member name is the same member** (change 0167, Amendment A3; Rule 6.6; surface §53; fixes #2024). Before, `type Flat = "flat"`, `{ interpolate: Flat }` was refused with the sentence that says the value is not a string, an alias in the sampling place of a pair was dropped with no word, `{ blend_src: Z }` with `type Z = 0` was refused by a sentence about slots, a `blend_src` union was dropped with no word, and `{ "interpolate": "flat" }` and `{ "blend_src": 1 }` were dropped with no word. Now an alias that the program declares or imports, a chain, a parenthesised type, a pair of aliases, an alias of the whole pair and `readonly` on a pair read as the value they resolve to, and give the module of the literal form. A `blend_src` that resolves to `0 | 1` gets one `TS8028` (text TB1), another type one `TS8028` (TB2), and an indexed access, a conditional type, a `typeof` query or an enum member one `TS8028` that says it is not supported yet (TB3 for `blend_src`, TI3 for `interpolate`). A union of `interpolate` strings keeps its sentence. A refused `blend_src` value hides the slot sentences of its struct, and on a bare result it hides the bare-result sentence. The gap register gains G-49 to G-56, A-12 and A-13. No budget of `scripts/bundle-budget.json` changes.
- **The value of `invariant` is read through type aliases, and a value that resolves to `boolean` is refused in both halves** (change 0167, Amendment A2; Rule 6.6; surface §53). Before, `type Yes = true`, `{ invariant: Yes }` emitted no `@invariant` and no half said so, and `{ invariant: boolean }` was taken with no word and no option emitted. Now an alias that the program declares or imports, a chain of aliases and a parenthesised type read as the literal they resolve to: `true` is the promise and `false` is no option. A value that resolves to `boolean` (`boolean`, `true | false`, an alias of either) gets one `TS8028` in both halves. A wrong type or a cycle gets one `TS8028`, and a conditional type or a `typeof` query gets one `TS8028` that says it is not supported yet. The value is reported first on a `location<…>` result of a vertex or fragment entry, before `TS8020` or `TS8010`. The gap register gains G-48 and A-11. No budget of `scripts/bundle-budget.json` changes.

- **`src/rhi/webgl2.ts` no longer re-exports its parts** (series S13, #2048, `Change: none`). The
  minified `typeshade/runtime` is 10 bytes smaller, but the new module order compresses worse; the
  owner approved the rise on 2026-12-06 (single-file gzip bytes, budget and ceiling): 182177 to 182649, and split total 183742 to 184169 (measured in CI run 47637647376). The cumulative rise of
  `typeshade/runtime` bytes since
  `c4a12d3fa2d4847809eeba52a1278dbedee2346c` is 3951.

- **The facade `src/runtime/gl-draw.ts` is gone** (series S13, #2046, `Change: none`). Its importers
  and the coverage anchors name the modules of `src/runtime/gl-draw/` that declare each name. The
  changed module order moves the single-file gzip output, and the owner approved the rise on
  2026-12-06 (gzip bytes, budget and ceiling, old to new): `typeshade/runtime` 182171 to 182177,
  `typeshade/fuse` 125499 to 125502. The split bundles of `typeshade/runtime` shrink: initial
  52437 to 51346, total 183742 to 182946. The cumulative rise since
  `c4a12d3fa2d4847809eeba52a1278dbedee2346c`: `typeshade/runtime` bytes 3479, `typeshade/fuse` bytes 2435.

- **Series S13 of `docs/structure-refactoring-plan.md` starts** (#2045, `Change: none`). The
  tool `bun run reexports:remove` removes the named re-exports of the ordinary modules of one
  directory and points each importer at the declaring module; its first run removes the two of
  `src/runtime/resource.ts`. The changed import graph moves the gzip output of `typeshade/runtime`
  by one byte, and the owner approved the rise on 2026-12-06 (gzip bytes, old to new): budget
  split initial 52436 to 52437; budget and ceiling split total 183741 to 183742. The cumulative
  rise of the split total ceiling since `c4a12d3fa2d4847809eeba52a1278dbedee2346c` is 2939.

- **The determinism report no longer claims that `pack2x16float` is correctly rounded for every
  input** (issue #1941; Rule 11.2, Rule 1.3; surface §38). For an input outside the range of a
  16-bit float WGSL leaves the result indeterminate, so the oracle's value and a device's value may
  differ. An input in range keeps the claim. No code changes.
- **A float literal past the range of `f64` gets the refusal that `1e40` gets, in both halves**
  (issue #1950; Rule 5.4, Rule 12.7; surface §52). Before: `1e400` and `-1e400` passed the
  language service, and `compile()` failed with `TS8015` (`SD0017`, "literal cannot be spelled by
  the target"). After: both halves refuse them with `TS8003` and the sentence of `1e40`. The
  sentence shows the literal as written (`1e400 is outside the range of f32 (about ±3.4e38), and
there is no wider type here for it to take.`); a finite literal keeps its text (`1e+40 …`). A
  changed form: `const K: f64 = 1e400` was refused in both halves with "two finite f32 words"; it
  now gets the sentence of `const K: f64 = 1e40`. The bundle sizes did not move.

- **A crossed `clamp`, a division or remainder by a constant zero, a shift amount outside 0 to 31
  and an operation past the range of `f32` compile** (change 0168, Amendment A1; Rules 5.4, 7.4,
  11.27 and 12.6). Before: these forms were refused with `TS8003` in both halves, for example
  `Division by zero: "0" is 0 on every invocation`, `Crossed clamp bounds: the low bound 5 is above
the high bound 2 on every invocation` and `"1e30 * 1e30" is about 1e+60, outside the range of
f32`. After: in a function and in a compound assignment, each form has the value of its run-time
  form. `clamp(e, 2., 1.)` is `min(max(e, 2.0), 1.0)`. `x / 0` is `x` and `x % 0` is 0 where an
  operand has a declared integer type. `x << 40` is `x << 8` and `x << -1` is `x << 31`. `1. / 0.`
  and `exp(100.)` bind an operand to a `let` and are evaluated when the shader runs. At module
  scope an integer module constant or module variable folds (`1 << 40` is 256, `i32(7) / 0` is 7),
  and a float `clamp` of constants compiles. A float form that needs a run-time value stays refused
  there with the "not supported yet" sentence until F6. A kindless `const K: i32 = 7 / 0` and
  `clamp(5, 2, 1)` stay refused with the sentence of their valid neighbours (issue #1965). What
  stays refused: a float literal past the range of `f32` (`1e40`, `TS8003`, Rule 5.4). `TS8003`
  stays a code. The value of `1. % 0.` is NaN on WGSL and on the oracle and 1 on GLSL on
  SwiftShader (open work). The compile gate's const-bind leg gains the in-place and module-scope
  forms and the hand-written spellings that Tint must refuse. The bundle sizes did not move:
  `typeshade/runtime` 181937, `typeshade/emit` 126357 and `typeshade/fuse` 125499 bytes before and
  after. This entry is not a release note (OD-6).

- **A shift amount past the range of `u32` or `i32`, and a crossed `clamp` of local vector
  constants, compile** (change 0168, Amendment A2.3, D-b and D-j; Rules 7.4 and 12.6). Before:
  `1 << ((1<<30)*4)` in a function, in a compound shift (`x <<= (1<<30)*4`) and at module scope
  was refused with `TS8003` "The value has to fit: 4294967296 is outside u32, which holds 0 to
  4294967295 (§13)." in both halves;
  `clamp(uv, lo, hi)` over `const lo = vec2(1., 0.)` and `const hi = vec2(0.5, 1.)` emitted a
  run-time `clamp`. After: the amount is `amount & 31`, which is the
  value of JavaScript (`1 << ((1<<30)*4)` is 1), and the clamp with bounds proved crossed through
  local vector constants is `min(max(uv, lo), hi)` at every level, as the literal form is. A vector
  constant that is written to later keeps `clamp`. No sentence, code or name changes. The bundle
  sizes did not move: `typeshade/runtime` 181937, `typeshade/emit` 126357 and `typeshade/fuse`
  125499 bytes before and after.

- **The module-constant sentence no longer says "with a non-zero divisor"** (change 0168,
  Amendment A2.4). Before: a module const or a static field that is not constant got "... a
  constructor over those, or arithmetic over those with a non-zero divisor. It may call ...", and
  the clause was false: a divisor of zero is not what the rule refuses. After: "... a constructor
  over those, or arithmetic over those. It may call ...", in both halves, for `Module const "K"`
  and `Static field "S.K"`. No code or name changes. The bundle sizes did not move.

- **A bare entry result that carries an attribute it cannot hold is refused in both halves**
  (change 0167; Rule 6.6; surface §3 and §53). Breaking: a program that wrote one of the three
  forms now gets an error. Before: all three compiled with no diagnostic and the compiler dropped
  what the author wrote. `@vertex vs(): location<3, vec4>` emitted `-> @builtin(position) vec4<f32>`;
  `@fragment fs(): location<0, vec4, { invariant: true }>` and `builtin<"frag_depth", { invariant:
true }>` dropped the option; `@fragment fs(): builtin<"position">` emitted `-> @location(0)
vec4<f32>`. After: a location on a vertex result is `TS8020` (`"vs" is a vertex entry, so it
returns the position, and a value is the position or a location, never both. The result is written
location<3, …>. Return a vec4 for the position, or a struct with a field typed builtin<"position">
and a field typed location<3, vec4>.`); `{ invariant: true }` on a bare result that is not the
  position of a vertex entry is `TS8010` with the sentence of the struct path; a fragment result
  that is a built-in WGSL does not give a fragment output (`position`, `vertex_index`,
  `clip_distances` and the others) is `TS8025`, as on a struct field. A result with two mistakes
  gets one diagnostic. Rule 6.6 gains the sentence that `invariant` is an option of
  `builtin<"position">` only. `builtin<"position", { invariant: true }>` on a vertex entry, a
  `location<n, T>` fragment result, `builtin<"frag_depth">` and `builtin<"sample_mask">` stay valid.

- **A constant call outside a builtin's domain, written in a function, compiles** (change 0156, step
  4 of 4; decisions D8 and D12; Rule 11.27). Before: `sqrt(-1.)`, `(-2.) ** 0.5`, `log(0.)`,
  `acos(1.5)`, `normalize(vec2(0., 0.))`, `smoothstep(0.25, 0.25, uv.x)` and the other calls of class
  D were refused in both halves with `TS8003`: `"sqrt(-1.)" is outside the domain of sqrt: -1 is
below 0. WGSL evaluates a call whose arguments are all constant when it creates the shader, and
refuses this one. It has no value to write; change the argument.` The same constants passed
  through a helper compiled. After: the call compiles in both halves and is evaluated when the
  shader runs. `sqrt(-1.)` is `let _c2 = -1.0;` and `sqrt(_c2)`; `smoothstep(0.25, 0.25, uv.x)` is
  `f32((uv.x > 0.25))`. A module constant or a module variable whose initializer is such a call stays
  refused with `TS8003` (decisions D12 and D26). Its sentence now ends "A module constant with such a
  call is not supported yet. The call compiles inside a function, where it is evaluated when the
  shader runs.", or "A module variable …" for a `let` at module scope. The refusals that
  stay are unchanged: the range sentence (`exp(100.)`), a division by a constant zero, a shift
  amount, crossed `clamp` bounds and `TS8016`. `TS8003` stays a code. The compile gate's const-bind
  leg gains a program of 18 class D calls written in the entry and 13 neighbours inside the domain,
  which Tint and WebGL2 accept. No golden changes and no bundle budget changes.

- **`smoothstep` with equal edges has one value: 1 where `x` is above the edge, 0 elsewhere** (change
  0156, step 3 of 4; Rule 11.27, decisions D4, D5, D13 to D16, D22 to D25). Before: `smoothstep(lo, hi, x)`
  with `lo == hi` was NaN at `x == lo` on the oracle, and Tint refused the constant form (`smoothstep
called with 'low' (0.25) equal to 'high' (0.25)`), also through a helper. After: edges that are
  constant and equal in every component write `f32(x > lo)` and no `smoothstep`; constant edges that
  differ keep the bare call; any other call goes through `_smoothstep_f32`, `_smoothstep_vec2`,
  `_smoothstep_vec3` or `_smoothstep_vec4`, written once for each operand type (WGSL `select`, GLSL
  ES 3.00 ternary for a scalar and `mix` with a `bvec` for a vector). A module constant and a local
  that the optimizer bound to a constant count as constant edges. The oracle gives the same value. `grad` of `smoothstep` is 0 at equal edges (decision D22); it was NaN.
  The 0.25 / 0.25 call, `band(0.25, 0.25, uv.x)`, was a Tint refusal and is now `f32((uv.x > 0.25))`.
  The lint rule `smoothstep-edge-order` (`SD0108`) no longer reports equal edges and reports crossed
  edges only (decision D23). The rule's sentence covers `f32` operands; an `f16` `smoothstep` is a
  follow-up. Budgets of `scripts/bundle-budget.json` rise to the sizes measured on this branch merged
  with `main` `b3a9abbe`, gzipped: `typeshade/runtime` `bytes` 180805 to 181426 and `split.total`
  182476 to 183077; `typeshade/emit` `bytes`, `split.initial` and `split.total` 125811 to 126357;
  `typeshade/fuse` `bytes` 124367 to 124933 and `split.total` 124858 to 125450; `typeshade/random`
  `bytes` 52782 to 52789. The owner raised the ceilings of `scripts/bundle-ceiling.json` to the same
  measured numbers on 2026-12-02 ("승인"): `typeshade/runtime` `bytes` 180805 to 181426 and
  `split.total` 182611 to 183077; `typeshade/emit` 125895 to 126357; `typeshade/fuse` `bytes` 124367
  to 124933 and `split.total` 124888 to 125450.
- **The `typeshade/emit` bundle budget rises by 82 bytes, from 125563 to 125645** (bytes,
  `split.initial` and `split.total`, gzipped). The GLSL ES 3.00 storage emulation now reads a single
  struct (`storage<{ a: f32; b: vec2 }>` or a named struct) through the data texture, as OD-11 asks
  of the WebGL2 tier; it was `TS8015` before. The new number is the measurement of
  `bun scripts/bundle-boundary.ts` on this branch merged with `main` `bcef78c9`, under the ceiling
  of `scripts/bundle-ceiling.json` (125895). The owner approved the rise in the conversation on
  2026-12-02 ("승인").

- **A constant call nested in another is bound when the target refuses it, and so is a vector
  `bitcast` of an infinity or a NaN** (change 0156, decision D21, deviation (g); draft, measured for
  size). Before: `h(0.)` with `h(a) = sqrt(sin(a) - 2.)`, `g(4.)` with `g(a) = acos(sqrt(a))`,
  `q(0.)` with `q(a) = 1. / sin(a)`, `p(1.)` with `p(a) = (cos(a) + 3.) * 3e38 * 10.` and
  `bitcast<vec2>(vec2u(0x7f800000, 0)).x` reached the WGSL as written, and Tint refused each. After:
  the evaluator of `settleConstExprs` reads a float call and a float operator over constants, in an
  exact mode and in an `f32` mode, and binds one operand when either mode gives a value that the
  target refuses (`let _c1 = (sin(0.0) - 2.0);` and `sqrt(_c1)`). A checked call or a float operator over a
  builtin that has no value in the pass is bound too, and the `Math` functions the evaluator reads
  are an allowlist. A call that Tint accepts keeps its text: no golden changes.
  The bundle budgets rise to the measured sizes (gzip bytes, on this change merged with `main`
  `5b0bedb6`): `typeshade/runtime` `bytes` 180637 to 180805 and `split.total` 182309 to 182476;
  `typeshade/emit` `bytes`, `split.initial` and `split.total` 125645 to 125811; `typeshade/fuse`
  `bytes` 124180 to 124367 and `split.total` 124694 to 124858. Two ceilings of
  `scripts/bundle-ceiling.json` rise to the measured sizes by the owner's decisions of 2026-12-02
  ("승인", then "추천대로" for the 168 bytes): `typeshade/runtime` `bytes` 180637 to 180805, and
  `typeshade/fuse` `bytes` 124297 to 124367. No other ceiling changes.

- **A constant operand that Tint evaluates when it creates the shader is bound to a `let`** (change
  0156, step 2 of 4; Rule 11.27; #1876). Before: a constant passed through a helper (`root(-1.)`
  with `root(a) = sqrt(a)`, `new R(-1.).root()`, `mul(3e38, 10.)`) reached the WGSL as
  `sqrt(-1.0)` or as the literal `3e+39`, and Tint refused it; ANGLE folded `pow(-2.0, 2.0)` to 0.
  Twelve calls the author writes in the entry (`length(vec2(3e38, 3e38))`, `mix(0., 3e38, 3.)`,
  `ldexp(uv.x, 200)`, `quantizeToF16(1e10)`, `bitcast<f32>(u32(0x7f800000))` and seven more) compiled
  in both halves and Tint refused them. After: `settleConstExprs` binds one constant operand of such
  an operation to a `let _cN` at the top of the function (a local variable in GLSL ES 3.00), so
  `sqrt(-1.0)` is `let _c1 = -1.0;` and `sqrt(_c1)`, and `constFold` keeps `3e+38 * 10.0` in place of
  `3e+39`. The operation is evaluated when the shader runs; `pow(-2.0, 2.0)` through a helper is 4 on
  WebGL2. The classes are a builtin outside its domain, a result no `f32` holds, one constant
  argument that Tint checks (`ldexp`, `extractBits`, `insertBits`, an index), and the `f16` and bit
  pattern calls. No golden changes. The author's source does not change. The refusals that stay are
  unchanged: the range sentence, a division by a constant zero, a shift amount, crossed `clamp`
  bounds, `TS8016`, and `TS8003` for a class D call written in the call (a later step of 0156
  removes it). `smoothstep` with equal edges through a helper is still refused by Tint until step 3.
  The compile gate gains a const-bind leg that judges the helper forms and the twelve forms on Tint
  and WebGL2, and hands Tint the text that was emitted before. The bundle budgets rise to the
  measured sizes (gzip bytes): `typeshade/runtime` `bytes` 179792 to 180637 and `split.total` 181628
  to 182309; `typeshade/emit` `bytes`, `split.initial` and `split.total` 124800 to 125563;
  `typeshade/fuse` `bytes` 123346 to 124180 and `split.total` 123982 to 124694. The ceiling of
  `typeshade/runtime` `bytes` in `scripts/bundle-ceiling.json` rises from 180484 to 180637, the
  measured size, by the owner's decision of 2026-12-02 ("승인"); no other ceiling changes.

- **A `blend_src` option on a bare fragment result is refused** (change 0157; surface §3 and §53).
  Before: `fs(): location<0, vec4, { blend_src: 1 }>` compiled with no diagnostic, and the option
  was dropped: `-> @location(0) vec4<f32>`, with no `@blend_src` and no
  `enable dual_source_blending;`. After: both halves report `TS8028` on the `blend_src` member.
  The sentence names the entry and the number written, and tells the author to return a struct
  that declares `{ blend_src: 0 }` and `{ blend_src: 1 }`. The struct pair is unchanged. A bare
  vertex result is unchanged. Tint was not run: the gate's adapter has no `dual-source-blending`
  feature.

- **Bundle budgets follow the M3 batch 3 splits** (structure refactoring, PR #1873: #1863, #1868,
  #1869, #1872, #1871). Their tool-made pure moves grow three bundles in gzip bytes:
  `typeshade/runtime` 179787 to 179792, `typeshade/emit` 124662 to 124800 (split initial and total
  the same), and `typeshade/fuse` 123335 to 123346, measured at `origin/main` `fab39933` merged with
  `refactor/m3` `1af4e5d4`. Each stays under its ceiling in `scripts/bundle-ceiling.json` (180484,
  125895 and 124297).

- **Bundle budgets follow the split of `core/passes/fp64-lower.ts`** (structure refactoring M3,
  PR #1868). Its tool-made pure moves put the pass into eight modules, and two bundles grow in
  gzip bytes: `typeshade/runtime` 179770 to 179787 and `typeshade/fuse` 123324 to 123335,
  measured at `origin/main` `e62b8e29` merged with #1868 head `b8cf0fbe`. Both stay under their
  ceilings in `scripts/bundle-ceiling.json` (180484 and 124297).

- **A list above 4294967295 bytes, and a list of 65536 elements or more outside storage, are
  refused** (bug fix, `Change: none`; Rules 12.6 and 13.3). The front end accepted what Tint
  refuses. Before: `let p: array<f32, 65536>;` compiled, and so did the same list in a
  `workgroup<…>`, a `uniform<…>`, a module constant, a local constant, a result type, or a struct
  that sits there (a class constructor gives its struct back as a result). Tint answered
  `array count (65536) must be less than 65536`. A list in `storage<…>` above 4294967295 bytes,
  such as `array<f32, 1073741824>`, compiled too, and so did a struct above that size. Tint
  answered `array byte size (0x100000000) must not exceed 0xffffffff bytes`. The editor reported
  no error. After: both halves report `TS8002`. The sentences are
  `array<f32, 65536> has 65536 elements, and a list outside storage holds at most 65535: larger lists are not supported yet outside storage<…>.`,
  the same with `S holds array<f32, 65536>, which has …` for a struct,
  `array<f32, 1073741824> takes 4294967296 bytes, and a list takes at most 4294967295.` and
  `S takes 4294967296 bytes, and a struct takes at most 4294967295.` The limits are Tint's.
  A list of 65535 elements, a list in `storage<…>`, a field of a struct that only storage holds,
  a list whose length an override gives and a parameter keep compiling. A program that Tint
  accepted still compiles, except a function that returns a list of 65536 elements or more out of
  storage and that the optimizer inlines.

- **A bare fragment result takes the location it states** (bug fix, `Change: none`; Rules 6.6 and
  12.6). The front end wrote `@location(0)` for every bare fragment result and dropped the written
  number. Before: `fs(): location<3, vec4>` compiled to `-> @location(0) vec4<f32>`, and
  `location<-1, vec4>` and `location<2147483648, vec4>` compiled too. `reflect()` and the editor
  hover said 0. After: `location<3, vec4>` compiles to `-> @location(3) vec4<f32>` and to
  `layout(location = 3) out vec4`, and `reflect()` and the hover say 3, as the struct field
  `c: location<3, vec4>` does. An invalid number reports `TS8028` in both halves, with the sentence
  of the struct field: `@location takes one non-negative integer literal: @location(0).` for `-1`
  and `0.5`, and `@location takes one integer literal from 0 to 2147483647: @location(0).` above
  the bound. `location<0, vec4>`, an unwritten type and an inferred result keep `@location(0)`.
  Tint accepts the emit for 0, 1, 3 and 2147483647.

- **The largest finite `f32` is defined once, and one bundle budget rises** (internal cleanup,
  `Change: none`). `3.4028234663852886e38` had five definitions under three names:
  `MAX_F32` of `src/compiler/ts/lower/expression.ts` and of `src/compiler/ts/loop-bound/const-proofs.ts`,
  `F32_MAX` of `src/core/overrides.ts` and of `src/core/kernel-tree.ts`, and `F32_MAX_VALUE` of
  `src/core/passes/kernel-lower/reductions.ts`. All five are now `F32_MAX` of `src/core/f32-max.ts`,
  and `src/compiler/ts/overrides.ts` imports it from there. No author-facing name or behaviour
  changes. Measured on `origin/main` at `9810dcc9cfeb870de5f0aa7ce7ffa771607a75d8`, one number of
  `scripts/bundle-budget.json` (gzip bytes) rises to the measured number: `typeshade/random`
  `bytes` 52772 to 52782 (+10; ceiling 53268). The owner approved on 2026-12-01 a rise of at most
  40 bytes in total for this cleanup, so +10 is inside it. No other number changes. Measured
  before and after, the bundles that shrank: `typeshade/runtime` `bytes` 179680 to 179662 (-18)
  and `split.initial` 52224 to 52217 (-7); `typeshade/algorithms` `bytes` 71386 to 71376 (-10);
  `typeshade/fuse` `split.initial` 17770 to 17768 (-2) and `split.total` 123974 to 123966 (-8).
  `typeshade/emit` is unchanged.

- **A constant negative index of a runtime-sized array is refused** (bug fix, `Change: none`;
  Rules 12.6 and 13.3). The front end checked a constant index only against a compile-time bound,
  so an array with none accepted `-1`, and Tint refused the WGSL with `index -1 out of bounds`.
  Before: `dst[0] = src[-1];` on `storage<array<f32>>` compiled to `src[-1]`, and so did a write,
  a compound assignment, `atomicAdd(bins[(-1)], 1)` and an index through `const I = -1`. After:
  all report `TS8016`, `Index -1 is out of range: an index cannot be negative.` in `compile()` and
  in the editor. A fixed-size array keeps `Index -1 is out of range for length 4.` `src[0]`,
  `src[2147483647]` and an `i32` variable index still compile.

- **A WebGPU readback reads the mapped range once, and two bundle budgets rise**
  (`Change: none`, a performance change of the call layer). `src/core/gpu-readback.ts` runs the
  reader on the mapped range before `unmap()`, instead of copying the range into a new
  `ArrayBuffer` first, and destroys the staging buffer also when `mapAsync` rejects. An `f32`
  readback of 1,000,000 elements takes 0.184 ms on the host side (was 1.403). Numbers of
  `scripts/bundle-budget.json` (gzip bytes) move to the measured number of
  `bun scripts/bundle-boundary.ts` on `origin/main` `3849f3b3` merged with the branch:
  `typeshade/algorithms` `bytes`
  71366 to 71386 and `typeshade/random` `bytes` 52771 to 52772. No number reaches
  `scripts/bundle-ceiling.json`.
  The owner approved the merge of this work, with its budget rise, on 2026-11-30: "여기서 진행된건
  모두 머지 승인합니다".
- **The program runtime no longer carries the compiler's half of the call layer into a page.**
  `core/host-entry.ts` and `core/resident.ts` lend the parts the runtime uses to new modules
  (`core/host-entry/layout-types.ts`, `layout.ts`, `device-view.ts`, `core/resident/registry.ts`,
  `kind-decision.ts`); both files re-export every moved name, so no import path, name or type
  changes. A page that loads the runtime eagerly and the compiler lazily (Vite/Rollup) now ships an
  eager chunk of 73,885 bytes raw and 25,308 gzipped, down from 109,693 and 36,964; the runtime alone
  is 68,249 and 23,155. `scripts/bundle-boundary.ts` gains an eager-runtime check that fails when a
  compiler-only module over 1,000 bytes lands in that chunk, or the chunk exceeds the runtime alone
  by more than 6,000 raw bytes. The owner approved the rise of three single-file budgets on
  2026-12-01 ("승인"), each to the measured size and under its ceiling in
  `scripts/bundle-ceiling.json`: `typeshade/runtime` 179651 to 179685, `typeshade/fuse` 123272 to
  123324, `typeshade/algorithms` 71317 to 71366 gzip bytes. Each new module adds a wrapper in Bun's
  single-file output.

- **An integer override's default outside its 32-bit range is refused on the declaration** (bug
  fix, `Change: none`; Rules 12.5 and 12.7). `docs/use-typeshade-surface.md` says that an `i32` or
  `u32` override's default is a whole number inside its 32-bit range, checked on the declaration.
  The front end checked the whole number and the sign, not the range. `compile()` then failed in
  the writers with `TS8015` ("Backend emit failed … literal cannot be spelled by the target"), and
  the editor reported no error. Before: `const N: override<u32> = 4294967296;` gave `TS8015` in
  `compile()` and nothing in the editor. After: both report `TS8014`,
  `override "N" is u32; its default must be inside 0 to 4294967295.` An `i32` default is held to
  -2147483648 to 2147483647 the same way. The source-mutation differential found the difference
  (`src/testing/source-mutation-differential.test.ts`).

- **A workgroup size that no WGSL text can carry is refused** (bug fix, `Change: none`; Rules
  12.6 and 13.3). The front end accepted what Tint refuses. Before: `@compute([64, 1e40, 1])`
  compiled to `@workgroup_size(64, 1e+40)` and `@compute([64, 1, 4294967296])` to
  `@workgroup_size(64, 1, 4294967296)`. Tint answered `'@workgroup_size' argument must be a
constant or override-expression of type ...` and `value 4294967296 cannot be represented as
'i32'`. The editor gave only the `TS8026` warning. After: both halves report `TS8037`,
  `compute takes an array of one to three whole numbers, "@compute([64, 1, 1])"; "[64, 1e40, 1]"
is not a workgroup shape: a size written as a number is at most 2147483647.` A product of
  constant sizes above 4294967295, such as `[65536, 65536, 1]`, is refused the same way (`: the
sizes multiply to at most 4294967295`); an override size is not counted, as Tint does not count
  it. `@workgroup_size([2147483648])` of a kernel gets the existing `TS8037` sentence. A module
  constant of `u32` or `i32` keeps any value of its type, and a size over the default device limit
  keeps its `TS8026` warning. The 12 mutants of `KNOWN_REFUSALS` with the cause
  `workgroup-size-literal` are refused by `compile()`, and the list is empty.

- **A `@location` number above 2147483647 is refused** (bug fix, `Change: none`; Rules 12.6 and
  13.3). The front end accepted what Tint refuses. Before: `uv: location<4294967296, vec2>`
  compiled to `@location(4294967296)`, and `1e40` to `@location(1e+40)`. Tint answered `error: value
4294967296 cannot be represented as 'i32'`. The editor reported no error. After: both halves
  report `TS8028`, `@location takes one integer literal from 0 to 2147483647: @location(0).` The
  bound is the same for a vertex input, an inter-stage field and a fragment output. `-1` and `0.5`
  keep their sentence. A program that Tint accepted still compiles.

- **An `f32` override's default outside the range of `f32` is refused on the declaration** (bug
  fix, `Change: none`; Rules 12.6 and 13.3). The front end accepted what Tint refuses. Before:
  `const WG: override<f32> = 1e40;` compiled to `override WG: f32 = 1e+40;`, and Tint answered
  `error: value 1e40 cannot be represented as 'f32'`. The editor reported no error. After: both
  halves report `TS8014`, `override "WG" is f32; its default must be inside the range of f32.` The
  bound is the one that a constant `f32` literal already has (3.4028234663852886e38), so `3.4e38`
  still compiles and `3.5e38` is refused, as Tint does. A program that Tint accepted still
  compiles.

- **The length of `array<T, N>` above `2147483647` is refused where the type is read** (bug fix,
  `Change: none`; Rules 12.6 and 13.3). The front end accepted what Tint refuses. Before:
  `let tile: workgroup<array<u32, 4294967296>>;` compiled to `array<u32, 4294967296>`, and Tint
  answered `value 4294967296 cannot be represented as 'i32'`; `1e40` gave the same with 'f32'. In
  `examples/gallery/clip-planes/clip-planes.shade.ts` a `builtin<"clip_distances", array<f32,
4294967296>>` made `compile()` throw `RangeError: Array length must be a positive integer of safe
magnitude`. After: both halves report `TS8002`, `array<T, 4294967296> is not a list. A list's
length is a whole number from 1 to 2147483647; ...`, in every position of an array type. The
  bound is the `i32` that WGSL gives a length. A program that Tint accepted still compiles.

- **A compound assignment no longer takes a float-written whole literal as an integer** (bug
  fix, `Change: none`; Rule 5.5, owner decision of 2026-12-01). Rule 5.5 lets a float-written
  whole literal take an integer type in a declaration only. `j += 1.` on an `i32` was accepted,
  while `j = 1.` and `j = j + 1.` were refused. The fix covers `+=`, `-=`, `*=`, `/=`, `%=`, `&=`, `|=`, `^=`, `<<=` and `>>=` on a
  variable, a field, an array element and a vector component, and the step of a `for` header. An
  author's program that compiled may now be refused with `TS8003`. Before:
  `let j: i32 = 0; j += 1.;` and `for (let i: i32 = 0; i < 4; i += 1.)` compiled. After: both are
  refused with "cannot += i32 and f32"; write `j += 1;` and `i += 1`. `let j: i32 = 1.;` still
  compiles. A step written `i += (1.5 + 1.5)` is refused the same way.

- **`src/core/backends/wgsl.ts` is split, and four bundle numbers rise** (internal cleanup and
  tool-made moves, `Change: none`; refactor milestone M1, #1745). The banned comments of
  `wgsl.ts` go first; the file still had 429 lines, so `bun scripts/move-declarations.ts` moves
  its spelling helpers to `src/core/backends/wgsl/spelling.ts` and its capability profile to
  `src/core/backends/wgsl/capability-profile.ts` (each move checked pure with the checker of
  `main`). The two new modules raise four numbers of `scripts/bundle-budget.json` (gzip bytes) to
  the numbers that `bun scripts/bundle-boundary.ts` measures on the batch: `typeshade/runtime`
  `bytes` 179638 to 179651 (+13) and `split.total` 181541 to 181547 (+6); `typeshade/fuse`
  `bytes` 123270 to 123272 (+2) and `split.initial` 17766 to 17770 (+4). Each is under 0.2% of
  the number on `main` and under its ceiling in `scripts/bundle-ceiling.json` (`CLAUDE.md`,
  Merging: a rise because a pure move adds modules). No other number changes.

- **The WebGL2 compute executor's pass loop runs over a `RunState`, and the runtime bundle budget
  rises** (internal cleanup, `Change: none`). The twelve mutable locals that the pass callbacks of
  `runGlCompute` closed over are now fields of `RunState` (`src/core/gl-compute/run-state.ts`),
  passed to `memory-io.ts`, `record-read.ts`, `invocations.ts`, `draw-pass.ts`,
  `scatter-pass.ts` and `atomic-resolve.ts`. `src/core/gl-compute.ts` goes from 395 to 131
  lines. No author-facing name or behaviour changes; GL call order is unchanged. Two numbers of
  `scripts/bundle-budget.json` (gzip bytes) rise to the measured numbers: `typeshade/runtime`
  `bytes` 179467 to 179638 (+171) and `split.total` 181351 to 181541 (+190). The owner approved on
  2026-11-30 ("승인") a rise of at most +206 and +221 over the budget of `main`.

- **A struct array packs without a path string per element, and two bundle budgets rise**
  (`Change: none`, a performance change of the call layer). `pack` of `src/core/host-entry.ts`
  builds no `path[i]` or `path.field` string on the path that passes; a refused element is packed
  once more with its real path, so every refusal keeps its text. A struct array of 1,000,000
  elements packs in 138.8 ms (was 343). Two numbers of `scripts/bundle-budget.json` (gzip bytes)
  move to the measured number of `bun scripts/bundle-boundary.ts` on `origin/main` `ddaa52ac`
  merged with the branch: `typeshade/runtime` `bytes` 179431 to 179467 and `typeshade/fuse`
  `bytes` 123244 to 123270. No number reaches `scripts/bundle-ceiling.json`. The owner approved
  the merge of this work, with its budget rise, on 2026-11-30: "여기서 진행된건 모두 머지 승인합니다".
- The owner approved on 2026-11-30 a rise of the `typeshade/runtime` budget for the internal
  cleanup that folds single-importer files into their importer (#1718). Measured on the merge with
  #1727: `typeshade/runtime` `bytes` 179413 to 179431 and its split total 181289 to 181351
  (`scripts/bundle-budget.json`, gzip bytes, measured on CI).

- **The WebGL2 compute executor splits into parts, and the runtime bundle budget rises**
  (internal cleanup, `Change: none`). `runGlCompute` moves four parts into
  `src/core/gl-compute/`: `resources.ts`, `inputs.ts`, `record-store.ts` and `uniform-buffers.ts`.
  `src/core/gl-compute.ts` goes from 500 to 395 lines. No author-facing name or behaviour
  changes. The wrapper of four new modules moves two numbers of `scripts/bundle-budget.json`
  (gzip bytes): `typeshade/runtime` `bytes` 179215 to 179413 and `split.total` 181081 to 181289.
  Each new number is the measured number of `bun scripts/bundle-boundary.ts`; the other bundles
  and `split.initial` do not change, and no number reaches `scripts/bundle-ceiling.json`. The owner
  approved the rise on 2026-11-30: "승인".

- **The manifest and `reflect()` carry `emittedGlsl` on every binding and override** (change 0151,
  stage 1, Rules 3.4 and 11.10). `emittedGlsl` equals `emitted` where the two targets spell the
  name alike, and its type is `string`. A WebGL2 host reads `emittedGlsl` and picks nothing:
  `glslNameOf` and its file are gone. `PACK_SCHEMA` is 3: a runtime refuses a schema-2 manifest, so
  a host regenerates a stored manifest. Cost to a host: a manifest grows by 0.24% plain and 0.26%
  gzip over the 121 packable examples (measured by the proposal). A host that reads
  `emittedGlsl ?? emitted` keeps working on a schema-3 manifest. Baked again:
  `src/random/face.ts`, `src/algorithms/face.ts` and `src/__api__/surface.md`. Measured bundle
  budgets move (`scripts/bundle-budget.json`, gzip bytes), measured on this branch merged with
  `origin/main` at `ce81d83`: `typeshade/runtime` split initial 52237 to 52245. The split total
  (181073), the single bundle (179133) and `typeshade/emit` stay under their budgets. The records of the draw, handle and kernel loop that read `glsl ?? name`
  follow in stage 2.

- **The records of the generated host module carry `glsl` only where WebGL2 looks a name up** (change
  0151, stage 2, amendment A2, Rules 3.4 and 11.10). A binding of a fragment entry always carries
  `glsl`, written by `fragmentFace`. A binding of a compute entry carries none. `reads[]` and
  `uniforms[]` of a kernel loop always carry `glsl`. No reader picks `glsl ?? name`:
  `packBindingOf` takes the GLSL name as an argument, `drawManifestOf` passes `b.glsl` and
  `callManifestOf` passes `b.name`. No author-facing name, rule, diagnostic code or example changes.
  `packBindingOf`, `slotOf`, `SUPPLIED`, `WORDS`, `DATA_FORMAT` and `elemOf` move to
  `src/core/host-pack-binding.ts`. The baked host faces `src/algorithms/face.ts` and
  `src/random/face.ts` are baked again. Five bundle budgets take the measured size
  (`scripts/bundle-budget.json`, gzip bytes, `bun scripts/bundle-boundary.ts` on 2026-11-30, on the
  head merged with `origin/main` at `1605f2a0`). `typeshade/algorithms`: single file 71246 to
  71317, split initial and split total 70266 to 70341. `typeshade/random`: split initial and split
  total 51885 to 51889. Each number is under its ceiling in `scripts/bundle-ceiling.json`. The
  other bundles stay under their budgets.

- **An explicit `select` evaluates its three arguments left to right** (change 0150, Rule 7.9).
  `select(f, t, c)` is a call: `f`, `t` and `c` are all evaluated, in that order, on every target,
  whichever value `c` picks. A call that writes in `f` or `t` takes effect in that order; before,
  a scalar `c` ran only the chosen arm and a vector `c` evaluated `c` first. Cost to authors: a
  program that relied on one arm running gives a different result and runs both calls. Write
  `c ? t : f` to run one arm. A `select` with no call that writes in an argument emits the same
  text as before.

- **Bundle budgets follow the file splits of the structure refactoring.** No behaviour changes.
  A split adds modules, and the single-file build of a bundle carries a lazy-init wrapper for a
  module below a dynamic import. Measured budgets (`scripts/bundle-budget.json`, gzip bytes)
  since `c4a12d3f`: `typeshade/runtime` single file 178698 to 178879, split initial 52043 to
  52095, split total 180803 to 180857. #1590 and #1578 each passed the check alone, `main`
  measured more with both, and #1599 sets the three numbers to the measured size.
  #1565 (a feature) set the single-file number to 179038, and #1606 sets it to 179087 for the
  moves of #1605. For the moves of #1607: `typeshade/runtime` single file 179087 to 179118 and
  split total 181044 to 181081; `typeshade/emit` 124657 to 124662 for all three numbers;
  `typeshade/fuse` single file 123212 to 123237 and split total 123962 to 123969. For the moves
  of #1658: `typeshade/runtime` single file 179118 to 179148. For the moves of #1694 (which replaced #1689 and #1674):
  `typeshade/runtime` single file 179148 to 179215; `typeshade/fuse` single file 123237 to 123244,
  split initial 17763 to 17766 and split total 123969 to 123982.
  Budget pull requests: #1580, #1599, #1594, #1606. Pull requests of the moves: #1578, #1593, #1605,
  #1607, #1658, #1694.
- **The `typescript` peer range starts at the lowest version CI checks** (#922). It reads
  `>=5.6.3 <7`, where it read `>=5.0.0 <7`. TypeScript 5.0.4 crashed with `Maximum call stack size
exceeded` while checking `src/core/sot.ts` and `src/core/ir/builder.ts`, and no CI leg ran below
  5.6.3. Nothing is released yet (`docs/owner-decisions.md` OD-6).

- **The optimizer cleans up more of the emit** (#1360, #1366, #1378, #1381, #1387, #1397, #1407,
  #1413). The emit need not mirror the source (OD-9), and each pass keeps every result the same.
  - `splitLocalArrays` (`src/core/passes/opt/sroa.ts`, #1360) splits a local fixed-size array that
    only literal indices reach into scalars, so `[a, b] = [b, a]` emits no array.
  - The inliner (#1366) inlines a small helper into its caller. A test that reads the helper
    itself switches this off with `keepHelpers()` (`src/core/testing/keep-helpers.ts`).
  - `ifConvert` (`src/core/passes/opt/if-convert.ts`, #1378) turns a small branch of
    assignments into `select`. The GLSL backend writes a float `select` as `mix` (#1381).
  - `varToLet` (`src/core/passes/opt/var-to-let.ts`, #1387) writes a variable that nothing
    writes again as a `let`. A variable with a constant initializer stays a `var`, as Tint asks.
  - Loop-invariant code motion (#1397) reads a loop bound from an integer module constant.
  - `structCtor` (`src/core/passes/opt/struct-ctor.ts`, #1407) folds a struct built by field
    writes into one constructor.
  - The inliner judges a helper by the body the optimizer leaves (#1413), so a struct
    constructor helper inlines.
  - Measured bundle budgets move (`scripts/bundle-budget.json`, gzip bytes), over the eight
    pull requests: `typeshade/runtime` 171805 to 178407, `typeshade/emit` 117636 to 124529 and
    `typeshade/fuse` 116231 to 122844: each one carries the passes.

- **D2 reads a `let` read twice and every value a `let` holds** (issue #1299; change 0134,
  Amendments A2-A6; the owner's decisions of 2026-11-12, D2, and of 2026-11-16). `let a =
(0xF0000000|0); f32(a + a)` gave 3758096384, where TypeScript gives -536870912; it is now
  refused, as `f32(a + 1)` is, with the edit `i32(a + a)`. The same holds for `a - a + a`,
  `let b = 3; a + b`, and such a tree under `max`, a comparison and `/`.
  - A variable with no written type holds every value stored in it (E1). A store that reads its
    own variable reads its earlier values (`a = a - K`, `a -= K`, in a loop too). One variable
    read twice is one value at both reads, so `a - a` stays 0 when `a` is reassigned.
  - A value the compiler cannot prove is refused, never accepted ("증명 못 하면 거부",
    2026-11-16): past the values one node keeps, the rounds of a variable's values or the work
    of the walk, and at a node the walk does not know that a tree can reach. The sentence, which
    the owner approved on 2026-11-16, is `The compiler cannot prove that the u32 bits and the
TypeScript value of "a + b" agree, so the "f32()" does not say which value it means.`, with
    the same edit.
  - A variable with no written type is no typed peer ("거부: 적은 타입만 인정", 2026-11-16):
    `let b = vi; f32(a + b)` is refused; `let b: u32 = vi` is accepted as before.
  - A getter can store between two reads, so `(a + g.v) - a` reads `a` twice. A bit operator over
    a variable's number only a u32 holds is a root for every number stored in it (`let M =
0xF0000000; M = 1; M ^ 0xF0000000`). A variable's declaration and its stores are found in
    the whole file, so a function written above a module `let` stores into it. `as`, `!` and
    `<T>` carry the origin. A mask of low bits is computed over proven readings
    (`(a & 0xFF) + 1` compiles), and an unproven value stays unproven under any mask.
  - An element of a destructuring pattern (`let [a] = [(0xF0000000|0)]`) is no typed value: it is
    refused where a tree reaches it, and is no typed peer beside one. An element of an object
    pattern reads a property, so a getter or a field a tree reaches reaches it (`let { v } = s`
    after `s.v = (0xF0000000|0)`), through a rename and nested patterns too. An annotation the editor's
    projection wrote into an open document (`: u32` after an untyped getter) is no written type
    in the program that links it, in an import and in the entry, so the editor and `compile()`
    give the same refusal with the imported file open or closed.
  - A node no tree can reach is not walked. The variables that read one another are found
    together, once per file. Each node and each variable is read once per file, and a long
    chain of bindings is read from its far end first. The review's chain of 40 bindings with six
    stores each compiled in 4.4 s and checked in 9.6 s in the editor, and takes 0.5 s each now;
    plain integer code of four variables with four stores each takes 0.1 s, as on `main`.

- **D2 tracks a field by its declaration, not by its name** (issue #1319; change 0134,
  Amendments A2-A6; E1; the owner's decisions of 2026-11-16). A typed field `v` of another
  class hid a store `s.v = (0xF0000000|0)` into an untyped field `v`, and a variable or a
  parameter with a written struct type (`s: S2`) made the untyped field `s.v` typed: `f32(a + a)`
  after `let a = s.v` gave 3758096384, where TypeScript gives -536870912. Each is now refused
  with the approved unproven sentence and the edit `i32(…)`. A field with a written type is
  typed, whatever other class has a field or a getter of its name, so `f32(s.v + s.v)` and
  `let { v } = s` of an `i32` field beside a getter `v` that returns a tree compile. Where the
  declaration cannot be found, the walk reads the field by its name and refuses.
  - A name is read in its scope (the owner's decision of 2026-11-17, "#1322에서 A1~A4까지"): a
    type parameter (`function h<Q extends S2>(s: Q)`) names no class, so its fields are read by
    name, and a mixin's base parameter that shadows a class (`class extends Base` with `Base: TB`) is
    no class, so an untyped field reached through either is refused. The editor with an import
    open names the edit `compile()` names: a named edit is checked without the annotations the
    projection wrote into the import. A call through a field that holds a function
    (`m = (x: i32) => x`) is typed only where its result is written, so `f32(b.m(ii) / 2)` is
    refused as a division that does not say which it is.
  - A field with no written type is always unproven beside a tree or in a position D2 reads
    (the owner's decisions of 2026-11-17, "거부: let b = vi와 같게" and "단순 규칙: 타입 없는
    필드는 항상 증명 못 함"), whatever reaches it: a store, an entry's parameter, a uniform,
    storage or an object literal. `f32(a + s.v)` after `s.v = vi` is refused as
    `let b = vi; f32(a + b)` is, with the sentence that states no numbers, and so is
    `f32(s.v + vi)` after `return { v: (0xF0000000|0), w: 0 }`. A read whose member the source
    does not state is unproven where some untyped field has its name, before any getter's
    written result. A field with a written `u32` is a typed peer, and an untyped field with no
    tree in the expression keeps its value (`s.v = 5; f32(s.v / 2)` is 2.5). An element of an
    object pattern that reads such a field is no typed operand of `/` either: `let { v } = s;
f32(v / 2)` after `s.v = ii` is refused, as `f32(s.v / 2)` is. A swizzle of a swizzle of a
    written vector (`vec2u(…).yx.x`) states its type. A field whose initializer is a written conversion or a value type's
    constructor (`v = u32(0)`, `p = vec2u(0, 0)`) states its type, as an annotation does (the
    owner's decision of 2026-11-17, "변환식도 적은 타입"); a field of a plain number (`v = 0`)
    does not.

- **D2 keeps the two readings of a tree-origin integer** (issue #1309; change 0134,
  Amendment A7, the owner's decision of 2026-11-17, "좁게: 트리에서 나온 정수만"). An integer
  whose type comes from a bit operator now keeps two readings, its wrapped bits and TypeScript's
  value, through bindings, accumulators, `+ - * <<` and unary minus. `let a = 1 << 31;
f32(a + a)` gave 0, where TypeScript gives -4294967296, and the accumulator
  `s += max(((3000000000|0) ^ (-7|0)), (6^3))` three times gave -410065429 (TypeScript
  3884901888 as an `f32`). A computed number past i32 that reaches a bit operator through a variable
  (`const c = 2000000000 + 2000000000; let d = c | 0; f32(d + d)`) starts a tree too. Each D2
  reader refuses such a value where the two readings differ, with the approved sentence and the
  edit `i32(…)`. A loop with a constant trip count of at most 24 executions is followed to its
  end, so `s += (1|2)` four times compiles to 12. Cost: the same loop forty times is refused.
  An integer typed only by a typed peer (`let s = 0; s += ii`) keeps its typed semantics, a
  known difference under Rule 1.3.

- **D2 keeps the two readings of an operation beside a typed u32** (issue #1307; change 0134,
  Amendment A7, the owner's decision of 2026-11-16, "두 값 유지, 다르면 거부"). With
  `let a = (0xF0000000|0);`, `f32(a + vi)` gave 4026531847, where TypeScript gives -268435449,
  and `(a + vi) > vi` and `(a + vi) / vi` read the u32 bits too. The result of `+ - * & | ^`
  beside a typed u32, and `~` of it, now keeps the tree's two readings: a later `f32()`,
  comparison, `/`, `%` or builtin is refused in both halves with the approved unproven sentence
  and a verified edit (`f32(i32(a + vi))`, `u32(a + vi) / vi`). `a + vi` alone still compiles.
  An exported function with no written result that returns such a value is refused too, as D2
  refuses every exported result whose readings differ.

- **D2 keeps the two readings of a u32 tree's variable through a store and a typed shift amount**
  (issue #1331; change 0134, Amendments A6 and A7). With `let a: i32 = 31; let c =
(3000000000|0); c = 9;`, `f32(((c << a) < vi) ? 1 : 0)` gave 0, where TypeScript gives 1. A
  number stored in a variable that a u32-only tree reaches is now read on its u32 bits, a store
  the walk cannot read there (`c = vi`) is unproven, and a shift of a tree by an amount of a
  written type is unproven. Each is refused in both halves with the D2 sentence and a verified
  edit (`u32(c << a)`). Cost: `f32(((c << a) < vi) ? 1 : 0)` without the store gave the right
  value 1 and is refused now, since the walk does not know `a`. An exported function with no
  written result that returns such a shift (`return c << vi`) is refused too, as D2 refuses every
  exported result whose readings differ.

- **Buffer integration with the compiler refactor** (2026-11-16, change 0138). Host analysis
  keeps the Buffer overload records; the extracted host view and module generators consume them.
  TypeNN #27 migrates scalar storage and stale parameter assignment; the downstream gate pins its
  merged commit `6ee9a603`. Combining the Buffer candidate with main `b334eadd` measures runtime
  gzip at 171,171 bytes, split initial 52,020 and aggregate 173,626; fuse at 115,529 and split
  aggregate 116,533. The five exceeded caps record those measurements; floors are unchanged.

- **One `Buffer`, and a kernel on a resource returns resources** (change 0138, Amendments A10,
  A11 and A12, slice 1; Rules 8.21, 8.22, 8.23, 8.24, 8.29, 11.8, 11.11 and 11.13; surface §26,
  §64, §65, §67, §69, §71 and §72). Breaking.
  - `array(xs)` of a `Float32Array`, an `Int32Array`, a `Uint32Array` or a `Float64Array`, and
    `array(length, element)`, make a `Buffer<f32>`, `Buffer<i32>`, `Buffer<u32>` or `Buffer<f64>`.
    `Resident` and the deprecated `resident()` are gone. Every `Buffer` has the same members: `length`, `read()`, `set(data)`,
    `resize(n)`, `at(i)` with `get` and `set`, `needsUpdate`, `dispose()` and
    `[Symbol.dispose]()`. `write` is `set`, and `destroy` is `dispose`. `read()` of a scalar
    `Buffer` gives its typed array. A `Buffer<vecN>` reads its components one after another.
  - `array(xs)` of a `number[]` makes a `Buffer<number>` whose element its first use fixes
    (Amendment A12, decision 3; OD-7): `scan(array([1, 2, 3]))` into an `array<u32>` makes it a
    `Buffer<u32>`. A held length, an indirect count, a geometry's indices and vertices and a
    program runtime's buffer binding fix it too. An `f64` place fixes `f64`, from the numbers as
    given (the owner's decision of 2026-11-11, recorded in Amendment A13). Where nothing decides,
    it is `f32`. A read before
    the first use gives `f32` values, and `set`, `resize` and `at(i).set` keep it open. A refused
    use fixes nothing, and a later use of another element is a `TypeError` that names the line of
    the first use. A `Buffer` that the pool of `device.array()` hands out again is open again.
  - `array()` takes arrays only. A value that is no array is a `TypeError`: keep it with
    `uniform(Class, init)`, or pass it as plain data. An array of plain objects is a `TypeError`:
    a `Buffer` of structs is `array(Class, data)`.
  - A kernel function called on a resource that returns a value returns `Buffer`s at once: one
    element for a number or a vector, `N` for an `array<T, N>`, and an object of them by field for
    a struct. A number or vector parameter takes a `Buffer` of one element, so a result is another
    call's argument.
    A `bool`, a key, a matrix of `f32`, a `Record`, an `array<S, N>` of structs and a struct of
    them are held too (Amendment A12, decision 4): a `Buffer<bool>` reads a `boolean[]`, a
    `Buffer<K>` its member strings, a matrix `Buffer` a `Float32Array` with no padding, a `Record`
    is an object of `Buffer`s, and an `array<S, N>` is one `Buffer<S>` that reads an `S[]` and is
    an argument of an `array<S>`. A matrix parameter takes a `Buffer` of the matrix or a
    `Buffer<f32>` of its components, an `array<matCxR>` takes either and the call pads it, and an
    `array<K>` takes a `Buffer<K>`. `sum(array(xs))` of `typeshade/algorithms` gives a `Buffer<f32>`:
    `const [s] = await sum(xs).read()`.
  - A call on a `Buffer` is a call on a resource: checked at the call, recorded, and not blocking.
    A `Buffer` that a failed call wrote throws that error at each later call and at its `read()`,
    until `set(data)` or `resize()`. A call on a resource that writes a plain array waits and
    gives plain data. A held length's `length` is a `Buffer<u32>`.
  - The host view types three overloads of a kernel function and of a `@compute` entry: plain
    data, a call on a resource, and a call on a resource that writes a plain array.
  - A geometry's `vertices` take a `Buffer<f32>`, `Buffer<i32>` or `Buffer<u32>`, and its
    `indices` a `Buffer<u32>`. Today's `fuse()` records a call on a scalar `Buffer`, and
    `scope.scratch()` returns a `Buffer`.
  - A call with plain data that is given a `Buffer` or a `Uniform` where a parameter takes plain
    data only names what it got and says to pass plain data (Rule 12.5). For a matrix of `f64` it
    cites the owner's answer to Q12 (Amendment A13). It said `at [0], got undefined undefined`
    before.
  - The caps of `scripts/bundle-budget.json` take the measured gzip bytes: `typeshade/runtime`
    171,140 (+3,963 over `5711b9ac`), `typeshade/fuse` 115,509 (+1,611), `typeshade/algorithms`
    70,608 (+5,730) and `typeshade/random` 52,173 (+5,973), for the result `Buffer`s of every kind,
    the element a first use fixes, the checks of a call on a resource that the generated modules
    carry (Amendment A12, decision 2; Amendment A13, decision 4), the refusal above, and a
    refused dispatch or draw of the program runtime that leaves an element open (A12, D2).
- **A tree of written integers has the value TypeScript computes** (issue 1261; Rules 5.1, 5.3
  and 5.4, Amendments A2 and A4 of change 0134). `&`, `|`, `^`, `<<`, `>>`, `~`, `+`, `-`, `*`, `%`,
  `/` and a minus over written integers, integer-written constants of no fixed type and module
  constants that hold such a tree, with a bit operator among them, are one tree. One fold reads
  the whole tree, as TypeScript computes it: arithmetic exactly, bit operators on ToInt32 of
  their operands. Only the outermost operator, the root, decides, and every refusal waits for it.
  `((1 << 30) * 4) | 0` is 0, `((1 | 2) / 2) | 0` is 1, `(1 | 2) / 2 * 2` is 3 and
  `(0xF0000000 >> 28) | 0` is -1. Where the root is a bit operator beside a written number only
  a `u32` holds, it works on `u32` bits where those bits and TypeScript's agree (change 0134
  item 1; `3000000000 | 1` is the `u32` 3000000001). The value is an `i32` where an `i32` holds
  it, else a `u32`. `const K = 1; const J = 2; let f = K | J;` emitted `var f: f32 = (K | J);`,
  which Tint refuses; it is now `var f: i32 = 3;`. A position that declares an integer type takes
  the value where that type holds it (`let f: u32 = K | J`, `u |= K | J`, `u += 1 | 2`). A
  module variable reads module constants as constants of no fixed type. `const M = 1 | 2` at
  module scope is `const M: i32 = 3;`, as `const M = 1 << 1` is `2`: it kept the `f32` 3.0 of
  `main`, so `ii + M` was refused and `f + M` accepted, while `M / 2` called `M` an integer.
  **A quotient that is no integer** (`(1 | 2) / 2` is 1.5): a position that states an integer
  type (a declaration, a parameter, a result, `i32()`, `u32()`, an index) reads it truncated, as
  Amendment A4 reads a quotient; a comparison reads it exactly. Anywhere else it is refused
  (D-b), with the `f32()` edit, or beside an integer peer that states no type
  (`vi + (1 << 3) / 3`, `min((1 << 3) / 3, ii)`) with the integer edit (`u32(1 << 3) / 3`). The
  edit names the whole tree, so it compiles in one step (`((1 | 2) / 2) / 2` names
  `(f32(1 | 2) / 2) / 2`). The edit takes its type from where the quotient flows: a declared
  `let`, a parameter, a result, a vector constructor, a field of an object literal, a typed
  peer (its written or inferred type), an assignment target, through a bit operator and a chain
  of `let`s, and to the callers of a function with no result type; else `f32`. An exported
  function's result is the `f32` the host reads (Amendment A5), in every export form
  (`export { g as h }` included), so a quotient that flows there is decided by it; a generic function's result is not followed.
  `let q = (1 | 2) / 2; return q * 2` in an `i32` function names `i32(1 | 2) / 2`,
  `return h(q)` with `h(a: u32)`
  names `u32(1 | 2) / 2`, and `a /= 2` names the declaration its uses ask
  (`let a: u32 = 1 | 2`). A product past `u32` names the value (`((1 << 30) * 4) / 3` names
  `f32(4294967296) / 3`). A conversion the author wrote on an operand decides the division
  (`(1 | 2) / i32(2)` and `(1 | 2) / (i32(2) + 1)` are the `i32` division, and `f32(2) + 1` or
  `a /= f32(2)` keeps the `f32` it states); a builtin carries
  its arguments' origin, so `(1 | 2) / abs(1 << 1)` stays refused. The compiler makes the edit
  of every refused `/` of the module at once (a tree, a binding that holds one, and a constant
  of no fixed type, which Amendment A2 refuses) and names the edits only when the edited program
  adds no error; at most two edited programs are compiled a module, in each half. Where the
  edits do not compile together, or one quotient flows to two types, no refusal of the module
  names an edit, and each names the operands to wrap and the types its positions take
  (`Write i32(…) or f32(…) around "1 | 2" to choose the division.`); a `/=` names the variable
  to declare with a type (the owner's decision of 2026-11-12, "name only verified edits"). The
  owner kept this scope on 2026-11-12 ("이대로"). A divisor proven zero (`/`, `/=`, a constant
  `Z = 0`) is the one diagnostic, as before.
  Intermediate values are TypeScript's doubles: a product past their range is Infinity, which
  ToInt32 at a bit operator reads as 0.
  **Newly refused** (`TS8003`), each with the edit that compiles:
  - a value its type does not hold, with the sentence a written number gets:
    `let a: u32 = (1 | 2) - 5` (-2); `let a: u32 = ~0`, `u ^= ~0` and
    `let a: u32 = (~3 & 255) << 24`, which name the `u32` with the same bits (`0xffffffff`,
    `0xfc000000`; the owner's decision of 2026-11-11, "거부 유지"); `let a: i32 = (1 << 30) * 2`,
    `i += (1 << 30) * 2` and `return (1 << 30) * 2` in an `i32` function, which name
    `-2147483648` (the owner's decision of 2026-11-11, D-a, "거부"; each was -2147483648 before);
    `(1 << 30) * 4` as a whole (4294967296; it was 0 before);
  - `let a = -(1 << 31); ii + a`: `a` is the `u32` 2147483648, and the `+` names the conversion
    (D-a, kept by the owner's decision of 2026-11-11, "이대로"; it was -2147483648 before);
  - a `>>` root over a written number only a `u32` holds where its `u32` bits and TypeScript give
    other values: `0xF0000000 >> 28` (15 and -1) names `u32(0xF0000000) >> 28` (the owner's
    decision of 2026-11-11, "거부"); inside a larger tree the `>>` computes as TypeScript does;
  - a quotient that is no integer where no position states an integer type (the owner's decision
    of 2026-11-11, D-b, "A2대로 거부"): `f32((1 | 2) / 2)`, `let m = ((1 | 2) * 3) / 2`,
    `let n = ~2 / 2`, `let a = 1 | 2; a / 2` and `const K = 1 << 4; … f32(K / 3)` (5 before) name
    `f32(1 | 2) / 2` and the like; `(1 | 2) / (1 << 1)` names `f32(1 | 2) / f32(1 << 1)`;
    `(1 << 3) / 3` (2 before), `let a = 1 << 2; a / 3` (1 before), `vi + (1 << 3) / 3` (5
    before) and `i32(floor((1 | 2) / 2))` are refused too, and `a /= 2` names
    `let a: i32 = 1 | 2`. The refusal is the one mistake where the quotient flows;
  - `3000000000 | -1` (the owner's decision of 2026-11-11, "거부 유지"), `x + (1 | 2)` with
    `x: f32` (decision 1), `1.0 | 2`, and `f32((K | 1) / 2)`, which named `(K | 1.0)` before;
  - `const K = 3; let m = K / 2;` at module scope with `vi * K` in a function (1.5 before;
    Amendment A2);
  - every operation whose result differs between a tree's `u32` bits and its TypeScript value
    (the owner's decision of 2026-11-12, D2): `/`, `%`, a comparison, `min`, `max`, `clamp`,
    `abs`, `sign`, `f32()`, `>>` by an amount that is no written number, `/=`, `%=` and `>>=`,
    and the result of an exported function, also through a binding, `?:`, `select`, a
    function's result, a module `let`, arithmetic over a written number and a compound
    assignment (`let a = 3000000000 | 0; let c = a + 0; c / vi`). The edit is verified with the
    module's other edits: `u32(…)` beside a `u32`, `i32(…)` (TypeScript's value) where the value
    flows to an `i32` or into `f32()`, and the declaration of an assignment's target with its
    type (`let a: u32 = 3000000000 | 0`), which ends the origin. `+ - * & | ^ <<` agree modulo
    2^32 and compile; beside an `i32` the tree is TypeScript's value;
  - a compound assignment of a quotient that is no integer (`g *= (5 | 0) / 2`, also to an array
    element, a field or a component), which truncated it before (14 for TypeScript's 17): it is
    an operand beside the target, as in `g = g * ((5 | 0) / 2)`;
  - a `/` over a module `let` of a tree, a call of a function with no result type that returns
    one, a bit operator over a value that is no fold (`3 / ((c ? 3 : 9) << 2)`), and a `/=` of a
    variable its uses type by such a value (`let s = 1; s /= ~(1 | 2)`), which divided as
    integers before;
  - a `/` over a value that is an integer only by inference, stored back into a variable whose
    type its uses decide (`let a = 1 | 2; a = a / 2;`, `a /= K` with `const K = 4`), which
    divided as an integer before (1 and 0);
  - `(1 | 2) / f32(2)` (1.5 on `main`) is a plain mismatch: the written `f32(2)` decides an
    `f32` division, and `1 | 2` is an integer;
  - `f32((K | 0) / 2)` with `const K = 4` (2 on `main`): `K | 0` reads `K` as an integer, and
    Amendment A2 refuses a `/` over such a constant, as it refuses `const HALF = N / 2` with
    `const N = 8` (kept by the owner's decision of 2026-11-12, D3).

  `settleConstExprs` (#368) evaluates the `~` intrinsic over an abstract integer, so
  `u32(~min((9 | 0), 5))` reaches the target as `4294967290u`, not `u32(~5)`, which Tint refused.
  Measured bundle budgets move (`scripts/bundle-budget.json`, gzip bytes): `typeshade/runtime`
  167177 to 167208 (split total 169447 to 169476), `typeshade/emit` 117367 to 117380 and
  `typeshade/fuse` 113898 to 113919 (split total 114521 to 114536): each one carries the pass.

  The origin of an integer by its bit operator, and the two readings of D2, are carried further
  (the fourteenth review of #1272). A function with no written result whose returns are such
  integers gives one, through `let`, `abs`, `min`, `sign`, `select` and `?:`, exported or imported
  (`function gg() { return 6 ^ 3; } let a = gg(); f32(a / 2)` gave 2, TypeScript 2.5; it is
  refused now). A generic function whose result is its argument gives the argument's origin and
  readings (`id(3000000000 | 0) / vi` gave 428571428; refused). A plain assignment to a variable
  with no written type takes the two readings, also inside `for` and `if` and for a module `let`
  (`let a = 4; a = 3000000000 | 0; a / vi` gave 428571428, TypeScript 4109971968; refused). An
  exported constant keeps the `f32` its importers read, as an exported function's result does
  (Amendment A5), so an importer's mismatch is its own and names no edit in another file. A D2
  refusal over a constant of no fixed type names the constant's declaration with its type; over a
  constant of another file, or where no form compiles in a module with that one refusal, it names
  none. The edit of a refused `>>` over a written `u32` and the value forms are verified with the
  module's other edits, and named only where they compile.

  A refusal that names no edit offers no wrap where the structure shows that the wrap would not
  choose the division (the owner's decision of 2026-11-13, "그 경우 감싸기 안 제시"): an `f32(…)`
  wrap whose quotient a bit operator reads, an integer wrap of a divisor whose integer quotient is
  0, a `u32(…)` wrap whose quotient a unary minus reads, and a constant's sentence over a
  division that holds a tree. A `?:` with one typed arm offers its wraps (the owner's E2 of
  2026-11-13: wrapping the other operand chooses the division). It says "Declare the type of
  the division's operands to choose it." The check of a module's edits compiles an importer with
  the exported constants of its libraries, so an importer's edit that leaves its own mismatch is
  not named.

  Newly refused against `main`, with the decision that covers each:

  - `let g = f; g += (5|0)/2` and the same for `-=`, `*=`, `/=` and `%=` (`main` gave 5, 0, 6.25,
    1 and 0), and `let g = 3; g *= (5|0)/2` (`main` gave 7.5): D-b ("이대로"), a compound
    assignment states no type for its right side.
  - An unused `const Q = K / 2` with `const K = 4` (`main` accepted it): D-b and Amendment A2.
  - `const K = 1 | 2; … f + K` (`main` gave 5.5): decision 1, an integer beside a float.
  - A module `const K = 1 | 2` or a local tree in a position that takes an `f32` (E3 of
    2026-11-13, "거부 수용, 목록과 문구 보완"): `return K` in an `f32` function, `let x: f32 = K`,
    `h(K)` with an `f32` parameter, `sin(K)`, `K * 0.5`, `vec3(K, 0.5, 1.0)`, `vec2(6 ^ 3, 1)`,
    `vec2(f, 6 ^ 3)` and `max(6 ^ 3, 1.5)`, each of which `main` accepted with `K` an `f32`. The
    refusal names the tree and gives an edit verified with the module's others:
    `"K" is an integer by its bit operator, and this position takes an f32. Write "f32(K)" for the float value.`
    It replaces the type mismatch these positions gave since F7, the vector constructor's element
    mismatch among them.

  `settleConstExprs` (#368) converts each arm of a `select` of abstract integers on its own under
  `u32()`, as Tint folds the `select` on a condition it evaluates first: `u32(select(-7, 3, 0 >= KB))`
  reached the target as written, which Tint refused. Measured bundle budgets move
  (`scripts/bundle-budget.json`, gzip bytes): `typeshade/runtime` 171177 to 171253 (split total
  173631 to 173726), `typeshade/emit` 117380 to 117466 and `typeshade/fuse` 115529 to 115599
  (split total 116533 to 116616): each one carries the pass.
  - `let a = 3000000000 | 0; min(a, ii)`: now refused under D2 with the edit `i32(a)`, where it was
    a plain mismatch.

- **The editor's hover names a constant of no fixed type in the language's words, and each read
  at the type it takes there** (change 0134 item 4; Rules 5.1 and 12.7; decision Q3). At the
  declaration, `const K = 3` hovers as `const K = 3 (i32, u32, f32 or f64 where it is read)` and
  `const C = 0.1` as `const C = 0.1 (f32 or f64 where it is read)`, where both hovered as
  `const K: f32`. At a read the hover is the type the compiler gave that read: `const K: u32` in
  `vi * K`, `const K: i32` in `xs[K]`, `const C: f64` beside an `f64`, also in a file that
  imports the constant. A function-local `const`, a member of a namespace and a static field
  that no code writes read the same way. A read whose lowerings give it two types (a generic
  function's body) keeps the words. No emitted text and no diagnostic changes.
- **A module variable, a class field and a function's result take their type from their uses**
  (change 0134, items 1, 3 and 4, part 4b; Rules 5.1, 8.14 and 8.19, surface §13, §14, §24 and
  §26; Amendments A1 and A5; `docs/owner-decisions.md` OD-7). A module `let`, a static field that
  code writes and a class field, with no annotation and initialized by integer-written numbers
  (`let n = 0`, `hits = 0`, `n = 2 * 3`), take the type their uses give them, as a function's
  `let` does; where no use decides, each is the `f32` it always was. A function, a method, a
  getter, a static function, a local or arrow function and a generic function's instance that
  write no result type and whose first `return` is a written integer or such a value take their
  result from their calls: `function g() { return 1; }` returns a `u32` where `vi + g()` is its
  only call. A call that asks another type takes a copy for that type (`g_u32`), with its own
  locals and local functions; the function keeps the `f32` result under its own name. A function
  the host calls (an export, an `export { … }` clause, a member of an exported class) keeps the `f32` the host reads, and
  its file's calls take the copies. A call in a conversion (`u32(g())`) decides nothing. The hover
  shows `let n: u32`, `(property) C.hits: u32`, `function g(): u32`, and for a function with
  copies `function g() (u32 or f32 where it is called)` (`(method) C.m() (…)`, `(getter) C.g (…)`,
  `const f: () => (…)`) at the declaration, the copy's result at each call and
  `let k (u32 or f32 where "g" is called)` at a local the copies type apart.
  **Newly accepted**, each refused before: `let n = 0;` with `n += gid.x`; `S.n += vi` on
  `class S { static n = 0; }`; `class C { m = 0; … this.m += v; }`; `function g() { return 1; }`
  with `vi + g()`; `function g() { let k = 0; k += 1; return k; }` called as `v + g()` and as
  `x * g()`; the same for a method, a getter, an arrow function and a generic instance.
  **Newly refused** (`TS8003`): none against this version's predecessor. A `/` or `/=` whose
  operands are all integers by inference only, such a variable, field or call among them, is
  refused with the edit that compiles (`let n = 7; … h(n); f32(n / 2)` names `f32(n) / 2`;
  `this.n /= 2` names `n: u32 = 7`; `h(g()); g() / 2` names `f32(g()) / 2`). A `/` over a call of a
  function that some call makes an integer is refused whichever copy it takes:
  `f32(vi + g()) + f32(g() / 2) + x * g()` is refused, where the `/` would read the `f32` copy.
  Each such program was refused before for its integer use, so none computed a value. A result
  whose returns give two types where its calls fixed one is refused with
  `Function "g" returns u32 where its calls use it and f32 at a "return"; …`, and where that
  `return` reads a variable the function captures, the sentence names the variable. In a chain of
  such functions longer than the compiler follows (the module is lowered at most 16 times, one link
  a lowering, so 17 links), each link no call decided yet keeps the `f32` of its first `return`, a
  function whose calls asked only `f32` keeps it too, and the one mismatch says which result type
  to write. A call inside a body whose result another call fixed asks for its own copy, through any
  number of functions that forward a call (`function q() { return r(); }`).
  **Values that change:** a module variable, a field or a function result of integer-written
  numbers whose use is an `f64` is an `f64`, as a function's `let` is since part 4a: `let n =
16777217;` with `d * n` (`d: f64`) multiplies by 16777217 on a device, where it multiplied by the
  `f32` 16777216, and the same for `class C { n = 16777217; }` with `d * c.n`, for
  `function g() { return 16777217; }` with `d * g()` and for a method, a getter or an arrow
  function. Such a variable or field is emitted as an `f64` (`vec2<f32>`), and arithmetic on it is
  the emulated double's. The `'f64'` precision oracle read the exact value before too. Write the
  type (`let n: f32 = 16777217`) to keep the old value.
- **A function-local `let` of a written number takes its type from its uses** (change 0134,
  items 1 and 3, part 4a; Rule 5.1, surface §13; `docs/owner-decisions.md` OD-7). An
  unannotated `let` initialized by integer-written numbers, by a constant of no fixed type that
  is one, or by `+ - * /` over those, takes the type its uses give it: an operator beside a typed
  peer, a builtin's typed argument, a constructor argument, an arm of a conditional, a field of
  an object literal, a bitwise or shift operand, an index, a `switch` selector, an assignment or
  a compound assignment from a typed value, a `return` in a function with a declared result, an
  argument of a declared parameter, the uses of a counter that starts at it, and another such
  value. The values of a module are solved together, so the order of the lines does not matter.
  Where no use decides, the value is the `f32` it always was. The counter of a `for` that is not
  counted is such a `let` (Amendment A1); a counted `for` keeps Rule 7.5. A function that writes
  no result type and returns a value over a function-local constant returns the type that value
  had: `function g() { const k = 7; h(k); return k; }` returns a `u32`.
  **Newly accepted**, each refused before: `let n = 0; n += vi;` (a `u32`),
  `let n = 7; return f32(vi / n);`, `let j = 0; xs[j]`, `let f = 0; f | 4`, and an open `for`
  whose counter an `f32` uses (`let a = 0; for (let j = 0; ; j++) { a += j; … }`). With
  pull request #1184's constants, `let y = k;` with `vi + y`, `xs[y]`, `h(y)` and `switch (y)`,
  `xs[g()]`, and a counter started through `let y = k` or `g()`, compile as they did before #1184.
  **Newly refused** (`TS8003`): a `/` or `/=` whose operands are all integers by inference,
  as for a constant: `let k = 7; h(k); return f32(k / 2);` computed 3 and is refused with
  `Write "let k: u32 = 7" for the integer division.`; `let k = 7; h(k); k /= 2;` too.
  `vi / k` with a declared `u32` `vi` stays an integer division. A `/` over the counter of an
  open `for` that no use gives a type is refused too (the owner's decision of 2026-11-11):
  `for (let j = 0; ; j++) { a += f32(j / 2); if (j > 5) { break; } }` computed 9 and is refused
  with `Write "f32(j) / 2" for the float division.`; `let j: i32 = 0` keeps the 9.
  A counted `for` whose start or bound is such a `let` counts in the type the `let`'s other uses
  give it: `let n = 0; n += vi; for (let j = 0; j < n; j++)` counts in `u32`.
  **Values that change:** a `let` whose use is an `f64` is an `f64`: with `const K = 16777217;`,
  `let j = K; return d * j;` (`d: f64`) multiplies by 16777217 where it multiplied by the `f32` 16777216. A function result over a function-local constant has its type from before change
  0134 again, so the item 2 entry's function-result rows go back: `f32(g() - 8)` is 4294967295
  and `f32(g() * 1000000000)` is 2705032704, as before item 2.
- **A `const` of a written number has no fixed type; each read takes the type the written number
  would take there** (change 0134 item 2; Rules 5.1 and 5.2, surface §12 and §13;
  `docs/owner-decisions.md` OD-7). It covers a module `const`, a function-local `const` and a
  static field that no code writes, with no annotation, whose initializer is written numbers or
  `+ - * /` over written numbers and such constants. `const K = 3; vi * K` is `vi * 3u`, `x * K`
  is an `f32` product, and `const N = 8; for (let j = 0; j < N; j++)` compiles. The emitted
  declaration stays `const K: f32 = 3.0;`, and an `f32` read names it. No official release
  carried the old meaning, so the change takes effect with no warning release (OD-6).
  **Values that change** in the emitted WGSL and GLSL, and on the CPU oracle in `'f32'`
  precision, each through a conversion or beside an `f64`, where the constant was rounded to
  `f32` before:
  - `const PRIME = 2654435761; vi * u32(PRIME)` multiplied by 2654435840 and multiplies by 2654435761.
  - `const K = 16777217; vi + u32(K)` added 16777216 and adds 16777217.
  - `const K = -16777219; i32(K)` read -16777220 and reads -16777219.
  - `class S { static K = 16777217; }` with `u32(S.K)` read 16777216 and reads 16777217.
  - `const K = 7; x * (K / 3)` with `x: f64` carried the `f32` quotient 2.3333332538604736 and
    carries the double of 7 / 3. `const M = K / 3;` beside an `f64` does the same.
  - `const C = 0.1;` beside an `f64` carried the `f32` value 0.10000000149011612 and carries the
    double 0.1, as the written `x * 0.1` does.
  - On the CPU oracle in `'f64'` precision (`compile().eval`), the rule is: a read of a module
    constant by its name carried the double the author wrote before this change, and a value
    the front end folded from the constant at compile time carried its `f32` rounding. So the
    rows above read the same value there, and a value moves exactly where the front end folded
    such a read: `const C = 0.1; const D: f64 = C;` read 0.10000000149011612 and reads 0.1, and
    `const K = 4294967295; u32(K)` read 4294967040 and reads 4294967295.
  - Arithmetic other than `/` over a value that comes from a constant that another line reads as
    an integer has the written number's value, where it was integer arithmetic before
    (Amendment A2, "규칙대로 두고 기록"): with `function h(a: u32): u32`,
    `const k = 7; h(k); f32(k - 8)` was 4294967295 and is -1, and `f32(k * 1000000000)` was
    2705032704 and is 7000000000. The same holds through a function result:
    `function g() { const k = 7; h(k); return k; }` with `f32(g() - 8)` was 4294967295 and is -1.

  **Newly refused** (`TS8003`): a `/` or `/=` whose operands have no declared type, one of which
  carries the origin of a constant of no fixed type that some read makes an integer, in this
  file or in a file that imports it (Amendment A3, "보수적 추적 규칙"). A value carries that
  origin through every expression and binding (an operator, a builtin, `as`, `!`, a
  conditional, a member, a derived constant, a `let` or a pattern binding, a variable that a
  closure captures, a generic function's parameter, the start of a loop counter, and the result
  of a function, a method, a getter or a closure that writes no result type) and loses it only
  at a declared type, a typed constructor (`vec3u(k, 1, 2)`) included (Amendment A4). A float-written literal or constant in either operand makes a
  float division, which is accepted (`6.283185307179586 / N`, `(N * 0.5) / 2`). A counter
  whose start carries such a constant keeps the type it had: the `f32` of a module constant,
  and the `u32` that `h(k)` gives a function-local `k` for `for (let j = k + 1; …)`. With
  `function h(a: u32): u32`, `const k = 7; h(k); return f32(k / 2);` emitted `3.0`,
  `const k = 7; const r = h(k); return r + k / 2;` emitted `r + 3u`, and
  `const k = 7; h(k); return xs[k / 2];` emitted `xs[3u]`. `vi / k` with a declared `u32` `vi`
  stays an integer division, and `x / N` with a declared `f32` `x` a float one. A conversion to
  `i32` or `u32` is such a read too: `const K = 7; return f32(u32(K)) + f32(K / 2);` is refused.
  So is a `/` over a call of `function g() { const k = 7; h(k); return k; }`: `f32(g() / 2)` was
  3 and is refused, as is the same through a method, a getter, a closure and a `let`. With
  `function id<T>(a: T): T`, `f32(id(k) / 2)` was 3 and is refused (Amendment A4), and so are
  `const [a, b] = [k, 1]; f32(a / 2)` and `let w = 3; f32((k + w) / 2)` (refused on `main` as
  a mismatch). With `const K = 8;`, `let j: u32 = K / 2; let i: u32 = K / 2;` refuses both:
  each quotient is the other's other read (Amendment A4; the owner's decision of 2026-11-11, "A4대로
  거부 유지"). The sentence names an edit the compiler has checked: where none compiles, the
  program holds another mistake, and a mismatch around the `/` stays only where that edit leaves
  it, so the mistake is one diagnostic (Rule 12.4). Uses that are no division are refused where
  the written number is refused: with `const k = 7; h(k);`, `f32(~k)`, `f32((k | 1) >> 1)` and
  `f32((k % 4) >> 1)` compiled (`k` was a `u32`) and are refused, as `~7` and `(7 | 1) >> 1`
  are; `f32(~(k << 1))` was 4294967281 and is -15, the written number's `i32` value.
  **Migration:** to keep an `f32` constant, write its type (`const K: f32 = 16777217`). For a
  refused `/`, make the edit the sentence names: the constant's type where an integer position
  reads the quotient (`const k: u32 = 7`), or the constant converted elsewhere (`f32(k) / 2`). One more program
  changes: `f64(K)` on `const K = 1e38` is the written `f64(1e38)`, so `f64(K) * 4.` folds to a
  double the emulation cannot hold and is refused as the written form is; write
  `const K: f32 = 1e38` to keep the run-time product.

- **An imported struct keeps its name beside an entry's type alias of that name** (#1194, pull
  request #1200). The linker names a type alias last, since it emits nothing. A program whose
  entry writes `type Light = f32;` and imports a file that declares `interface Light` emitted the
  struct as `lib_Light`; it now emits `Light`, as the one-file program does. The struct name is
  visible to a host (`reflect()`, the manifest). The owner accepted this change as an improvement
  on 2026-11-10 ("개선으로 수용하고 기록").

- **`@vertex()` and `@fragment()` are refused, and so is a second `@workgroup_size([n])`** (Rules
  8.1 and 8.22; change 0130, amendment A1; the owner's decisions of 2026-11-10). Both forms
  compiled with no diagnostic in `compile()` and in the editor: the empty list was read as the
  bare attribute, and the first of two `@workgroup_size` set the size. Each is now one `TS8028`,
  an error, in both halves. The empty list is refused on the attribute, since a stage has one
  spelling:
  `"@vertex" takes no argument: write "@vertex" and delete "()" (Rule 8.1).`
  A second `@workgroup_size([n])` on one function is refused on the second attribute, and each
  further one on its own, as a second stage attribute is:
  `"@workgroup_size([16])" is a second "@workgroup_size" on "scale", after "@workgroup_size([8])": a function takes at most one "@workgroup_size([n])"; delete "@workgroup_size([16])" (Rule 8.22).`
  The function is still read as the entry, and the kernel function keeps its first size, so
  nothing else is said. `@vertex`, `@fragment`, `@compute`, `@compute()` (the default size, Rule
  8.7), `@compute([8])` and one `@workgroup_size([8])` compile as before, with the same emit.
  `tshc migrate` rewrites neither form: the author deletes `()` or the second attribute. No
  official release accepted the refused forms (OD-6).

- **`pow` on the CPU is the libm's** (change 0042, milestone 1a, the last of its 19 functions).
  The CPU oracle and the CPU tier computed `a ** b` and `Math.pow(a, b)` with the engine's
  `Math.pow`, whose result ECMAScript leaves to the engine. They now compute it with a routine of
  the compiler's own libm, on an `f64`; the result for an `f32` operand is that result rounded once.
  A result may differ from before in the last bit, and it is the same on Node and on Bun. No syntax
  changes, and no author-facing name is added. The special values do not change: they are
  ECMA-262's (Number::exponentiate), as `Math.pow` gives them (the owner's decision of 2026-11-10,
  Amendment A4 of change 0042, Rule 1.3). `(-2) ** 3` is -8, `1 ** Infinity` is NaN, `NaN ** 0` is 1, `(-0) ** 3` is -0 and
  `(-0) ** -1` is -Infinity; a test holds every step of the table and every pair of 31 special
  operands to `Math.pow`. A GPU's `pow` stays the driver's. Measured on Tint and on WebGL2 over
  SwiftShader, eleven special pairs part from the CPU tiers (Amendment A4); the comment on `pow` in
  `src/core/intrinsics.ts` and the `note` of the determinism report's `pow` row record them
  (Rule 11.2, surface §38). The routine is fdlibm's `e_pow.c` with one change: fdlibm's series for
  x within 2^-20 of 1 with |y| past 2^31 measured 670 ULP, so every x takes the general reduction. An
  integer power that is representable is exact. The numbers that follow are results on samples, not a
  bound for every operand. Against MPFR on 54,739,721 seeded pairs with a finite result, placed where
  the method is weakest (x near 1 with a large y, results near the overflow and in the subnormal
  range, a negative x with an integer y, |y| past 2^31), the largest error is 0.8599 ULP; 712 pairs
  are past 0.8 ULP and none past 0.9. An `f32` result measured 0.5000 ULP at most on 6,499,508
  pairs. The routine takes 1.9 to 7.2 times the time of the engine's `Math.pow` on Bun 1.4.4 and
  Node 22.23.4. The caps of `scripts/bundle-budget.json` take the measured gzip sizes for the two
  bundles that hold the CPU op library: `typeshade/algorithms` single file 60,894 to 62,515
  (+1,621), split initial and total 60,072 to 61,610; `typeshade/random` single file 42,187 to
  43,790 (+1,603), split initial and total 41,325 to 42,887. The floors and the other caps do not
  change.

- **`sinh`, `cosh`, `tanh`, `asinh`, `acosh` and `atanh` on the CPU are the libm's** (change 0042,
  milestone 1a, slice 2). The CPU oracle and the CPU tier computed them with the engine's
  `Math.sinh`, `Math.cosh`, `Math.tanh`, `Math.asinh`, `Math.acosh` and `Math.atanh`, whose results
  ECMAScript leaves to the engine. They now compute them with routines of the compiler's own libm,
  one for each function, on an `f64`; the result for an `f32` operand is that result rounded once. A
  result may differ from before in the last bit, and it is the same on Node and on Bun. A GPU's
  functions stay the driver's. No syntax changes, and no author-facing name is added. The routines
  keep fdlibm's formulas and special cases. fdlibm's forms round several times after a step whose
  own error is near half a unit, and measured 1.6 to 2.2 ULP against MPFR on 200,000 operands each.
  So every step before the last is carried as a head and a rest, with Dekker's exact product and
  Knuth's exact sum, and each result is rounded once. Two internal kernels take the place of
  fdlibm's `expm1` and `log1p`; neither is an author's function. Every special value that ECMA-262
  and IEEE 754 fix is held by a test: the signed zeros, the infinities, a NaN, `acosh` below 1,
  `atanh` at ±1 and past it, and the overflow of `sinh` and `cosh`. The numbers that follow are
  results on samples, not a bound for every operand. This pull request measured each function
  against MPFR on at least 20,000,000 seeded operands with a finite result, placed where each method
  is weakest: the largest error is 0.5823 ULP for `sinh`, 0.5260 for `cosh`, 0.5674 for `tanh`,
  0.5711 for `asinh`, 0.5661 for `acosh` and 0.5667 for `atanh`, and no result is past 0.6 ULP. A
  test holds the operand of each largest error. The routines take 0.8 to 5.5 times the time of the
  engine's functions on Bun 1.4.4 and Node 22.23.4. The six are in `explog.shade.ts`, which `NOTICE`
  already names. The caps of `scripts/bundle-budget.json` take the measured gzip sizes for the two
  bundles that hold the CPU op library: `typeshade/algorithms` single file 59,492 to 60,894
  (+1,402), split initial and total 58,555 to 60,072; `typeshade/random` single file 40,679 to
  42,187 (+1,508), split initial and total 39,798 to 41,325. The floors and the other caps do not
  change. `pow` is still the engine's `Math.pow`.

- **`tan` on the CPU has a wider margin under 1 ULP** (change 0042, milestone 1a). The kernel of
  `tan` keeps fdlibm's polynomial and sums it with fewer roundings. Below 0.625 the cube and its
  product by the first coefficient are exact products, and their rests join the small term. From
  0.625 the kernel runs on pi/4 - |x| with its rest, and the result is one exact difference less
  twice a small term. fdlibm's switch between the two forms was at 0.6744, and just below it the
  review of #1207 measured up to 0.9277 ULP. The numbers that follow are results on samples against
  MPFR, measured by this pull request on the same seeded operands before and after the change; they
  are not a bound for every operand. On 96,000,000 pairs of a reduced argument in [0.62, 0.6744) and
  a random tail, the largest error fell from 0.9373 ULP to 0.6884, and the results past 0.8 ULP from
  14,145 to 0 (12 past 0.9 before). On 30,000,000 pairs across the kernel's whole range, both forms
  of the result, the largest error fell from 0.9112 to 0.6926. On 72,070,374 operands of `tan`
  itself (30,000,000 of every exponent, and 6,000,000 each that are huge, tiny, below 2^21, below
  100, below pi/4 and near the switch, 3,000,000 at or next to an odd multiple of pi/2, 3,000,000
  multiples of pi/2, and the 70,374 operands of the review nearest a multiple of pi/2), the largest
  error fell from 0.8842 to 0.6753, and the results past 0.8 ULP from 187 to 0; no set got worse.
  The operand at which the review measured 0.9023 ULP now measures 0.0977, and the reduced argument
  of 0.9277 measures 0.0723. `tan` still does not decrease around each threshold. Every special
  value stays. A CPU result of `tan` for an `f64` operand may differ from before in the last bit:
  3,428 of 249,896 on every bit pattern and about 6,800 of 250,000 on [-100, 100). No `f32` result
  of the gate sets changed. `sin` and `cos` do not change. A call on [-pi/4, pi/4] measured 18.2 ns on
  Bun 1.4.4 (13.6 before) and 18.8 ns on Node 22.23.4 (19.4 before) in one run; the review's
  runs on Bun gave differences from -0.2 to +9.9 ns, so the change is within run-to-run noise. The caps of
  `scripts/bundle-budget.json` take the measured gzip sizes: `typeshade/algorithms` single file
  59,287 to 59,492 (+205), split initial and total 58,364 to 58,555; `typeshade/random` single file
  40,462 to 40,679 (+217), split initial and total 39,623 to 39,798. The floors and the other caps
  do not change.

- **`tan`, `asin`, `acos`, `atan` and `atan2` on the CPU are the libm's** (change 0042,
  milestone 1a, slice 2). The CPU oracle and the CPU tier computed them with the engine's
  `Math.tan`, `Math.asin`, `Math.acos`, `Math.atan` and `Math.atan2`, whose results ECMAScript
  leaves to the engine. They now compute them with routines of the compiler's own libm, one for
  each function, on an `f64`; the result for an `f32` operand is that result rounded once. A
  result may differ from before in the last bit, and it is the same on Node and on Bun. A GPU's
  functions stay the driver's. No syntax changes, and no author-facing name is added. `tan` is
  in the source of `sin` and `cos` and takes their two reductions as they are. The methods and
  coefficients are fdlibm's, with three differences. `asin` from 0.5 and `acos` to -0.5 take
  the square root as a head of 21 bits and the rest, so that the difference from pi/2 or from pi
  is exact: each result has one rounding less. `atan2` puts the rest of the division `y / x`
  back into the result, and gives a result past pi/2 as one sum; fdlibm's `atan2` rounds the
  quotient and then subtracts a rounded arctangent from pi. Every special value that ECMA-262
  and IEEE 754 fix is held by a test: the signed zeros, the infinities, a NaN, an operand past 1
  for `asin` and `acos`, and each special pair of `atan2`. The numbers that follow are results
  on samples, not a bound for every operand. Two measurements exist. This pull request's sweep
  took 21,000,000 seeded operands or more of each function of one operand and 25,000,000 pairs
  of `atan2`, placed where each method is weakest, against an exact BigInt reference. The
  independent review of #1207 took more operands against MPFR: 96,000,000 for the kernel of
  `tan`, 59,200,000 for `atan` and 103,600,000 pairs for `atan2`. The largest error that either
  measured is 0.9023 ULP for `tan` (the review; the sweep measured 0.8839), 0.7283 for `asin`
  (the sweep; the review 0.7274), 0.7897 for `acos` (the review; the sweep 0.7737), 0.8569 for
  `atan` (the review; the sweep 0.8460) and 0.8564 for `atan2` (the review; the sweep 0.8522).
  Each of these operands was measured again with the BigInt reference, and a test holds each.
  No result of either measurement is at or past 1 ULP. Past 0.9 ULP the review found results of
  `tan` only: on 96,000,000 pairs of a reduced argument and its tail, the kernel of `tan`
  measured up to 0.9277 ULP just below its switch at 0.6744, with 23 results past 0.9. Past
  0.8 ULP the review counted 23,356 of 59,200,000 for `atan` and 19,111 of 103,600,000 for
  `atan2`; the sweep counted 52 for `tan`, 460 for `atan`, 468 for `atan2`, and none for `asin`
  and `acos`. With fdlibm's forms `asin` measured up to 0.9235 ULP and `acos` up to 0.9081 on
  the same kind of sample. The caps of `scripts/bundle-budget.json` take the measured gzip sizes
  for the two bundles that hold the CPU op library: `typeshade/algorithms` single file 56,835 to
  59,287 (+2,452), split initial and total 55,998 to 58,364; `typeshade/random` single file
  38,068 to 40,462 (+2,394), split initial and total 37,264 to 39,623. The floors and the other
  caps do not change. `NOTICE` names the new source and its baked form.

- **`exp2` on the CPU has a wider margin under 1 ULP** (change 0042, milestone 1a). The libm's
  `exp2` took the nearest integer out of its operand and ran its kernel on the rest. It now
  takes the nearest half-integer out, so the kernel runs on half the range, and an odd
  half-step multiplies by sqrt(2), held as a head and a tail: the result is the head plus one
  small term, which holds the head's product with the kernel's result, the tail, and the tail's
  product with it. The numbers that follow are results on samples, not a bound for every
  operand. On 2,800,000 seeded operands the largest error fell from 0.9056 ULP to 0.7873 ULP,
  and the results past 0.8 ULP from 2,083 to 0, before the tail's product joined the small
  term. An independent review of #1199 then measured up to 0.8340 ULP on 115,300,000 operands.
  With the tail's product, the largest error measured is 0.7718 ULP: 0.7718 on the review's
  operands, and 0.7688 on 84,000,000 seeded operands against the exact BigInt reference. No
  result of these runs is past 0.8 ULP. The operand at which a review measured 0.9282 ULP now
  measures 0.0718 ULP, and `exp2` no longer decreases at the two pairs of operands near -0.4973 and
  -0.4977. An integer operand still gives the exact power of two, and a half-integer now gives
  the correctly rounded result. A CPU result of `exp2` may differ from before in the last bit.
  The caps of `scripts/bundle-budget.json` take the measured gzip sizes: `typeshade/algorithms`
  single file 56,681 to 56,835 (+154), split initial and total 55,861 to 55,998;
  `typeshade/random` single file 37,946 to 38,068 (+122), split initial and total 37,138 to
  37,264. The tail's product is 8 and 9 of those bytes. The floors and the other caps do not
  change.

- **`exp`, `exp2`, `log`, `log2` and `ldexp` on the CPU are the libm's** (change 0042, milestone
  1a, slice 2). The CPU oracle and the CPU tier computed them with the engine's `Math.exp`,
  `Math.log`, `Math.log2` and `**`, whose results ECMAScript leaves to the engine. They now
  compute them with routines of the compiler's own libm, one for each function, on an `f64`;
  the result for an `f32` operand is that result rounded once. A result may differ from before
  in the last bit, and it is the same on Node and on Bun. The error of `exp`, `exp2`, `log` and
  `log2` is under 1 ULP. `exp2` of an integer is the exact power of two, and `log2` of a power
  of two is its exact exponent. `ldexp` is the exact product rounded once: `x * 2 ** e` rounded
  twice for a subnormal result. A GPU's functions stay the driver's. No syntax changes, and no
  author-facing name is added. The caps of `scripts/bundle-budget.json` take the measured gzip
  sizes for the two bundles that hold the CPU op library: `typeshade/algorithms` single file
  55,438 to 56,681 (+1,243), split initial and total 54,595 to 55,861; `typeshade/random`
  single file 36,707 to 37,946 (+1,239), split initial and total 35,909 to 37,138. The floors
  and the other caps do not change. The libm derives from fdlibm: `NOTICE`, the libm sources and
  their baked forms carry fdlibm's notice.

- **`sin` and `cos` on the CPU are the libm's, not the engine's** (change 0042, milestone 1a).
  The CPU oracle and the CPU tier computed `sin` and `cos` with the engine's `Math.sin` and
  `Math.cos`, whose results ECMAScript leaves to the engine. They now compute them with routines
  of the compiler's own libm, over every input. The result for an `f32` operand is the `f64`
  routine's result rounded once to `f32`, the same from a call, a module constant and a
  compile-time fold. A result may differ from before in the last bit, and it is the same on Node and on Bun. Each
  routine's error is under 1 ULP; no routine claims a correctly rounded result. `Math.sin(t)` in
  a `"use typeshade"` function may differ in the last bit from `Math.sin(t)` in host code. A
  compile-time `f64` constant that calls `sin` or `cos` takes the libm's value, so its emitted
  literal pair no longer depends on the engine that compiles. A GPU's `sin` and `cos` stay the
  driver's. No syntax changes, and no author-facing name is added. The other 17 functions of the
  libm's list are still the engine's. A shader writer now throws on a
  module that carries a CPU-only operation of the compiler; no author's program can carry one.
  The caps of `scripts/bundle-budget.json` take the measured gzip sizes. The two bundles that
  hold the CPU op library: `typeshade/algorithms` single file 52,990 to 55,438 (+2,448), split
  initial and total 52,182 to 54,595; `typeshade/random` single file 34,300 to 36,707 (+2,407),
  split initial and total 33,551 to 35,909. The three bundles that hold the emit walk, for the
  writer's check: `typeshade/runtime` single file 164,811 to 164,896 (+85), split total 167,003
  to 167,078; `typeshade/emit` 117,278 to 117,367 (+89); `typeshade/fuse` single file 113,264
  to 113,354 (+90), split total 113,824 to 113,902. The floors and the other caps do not
  change.

- **A bare compute entry parameter is refused** (change 0135). `@compute([64]) export function
c(x: u32)` compiled to `fn c(x: u32)`, which Tint refuses, with no diagnostic. It is `TS8029`
  now, in the sentence a `location<…>` on a compute entry has. `TS8029` no longer reports a
  field with no attribute on a vertex or a fragment entry: the compiler gives it its location.
  A fragment input with no location whose name no vertex result has is `TS8010`.

- **A parameter qualifier is written before the parameter, `@inout a: f32` and `@out c: f32`
  (§70, Rule 8.25, change 0137).** It is the language's form: neither half warns on it, and the
  editor drops TypeScript's TS1206 on it, keeps hover and signature help in that form, and no
  longer throws on go-to-definition or rename at `@inout`. The type form of change 0111,
  `a: inout<f32>` and `c: out<f32>`, is refused with `TS8028` in every type position, in the
  compiler and in the editor; `tshc migrate` rewrites it on a parameter to `@inout a: f32`, and
  no longer rewrites `@inout` to the type form. The messages of `TS8073`, `TS8075`, the `TS8018`
  remedy and the host view's reason name `@inout` and `@out`. A plain `tsc`, prettier, esbuild
  and `bun build` refuse a decorator on a parameter of a function, a cost of the owner's
  decision OD-5.
- **Each fuse report group counts its device commands (§71, change 0121).** Required `group.dispatches` includes WebGPU push stages, reduction folds and store-only entries, WebGL2 draws, and zero on the CPU. Group counts sum to the plan total. Hand-built `FuseReport` groups must add the actual count; CPU groups add `dispatches: 0`. This source-breaking type change requires a new minor release before 1.0. Bundle measurements add 23 bytes gzip to runtime, 76 to fuse, 75 to algorithms and 48 to random; split aggregate grows by 100 bytes for runtime and 127 for fuse, with floors unchanged.
- **The program runtime records through a render hardware interface on WebGPU** (change 0120,
  milestone M1). `src/rhi/rhi.ts` declares the interface, internal and in no subpath, and
  `src/rhi/webgpu.ts` is its WebGPU backend, into which `src/runtime/gpu.ts` is folded.
  `createRuntime()`'s WebGPU tier makes its pipelines, bind groups, buffers, textures, samplers,
  frames and passes through it and calls no `GPUDevice`, `GPUQueue` or `GPUCommandEncoder`
  function itself; a `Resident` it binds still makes its buffer on the native device, in the call
  layer (milestone M4). The native calls, their descriptors and the frames are the ones it made
  before, and its API does not change. Two arguments that are not GPU objects now refuse with a
  `TypeError` before WebGPU sees them: `rt.submit()` given something that is not a
  `GPUCommandEncoder` (with the sentence an empty call has), and a geometry's `vertices` or
  `indices.buffer` given an object that is not a `GPUBuffer`. The WebGL2 tier is unchanged
  (milestone M2). The interface and its backend add code to the runtime, so the caps of
  `typeshade/runtime` in `scripts/bundle-budget.json` take the measured gzip sizes: single file
  154,373 to 155,924 (+1,551), split initial 39,339 to 40,779 (+1,440) and split total 156,382 to
  157,876 (+1,494). The floors and the other subpaths do not change.
- **The program runtime records through the render hardware interface on WebGL2** (change 0120,
  milestone M2). `src/rhi/webgl2.ts` is the interface's WebGL2 backend over a
  `WebGL2RenderingContext`: a storage buffer is a data texture of the element type the buffer
  carries (`elem`), its programs are the GLSL ES 3.00 programs the manifest carries, bound by
  name, its encoder runs each command as it is recorded, and it keeps WebGPU's conventions (row 0
  at the top, `position`, depth, `frontFace`, the canvas turned over as it is copied to the
  screen). `createRuntime()`'s WebGL2 tier (`src/runtime/gl.ts`, `gl-draw.ts`) makes its
  textures, samplers, pipelines and passes through it and calls no WebGL2 function itself; a
  dispatch still runs through the call layer's executor (`src/core/gl-compute.ts`), handed the
  backend's context, until milestone M4. The calls the context receives, their order within a
  pass, the errors and their texts and the frames are the ones it made before, and its API does
  not change; the buffers a draw binds are made before its pipeline is bound rather than after.
  `src/rhi/rhi-conformance.ts` is one suite of buffers, textures, passes and a dispatch, each
  case against an answer computed in JavaScript, which `bun run gate:compile` runs on the WebGPU
  and the WebGL2 backend in headless Chromium. The backend adds code to the runtime's deferred
  WebGL2 chunk, so the caps of `typeshade/runtime` in `scripts/bundle-budget.json` take the
  measured gzip sizes: single file 155,924 to 160,166 (+4,242), split initial 40,779 to 40,832
  (+53) and split total 157,876 to 162,180 (+4,304). The floors and the other subpaths do not
  change.

- **The render hardware interface has a CPU backend** (change 0120, milestone M3).
  `src/rhi/cpu.ts` is a software device: buffers and textures are bytes in host memory, and a
  program is a module's CPU tier code (Rule 11.7), a `CpuProgram` (`src/rhi/cpu-program.ts`), in
  place of shader text. A dispatch runs every invocation of every workgroup in the call layer's
  order, with the workgroup memory zeroed for each workgroup, and writes what the call layer's CPU
  tier writes. A render pass draws a `triangle-list` with `src/rhi/cpu-raster.ts`: each triangle
  clipped to `0 <= z <= w`, mapped by the viewport with row 0 at the top, the pixel centres inside
  it covered by the top-left rule, and each interstage value interpolated `perspective`, `linear`
  or `flat` (from the first vertex) as WGSL says. A colour converts as WebGPU converts it to an
  8-bit unorm texel, and a canvas is shown with `putImageData`. It refuses with a `TypeError` a
  depth or stencil test, blending, multisampling, another topology, and an entry that reaches a
  texture, a sampler, a derivative or a barrier (change 0120, item 4 and O6 (a)). The conformance
  suite gains a `"use typeshade"` form of each program, a CPU leg in Vitest, and five cases that
  every backend runs (interpolation, flat interpolation, clipping, the fill rule and
  `front_facing`); WebGL2 did not run the flat case until the fix below, since GLSL ES 3.00
  takes a flat value from the last vertex. The program runtime has a CPU tier on it, internal until milestone M4
  (`src/runtime/cpu.ts`; no public option reaches it): `load()` takes a
  program's CPU code from the manifest's `CPU_PROGRAM` key (O2 (a)) and refuses with a `TypeError`
  a manifest that carries none, one read from JSON or made by `packModule()`; its dispatches and
  passes run on the CPU backend, and a pass into a canvas takes the canvas's `2d` context. The
  runtime's own branches for that tier, the lookup of the CPU program and the GPU backends'
  refusal of one add code to `typeshade/runtime`, so its caps in `scripts/bundle-budget.json`
  take the measured gzip sizes: single file 160,166 to 160,575 (+409), split initial 40,832 to
  41,217 (+385) and split total 162,180 to 162,582 (+402). The CPU backend and the rasterizer
  are in no bundle. The floors and the other subpaths do not change.

- **The call layer's full-screen draw runs through the program runtime** (change 0120, milestone
  M4, part 2a). A draw of a `@fragment` entry (Rule 8.24) loads the entry and a full-screen vertex
  entry as a `Program` of a manifest the call layer makes from the entry's record, takes its
  render pipeline and records one pass into the canvas: through `RuntimeImpl` on WebGPU and on
  the CPU tier, and through the WebGL2 tier's `GlRuntimeImpl` over the canvas's context. The
  tiers, their order, the frames, the refusals and the console lines do not change, and the API
  does not change. A draw that repeats its shapes takes its buffers from the runtime's pool and
  its bind groups from its cache, so after the first draw it makes no buffer, bind group,
  pipeline or sampler on WebGPU and the CPU tier; the `_fp64` guard is the runtime's one texture,
  not one for each draw. The program runtime's CPU frame now rejects with the error its code
  threw, and its buffer pool takes back the buffers of a rejected submit. The draw brings the
  program runtime into the closure of every host face, so caps of `scripts/bundle-budget.json`
  take the measured gzip sizes: `typeshade/runtime` single file 160,575 to 160,602 (+27), split
  initial 41,217 to 41,242 (+25) and split total 162,582 to 162,623 (+41); `typeshade/algorithms`
  52,189 to 52,999 (+810) and `typeshade/random` 33,557 to 34,309 (+752), single file. Their split
  caps, the floors, `typeshade/emit` and `typeshade/fuse` do not change.

- **The call layer's entry call runs through the program runtime** (change 0120, milestone M4,
  part 2b). A call of a `@compute` entry outside a `fuse` scope (Rule 8.24) loads the entry as a
  `Program` of a manifest the call layer makes from the entry's record, takes its compute
  pipeline and records one dispatch: through `RuntimeImpl` on WebGPU and on the CPU tier, and
  through the WebGL2 tier's `GlRuntimeImpl`, whose dispatch no longer leaves the call layer to
  call `runGlCompute` itself. The tiers, their order, the results, the refusals and the console
  lines do not change, and the API does not change. On the CPU tier each buffer holds the value
  the code reads, not bytes, so an `f64` stays a double. A call that repeats its shapes makes no
  object on the device after the first, on WebGPU and the CPU tier. A call in a `fuse` plan runs
  as before. The render hardware interface's compute pass gains `dispatchWorkgroupsIndirect`
  and buffers the `'indirect'` usage, with a conformance case; the WebGPU backend takes a device
  with no `createComputePipelineAsync` or `onSubmittedWorkDone`, as the call layer did; the
  program runtime's buffer pool gives its buffers back last in, first out (#1133), and a bind group
  over a pooled buffer is keyed by the size it binds. The caps of `typeshade/runtime` in
  `scripts/bundle-budget.json` take the measured gzip sizes, measured after `main` with change
  0131: single file 159,268 to 159,626 (+358), split initial 41,242 to 41,557 (+315) and split
  total 161,356 to 161,753 (+397). The floors and the other subpaths do not change.

- **The design rules say what TypeShade borrows (change 0100).** `docs/language-design.md`
  now defines a `"use typeshade"` program by its own rules: a form borrowed from ECMAScript keeps
  ECMAScript's meaning, a form borrowed from WGSL keeps WGSL's, and a rule records each
  difference (Rules 1.1 and 1.3). New §1.8 adds Rules 1.4 to 1.7: TypeScript's spelling first,
  the representation is the compiler's, TypeShade code is compute code, and every extension
  projects to valid TypeScript. Rules 2.1, 3.6, 4.1, 4.5 and 13.6 follow, and Appendix B lists
  the open units of `docs/typeshade-plan.md`. No program changes its result or its diagnostics.
- **O2 reuses values across calls and storage reads.** Specialization, producer/consumer
  fusion, aggregate splitting and shared arithmetic helpers remove intermediate work.
  Stable storage regions and bounded loops reuse loads; writes and synchronization end reuse.
  Scoped loop hoisting, overwritten-copy sinking and final reduction-barrier cleanup are included.
  SwiftShader measurements, controls and limitations are recorded in `docs/performance.md`.
  Paired Linux bundle measurements use Bun 1.4.4 against `64a9a5db`, retaining all exports at gzip level 9.
  Runtime single-file/aggregate bytes change from 134,408/136,477 to 143,872/145,808;
  emit changes from 101,183 to 110,453 in both forms;
  fuse changes from 95,844/96,260 to 105,237/105,745.
  Seven exceeded caps take these measured values. Runtime/fuse initial caps, all floors,
  algorithms and random remain unchanged. Public APIs and language rules are unchanged.

- **Reuse default WGSL within a host compilation.** The Vite host manifest uses the front
  end's already validated output, avoiding a second default emit/optimization. Explicit emit
  options still run their own pipeline. Generated shader/host code and diagnostics are unchanged.
  Paired Linux measurements on 2026-10-30 with Bun 1.4.4, retaining all exports at gzip level 9,
  increase emit from 101,178 bytes at `31b7066b` to 101,183 bytes in each build form.
  Only the single-file and split initial/aggregate caps rise by five bytes; all floors and other caps remain unchanged.

- Record the merged `typeshade/emit` bundle at 101,178 gzip bytes on Bun 1.4.4.
  Its single-file and split initial/aggregate caps rise by three bytes; all floors and other caps remain unchanged.

- Accept `T | null` and `T | null | undefined` in function-scope declarations, including classes, members, callbacks and generics. Preserve absent identity through conversions, strict tests, narrowing and optional chains (0098).

- **Boundary allowances follow paired Windows/Linux correctness measurements.** Each stock/
  candidate pair used the same Bun/dependencies within its host, retaining all exports with
  gzip level 9. Stock was `05618`, with only source-path normalization in the Windows control
  and no source changes in Linux CI. On Windows
  (Bun 1.4.2+744846f84), single-file bytes changed from 127,219 to 128,028 for runtime and
  88,842 to 89,476 for fuse. Emit's split initial/aggregate changed from 95,174 to 96,435 bytes;
  fuse's split aggregate changed from 89,117 to 89,764. Those Windows measurements initially
  set five caps. Stock Windows fuse was already 2 bytes above its old 88,840 cap. Runtime's
  measured Windows split initial/aggregate remains 35,086/129,192.
  Paired Linux CI runs used the same Bun 1.4.4+38afee6c8: runtime's split initial changed
  from 36,293 to 36,292 and aggregate from 129,352 to 130,101 (+749); fuse's initial changed
  from 13,591 to 13,592 (+1) and aggregate from 89,207 to 89,859 (+652). Fuse's entry grew
  from 203 to 204 bytes while its initial shared chunk stayed 13,388. Linux single-file
  runtime/fuse measured 127,219/88,840 for stock and 128,028/89,473 for the corrected sources.
  The caps use the observed maxima across both hosts: runtime aggregate 130,101, fuse initial
  13,592 and fuse aggregate 89,859. There are seven changed cap keys against `05618`; runtime's
  initial cap stays 36,293, and every floor and other cap stays unchanged. The first Linux CI
  failure exposed the omitted split-cap coverage; it did not report a forbidden runtime dependency
  or CSP scan failure. The final common-face bake measures algorithms at 43,486 bytes, down 9
  from stock's 43,495; random remains 28,736 bytes. These are bundle-size measurements, without
  a GPU performance claim.

- **One explicit command initializes a Vite host project.** (Proposal 0085, initializer stage;
  surface §64.) `tshc init` configures the plugin, host-view resolution, shader project and synchronization hooks.
  It preserves unrelated settings and JSONC comments, refuses conflicts before writing, and makes no change on repetition.
  Standard Vite app references are selected automatically; `--project` selects another host config.
  Generated install, typecheck and build scripts synchronize views in order, with shared shader diagnostics before checks and builds.
  Explicit `--allow-empty` lets those hooks run before the first shader. Existing check/sync defaults and manual setup remain supported.
  Dynamic Vite configurations retain the manual path. No runtime initialization side effect, dependency, binding layout or release is added.

- **Console recording is available without emitter setup.** (Proposal 0085.) Normal manifests
  retain `variants.console` for reachable, recordable entry calls, disabled by default.
  `rt.load(manifest, { console: true })` selects it without IR or an emitter import.
  Legacy enabled builds keep `console`; explicit pack/Vite `console: 'never'` strips both.
  Actual WebGPU execution checks both this runtime and the pre-change schema-2 reader.
  Measured gzip bytes, with the split of `src/rhi/webgl2.ts` (#1578) in `main`: runtime
  single 178,698 → 178,813; split initial 52,043 → 52,095, aggregate 180,803 → 180,857.
  Emit single, initial and aggregate 124,649 → 124,657. Only the exceeded budgets moved to
  these measurements; all floors and the other closures remain unchanged.

- **Kernel fusion facts are generated by default.** (Proposal 0085, compiler-facts stage;
  Rules 8.22, 8.23 and 11.13; surface §64, §65 and §71.) `typeshade()` and `hostFace()` include
  eligible kernels' full-layout facts and portable loop IR. `fuse: true` keeps the default;
  `fuse: false` omits the facts to reduce generated size. Eligible ordinary calls retain private
  input projection with facts present. Resident and fused calls keep full layouts.
  Metadata-free benchmark controls now request `fuse: false` explicitly.
  Measured on 2026-10-23 with Bun 1.4.3, imports external and gzip level 9: the five-kernel
  loop-fuse module is 4,289 bytes by default and 2,575 with `fuse: false` (1,714 more).
  A four-field object-input fixture is 2,033/1,429 bytes (604 more). Explicit `true` matches
  the default in both fixtures. These are payload measurements, without a performance claim.

- **Device owners negotiate their own capabilities.** (Proposal 0085, instance-options stage;
  Rule 11.8; surface §69.) `createDevice({ limits, features })` validates and copies requirements
  independently of the default owner. Requested devices negotiate them; supplied devices and runtimes
  must already enable them. Unavailable WebGPU requirements follow the owner's remaining tier policy.
  Existing default-owner `configure()` restrictions remain. Measured on 2026-10-23 with Bun 1.4.3
  and 1.4.4, retaining all exports: runtime single-file gzip grows from 126,968 to 127,219 bytes.
  Split initial/aggregate budgets move from 36,015/129,057 to measured 36,293/129,352 bytes.
  Algorithms measures 43,495 bytes (previous actual 43,488, budget 43,491) and random 28,736
  (previous actual 28,725, budget 28,729); their single-file and split budgets use those measurements.
  Emit and fuse budgets and every floor stay unchanged. No performance or release claim is assigned.

- **Local declarations destructure fixed-length arrays.** (Proposal 0086; surface §14 and
  §18.) `const [a, , c] = xs`, shorter patterns, homogeneous tuple annotations and nested
  object/array patterns lower to ordinary indexed reads and local copies. A literal binding
  source can infer its array type. Source calls and nested getters run once. Existing numeric
  conversion rules remain unchanged; defaults, rest and unknown-length patterns remain refused.

- **Device fusion needs no registration import.** (Proposal 0085, automatic-loading stage;
  design rules 11.11 and 11.13; surface §65, §67, §69 and §71.) `device.fuse()` records its body
  synchronously and reserves its queue position before loading a fixed package-owned executor.
  Loading failures reach recorded calls and written residents, and release scratch storage.
  Named and registration-only `typeshade/fuse` imports remain supported. Deploy all emitted assets.
  The boundary gate scans every split chunk and refuses missing, remote or computed import paths.
  Measured on 2026-10-23 with Bun 1.4.3, keeping every public export: the runtime single-file
  budget grows from 45,112 to 126,968 gzip bytes because that form inlines the executor.
  Repeated split fixtures measure 6,922–6,924 entry bytes, initial shared code 29,091,
  executor 73,786, WebGL2 runtime 18,599 and deferred shared code 657: initial 36,013–36,015
  and aggregate 129,055–129,057 bytes. Split budgets use the measured maxima.
  These are different build forms, not a claim that initial loading got smaller.
  The fuse single-file budget grows from 86,586 to 88,840; its split initial/aggregate values
  are 13,591/89,207 bytes. Emit measures 95,174, algorithms 43,488 and random 28,725 bytes;
  their single-file budgets remain 97,500, 43,491 and 28,729. New split budgets record measured
  initial and aggregate values, with separate floors. No release is assigned.

- **Ordinary host calls infer their device owner.** (Proposal 0085, owner-inference stage;
  design rule 11.8; surface §65, §67 and §69.) Kernel functions, compute entries and draws
  select the unique owner of their resident arrays and device-created textures, including
  indirect workgroup counts. Plain values select no owner. Mixed owners are refused before
  execution. Calls captured before disposal complete; later calls are refused. A WebGPU canvas
  rebuilds device-specific drawing resources when its owner changes. Automatic fusion loading
  remains pending. Measured on 2026-10-23 with Bun 1.4.3: runtime grows from 45,092 to 45,112
  gzip bytes, fuse from 86,459 to 86,586, algorithms from 43,440 to 43,491 and random from
  28,673 to 28,729. Each budget moves from its previous value to that measured value.
  The emitter remains 95,174 bytes within its 97,500-byte budget. No release is assigned.

- **Host calls select an emulated-double flavor automatically.** (Proposal 0085, first stage;
  design rule 11.8; surface §39 and §65.) `createDevice()` and the default call owner now use
  `'auto'`: actual device or retained creation-adapter signals select `'integer'` on Apple or
  Metal, otherwise `'float'`; CPU selects `'float'`. Explicit overrides remain supported.
  Unknown GPU signals retain the float fallback without proving precision on that hardware.
  `DeviceOptions` rejects conflicting `prefer`, `device` and `runtime` values during type checking
  as well as execution. Compose extended options with an intersection instead of an interface
  extending `DeviceOptions`. No release is assigned. Measured on 2026-10-23 with Bun 1.4.3:
  runtime grows from 44,873 to 45,092 gzip bytes, fuse from 85,831 to 86,459, algorithms from
  42,818 to 43,440 and random from 28,054 to 28,673. Their budgets move from 44,900 to 45,092,
  86,000 to 86,459, 42,850 to 43,440 and 28,100 to 28,673 respectively. The emitter remains
  95,174 bytes within its 97,500-byte budget. Compiler and CSP boundaries remain enforced.

- **Hosts read shared build and device information.** (Proposal 0083; design rules 11.8,
  11.11 and 11.17; surface §65 and §69.) `buildInfo` and `TypeShadeBuildInfo` expose the
  package version and nullable clean source revision from the root and runtime entry points.
  Modified or unstamped sources report `revision: null`. `Device.info` and `Runtime.info`
  expose frozen historical `DeviceInfo` snapshots of the actual opened device or context,
  with enabled WebGPU capabilities and explicitly attributed nullable identity. External
  devices never cause an unrelated adapter request. No telemetry or per-call execution
  attribution is added. On 2026-10-22, main `918c0149` measured 44,244 gzip bytes for
  `typeshade/runtime`, 42,587 for `typeshade/algorithms` and 27,822 for `typeshade/random`.
  With the integrated metadata helpers they measure 44,847, 42,800 and 28,037 bytes.
  Their budgets move from 44,600 to 44,847, from 42,587 to 42,800 and from 27,822 to
  28,037 bytes respectively. Fuse measures 85,827 bytes within its 86,000-byte budget.
  The compiler and package remain outside the runtime closure.

- **Private kernel input projection (0082).** Read-only flat scalar object arrays can upload
  only live fields. Full logical validation and field-read order remain intact. Resident,
  fused, written and unproved inputs keep full AoS. No public API or external buffer layout changes.
  Bundle measurements with Bun 1.4.3: the algorithms budget moves from 42,400 to 42,587 gzip bytes,
  and the random budget from 27,600 to 27,822. The measured values include private packing and variant selection.

- **Proposal 0081 is complete in the compiler.** A numeric `Record` accepts enum or integer
  literal keys with values 0 through N-1 and indexes by value. Kernel `Map` and `Set` parameters
  accept string literal key types, converting host strings to GPU ids and back in insertion
  order. Open string keys remain refused. The `string-keys-record` host example runs on all
  three tiers. Deviation D1 remains open: bindings and arrays with no size retain numeric ids
  and Record arrays in id order.

- **A WebGL2 draw sets the stencil test and the polygon offset from its pipeline.** (Proposal 0064, design rule 11.11, surface §69.) Every draw sets `STENCIL_TEST` and `POLYGON_OFFSET_FILL` from its pipeline, and the stencil functions, operations and masks when the pipeline has `depth.stencil`. A value that the host set through `Runtime.device` no longer reaches a runtime draw. A pass leaves the stencil test, the stencil functions and operations, and the polygon offset as its last draw set them. It sets the stencil write mask to full. No version is published, so this is not yet a breaking change.

- **`depth.compare` is a `CompareFunction`, and every key of a render state is checked.** (Proposal
  0064, design rule 11.11, surface §69.) A typo in `depth.compare` stops compiling under `tsc`. A
  state held in a variable without an annotation does too. Annotate it with `: RenderState`,
  `satisfies RenderState` or `as const`. `SamplerOptions.compare` takes the same type. An unknown key
  on `RenderState` is a `TypeError` that names the key. An unknown key on `depth`, `primitive`,
  `multisample` or an object target is a `TypeError` that names the keys that object takes.
  Two spellings of one state, with a default written or omitted, give one `RenderPipeline`. A WebGL2
  pass clears depth and stencil with two calls. It sets its viewport, depth range and blend
  constant at its start. It gives the host's values back at its end. Measured on 2026-10-19 after
  the second merge of `origin/main` (`492902c3`), `typeshade/runtime` is 38,254 bytes gzipped
  against a budget of 39,000 bytes, the budget `main` records. The baseline before proposal 0064
  was 30,389 bytes against 30,450 bytes.
- **A pass checks every key and value of its targets.** (Proposal 0064, design rule 11.11, surface §69.) An unknown key on `PassTargets`, a colour entry, a depth attachment or a `stencil` object is a `TypeError`. The sentence names the key and the keys that object takes. A WebGPU name, such as `depthStoreOp`, is refused with its TypeShade name. A depth `clear` outside 0 to 1 is refused on both tiers, whatever the load. `stencil8` is refused as a depth attachment. The doc of `PassTargets` no longer says that every attachment is stored. No version is published, so none of this is a breaking change yet.
- **A colour entry of a pass is typed.** (Proposal 0064, design rule 11.11.) The object member of a colour entry is `object & { readonly target?: never }`. A typo in a colour entry stops compiling. A host object with its own `target` property takes the typed arm. A literal host object with an unknown key, written inline, stops compiling. No version is published, so this is not a breaking change yet.

- **A host picks the flavor of the emulated double at run time** (proposal 0073; design rules
  8.22, 11.8 and 11.13; surface §39, §64, §65 and §71). The generated module of a `.shade.ts`
  file that emulates `f64` carries its WGSL under both flavors, `'float'` and `'integer'`, and
  each kernel function that lowers carries its own. `createDevice({ fp64Flavor })` sets the
  flavor of a device and `device.fp64Flavor` reports it; `configure({ fp64Flavor })` sets it for
  the default owner. A kernel call, an entry call, a draw and a `fuse()` plan of that owner
  dispatch the WGSL of its flavor, the `_fp64` guard bound under `'float'` and absent under
  `'integer'`. The default stays `'float'`, byte for byte, and a module that emulates no `f64`
  is unchanged. `typeshade/runtime` exports `recommendFp64Flavor`, `isAppleGpu` and
  `Fp64FlavorSignals`, so a host that ships the runtime alone can pick the flavor from a WebGPU
  adapter's `info` and the user agent.
- **Every name TypeScript accepts compiles on both targets** (proposal 0070; design rules 3.2,
  3.3, 3.4, 9.5 and 12.3; surface §10, §48, §62 and §68). A binding, an override, a struct, a
  field, a helper function or an entry point whose name a target reserves or cannot spell takes a
  fresh spelling on that target (`half_`, `Self_`), and every reference with it. Reflection and
  the manifest name each emitted spelling beside the authored name: `emitted` is the WGSL one, and
  `emittedGlsl` is present where the GLSL one differs. The manifest is schema 2. The host binds and
  calls by the name written. `TS8068` keeps only its strict-mode meaning, a declaration that binds
  `eval` or `arguments`; its reserved-name errors and warnings are gone. A local or a helper
  parameter named like a builtin its function calls is respelled too.
- **A tiled compute entry is a call inside a `fuse` scope** (proposal 0069; design rules 8.24,
  11.8 and 11.13; surface §67 and §71). An entry call in the body of `fuse` is recorded, not
  refused: it forms a group of its own in the plan (fact F8), so no kernel call joins it, and it
  runs in the order the body made it. Its storage arrays with no size are `Resident`s, and a host
  array in their place is a `TypeError` that names the binding. A draw and a kernel call that
  writes a host array stay refused. A tiled entry that reaches a barrier needs a GPU tier there
  too: on a host with no WebGPU device and no WebGL2 context the plan is refused, as the call is
  outside a scope.
- **A builtin's scalar overload returns `ScalarOf<P0, …>`** (proposal 0063; design rules 9.6
  and 12.7; surface §49). The ambient library declares one type alias, `ScalarOf`, a new "type
  machinery" row of the extension table: the scalar of the first argument that carries a brand,
  `bool` for a boolean, `number` when none does. Each of the 49 scalar overloads generated from
  Tint's `core.def` returns it in place of a conditional chain written into the overload, five
  arms per argument. `pow`'s declaration goes from 462 characters to 92
  (`pow<P0 extends number, P1 extends number>(a0: P0, a1: P1): ScalarOf<P0, P1>`), `clamp`'s
  from 681 to 125, and the 49 lines from 15 727 characters to 3 735, so `dist/shade.d.ts` and a
  reference page print no brand symbols. No type moves: a call hovers as before
  (`pow<f32, f32>(a0: f32, a1: f32): f32`), and the compiler emits the same text. `ScalarOf`
  written where a shader type is due is refused, `TS8002`, in the compiler and in the editor
  alike. The name returns with a new meaning: an earlier row `ScalarOf`, a vector's element
  type, left the table with proposal 0007 (#210).
- **An `f32` scatter with `+=` at a computed index runs on the CPU tier in the tree order**
  (proposal 0056, step 2, slice 2a; option C; surface §65). In a kernel function's loop,
  `g[idx[i]] += x[i]` on an `f32` parameter array folds the contributions to each element in
  Rule 7.2's 256-wide tree, over the iterations in order. The CPU tier and the oracle compute it
  at the precision of the call. The GPU tiers do not lower it: the proof refuses it there, and
  `TS8070` stays. A program that compiles today computes the same, except a kernel loop that
  scatters `f32` values at an index the proof cannot show distinct: its sum now follows the tree
  order, which may differ from the sequential sum in the last places. The determinism report
  lists the scatter as an `order` row.
- **A reduction is one submission, with the dispatches that fold its partials** (proposal 0058,
  deviation D7; design rule 11.13; surface §71). The loop of a kernel function that reduces
  (`s += xs[i]`) and the dispatch for each level of its partials were a submission each, and the
  host read the partials back before every level. The partials of every level are now one device
  buffer for each variable that the loop and every level bind, each level has a uniform buffer of
  its own, and the one submission that holds the dispatches also copies the folded slot of each
  variable, from which the call makes its result. Nothing is read back between the levels. Inside a
  `fuse` scope the reduction joins the one submission of the plan, and the plan no longer submits
  what it holds before it: `add`, `mul` and `total` report 1 submission over 1,000 elements and over
  70,000, where they reported 2 and 3, and the copy of the folded slot adds none. A reduction called
  outside a scope runs through the same function, so it is one submission and not one for each
  level, and the error the device reports for a reduction with a level says "calls" where it said
  "call". The tree order of Rule 7.2 is untouched, and the results are the bits they were:
  `bench-reduce.mjs` holds a sum of random `f32` numbers to the same bits apart, in a scope and on
  the CPU tier, and the import journey's `f32`, `i32` and emulated `f64` reductions still equal
  their references. Measured on headless Chromium's WebGPU, a software adapter (SwiftShader), with
  the page counting `queue.submit` and `dispatchWorkgroups` on their prototypes: `add`, `mul` and
  `total` are 2 dispatches in 1 submission over 32,768 elements and 3 in 1 over 1,048,576 (2 and 2,
  and 3 and 3, before); the three calls apart are 4 dispatches in 3 submissions and 5 in 3 (4 and 4,
  and 5 and 5, before); the device is asked for 2 to 4 buffers fewer. In a browser that ran both
  builds and alternated the samples, `add → mul → total` over scratch arrays in a scope took 40.6 ms
  against 45.0 ms over 32,768 elements (the median of 100 paired differences is 4.3 ms, 69 of the
  100 pairs faster), and 1,643 ms against 1,683 ms over 1,048,576 (20 pairs), and `total` alone took
  the same time before and after. This is host wall time on a software device on a shared machine,
  not a hardware claim. The `typeshade/fuse` bundle is 74,243 bytes minified and gzipped (73,890
  before), within its budget of 86,000, and `typeshade/runtime` is 29,343 (29,340), within 29,800.
- **A flat `f32`, `i32` or `u32` array is copied as bytes.** A runtime-sized array whose host value is
  the matching typed array is validated, uploaded and read back by one copy of its bytes, not by one
  `DataView` call per element. Every value that is not a NaN is the same as before. A NaN keeps the
  bits it had, where the element path rewrote them, so a NaN's payload can differ from earlier
  builds. On Node, for 1,000,000 `f32` elements, the upload went from 10.1 ms to 1.7 ms and the
  readback from 9.9 ms to 0.4 ms (`scripts/pack-bench.ts`; host time, not a GPU measurement).

- **A struct or array held in a WGSL `let` is passed by pointer, and more returned structs are
  written in place (change 0105, #835).** A struct the module declares, or a fixed-size array, in a
  `let` becomes a `var` nothing writes, so a method on it takes a pointer, not a value copy. A
  struct returned into a module variable or a `read_write` storage element is written there
  through an `_into` copy of the callee. An index with no call is read in place, and writes are
  compared by path. Over the 148 WGSL goldens, methods taking their object by value fall from 72
  to 6.

- **A struct or array local reads the place it copies, and a returned struct is built in the
  caller's local (change 0104, #832).** A `const`, or a `let` never written, that copies a place
  reads the place itself when nothing writes it while the local is read. On WGSL, `dst = f(...)`
  into a local `var` calls `f_into(&dst, ...)` when that saves a copy. On WebGL2,
  `const q = items[i]` on an emulated storage element now compiles; it was `TS8015` before.

- **A call hands a place to a callee that only reads it (change 0103, #827).** On WGSL a read-only
  struct or fixed-size array parameter takes a pointer for each address space its calls pass a
  place in. A call keeps a by-value copy when its argument is no place or the place can change
  during the call. On GLSL ES 3.00 a callee given a module-scope place reads it by name, so a
  uniform block is no longer rebuilt at each call, and a read-only method on an emulated storage
  element now compiles for WebGL2.

- **A splat stays one constructor of its scalar (#831).** `vec4f(x)` now emits `vec4<f32>(x)` in
  WGSL and `vec4(x)` in GLSL, where it emitted `x` four times. A call in a splat is no longer
  spelled four times, and `vec2<f32>(0.5, 0.5)` becomes `vec2<f32>(0.5)`. 62 emit goldens change.

- **`cse-local` binds a repeated expression in a function that also calls something that writes
  (#829).** The pass used to skip the whole function. It now skips only the statement whose own
  expressions hold such a call, and binds repeats in every other statement to a `let` placed just
  before it. Values don't change.

- **The host call layer creates WebGPU pipelines with the asynchronous form (#706).** A kernel or
  entry called from the host, alone or in a `fuse` scope, and a host draw now use
  `createComputePipelineAsync` and `createRenderPipelineAsync` when the device offers them, as the
  program runtime already did. A device without them keeps the synchronous form. Chrome compiles a
  synchronous pipeline on its GPU process's main thread, which stops painting for the compile.

- **A `fuse` scope run again reuses its uniform buffer and bind groups on WebGPU (#658).** Each
  device keeps one growing uniform ring, bound at dynamic offsets, and a cache of bind groups of up
  to 512 entries. A `Resident`'s buffer leaves the cache before it is destroyed or replaced. A warm
  scope in `scripts/bench-fuse-scope.ts` makes no new uniform buffer or bind group. WebGL2, the
  CPU tier and draws are unchanged.

- **The WebGL2 compute executor links its programs once per context (change 0054, #520).** A
  dispatch used to compile and link its pass program and scatter each time; a per-context cache
  now keeps them, and a lost context links again. The host no longer reads the log's values back.
  On SwiftShader the compute corpus fell from 2446.5 ms to 242.4 ms.

- **The WebGL2 compute executor runs a pass as one draw of points (change 0054, #523).** One vertex
  is one invocation, and transform feedback captures its whole record in one draw. Records stay on
  the GPU between passes, and the host reads only their first texels. A multi-pass program no
  longer stops at its first pass on a feedback-loop error.

- **A WebGL2 compute read-back no longer blocks the page (change 0054, #524).** A read-back now
  waits on a fence and yields to the page between polls, then reads the words from one pixel pack
  buffer. A lost context throws with a message. The call layer's WebGL2 tier awaits the executor.

### Added

- **The host view spells each type with the shader's name, from the host type family** (change
  0116 with its Amendment 1; Rule 8.21, surface §64 and §74). `typeshade/runtime` exports, as
  types only, one name for each value type a shader writes: `f32`, `f64`, `i32`, `u32` and
  `bool`; `vec2` to `vec4` with their `f`, `i`, `u`, `b`, `f64` and `d` forms; every `matCxR`
  with its `matCxRf` alias and the `matN` spelling, a square one taking `f64` as a type argument;
  and `array<T>` and `array<T, N>`. Each is a name for a host value of Rule 8.21, which does not
  change. A scalar is the `number` or `boolean` it is, with its name as an optional phantom
  property, so a plain literal is one and an `f32` is not a `u32`. A vector and a matrix are
  `readonly` tuples of their components, and a matrix also has its name. `array<T>` is the typed
  array, or the array of structs, with its `Resident`; `array<T, N>` is a `readonly T[]`. The host
  view writes every parameter, result, constant, field and binding with those names and imports
  the ones it writes: `run(out: array<f32>, xs: array<f32>, filters: array<OnePole>, block: u32)`.
  A struct goes by its name as an argument and as a result, the class for an exported class, so
  a host passes an instance it built with `new`; the call still takes a plain object of the
  fields. A struct binding in the manifest's `Pack` is its name beside its packed forms. A result
  is `readonly`. A host program keeps type-checking where it holds each value in the shape the
  old spelling gave it; the exceptions are listed in §64 (a result written in place, a value of
  one name where another goes, a matrix of unknown length, a result held in a mutable tuple type,
  a plain object where a class's instance goes). The baked views of `typeshade/algorithms` and
  `typeshade/random` spell their scalars with the names (`axis: u32`, `Promise<f32>`), and a
  kernel function's numeric `Set` or `Map` key is `u32`, `i32` or `f32`. The family is held to
  the ambient library's value types, one for one, by `src/runtime/host-types.test.ts`. The
  runtime's split build moved by 1 gzip byte, from the names Bun's minifier gives the entry
  chunk, measured with Bun 1.4.4.
- **The host view carries the author's JSDoc** (proposal 0108; Rules 8.20, 8.21 and 11.8, surface
  §64). Each JSDoc block above an exported declaration of a shader module is written into the host
  view, as the author wrote it and in source order: on a function, a constant, an `enum` and each
  of its members, a class, an `interface` or a `type` and each of its fields, a `@compute` entry, a
  kernel function, a full-screen `@fragment` entry and an export that is `never`. A class carries
  the comment of each member the view declares, on the member's line: the constructor, a method,
  each half of an accessor and a static method (item 4 of the proposal, after change 0109 made a
  class a value of the host face). A member the view declares `never` has the author's blocks
  first and the sentence of the view at the end of the last block. A member a class takes from an
  exported base class stands in the base, with its comment, and a class declared without `extends`
  carries the comment of the base member. An overload signature with no body is not copied. A
  static field has no line in the view, so its comment is not copied either. A re-export of
  another shader file carries the comment of the file that declares it. The sentence the view
  writes itself stands at the end of the last block, after one empty comment line, so a hover
  shows the author's words first. The sentence of a kernel function and of a `@compute` entry also
  says that a call whose written arrays or bindings are all `Resident`s, and that returns nothing,
  may be made without `await`. The generated module does not change. The baked views of
  `typeshade/algorithms` and `typeshade/random` carry the comments of their shader sources.
- **A swizzle of distinct components is an assignment target** (proposal 0106; Rules 7.1 and
  7.2, surface §7 and §9). `v.xy = r`, `p.zx += r` and `c.rgb *= s` compile, for `=` and every
  compound `op=` the vector has. Every old component the operation reads is read into one `let`
  before any is written, so `d.xy *= d.yx` with `d = vec2(2., 3.)` gives `vec2(6., 6.)`; a
  non-constant index of the target that reads a place or calls is read once, first. The emitted
  code is one write per component on WGSL and GLSL ES 3.00, so WGSL's `swizzle_assignment`
  extension is not needed. A swizzle that names a component twice (`v.xx = …`) stays `TS8018`
  and names the component; an `@inout` argument, `++`, `--` and an emulated-double lane still
  take one component. On a read binding `v.xy = …` is now `TS8005`.

- **A `Math` member is bound to a short name with a `const`** (proposal 0113; Rules 6.3, 9.4 and
  9.5, surface §12 and §14). `const { sqrt, sin, PI } = Math`, `const { sqrt: s } = Math` and
  `const s = Math.sqrt` bind each name as an alias of the member, at module scope and in a
  function: a call is the member's call, a constant is its inlined `f32` literal, and nothing new
  is emitted on WGSL, GLSL or the CPU oracle. A bound name hides the builtin of its name in its
  scope, so `sqrt(v)` on a vector is refused there in both halves, with a sentence that names the
  fix (`TS8003`). A `let` of a function member, a rest element, a default and an `export` of a
  bound member stay refused (`TS8099`, `TS8014`). No code, export or example is added.

- **An exported class is a value of a module's host face** (change 0109; Rules 8.20 and 8.21,
  surface §64). A host file imports a class of a `.shade.ts`, builds an instance with `new`,
  which checks and converts its arguments and runs the class's constructor on the CPU tier, and
  calls its methods, accessors and static functions there; a method that changes its object
  writes the instance's fields back in place, and one that returns `this` returns the instance.
  The host view declares `export declare class`, with `extends` where the class above is exported
  as a class too and `abstract` where the class is, and the generated module exports a JavaScript
  class whose chain follows, so `instanceof` holds. A member that fails Rule 8.20's conditions is
  declared `never` with its reason, and the class stays a value; a class with a field that has no
  host value stays a type, `export interface`; a generic class stays `never`. An instance is taken
  wherever a struct's object is, and a struct a result holds is an instance of its class when the
  class is exported and not abstract, built without its constructor. `HostFace.exports` reports a
  class as its struct, so `hostFace` keeps the shape of its result. The class helpers in
  `typeshade/runtime/internal` (`callMember`, `fromShaderIn`) are dropped from every subpath;
  the budgets moved by 5 (runtime, split aggregate), 1 (fuse) and 6 (random) gzip bytes,
  measured with Bun 1.4.4 against `78a9060`.

- **A `Resident` of instances reads back as instances** (change 0109, Amendment 1; Rule 11.8,
  surface §65). `resident(value)`, `device.array(value)` and `r.write(value)` copy the value with
  the class of each object kept: an element of an array of structs, and a struct that a field
  holds. `await r.read()` returns a new copy with the same classes, each instance made from its
  class's prototype with the fields its own properties and its constructor not run, as a struct
  that a result holds is made; a plain object stays a plain object. A call that writes the
  `Resident` changes the fields on every tier, so `instanceof Voice` holds on what `read()`
  returns and `tick()` runs on it, as `Resident<Voice[]>` said (issue #945). The bytes that a GPU
  tier binds do not change. The copy no longer calls `structuredClone`, which an
  `AudioWorkletGlobalScope` does not have: a typed array is sliced, an array, a `Map` and a `Set`
  are copied entry by entry, and any other object level by level, so each place of the copy is a
  value of its own, also where the value given shares one array between two places. The runtime
  bundle grew by 33 gzip bytes (split initial +39, aggregate +40) and `typeshade/fuse` by 47
  (split initial +57, aggregate +57), measured with Bun 1.4.4 against `480b6a64`; the budgets
  moved by those bytes.

- **A kernel function's loop runs over a trip count the device holds** (proposal 0094, stage 3;
  Rules 8.21, 8.22, 11.8 and 11.13, surface §65 and §71). The statements before a loop, its start
  and its bound may read the elements of the function's arrays and what an earlier loop of the same
  call wrote, `out.length` of a pushed array included: `const n = count[0]; for (… j < n …)` no
  longer runs the function on the CPU tier. On WebGPU a range entry of one invocation computes the
  loop's start and trip count and the workgroups of its dispatch into a buffer the call makes, and
  the call dispatches the loop with `dispatchWorkgroupsIndirect` from it, in the same submission,
  with nothing read back; a trip count of 0 dispatches no workgroup. WebGL2 computes the range on the
  CPU tier from its host copies and draws the iterations inside the array the loop writes, and the
  CPU tier runs the function as written. A write such a loop makes past an array's end is dropped
  on every tier (decision D2): the front end guards each such write by the array's length in the IR,
  and the host no longer checks such a loop's writes before it runs. A function whose ranges read no
  element keeps its WGSL text and its face byte for byte. A loop over such a range that pushes or
  reduces, stores into a texture, writes through an `@inout` argument or writes an array the
  statements before it read runs the function on the CPU tier, and the host view says why. In a
  `fuse` scope such a call forms a group of its own, `b reads its trip count from an array`. The
  call layer grows the bundles, so the budgets move to the measured sizes: `typeshade/runtime`
  130,348 to 130,982 gzip bytes, its split initial 36,460 to 36,465 and its split total 132,484 to
  133,119; `typeshade/fuse` 91,789 to 92,409, its split initial 13,770 to 13,772 and its split total
  92,207 to 92,845; `typeshade/algorithms` 46,799 to 47,399 and `typeshade/random` 30,732 to
  31,308, each with its split initial and total. Every floor and `typeshade/emit` stay unchanged.
- **A kernel function pushes after a length a `Resident` holds, and two loops push onto one array
  on the device** (proposal 0094, stage 2; Rules 8.21, 8.22, 8.23, 11.8 and 11.13, surface §65 and
  §71). An array a loop pushes onto may come as `{ array, length, offset? }`: element `offset` of
  the `Resident<Uint32Array>` `length` is its length when the call runs, the pushes append after
  it, and the call leaves the new length there. On WebGPU the call runs a second WGSL text, in which
  the scan starts at the held length and writes the new length into it, so the count stays on the
  device and a call that returns nothing reads nothing back. A function that lowered before keeps
  its WGSL text byte for byte. The CPU tier starts the push count at the held length and writes the
  new one into the host copy. The call refuses, with a `TypeError` before anything runs, the object
  on an array no loop pushes onto (decision D5), a `length` that is not a live
  `Resident<Uint32Array>` made with `resident()` or `device.array()`, an `offset` that is no whole
  number or is past it, and a `length` that is another argument; the host view types the object on
  a pushed array only. Two loops that push onto one array now run on WebGPU, the second after the
  first (closing deviation 3 of change 0078), and a store after the loops may read a pushed array's
  length, `count[0] = list.length`. In a `fuse` scope such a call forms a group of its own,
  `b pushes after a held length`. On a device that allows a stage fewer storage buffers than the
  entry that stores after the loops binds, the call runs on the next tier and says why. The call
  layer grows the bundles, so the budgets move to the measured sizes: `typeshade/runtime` 129,082
  to 130,348 gzip bytes, its split initial 36,293 to 36,460 and its split total 131,157 to 132,484;
  `typeshade/fuse` 90,552 to 91,789, its split initial 13,595 to 13,770 and its split total 90,888
  to 92,207; `typeshade/algorithms` 45,480 to 46,799 and `typeshade/random` 29,493 to 30,732, each
  with its split initial and total. Every floor and `typeshade/emit` stay unchanged.
- **A kernel function stores into its arrays after its last loop, on the device** (proposal 0094,
  stage 1; Rules 8.22, 11.8 and 11.13, surface §65 and §71). `sums[0] = s` after a loop that
  reduces, and `count[0] = n`, no longer run the function on the CPU tier with `TS8070`. On WebGPU
  the stores run in an entry of one invocation that the call dispatches after the loops. It
  combines what each loop reduced as the result's tail does, so a store into a `Resident` stays on
  the device, and a call that returns nothing reads nothing back. A function with no loop may be
  scalar statements and such stores (decision D7). WebGL2 draws the loops and runs the stores on the
  CPU tier over its copies, and the CPU tier runs the function as written. A store past the array's
  end is dropped on every tier: the front end guards each store by the array's length in the IR, so
  `a.length` after it stays the array's length on the CPU tier too. In a `fuse` scope such a call
  forms a group of its own, `b stores into an array after its loops`. The `TS8070` text for a store
  before the last loop now names the stores after the loops. The record of proposal 0094 holds
  decisions D3, D4, D5, D7 and D8, which this stage takes. The call layer grows the bundles, so the
  budgets move to the measured sizes: `typeshade/runtime` 128,506 to 129,082 gzip bytes and its
  split total 130,560 to 131,157; `typeshade/fuse` 89,989 to 90,552, its split initial 13,592 to
  13,595 and its split total 90,306 to 90,888; `typeshade/algorithms` 44,919 to 45,480;
  `typeshade/random` 28,973 to 29,493. Every floor and `typeshade/emit` stay unchanged.
- **A bare `return;` and a path that ends the body are the absent value in a function with an
  optional result** (proposal 0099, Rules 7.2, 7.10 and 8.19, surface §14 and §76). Both lower to
  the value `return undefined;` lowers to, as TypeScript reads them, and a function with no
  written result whose `return;` or fall-through stands beside a `return` with a value returns
  `T | undefined`, as TypeScript infers it. Change 0088 refused both forms (`TS8021`, decision
  D5); the two sentences are gone. A bare `return;` where the result is a plain `T`, and a
  function with no written result whose returns are all bare or `return undefined;`, are
  refused as before. `examples/optional-values.shade.ts` spells `halfOf`'s absent case with a
  bare `return;`.
- **A lane past the trip count of a kernel function's GPU loop runs the last iteration and
  writes nothing, instead of returning early** (proposal 0096, Rule 8.22, surface §65). The
  compiler-made entries of a map, a push and a reduction, and a fused group's entry, start with
  one scaffold: a workgroup wholly past the trip count returns as one, on its first index, and in
  the workgroup that holds the last iteration a lane past it runs iteration `n − 1`, its index
  clamped, with every write of the iteration masked by its `_live` flag; a reduction takes the
  identity from such a lane and a push counts nothing for it. Where the clamped lane would read
  what another lane writes (a loop that reads back what it writes, one that loads a texel it
  stores, one that writes through an `@inout` argument, a fused group with an edge), it skips the
  iteration under the same flag. The results of a call do not change on any tier; the WebGL2
  program and the CPU tier keep their forms. The form is the one that completed on the D3D12
  device where a workgroup with idle lanes that returned early hung (`docs/hardware-notes.md` A1,
  issue #703). Every map entry now reads `workgroup_id`. The scaffold and the baked faces of the
  common modules grow the bundles, so the budgets move to the measured sizes: `typeshade/runtime`
  128,319 to 128,506 gzip bytes and its split total 130,361 to 130,560; `typeshade/fuse` 89,732 to
  89,989 and its split total 90,093 to 90,306; `typeshade/algorithms` 43,495 to 44,919;
  `typeshade/random` 28,736 to 28,973. Every floor and `typeshade/emit` stay unchanged.
- **A scalar or vector conditional whose arm is costly lowers to an `if`** (proposal 0097, Rule
  7.2, surface §31). `select` and the ternary evaluate both arms; when an arm holds a call of a
  function of the module, a texture read, or 8 or more operations, the conditional is hoisted
  into a slot and an `if`, as a conditional on a struct already was, so the arm not taken does
  not run. A cheap arm keeps `select`, and so does an arm that holds a derivative, an
  implicit-LOD sample, a barrier or a call that reaches one. The value does not change. The perf
  gate's corpus gains a `branch` case that measures it. The pass is in the shared pre-emit
  pipeline, so the bundle budgets move to the measured sizes: `typeshade/runtime` 128,028 to
  128,319 gzip bytes and its split total 130,101 to 130,361; `typeshade/emit` split 96,435 to
  96,670; `typeshade/fuse` 89,476 to 89,732 and its split total 89,859 to 90,093. Every floor
  and the other budgets stay unchanged.

- **A struct field, an array element and an optional parameter `x?: T` hold `T | undefined`.** (Proposal 0093; design rules 7.10, 8.8, 8.18 and 8.21; surface §7, §14, §28, §64 and §76.) A field `f: T | undefined` of a class, an interface or a type literal, `f?: T` (the same type, which an object literal may omit) and an element of `array<T | undefined, N>` are allowed where the struct or the array is in function scope; `new C()` starts a field with no initializer absent, and `undefined` written for a field or an element is the absent value. The compiler narrows a member path rooted at a local or a parameter, `h.n`, by the forms it follows for a name, and clears it on an assignment to a prefix or the root and on a call that takes the root by reference; an element access `xs[i]` is not narrowed (a recorded divergence), and its `TS8003` names the copy to test. `x?: T` on a helper, a method, a static function, a constructor, a local function, a function-typed parameter's type and an arrow function written as an argument declares `x` as `T | undefined`, and a call that omits it passes the absent value where the call is. A struct or an array that holds an optional is refused (`TS8002`) at a binding, a module variable, a module constant, an override, an entry's parameter or result and a kernel function's parameter, naming the field; `x?: T` on an entry point or a kernel function, `x?: T = d` and a required parameter after an optional one are refused (`TS8020`), which the editor shows in TypeScript's TS1015 and TS1016 place. The `TS8002` position sentence now names the allowed positions and the refused one and asks for a `u32` flag; the `TS8020` optional-parameter sentence and the `TS8010` optional-field sentence are retired. Each optional struct is declared before the first struct that holds it. A struct with an optional field, an array of optionals and an optional parameter have no host value. The example is `examples/optional-fields.shade.ts`.
- **A function, a local and a callback hold `T | undefined`, and the compiler carries whether the value is there.** (Proposal 0088; design rules 7.2, 7.8, 7.10, 8.18, 8.19, 8.21 and 12.7; surface §7, §28, §49, §64 and §76.) `f32 | undefined` is an optional value: the compiler lowers it to an internal struct of the value and a `bool`, `__opt_f32`, the same on WGSL, GLSL ES 3.00 and the CPU oracle, so nothing in it depends on NaN. `return undefined;` is the absent value, `v === undefined` tests it, `v ?? d` and `o?.f` read it, and `v ??= d` fills it. The compiler follows TypeScript's narrowing (the conditions of `if`, `?:`, `&&`, `||`, `while` and `for`, an early `return`, an assignment, `??=`, and a closure's `const`), and refuses a read nothing narrowed with `TS8003`, which the editor shows in TypeScript's TS18048 place. A function that returns `undefined` beside a value infers `T | undefined`, and a function-typed parameter whose result is `T | undefined` takes a function that returns `T`. An optional may be a local, a helper's parameter or a function's result; a struct field, an array element, a binding, a module variable or constant, and an entry's parameter or result stay refused (`TS8002`, naming the position), `null` stays refused with `T | undefined` as the spelling to write, and an optional has no host value yet. The example is `examples/optional-values.shade.ts`.

- Imported compute entries take an optional `{ constants }` third argument, directly and in
  `device.fuse()`. Shared override validation selects cached WebGPU pipelines, generated CPU
  constants and workgroup arrays, resolved report shapes and the owner's fp64 flavor (0084).
  The complete `examples/hosts/host-compute/` example covers default, direct-specialized and
  device-plan calls with a partial last workgroup, checked on WebGPU, WebGL2 and the CPU tier.

- **A union of string literal types is a key type, and `Record` over one is a table.** (Proposal 0081, parts 1 and 2; design rules 4.1, 7.8 and 8.21; surface §28, §64 and §75.) `type Channel = "r" | "g" | "b"` is a closed set of names, and the GPU holds a value of it as a `u32` id, the member's index in the order of the members' UTF-16 code units. A string literal is accepted where a key type is expected, and `===`, `!==` and `switch` apply to it. Every other operator, a number in its place and a string outside the union are refused, in the compiler and in the editor. A host call passes and gets the members as strings. `Record<K, V>` over a key type is an `array<V, N>` indexed by the member's id: `r[k]`, `r.g`, `r["g"]` and an object literal of its members, and an object of its members on the host. An enum or a union of integer literals as `K`, and the key types of a `Map` and a `Set`, are later parts of the change. Measured on 2026-10-21: the host-value conversions of a key and a `Record` make `typeshade/algorithms` 42,039 bytes gzipped and `typeshade/random` 27,300, against budgets moved to 42,400 and 27,600 bytes.

- **A loop that reads a `Map` or a `Set` an earlier loop of the same function added to runs on WebGPU.** (Proposal 0080, part 2; design rule 11.8; surface §74.) The call reads back the earlier loop's records and applies them before it uploads the collection for the loop that reads it. A loop that adds after one that reads runs the function on the CPU tier and says why. The host example `host-set-unique` gains `present`, held to JavaScript's own `Set` on WebGPU.

- **A loop that reads a `Map` or a `Set` runs on WebGPU.** (Proposal 0080, part 2; design rule 11.8; surface §74.) When no loop of the function adds to the collection, the call uploads its keys, sorted by an order word that is equal for keys SameValueZero calls equal, and a `Map`'s values beside them, and `has`, `get` and `size` in the loop search them. The host example `host-set-unique` gains `lookup`, held to JavaScript's own `Map` on WebGPU.

- **A loop that adds to a `Map` or a `Set` runs on WebGPU.** (Proposal 0080, part 2; design rules 8.22, 11.8 and 11.13; surface §71 and §74.) Each `add` or `set` pushes a record, the key and a `Map`'s value, as a loop that pushes does (change 0078), onto a binding the call makes `n` times the most an iteration adds long. The call applies the records to the caller's `Map` or `Set` in order, so the entries, the value set last and the insertion order are ECMAScript's on every tier. A loop that reads a `Map` or a `Set`, two loops that add to one, and an add inside a nested loop run the function on the CPU tier in this version. The host example `host-set-unique` runs on WebGPU, held to JavaScript's own `Set` and `Map`. Measured on 2026-10-21: `typeshade/random` is 26,635 bytes gzipped, against a budget moved to 27,200 bytes.

- **The host example `host-set-unique`.** (Proposal 0080, Amendment 1.) A `"use typeshade"` module and the `host.ts` that calls `labels` with the host's own `Set` and `latest` with its own `Map`, so the Playground's host tab can run them. The unit suite holds its `run()` to JavaScript's own `Set` and `Map` on the CPU tier, and `bun run gate:journeys` checks that WebGPU and WebGL2 say why they do not run it in this version.

- **The example `kernel-set-unique`.** (Proposal 0080.) `labels` collects the unique nonzero labels of an image in a `Set<u32>`, `latest` keeps the last value set for each key in a `Map<u32, f32>`, and `lookup` reads the map in a later loop where `has` guards `get`. The example runs on the CPU tier in this version, through the compile gate, and `src/compiler/ts/host-kernel-collections.test.ts` holds it to JavaScript's own `Map` and `Set`.

- **A kernel function takes ECMAScript's `Map` and `Set`, on the CPU tier.** (Proposal 0080, part 1; design rules 2.1, 8.22, 8.23, 11.8 and 11.13; surface §65 and §74; the export `ShaderType` gains the kind `collection`.) A parameter of a kernel function may be a `Set<K>` or a `Map<K, V>`, with `K` a `u32`, an `i32` or an `f32`. Its loops add to it with `s.add(k)` and `m.set(k, v)`, and the function reads it with `has`, `size` and `m.get(k)` where a `has` of the key guards it, in the compiler and in the editor. The host passes JavaScript's own `Map` or `Set` by reference, and reads back the entries a sequential run leaves: each key once, in the order first added, the value set last, keys compared by SameValueZero. The proof refuses, with `TS8070`, a loop that reads a collection it adds to. In this version such a function runs on the CPU tier. The WebGPU lowering is a later part of the proposal. Measured on 2026-10-21: `typeshade/random` is 26,232 bytes gzipped, against a budget moved to 26,600 bytes.

- **A kernel function's loop that pushes runs on WebGPU.** (Proposal 0078, part 2; design rules 8.22, 11.8 and 11.13; surface §65 and §71; example `kernel-push`.) The loop runs in three dispatches of one submission: each iteration counts its pushes, one workgroup of 256 scans the counts into offsets and the total, and each iteration stores its pushes at its offset while that is inside the array. The call reads the total back for `out.length`. The elements and the count are the CPU tier's, bit for bit. A loop runs on the CPU tier when its counting step would change what it computes: two pushed arrays, a reduction, a scatter, a texture store, or a write it reads back. WebGL2 runs no loop that pushes, and a `fuse` plan runs the call in a group of its own.

- **An array has `fill`, `findIndex`, `findLastIndex`, `indexOf`, `lastIndexOf` and `includes`.** (Proposal 0079, part 2; design rule 8.18; surface §63 and §65; example `kernel-array-methods`.) Each takes one argument and runs as ECMAScript runs it, on an `array<T, N>`, a storage binding and a kernel function's array. An index is an `i32`, `-1` where nothing matches. `includes` finds a NaN, told by its bits, and `indexOf` does not. On a kernel function's array each is a loop over every element on the GPU: `fill` writes at `i`, a search is a `min` or a `max` of the index, and `includes` an `|`. A start or an end index is not taken.

- **`forEach`, `reduce`, `some` and `every` work on a kernel function's array.** (Proposal 0079, part 1; design rules 7.2, 8.18 and 8.22; surface §63 and §65.) Each call is the loop it stands for, written into the kernel function's body with the function handed over as its body. The proof runs it on the GPU as it runs the `for` loop: `xs.forEach((x, i) => { out[i] = … })` writes at `i`, and `xs.reduce((a, x) => a + x, 0.)` reduces in the tree order. `some` and `every` are an `|` and an `&` over every element. Before this change each was `TS8099` on a kernel function's array.

- **A kernel function's loop appends to an array parameter with `out.push(v)`, on the CPU tier.** (Proposal 0078, part 1; design rules 8.22 and 8.23; surface §63 and §65.) `out.push(v)` is accepted on a kernel function's array parameter inside a candidate loop, as a statement, in the compiler and in the editor. The array starts empty in the function. The elements land in the order of a sequential run of the loop, and `out.length` after the loop is the count appended, which may exceed the host array's length. The host array is the capacity. The proof refuses, with `TS8070`, a loop that reads a pushed array, its `.length` or the value `push` returns, and a loop that also writes the array in place. In this version a loop that pushes runs on the CPU tier. The WebGPU lowering is a later part of the proposal. A `push` anywhere else keeps its refusal.

- **The example `kernel-image-invert`, and the texture group of a `fuse` plan in Rule 11.13.** (Proposal 0077; design rule 11.13.) The example is `invert`, a kernel function that reads a `texture_2d<f32>` and stores into a `texture_storage_2d`. Rule 11.13 says that a texture call is a group of its own in a plan, whose reason on WebGPU is `b takes a texture`.

- **The CPU tier holds a texture, and a texture call runs there.** (Proposal 0077; design rules 11.7 and 11.8; surface §65.) A device with no WebGPU device makes its textures in the CPU tier's memory, of every storage format but `rgba16float`. An `ImageData` is copied there. `textureLoad`, `textureStore` and `textureDimensions` read and write that memory: a store converts as WebGPU does for the format, a load outside the texture reads the nearest texel inside, and a store outside is dropped. Every other texture builtin keeps the stub contract. The import journey runs `invertImage` on the CPU tier in headless Chromium, and each byte equals its WebGPU run. Measured on 2026-10-20: `typeshade/runtime` is 44,244 bytes gzipped, against a budget moved to 44,600 bytes.

- **A kernel function takes a texture, and a device makes the texture it stores into.** (Proposal 0077; design rules 8.22, 8.23 and 11.8; surface §33, §65 and §71.) A 2D storage texture parameter makes an exported function a kernel function. A `texture_2d<f32>` parameter alone does not (Amendment 1). The loop reads a `texture_2d<f32>` with `textureLoad` and stores into the storage texture at `vec2u(i % W, i / W)`. The call takes an image source or a `Texture` for a sampled texture, and a device's `Texture` of the parameter's format for a storage texture. `device.texture({ size, format, storage })` makes the texture, and the device owns it. A call of another owner refuses it. Before anything runs, the call checks that each stored texture holds the texels of every iteration. In this version the call runs on WebGPU alone, and a `fuse` plan runs it in a group of its own. The import journey stores into a 4x3 texture on WebGPU in headless Chromium with SwiftShader, and each byte equals the reference. Measured on 2026-10-20: `typeshade/runtime` is 43,473 bytes gzipped after `device.texture()`, against a budget moved to 44,000 bytes.

- **`depth.stencil` on a render pipeline, and `setStencilReference` on a pass.** (Proposal 0064, design rule 11.11, surface §69.) `depth.stencil` takes the compare function, the three operations, the read and write masks and a reference. The four face fields apply to both faces. `front` and `back` each override one face. `setStencilReference` takes a whole number from 0 to 255, and it is 0 at each pass start. A pipeline that declares a `reference` uses it instead of the pass value. A pipeline with `depth.stencil` needs a pass whose depth attachment has a stencil aspect of the same format. `depth.format: 'stencil8'` is refused on both tiers. Each refusal is a `TypeError` that names the field.
- **`depth.bias` on a render pipeline.** (Proposal 0064, amendment A1.) `depth.bias` takes a constant, a slope scale and a clamp. A non-zero bias on a line or point topology is refused. The WebGL2 tier takes a bias on `depth24plus`, `depth32float` and `depth24plus-stencil8`. Measured on SwiftShader at window depths 0.25, 0.5 and 0.75. From window depth 0.25 up, its constant offset is at least the WebGPU offset and at most twice it. Measured on SwiftShader, below 0.25 it is 8 times the WebGPU offset at 0.0625 and 4 times at 0.125. Below window depth 0.0625 the ratio is not measured. It is expected to grow as the depth falls (inference: it doubles each time the depth halves). The slope offset is the same on both tiers. A non-zero clamp needs `EXT_polygon_offset_clamp`, and WebGL2 refuses it without that extension.
- **`multisample.mask` on a render pipeline.** It takes a whole number at count 1, and bit 0 keeps or drops the draw.
- **Frames.** The frames cover the eight stencil operations against the eight compare functions, the faces, the masks, the reference rules and the sample mask. They also cover the bias sign, the bias bound at five depths, the slope threshold and the clamp. The run `bias-clamp` needs `EXT_polygon_offset_clamp` on WebGL2. They run in the pipeline-state journey (`journeys/pipeline-state`), on WebGPU and WebGL2, in headless Chromium with SwiftShader. Measured on 2026-10-20: `typeshade/runtime` is 41,511 bytes gzipped against a budget of 41,650 bytes.

- **`store`, `readOnly` and a `stencil` object on a pass attachment.** (Proposal 0064, design rule 11.11, surface §69.) A colour target and a depth attachment take `store`, which is `'store'` or `'discard'`. A discarded attachment reads as zero afterwards on both tiers. On WebGL2 the pass clears it to 0 at its end. That clear may cost the bandwidth that `'discard'` saves on a tile-based or integrated GPU. The cost is not measured on a device yet. A canvas target refuses `'discard'`. A depth attachment takes `readOnly`. A read-only aspect takes no `clear`, `load` or `store`. Its `stencil` object takes `clear`, `load`, `store` and `readOnly`, and follows the depth aspect for each field it omits. The stencil clear takes a whole number from 0 to 255. `DepthAttachment` is exported from `typeshade/runtime`.
- **A pipeline that writes a read-only aspect is refused at the draw.** (Proposal 0064, design rule 11.11, surface §69.) A pipeline that writes depth is refused on a pass whose depth aspect is read-only. A pipeline that writes stencil is refused on a pass whose stencil aspect is read-only. The sentence names the field to change. The WebGL2 tier refuses a draw that binds the depth attachment of its own pass as a texture. Sample it in a later pass. WebGPU does not refuse that draw.
- **Frames of the pass attachments.** The frames cover the discard of colour, depth and stencil. They also cover the stencil clear, the clears of depth and stencil apart, and the read-only aspects. They run in the pass-attachments journey (`journeys/pass-attachments`), on WebGPU and WebGL2, in headless Chromium with SwiftShader. Measured on 2026-10-20: `typeshade/runtime` is 43,178 bytes gzipped against a budget of 43,300 bytes.

- **An entry call takes a workgroup count that a call wrote** (proposal 0075; design rules 8.24,
  11.8 and 11.13; surface §65, §67 and §71). The second argument of an entry call also takes
  `{ indirect, offset? }`: the three counts at element `offset` of a `Resident<Uint32Array>`, 0 by
  default. A kernel or an entry writes the counts, and the host submits the next call with no read
  between. On WebGPU the call records `dispatchWorkgroupsIndirect` at four times the offset, and
  every `Resident` buffer has the usage `INDIRECT` for it. The CPU tier and WebGL2 read the counts
  from the host copy when the call runs. A count with a 0 in it, or one past the device's
  `maxComputeWorkgroupsPerDimension` (65535 without a device), runs nothing on every tier. In a
  `fuse` scope the call is a group of its own, it runs after the call that wrote its counts, and
  its report group has `indirect: true`. The refusals are `TypeError`s that name
  `workgroups.indirect` or `workgroups.offset`: an array that is no `Resident<Uint32Array>`, an
  offset that is no whole number from 0, counts past the array, an array of another owner, a
  scratch array, a destroyed array, and an array that is also a binding the entry writes or binds
  `read_write`. Kernel functions and the program runtime's `dispatch` take no indirect count
  (#540 stays open for the program runtime). Measured on 2026-10-19, `typeshade/runtime` is 38,944
  bytes gzipped against a budget of 39,000 bytes. The baseline was 38,932 bytes.
- **A device runs long kernels as chunks under a time budget** (proposal 0074; design rules 11.8
  and 11.13; surface §65, §69 and §71). A GPU watchdog resets a device whose one submission runs
  too long, and a kernel that iterates inside one dispatch can run that long.
  `createDevice({ timeBudgetMs })` sets the time one chunk may take: 250 ms by default, reported as
  `device.timeBudgetMs`. A value that is not a finite number from 1 to 60000 is a `RangeError`.
  `device.fuse(body, { chunk: { key, units } })` runs one chunk alone. The device waits for its
  earlier work, times the plan by the wall clock to its fence, and learns the rate of `key`. The
  report gains `chunk: { key, units, elapsedMs }`, and `mergeReports` leaves that row out.
  `device.chunkSize(key, max, min)` sizes the next chunk to eight tenths of the budget. A chunk
  grows at most fourfold and never holds more than `max`. On the CPU tier the size is `max`.
  `device.chunkRates` holds a `ChunkRate` for each key. The type is exported from
  `typeshade/runtime` and the root. A plan with no chunk does not change, and the default owner
  has no budget. The arithmetic is typecv's (`f253716`), with `max` winning over `min`. Measured
  on 2026-10-19, `typeshade/runtime` is 38,932 bytes gzipped against a budget of 39,000 bytes.
  The baseline was 38,254 bytes.
- **`setViewport`, `setScissorRect` and `setBlendConstant` on a pass, and `blendConstant` on a pipeline.**
  (Proposal 0064, design rule 11.11, surface §69.) `setViewport(x, y, width, height, minDepth?,
maxDepth?)` takes whole numbers. Its width and height run from 0 to the viewport limit of the tier.
  Its depths satisfy 0 ≤ `minDepth` ≤ `maxDepth` ≤ 1. The defaults are 0 and 1.
  `setScissorRect` takes whole numbers from 0 up. It clips the rectangle to a `Texture` or canvas
  target. A rectangle wholly past the target keeps a zero size and passes on.
  `setBlendConstant` takes four numbers, each from 0 to 1. So does `RenderState.blendConstant`.
  The viewport limit is `maxTextureDimension2D` on WebGPU. On WebGL2 it is the smaller entry of
  `MAX_VIEWPORT_DIMS`. Each refusal is a `TypeError` that names the call and the value.
  A WebGL2 pass refuses a depth range other than 0 to 1 for a fragment that writes `frag_depth`.
  WebGPU clamps it. Two states that differ only in `blendConstant` give two `RenderPipeline`s over
  one GPU pipeline. Measured on 2026-10-19 by the render-state journey (`journeys/render-state`) on
  WebGPU and WebGL2, in headless Chromium with SwiftShader. The unit tests of `src/runtime` also
  check these rules.
- **`FuseReport` and `mergeReports` on `typeshade/runtime` and the root** (proposal 0071,
  Amendment 2; design rule 11.13; surface §71). The type of the report a `fuse` scope resolves to
  was exported from `typeshade/fuse` alone, so a host that ships the runtime without the planner
  re-declared it by hand. It is now exported from `typeshade/runtime` and the package root too, and
  `mergeReports(reports)` beside it is the report of several plans as one: the dispatches and the
  submissions summed, the groups in the order given, and the tier the most capable report ran on.
  It is arithmetic over the records and imports none of the planner.
- **Two common modules, `typeshade/algorithms` and `typeshade/random`** (proposal 0072 with its
  Amendment 1; design rule 11.20; surface §72 and §73). TypeShade gains a library written in
  `"use typeshade"`: the copy, the fill, the maps, the whole and axis reductions, a two-pass scan
  over `u32`, a stable compaction and a histogram over arrays, and the generators and hashes a
  kernel draws from (`xorshift32`, `hash32`, `uniform`) with the fills a host calls
  (`fillUniform`, `fillWords`) and `generator(seed)`, the same draw on the host. Each is a kernel
  function or a plain function of a shader module, so it runs on every tier with the oracle's bits
  and fuses with its neighbours in a `fuse` scope. A host imports the subpath under its `default`
  condition, the baked host face (`scripts/bake-common-modules.ts`); a `"use typeshade"` file
  imports the shader module under the `typeshade` condition. A map or a reduction named like a
  builtin is `<op>Map` or `<op>All` in the shader module and exported under the builtin's name,
  since a kernel function cannot carry a builtin's name.
- **A device owner, `createDevice()` on `typeshade/runtime` and the root** (proposal 0071;
  design rules 11.8, 11.11 and 11.13; surface §65, §69 and §71). A host opens the owner of its
  kernel calls on the first tier of `prefer` that opens, on a `GPUDevice` it has or on a program
  runtime's device. `device.array()` makes the owner's `Resident` arrays and `device.release()`
  returns them to a pool that `poolBytes` bounds; `device.fuse()` runs a body's calls as one plan
  on that device; `device.limits`, `device.lost`, `device.wait()` and `device.dispose()`. One
  `Resident` belongs to one owner, and a call takes its own owner's arrays only, a `TypeError`
  naming both owners otherwise. Two devices in one context are independent. `configure()`,
  `resident()` and `fuse()` describe the default owner as before.
- **A `vec4f` scratch array in a `fuse` scope** (proposal 0068; design rules 8.23 and 11.13;
  surface §65 and §71). `scope.scratch(length, 'vec4f')` makes an `array<vec4f>` of `length`
  vectors, which is `4 × length` numbers of its `Resident<Float32Array>`. A fused chain holds it as
  a local of `vec4<f32>` when the planner allows a scalar scratch array. Otherwise it is a zeroed
  buffer of `16 × length` bytes on WebGPU, and a zeroed host array on the CPU tier. A loop over
  `array<vec4f>` has no WebGL2 program, so its call goes to the CPU tier there. Rule 8.23 says that
  the `.length` of an `array<vec4f>` counts vectors. An element other than `'f32'`, `'i32'`,
  `'u32'` or `'vec4f'` is refused with the element list that names `'vec4f'`. A `vec4f` scratch
  array is refused as an argument of an array of another element. Its length limit is the
  existing one, 4294967295 vectors.

- **A device requests the WebGPU limits a host names, and reports them** (proposal 0051; design
  rules 11.8, 11.11 and 11.13; surface §3, §64, §65, §69 and §71). `createRuntime({ limits })`
  requests the limits a host names, and with `programs` the limits the programs need, and
  `rt.limits` reports the device's limits (`{}` on WebGL2). A pipeline past a limit is refused
  with a `TypeError` that names the entry, its line, the limit and both numbers, before WebGPU
  sees it; `dispatch()` and `draw()` refuse a buffer or a dispatch past a limit with a
  `RangeError`. On the call layer, `configure({ limits, features })` names the limits and features
  its device must have, and `callDevice()` reports that device as a `DeviceReport`. `fuse` reads
  its storage-buffer limit from that report. Nothing an author writes changes.
- **`resident(length, element)` makes a zeroed `Resident`** (proposal 0065; design rule 11.8;
  surface §65 and §69). `resident(1_000_000, 'f32')` holds no host copy and writes no byte until a
  call writes it or the host reads it. A call on WebGPU makes a zeroed storage buffer, as WebGPU
  makes every new buffer. `read()` of a handle that no call wrote returns zeros with no download.
  The element has no default: `'f32'`, `'i32'` or `'u32'`. `f64` is not part of this form. A length
  that is not a whole number from 1 to 4294967295, an element that is not one of the three, and a
  first argument that is not a number when an element is given are refused with a `TypeError`.
  The one-argument form `resident(value)` is unchanged.

- **Every capability of WebGPU and WebGL2 has one status per target** (proposal 0059, Rules 11.14
  to 11.18, Appendix C). `docs/capability-coverage.md` is the coverage table. The command
  `bun run bake:capability-coverage` generates it from `src/core/coverage/`, the hand-maintained
  classification, and four sources at their pins:
  - the WebGPU host API: `@webgpu/types` 0.1.74, pinned exactly in `package.json`;
  - WGSL: gpuweb/gpuweb commit `358eebc8e7bf2d6efa41a4b8b3fbc3a715288204`;
  - GLSL ES 3.00: KhronosGroup/OpenGL-Registry commit `6af574a14089ccfee87efe230ebcdd8742859813`,
    revision 6;
  - the WebGL2 host API: TypeScript 5.6.3 `lib.dom.d.ts`, and KhronosGroup/WebGL commit
    `714857a28445e8f5d8d6ae1c78498578009534d8` for the extensions.

  Each row has one of six statuses on each target: `typed`, `raw`, `refused`, `planned`, `gap` or
  `n/a`. Rule 11.18 gives each status its evidence: a test, an escape hatch, a rule, a proposal,
  an issue or a reason. `src/core/spec-conformance/capability-coverage.test.ts` holds the table to
  its sources.

  The table has 937 rows in four tables, A to D. The counts per target are:
  - WebGPU: 479 `typed`, 135 `raw`, 10 `refused`, 52 `planned`, 200 `gap` and 61 `n/a`;
  - WebGL2: 373 `typed`, 31 `raw`, 31 `refused`, 0 `planned`, 247 `gap` and 255 `n/a`.

  Rule 13.9 now counts removing or narrowing an escape hatch of Rule 11.17 as breaking. Nothing an
  author writes, emits or computes changes.

- **`typeshade/fuse` runs a chain of kernel-function calls as one plan, in one WebGPU
  submission** (proposal 0058, step 2; the rule and the surface section follow in step 6). A
  host imports `fuse` from the new subpath `typeshade/fuse`, as it imports `typeshade/emit`, and
  makes its calls over `Resident` arrays inside the body:
  `await fuse(() => { add(t, a, b); mul(u, t, c); relu(out, u); })`. The runtime runs the body
  once, synchronously, and records each call whose written arrays are all `Resident`s. It runs
  the calls as one unit in the kernel queue, at the place the scope holds, so a call or a
  `read()` made after it sees what they wrote. On WebGPU the dispatches of all the calls are
  encoded into one command encoder and submitted once. A reduction, which reads its partials
  back, and a call that runs on WebGL2 or the CPU tier each submit what the plan holds first. On
  WebGL2 each loop draws as it does outside a scope, and on the CPU tier the calls run one after
  another. The promise resolves to a `FuseReport`: the best tier any call ran on, the dispatches
  and the `queue.submit` calls the plan made, counted where they are made, and one group for
  each call, since this step fuses nothing. The first error rejects it and stays on every
  `Resident` the plan's calls write, for `read()` to throw. Inside the body an entry call, a
  draw and a kernel call that writes a host array are a `TypeError` naming the call, and so are
  `read()`, `write()` and `destroy()` of a `Resident` and every other use of the kernel queue,
  which would run before the calls recorded earlier. A nested `fuse` joins the scope, and an
  `async` body is a `TypeError`. A call outside a scope does what it did. `typeshade/runtime`
  imports the slot the call layer asks and none of the planner, so a host that never imports
  `typeshade/fuse` ships none of it. Measured on headless Chromium's WebGPU, a software adapter
  (SwiftShader): `journeys/loop-fuse` makes three dispatches in one submission, the counts the
  page reads off the device, and the same scope gives the same bits on WebGL2 and the CPU tier.
  `journeys/mnist/bench-submissions.mjs` makes four submissions apart and one in a scope for one
  MNIST-shaped training batch of four kernel calls, with the same weights both ways. In three
  runs of 20 batches the median is 4.9 to 5.1 ms in a scope against 5.2 to 5.9 ms apart, a
  ratio of 0.87 to 0.96, and over 200 batches it is 5.2 ms against 6.1 ms; this is host wall
  time on a software device, not a hardware claim. The `typeshade/fuse` bundle is 11,052 bytes
  minified and gzipped, within its budget of 13,300, and `typeshade/runtime` grew from 29,174
  to 29,301 bytes, within its budget of 29,800.
- **`fuse` runs the consecutive calls the compiler's facts allow as one dispatch** (proposal
  0058, step 3; the rule and the surface section follow in step 6). Over a module built with
  `typeshade({ fuse: true })`, the planner of `typeshade/fuse` joins a call to the group before it
  when, against every call already in the group, each call is the one loop of a kernel function
  that neither reduces, scatters nor continues; the loops have one start, one trip count and one
  step; an array one call wrote and a later call reads is written and read at exactly the loop's
  index; no array a call writes is one an earlier call of the group reads or writes; and the group
  binds no more distinct arrays than the device allows storage buffers
  (`maxStorageBuffersPerShaderStage`, 8 where the device reports none). A group of several calls
  is one compute entry, built from the loop IR in the calls' faces as one `ModuleDecl` and emitted
  by the WGSL writer and the validation `typeshade/emit` uses: one binding for each distinct
  array, one uniform for the scalar parameters of all the calls, the statements of each call under
  its own prefix, and an array one call writes and a later call reads kept in storage and read
  from a `var` local. The entry is cached for the shape of the group, the faces and the slot each
  array parameter takes, and no length or value. The report names each group, says which are
  fused, and gives each group that stands apart from the one before it the reason, in the
  author's words: `mul and blur run as two dispatches because blur reads t[i - 1] (line 9)`. Its
  `dispatches` counts a fused group once. Only WebGPU fuses: WebGL2 runs the calls apart and the
  report says so, the CPU tier never fuses and says nothing, and a module built without the
  option has no facts, so its calls run apart. Measured on headless Chromium's WebGPU, a software
  adapter (SwiftShader), in three runs of 20 samples each: the chain `add`, `mul` and `relu` of
  `journeys/loop-fuse/bench.mjs` is one dispatch in one submission against three dispatches in
  three submissions apart, and its median is 0.59 to 0.65 of the time apart over 1,000 elements
  and 0.78 to 0.83 over 32,768, and equal to it, 1.00 to 1.04, over 1,048,576, where three
  dispatches in one submission take 1.28 to 1.31 times as long as three submissions; one
  MNIST-shaped training batch of four kernel calls is three dispatches, with `backward` and
  `update` fused, at 0.74 to 0.81 of the time apart. Every output is the same bits apart and in a
  scope. This is host wall time on a software device, not a hardware claim. The `typeshade/fuse`
  bundle is 71,683 bytes minified and gzipped, which holds the WGSL writer now, within a budget of
  86,000; `typeshade/runtime` is unchanged at 29,301 bytes.
- **A `fuse` scope makes scratch arrays, and a fused group holds them as locals** (proposal 0058,
  step 4; the rule and the surface section follow in step 6). `scope.scratch(length, element?)`
  makes a `Resident` for an intermediate that the host never reads. The `element` is `'f32'` (the
  default), `'i32'` or `'u32'`, and a kernel call takes the handle as an `array<f32>`,
  `array<i32>` or `array<u32>`. It holds zeros when the plan starts, as a new buffer does. The
  planner holds a scratch array as a local when every call of the plan that names it is in one
  fused group, one of them writes it, each reaches it at exactly the loop's counter, and none
  names it by its length (`xs.length`, a fact that `typeshade({ fuse: true })` now writes into the
  face). The fused entry then declares a `var` local that starts at zero: it binds no buffer for
  the array, the device is asked for none, and no host array of its length is made. The count of
  storage buffers a group binds counts no such array. Otherwise the array stays a buffer: the
  plan makes a zeroed device buffer for the scope, or on the CPU tier and WebGL2 a zeroed host
  array when the first call needs it, and frees it when the plan has run, on success and on
  failure. A `Resident` from `resident()` is never held as a local, so the host may read it after
  the scope. `read()` and `write()` of a scratch array are a `TypeError` that names it as
  scratch, and so is a kernel call that takes it outside the body of the scope that made it or
  after the plan has run. `destroy()` does nothing, since the plan frees the array. The first
  access that is not at the counter, in the facts and in `TS8070`, now spells a length as the
  author wrote it, `xs.length`, and not `arrayLength(xs)`. `FuseScope` gains `scratch`, and
  `FuseReport` is as it was. Measured on headless Chromium's WebGPU, a software adapter
  (SwiftShader), in three runs of 20 samples each: the chain `add`, `mul` and `relu` of
  `journeys/loop-fuse/bench.mjs` is one dispatch in one submission over residents and over
  scratch arrays, and its median over scratch arrays is 0.83 to 0.87 of the time over residents
  and 0.67 to 0.69 of the time of three calls apart with 32,768 elements, and 0.58 to 0.61 and
  0.56 to 0.60 with 1,048,576. The device is asked for 2 buffers in the first run over scratch
  arrays and for 4 over residents, and every output is the same bits. This is host wall time on a
  software device, not a hardware claim. The `typeshade/fuse` bundle is 73,006 bytes minified and
  gzipped, within its budget of 86,000, and `typeshade/runtime` is 29,313, within 29,800.
- **`gate:differential` fuses generated chains of kernel calls on WebGPU and holds them to the
  calls run apart** (proposal 0058, step 3b; scratch arrays follow with step 4). A new arm draws
  chains of 2 to 6 kernel calls with `generateChain` (`src/core/testing/random-ir.ts`): functions
  of one loop that the proof accepts, built from the statements and expressions of
  `generateKernelModule`'s, with no reduction and no scatter. A call's output is a new array
  unless the chain reuses one, its inputs are drawn from earlier outputs, and now and then a call
  has a scalar, a helper call, a read at another index, a write at `2 * i`, a `continue`, a loop
  that starts at 1 or 3 or steps by 2, or runs over another count. The planner of `typeshade/fuse`
  groups each chain from faces built from the IR as the compiler builds them
  (`src/core/testing/fuse-chain.ts`). Each fused group is dispatched on headless WebGPU as the
  entry the builder made, every other call as its own lowered plan, all in one submission. Every
  array a chain writes and every result is held bit for bit to the same calls run apart on the
  `f32` oracle, with the exclusions of the arm before it. The groups the planner makes are held to
  the groups the facts F1 to F5 give for the chain as the generator built it, which reads no fact
  of any face, and the dispatches the device is given, counted where it is given them, to those
  groups. The arm proves its instrument: a fused group dispatched with its first iteration
  skipped, a face whose facts say every read is at the counter, and a chain dispatched apart
  where the facts fuse are each reported, and floors hold the corpus to fused groups, the edges
  they keep in locals and every fact the planner refuses on. Measured on headless Chromium's
  WebGPU, a software adapter (SwiftShader), at the default 48 chains: 96 runs of 362 calls in 238
  dispatches, 84 groups fused (206 calls, the largest of 5, 64 edges kept in locals), 156 groups
  apart, and 63,551 values bit for bit, 26,798 of them written by a call, with no difference; the
  arm adds about 20 s, and `TYPESHADE_DIFF_SEEDS` lengthens it as it does the others.
  `src/core/testing/random-chain.test.ts` holds 50 chains to the same facts and to the calls
  apart on the oracle, with no GPU.
- **`fuse` fuses a reduction with the calls before it** (proposal 0058, step 5; the rule and the
  surface section follow in step 6). A call whose loop reduces (`s += xs[i]`) may be the last call
  of a fused group, and the calls before it run as a prologue of each of its iterations:
  `add(t, a, b); mul(u, t, c); total(u)` is one loop dispatch and one fold dispatch for each level
  of partials, where the calls apart are two map dispatches and then the reduction's own. The
  planner holds the reduction to the facts of the other calls (the loops have one start, one trip
  count and one step; an array a call before it wrote is read at exactly the loop's index; no array
  the reduction writes is one a call of the group reads or writes) and counts the partials binding
  of each variable it folds among the storage buffers of the dispatch. No call joins a group after a
  call that reduces, and the report says why:
  `total and relu run as two dispatches because total reduces`. A reduction alone is not fused, and
  one with a `continue` of its own, a scatter or no iteration stays apart. The fused entry keeps the
  lowering of the reduction: its loop entry, which indexes the invocation at 256 and folds the
  invocations of a workgroup by the tree into one partial each; its fold entry; its sums struct and
  its workgroup arrays. Only the helper that runs one iteration is replaced, by one that holds the
  locals of the group, runs the iterations of the calls before the reduction, and then the
  reduction's own. The tree order of Rule 7.2 is untouched, and the sum and the arrays are the bits
  the calls give apart. The plan submits what it holds before the reduction, since its partials are
  read back between the levels, and the loop and each fold level reach the queue in a submission of
  their own, run by the function (`reduceOnGpu`) that a reduction outside a scope runs through.
  WebGPU now makes one shader module for the entries of one WGSL text, so the loop and the fold
  entry of a reduction, fused or not, compile once. Measured on headless Chromium's WebGPU, a
  software adapter (SwiftShader), in three runs of 20 samples each: the chain `add`, `mul` and
  `total` of `journeys/loop-fuse/bench-reduce.mjs` is 2 dispatches in 2 submissions over 32,768
  elements and 3 in 3 over 1,048,576 (one loop dispatch and one or two fold levels), against 4 and 5
  apart. Its median over scratch arrays is 0.84 to 0.88 of the time apart with 32,768 elements and
  0.93 with 1,048,576, and over residents 0.90 to 0.96 and 0.96 to 1.01. The sum, of random `f32`
  numbers for which the order of the additions changes the bits, is the same bits apart, in a scope
  and on the CPU tier. This is host wall time on a software device, not a hardware claim. The
  `typeshade/fuse` bundle is 73,890 bytes minified and gzipped, within its budget of 86,000, and
  `typeshade/runtime` is unchanged at 29,313, within 29,800.
- **Rule 11.13 and surface §71 describe the `fuse` scope, and the `loop-fuse` example fuses a
  reduction** (proposal 0058, step 6; design rules 8.22, 11.8, 11.11 and 11.13; surface §65, §69 and
  §71). Rule 11.13 states what `typeshade/fuse` does: what a body records and what it refuses, when
  the plan runs, the facts F1 to F6 that make consecutive calls one dispatch, the report and the
  `why` of a group in the author's words, scratch arrays and when a fused group holds one as a
  local, the fall-back when the entry of a group cannot be built, one entry for each shape, and the
  guarantee that the arrays and results hold the bits of the calls run apart. Rule 8.22 gains the
  read fact and the bare fact the proof records under `typeshade({ fuse: true })`, Rule 11.8 the
  place of a scope in the order of the calls, and Rule 11.11 `typeshade/fuse` beside the load-time
  emitter. Surface §65 names the facts the compiler writes under the option, §69 the subpath, and
  the new §71 the scope for an author: the option, the body, every refusal with its exact wording,
  the facts, the report, scratch arrays, the submissions of a reduction and the tiers.
  `AUTHORING.md` gains a section on writing a chain that fuses. The host example `loop-fuse`
  gains `total` and a third scope, `add`, `mul` and `total`, one fused group of a loop dispatch and
  one fold dispatch over its 1,000 elements; the example lists WebGPU and the CPU tier, since a
  reduction is refused with WebGL2 alone. The four fuse test files carry `Verifies: Rule 11.13`,
  and `src/changes.test.ts` checks that the examples a proposal declares exist, as a module or as a
  host example. Roadmap item 15a and `docs/computing-platform-plan.md` record the delivery, and the
  proposal sets `status: implemented` with its record: the pull requests, the sizes, the
  validation and the deviations. Measured on the module of `journeys/loop-fuse/ops.shade.ts`
  (five kernel functions), the facts and the IR add 1,808 bytes minified and gzipped to its 2,560
  bytes, 362 bytes for each function on average, 668 for `add` alone and 1,275 for `total` alone.
  The `typeshade/fuse` bundle is 73,890 bytes and `typeshade/runtime` 29,340, both unchanged. The
  site and the editor have not started their share of the change.
- **`gate:boundary` scans each bundle for code built at run time** (proposal 0058, deviation D15;
  design rules 11.7 and 11.13). A strict content security policy refuses `new Function` and
  `eval`, and Rule 11.13 promises that no tier builds code that way. The gate parses the minified
  bundle of `typeshade/runtime`, `typeshade/emit` and `typeshade/fuse`. It fails, naming the
  subpath and the text around the hit, on a `new Function`, a call of `Function` or `eval` (an
  indirect `(0,eval)(code)` too), or a dynamic `import(`, which loads code the bundle does not
  hold. It reads code, so `lowerFunction(`, a string and a comment are no hit. Its instrument
  comes first. The scan must report each way planted in a string and nothing in a string of
  look-alikes. It must also report the same ones planted after the real text of each bundle,
  which fails a bundle that it cannot read to its end. The summary line of each subpath says how many bytes the scan read, with none found:
  87,221 for `typeshade/runtime`, 298,884 for `typeshade/emit` and 233,911 for `typeshade/fuse`.
  The sizes and the budgets are unchanged. The run takes about 3 s, against under 1 s before.
- **`gate:differential` draws scratch arrays and reductions in its generated chains** (proposal
  0058, deviation D14). `generateChain` marks as scratch the arrays of `f32`, `i32` or `u32`
  elements that the host reads nothing from after the chain, and leaves at least one array a call
  writes to the host. In three chains of ten one call reduces, folding one variable or two, mostly
  as the last call of the chain and now and then before another. The planner holds a scratch array
  as a local where Rule 11.13 allows. `modelGroups` (`src/core/testing/fuse-chain.ts`) restates
  that rule, F6 and the partials binding that F5 counts, over the chain as the generator built it,
  and the arm holds the locals the planner makes to the locals the facts give. The device job makes
  no buffer for a local, makes a zeroed buffer for a scratch array that stays one, and dispatches a
  reduction as the runtime does: its loop, and then one fold for each level of partials, with the
  uniform's `c<m>__n`, `c<m>__in` and `c<m>__out` set. The partials stay in one buffer of the job,
  so the arm holds the dispatches and the folded values, and does not depend on how the runtime
  submits the levels. The dispatches the device is given are held to the groups, the folds among
  them. The comparison leaves a scratch array out, since the host never reads it, and holds every
  other array a call writes and every result to the calls run apart on the `f32` oracle. Two
  chains built from source fold 70,000 iterations in two levels. The arm reports seven faults run
  on purpose: the three it had, a scratch array held as a local against the facts (a stencil reads
  it), a scratch buffer that starts with words other than zeros, a fused reduction whose last
  level of partials is not dispatched, and one whose partials are zeroed between the levels.
  Floors hold the corpus to scratch arrays held as locals and kept as buffers for each clause of
  the rule, reductions fused and apart, and the fold levels. Measured on headless Chromium's
  WebGPU (SwiftShader), at the default 48 chains: 98 runs of 365 calls in 251 dispatches, 91
  groups fused, 45 scratch arrays held as locals and 150 kept as buffers, 34 reductions in 20
  fold levels, and 58,370 values bit for bit, with no difference. The chain arm takes 36 s of CPU
  time against 32 s before. `src/core/testing/random-chain.test.ts` holds the same 50 chains to
  the same facts on the oracle, with nine instruments of its own.
- **`typeshade({ fuse: true })` writes each kernel function's loop facts and lowered IR into the
  generated module** (proposal 0058, step 1; design rule 8.22). The proof of a kernel function's
  loops records, for every array parameter an accepted loop reaches, whether every access is at
  exactly the loop counter, and names the first one that is not, in the author's words. Under the
  option the face of each kernel function that lowers carries those facts and the lowered module
  as portable IR, which the planner of `typeshade/fuse` (a later step) fuses a chain of calls
  from. The option is off by default; a module built without it is byte for byte the one it was.

- **Reverse-mode `grad` differentiates loops** (proposal 0056, step 1b). A loop runs under the
  checkpoint schedule of the proposal in function memory: a counted `for` reads its trip count
  from its header, and a `while` or a loop with a `break` or a `return` runs a count sweep first.
  `C` slots (`GradOptions.checkpoints`, 32 by default) hold the loop state, and a second array of
  `C` slots holds a segment's states. `continue`, nested loops and early returns inside a loop
  are covered. `GradResult.tapeBytes` reports the bytes of function memory the tape takes.
  `GradOptions.custom` replaces the generated adjoint of a function with an author-written one,
  and `gradCheck` takes it too.
- **`grad` differentiates in reverse mode** (proposal 0056, step 1). `grad(m, fn, wrt,
{ mode: 'reverse' })` adds `<fn>_vjp(args, dy)`, which returns a struct of the adjoint of every
  name of `wrt` in one evaluation. It covers loop-free functions: arithmetic on `f32`, float
  vectors and float matrices, every builtin forward mode differentiates, `if`, `switch`, early
  returns and calls to other functions of the module through `g_vjp` helpers. The tape is the
  function's own variables. A loop is refused with `SD0118` until the checkpoint schedule lands.
  `GradOptions` gains `mode`, and `GradResult` gains `adjoints`. Forward mode is the default and
  does not change. `gradCheck` (roadmap item 20) holds a derivative of either mode to a central
  difference on the `f64` oracle.
- **A host's `@compute` entry call runs on WebGL2 where there is no WebGPU device** (proposal
  0054, step 2c; design rules 8.24 and 11.8; surface §67). The call tries WebGPU, then WebGL2,
  then the CPU tier, in the order `configure` sets. On WebGL2 the entry runs as its pass program:
  storage as words, barriers and atomic operations at the cuts of the phased order. A 2D texture
  the entry reads is a `sampler2D` of the pass program, the image uploaded as `RGBA8` with its
  sampler's filter and address. Every other handle has no host value in the call (#204), so an
  entry that reaches one has no host function. An entry that reaches a
  barrier now runs where there is WebGL2 and no WebGPU, where before the call was refused.
  Memory, state and output are layers of 2D array textures, so a buffer past four million words,
  or a dispatch of more invocations, runs on WebGL2 too; a pass writes only the layers its
  invocations wrote.

- **The program runtime draws on WebGL2** (proposal 0054, step 4; design rule 11.11; surface
  §69). A runtime of the WebGL2 tier makes textures and samplers, links render pipelines from the
  vertex and fragment programs the manifest now carries (`Pack.gl.vertices`, and `gl.draws` for
  every fragment entry), and draws passes into textures or into its canvas, where before
  `render()`, `texture()`, `sampler()` and `pass()` were a `TypeError`. It keeps WebGPU's
  conventions: a texture's row 0 is the top row, a fragment's `position` and a stored depth are
  WebGPU's, and `read()` and `readFloats()` give WebGPU's bytes and numbers, depth32float
  included. A read-only storage array is the data texture GLSL ES 3.00 reads; a `Resident` is
  uploaded again only when its host copy changes. Each entry's GLSL is now emitted from what that
  entry reaches, so a module whose compute entry writes storage keeps WebGL2 programs for its
  draws. What WebGL2 has no form of is a `TypeError` that names it: a multisampled, layered, 3D or
  storage texture, targets that blend apart, a frame's `encoder` and a pass's `raw` encoder.

- **The program runtime runs compute entries on WebGL2** (proposal 0054, step 4; design rule
  11.11; surface §69). `createRuntime({ device })` takes a `WebGL2RenderingContext` as well as a
  `GPUDevice`, and `createRuntime({ prefer })` orders the tiers it tries when it is given none,
  WebGPU and then WebGL2 by default. `rt.tier` reports `'webgpu'` or `'webgl2'`. The manifest
  carries each compute entry's pass program, `gl.computes`, built when it is packed, so the runtime
  runs it on WebGL2 and ships no compiler. A dispatch on WebGL2 runs at the frame's `submit()`; a
  `Resident` it writes holds the result. A draw on WebGL2 is the next step: until then `render()`,
  `texture()`, `sampler()` and a frame's `pass()` are a `TypeError` there. `Pack.gl.draws` is now
  optional, as `gl.computes` is. A compute entry's pass program now gives memory and uniforms only
  for what the entry and its callees name, so an entry of a module whose other entry binds more
  runs on WebGL2, through the call layer too, where before it asked for that memory.

- **A compute entry on the program runtime's WebGL2 tier reads every texture GLSL ES 3.00 reads**
  (proposal 0054; design rule 11.11; surface §69). Its pass program binds a 2D array, 3D or cube
  texture of any element, and a depth texture of those dimensions as the shadow sampler its
  comparison sampler fuses into, so `textureSampleCompareLevel` runs on WebGL2. `PackGlCompute`'s
  `textures` gain `dim` and the `sample` kind `depth`. A texture of another dimension than 2D is a
  `WebGLTexture` made for its target; a runtime texture there is a `TypeError`. A 1D, cube array
  or multisampled texture still has no pass program, now with that reason.

- **A compute entry's storage texture runs on the program runtime's WebGL2 tier** (proposal
  0054, fifth amendment, which needs the owner's acceptance; design rules 10.3 and 10.5; surface
  §33 and §69). GLSL ES 3.00 has no image load and store, so the pass program holds the texture
  as a memory root of words, four a texel, which the dispatch reads in from the texture before the
  first pass and draws back into it after the last. A store outside the texture is dropped and a
  load outside it reads the nearest texel. `rt.texture({ storage: true })` now makes a texture on
  WebGL2, and a dispatch binds it to a storage texture of its format. `rgba8snorm` that the entry
  writes is refused with "whose format WebGL2 cannot render to", which is now Rule 10.3's
  example of `TS8015`, and a float format needs `EXT_color_buffer_float`. `PackGlCompute` gains
  `storageTextures`. The call layer still has no host value for a storage texture (#204).

- **A draw's `indices` and `vertices` take a `Resident`** (proposal 0053, #391; surface §69). A
  `Resident` of a `Uint32Array` as `indices`, or of a `Float32Array`, `Int32Array` or
  `Uint32Array` as `vertices`, is uploaded on its first use and bound as it is after, until
  `write()` changes it, where a typed array is uploaded at every draw. It is the device buffer a
  binding of the same handle uses. Before, a `Resident` there was bound as if it were a
  `GPUBuffer`. A `Resident` of any other value is a `TypeError` naming the field.

- **A host's draws and dispatches are typed by the bindings each entry reaches** (proposal 0030,
  #408; design rules 8.21 and 11.11; surface §64 and §69). The host view types a module's default
  export, its manifest, as `Pack<{ entry: bindings }>`, and the program runtime carries that type:
  `rt.load(program)` is a `Program` of it, `compute(entry)` and `render({ vertex, fragment })` give
  pipelines of the bindings those entries reach, and `draw` and `dispatch` take them. `tsc` now
  refuses a misspelled binding, a missing binding or struct field, a `vec3` for a `vec4` and an
  entry name the program does not have, where before the runtime refused them at the first draw.
  A buffer binding takes its host value, a `Resident` of it or the host's own buffer; a texture or
  a sampler takes the runtime's or the host's own object. `BindingsOf<typeof program, 'vs'>` names
  one entry's bindings. A manifest read from JSON or packed at run time is `Pack` with no argument
  and takes any bindings, as before. `render()` with no entry names types its draws by any one
  entry's bindings. Nothing changes at run time.

- **`array<T, N>()` is the zero value of a fixed-size array** (proposal 0047, #495; design rules
  2.1 and 7.6; surface §44), as WGSL's `T()` is: every element its type's zero, a struct's and a
  matrix's included, written out as `vec3()` is. It is the value `TS8075` asks a local array to
  be declared with, and the editor took it already. A wrong count is still `TS8019`;
  `array<u32>()` is `TS8099` with a sentence that no longer names `array<u32, 0>`.

- **`bitcast` takes a vector** (proposal 0044, #478; design rule 9.2; surface §44).
  `bitcast<vec2u|vec3u|vec4u>(v)` reads each component of a float vector as a `u32`, and
  `bitcast<vec2|vec3|vec4>(w)` reads a `u32` vector back, as WGSL's overload
  `bitcast<vecN<T>>(e: vecN<S>)` does. WGSL emits `bitcast<vec4<u32>>(v)`, GLSL ES 3.00
  `floatBitsToUint(v)` / `uintBitsToFloat(w)`, and each component on the CPU equals the scalar
  form's answer. The editor accepts the same calls with no `TS2344`. A vector of another width is
  `TS8003`, which names the one overload; the signed forms are still refused.

- **A NaN or subnormal `f32` word has no portable `bitcast`, and the docs say so** (proposal
  0045, #479; design rules 1.3 and 11.2; surface §44). Measured: the CPU oracle gives a NaN word
  back as `0x7fc00000` on bun and node, while SwiftShader's WebGPU and WebGL2 keep the bits; WGSL
  §15.7.2 permits either, and GLSL ES 3.00 §2.1.1 lets a driver flush a subnormal, which every
  small integer is as `f32` bits. Surface §44 and the `bitcast` hover say to keep an integer
  word in a `storage<array<u32>>` or `storage<array<vec4u>>` binding. `accuracyOf` gives every
  `bitcast` id `exact` with a `note`; the `exact` arm of `DeterminismAccuracy` gains that
  optional `note`. No target's answer changes.

- **Parameters that write back: `@inout` and `@out`** (proposal 0040; design rules 8.25, 8.8,
  8.10, 8.17, 7.9, 6.7, 6.10, 2.1, 9.6 and 12.7; surface §70, with §9, §14, §26, §49 and §52). A
  parameter declared `@inout` names the caller's place, and the call passes the variable itself:
  `swap(x, y)` exchanges two locals, `advance(rays[i], dt)` moves a storage element in place. An
  `@out` parameter is one the function writes before reading it and on every path, so its
  argument may be a local with no value yet: `let s: f32; add(a, b, s);`. The body reads and
  writes the parameter as a local, a field as `r.origin`, the way a method that changes its
  object reaches `this`; WGSL receives a pointer, `swap(&x, &y)` with `*a = *b`, compiled once per
  address space its calls use, GLSL ES 3.00 an `inout` parameter, and the CPU paths copy the
  value in and store it back. The qualifiers are GLSL's, written as parameter decorators, which
  TypeScript parses; GLSL's `in` is TypeScript's reserved word and is every parameter's default.
  The `Ref<T>` parameter and `ref(x)` argument of the earlier unreleased revision are gone.
  - `TS8073 REFERENCE` refuses a value nothing holds where a place is taken, a place no function
    may write (a value parameter, a `const` that may share its value, a read-only binding, a
    vector's component), and a qualifier on a method's, a local function's, an entry's or a
    generic function's parameter. `TS8074 REFERENCE_ALIAS` refuses two references to one variable
    in one call when the callee writes either, and a reference to a module variable the callee
    also touches by name: WGSL's alias analysis, measured on Tint.
  - The CPU oracle, its generated code and the debugger store an `inout` argument that is a field
    or an element back into it, resolved once at the call.
  - `TS8018` on a write through a value parameter names the second remedy, `@inout r: Ray`.
  - An export with a qualified parameter is `never` in the host view, with the reason: a host
    call passes values.
  - A local function captures a qualified parameter as it captures any variable (Rule 8.17).
  - The example `reference-parameters` draws with every shape: two locals, a struct, array
    elements handed over by a local function, a matrix's column, and an `@out` result.
- **A read of a local before it is assigned is refused** (proposal 0043; design rules 7.6 and
  12.7; surface §14). `TS8075 UNASSIGNED_READ`, by TypeScript's TS2454 rule, with an `@out`
  argument counting as an assignment; the editor shows it in TypeScript's place. The compiler
  accepted such a read before, and WebGL2 could read a value WGSL and the CPU did not. GLSL ES
  3.00 now starts a local with no initializer at zero, as WGSL and the CPU do.
- **A texture read back as bytes or as numbers, in the order it was submitted** (proposal 0028,
  item 5; design rule 11.11; surface §69; #407). `texture.read()` copies every uncompressed
  colour format of WebGPU and `depth32float` as bytes, rows tightly packed, where it copied
  sixteen formats, and `texture.readFloats()` resolves to a `Float32Array` of the same texels'
  channels as numbers, in the format's channel order: a float format decoded (a half float
  exactly), a `unorm` format 0 to 1, an `snorm` format -1 to 1, and `depth32float`. An integer
  format rejects with a `TypeError` that names `read()`. A host that read an `rgba16float`
  target decoded the half floats itself (stepinside wrote a `halfToFloat`), and the site's
  storage textures of `rgba8snorm` and of the integer formats were refused.
  - A read reads what was submitted before the call. Its copy is recorded and submitted before it
    awaits anything, so the queue runs it after every submit made before the call and before
    every one made after it: a frame submitted while the read is pending draws after the copy.
    `frame.submit()` and `rt.submit(…)` hand the queue their commands before their own first
    `await`, so a frame counts as submitted from the call and not from the moment its promise
    resolves; a frame recorded and not yet submitted is not read. The JSDoc of `read()` and
    `readFloats()` and surface §69 say so. The read also keeps the size the texture had at the
    call: it read `width` and `height` again after its `await`, so a `resize()` while it was
    pending unpacked the copy at a size it was not made at.
  - The formats are read from their names, the channels, the bits and how each is stored, with
    the four packed ones beside them, so a texel's bytes follow from the format: the 43
    uncompressed colour formats `@webgpu/types` lists, `r16unorm` and the other 16-bit `unorm`
    and `snorm` ones among them, and `depth32float`. A compressed format and `stencil8`,
    `depth16unorm`, `depth24plus` and the two combined depth and stencil formats reject with a
    `TypeError` that names what `read()` copies, before anything reaches the queue. The four
    packed formats decode too: `rgb10a2unorm` as a `unorm` format, `rg11b10ufloat` and
    `rgb9e5ufloat` as floats, and `rgb10a2uint` is an integer format.
  - Two choices the proposal left open. A `bgra8unorm` texel is blue, green, red, alpha, in the
    order its bytes hold it and its name says, so `readFloats()` and `read()` agree channel for
    channel. An sRGB format gives the numbers it stores, its bytes over 255, and not the linear
    values a shader reads.
  - `Texture` gains `readFloats()`, the one export that changes; `src/__api__/surface.md` records
    it.
  - `src/runtime/runtime.test.ts` holds, against the recording device, the bytes and the copy
    each format WebGPU has is given (the list read from `@webgpu/types`, so a format the types
    add is a failure until it is stated), the refusal of each format it cannot copy, the numbers
    each float, `unorm`, `snorm` and packed format decodes to (all 65536 half floats among them,
    held to the standard's formula), the refusal of each integer format, and, against a queue
    that runs each command buffer when it is given it, that a read started before a frame's
    `submit()` reads the texture as it was and one started after it reads the frame, from a frame
    and from the host's own encoders. Each test was shown to fail when `resources.ts` is broken
    in the matching way, among them a copy that waits for a tick before it is recorded.
  - `journeys/hdr-target/` draws values above 1 and below 0 into an `rgba16float` target on
    WebGPU through `typeshade/runtime` and reads the target back with `readFloats()`, each value
    a small dyadic number that is exactly the half float the target stores, so a readback that
    decodes one bit wrong fails. The harness starts the read while the frame is pending and
    draws a later frame that clears the target to -1 before the read resolves; the read holds the
    first frame, and the target afterwards the clear. A run names its float `target`
    (`journeys/README.md`).
  - `typeshade/runtime` is now 11,722 bytes minified and gzipped, 580 more than the 11,142 it
    was, and its budget in `scripts/bundle-budget.json` moves from 11,600 to 12,900 in this
    change, where a reviewer reads it: the size and about a tenth more, as the script's header
    says. The table of formats and their bytes is 138 of them, and `readFloats()` with its
    decoders is 442, about 90 of those the three packed formats'. `typeshade/emit` is as it was.

- **A program packed under emit options** (proposal 0028, item 4; design rules 11.10 and 11.11;
  surface §69). `packModule(m, { emit: { level, parens, fp64Flavor, plugins } })` emits the
  manifest's `wgsl`, its recorded variant's `wgsl`, its `glsl` and the fragment program of each
  of its WebGL2 draws, and its `bindings`, under those options: the WGSL writer's own and an
  optimization level, `'O0'`, `'O1'` or `'O2'`. `fp64Flavor` changes the bindings too, since the
  `'float'` flavor of the `f64` emulation binds the `_fp64` guard and the `'integer'` one binds
  none, so the manifest lists the guard its WGSL declares. The GLSL writer has no level, so
  `level` is the WGSL's alone. `packModule(m)` emitted the program at the defaults, so a host that
  shows or ships it under other options, an application's WGSL tab, could not hand the runtime
  the program it showed.
  - The manifest records what the build gave of `level`, `parens` and `fp64Flavor` in `emit`, so
    `repack` from `typeshade/emit` emits the program again under them and Rule 11.10's promise,
    that the IR emitted again gives every other field byte for byte, holds for a manifest packed
    under options, the recorded variant a load adds included. A manifest built with none has no
    `emit`, and absent stands for the default, so a manifest written before this one reads as it
    did.
  - A plugin is a function, which a manifest cannot record, so `{ ir: true }` with `plugins` is a
    `TypeError` that says the load-time emitter could not emit the program again. A word an
    option does not take is a `TypeError` too, naming what the option takes: the writers read an
    unknown level as the full optimizer, an unknown `parens` as `'minimal'` and an unknown flavor
    as `'float'`, and the manifest would have recorded the word it was given. A WebGL2 draw reads
    the block and sampler names it binds by from the program the plugins leave alone, since a
    text plugin such as `minify` writes a declaration this reads by its spacing, and ships the
    program the plugins write; the names a plugin keeps are the ones a host binds by.
  - `PackOptions` gains `emit` and `Pack` gains `emit`, the two exports that change, and
    `src/__api__/surface.md` records both; no name is new. `PackOptions` is declared beside the
    builder now, in `src/core/manifest.ts`, since it names the writers' types, and `Pack['emit']`
    spells the words out, so that the program runtime's module closure is the 29 modules it was
    and reaches no emitter; the build stops when a word is in one and not in the other. The
    plugin's options are as they were (`typeshade({ console, ir })`, surface §64).
  - `src/core/manifest.test.ts` packs every example under each of three levels with each of the
    two flavors, under `parens: 'minimal'` and under all three, and holds the manifest's WGSL to
    what the writers emit under those options and `repack` to giving the manifest back byte for
    byte; and, for six subjects, two of them programs that emulate `f64`, that each level, flavor
    and `parens` gives the GLSL, the bindings, the recorded variant and the WebGL2 draws those
    options emit, the guard among the bindings only under the `'float'` flavor. It holds each
    refusal's sentence, and
    fails when an option is left out of the WGSL, the GLSL, the recorded variant, the bindings
    or a draw, when the manifest does not record its options, and when `repack` does not read
    them. `src/runtime/runtime.test.ts` holds, against the recording device, that the runtime
    makes its shader module from the manifest's text and lays it out by its bindings, and that
    the variant a load-time emitter adds is the one the recorded options emit.
  - `journeys/emit-options/` runs a compute entry and a full-screen draw that compute in emulated
    doubles on WebGPU through `typeshade/runtime`, each packed at the defaults and under four
    sets of options, and holds every result to plain JavaScript's doubles and to the CPU oracle's.
    It fails when the WGSL leaves out the flavor its bindings follow ("Binding doesn't exist"),
    and it found the bug listed under Fixed: Tint refused the WGSL that `parens: 'minimal'` wrote
    for an arithmetic operand of a bitwise or shift operator.
  - `typeshade/runtime` is still 11,142 bytes minified and gzipped, and `typeshade/emit`, which
    carries the manifest builder, is now 76,132, 6,368 under its budget. Rule 11.11's rationale,
    surface §69 and the header of `scripts/bundle-boundary.ts` said about 10 KB for the runtime,
    which it was before the overrides, the sample types and the console's counts, and about 75 or
    78 KB for the emitter; they say about 11 and 76.

- **The console's counts, to the host** (proposal 0028, item 3; design rule 11.11; surface §69).
  `frame.submit()` and `rt.submit(…)` resolve to what the console buffers of that submit held,
  `{ console: [{ entry, lines, dropped }, …] }`: a row for each dispatch and draw that recorded,
  in the order they were recorded, with its entry (a draw's is its fragment entry), the lines the
  buffer kept and the calls that did not fit it. A runtime given a sink,
  `createRuntime({ console: sink })`, prints nothing now: it printed the warning for the calls
  that did not fit on the host's console beside the sink, so a host that shows the lines itself
  could not show how many were dropped. The default, `'print'`, prints the lines and the warning
  as it did.
  - `Frame`'s and `Runtime`'s `submit` are the two exports that change; they resolved to nothing.
    The row type is written where `Frame.submit` declares it, and `Runtime.submit` returns the
    same type, so no name is new. `src/__api__/surface.md` records both.
  - `lines` counts each `console.*` call the buffer kept once, as the sink receives it, so a
    `console.table`, which is printed as two calls of the host's console, is one line. A
    dispatch whose entry made no call is a row all the same, with no lines.
  - `src/runtime/runtime.test.ts` holds, against the recording device, a row for each dispatch
    and each draw with its entry, in the order recorded, from a frame and from the host's own
    encoders; a submit that recorded nothing; that each submit gets the rows of its own; that a
    runtime given a sink prints nothing, the warning included; and that the default prints the
    lines and the warning as it did. `journeys/_harness.mjs` read the dropped count by patching
    the page's `console.warn`, which a runtime given a sink no longer prints to; it reads the
    counts from `submit()` now, holds the rows to the entry that records, the lines to what the
    sink was handed and the dropped count to what the buffer had no room for, and fails when the
    runtime prints the warning.
  - `typeshade/runtime` is now 11,142 bytes minified and gzipped, 458 under its budget.

- **A texture's sample type, from the calls that read it** (proposal 0028, item 2; design rules
  11.10 and 11.11; surface §69; #404). `reflect()` reports each sampled texture's `sampleType`,
  WebGPU's word for what a `GPUTextureBindingLayout` takes: `depth` for a depth texture, `uint` or
  `sint` for an integer one, `float` for an `f32` texture that a call pairs with a `sampler`, and
  `unfilterable-float` for every other `f32` texture, which no sampler reads: one the program only
  loads, measures or counts, one no entry reaches, and a multisampled one (#414). The manifest
  carries it in the binding's `resource`, and the program runtime lays each texture out by it. The
  runtime laid out every `f32` texture `float`, which takes filterable formats only, so a host
  could not bind an `r32float` or an `rgba32float` texture that a program only loads, and WebGPU
  named the layout in its error and not the binding.
  - The pairs are read where the handles flow, not only where a call names two bindings: a
    `textureSample` of any form or a `textureGather`, which puts its component first, through a
    helper function's parameters, and through a `const` of the texture and of the sampler.
    Measured on Dawn (Chromium 153, SwiftShader), a texture laid out `unfilterable-float` beside a
    `filtering` sampler is refused for each of them and accepted when the texture is only loaded.
    `texturePairs`, which gave the WebGL2 tier the sampler each texture is fused with, read a
    call's first two arguments through plain names, so it missed `textureGather(0, t, s, uv)`, a
    helper's parameters and a `const`, and would have left the `albedo` of `cube-array-gather` an
    `unfilterable-float` texture a sampler gathers. It is now one analysis,
    `src/core/passes/texture-pairs.ts`, for both consumers: the WebGL2 tier's `samplers` name the
    sampler of a texture read through a `const`, which they left `null`.
  - The sample type follows the texture and not one entry: a texture one entry samples and another
    loads is `float` for both. A module with a `raw` statement in what its entries reach is opaque,
    so its `f32` textures are `float`, as they all were; a module with no entry is read whole,
    since a host writes the entries over it. A manifest written before the sample type existed
    carries none, and the runtime lays its texture out from its element, as it did.
  - `BindEntry` gains `sampleType`, the one export that changes, and `src/__api__/surface.md`
    records it; the manifest's `PackResource` carries the same word.
  - `src/core/passes/texture-pairs.test.ts` holds each way a call pairs a texture with a sampler
    and each it does not, `src/core/manifest.test.ts` holds every example's texture to the calls
    in its WGSL, and `src/runtime/runtime.test.ts` holds, against the recording device, the layout
    of a texture only loaded and of one a sampler reads. `journeys/textures/` binds an `r32float`
    level a program only loads, beside two textures a sampler reads, on WebGPU through
    `typeshade/runtime`; it fails when the runtime lays the level out `float`, and when a texture a
    sampler reads is laid out `unfilterable-float`.
  - `typeshade/runtime` is now 11,105 bytes minified and gzipped, 495 under its budget, and
    `typeshade/emit`, which carries `reflect()`, 75,526.

- **A host sets a program's overrides by name** (proposal 0028, item 1; design rule 11.11; surface
  §69). `RenderState.constants` and `program.compute(entry, { constants })` take a record of
  override name to value, and every stage of the pipeline is created with it as WebGPU's
  `constants`, keyed by the name the source declares, which is the name the WGSL declares. An
  override the record leaves out keeps the default its declaration states. The runtime made every
  pipeline with no values, so a host had no way to set one.
  - A name the manifest's `overrides` does not list is a `TypeError` that names the program's
    overrides; a value its type cannot hold is a `TypeError` that says what the type takes: an
    `f32` takes a finite number no larger than 3.4028234663852886e38, an `i32` or a `u32` a whole
    number in its range, and a `bool` a boolean or a number, where 0 is false. Measured on
    Chromium 141, WebGPU alone refuses an undeclared name without saying which overrides the
    module has, and converts silently a fraction for an `i32` or a `u32`, and a string or a
    boolean for any type.
  - The pipeline cache keys on the values, so two states that differ in an override are two
    pipelines and the same values give the same pipeline back, whatever order the record is
    written in and whether a `bool` is spelled `true` or `1`. An `f32` tells `-0` from `0`, which a
    shader can tell apart; an integer has no `-0`.
  - `Program`'s `compute` takes the options as its second argument, and `RenderState` gains
    `constants`; each option's default is in its JSDoc, and `src/__api__/surface.md` records both.
  - `src/runtime/runtime.test.ts` holds, against the recording device, the values each stage is
    created with, each type's refusal with its sentence, the values each type holds and the
    cache's key. `journeys/overrides/` runs a compute entry and a render pair on WebGPU through
    `typeshade/runtime` at their defaults, at other values and at one value with the rest at
    their defaults, each result held to a plain JavaScript reference and to the CPU oracle's run
    of the module with the values as the overrides' defaults. The journey fails when the compute
    stage, the vertex stage or the fragment stage is created with no values.
  - `typeshade/runtime` is now 11,099 bytes minified and gzipped, 501 under its budget.

- **CI runs the type check and the unit suite on TypeScript 5.9 and 6.0, beside the pinned 5.6.3**
  (#259; Rule 13.4). `typecheck + unit` installs the 5.6.3 that `package.json` pins, and the
  editors that load the language service ship newer ones. A newer TypeScript had already changed
  what the compiler reads once, with the pinned one silent: TS2454 on workgroup memory, reported
  from 5.7 (#247). The `typescript-versions` job installs 5.9.3 and 6.0.3 over the pin with
  `bun add --no-save`, fails a leg that does not run the version it names, and runs
  `bun run build` and `bun run test`. Each leg is a check of its own, named for its version:
  `typecheck + unit (TypeScript 5.9.3)` and `typecheck + unit (TypeScript 6.0.3)`. The release
  workflow waits on both. With #247's rule disabled, `src/language-service/ambient.test.ts`
  passes 228 of 228 on 5.6.3 and fails four Playground examples on each new version: the editor
  half, which the pinned version could not read.
  - `src/api-surface.test.ts` was red on both new versions with the surface unchanged. TypeScript
    5.7 prints a typed array with its default type argument, `Uint8Array<ArrayBufferLike>`, in 4
    shapes, and 6.0 turns `strict` on by default, which put `| undefined` on the optional members
    and moved 166 lines. The reader now sets `strict: false` and drops that type argument, so
    `src/__api__/surface.md` is byte for byte the same baked on 5.6.3, 5.9.3 and 6.0.3, and two arms
    hold the reader to each.
  - The peer range stays `>=5.0.0 <6`. 6.0.3 passing is what admitting it would rest on, and
    that decision is not part of this change.

- **The compile gate draws on a device through the program runtime** (#392; Rule 11.11). The
  runtime's render path was tested against a recording fake device, and the gate's program tier
  only dispatched compute entries, so a wrong depth state, index format or load op passed every
  test and showed in a host first. The entry-call leg now draws three small programs
  (`scripts/render-case.ts`) through `typeshade/runtime` on WebGPU, as a host does, and reads
  colour and depth back:
  - the `passes` frame, in one `frame.pass()`: a sky drawn with `compare: 'always'` and
    `write: false`, then two indexed draws under `compare: 'greater'` over a depth cleared to 0,
    one from a `Uint16Array` and one from a `Uint32Array`; then a second pass that loads colour
    and depth (`load: 'load'`) and draws from the host's own `GPUBuffer` vertex and index
    buffers;
  - the `pulled` frame: vertices a shader pulls from a storage `Resident` by `vertex_index`,
    drawn indexed by a `Uint16Array` of three (six bytes, which the runtime pads) and by a host
    `GPUBuffer` of `uint32` indices.
  - Each frame is held to a picture computed in plain JavaScript, colour within one 8-bit step
    and depth within 1e-6. The shapes lie on the pixel grid, so coverage is exact and on
    SwiftShader nothing differs.
  - The instrument comes first (AGENTS.md#gate-discipline): the same frames drawn with
    `compare: 'less'` must differ from the picture, and each frame must hold at least 4 or 3
    distinct colours, so a blank one cannot pass.
  - `src/render-case.test.ts` holds what needs no device: the pictures, the comparison, and both
    halves' reading of the three programs, the compiler's and the editor's.
  - Fourteen one-line faults were put into `src/runtime/`, one at a time: a depth compare, write,
    clear or load ignored; a colour clear or load ignored; a `Uint16Array` or a `Uint32Array` of
    indices bound in the other format, and a host index buffer bound in one format whatever it
    holds (two faults); index data not padded to four bytes; `drawIndexed` recorded as `draw`;
    the vertex buffer never set; a pass's later draws made with its first pipeline. Before this
    the gate passed all fourteen, the recording-device suite 13 and the engine journey 12. Now
    the gate fails on each.

- **`gate:differential` holds its planner to the storage-buffer limit and its entries to the zero start of a local**: two hand-built chains, one whose four maps bind eight arrays so that the partials of its last call, a sum, make nine, and one whose scratch array `t[i] += a[i]` reaches the output through a local. A planner that does not count the partials and an entry whose local starts at one are each REPORTED (proposal 0058, step 4 instruments).

- **A fuse scope's report gives each group's GPU time (change 0066, #669).** On a WebGPU device that
  offers `timestamp-query`, each `FuseReport` group carries `gpuTime`, the nanoseconds of its
  passes summed. The plan's submission count doesn't change. A flush of more than 2048 passes, a
  CPU-tier group and a WebGL2 plan give no `gpuTime`, and a timing failure never rejects the plan.

- **A kernel function declares its workgroup size with `@workgroup_size([n])` (change 0067,
  #660).** A chain splits where the declared sizes differ, and a call with no attribute takes its
  group's size. The new `TS8077` refuses the attribute on a kernel with a reducing loop. On WebGPU,
  `FuseReport` groups carry `workgroupShapes`, one `[n, 1, 1]` for each loop.

- **`typeshade/language-service` exports `hostFace` (change 0062, #591).** A tool without Vite
  can make the host face of a `"use typeshade"` module, with the types `HostFace`,
  `HostFaceOptions` and `HostExport`. Its output equals the Vite plugin's transform.

- **The host examples (change 0061, #577).** `examples/hosts/<id>/` holds six examples, each a
  `"use typeshade"` module and the `host.ts` that runs it: `host-draw`, `host-compute`,
  `host-kernel`, `host-resident`, `host-helper` and `host-program`. `typeshade/examples`
  exports `hostExamples` and `HostExample`. `gate:journeys` and the unit suite check the tiers
  each example lists.

- **The host example `loop-fuse` (change 0058, #583).** Its kernel functions `add`, `mul`,
  `relu` and `pairsum` run in `fuse` scopes from `typeshade/fuse`, with intermediates in
  `scope.scratch(n)` and the output in a `resident()`. `run()` returns each scope's values and
  report.

- **A `@compute` entry's workgroup size and workgroup array lengths can name overrides (change
  0057, #565).** `program.compute(..., { constants })` sets them from host conditions, and the
  resolved `workgroupShape` is reported. The CPU oracle follows the same values. WebGL2 refuses a
  specialized shape other than the default, with a message. The example `workgroup-override`
  selects 64 or 256.

- **`==` and `!=` are accepted as typed aliases of `===` and `!==` (change 0034, #437).** The
  operands are type-checked the same way, and the emitted comparison is the same.

- **`min` and `max` take a vector and a scalar (change 0033, #434).** `min(vecN, scalar)` and
  `max(vecN, scalar)` are accepted in the compiler and the editor. The scalar is emitted as a
  vector splat on WGSL and GLSL.

- **A value parameter can be reassigned, and an authored name survives a backend's reserved words
  (changes 0031 and 0032, #433).** A whole-value assignment to a parameter writes a mutable local
  copy. A name the backend can't use, such as `target`, gets an escaped spelling in WGSL and GLSL,
  while diagnostics and the debugger keep the authored name. Imported shader modules keep their
  own scopes and diagnostics.

- **A class with no fields compiles, and an integer-written local takes its type from a call
  (changes 0035 and 0036, #440).** A fieldless class gets an internal GPU representation, while
  host and CPU objects keep no fields. A local written with an integer literal and passed to a
  declared nongeneric function takes the parameter's type, with conflict and range diagnostics.
  A newline-ended `return` gets an explanation; its meaning doesn't change.

- **More TypeScript compiles: integer locals from more contexts, derived classes in base
  positions, and shadowing (changes 0037, 0038 and 0039, #443).** An integer-written local takes
  its type from a constructor, a member or a typed assignment. A derived value is accepted where a
  read-only base is expected and dispatch is the same. A function's parameters and locals may
  shadow module values; same-scope duplicates stay errors.

- **The example `capsule-corp-namek-class` (#432).** A class-based conversion of the Capsule Corp.
  Namek shader, in the example corpus with its WGSL and GLSL goldens.

### Changed

- **A function the file declares wins over every builtin function of its name** (proposal 0029;
  design rules 3.2 and 9.5; surface §10, §15, §62 and §69; #403). The rule kept the builtins that
  predate it (`fract`, `pow`, `clamp`, `min` …) in front of a function of the module, and that held
  in the constant folder and on the CPU alone: WGSL calls the declaration, and ANGLE refuses a
  program that redeclares a GLSL ES 3.00 built-in function, so `function fract(x: f32): f32 { … }`
  had three answers, 0.75 on WebGPU, 0.25 on the CPU and none on WebGL2. It has one, the
  declaration's, in the folder, on the three CPU walks, on WebGPU and on WebGL2, in the program
  runtime's manifest and its WebGL2 pass programs, and in the CPU tier of a generated host module,
  and it is what the editor's hover shows. Every builtin function is user-first, a WGSL built-in
  function, the free spelling of a `Math` member and a TypeShade extension that is a function
  (`random`, `sum`, `fill`), and `USER_FIRST_BUILTINS` is the two names it keeps, `bool` and
  `f64`. A value constructor keeps its precedence, as a type name does over an alias (Rule 4.2):
  `f32(x)` beside a declared `f32` is still the cast. Each writer emits a declared function whose
  name its target predeclares under another, `fract_` and then `fract_1`, and every call through
  it, so a builtin call keeps the builtin: the `fract` that `random(p)` expands to, and a
  `Math.pow(a, b)` beside a declared `pow`. WGSL predeclares its built-in functions, its types and
  aliases (a declared `f32` hid the type in the whole module) and the enumerants its text spells
  (`read`, `storage`, `rgba8unorm`); GLSL ES 3.00 predeclares the built-in functions of its
  section 8. An entry point keeps its name, so an entry named like something WGSL predeclares
  is refused with `TS8068` where the module's WGSL uses that name (`@compute export function
fract()` beside a `random(p)`), where its WGSL reached Tint with no diagnostic; an entry named
  `step` in a module that never calls `step` still compiles. A function handed by its name follows the call, to a fold, an array method or a
  function that takes one: `zip(xs, ys, atan2)` beside a declared `atan2` calls it, and
  `xs.map(u32)` beside a declared `u32` is refused, since a call of `u32` is the cast. An analysis
  that reads a builtin's arguments by its name reads a call through a declaration as a call of a
  function: a kernel loop that calls a declared `atomicAdd(a: f32, b: f32)` is a map, not an
  atomic. The compile gate has a leg for it, a function declared under each name a writer renames,
  on Tint and on ANGLE, with the same modules handed over un-renamed as its instrument, and #403's
  program run on WebGPU against the CPU oracle. No example's emit moves; a module that declares
  such a function reads `fract_` in its WGSL and GLSL, and the CPU still calls it `fract`.
  `typeshade/emit` grows by about 2 KB gzipped.

- **A module with a render entry and a `@compute` entry has GLSL** (proposal 0054, step 3;
  design rules 10.3 and 10.5). `compile()`'s `glsl` now holds the vertex and fragment programs
  of what the render entries reach. The compute entry runs on WebGL2 as its pass program. A
  storage binding the compute entry writes and the render entries only read is a data texture
  to them. Before, such a module had no `glsl` and one `TS8015` warning (`missing
capabilities: storageBuffer, compute`). A compute entry with no pass program (one that
  reaches a storage texture) is now the one `TS8015` warning, and it names the entry.

- **`dispatch` runs a compute entry in the WebGL2 tier's passes** (proposal 0054, decision 3a;
  surface §23 and §25). `compileModule(m).dispatch` and `compileModuleJs(m).dispatch` cut the
  entry at its barriers, its atomic operations and where a four-entry write log could be full,
  and run every invocation of the dispatch one pass at a time: a pass reads memory as it began
  plus the invocation's own writes, and the writes land in invocation index order. The held
  atomic operations of the whole dispatch are performed in invocation index order between passes,
  so an append buffer over two workgroups gives every invocation its first slot before any its
  second, where before each workgroup ran to its end first. A data race reads the value from the
  start of the pass. Every program whose result WGSL defines gives the same result as before.

- **A lockstep `dispatch` performs atomic operations in the phased order** (proposal 0054,
  decision 3a; surface §23 and §25). Each invocation of a workgroup now stops before each atomic
  operation, and the held operations are performed in invocation index order before any invocation
  runs on: the first operation of every invocation, then the second. Before, each invocation ran
  to its end before the next began, so an append buffer gave invocation 0 its slots first. Both
  orders are ones WGSL allows; this one is the order the WebGL2 tier's resolve pass will give, so
  the two agree. `compileModuleJs(m).dispatch` runs an entry that reaches an atomic operation on
  the interpreter's lockstep path, as one that reaches a barrier.

- **On GLSL ES 3.00, a storage struct array with a `u32` or `i32` field is an R32UI data
  texture** (proposal 0046, #484). Its integer fields were read through an R32F texel and
  `floatBitsToUint`, which GLSL ES 3.00 §2.1.1 lets a driver break for a small integer; every
  lane is now read as a `u32`, a float field through `uintBitsToFloat`, and an `i32` field,
  refused before, through `int()`. A struct of float fields is unchanged. **A host that
  allocates the texture itself must give such a struct array R32UI** and upload its std430
  bytes as a `Uint32Array`: an R32F texture there is incomplete and reads zero, with no error.
  `BindEntry` gains `glslDataTexture` (`'r32f' | 'r32ui' | 'r32i'`) on every storage binding,
  so a host reads the format instead of deriving it. The WebGL2 kernel tier and
  `createComputeRunner` upload the format the GLSL declared; the runner's single read binding
  was always R32F before, an `array<u32>` included.

- **The CPU tier's code is written by type, and a host call of a small function is several
  times faster** (#410; Rules 11.7 and 8.21). The generated CPU code wrapped every
  subexpression in the generic `$.B["__fround"](…)`, which made a new array for a vector at each
  use, built a swizzle's index list on every call, sent vector arithmetic through `applyBin` and
  its operator string, and rounded a parameter again at every read. It now reads the IR's
  types: a vector operation of a known width is written out one component at a time, each
  component the scalar operation the runtime helper applies to it; a per-component builtin
  calls the one scalar function its `BUILTINS` entry is built from (`COMPONENTWISE`); `dot`,
  `length`, `distance`, `normalize` and `cross` are summed term by term in their entries' order;
  `Math.fround` and every helper are bound once at the top of the module; an `f32` parameter is
  rounded once as the function is entered; and a value the code has just built is stored
  without a copy. An operand with an effect, and every operand before one, is still evaluated
  once and in order. A vector operand that may be missing when the code runs (the result of a
  function that reaches a `discard`, an element read past the end of an array, a matrix column
  past its last) keeps the runtime helper, which takes it as a scalar, as the interpreter does,
  where a component read would throw; the module is followed once for where such a value goes.
  At the boundary, `toShader` converts a number that fits without descending the parameter's
  type and a vector or matrix with one loop for its element kind, `fromShader` copies an array
  without `Array.from`, and the call takes its arguments without an array spread. Results and
  refusals are unchanged bit for bit, but for one thing: a component that nothing reads is no
  longer computed, so an error that only it would raise (a field read of an array element past
  the array's end) is not raised. `src/core/cpu-codegen.test.ts` holds each new path to the
  interpreter in both precisions at NaN, ±0, the infinities, subnormals and the integer wrap,
  with shared argument arrays, calls that write an operand between the operands, and values the
  module leaves missing; `src/core/host-values.test.ts` holds each conversion to the one it
  replaces, its refusals' text and what it reads of a host array (an accessor, a `Proxy`)
  included; and the compile gate's entry calls and the GPU differential's WebGL2 leg hold the
  generated code to a GPU. The issue's two functions, called
  in Bun: a host call pair from about 3.4 µs to 0.5 µs, the two bodies alone from 1.25 µs to
  0.1 µs (medians of ten timings on a loaded machine; the same code by hand is 0.05 µs).

- **The `typescript` peer range takes TypeScript 6** (#259). `peerDependencies` reads
  `>=5.0.0 <7`, where it read `<6`. CI runs the type check and the whole suite on 6.0.3 as well
  as on the pinned 5.6.3 and on 5.9.3, so a project on TypeScript 6, the version VS Code ships,
  installs `typeshade` without a peer conflict. TypeScript 7 stays out: its default export has
  no `SyntaxKind`, and the package throws on import against it. A wider range breaks nothing
  (Rule 13.9 counts only a narrower one).

### Deprecated

- **`resident()` and `configure()`** (change 0138, Amendment A1). `array(value)` and
  `array(length, element)` make the same `Resident` that `resident()` made; a device is opened
  only by `createDevice()`, which takes the options `configure()` took. Each
  deprecated function still works as before, prints one `console.warn` at its first call, and is
  removed after a deprecation release.

### Removed

- **`TS8053`, the warning that an integer-written declaration "will type as i32"** (change 0134).
  A written number takes its type from where the program uses it, and no default type is left
  for an author to learn (`docs/owner-decisions.md` OD-7), so #148's flip of the default to
  `i32` does not happen and its warning has no true text. `compile(src, { deprecations: true })`
  and `tshc check --deprecations` stay as the mechanism of Rule 13.10 and report nothing until a
  window opens. No official release carried the warning (OD-6). The number is retired and not
  reused. **Migration:** none for a shader. A tool that matched on `TS8053`, or read
  `TS_CODES.INT_LITERAL_DEPRECATION`, drops that case.

- **The stage calls of change 0111, and `export default` on an entry, are refused** (changes
  0130 and 0140; Rule 1.8, Rule 6.7, Rule 8.1, surface §3, §6 and §54). A stage is an attribute
  on the entry's function declaration. The calls `vertex(f)`, `fragment(f)`, `compute([…], f)`
  and `workgroup_size([…], f)`, and an entry written as a `const`, an arrow function or a
  function expression through one of them, no longer compile. Each is one `TS8028`, an error,
  on the name called, in the compiler and in the editor:
  `a stage is an attribute on the function declaration: write "@vertex export function vs(…)", or run "tshc migrate" (change 0130)`.
  The text names `@compute([8, 8])` for `compute([8, 8], f)` and `@workgroup_size([128])` for
  `workgroup_size([128], f)`, and it names an option written after the function to delete.
  `export default` on an entry is `TS8028` on `default`:
  `an entry takes its declaration's name; write "export function k"`. Nothing else is said
  about a refused entry (Rule 12.4). The ambient library declares no call signature for the
  four names, which stay the names of the attributes (Rule 2.1), and a declaration of the file
  under one of them is still the file's. To migrate, run `tshc migrate`. It rewrites
  `export const vs = vertex(function vs(…) { … });` to `@vertex` on a line of its own and
  `export function vs(…) { … }`, writes an arrow function's expression body as
  `{ return …; }`, moves the size of `compute` and `workgroup_size` into the attribute,
  deletes a `{ diagnostic: [...] }` option, and writes `export function k` for
  `export default function k`. A stage call inside a template string is edited by hand. This
  is a breaking change (Rule 13.9). No official release had the stage calls (OD-6), so no
  warning release precedes the refusal, and Rule 13.10 does not apply: a refused program does
  not compute another result.

- **The diagnostic filter: the compiler rewrites an implicit-LOD sample or a derivative in
  non-uniform control flow** (change 0132; Rule 1.4, Rule 6.7, Rule 8.5, surface §3, §7, §50 and
  §54). The stage call's `{ diagnostic: [...] }` option, the decorated `@diagnostic(…)` and the
  ambient `diagnostic` declaration are gone. A `textureSample`, `textureSampleBias`,
  `textureSampleCompare` or screen-space derivative the uniformity walk finds in non-uniform
  control flow is recomputed before the statement that made the flow non-uniform, and sampled
  inside with `textureSampleGrad` and the gradients computed there (`textureGrad` on GLSL ES
  3.00). A call the rewrite cannot reach keeps `TS8052`, which now names the reason and no
  longer offers the filter. Delete a written filter, or run `tshc migrate`, which deletes it: a
  leftover `{ diagnostic: [...] }` or `@diagnostic(…)` is `TS8028`, an error, in the compiler and
  in the editor. No official release had the filter, so no warning release precedes the
  refusal (Rules 13.9 and 13.10 bind an official release; OD-6). `CompileTsSourceResult.directives` is
  removed, and the `"use typeshade"` front end emits no `diagnostic(...)` directive;
  `ModuleDecl.diagnostics` stays for the IR builder. The WGSL `@diagnostic` attribute row and the
  `diagnostic` keyword row of `docs/capability-coverage.md` are `refused` with Rule 1.4. The
  examples `sample-branch` and `capsule-corp-namek-class` drop the option, and their WGSL and
  GLSL ES 3.00 carry the gradient form in place of the directive.

- **A meaning that an ECMAScript form carries in every case has that one spelling (change 0112,
  change 0112).** The ambient library no longer declares, and the front end no longer resolves, the
  names below. A program that calls or reads one stops compiling with a sentence that names the
  spelling to write instead; no deprecation window applies, because nothing compiles to another
  result (Rule 13.10, before `1.0.0`). The emitted WGSL and GLSL of the replacement are the same.
  - `arrayLength(xs)`: write `xs.length` (`TS8004`).
  - `pow(a, b)`: write `a ** b` (`TS8004`).
  - `PI`, `E`, `LN2`, `LN10`, `LOG2E`, `LOG10E`: write `Math.PI`, `Math.E`, `Math.LN2`,
    `Math.LN10`, `Math.LOG2E`, `Math.LOG10E` (`TS8022`). `TAU` stays.
  - `log10`, `log1p`, `expm1`, `cbrt`, `hypot`: write `Math.log10`, `Math.log1p`, `Math.expm1`,
    `Math.cbrt`, `Math.hypot` (`TS8004`).
  - `sum(xs)`: write `xs.reduce((a, b) => a + b)` (`TS8004`).
  - `any(xs, p)` and `all(xs, p)`, the array folds only: write `xs.some(p)` and `xs.every(p)`
    (`TS8019`). `any(v)` and `all(v)` on a bool or a bool vector stay.
  - `none(xs, p)`: write `!xs.some(p)` (`TS8004`).

  The thirteen rows of these names leave the §9.3 table (Rule 9.6). A function or constant the
  file declares under one of these names is the file's own (Rule 9.5). The examples `atomic-histogram`, `gpu-console`,
  `workgroup-override`, `workgroup-scratch` and `higher-order`, and the examples that wrote `pow`,
  now use the replacements.

- **The package root no longer exports the IR builder** (proposal 0060, steps 1 to 3; Rule
  11.19). An author writes a program in `"use typeshade"`. The builder's 209 values (`fn`,
  `module`, `Let`, `If`, `Loop`, the node classes `Node`, `ReadonlyNode` and `Builder`, a
  function per WGSL builtin, a type token per type, and the declarators `uniformStruct`,
  `ioStruct`, `storageBuffer` and the rest) leave `typeshade` and stay at `typeshade/core/ir`,
  which now also exports the declarators of `src/core/sot.ts`. The root keeps the IR's 65 types
  and 17 readers over a compiled module (`typeKey`, `typeEq`, `stageOf`, `workgroupSizeOf`,
  `workgroupShapeOf`, `sourceSpanOf`, `isScalar`, `isVec`, `isMat`, `isVec64`, `isMat64`,
  `isF64`, `ALL_CAPABILITIES`, `ALL_STORAGE_TEXTURE_FORMATS`, `READ_WRITE_STORAGE_FORMATS`,
  `WRITE_ONLY_STORAGE_FORMATS`, `storageFormatFeature`). Code that builds IR changes its import:
  `import { fn, module, vec4 } from 'typeshade/core/ir'`. `typeshade/core/ir` carries no
  stability promise before 1.0. `AUTHORING.md` teaches `"use typeshade"` alone, and the new
  `docs/ir-builder.md` describes the builder for engines and tools.

### Fixed

- **`{ invariant: false }` reads as no option, on every place and in both halves** (bug fix,
  #1952 rows 3 and 4; change 0167, Amendment A1). Before, a struct field `builtin<"position", { invariant: false }>` emitted
  `@invariant` in WGSL and `invariant gl_Position;` in GLSL, and a struct field
  `location<0, vec4, { invariant: false }>` was refused with `TS8010`. The editor refused the form
  on a position result, on a position parameter and on a location with a `typescript` error. Now
  the form emits what the same place emits with no option, and neither half reports a diagnostic.
  `{ invariant: true }` keeps its behaviour, including `TS8010` off the position. The owner decided
  on 2026-12-03: "남은 결정은 추천안대로".

- **A frame's submit gives back only the buffers that frame took** (bug fix, part of #1794).
  Submitting one frame returned every buffer the pool had handed out since the last submit, so the
  buffers of another frame that was still open went back to the pool, and a later frame could
  overwrite them before the open frame ran. The same submit read back the open frame's console.
  Each frame now keeps its own pooled buffers and console buffers. The host's own encoders still
  share one list. The bundle `typeshade/runtime` grows from 182013 to 182171 gzip bytes (split
  initial 52335 to 52436, total 183586 to 183741, measured by CI); the owner raised those budgets
  and the bytes and total ceilings on 2026-12-05.

- **On WebGL2, a `@compute` entry keeps each workgroup's atomics apart and never leaves a buffer**
  (bug fix, #1794, PR #1800). With two or more workgroups, every atomic operation on a
  `var<workgroup>` reached the copy of workgroup 0. A store with an out-of-range index could land in
  another buffer, or make the dispatch fail. Such a store is now dropped, and such a load reads 0. An
  atomic operation out of range reads 0 and writes nothing; `atomicCompareExchangeWeak` answers
  `exchanged: false`. An entry that reaches more than 16 storage buffers, storage textures and
  workgroup variables together is not supported yet on this tier (Rule 11.8): the write log numbers
  16, and a 17th was built and shared the number of the first. The fix grows `typeshade/runtime`
  from 181937 to 182013 gzip bytes (split total 183500 to 183586) and `typeshade/emit` from 126357 to
  126505, measured by CI; the owner raised those budgets and ceilings on 2026-12-05.

- **The zero value of a large fixed-size array is settled in the front end** (bug fix, part of
  #1860). A zero array with more than 65536 literals (`array<array<f32, 1000>, 1000>()`,
  `array<vec4<f32>, 65535>()`) was written out one element at a
  time, and every pass walked the whole list: 2.7 s for the first, 1.9 s for the second. Now the
  front end binds the element once and builds the list from references to it; an assignment to a
  place is a loop, and a module variable loses its initializer. The WGSL text of the first
  program falls from 12214 to 8210 characters and its compile time from 2655 ms to 34 ms.
  The GLSL text of none of the measured programs grows: one that had 12292 characters has 8288
  now. No bundle cell of `scripts/bundle-boundary.ts` changes. A list past 65535 elements outside
  storage is still refused with `TS8002` (`docs/gap-register.md` G-47). Only an entry function is settled: a
  helper, a class constructor and a method keep the written-out list, so their compile time and
  text are those of before.

- **A constant remainder in a function reads as it does at module scope** (bug fix, part of #1965;
  Rule 5.1, Rule 12.7). Before: `const K: i32 = 7 % 2` folded to 1 at module scope, and in a
  function body it was refused with `Type mismatch: cannot let/const K i32 and f32`. After: both
  scopes fold it to 1, in `compile()` and in the editor. `7 / 2` stays refused at both scopes, and
  `8 / 2` still folds to 4. The cause was that the declared-position check and `foldNumericLit` did not
  list `%`.

- **The program runtime's buffer pool keeps at most 64 MiB of free buffers** (bug fix, part of
  #1794). Past that, it destroys the buffers returned longest ago, and it destroys a buffer larger
  than that when it comes back. Before, sizes that changed at every call kept one buffer for each size
  until `destroy()`. The pool and the device's array pool now share one policy. The amount is an
  internal constant, not an option.

- **A submit gives the console staging buffers back only after it has read them** (bug fix, part of
  #1794). `rt.submit()` and a frame's `submit()` returned the buffers they took to the pool as soon as
  the queue was done, before the console read had mapped them, so the next frame could take and
  overwrite a staging buffer that was still to be read. They now return them once the read has
  settled, as an entry call of the call layer already did. The bundle
  `typeshade/runtime` grows from 179662 to 179770 gzip bytes (split initial 52217 to 52335, total
  181547 to 181628, measured by CI); its budgets take those numbers, under their ceilings
  (approved by the owner on 2026-12-01).

- **A GLSL prototype keeps the `inout` qualifier of its definition** (bug fix, PR #1776).
  A function reached by a back edge, and every helper when one body is raw, got a forward prototype
  without `inout`, so the prototype and the definition disagreed, which GLSL ES 3.00 refuses. The
  prototype now spells its parameters as the definition does. No program an author writes reached it.

- **A constant `for` step written as an `f32` on an integer counter is refused (Rule 12.6, Rule 7.1; follow-up of #1760).
  `i += f32(1)` on an `i32` counter, and a step that reads a typed `f32` constant, were retyped to the
  counter's type without a word. Both `compile()` and the editor now report `TS8003`, the sentence of an
  ordinary `+=` of the same two types. A number and a constant of no fixed type are unchanged.

- **A constant `for` step written with another integer type than its counter is refused (Rule 12.6, Rule 7.1; follow-up of #1755).
  `i += u32(1)` on an `i32` counter, and a step that reads a `u32` constant, were retyped to the
  counter's type without a word. Both `compile()` and the editor now report `TS8003`, the sentence of an
  ordinary `+=` of the same two types. A number, a constant of no fixed type and a step written with the
  counter's own type are unchanged.

- **A `for` step of another scalar type than its counter is refused (Rule 12.6, Rule 7.1; PR #1755).**
  A step that is not a constant (`i += s` with an `i32` counter and a `u32` step) reached the emit
  in both `compile()` and the editor, and Tint refused the WGSL. Both now report `TS8003`, the
  sentence an ordinary `+=` of the same two types gives. A constant step and a step of the counter's
  own type are unchanged.

- **The host view declares a private name as itself, and an instance holds the field under the
  key `"#n"` (change 0109, Amendment 2; Rule 8.21, surface §26 and §64; #971).** A class that
  pairs a private field with an accessor or a method of its name, `#n: u32` beside `get n(): u32`,
  is the ordinary pairing of §26, and `compile()` and the language service took it. The host view
  declared the field `private n: u32;` beside `get n(): u32;`, which `tsc` read as TS2300, so a host
  file that imported the module did not type-check. The generated class assigned the field as the
  own property `n` of the instance, and `new Counter()` threw a `TypeError` against the getter on
  the prototype; a setter there would have been called instead. The view now declares the field as
  itself, `#n: u32;`, with its comment, and a host cannot name it. An instance holds the field as
  its own property under the string key `"#n"`, so `c.n` reaches the accessor. Every conversion of
  a host value reads and writes that key: the parameter and the result of a helper, a constant, an
  element of a kernel function's array, a binding of an entry (the uniform of a WebGL2 pass
  program among them) and an element of a `Resident`. A plain object of the fields has no such
  key, and the call refuses it with a `TypeError` that names the key and says to build the value
  with `new`. A field written with the keyword (`private n`) is declared as before, and the
  emitted WGSL and GLSL do not change. TypeScript reads `#n` in a view for a `target` of ES2015 or
  later. The manifest is built from the IR alone (Rule 11.10) and still names the field `n`, so
  the program runtime packs a binding by that name; the record of change 0109 lists what that
  means for an instance as a binding value of the program runtime. The budgets of
  `scripts/bundle-budget.json` take the sizes measured with Bun 1.4.4 on this change merged with
  `ad2c3954` (gzip bytes, budget on `main` to new budget, under each ceiling of
  `scripts/bundle-ceiling.json`): `typeshade/runtime` 178879 to 179038, split initial 52095 to
  52237, split total 180857 to 181044; `typeshade/fuse` 123067 to 123212, split initial 17604 to
  17763, split total 123652 to 123962; `typeshade/algorithms` 71164 to 71246, split initial and
  total 70143 to 70266; `typeshade/random` 52741 to 52771, split initial and total 51835 to 51885.
- **An entry binds only what its emitted program reads** (#1337, a regression from #839). Since
  #839 the default emit specializes a call at module scope, so `shade(uv, false)` loses the
  branch that reads a texture. The manifest still listed that texture for the entry, from the
  authored calls, and the entry's WebGL2 draw failed with `its GLSL declares no sampler2D`.
  `packModule()` and the host face now list an entry's bindings from the module the WGSL writer
  emits. The CPU tier binds a zero value for a binding its program still reads and the entry no
  longer lists, so the entry runs there with exactly its listed bindings; an entry whose calls
  reach a texture stays off the CPU tier. At an emit `level` other than the default, the WebGL2
  draw skips a texture its GLSL never names.
  - For host authors: an entry's bindings, the `bindings` argument of its call and the typed
    manifest's binding types (change 0030) now follow the optimized program, as the owner decided
    on 2026-11-17 ("최적화 결과 기준"). A binding that only a dropped branch or an unused value
    read is no longer listed, and passing it is refused with "reaches no binding". The list can
    differ by emit `level`, and the specializer's module budget can change one entry's list when
    another entry is added.

  Measured bundle budgets move (`scripts/bundle-budget.json`, gzip bytes): `typeshade/runtime`
  171589 to 171630, split total 174063 to 174086; `typeshade/emit` 117466 to 117480;
  `typeshade/fuse` 115949 to 115991, split 17793 to 17794 and total 117013 to 117029;
  `typeshade/algorithms` 70969 to 71019, split 69889 to 69938; `typeshade/random` 52517 to
  52567, split 51570 to 51621: each carries the reach walk over the emitted module or the CPU
  tier's zero values.

- **An integer conversion that starts a `for` counter declares the counter's type** (Rule 7.5).
  A header name with no annotation is an `i32` (or a `u32` beside a `u32` bound) only when its
  value is written as an integer, and any other value gives it the value's type. `u32(x)`
  counted in `u32`, but `u32(3)` counted in `i32`: the fold made it a literal of its type
  (#1217), and the header read the literal as a written integer. A start `u32(…)` or `i32(…)`
  now gives the counter the conversion's type. An `f32(…)` start still counts in `i32`, as
  before: an `f32` counter needs `TS8007` to catch a step that rounds away (issue #1242; the
  owner's decision of 2026-11-11, "이 PR은 i32/u32만"). With `function h(a: u32): u32` and
  `function hi(a: i32): i32`:
  **Newly accepted:** a `u32(n)` counter where a `u32` is asked (`h(j)`, `j < vi` with a `u32`
  `vi`, `j < u32(8)`): `for (let j = u32(3); j < 8; j++) { a += f32(h(j)); }` was refused and
  gives 25.
  **Newly refused:** every place where the counter was used as an `i32`, each an `i32` loop
  before, is refused as it is for `u32(x)`: a unary minus of a `u32` (`a += f32(-j)` with a
  `u32(3)` start was -25), arithmetic or a comparison with an `i32` (`j < ii`, an index
  `xs[tv + j]`), a negative written number beside it (`j * -1`), a bitwise operator with an
  `i32` (`j & tv`), an `i32` argument (`hi(j)`) and an assignment to an `i32` (`let q: i32 = j`). A `u32(n)` counter that counts down to `j >= 0`
  leaves the range of `u32` (`TS8006`).
  **Values that change:** unsigned arithmetic that goes below zero now wraps:
  `for (let j = u32(2); j < 6; j++) { a += f32(j - 3); }` was 2 and is 4294967296 (the `f32` sum
  of 4294967295, 0, 1 and 2). `~j` is the `u32` complement:
  `for (let j = u32(3); j < 8; j++) { a += f32(~j); }` was -30 and is 21474836480.
  Write `i32(…)`, or no conversion, for an `i32` counter.

- **A struct that holds itself is refused instead of overflowing the stack** (Rules 12.4, 12.6
  and 12.7, #1204). A struct that holds itself, directly, through other structs, through an
  array with a size or without, or through an optional `T | undefined`, made `compile()`, the
  editor's diagnostics and hover, and `tshc check` throw `RangeError`. `array<R, 2>` and
  `R | undefined` compiled to WGSL that Tint refuses. Now one `TS8010` stands on the field that
  closes the cycle:
  `Field "R.r" makes "R" contain itself, through "R" -> "R". A struct has a fixed size, so it cannot hold itself: hold an index into an array of "R" instead, or remove the field.`
  A struct the program uses is checked, every class, and a struct its file exports
  though nothing uses it. Programs that compiled before and are now refused: an exported
  struct of that shape nothing uses, and a used one through `array<R, N>` or `R | undefined`.
  Within one file the struct declared first names the cycle, so `interface B { y: f32; a: A; }`
  then `export interface A { x: f32; b: B; }` is refused on `A.b`. Across files, each file cuts
  the cycles through its own structs on its own fields, as its own program does, and the editor
  and `tshc check` show those cuts in that file. One cut can break two cycles, so a file reports
  at least one cut and not always one for each cycle. `compile()` reports every cut of the file
  it starts from, and a cut of an imported file only where a cycle is left, in that file. No
  reader puts a cut on an import line. Within one file, the cut of a cycle reached through an
  earlier struct, and of overlapping cycles, can differ from this fix's first commit, `8b6d0751`.
  With `S0 { f2: S2 }`, `S1 { f2: S2 }` and `S2 { f1: S1 }`, the cycle is refused on `S2.f1`,
  as the struct declared first in it, `S1`, names it. Every set of cuts leaves no cycle. A
  program where every struct holds every other, 48 structs, takes about 2.2 s to compile.

- **A program's refusal of an imported declaration is shown in a file that reports it**
  (Rules 3.9 and 12.7, #1186). A refusal that only a use makes, about a declaration an imported
  file holds, was located in the imported file. That file's own program accepts the
  declaration, so the editor showed the refusal in no document, and `tshc check` passed a
  folder that `compile()` refused. An error now stands in the first file that reports it at
  the same place when compiled on its own: the file that holds what it is about, then each file
  that holds a use, then each file on the way of imports up to the file the compile starts
  from, which reports what reaches it. It stands on that file's use: the entry's parameter or result for a field of an imported struct with no
  location (`TS8010`) or of a type that cannot cross (`TS8003`, `TS8038`); the outermost call
  for the body of an imported generic function or of a function that takes a function; the
  first `Box<P>` for a method of an imported generic class; the type a binding writes for a
  field of an imported struct that no binding of its own file holds. A file that holds no use the
  front end records has it on its re-export of the entry, else on its import. The editor's diagnostic carries the place the
  error is about as related information. A program of one file, a warning, and a mistake of an
  imported file itself are reported where they were, once. When an imported file and the file
  the compile starts from both make one refused instance of a generic function, it is reported
  once, at the imported file's call, until that file is fixed. Not covered yet (#1212): a file
  that holds a struct and the fragment entry that takes it, and no vertex entry, reports the
  same sentence alone, so the error stays in that file.
  An interface or a type alias that a file exports (with `export`, or in an export list) is now
  checked in that file though nothing there uses it: two fields at one location, one
  `blend_src` of a pair, `interpolate` on a `builtin<…>`, `invariant` off `position` and a
  written location on a `bool` are reported at the declaration. Not checked this way: an
  interface that extends another, a declaration with a field that is no shader type, and a
  struct the file neither exports nor uses. The importing document no longer shows
  TypeScript's `never` error for a write of an imported `builtin<N>` field that the compiler
  refused.
- **The hover of an imported symbol reads the compiler's type, as a local one does** (Rule
  12.7). A field, a function, a module constant, a module variable, an override and a binding
  that another `"use typeshade"` file declares showed TypeScript's quick info in the importing
  file: `vec2` where the declaring file shows `vec2<f32>`, `(alias) const HALF: 0.5` for
  `const HALF: f32`, `number` for an instance of a generic function, a binding as its expanded
  structure with no resource line, and a function without its `@inout` and `@out` qualifiers.
  The editor now reads such a symbol in the linked program of the hovered file (Rule 3.9), so
  the type is the one the declaring file shows, with no `(alias)` or `import` line. The name is
  the one the hovered file writes: `bp` of `import { bump as bp }` reads
  `function bp(@inout v: f32): void`. Signature help of an imported function shows its
  qualifiers too. A struct reads by the name the hovered file imports it under, when it has
  exactly one, and by its declared name otherwise, so a name the linker generated
  (`lib_Light`, `lib_Stage_VsOut`) no longer shows as a struct's name in a hover, in the
  importing file's own symbols included. The arguments of an instance of a generic class keep
  the module's spelling. A call of an overloaded function reads its implementation, with its
  qualifiers. A
  function's qualifiers stay on their parameters when a parameter before them takes a
  function. A generic function or class with two instances in a program keeps TypeScript's
  quick info at each use, where the hover showed every use the first instance. An override reads the compiler's type
  in its own file too: `override<bool>` is `const flag: bool`, where it read `boolean`. A
  method, a getter, a static member and a member of a namespace or of an enum keep
  TypeScript's quick info across an import.
  `src/language-service/imported-symbol-hover.test.ts` reads both halves on the same files.

- **A scalar cast of a written number is a value of its type** (Rule 5.3). The front end folded
  an integer-typed expression of literals with ECMAScript doubles, so `f32(u32(7) / 2)` emitted
  `3.5`, `f32(i32(-7) / 2)` emitted `-3.5`, `f32(u32(7) - 8)` emitted `-1.0`,
  `f32(i32(2147483647) + 1)` emitted `2147483648.0` and `f32(u32(7) * u32(1000000000))` emitted
  `7000000000.0`, and `f32(-i32(-2147483648))` emitted `2147483648.0`, in WGSL, in GLSL ES 3.00
  and on the CPU oracle. `xs[u32(7) / 2]` and
  `vi + u32(7) / 2` failed in the backend (`TS8015`, `SD0017 u32 literal 3.5`). The fold now
  follows the target's integer rule, as the optimizer's constant folder does: `3`, `-3`,
  `4294967295`, `-2147483648`, `2705032704`, `-2147483648`, `xs[3]` and `vi + 3u`. A written number keeps its
  ECMAScript value (`7 / 2` is `3.5`). No example, journey or golden changes.

- **A module constant with an expression rounds as a function does, in `'f32'` precision**
  (Rule 11.7). `const X: f32 = 100.7; const S: f32 = sin(X);` gave `S` the value of `sin` on the
  unrounded 100.7, rounded, on the CPU oracle and the CPU tier in `'f32'` precision, while
  `sin(X)` in a function read `X` as the `f32` it is, as a GPU does. The two differed in the
  fifth digit for this `X`. The `'f32'` precision pass rewrote function bodies only; it now
  rewrites a module constant's expression too. The emitted WGSL and GLSL do not change, and
  `'f64'` precision does not change.

- **A function an author names `__fround` is called on the CPU** (Rule 9.5). The `'f32'`
  precision pass read the name alone and took a call of such a function for its own rounding
  step, so `__fround(x)` gave `x` rounded on the CPU oracle and the CPU tier, while the emitted
  WGSL and GLSL called the author's function. The pass now reads the declaration, as the CPU
  engines do. A function named like another CPU-only id (`__f64Hi`, `__f64Lo`,
  `__f64FromWords`, `__f64ToI32`) was already called.

- **An argument on `@vertex` or `@fragment` is refused, not dropped** (Rules 8.1 and 6.7, change
  0130). `@fragment({ diagnostic: ["off", "derivative_uniformity"] })` and `@vertex(1)` compiled
  with no diagnostic in `compile()` and in the editor, and the argument was read by nothing. An author whom the
  refusal of a stage call told to delete an option, and who moved the option onto the attribute,
  got no word. Each is now one `TS8028`, an error, on the attribute, in both halves:
  `"@fragment" takes no argument: write "@fragment" and delete "({ diagnostic: ["off", "derivative_uniformity"] })" (Rule 8.1).`
  A type argument on a stage attribute or on `@workgroup_size`, `@compute<f32>([8])`, is refused
  with the sentence `@vertex<f32>` already had. The function is still read as the entry, so
  nothing else is said about it. `@vertex`, `@fragment`, `@compute`, `@compute()`,
  `@compute([8])` and `@workgroup_size([128])` compile as before, with the same emit. No official
  release accepted the refused forms (OD-6).

- **A flat value comes from the first vertex on WebGL2, as on WebGPU** (Rules 1.6 and 11.5; the
  open item of change 0120, M3). The WebGL2 backend of the render hardware interface
  (`src/rhi/webgl2.ts`) took a `flat` interstage value from the last vertex of a primitive, as
  GLSL ES 3.00 does. WebGPU and the CPU backend take it from the first, so one program gave other
  pixels on WebGL2 where the vertices of a primitive carry different values. A pipeline whose
  vertex program declares a `flat` output now takes the first vertex. With
  `WEBGL_provoking_vertex` the pass sets the first-vertex convention at its first such draw and
  gives the host's convention back at its end. Without the extension a `triangle-list` or a
  `triangle-strip` draws through an element buffer of the backend's own that names each
  triangle's first vertex last (`firstVertexLast`): the same triangles, wound the same way. A
  `line-list` or `line-strip` pipeline with a flat value is refused there with a `TypeError` that
  names `WEBGL_provoking_vertex`, since a line turned round covers other pixels at its ends. A
  pipeline with no flat value, and a `point-list`, draw as before. The conformance suite's flat
  case now runs on WebGL2, and two cases join it: an indexed list whose triangles share
  vertices, and a triangle strip. The compile gate's Chromium (SwiftShader) has no
  `WEBGL_provoking_vertex`, so the gate holds the element-buffer way and says so in its output;
  `src/rhi/webgl2.test.ts` holds both ways on a fake context. The caps of `typeshade/runtime` in
  `scripts/bundle-budget.json` take the measured gzip sizes: the single file 163,157 to 164,037
  (+880) and the split total 165,360 to 166,221 (+861). The split initial cap, the floors and
  the other subpaths do not change.

- **A call that repeats its shapes makes no bind group, whatever the pool holds** (#1133). The
  program runtime's buffer pool gave its buffers back first in, first out. When the pool held
  more buffers of a shape than a call took, each repeat took a set turned round from the last,
  and the bind group cache made a new group for each set. On the CPU tier a scale entry made 3
  bind groups in 4 repeats after an entry of four storage arrays. The pool now gives back last
  in, first out, with the first buffer a frame took on top, so a repeat takes the same buffers.
  The split caps of `typeshade/runtime` in `scripts/bundle-budget.json` take the measured gzip
  sizes: initial 41,557 to 41,562 (+5) and total 161,753 to 161,758 (+5). The single-file cap,
  the floors and the other subpaths do not change.

- **Conservative uniformity for helper conditions** (#180, #1088). Restored the previous
  `unknown` floor for every user call. The single-return helper proof could accept a barrier
  after a reference write or compound assignment left the caller's value or control-flow facts
  stale. The proof is deferred until those origins are sound; `edge(k)` again keeps its prior
  conservative refusal. Existing inline reference, capture and compound-assignment limitations
  remain open in #1088.

- **Vite imports after the runtime is ready.** The plugin pre-bundles `typeshade/fuse`
  with the runtime and generated op library. A later shader-host import no longer starts
  dependency optimization that reloads the page or returns HTTP 504 for its previous chunks.

- **Bun host typings diagnostics in shaders** (#321 names#15). An unknown Bun value, function,
  constructor or type now keeps the compiler's one refusal instead of also suggesting host
  type packages. Only matching names in the same document are merged; independent errors remain.

- **Inherited abstract constructors** (#321, names#19). A derived `super(...)` now reaches a
  constructor inherited through an abstract intermediate class. Defaults, required arguments
  and field-initializer order follow the same path as concrete inheritance.

- **Failed Resident inputs reach dependent outputs** (change 0129, #998). Generated kernel,
  compute and fragment calls reject failed content inputs with the same error at their queue
  position. Independent work continues; successful write-only calls recover destinations,
  including partial and zero-trip work. Fuse keeps one failure boundary and admits an earlier
  recovery before a later reader. Rejected draws preserve their image. Public metadata and
  shaders remain unchanged; manually encoded runtime Frames retain their separate contract.
  Paired gzip measurements against `4c7da1a9`: runtime 154,059 → 154,203 bytes
  (split initial 39,148 → 39,144; aggregate 156,022 → 156,144), fuse 114,318 → 114,475
  (initial 15,892 → 15,903; aggregate 114,834 → 114,987), algorithms 51,757 → 52,189,
  and random 33,446 → 33,557. Emit remains 118,605 bytes. Budgets cover the measured private
  facts and admission code; compiler imports, dynamic-code checks and floors remain unchanged.
  After integrating main `f5f541d9` (scratch metrics), paired Bun 1.4.4 gzip measurements are:
  runtime 154,240 → 154,373 bytes (initial 39,339 → 39,329; aggregate 156,276 → 156,382),
  fuse 114,448 → 114,596 (initial 15,992 → 16,001; aggregate 114,985 → 115,128).
  Emit, algorithms and random keep the measurements above. Only exceeded caps change; floors stay unchanged.

- **Class field initializer range diagnostics** (#321 types#12). An integer-written value
  outside its declared `i32` or `u32` range now uses the existing range sentence and points
  to the offending expression. Other mismatches use assignment diagnostics with cast remedies.
  Compiler and editor agree; accepted initializers and emitted programs keep their meaning.

- **Generic call diagnostic merging** (#321, classes#14). A wrong type-argument count now
  keeps the compiler's single diagnostic in the editor and `tshc check`. Independent
  TypeScript errors and value-argument count errors retain their diagnostics.

- **Local call diagnostic names** (#321, classes#14). A refused call names its written
  identifier instead of the lifted function name, including locals inside methods,
  namespaces and generic functions. Diagnostic codes and source spans are unchanged.

- **Class-field deprecation warnings** (#321, misc#8). Unannotated instance and static fields
  that take the `f32` default now report the opt-in `TS8053` warning. Refused initializers add
  no warning, and remedies preserve private names and optional fields. Types and emitted code
  are unchanged.

- **Bare uniforms on WebGL2** (#452, change 0127). Scalars, vectors and supported matrices
  now use private std140 blocks while keeping their host values and layouts. Both draw paths
  allocate the linked block size without changing packed bytes. Two-row matrices remain refused.
  Paired Bun 1.4.4 measurements against main `89a05342` change runtime from 153,258 to
  153,596 gzip bytes (split total 155,231 to 155,528), emit from 117,931 to 118,605
  (one asset, also its split initial/total), and fuse from 114,008 to 114,160
  (split total 114,512 to 114,667). Runtime/fuse initial downloads, algorithms and random
  are unchanged. Only the exceeded caps move to those measurements; floors and the
  compiler/CSP boundary checks remain in force.

- **Output-pane backend diagnostics** (#321, misc#5). GLSL shortfalls now use the compiler's
  warning text for render modules and stay quiet without a render entry. WGSL failures remain
  errors on every output target. A render+compute module's GLSL uses the compiler's render
  selection. Output requests leave cached document diagnostics unchanged.

- **Module-variable editor diagnostics** (#321, control#18). A retired `perInvocation` type,
  a `workgroup` variable declared `const`, or a `workgroup` type with no argument now shows
  the compiler's existing TS8033 once. Independent type and name errors remain visible.

- **Integer-literal deprecation warnings** (#321, misc#6 and misc#7). Counted-loop initializers
  that already take an integer type no longer claim to be `f32`. Hexadecimal, octal and binary
  literals suggest an `f32` annotation instead of an invalid decimal-point suffix.
  Compiler and editor checks keep the same spans, and the option changes no emitted code.

- **Array lengths in WebGL2 kernels** (#689). Eligible kernel loops read array parameter
  `.length` using checked element counts, including subviews and flat vector arrays. This
  restores WebGL2 execution for `inclusiveScan`, `exclusiveScan` and `compact`. An array read
  only for its length needs no element upload.
  Paired Bun 1.4.4 gzip measurements change runtime from 153,254 to 153,258 bytes
  (split total 155,226 to 155,231), fuse from 114,002 to 114,008 (split total 114,510
  to 114,512), algorithms from 51,458 to 51,757 and random from 33,441 to 33,446.
  Algorithms and random have one split asset each. Floors, initial runtime/fuse caps and
  emitter budgets remain unchanged. The algorithms increase includes the three restored
  GLSL artifacts.

- **Refused base constructor diagnostics** (#321, names#19). `super()` no longer adds an
  unknown generated-function diagnostic after the base constructor's signature was refused.
  The original declaration diagnostic and independent call or body errors remain.

- **Class-member diagnostic contracts** (#321, classes#24). A decorated constructor parameter
  property keeps its `TS8035` field-declaration message without a second `TS8028` at the same
  decorator. Ordinary parameters still report invalid decorators. Three existing class-member
  messages now have exact compiler and editor tests.

- **Misplaced loop-control diagnostics** (#321, control#21 and control#28). The editor reports
  the compiler's existing `TS8009` once for a `break` or `continue` without a target in its
  function. Matching TypeScript diagnostics are merged only at the same statement; unrelated
  errors and the existing top-level refusals remain. Both refusal texts now have exact code
  and message tests.

- **GLSL sampler conflicts** (#448). GLSL emission refuses a texture sampled with different
  samplers, including across selected vertex and fragment entries; WGSL stays available.
  WebGL2 pipeline creation rejects the same conflict before compiling a GL program.
  A load-only stage preserves the other stage's sampler, and depth comparisons retain
  their comparison sampler in render metadata. Bind the texture through two declarations
  to use two sampler states on WebGL2.
  Paired Bun 1.4.4 measurements raise the runtime gzip budget from 153,152 to 153,254 bytes
  and its split total from 155,126 to 155,226; initial download falls from 38,637 to 38,635.
  The emitter's single and split gzip size rises from 117,598 to 117,931 bytes.
  Floors and the other three subpath budgets stay unchanged.

- **Scratch buffer reuse** (#992, pool portion). A device-owned fuse plan now returns its
  scratch buffers to the owner's bounded pool. A later plan reuses compatible storage and
  clears it before the first dispatch. Expired scratch handles stay unusable, failed plans
  release their leases, and disposal frees the pooled buffers. `FuseReport` is unchanged.
  A zeroed ordinary array that reuses scratch storage gets a new buffer when its first
  binding needs different padding, including scalar storage first bound as `vec3` values.
  Later bindings keep that buffer, its pending clear and earlier writes until submission.
  Mixed-layout interpretation retains the existing first-binding behavior.
  Paired Bun 1.4.4 gzip measurements against `1492dbda` change runtime from 153,596 to
  154,059 bytes (split initial 38,637 to 39,148; total 155,528 to 156,022), and fuse from
  114,160 to 114,318 (split initial 15,724 to 15,892; total 114,667 to 114,834).
  Only exceeded caps change; floors, emitter, algorithms and random budgets remain unchanged.

- **Entry IO name diagnostics** (#321, misc#10). An unknown builtin or IO attribute name
  no longer produces missing-attribute and missing-position follow-ups. The editor keeps the
  compiler's unknown-builtin sentence at the written name. Independent field and option errors
  remain visible.

- **Malformed IO attribute arguments** (#321 misc#16). `builtin` and `location` now reject
  missing, extra, or wrongly shaped arguments in the compiler and editor. Location literals
  must be non-negative integers. A malformed field attribute no longer causes missing-IO or
  missing-position follow-up errors; independent option errors remain visible.

- **Array min/max element types** (#321, types#19). Arrays of structs, matrices, arrays or
  booleans now receive one `TS8003` diagnostic in the compiler and editor, including arrays
  with one element. Numeric scalar and vector lowering remains unchanged.

- **Compute-only operations through helpers** (#321, control#14 and control#15). Vertex and
  fragment entries now refuse workgroup memory and barriers reached through helpers or
  accessors, including direct workgroup writes. Existing diagnostic text is preserved.
  A use in another shader file is reported at the excluded entry so the editor shows it.

- **Nested atomic module variables** (#321, control#16). A private module variable containing
  an atomic through structs or arrays now receives the existing `TS8033` diagnostic in the
  compiler and editor. Workgroup and storage declarations remain accepted. The workgroup
  initializer remedy no longer suggests moving an atomic-containing value to private memory.

- **Integer constant index bounds** (#321, control#9). Module, local, namespace and static
  integer constants now receive the existing `TS8016` diagnostic when their proven index is
  outside a fixed array, vector or matrix. Float-derived and runtime values remain outside
  this conservative proof; the compiler and editor report the same authored access span.

- **Builtin field type errors are reported once** (#321, types#10). The compiler and editor
  report the error at the field declaration, even when several entries use its struct.
  Entry-specific stage checks and direct parameter type checks remain in place.

- **Inherited static reads keep their written class names (#987).** `TS8070` and fusion reports
  distinguish `Base.OFFSET` from `Derived.OFFSET`, including imported aliases. Both names still
  read the same field; shader text and shared storage stay unchanged.

- **Switch validation** (#321, control#10 and control#11). A case outside its `i32` or `u32`
  selector's range now reports `TS8017` before emitting invalid WGSL. A second `default` reports
  `TS8017` instead of replacing the first body. The compiler and editor show the same refusal once.

- **Integer `min` and `max` scatters run on WebGPU (#761).** The proof treated the target read
  in `best[k] = min(best[k], value)` as an independent read across iterations and kept the loop
  on the CPU. It now recognizes that read as part of the atomic combine, in either operand
  order. Reads used to compute the key, other operands and separate reads still undergo the
  existing independence checks. The signed and unsigned forms keep the caller's initial values.

- **WebGL2 compute writes emulated-double storage values** (#1021). Scalar doubles retain
  their hi/lo words, and vectors retain their separate hi/lo planes, including vec3 padding.
  Writes split at log boundaries and subsequent loads preserve the low words. The load-time
  emitter grows from 117,301 to 117,598 gzip bytes (+297) with Bun 1.4.4; its single-file and
  split initial/total budgets record those measurements. Other budgets and floors are unchanged.

- A local function that takes a function argument no longer reports a captured variable as undeclared when its initializer was already refused (#967). Compiler and editor retain the original error and still diagnose calls before a captured declaration.

- A mutable static field remains readable beside a parameter with its flattened name (#1009). The module variable has a distinct internal name, while authored parameter names stay intact across CPU execution, optimization and WGSL/GLSL emission.

- Calls through refused function-value aliases no longer add an unknown-function error. Array-length generics are refused once at their declaration with a usable alternative, and ECMAScript number predicates name valid f32 bit tests instead of suggesting the enclosing helper. Compiler and editor agree (#794).

- A missing field in an abstract class's inherited body is reported once with the affected class names (#975). Compiler and editor keep different source positions and different remedies separate.

- Generated CPU functions reuse a fixed-width buffer for their `inout` return values instead of allocating an array on each call (#961). Nested calls and interpreter fallbacks retain their existing results.

- A call of a declared method on an abstract receiver now explains that the class has no instance and names the concrete-class remedy, instead of claiming the method does not exist. Compiler and editor retain TS8035 (#1008).

- Resolve a namespace class's short base name in its enclosing namespaces before the file scope. Sibling and enclosing bases now contribute their inherited fields and methods (#976).

- **The call checks a read under a guard on the counter over the iterations the guard keeps (#997).**
  A kernel function's call checks each array a loop reads at `a*i + c` against its length before it
  dispatches (#655). It took the whole range of the counter for the range of the read. A loop that
  reads `xs` only under `if (i < 4)`, over `i < 8`, was refused for a `xs` of 4 elements with
  `padTo(): parameter "xs" holds 4 elements, and loop 1 reads it at indices 0 to 7.`, though no
  iteration reads past the end, and `compile()` and the editor said nothing. The proof now notes the
  comparisons of the counter with a loop-invariant bound that a read stands under: `i < 4`, `4 > i`,
  `i <= n`, `i < xs.length`, a conjunction of such, a guard inside a guard, and the `else` of one
  comparison. The plan carries each bound as a function of the host (`padTo__guard0_0`), and the
  call checks the read over the iterations where every comparison holds. A read under no guard keeps
  the whole range, and so does one under a test of anything but the counter against a bound
  (`i % 2 == 0`, an or). A guard that keeps the read outside the array is refused as before:
  `i < 6` over 4 elements, with the same sentence. A bound that reads an element of an array has no
  value before the loop runs, and is left out. A read in an arm of `?:` is not narrowed.

- **`resident()`, `write()` and `device.array()` refuse a value they cannot copy, and name the place
  (#1002).** A handle holds a copy of the host value it is given, made level by level (`copyOf` in
  `src/core/resident.ts`). A level that no prototype and no own property can make again got a copy
  with no word. A nested `Date` or `ArrayBuffer` came back as an object without its slots. A
  `DataView` threw from inside the copy. A value that held itself overflowed the stack. An own
  `"__proto__"` key, as `JSON.parse` makes one, set the prototype of the copy. Each is now a
  `TypeError` that names the place and the kind:
  `resident(): takes a host value, and particles[2].born is a Date, which no binding holds.` A
  `write()` says `write()` first. A cycle says what it refers back to, as in
  `me refers back to the value, a cycle`. The refusal covers every built-in that keeps its data in
  internal slots, a `RegExp`, an `Error`, a `Promise`, a `WeakMap` and a boxed number among them. A
  refused `write()` leaves the handle with what it held. An own `"__proto__"` key is copied as the
  data property it is, and the copy keeps its prototype. A value that two places hold is no cycle,
  and each place copies it. The copy of a plain value is not slower: the first walk keeps no place,
  and a second walk that does runs only where a level is refused or the value is deeper than 100
  levels. Surface §65 names no list of host values, only Rule 8.21, which none of these values
  meets, so it needs no sentence.

- **A parameter or a local named like a function its function calls is respelled in the emitted
  text (#1010).** The module emits `Voice.shift(3)` as the call `Voice_shift(3u)`, a namespace's
  `Ns.f` as `Ns_f`, the instance `pick<u32>` as `pick_u32`, a local function `bump` of `g` as
  `g_bump` and the copy of `apply` made for `inc` as `apply_inc`. A parameter or a local may have
  that name (Rule 3.2, change 0039), and `compile()` and the language service accepted the program.
  WGSL and GLSL print a call by the bare name of its function, so in
  `function g(Voice_shift: u32): u32 { return Voice.shift(3) + Voice_shift; }` the text called the
  parameter. Tint said `cannot use parameter 'Voice_shift' as call target`, and WebGL2 said
  `'Voice_shift' : function name expected`. A local that the optimizer cannot fold, and the
  parameter of an entry, were refused the same way. `sanitizeVariableNames` respells a helper's
  parameter or local that hides a builtin its function calls (Proposal 0070, D-C10-1) or a constant
  it reads (#999). It now respells one that hides a function its function calls, and only there:

  ```text
  fn Voice_shift(k: u32) -> u32 { … }
  fn g(Voice_shift_: u32) -> u32 { return (Voice_shift(3u) + Voice_shift_); }
  ```

  The parameter of an entry is the spelling plan's, not the pass's. It takes a fresh spelling when
  a helper function has its name, whether the entry calls the function or not: in GLSL the
  parameter is a global `in`, and WebGL2 said `'Voice_shift' : redefinition` where a helper, not
  the entry, made the call. The oracle, the CPU codegen and the debugger keep the authored names.
  The kernel function of the issue needed nothing: its scalar parameter is a field of the uniform of
  the call (`f_args.Voice_shift`), and it compiled before.

  The respelling adds code to the writers, so three caps of `scripts/bundle-budget.json` take the
  measured gzip sizes, single file: `typeshade/runtime` 150,666 to 150,700 (+34),
  `typeshade/emit` 116,857 to 116,947 (+90) and `typeshade/fuse` 111,631 to 111,679 (+48). The
  split totals of the runtime and fuse move from 152,539 to 152,556 and from 112,066 to 112,106,
  and the emit's initial chunk and total from 116,857 to 116,947. The initial chunks of the runtime
  and fuse hold (36,511 and 13,826; measured 36,508 and 13,824). Bun 1.4.4 measured them, as
  `.bun-version` pins it. These are bundle-size measurements, not GPU performance measurements.

- **A function a namespace declares as a constant is worded as the author wrote it (#1004).**
  `namespace Ns { export const bump = (x: u32): u32 => x + 1; }` is a function of the module under
  the namespace's name, `Ns_bump`, as its `function` declaration is. The `TS8070` sentence still
  named it `Ns_bump`, and `describeRead` printed `t[Ns_bump(i)]`, because the registry of the names a
  message uses (`namespaces.ts`) had a row for the `function` declaration (#908), the instance and
  the copy (#955, #972) and a local function (#987), and none for this one. The registry now
  records the constant when the namespace's members are lowered, so the sentence says `Ns.bump`,
  the same constant in a nested namespace `A.B.bump`, and the copy of one that takes a function
  `Ns.apply` for `Ns_apply_inc`. A function expression held by the constant reads the same. The
  reason of a `fuse` report, which is `describeRead`'s text, says it too. A function of the top
  level declared as a constant is emitted as written and keeps its name. `compile()` and the
  language service said the same before and say the same now.

- **An `f64` local kept across a barrier runs on WebGL2 (#970).** The pass program of change 0054
  keeps each local of a split entry in its record between passes, in 32-bit words, and refused
  every scalar but `u32`, `i32`, `f32` and `bool`:
  `fftSmallDouble(): no tier it may use can run it (webgl2: a f64 cannot be kept in state)`. An
  emulated double is now kept as the two `f32` words the GPU holds it as, `hi` and `lo`, and a
  `vecN<f64>` as a pair for each lane; the next pass reads back their sum, which is the same pair.
  A matrix of doubles is still refused, now with its own reason
  (`a mat2x2<f64> cannot be kept in state`), since the emulation reads no column of one. The
  compile gate's compute case `across` keeps an `f64` and a `vec2f64` across a barrier: both WebGL2
  tiers must run it, with the `_fp64` guard bound as #966 binds it, and match WebGPU.

- **A static field, an enum member or a namespace constant read in an entry whose parameter has the
  name the module emits for it is read as the constant (#1009).** `Voice.OFFSET` is emitted as the
  constant `Voice_OFFSET`, and `fragment(function fs(Voice_OFFSET: location<0, f32>) { … })` may name
  a parameter so. Since #999 a helper's parameter is respelled in that case, but an entry's was not,
  and the read drew `TS8022 "Voice" has no static field "OFFSET"` in `compile()` and in the editor,
  for `E.A` beside a parameter `E_A` and `Ns.K` beside `Ns_K` as well. The spelling plan
  (`planSpellings`) now gives the constant a fresh spelling, `Voice_OFFSET_`, where an entry, or a
  function it calls, reads it under the name of one of the entry's parameters. The parameter keeps
  its name, which the host sees. WGSL would print the parameter for the constant, and GLSL ES 3.00
  would declare the entry's input and the constant under one name. A static field the file writes, a
  module variable, read beside a parameter of that name stays refused, in a function and in an
  entry, as in #999: the IR holds a name once in a function, and the oracle, the code generator and
  the debugger read the parameter for the variable.

- **The CPU tier generates the reverse-mode derivative of a function with a loop, and no longer gives
  it to the interpreter (#1017).** `grad(m, 'f', ['k'], { mode: 'reverse' })` writes each loop of the
  derivative over a counter it declares ahead of the loop, so the first statement of the loop is an
  assignment. `emitForInit` in `src/core/cpu-codegen.ts` took a `let` or a `var` there and nothing
  else, so `generateModuleJs(...).fallbacks` named the derivative (`["f_vjp"]`) and
  `compileModuleJs` ran it on the interpreter. The call of a loss with a 1024-trip frame loop took
  7.39 ms against 0.298 ms once generated, with the same bits (Bun 1.4.4); the host face's CPU
  tier, which runs through `compileModuleJs`, inherited the fallback. `emitForInit` now takes an
  assignment and a compound assignment as the first statement of a loop, the two forms beside a
  declaration that the shared walk's `forHeader` writes on WGSL and GLSL ES 3.00 and that the
  interpreter runs, and `emitForUpdate` shares the code that writes them. Reverse mode keeps its
  assignment: its count sweep reads the counter after the loop, and a declaration in the header ends
  with the loop. A loop whose first statement is a call, which `forHeader` refuses on both targets,
  still falls back.

- **`tshc check`, `tshc sync` and `tshc migrate` leave out the paths a `.gitignore` excludes when they
  search a directory (#1001).** The search skipped `node_modules`, `dist` and `.git` and nothing
  else, and it followed a symbolic link to a directory. A link to a checkout of another project, put
  under the ignored `.cache/` of a project, made the checkout's `*.shade.ts` files the project's:
  `tshc sync --check` listed each one as `missing; run tshc sync`, and `tshc sync` wrote a host view
  into the checkout through the link. The search now reads the `.gitignore` files as Git reads them,
  from the root of the repository (the nearest directory with a `.git`) down to each directory it
  enters, and leaves out an entry they ignore, a directory with everything inside it. A
  `.gitignore` in a directory below the one the search starts in applies from there, and a `!`
  includes again what an earlier line ignored. A path named on the command line is searched even
  when a `.gitignore` excludes it. The reader is `src/cli/ignore.ts`, and a test puts the pattern
  forms it reads to `git check-ignore`. `.git/info/exclude` and the global ignore file are not read.

  A symbolic link to a directory that no `.gitignore` excludes is still followed: a project may link
  a shared directory of shaders into its tree, and the link is its own source. `tshc --help` and the
  README say what the search skips.

- **A function handed over that reads a local whose declaration was refused says nothing more
  (#967).** `const TAU_DOUBLE: f64 = 6.283185307179586;` is refused with `TS8003`, as a module
  constant of the emulated double is not here yet. A local initialized from it,
  `const step = TAU_DOUBLE / 8.;`, holds no value, and an arrow function handed to a call that read
  `step` drew `TS8022` as well: "The function written here reads "step", which is not declared yet
  where it runs", although `step` is declared above the call. The same held for every refusal such
  a local reads, and for an arrow function handed to an array's method or to `zip`, or one that
  calls a local function that reads the local. Such a function is now not lifted, and the refusal
  is the one diagnostic, in `compile()` and in the editor (Rule 12.4). A variable declared below
  the call still draws `TS8022`, since it is not declared yet where the function runs.

- **`scripts/downstream-impact.ts` reads a compiler checkout that lies outside the repository it
  runs in (#1000).** TypeNN, TypeCV and TypeAudio install the compiler from a source tarball, so
  they have no checkout of it in their tree. The script took the checkout only as `--submodule`, a
  path inside the repository, and used that path as the exclude pathspec of its own `git diff`. A
  checkout beside the repository, `--submodule ../typeshade-pinref`, died there:
  `fatal: :!../typeshade-pinref: '../typeshade-pinref' is outside repository`. The checkout is now
  named with `--compiler <path>`, at any path, absolute or relative to the repository, and
  `--submodule <path>` stays for a git submodule inside it. A `--submodule` path outside the
  repository works as well. The script reads `changes/`, the API surface and the two commits in
  that checkout. It adds the exclude pathspec, and leaves the checkout out of the files it scans,
  only when the checkout lies inside the repository. A link inside the repository to a checkout
  outside it counts as outside.

  A checkout outside the repository has no gitlink on `--base`, so `--old <sha>` is needed there,
  and the script says so instead of failing in `git`. It also refuses a checkout named twice and a
  checkout that is not there. `--help` prints the options. `AGENTS.md` (Docs follow the code) says
  which form each kind of pin uses. The run of the site, the editor and Radiance reads what it read.

- **An entry that emulates `f64` runs on WebGL2, and a draw WebGL2 refuses rejects the call
  (#966).** The pass program of such an entry declares the `_fp64` guard,
  `uniform highp sampler2D _fp64;`, and the executor of change 0054 bound nothing to it. Its
  sampler read unit 0, where a memory root's `usampler2DArray` is, so WebGL2 refused every draw
  with `GL_INVALID_OPERATION` ("Two textures of different types use the same sampler location").
  A refused draw writes no record, so the pass loop ran the same pass again for ever, and the
  call's promise never settled. The executor now binds a 1 × 1 texture of 1.0 to the guard, on a
  unit of its own, as a full-screen draw on WebGL2 binds it. After each group of draws it reads
  the context's error, and a draw that WebGL2 refused rejects the call with an `Error` that names
  the entry, the program and the error:

  ```text
  typeshade/webgl2: twiddle's pass program did not draw: WebGL2 reported INVALID_OPERATION (0x502)
  ```

  The program runtime's WebGL2 tier refused the same entry when its dispatch was recorded
  (`binding "_fp64" (texture_2d<f32>) is not given.`): the manifest lists the guard among the
  entry's bindings, and the host never passes it. That tier now leaves the guard to the executor,
  as its WebGPU tier binds a guard of its own. The compile gate's compute cases gain `twiddle` and
  `butterfly`, which compute a twiddle in the emulated double, the second across a barrier: both
  WebGL2 tiers must run them and match WebGPU, and the CPU tier runs `twiddle` as well.

- **A read of a static field in a function that has a parameter or a local named like the field's
  emitted name draws no `TS8022` (#999).** The module emits `Voice.OFFSET` as the constant
  `Voice_OFFSET`, and a parameter may have that name (Rule 3.2, change 0039). The read
  `f32(Voice.OFFSET)` in `function f(out: array<f32>, t: array<f32>, Voice_OFFSET: u32)` was refused
  with `TS8022 "Voice" has no static field "OFFSET".` The class declares the field. A local of that
  name, an enum member read as `E.A` beside a parameter `E_A`, and a namespace constant read as
  `Ns.K` beside a parameter `Ns_K` were refused the same way. `compile()` and the language service
  said the same. The lookup asked the scope for the emitted name, and the scope answers with the
  nearest declaration, which is the parameter. It now asks the module's values for it, so the read
  is the field, and the program is legal in both halves.

  The IR tells the parameter from the field (`param`, `constref`), but WGSL and GLSL print both as
  the bare name, so a helper that reads the field would have read its parameter. The writers now
  respell a helper's parameter, or a local, that has the name of a module constant its function
  reads, as they do for a builtin its function calls (Proposal 0070, D-C10-1):

  ```text
  fn g(Voice_OFFSET_: u32) -> f32 { return (f32(Voice_OFFSET_) + f32(Voice_OFFSET)); }
  ```

  A kernel function needs no respelling, since its entry reads a scalar parameter as a field of the
  call's uniform. The oracle and the debugger keep the authored names. A function that does not
  read the constant keeps its parameter's name, and a module with no such parameter emits the text
  it did.

  Two reads stay refused, as they were: a static field the file writes, which is a module variable
  read as a `varref` that the late rename takes for a parameter's own, and a static field read in
  an entry, whose parameters the spelling plan owns.

  The respelling adds code to the writers, so three caps of `scripts/bundle-budget.json` take the
  measured gzip sizes, single file: `typeshade/runtime` 150,167 to 150,306 (+139),
  `typeshade/emit` 116,731 to 116,857 (+126) and `typeshade/fuse` 111,508 to 111,631 (+123). The
  split totals of the runtime and fuse move from 152,077 to 152,198 and from 111,959 to 112,066,
  and their initial chunks from 36,508 to 36,511 and from 13,825 to 13,826. Bun 1.4.4 measured
  them, as `.bun-version` pins it. These are bundle-size measurements, not GPU performance
  measurements.

- **The host view gives the instance members of an abstract class that no exported class extends the
  reason of an abstract class (#989).** An exported `abstract` class with no class below it that a
  host can build has its methods, accessors and function fields lowered for no class, since a member
  is lowered for the classes that extend its class. The view declared each of them `never` with the
  reason of every member that was not lowered, `it was not lowered to one function of the module`.
  #974 gave the static builder of such a class its own sentence, and these members stayed on the
  generic one. The reason is now:

  ```text
  "Oscillator" is abstract, so there is no instance of it on which "tick" could run. No exported class that a host can build extends it. Add an exported class that extends it.
  ```

  It names the class by the name a host imports, and it holds when only abstract classes extend the
  class, or only a generic class that the module never builds. The editor's hover over the member in
  a host program shows it. The generated module declared none of an abstract class's instance members, so
  no member threw it. It now declares each member that the view declares `never` on the abstract
  class, and a call throws the `TypeError` with the reason. An abstract class that extends another
  declares the members again, with its own name in the sentence. A member that a class below runs is
  unchanged: it keeps the types of the functions lowered for that class.

- **A local function and its copy, a namespace constant and an enum member are worded as the author
  wrote them (#987).** After #979 a `TS8070` sentence still named a local function, and the copy of a
  local function that takes a function, as the module emits them (`count_bump`, `count_apply_inc`),
  and the reason of a fusion report printed a namespace constant, an enum member and a call of a
  local function the same way (`Ns_K`, `Mode_B`, `count_bump(i)`). They are now `bump`, `apply`,
  `Ns.K`, `Mode.B` and `bump(i)`. A local function is called by the name it is declared with, and
  TypeScript has no spelling like `count.bump`, so the sentence names it so; a copy is named as the
  local function it is made from, as the copy of a function of the top level is (#972).

- **A parameter named like the name the module emits a static field or a function under is worded as
  the parameter (#988).** The name table of a kernel function was one map keyed by IR name. A
  parameter keeps the name its signature gives it and may share it with a value of the module (Rule
  3.2), so the parameter `Voice_OFFSET` beside `class Voice { static OFFSET: u32 = 1; }` was worded
  as the field: the fusion report said that `gather` reads `t[i + Voice.OFFSET]`, and a `TS8070`
  sentence named an array parameter `Voice_OFFSET` as `Voice.OFFSET`. The same held for a parameter
  named like a static field the file writes (`Voice_count`) or like a class's function
  (`Voice_shift`), and for a local named like a function. The table is now three: the locals and
  the parameters, the static fields, and the functions. A parameter reads the first, a variable or
  a constant the first two, and a call the third, so each name is the one the author wrote. The
  static field and the function themselves keep their names (`Voice.OFFSET`, `Voice.shift`).

- **A kernel function's loop that writes at the counter added to a value the loop does not change
  runs on the GPU (#983).** `for (let n: u32 = 0; n < block.length; n++) tape[at + n] = block[n];`
  was refused with `TS8070`: the loop "writes `tape[at + n]`, an element two iterations can share",
  and the sentence told the author to write at an index made from `n`. `tape[n * 1 + at]` lowered.
  The proof (Rule 8.22, R3) admits a write at one index whose coefficient of the counter is the same
  in every iteration, and it read that coefficient from a product, so a counter that stood alone in
  the sum had none. A bare counter is now `1 * n` in either order of the sum: `at + n` and `n + at`
  are scaled writes with the coefficient 1 in the counter's type, and the call checks the tape
  against the indices they write before it dispatches, as it does for `n * 1 + at`. `at + n * 2` and
  `n * 2 + at` were accepted before and still are. A counter divided before the sum, or added to a
  value each iteration declares, is still refused, and so is a sum of three terms that starts with
  the counter (`n + at + off`), as `n * 2 + at + off` was.

- **A refused `new this()` in a static of an abstract class says nothing more of the object it
  would have built (#973).** A static without the `this: { new (): C }` parameter of change 0020
  is refused at its `new` (`TS8035`), as TypeScript refuses it (TS2511). When a class extends the
  abstract one and a call reaches the copy of the static that class inherits, each use of the
  object the `new` would have built drew `TS8022` (`Unknown identifier "s"`) beside the one
  mistake. That copy is lowered into a list of its own. The check for a name that a refusal already
  covers read only that list, which holds nothing the semantic pass said once for the file. It now
  asks that pass too, so an `await` or any other refusal of it in such a copy is one diagnostic as
  well.

- **The host view gives the static builder of an abstract class the reason the compiler gives
  (#974).** A static of an `abstract` class that builds its value with `new this()` under the
  `this` parameter of change 0020 has no function of the abstract class: it is lowered for each
  class that extends it (#944). The view declared it `static at: never` with the reason of every
  member that was not lowered, `it was not lowered to one function of the module`, and the
  generated module threw that. The reason is now the sentence `TS8035` gives a call through the
  abstract class, with the first exported class that extends it:

  ```text
  "Oscillator.at()" builds its value with "new this()", and "Oscillator" is abstract, so there is no instance of it to build. Call it through a class that extends it, "Saw.at()".
  ```

  The editor's hover over the member in a host program shows it, and so does the `TypeError` of a
  call. An exported abstract class that extends another declares the static again, with its own
  name in the sentence.

- **An instance of a generic function of the top level, and a static field inside an index, are
  worded as the author wrote them (#972).** After #955 the `TS8070` sentence names `Ns.pick` for an
  instance of a generic function of a namespace, but an instance of one of the top level and the
  copy of a top-level function that takes a function kept the name the module emits: `"pick_u32"`
  and `"apply_inc"`. They now record the name of the function they are made from, `pick` and
  `apply`, with no type arguments, as `Ns.pick` has none. The reason a fuse scope gives for two
  dispatches printed a static field that nothing writes, a module constant, with the name the module
  emits, ``gather reads `t[i + Voice_OFFSET]` ``, and now prints `t[i + Voice.OFFSET]`. A static
  field a derived class inherits is named by the class that declares it.

- **The host view carries the comment of a field with a private name (#951).** A field written
  `#n` with a JSDoc block above it was declared `private n: u32;` with no comment, where a public
  field, a `protected` one and one written `private` carry theirs (change 0108, item 4). The reader
  of the author's blocks, `memberName` in `host-docs.ts`, took a name only when it was an
  identifier or a literal, so no block was kept under `n`. A field with a private name now goes by
  the name its line is written with. A method or an accessor with a private name is still not in
  the view, and a static field still has no line.
- **An instance of a namespace function, and a call inside an index, are worded as the author wrote
  them (#955).** After #953 the `TS8070` sentence names `Ns.f` for a function of a namespace, but an
  instance of a generic one and the copy of one that takes a function, which a call makes where it
  is lowered, kept the name the module emits: `"Ns_pick_u32"` and `"Ns_apply_inc"`. They record the
  name they are written under where they are made, `Ns.pick` and `Ns.apply`. The reason a fuse scope
  gives for two dispatches printed a call inside the index of a read with the name the module
  emits, ``gather reads `t[Voice_shift(i)]` ``, and now prints `t[Voice.shift(i)]`. An instance of a
  generic function of the top level (`pick_u32`) is not changed.

- **`new this()` in a static builder of an `abstract` class builds each class that extends it
  (#944).** A builder written on an `abstract` base,
  `static at<C extends Oscillator>(this: { new (): C }): C`, was TS8035 at its `new this()`, with
  TS8022 on each use of the object it built, where TypeScript takes the declaration and refuses
  only a call through the abstract class (TS2684). The check read `this` as the class that holds
  the static. The body is now lowered for each class that extends the abstract one, `this` being
  that class, and the abstract class has no function of that name. `Oscillator.at(…)` is TS8035 on
  the call, "Oscillator.at()" builds its value with "new this()", and "Oscillator" is abstract, so
  there is no instance of it to build. Call it through a class that extends it, "Saw.at()". The
  editor shows that sentence alone, with TypeScript's TS2684 merged into it. A static without the
  `this` parameter is still refused at its `new`, as TypeScript refuses it (TS2511). An error in
  the body is said for each class that extends the abstract one, whether or not a call reaches it,
  as it is for an abstract class's method.

- **A length read inside a storage index is declared in the WebGL2 pass program (#900).** An
  entry that read an array's length only inside an index, `out[g] = xs[(g + 3) % xs.length]`, ran
  on WebGPU and on the CPU tier, and its pass program did not compile on WebGL2: the program named
  `_phx_len_xs` and never declared it. `Words.place` lowered each index without the set that
  records the lengths a statement reads. It now takes the set, so the length is declared as it is
  for a length read anywhere else. The fix adds 20 gzip bytes to `typeshade/emit` (115,957 to
  115,977), measured with Bun 1.4.4 against `11dd086a`; the other bundles do not change.

- **A kernel call is refused when an array a loop only reads is too short (#655).** The call
  checked the arrays a loop writes against their lengths, not the arrays it reads, so
  `copy4(out, a)` with `a` shorter than `out` threw an internal `TypeError` on the CPU tier. A
  read at `a*i + c` is now checked the same way, before anything runs: "parameter "a" holds 2
  elements, and loop 1 reads it at indices 0 to 3." A read of another form is not checked yet.

- **A kernel call checks the scaled and row-major stores before it runs (#775).** R3 of Rule 8.22
  accepts a store at `i*s + b` with `s` loop-invariant, and at `i*W + x` over a nested `x < W`, and
  says the call checks them, but nothing did: `s = 0` stored every iteration to one element, and an
  array too short for the last index was written past its end. The call now refuses a stride of 0
  and an index past the array's end, by name, before anything runs, as it does for `a*i + c`.

- **`docs/debugging.md` names the IR-to-source mapping that exists (#585).** The page said that
  no IR node maps back to source. A statement, a function declaration and a call expression
  lowered from `"use typeshade"` carry a span, and `sourceSpanOf` reads it; the page now says so,
  and which nodes carry none.

- **TS8008 names a `u32` loop counter too (#788).** A `for` whose initializer is not a declaration
  was told that its initializer must be `let i: i32 = <start>`, though Rule 7.5 accepts a `u32`
  counter as well. Both places that give this text now name `let i: i32 = <start>` and
  `let i: u32 = <start>`, in `compile()` and in the editor alike.

- **O2 binds a repeat inside the right operand of `&&` and `||` (#868).** Statement-local CSE
  refused every repeat under a short-circuit operand, so a value that reads a `var` and repeats
  there was computed each time it was written. typecv's `directionCompatible` computed one f64
  difference four times, once per lane of `length`. When the operand holds such a repeat, the
  short circuit now becomes `var _sc: bool = a; if (_sc) { _sc = b; }` (`_sc == false` for
  `||`), and the repeat is bound once inside the `if`. The operand still runs only when the
  authored code runs it. No golden changes. The pass adds 326 gzip bytes to the runtime, 292 to
  emit and 290 to fuse (aggregates +306, +292 and +308), measured with Bun 1.4.4 against
  `c9efde0`, whose caps #870 set from the same local measurement; CI confirms them.

- **O2 unrolls a loop bounded by an integer module constant, and a one-iteration loop (#869).**
  The unroll proof read only a literal start or bound, so `for (let i = 0; i < AA; i++)` with
  `const AA: i32 = 1` stayed a loop. It now also reads an `i32` or `u32` module constant whose
  value is one literal integer on every backend. A one-iteration loop no longer meets the
  64-node growth budget, since its body is copied once. The class-based Namek example renders
  its one sample without the two `AA` loops, and `rt-renderer-class` writes its two samples out.
  4 goldens change. The pass adds 91 gzip bytes to the runtime, 120 to emit and 115 to fuse
  (aggregates +123, +120 and +128), measured with Bun 1.4.4 against `1cd762a`, where the local
  measurement equals the recorded caps; CI confirms them.

- **O2 unrolls a small fixed-count loop and carries its state through the copies (#845).**
  `unrollLoops` now runs in the default pipeline. After unrolling a block it turns each `var` the
  copies write only by whole assignments in that block into a chain of `let`s, so const-prop and
  const-fold carry the loop's state and DCE drops the last update no one reads; const-fold also
  folds `f32(n)` of an integer literal up to 2^24. The four-octave fBm of the class-based Namek
  example now multiplies by the literals 0.5, 0.25, 0.125 and 0.0625 and computes three
  rotations, not four; each multiplication of the coordinate stays as written. A loop past 8
  trips or 64 nodes stays a loop. 23 goldens change. The pass adds about 660 gzip bytes to the
  runtime, emit and fuse bundles (runtime +668, emit +663, fuse +659, aggregates +660 and +608,
  measured with Bun 1.4.2 against `b46c0d7f`); CI confirms the caps.

- **O2 reads a component out of the immutable vector or struct it was built from (#844).** The
  member-of-construct fold (`memberFold`) now runs in the default pipeline, not only after
  `forceInline`. `const dm = vec2(0.5, 2.0)` read as `dm.x` folds to `0.5`, a struct literal read
  by field folds to its argument, and a vector built and then read only by component is not
  built. 43 goldens of the corpus change, all to fewer or equal operations; the fold moves values
  and computes none, so every value is unchanged.

- **A vector lane no use reads does no work (#849).** `let g = vec4(a, b, c, d)` read only as
  `g.xy` and `g.z` still evaluated `d`: the class-based Namek example ran a fourth
  `Noise_hash12` for each dirt-stroke cell. DCE now replaces the argument of a lane that no use
  reads with the zero of its type, when the argument has no effect and cannot `discard`. A use
  of the whole vector, an index or a second declaration of the name keeps every lane. Read
  lanes keep their values. The lane check adds gzip bytes, measured with Bun 1.4.2 against
  `40eb6de4`: runtime +540, emit +585, fuse +540 (split aggregates +478 and +541).
  The exceeded caps in `scripts/bundle-budget.json` move by these amounts; CI confirms them.

- **O2 skips producers on the paths that do not use them (#848).** A value computed before an
  `if` / `else if` chain and read in only some arms was computed on every path: the class-based
  Namek example marched a common-lighting shadow for every material, though its leaves arm reads
  none of it. The new `guardProducers` pass starts from the statements before a chain that call a
  function of the module, closes over what writes or reads their results, and runs them under a
  guard that is false exactly when the chain takes an arm that reads none of them. It applies only
  when the producers have no effect, cannot `discard`, need no uniform control flow (derivatives,
  implicit-LOD samples, barriers, subgroup operations), and the chain's conditions call nothing;
  every value an arm reads is unchanged. A `@compute` entry is left alone: a kernel entry runs its
  idle lanes through the iteration so that every lane takes the same control flow (change 0096,
  `docs/hardware-notes.md` A1). The example edit of #855 is reverted: the compiler, not the
  example, now skips the shadow. Measured by CI's bundle boundary (Linux, Bun 1.4.4), the pass
  moves runtime from 145,150 to 147,010 gzip bytes (aggregate 147,096 to 149,061), emit from
  111,793 to 113,702 in both forms, and fuse from 106,514 to 108,428 (aggregate 107,056 to 109,025, initial 13,774 to 13,775); the
  exceeded caps in `scripts/bundle-budget.json` take these values.

- **CSE no longer hoists a value above arms that never use it (#841).** A value used once in
  each of two arms of an `if` / `else if` chain or a `switch` was bound above the statement, so
  every other arm evaluated it too: the class-based Namek example ran two `Lettering_rect`
  calls for every glyph, which only glyphs 5 and 6 read. When some branch of the statement,
  or its missing `else` or `default`, uses none, each arm is now shared on its own, and an arm
  with one use keeps it inline. A value every branch uses is still bound above the statement.
  The placement check adds gzip bytes, measured with Bun 1.4.2 against `b2c98a11`: runtime +355,
  emit +408, fuse +364 (split aggregates +401 and +395). The exceeded caps in
  `scripts/bundle-budget.json` move by these amounts over the CI-measured values.

- **A WGSL `mod` operand that holds a call runs the call once (#841).** WGSL spells
  `mod(x, y)` as `x - y * floor(x / y)`, which wrote each operand twice, so
  `mod(atan(q.y, q.x) - start, TAU)` evaluated `atan2` twice. Such a `mod` now goes through a
  generated helper, `_mod_<types>(x, y)`, with the same arithmetic. A `mod` of names and literals,
  GLSL ES 3.00 and the CPU backends are unchanged. The new pass adds gzip bytes, measured by
  CI's `bun scripts/bundle-boundary.ts` (Linux, Bun 1.4.4) against the caps of `49f4f288`: runtime
  143,872 to 144,255 (aggregate 145,808 to 146,169), emit 110,453 to 110,800 in both forms, fuse
  105,237 to 105,610 (aggregate 105,745 to 106,114). The exceeded caps in
  `scripts/bundle-budget.json` take these measured values; initial caps and floors are unchanged.

- **A kernel function's optional result is refused** (#792). A kernel function that returned
  `f32 | undefined` compiled with no diagnostic, and its host view declared the export as
  `never`. Both halves now report `TS8002` at the result type. The sentence ends: "a kernel
  function's result may not. Carry a u32 flag beside the value, "f32", in an array the function
  writes, or return a struct with a "found: u32" field beside it." A struct result with an
  optional field is refused the same way, naming the field. A helper's optional result is still
  accepted. Both halves are pinned in `src/compiler/ts/optional-values.test.ts`.
- **A storage binding of lists with no length is refused** (#793).
  `declare const cells: storage<array<array<u32>>>` compiled with no diagnostic to
  `var<storage, read> cells: array<array<u32>>;`, which Tint refuses: an array's element has a
  fixed size in WGSL. Both halves now report `TS8002` at the binding's type, also through a
  struct's field. The sentence names the offsets-and-values form: the values in one
  `array<u32>`, each row's first index in another, read as `values[offsets[r] + k]`. A fixed
  inner length, `array<array<u32, 4>>`, is still accepted. Both halves are pinned in
  `src/compiler/ts/jagged-storage-array.test.ts`.
- **The `null` refusal names `undefined` once.** `TS8002` for `f32 | null | undefined` named
  `"f32 | undefined | undefined"` as the type to write. The remedy now keeps the union's value
  members and adds `undefined` once: `"f32 | undefined"`, and `"vec3 | undefined"` for
  `undefined | vec3 | null`. Both halves are pinned in `src/compiler/ts/optional-values.test.ts`.
- **fp64 workgroup arrays keep their symbolic override lengths** (#740). Lowering an array's
  element to an emulated double retains its outer `sizeOverride`, including nested arrays.
  A 128-lane specialization no longer uses the authored default's 64-element scratch. Flat and
  nested array metadata and 32/64/128-lane GPU/CPU runs cover both fp64 flavors.

- **`import 'typeshade/fuse'` survives a bundler** (proposal 0071, Amendment 1). `package.json`
  lists `src/fuse.ts` in `sideEffects`: the module fills the planner's slot at module scope, so a
  bundler told the package is side-effect-free dropped a bare import of it, and `device.fuse()`
  rejected with "the planner is not loaded" in TypeNN's Vite build.
- **A reused zeroed array of a device's pool costs no submission of its own** (proposal 0071).
  `device.array(length, element)` that takes a released array back marks its buffer for a clear,
  and the next plan that binds it clears it in its own encoder, before the pass; a read or a
  host-tier call before that plan takes the host copy of zeros. The first implementation
  submitted one `clearBuffer` per reused array, 32 submissions in one of TypeNN's training steps.
- **A scratch array of a device's scope is the device's** (proposal 0071). `scope.scratch()` in
  `device.fuse()` made an array of no owner, and a call of the scope that took it was refused as
  another owner's.
- **A frame that draws into a `depth24plus-stencil8` target validates on WebGPU** (surface §69, Rule 11.11).
  The pass set no stencil load or store op for the depth attachment, and WebGPU refused the frame
  at `submit()`: "Both stencilLoadOp … and stencilStoreOp … must be set". The attachment now sets
  both, and the stencil clear value is 0. The stencil is cleared to 0 when the depth is cleared
  and kept when the depth is loaded, as WebGL2 already did. A depth-only format gets no stencil
  fields, as before. `src/runtime/runtime.test.ts` holds the attachment on a recording device, and
  `journeys/depth-stencil/` draws one frame into a `depth24plus` target and one into a
  `depth24plus-stencil8` target on WebGPU and on WebGL2.

- **A constant call of `pow`, `sqrt` or another builtin outside its domain is refused where it
  is written** (#613; design rule 12.6). WGSL evaluates a call whose arguments are all constant
  when it creates the shader, and Tint refused `pow(-2., 0.5)`, `pow(-2., 2.)`, `pow(0., -1.)`,
  `10. ** 40.`, `sqrt(-1.)` and `const K: f32 = pow(-2., 2.)`, each of which compiled with no
  diagnostic. `const K: f32 = pow(-2., 0.5)` drew a `TS8003` about its type. Each is now
  `TS8003` at the call, naming the function, the argument and the domain, with the value to
  write where it has one (`pow(-2., 2.)` is 4); `inverseSqrt`, `log`, `log2`, `acos`, `asin`,
  `acosh`, `atanh`, `normalize` and equal `smoothstep` edges are refused the same way, and a
  constant call past the range of `f32` (`exp(89.)`) takes the sentence of a literal past it.
  `src/compiler/ts/const-call-domain.test.ts` holds both halves on each source and on the
  neighbours Tint accepts, which the compile gate's const-call leg compiles on Tint and ANGLE.

- **`Math.cbrt` and `cbrt` give the negative root of a negative `x`** (#614; design rules 1.3
  and 2.4). Both were expanded to `pow(x, 1/3)`, which is outside the domain of `pow` for every
  `x < 0` (WGSL §17.5.46, GLSL ES 3.00 §8.2). For `x = -8` the CPU oracle gave NaN, and WebGPU
  and WebGL2 over SwiftShader gave 2, where ECMAScript's `Math.cbrt(-8)` is -2. The expansion is
  now `sign(x) * pow(abs(x), 1/3)` on every backend. It reads `x` twice, so an argument that may
  have an effect (a call of a function of the file, an atomic) is passed to a function the front
  end builds, and it runs once. The hover drops its sentence about a negative `x`, and the
  extension table of design rule 9.6 states the new expansion. `src/compiler/ts/cbrt.test.ts`
  holds the emit and the oracle's values, `src/language-service/hover.test.ts` both halves of
  the hover, and the compile gate's values leg runs negative and positive `x` on WebGPU.

- **Two `pow` refusals no longer name a remedy that fails or a fact that WGSL contradicts**
  (#616; design rule 12.5). `pow(x, n)` with an `f32` `x` and an `i32` `n` offered "Cast one
  side: f32(x) or i32(x)", and `pow(i32(x), n)` drew the next `TS8036`, since `pow` has no
  integer form. A builtin with no integer form now names the one cast that fixes the call, on the
  argument as written: "Cast this one: f32(n)". A builtin that takes integers (`min`, `max` …)
  keeps both casts. The `TS8003` for `**` on an integer said that WGSL defines `pow` "for f32
  only"; WGSL defines it for AbstractFloat, `f32` and `f16` (WGSL §17.5.46). It now says that
  `pow` "takes floating-point values only". `src/compiler/ts/pow-remedies.test.ts` holds both
  halves on each source and compiles each remedy that a sentence names.

- **An early-return entry named `main`, or ending in `_`, compiles on WebGL2** (#612; design rule
  3.5). The GLSL writer keeps an early-return entry's body in a wrapper function, named
  `<entry>_impl`. The entry `main` reaches the writer as `main_`, so the wrapper was `main__impl`,
  and every entry name that ends in `_` gave a name with `__`. GLSL ES 3.00 §3.8 reserves such a
  name, and ANGLE refused the shader: "identifiers containing two consecutive underscores (__)
  are reserved as possible future keywords". A helper named `fs_impl` beside an early-return
  entry `fs` gave a second body for one function, which ANGLE refused too. The wrapper is now
  named from the entry name without its trailing `_` (`main_impl`, `fs_impl`), and it takes a
  number when that name is in use (`fs_impl0`). `src/core/backends/glsl-entry-wrapper-name.test.ts`
  holds both halves, and the compile gate's entry-wrapper leg compiles the programs on ANGLE.

- **Seven hovers no longer promise a GPU result outside a function's domain.** `asin` and
  `acos` said they return NaN outside `[-1, 1]`, `acosh` below 1, `atanh` at or beyond a
  magnitude of 1 (and infinity at `±1`), and `normalize` for the zero vector. `min` and `max`
  said that a NaN argument returns the other one. WGSL puts those inputs outside each
  function's domain (WGSL §17.5), which gives an indeterminate value, and lets an
  implementation assume that NaNs and infinities are absent, with `min` and `max` as its
  example (§15.7.2). GLSL ES 3.00 leaves the inverse functions undefined outside their domains
  (§8.1) and requires no NaN (§4.5.1). Each sentence now says that the GPU result is undefined
  there and names only the CPU oracle's value. `src/language-service/hover.test.ts` holds both
  halves on one source: the oracle values the sentences name, and the editor's hover on each
  function.

- **The `pow` and `cbrt` hovers no longer promise NaN for a negative `x`.** The `pow` sentence
  said that a negative base with a non-integer exponent produces NaN. WGSL puts every negative
  base outside the domain of `pow` (WGSL §17.5.46), which gives an indeterminate value, and
  GLSL ES 3.00 leaves the result undefined for `x < 0`, and for `x = 0` with `y <= 0` (§8.2).
  Neither promises NaN. The sentence now says that the GPU result is undefined there, and that
  the CPU oracle follows JavaScript's `Math.pow`: `pow(-2., 3.)` is -8 and `pow(-2., 0.5)` is
  NaN. `cbrt`, which both targets compute as `pow(x, 1/3)`, made the same promise and now says
  that the GPU result is undefined and the CPU oracle returns NaN. `Math.pow` and `Math.cbrt`
  show the same sentences. `src/language-service/hover.test.ts` holds both halves on one source:
  the emit and the oracle values the sentence names, and the editor's hover on each spelling.

- **A batch that fails destroys every buffer it made** (issue #603). `DispatchBatch.flush` (a
  `fuse` plan, and an entry or kernel call on WebGPU) destroyed its args uniform buffers and its
  staging copies only when the submission passed. When the device refused the work, or a call
  threw while the batch was encoded, they stayed alive. The batch now destroys them on success
  and on failure, and so does the `console` buffer of an entry that logs.

- **An entry call or a draw given a scratch array of a `fuse` scope names it as scratch**
  (proposal 0058, deviation D6; surface §71). A `@compute` entry or a full-screen `@fragment` entry
  (Rule 8.24) that was given a scratch array for a storage binding, after the plan of its scope
  had run, failed with the check of a value, which read `got undefined`. A scratch array holds no
  host array, so the check had nothing to read. The call is now refused with the words a kernel
  call gets, with "binding" in place of "parameter":
  `fill(): binding "sink" is a scratch array of a fuse() scope whose plan has run.` and then
  `A scratch array lives only until its plan has run.` An entry call queues after the plan, so it
  always finds the array done. A draw checks its bindings as it is called, so one made before the
  plan has run gets `show(): binding "data" is a scratch array.` and then
  `Only the kernel calls in the body of the fuse() scope that made it may take it.` Inside the
  body both are still refused first, with the words of the body. The handle gives the refusal
  (`ResidentArrayState.outside`), so the call layer imports nothing of the planner.
  `src/fuse.test.ts` holds the words on the CPU tier, and on a recording device for the entry
  call, which is asked for no buffer and no command. The bundles of `typeshade/runtime`,
  `typeshade/emit` and `typeshade/fuse` are unchanged: 29,340, 92,422 and 73,890 bytes minified
  and gzipped.
- **A divisor or a shift amount that is a float constant converted to an integer compiles**
  (#578, found by the chain arm of the GPU differential). WGSL saturates a float's conversion to
  an integer, so `u32(-1.0)` is a constant 0, and Tint refuses a constant zero divisor. The
  lowered plan of a generated kernel function, `generateChain(112, { exact: true })` call `c4`,
  held `o1[(2u * g1)] = (4294967291u / u32(-1.0));` and failed with "integer division by zero is
  invalid". The settling of #368 took a float constant's conversion only inside the integer's
  range. A source reaches the same text through a component of a module vector constant, which
  the front end does not fold. Each of these compiled with no diagnostic, and Tint refused the
  WGSL:

  ```ts
  const V = vec4(-1., 3., -3., 4294967296.);
  data[1] = x / u32(V.x); // (x / u32(V.x)): integer division by zero is invalid
  data[1] = x / vec2u(V.xz).x; // (x / vec2<u32>(V.xz).x): integer division by zero is invalid
  data[1] = x << u32(V.w); // shift left value must be less than the bit width of the lhs
  ```

  The pass now takes the value Tint gives the conversion: the float truncated toward zero and held
  to the integer's range. Measured on Tint (Chromium 141.0.7390.37, SwiftShader), a literal
  saturates at the ends of the range (`u32(-1.0)` is 0, `u32(4294967296.0)` is 4294967295). A named
  `f32` constant, or a component of one, saturates at the largest `f32` inside the range
  (`u32(V.w)` is 4294967040 and `i32(V.w)` is 2147483520), where a run-time float clamps too. So
  `x / u32(V.x)` is `x`, `x % u32(V.z)` is 0 and `x << u32(V.w)` is `x << 0u`. These are the
  values the CPU oracle computes, and both targets get them. A conversion that saturates to a
  nonzero value stays, so `x / u32(4294967296.0)` and `x / i32(-1.0)` compile as they did.
  `vecN<u32>(v)` of an `f32` vector constant converts component by component, and a compound
  assignment gets the same divisor. An integer `sign` of a converted constant is a constant
  too. `x / sign(i32(S.x))` for `const S = vec2(0.5, 2.)` divides by 0, as the generated chain of
  seed 820 did with `g6 /= sign(i32(0.125))`. A literal written in the source, `x / u32(-1.)`, is
  still `TS8003` at the line, in the compiler and in the editor (Rule 12.6). Two forms are not
  settled: an element of a constant array, and a float operation over constants such as
  `u32(f32(x - x) - 1.)`, whose rounding is the target's. A module that Tint accepted emits the
  same bytes. `src/core/passes/const-expr.test.ts` and `src/compiler/ts/const-expr.test.ts` hold
  the forms, the second on both halves. The compile gate holds the program `const-exprs` on Tint,
  WebGPU and the CPU tiers, and hands Tint nine spellings of these, which it must refuse.

- **A compute entry that hands a place to an `@inout` helper that reaches a cut runs on WebGL2**
  (proposal 0054). The phase splitter refused such a call, so the entry fell back to the CPU
  tier. It now copies the place into the helper's state at the call and back at its return, as
  GLSL ES 3.00 does for an `inout` argument; an index in the place is fixed at the call. A
  helper's own local or parameter that has a binding's name (a lowered `map` fills a local array
  named `out`) is no longer read as that binding's memory words. `journeys/light-list` now runs
  its compute entry on WebGL2. Atomics in a `?:` or on the right of `&&` already ran there: the
  front end makes each one a statement first.

- **`compileModuleJs(m).dispatch` runs a barrier-free entry through its compiled function**
  (#467, found by typeshade/radiance). `dispatch` handed every entry to the interpreter's
  lockstep scheduler, whether or not a barrier was reachable from it, so on the JS backend it ran
  about 45 times slower than a loop over its own `fns` (measured on radiance's path tracer at
  e923a34). An entry that reaches no `workgroupBarrier()` or `storageBarrier()`, directly or
  through a helper, and no function the module runs on its interpreter twin, now runs one
  invocation after another through the compiled function, with the builtin parameters, workgroup
  memory zeroed per workgroup, private variables reset per invocation and each `console` event
  tagged with its invocation. The bindings and the `DispatchReport` are those of lockstep, which
  runs such an entry in the same order. An entry that reaches a barrier keeps lockstep and its
  divergence error. Measured here on a bounded-loop kernel, 2,048 invocations, `precision:
'f32'`: 178.6 us an invocation on the interpreter, 2.6 us compiled.
  `src/core/dispatch-compiled.test.ts` holds the two paths to the same bindings and counts the
  compiled calls.

- **`fill<T, N>(v)` types its value to the element** (#498, found while writing proposal 0047).
  `fill<u32, 4>(0)` emitted `array<u32, 4>(0.0, 0.0, 0.0, 0.0)`, which Tint refuses ("cannot
  convert value of type 'abstract-float' to type 'u32'"), and GLSL ES 3.00 wrote the same float
  literals into a `uint[4]`. The value is now typed as `array<T, N>(…)` types each element:
  `fill<u32, 4>(0)` emits `array<u32, 4>(0u, 0u, 0u, 0u)`, and a value of another type, such as
  `fill<u32, 4>(1.5)`, is `TS8003`, the element sentence, in the compiler and the editor. The
  tests read the compiler half only through the CPU result, which coerced the number back;
  `src/compiler/ts/array-fold.test.ts` now asserts the WGSL and GLSL text, and
  `src/language-service/ambient-parity.test.ts` both halves.

- **`parens: 'minimal'` keeps an arithmetic operand of a bitwise or shift operator wrapped**
  (found by proposal 0028's journey of programs packed under emit options). WGSL's grammar takes
  unary operands for `&`, `|`, `^`, `<<` and `>>`, so `a & b - c` is "mixing '&' and '-' requires
  parenthesis" to Tint, and the writer had left the operand bare: `a & (b - c)` was written
  `a & b - c`, and `h << (24u - n)` `h << 24u - n`. Tint refused the WGSL of 27 examples under
  `{ parens: 'minimal', fp64Flavor: 'integer' }`, whose emulated-double helpers are made of such
  masks and shifts, and of `module-const` and `rng-method` under either flavor. GLSL ES 3.00 reads
  the bare form as intended, so it was right there and gets the parens too. Measured on Tint
  (Chromium 153, SwiftShader): every example's WGSL compiles under each of the twelve
  combinations of level, `parens` and `fp64Flavor`, but `clip-planes`, which needs the
  `clip-distances` feature of the device. `src/core/emit-parens.test.ts` holds each shape, and
  scans every example's WGSL under `'minimal'`, in both flavors, for a bitwise or shift operator
  beside another operator at one level; it fails without the fix and reaches 243 and 2,704
  such operators.

- **An editor's output pane prints the WGSL and GLSL `compile()` emits** (Rule 12.7). The
  language service's `getCompiledOutput`, which the VS Code preview's WGSL and GLSL tabs show,
  built its module without the overrides, the enables and the `diagnostic(...)` directives. A
  program with an override printed WGSL that reads it and never declares it, and a program whose
  entry turns off `derivative_uniformity` printed WGSL without the directive; WebGPU refuses
  both. It now builds the module `compile()` does. `src/language-service/compiled-output-parity.test.ts`
  holds the pane's text to `compile()`'s for every example: byte for byte, but for
  `inferred-returns`, whose functions the two runs of the front end lower in another order and
  whose texts hold the same lines.

- **A stepped run folds a kernel function's reduction in the tree order** (Rule 7.2, #362). A debug
  session ran a reduction loop the proof accepts in iteration order, where `compileModule`,
  `compileModuleJs` and the GPU fold it in the tree (`src/core/kernel-tree.ts`): stepping
  `total(xs)`, `let s = 0.; for (const x of xs) { s += x; }`, over `[1e8, 1, -1e8, 1]` in `f32`
  returned 1 where every tier returns 2, so a developer who stepped through it to see why it
  returns 2 was shown 1. The session now takes the loops `treeLoops` names, as the oracle does:
  each iteration starts from the operator's identity, what it leaves is collected, and when the
  loop is over the variable becomes what it held before the loop combined with the fold. The
  oracle and the session share one `reductionIdentity`. A pause inside such a loop shows the
  variable as one GPU invocation holds it, the identity at the top of an iteration (`-0` for a
  float sum) and then what the iteration has combined into it, no longer a running total, and
  `docs/debugging.md` §1.3 says so. `src/core/kernel-tree.test.ts` holds the interpreter, the
  generated CPU code and the session to the same bits on the issue's sum, in `f32` and in `f64`,
  and on a start value, a product, a vector, two variables, a `continue`, a nested loop and an
  emulated double, and to iteration order in a loop the proof refuses and in a function that is
  no kernel; `src/core/debug/step.test.ts` holds what each pause shows. The stepping arm of the
  generated-kernel differential (#349) no longer leaves a float reduction's result out of its
  comparison; it compares in `f32` as well as `f64`, and pins seeds 35 and 51, which caught the
  walk.

- **The determinism report lists a `textureGather` on an integer texture** (Rule 11.2, #175).
  A gather on a `texture_2d<u32>`, a `texture_cube<i32>` or any other integer shape (2d,
  2d-array, cube, cube-array; `u32` and `i32`) was dropped: the walk reads a call's float kind
  from its result, a `vec4<u32>` or a `vec4<i32>` has none, and the node was gone before
  `accuracyOf` was asked. The four packs had hit the same drop, and #164 fixed them and filed
  this one, on the reading that reporting it meant widening `DeterminismEntry.elem`. It needs
  no widening. A gather reads an `f32` coordinate, and the coordinate is what its `filtered`
  row is about, the four texels a footprint selects, whatever the texels hold. So the row is
  listed under the float the gather reads, as a pack's is: `elem: 'f32'`, the same row a float
  texture's gather gets, and one row with a count of 2 for an `f32` gather and an integer one in
  one module, since a row is per operation and float. A module whose only float read was an
  integer cube's gather, the one read a cube of integers has, reported `[]`, which surface §38
  says means every operation has one answer. The shape of `DeterminismEntry`, the words of §38
  and every answer of `accuracyOf` are unchanged; the depth and comparison gathers answer a
  `vec4<f32>` and were listed already.
  `src/core/passes/determinism.test.ts` reads every shape with `u32` and `i32`, the `f32`
  texture beside each as the control, and every depth and comparison form, in `compile()` and
  in the language service on the same source (the `it.fails` that pinned the gap is a plain
  `it`); `src/language-service/ambient-parity.test.ts` has a row for each integer shape.

- **The editor declares the `Math` members the compiler already compiles** (Rule 12.7, #186).
  `Math.log10`, `Math.log1p`, `Math.expm1`, `Math.cbrt` and `Math.hypot` compiled, and the editor
  said "Property 'cbrt' does not exist on type 'MathObject'" (TS2339, and TS2551 on the three it
  could name a neighbour for). `Math.atan(y, x)`, which lowers to WGSL's `atan2` (Rule 9.2), was
  TS2554, "Expected 1 arguments, but got 2". `MathObject` was a list of names written out beside
  the compiler's tables, the 27 aliases and none of the five expansions. Its members are now read
  from those tables, `MATH_FN_ALIAS`, `MATH_EXPAND_ALIAS` and `MATH_CONST_ALIAS`, each function
  with the count of arguments the compiler checks (`EXPAND_ARITY` in `math-expand.ts` for an
  expansion, so `hypot` takes two and a third), and a member joins the editor's `Math` by joining
  the compiler's table. Hover, completion and signature help show them, `Math.atan` with both its
  forms. A wrong count is one diagnostic: TypeScript's TS2554 on `Math.hypot(x)` folds into the
  compiler's TS8003, the code it words the count of an expanded member under (Rule 12.4). No
  value and no emitted text changes: `Math.cbrt(-8)` is still NaN and `Math.log1p(1e-8)` still
  cancels, which #186 records as answering otherwise than ECMAScript does. Measured over every
  member either side names, at every count of arguments from none to four, TypeScript's half
  read unmerged, 9 of 165 cells disagreed, over 7 members, before the fix and 2 do after it, both
  `Math.random`'s (#181: its declaration takes no argument and the compiler takes one seed), which
  is the one exclusion. `ambient-parity.test.ts` holds the sweep, reads its rows from the two
  tables, and reports a name that one of them lacks. Still open, and outside what it reads, since
  it passes `f32` arguments: the compiler takes a vector where a member lowers to a WGSL builtin
  (`Math.sin(v)` on a `vec3`), and the editor says TS2345.

- **A generic whose name nothing declares is an unknown type, with the remedy Rule 12.1 gives**
  (Rule 12.1, #218). `let tile: groupshared<array<f32, 64>>`, the only way an HLSL or GLSL address
  space is written here, was `TS8002 Type arguments are not supported yet (got "groupshared<...>").`
  on the whole `groupshared<array<f32, 64>>`, which names no fix: the base of a generic was outside
  the one order every other name is refused in, so the table's rows for `groupshared` and `shared`,
  and the "Did you mean" for a typo such as `arrray<f32, 4>`, never spoke. It is the sentence of a
  bare name now, on the name, wherever a type is mapped: a module `let`, an entry's body, a
  parameter, a return, a field, an argument of `array` or `uniform`.

  ```text
  TS8002 Unknown type "groupshared". HLSL's groupshared is the workgroup address space here: let x: workgroup<T>.
  TS8002 Unknown type "arrray". Did you mean "array"?
  TS8002 Unknown type "Foo". Declare it in this file, or import it from another shader module.
  ```

  A generic whose name is known keeps its sentence, since what is wrong with it is its arguments:
  `ptr<function, f32>`, `f32<u32>` and a generic alias of the file are still "Type arguments are
  not supported yet". `Map<K, V>`, `Promise<T>` and `Partial<T>`, which a shader has none of, are
  unknown types now, as their bare names were. No program that compiled is refused, and none that
  was refused is accepted. `src/compiler/ts/foreign-names.test.ts` holds both address spaces in
  a module `let`, an entry's body, a parameter, a return type, a field of a class and an argument
  of `array`, in `compile()` and in the editor, with the span on the name and the `workgroup<T>`
  the sentence names compiling clean;
  `src/compiler/ts/unknown-names.test.ts` holds the typo, the two remedies a name nothing is
  spelled like takes, and the generics that keep their sentence.

- **The editor shows the compiler's remedy for a GLSL or HLSL name in a construct the compiler
  refused** (Rule 12.7, #218). The compiler reads a name where it lowers the construct that holds
  it, and it does not lower a `try` and its blocks, a list with no type annotation, a `for…of`
  over a list, an object spread, a `typeof`, a `delete`, a `new Map(...)` or a labelled loop, so
  no one but TypeScript read an `fmod` or a `lerp` written in one. Its report stood beside the
  compiler's refusal of the construct, raw: `Cannot find name 'fmod'. Did you mean 'mod'?`, the one
  spelling that compiles and answers otherwise for a negative operand, since `mod` floors and
  `fmod` truncates, and `Cannot find name 'lerp'.` with no remedy. A list with two calls,
  `const w = [fmod(a, 2.), fmod(b, 2.)]`, showed the compiler's `TS8002` for the missing
  annotation and two of those, in the editor, in `tshc check` and in the MCP server's check. The
  merge now puts the compiler's sentence for the name in TypeScript's place, the one `compile()`
  gives it once the construct is fixed, under the same code and on the name:

  ```text
  TS8002 "const w" needs an array type annotation to take a list, e.g. const w: array<f32, 2> = [...].
  TS8004 Unknown function "fmod". HLSL's fmod is the % operator, which truncates like fmod; mod() floors.
  TS8004 Unknown function "fmod". HLSL's fmod is the % operator, which truncates like fmod; mod() floors.
  ```

  It does so for a name of the table (`FOREIGN_NAMES`) and only where a refusal of the compiler's
  covers the name, which includes the arguments of a generic it refused at its name
  (`foo<groupshared<f32>>`): with none, `compile()` accepts the program and a `typeshade` error
  would say what it does not, and TypeScript's sentence for any other name is the compiler's less
  its remedy. The sentence is built by the functions the lowering builds it with, a value, a callee,
  an assignment target (`gl_Position = …`) and the base of a generic (`groupshared<f32>`) each
  under its own code, so the two cannot drift; an argument of a generic that says what it takes of
  one (`vec3<float>`) gets no sentence from this, since that generic's is the compiler's one
  diagnostic for it (Rule 12.4). `src/language-service/diagnostics.test.ts` holds each of these
  names in every construct it can be written in, eleven for an expression and four for a
  statement, and in the arguments of a generic the compiler refused, against `compile()`'s
  sentence for it, and `src/language-service/check.test.ts` the command's list for the list
  above. `src/compiler/ts/foreign-names.test.ts` reads the editor, which it had read for `fmod`
  alone, on every row it pins through `compile()` and on the controls (`myHelper`, `colr`, a
  declared `lerp`): the same code, text and span, and no TypeScript report beside them.

- **The editor's output pane holds its shader text back for a mistake in an imported file, as
  `compile()` does** (Rule 3.9, Rule 12.7, #202). `getCompiledOutput` read only the diagnostics
  located in the document it was asked about, and a mistake in a shader file the document imports
  is located in that file, so the pane printed a shader for a program `compile()` refuses, and
  said nothing. #202's own program in an imported file, `case 0: x = 1.` above
  `case 1: x += 2.; break`, came out as a `switch` with no fall-through, which gives the GPU 1
  where TypeScript gives 3. A return of the wrong type and a repeated `case` label came out as
  shader text too, an unknown name as a `TS8015` backend error on the importer's first statement,
  and a parse error as a module with next to nothing in it. The pane now refuses as `compile()`
  does: the text is empty for every target, and `diagnostics` lists the mistakes the front end
  reports in the imported files, after the document's own, each with the `uri` of its file and its
  range in that file as written. `getDiagnostics` still lists only what is located in the
  document. `src/compiler/ts/link.test.ts` asserts both halves on the same two files for each of
  those mistakes, and for one two files away, an edit of the open import and a range past what the
  projection writes in. The `TS8017` that a `case` which falls through draws had no test on the
  editor's half either: `src/compiler/ts/operators-statements.test.ts` now holds the editor's
  whole list and its output pane to the compiler's on each source of that block, and both
  remedies the message names to compiling in both halves. `docs/language-service-api.md`'s row
  for `TS8017` says what `codes.ts` says of it.

- **A splat of a call that writes runs the call once (#828).** `vec4(rng.next())` advanced the
  generator four times and gave four different components on WGSL, GLSL and every CPU path. It now
  runs the call once and spreads the value, as Rule 7.9 requires. `vec2(r.next(), r.next())` still
  runs twice.

- **`compileModule` reads a CPU-tier texture as `compileModuleJs` does (change 0077, #762).** A
  `CpuTexture` bound with `setBinding` threw `'textureLoad' is GPU-only` in the interpreter. Its
  `textureLoad`, `textureDimensions` and `textureStore` now read and write the texture. Other
  texture builtins keep the stub contract, and `AUTHORING.md` and `docs/debugging.md` say which.

- **A `Resident` of numbers or vectors is checked by type and length alone (#720, #717).** Each
  dispatch used to pack a `Resident<Float64Array>` element by element just to check it. A compute
  call, a `fuse` plan and a draw now skip that pack, and refuse the same inputs as before. A
  `Resident` of structs keeps the full check.

- **A kernel array parameter with a reserved name gets a fresh binding name (#664, #602).** A
  parameter such as `filter` or `target` on WGSL, or `out` or `texture` on GLSL ES 3.00, made
  WebGPU refuse the pipeline or the WebGL2 tier fall back to the CPU. The binding is now spelled
  `name_` or `name_1` in the emit, and the host still binds the authored name.

- **`read()` leaves a `Resident`'s copies marked alike, so the next call uploads nothing (#656).**
  After a download the state was `'host'`, so a call that only read the `Resident` uploaded the
  same bytes again. It is now `'both'` unless a change interrupted the download. `read()` returns
  a copy.

- **A WebGL2 program-runtime pass no longer leaves an error on a shared context (#581).** The pass
  detached colour attachments up to 8, past the `MAX_COLOR_ATTACHMENTS` the context has, and the
  next kernel call reported `WebGL2 error 0x500` as its own. The pass now stops at the context's
  limit.

- **GLSL ES 3.00 reads `array<vecN<u32>>` and `array<vecN<i32>>` storage (#485).** The storage
  emulation refused them with "unsupported element type", and a kernel reading one fell to the
  CPU tier. Each element is now read from its std430 lanes through an R32UI or R32I data texture,
  exactly.

- **GLSL ES 3.00 gives no zero to a hoisted slot that an `if`/`else` writes on every path
  (#477).** The `_sel` and `_seq` slots got the zero of change 0043 though it is never read. The
  zero slowed the class-based Namek example enough to time out on SwiftShader. A local that one arm
  leaves unwritten keeps its zero.

- **The `@out` hover says GLSL ES 3.00 spells it `inout T` (#476).** It said `out T`, which the
  compiler doesn't emit.

- **A function's hover shows its `Ref<T>` parameters (#466).** Hovering
  `function lift(w: Ref<f32>, k: f32)` showed `w: f32`. The hover line now reads `w: Ref<f32>` at
  the declaration and at a call.

- **The example `capsule-corp-namek-class` reads the pointer in 0 to 1 (#461).** It divided the
  pointer by `resolution` again and took the pointer path on an untouched canvas, so every still
  showed the ship from behind. The camera now steers its slow turn by the pointer's offset from
  the centre. `examples/README.md` documents the `vec2` pointer contract.

### Changed

- **The user journeys run on the program runtime** (proposal 0025, step 5, first half; Rule
  11.11). `journeys/_harness.mjs` wrote its own WebGPU, 521 lines of it, to run each journey. It
  now imports `typeshade/runtime` in the page as the packed tarball installs it, with no
  bundler; loads each run's manifest from `packModule`; binds each binding by name with the
  journey's host value; and reads the result back through a `Resident` or the target texture.
  The console lines come from the runtime's sink, and its dropped count from its warning. A
  journey's `bindings` are now `{ name: value }`, the host value alone, which the runtime and the
  CPU oracle both take, in place of the packed bytes each journey wrote beside it.

- **The license is Apache 2.0** (was MIT). `LICENSE` holds the Apache License, Version 2.0,
  `NOTICE` is new and ships in the package, and `package.json` says `"license": "Apache-2.0"`.
  Apache 2.0 adds an explicit patent grant and says the license grants no right to use the
  TypeShade name (section 6). What was released before this change stays available under MIT.

- **The command is `tshc`** (proposal 0023; design rules 3.8, 3.9, 12.7 and 13.10; surface §64
  and §68). The package installs its command as `tshc`, the way `typescript` installs `tsc`:
  `typeshade check` and `typeshade sync`, in the entries below, are `tshc check` and `tshc sync`,
  with the same options, output and exit statuses. A `prepare` script that runs `typeshade sync`
  runs `tshc sync`, and a run that may not have the package installed names it:
  `npx -p typeshade tshc check src/`. The command's usage text and the prefix of its errors say
  `tshc`, and a host view's first line names `tshc sync` as what rewrites it. The package, its
  import specifiers, the directive, the host view's name and a diagnostic's `source` stay
  `typeshade`.

- **A name is what declares it, not how it is spelled, and `new` answers by its target** (proposal
  0008 §1 and §2; design rules 2.1, 2.2 and 8.13; surface §7, §26 and §28). The front end kept a
  list of 59 JavaScript globals and refused an identifier by its text as `TS8012` "is a host/JS
  API", at the declaration and at every use, so `enum Status { Ok, Error }`, a `window` parameter of
  a windowing function, a `class Date`, a module `let process`, a generic `<Map>` and a local
  function `self` were each refused although TypeScript and the editor took them; where nothing
  declared the name, `TS8012` came beside the unknown-name
  sentence. The list and `TS8012` are gone, and its number stays a gap (Rule 12.2). A name the
  file declares is the file's whatever it spells, and all six compile, measured on Tint; so do
  a `class Mat`, a `class String` and an `interface Pick` (in `uniform<Pick>` too), whose names
  the ambient library also gives types of its own, in every position a type is written. Two
  spellings are the exception, as ECMAScript's strict mode makes them: `eval` and `arguments`
  bound by a variable, a parameter or a function are `TS8068`, once, on the name, `"eval" is
reserved in ECMAScript's strict mode, which every "use typeshade" file is in, so a local of that
name cannot be declared. Rename it.`, where the editor says TS1215 (which merges into it, with
  its word on a later write of the name) and the host import's generated module would not load;
  a class, an enum, a namespace or a type of either name compiles, as TypeScript takes it. The
  host import's generated module binds no name the file declares: each export is bound under a
  name of the generator's own and exported under the file's, so an export named `Object`, `Math`
  or `NaN` no longer shadows the `Object.freeze` of an enum or the `Math.imul` of the CPU tier,
  which left the module unable to load; a kernel function (0013) is bound the same way, where it
  was exported as written. A name nothing declares is one diagnostic, in proposal
  0007's words and with its remedy, in a body a call lowers and in one no call lowers alike (an
  uncalled generic, a function that takes a function, a method of a class nothing builds), where
  the lowering never reads it (`window`
  there was `TS8012`, and `nope` nothing at all): `TS8022` for a value (`window`, `Date.now()`, `Map`) and
  for a written target (`Date = 1.`, "Cannot assign to unknown name"), `TS8004` on the callee's
  name (`fetch("x")`), where a string or a function handed to an unknown callee now says nothing
  more, as it did while the list stood, and `TS8002` for a type wherever it is written: a
  parameter, a return type, a local, a field, a claim (`0.5 as window`, which compiled as
  `0.5`), a type argument (`x: B<Date>` emitted `fn g(x: B)` with no struct `B`, and so did
  `x: B<vec3<Foo>>`, which Tint refuses; `new B<vec3<Foo>>()` was told the file writes no type
  argument), an alias no one uses, a type-parameter default, an overload signature, an
  interface method, a function type, an `implements` clause, the base a class or an interface
  extends (`class C extends Date` was `TS8010 "C" extends "Date", which this file does not
declare as a struct` beside TypeScript's TS2304, and an unused `interface I extends Date` said
  nothing; `TS8010` stays for a base the file declares and does not collect) and a body no call
  lowers. An argument of a WGSL generic (`vec3<Foo>`, `texture_2d<Foo>`) is the generic's own
  sentence alone, and a module `let`, a static field or a module `const` whose type nothing
  declares is `TS8002` alone, where it also said `"K" is declared struct:Foo but its initializer
is f32`; so is a binding of one, `uniform<Foo>`, where a read `u.a` also said `Unknown field
"a" on Foo.` A name the ambient library declares is declared. A type it declares for
  TypeScript's own use says so where a shader type is due, when the file declares none of its
  name: `x: Number` is `"Number" is not a shader type: the library declares it for TypeScript's
own use. Write f32, i32 or u32.`, where it was `Unknown type`; and where a value is read or
  called: `Number(x)` is `"Number" is a type, not a value: the library declares it for
TypeScript's own use. Write f32(x), i32(x) or u32(x).` (`TS8004`), where it was `Unknown
function "Number". Declare it in this file`, and `const o = Object` the same sentence under
  `TS8022`. `Math` and `console` read as a value are objects of functions, `"Math" is an object
of functions, not a value. Call one of them, Math.sin(x).`, and `Symbol`, which the library
  declares for TypeScript's `for…of`, is `"Symbol" is no value a shader has` (a function, a
  class, where it is called or built), where each was `Unknown identifier`. A declaration of the file wins over
  a §9.3 constant of its name, as it does in the editor: `enum E`, `namespace PI`, `class TAU`
  and `function PI` read as a value compiled to e, π and τ with no diagnostic, and now read as
  the file's (an interface declares no value, so `LN2` still reads through one). None of them is
  a value a shader holds, and neither is any enum, namespace, class or type the file declares:
  read as one, each says what it is and the value it offers, once, where it was `Unknown
identifier "E"` of a name the file declares and the editor added TypeScript's TS2322 about
  `typeof E`: `"E" is an enum, whose values are its members: E.A.`, `"N" is a namespace, not a
value: its values are its members, N.a.`, `"P" is a class, not a value. Build one with "new
P(...)".` (`"N.P"` through a namespace, and no `new` offered in a module constant), `"S" is a
class of static members, not a value: its values are its members, S.k.` and `"I" is a type, not
a value.` A static read or called on a class inside a namespace, `N.P.K` or `N.P.g()`, is not
  the class read as a value, and says what it is: `"N.P" is a class inside a namespace, and a
shader does not read the static members of one ("N.P.g"). Declare "P" at the top level of the
file and use "P.g".`; an enum inside a namespace is refused where it is declared (TS8014), and a
  read of it through the namespace adds nothing. A member is
  looked up on its receiver: a class field `reverse`, an interface field `map` and a getter
  `join` compile, where each was refused as a JS array method by its spelling, and a class
  method named `swizzle` compiles, where every `.swizzle()` call was routed to the IR builder's
  method by its name. A method called on a vector is a member the vector does not have
  (`TS8022`, Rule 2.2), and the sentence names what to write only where it compiles:
  `v.swizzle("yxz")` is `v.yxz`, `v.clamp(0., 1.)` is `clamp(v, vec3(0.), vec3(1.))`,
  `b.any()` is `any(b)`, and `v.sqrt()` on a `vec3u` or `v.swizzle("xyzw")` on a `vec3` is told
  that a vector's members are its components.
  `new` resolves its target as TypeScript does and says what it is once for the file, where it
  is written, so a generic body lowered for three type arguments says it once and a body no
  call lowers says it too, all under `TS8035`: a WGSL constructor or a cast
  (`new vec3f(1., 2., 3.)`, `new f32(1)`), a type alias of one (`type S = vec3`, whose remedy was
  an object literal a vector has no fields for) and a function (`Math.sin` included, and one
  another file declares) are called without `new`, and the sentence gives the call; a WGSL type
  with no constructor (`new sampler()`) and a type the library declares for TypeScript
  (`new Array(4)`) are types; an enum's values are its members; `Math` and `console` are
  objects of functions; a mixin applied to a class is built through a class that extends it; a
  local, a parameter, a §9.3 constant, an enum member, a namespace and a type parameter are no
  class; an interface, a type alias, an `abstract` class and `new this()` outside a static
  member keep their sentences and move from `TS8013` to `TS8035`. `new Date()` is `TS8022`, and
  so is a member the object before it does not have (`new Math.Foo()`); the name a misspelled
  target is spelled like is a class the `new` can build, never a value (`new Pos()` beside a
  parameter `pos` was told `Did you mean "pos"?`, and `new pos()` is refused). A `new` on
  `const A = B` adds nothing to the refusal of that declaration. The "allocates a JS object,
  which a shader has no heap for" reason is gone: `new P(1., 2.)` on the file's own class is
  `P_new(1.0, 2.0)`. `new N.P()` and a bare `new P()` inside `namespace N` build a namespace
  class with no written constructor as a top-level one is built (it was `TS8035 "N_P" has no
constructor here`), `new (C)()` is `new C()`, and every sentence names the class and its type
  arguments as the file writes them, `N.P`, `Pair<N.Q>`, `new Pair<Box<f32>>`, never `N_P`,
  `Pair_N_Q` or `Pair_Box_f32`. A constructor refused at its signature or for a colliding
  `P_new` is that refusal alone: neither the `new` nor a use of the local it builds adds a
  word. So is an import that resolves to no file (`"./nothere"`, or `"./lib.js"`, the usual ESM
  spelling, which `compileTsSources` reads as `lib.js.ts`): the `new` on it was dropped in
  silence and each read of the local it built said `Unknown identifier "o"`. A file compiled on
  its own, as the editor compiles each document, sees no file it imports from and says a `new`
  of an imported name is an unknown name, once for the file, as a call of one is `TS8004`. In
  the editor each of these is one diagnostic: TypeScript's TS7009, TS2351, TS2693, TS2511 and
  TS2708 on a `new` (TS7009 also on the `new` of an import a document compiled on its own
  cannot see, and TS7017 on `new globalThis.Date()`), its TS2304 or TS2339 on a name in the
  target, its TS2583, TS2584, TS2591 and TS2580 on `Map`, `document`, `process`, `require` or
  `Buffer`, and its TS2693 on a library type read or called, merge into the compiler's.
  A module const, a static field (`this.f()` included), a module `let` or an enum member whose
  initializer calls a function or builds a class of the module, imported ones included, is one
  sentence from the declaration's own check, naming it as written (`S.K`, `N.K`): `TS8003
Module const "K" must be constant, and "g()" calls a function this file declares. A module
constant is folded before any function exists, so build the value inside the function that
reads it.`, `TS8033` for a `let`, where it was `TS8004 Unknown function "g()". Declare it in
this file` or `"P" has no constructor here`, then `TS8022` at every read. A read or a write of
  it, a module `let` built from it, and a static field that is not constant (`dpdx(1.)`, which
  was spelled `S_K`) add nothing. Tint refuses the same WGSL with "user-declared functions
  cannot be called at module-scope".
  THREE PROGRAMS THAT COMPILED NOW MEAN WHAT THEY SAY. Inside `namespace N`, a short name `P` is
  the class its own block declares, or one another block of `N` exports, for a `new` and for a
  type annotation alike, ahead of a top-level `P`, as TypeScript resolves it: `new P()` in `N`
  built the top-level class (`N.mk().a` was 7 where TypeScript gives 1, also from a second block
  of `N`), and `const p: P = new P()` there read the top-level class too (7); a class another
  block does not export is not merged, so there `P` is the top-level class, as TypeScript reads
  it. A field initializer that builds a sibling class of the namespace (`a: A = new A()` in
  `N.B`) was dropped from `N_B_new`, so `new N.B().a.x` read 0; it is 1. Each value is pinned on
  the CPU paths and passes Tint. AND ONE THAT COMPILED IS NOW REFUSED: a function of `N` whose
  parameter is written `P` takes `N.P`, so a caller outside the namespace that hands it the
  top-level `P` (`N.f(new P())`, which compiled to 7, and which TypeScript takes structurally)
  is `TS8003 Argument 1 of "N.f" type mismatch.`, as two same-shaped classes of the file already
  are (Rule 12.7's nominal structs); `N.f(new N.P())` compiles.
  Measured: the 82 examples, the 72 `"use typeshade"` fences of the docs and journeys, and 120
  valid neighbours of every changed check (a `new` of every class shape, merged, exported and
  private namespace blocks, calls of every callee kind, the §9.3 constants beside the file's
  names, module-scope builtin calls and literals, writes to module lets and statics, every WGSL
  type and type-parameter form in every type position, type aliases of WGSL types, a mixin's
  `AnyClass` constraint, nested generic instances, mapped and conditional types) give
  byte-identical diagnostics, WGSL and GLSL on main and on this change, but for the namespace
  programs above, an interface field `map` and a class method `swizzle`, which now compile, the
  host names the file declares, and the programs main compiled in silence that name something
  nothing declares, which are now refused where TypeScript refuses them: a name in a body no
  call lowers (`const d = nope` in an uncalled generic), `B<vec3<Foo>>`, and an unused
  `interface I extends Foo`; every program that now compiles passes Tint, every remedy a new
  sentence names compiles, and the emit goldens and the API surface do not move. A name nothing
  declares in a statement the lowering refused on an earlier mistake is said too, as TypeScript
  says it: `f = clmap(f, 0., 1.)` after `const f` is the write's `TS8005` and `Unknown function
"clmap". Did you mean "clamp"?`, where the typo was TypeScript's alone.

- **The editor takes `vec4(x, v3)`, `vec4(v2, v2)` and `vec3(v)` on a `vec3`** (surface §49, Rule
  12.7, proposal 0017). The compiler and WGSL always took them; the editor reported "No overload
  matches this call". The two compositions were left out while declaring them broke the
  inference of `vec4(mix(c * 0.5, d, 0.5), 1.)`, which the projection has since fixed. Every
  constructor and conversion over scalars and vectors is now held to both halves.

- **A static builder says the class the call names with a `this` parameter** (surface §26, Rule
  8.13, proposal 0020). `static unit<C extends Disc>(this: { new (): C; SIZE: f32 }): C` is the
  TypeScript spelling of a static that builds its value with `new this()`, and `Capped.unit()` is a
  `Capped` in the editor as it always was in the compiler. The spelling that wrote the declaring
  class, `static unit(): Disc`, is refused with `TS8035` where a class inherits it, since the editor
  read it as a `Disc`; a static no class inherits keeps it.

- **The atomics, the barriers and `arrayLength` are declared from Tint's overload table** (surface
  §49, Rule 12.7, proposal 0017). Their editor declarations are generated from `core.def`'s rows,
  as the math builtins' are, and the compiler types each call from the same rows. What an author
  sees does not change: the declarations read as they did, and a call's type is the one it had.

- **`array(...)` and an array's `reduce` from a value have the compiler's type in the editor**
  (surface §49, Rule 12.7, proposal 0015). `array(uv.x, uv.y, 1.)` hovers as `array<f32, 3>`
  where it said `array<number>`, and `xs.reduce((a, x) => a + x, 0.)` as `f32` where it said
  `number`: the ambient `array` reads its element and count off its values, and the language
  service writes the running value's type in as `reduce`'s type argument.

- **An unannotated scalar field or return has the compiler's type in the editor** (surface §49,
  Rule 12.7, proposal 0015). `#width = 0.05`, `static readonly MIN_WIDTH = 0.01` and a getter
  that returns `this.r * 2.` hover as `f32` where they said `number` (or the literal `0.01`):
  the language service writes the front end's type in, as it does for a vector. Plain `tsc`
  reads the file as written and still says `number`.

- **A builtin's result has the compiler's type in the editor** (surface §49, Rule 12.7,
  proposal 0017). The math builtins' declarations are generated from Tint's overload table,
  `core.def`, one overload per row, so `dot(a, b)` on two `vec3u` hovers as `u32`, `max(n, m)` on
  two `u32` as `u32`, and `smoothstep(0.3, 0.55, h)` on an `f32` as `f32`, where each said
  `number`; so are the derivatives (`fwidth`, `dpdx`, …) and the bit and packing builtins
  (`countOneBits(u32)` is a `u32`, `pack4x8snorm` a `u32`), all but `bitcast`. A call whose
  numeric arguments are all literals stays `number`, the abstract numeric
  TypeScript cannot tell apart. TypeScript's own report of a wrong argument to one of these names
  is now TS2769 ("No overload matches this call") where it was TS2345; the editor's merged list
  shows the compiler's `TS8036` for it, as it did.

- **A storage binding's access mode is its second type argument, and a binding is declared
  `const`** (§1 and §7, design rules 6.1 and 6.2). `declare const src: storage<array<f32>>` is
  `var<storage, read>` and `declare const dst: storage<array<f32>, "read_write">` is
  `var<storage, read_write>`; the two words are `"read"` and `"read_write"`, WGSL's own
  enumerants, spelled as string literal types the way a storage TEXTURE already spells them
  (`texture_storage_2d<"r32float", "read_write">`). `declare let` no longer means anything: the
  keyword never said what it was read as saying, because a TypeScript `const` array forbids
  rebinding the name and permits `arr[0] = 1`, which is the opposite of what a `const` storage
  buffer meant. `uniform<T>` keeps one type parameter, because a uniform buffer is read-only and
  has no mode to ask for. The `{ access }` option of the call form is gone with it.
  THIS BREAKS EVERY FILE THAT DECLARES A WRITABLE BUFFER, which is most shaders that compute
  anything, and the migration is one substitution: `declare let x: storage<T>` becomes
  `declare const x: storage<T, "read_write">` (a call form's `{ access: "read_write" }` becomes
  the same second type argument), and nothing else in the file moves.
  THE EMIT DOES NOT MOVE. Measured over 15 recorded cases (a read beside a read_write binding,
  atomics, a uniform struct in a render pair, runtime-sized arrays with `arrayLength` on both
  modes, a storage element passed by pointer, storage textures beside a read_write buffer) and
  over all 66 authored examples: the diagnostics, `module.bindings`, the WGSL, both GLSL stages
  and `reflect()` are identical, the 318 files under `examples/__emit-goldens__` did not move
  (102 `.wgsl`, 172 `.glsl`, 22 `.diff`, 22 `.json`, counted with
  `git ls-files examples/__emit-goldens__ | wc -l`; `compute-reduction-twin.semantic.json` pins
  `space/access` explicitly), and the compile gate is 102 examples with 0 failures on Tint and
  on WebGL2.
  THE EDITOR NOW REFUSES WHAT THE COMPILER REFUSES. The ambient library resolves `uniform<T>`
  and `storage<T>` to `ReadView<T>`, one homomorphic mapped type that makes every field, lane
  and index signature `readonly` all the way down while passing the symbol-keyed brands through
  untouched, and resolves `storage<T, "read_write">` to `T` itself. So `src[0] = 1.` on a read
  binding is TS2542 and `u.scale = 1.` on a uniform is TS2540, where TypeScript used to be
  silent and only `compile()` answered; `dst[0] = 1.` on a read_write binding stays clean, which
  is the false positive the readonly index signature was removed for and which is now per
  binding. A read stays a read: `length(p.offset)`, a struct copied out of a read array, a read
  view handed to a mutable parameter and `array<f32, 3>` against `array<f32, 2>` all behave as
  before, measured, and the view costs nothing measurable in the language service. `array<T, N>`
  now picks its members from the surface's own `interface Array<T>` (`Pick<Array<T>, ArrayOps>`
  with `ArrayOps = never`), so an array operation that becomes a method later is declared in one
  place and reaches the read view through `ReadView`'s function-type arm.
  WHAT IS REFUSED. `declare let x: storage<T>` and `declare let x: uniform<T>` are `TS8099`,
  each naming the `declare const` line to write; both report and then COLLECT the binding
  anyway, because dropping it trails `TS8022 Unknown identifier` at every use. An access word
  outside the two is `TS8002` (`storage<T, Access> Access is "read" or "read_write"; got
"write". A storage BUFFER has no write-only mode; that is a storage texture's,
texture_storage_2d<Format, "write">.`) and recovers as `read_write`, which leaves exactly one
  sentence on the program; the storage-TEXTURE half of that sentence is printed only for
  `"write"`, the one mistake it answers, and not for every word outside the two. A second type
  argument on a `uniform` is `TS8002`. The retired `{ access }` option is `TS8099` naming the
  type-argument spelling to write, with its own sentence on a `uniform`
  (`The { access } option is gone, and a uniform buffer is read-only: it has no access mode to
ask for.`), which has no access mode to move into a type argument and no two-type-argument form
  to be sent to. `uniform` and `storage` now DECLARE the slot the call form may name (a binding
  number, a group and a binding, or `{ group, binding }`): every call form that named its slot
  was `TS2554 Expected 0 arguments, but got 1` in the editor on a program the compiler accepts,
  and the retired `{ access }` option is now `TS2353` there as well. A write to a read
  binding is still `TS8005`, and its sentence now names the remedy
  (`Cannot assign to "src" — it is a read-only resource. Write "declare const src:
storage<array<f32>, "read_write">" to write to it.`); the atomics sentence, which used to read
  `which is declared const; declare it with let`, names the mode and the declaration instead.
  EVERY REMEDY NAMES A LINE THAT COMPILES. The type is spelled as an AUTHOR spells it and not
  by the compiler's own key, so a vector is `vec4` and not `vec4<f32>`, a matrix `mat2x3`, an
  emulated double `vec2f64` (the key was `TS2315 Type 'vec4' is not generic` in the editor the
  moment it was pasted); the form is the one the file uses, so a call-form binding is answered
  with `const src = storage<array<f32>, "read_write">()` rather than a `declare const` that
  would be a second resource of the same name; the retired `{ access }` option's remedy
  VALIDATES the word before naming it, so `{ access: "write" }` is answered with `"read_write"`
  and not with a line the next compile refuses; a `declare let` with an explicit mode keeps it,
  so `declare let x: storage<T, "read">` is answered with `"read"` and recovered as `read`; and
  a write no mode would permit gets no remedy at all. The root's access is checked once the
  target is known to be a place, and for both shapes of target: for a MEMBER after all three of
  its refusals rather than after the first (`src.length = 2` is `TS8018`, `dv[0].x = f64(1.)` on
  an emulated-double lane is `TS8018` and `v.xy = vec2(1., 2.)` on a swizzle is `TS8018`, each
  the same sentence on either mode), and for an ELEMENT, so `md[0] = …` on a `storage<mat3<f64>>`
  reads `TS8003 Cannot index mat3x3<f64>` — which is the sentence `main` gave the writable form
  — on either mode.
  Three more lines are named honestly, each measured by pasting it back. The `TS8033` that says
  a resource type needs `declare` carries the mode the KEYWORD asked for, so `let dst:
storage<array<f32>>` names `declare const dst: storage<array<f32>, "read_write">`: the same
  reading of the same keyword `bindings.ts` makes (`isConst ? 'read' : 'read_write'`, because a
  `let` author wanted to write), where quoting the author's text back named the READ form and
  left a program that writes through the binding refused after the paste — one mistake in two
  steps, where `main` closed it in one. A binding whose declared value TYPE was itself refused
  names no line at all, because the line would be built from a type the compiler could not read:
  `storage<mat2x3<f64>>` was answered with `storage<mat2x3, "read_write">`, the `<f64>` silently
  dropped, and `storage<array<vec2h>>` with `storage<array, "read_write">`, the type argument
  dropped entirely, and in both the FIRST sentence is the one the author has to act on. And a
  resource with no type argument names a SHAPE rather than a line, `declare const s:
storage<...>`, since the type is one only the author knows.
  `src/compiler/ts/remedy-lines.test.ts` is the structural pin: it finds every refusal whose
  sentence quotes a declaration, writes that declaration back into the program it came from,
  and requires the result to compile clean AND to be clean in the editor. Pasting alone cannot
  see everything, so two assertions stand beside it: a case may name the line it expects, because
  the paste REPLACES the declaration and a `declare const` written over a call form looks clean
  while an author would be ADDING a second resource of the same name (`TS8023`, measured in both
  placements); and one declaration must draw ONE line, because a program whose refusals quoted
  two different lines for one declaration had the second pasted over the first and only the last
  was ever compiled.
  Three names enter the surface with their §9.3 rows: `StorageBufferAccess`, `ReadView` and
  `ArrayOps`. `declare let x: uniform<T>` closes both halves of the Appendix B row for Rule 6.1,
  which is deleted. Appendix B GAINS a row for Rule 6.2, for the two writes to a read binding
  that the compiler refuses alone: `atomicAdd(bins[0], 1)`, because an `atomic<T>` is one
  symbol-keyed brand with no property to make `readonly` and is written through a call, and
  `acc.add(1.)` on a class-typed read binding, because the view stops at the method boundary and
  `Acc.add` is declared once for read and read_write bindings alike. Both are measured, both are
  listed in §49, and the rule's normative sentence is left as it stands.
  THE RULES MOVED FIRST, as design rule 13.2 requires. Rule 6.1 now says a resource is
  `declare const` and that both `let` spellings are refused, Rule 6.2 says the access mode is
  the second type argument and lists the codes each layer raises, Appendix A's binding row
  carries all three spellings, and Appendix B's row for Rule 6.1 is DELETED: it recorded that
  `declare let x: uniform<T>` compiled with no diagnostic and that the `TS8033` sentence named
  `declare let` as its remedy, and this change closes both halves. Rule 3.6's rationale and
  family 6's shape sentence name the mechanism the surface now uses rather than the one it was
  going to.
  THE TREE MOVED WITH IT, in the same commit: 11 example bindings across seven `.shade.ts`
  files, the storage declarations of 31 of the 32 changed test files (`surface-names.test.ts` is
  the one that is not, and carries the three new extension rows), the two doc comments in
  `SHADE_DTS` that still called a binding transparent — `override<T>`'s "Transparent for the
  same reason as `uniform<T>`" and `workgroup<T>`'s "Transparent like `storage<T>`", both of
  which ship in `dist/shade.d.ts` and are what hover shows — the `README.md` sample and its
  editor-coverage notes — where the TS2542 on a storage write was recorded as a FALSE POSITIVE
  tracked as a fix to the declarations, and is now the correct refusal of a read binding — and
  the north-star block plus the eleven sections of `docs/use-typeshade-surface.md` that carried
  the old form (§1, §5, §7, §8, §9, §19, §20, §23, §24, §25 and §43). §1 and §7 gained the teaching:
  the read form, the read_write form, the WGSL each emits, and every refusal quoted as the
  author reads it; §49, which exists for the places the editor and the compiler disagree, gained
  the row for this one, since the drift it closes runs the OTHER way from the four rows already
  there — the editor was silent where the compiler refused, not noisy where it accepted — and
  three sections more: the two writes only the compiler refuses; the three places the layers
  still part on the second type argument (a non-literal one is `TS8002` and clean in the editor,
  a third one is clean in the compiler and `TS2707` in the editor, and a recovered `declare let`
  binding is one sentence to the compiler and two in the editor); and the two writes the EDITOR
  refuses where the compiler does not, which is the direction §49 calls the worse failure. The
  first of those two is this change's own price and is recorded rather than left to be found: a
  WHOLE-binding write, `s = 1.` on a `storage<f32, "read_write">`, is `TS2588 Cannot assign to
's' because it is a constant` in the editor, because a binding is `declare const` now and no
  value type can make a `const` assignable — it reaches only a scalar, vector, struct or
  emulated double assigned as one, never the `out[gid.x] = …` a kernel writes, which is why no
  example and no test met it until `remedy-lines.test.ts` pasted a remedy in and measured what
  was left. The second is older and unchanged by the read view: a SQUARE matrix column
  (`m[0] = vec4(1.)`) is `TS2322` on `never` on `main` too, since only the square aliases take
  the element as a type parameter and resolve through a conditional. Appendix B's row for design
  rule 12.7 carries both, and the README's "Not covered" list names the first. What
  still reads `declare let` reads it on purpose: the two tests of the new refusal, the handle
  and override refusals in `src/compiler/ts/texture-sampler.test.ts`, the rules and the
  documentation rows that name the refusal, and the #74 entry below, which quotes the spelling
  of the day it records and would become false if it were rewritten.
- **`@compute([8, 8])` is a two-dimensional workgroup** (Rule 8.7, surface §3). The front end
  refused a `y` or `z` other than 1 with `TS8026`, because the IR carried the `x` extent alone.
  All three extents now reach the emitted `@workgroup_size(8, 8)`, the reflection, and the CPU
  `dispatch`, which runs the grid per axis. `FuncDecl.workgroupShape` holds a shape whose `y` or
  `z` is not 1, `workgroupShapeOf(f)` reads it for every consumer, and `fn()` takes
  `workgroupSize: [8, 8]`. `EntryInfo.workgroupShape` is the `[x, y, z]` a host sizes a dispatch
  with; `workgroupSize` stays the `x` extent. A one-dimensional shape emits the bytes it did,
  and every existing golden is unchanged. `TS8026` is now a warning for a shape over WebGPU's
  default compute limits (`x` and `y` 256, `z` 64, 256 invocations in all), naming the limit a
  host has to raise; `x` above 256 compiled with no word before. A `portable` kernel keeps a
  one-dimensional workgroup (`SD0111`), since the WebGL2 lowering has no workgroup to give `y`
  and `z` to. `examples/workgroup-tile-2d.shade.ts`, an 8x8 tile blur through workgroup memory,
  compiles on the gate's Tint.
- **GVN shares a value between an `if` condition and the arms it dominates.** gvn numbered
  one straight-line block at a time: it minted a temp only for a key repeated in two
  statements of the same block, and it handed an enclosing temp to no arm of an `if` that
  wrote one of its roots anywhere. So an escape loop that tests `zx*zx + zy*zy <= 16` and then
  steps with `zx*zx - zy*zy` squared z twice a trip, in f32 and in df64. A key whose first
  occurrence is unconditional is now also minted when a nested block, or a later `if`
  condition, reads it before any root moves; `if` arms and `switch` cases receive the enclosing
  temps and retire each one at the first statement that writes a root; `for` bodies keep the
  whole-statement filter (the back edge). No temp is ever read once. Across the 287 WGSL and
  GLSL goldens, 14 move, all fp64 escape loops: `df64_mul` call sites 362 -> 334 and the
  escape trip 351 -> 277 f32 operations in julia, mandelbrot and burning-ship (362 -> 288 in
  mandelbrot-de). Emitting all 107 examples takes about 8% longer (2211 -> 2383 ms, medians
  of 12 runs), most of it the read table below.
- **A square is `df64_sqr`, and a multiply by a power of two is exact scaling** (§39). `x * x`
  on an f64, when the operand has no effect, lowers to `df64_sqr` (one Veltkamp split and one
  doubled cross term, against `df64_mul`'s two splits and two cross terms); `x * c` or `x / c`
  with `c` an f64 literal equal to ±2^k scales both words by `c` in f32, which is exact under
  round-to-nearest barring overflow or underflow. A scale that can grow a word applies only to
  an operand proven to be a run-time value, so a constant never becomes a WGSL
  const-expression that overflows f32 at shader creation, and a vec64 scale never computes its
  vector twice. The float escape loop is 351 -> 272 f32 operations a trip on its own, the
  integer flavor's 9708 -> 7708, and the fp64 goldens' `df64_mul` call sites 140 -> 56. Over
  seed 0x5a5a, 20,000 pairs, the square's worst error is 2^-46.15 against 2^-46.41 for
  `df64_mul(a, a)`, and along a julia orbit its error grows exactly as fast (mean log₁₀
  relative error after 32 steps -13.50 against -13.53). A module whose only f64 work is
  comparison, widening, narrowing, negation or power-of-two scaling now reads no guard and
  gets no `_fp64` binding; bind what `reflect()` lists.
- **`fp64-julia`, `fp64-mandelbrot` and `fp64-burning-ship` escape the way a practitioner
  writes it.** The loop carries |z|² beside z,
  takes the escape test in f32 from the narrowed words on the double half (48 bits move a
  value across 16 only from within an f32 rounding of it; `f64Parts` is internal, Rule 2.2,
  so `f32(zx)` is the spelling), carries the f32 half's squares, and leaves with a `break` at
  the first escaped z. The `for` condition `j < 128 && m2 <= 16.0` would say the same and is
  TS8006 under Rule 7.5. An active double trip is 354 -> 195 f32 operations with the two
  changes above, and a wave whose every lane has escaped stops instead of running out its
  128 trips. Over 256×256 samples
  a half at spans 1e-4 to 1e-13 no escape count moved; bisecting 560 count boundaries finds 3
  of 10,080 samples that escape one step later, and the true double sides with the f32 test
  at one of them, which `fp64-twins.test.ts` now samples. `fp64-mandelbrot` (in its
  `escape_f32` / `escape_f64` helpers) and `fp64-burning-ship` and its twin take the same shape;
  their double halves lower to `df64_sqr` for the squares and an exact `* 2.0` for the
  doubled cross term (after `df64_abs` on the burning ship).
- **A two-row matrix in a uniform is refused, as Rule 4.8 says** (§40). A `mat2x2`, `mat3x2`
  or `mat4x2` (and `mat2`) in a uniform binding, directly or through a struct or an array, is
  `TS8051` at the declaration with the remedy (`mat{C}x4`, or two `vec2` fields). It was a
  `TS8015` warning that kept a WGSL whose layout disagreed with std140. Storage (std430) is
  unaffected.
- **An integer literal outside its declared type reports §13's sentence.** For
  `const a: u32 = 4294967296` the compiler says
  `TS8003 The value has to fit: 4294967296 is outside u32, which holds 0 to 4294967295 (§13).`
  on the literal, in declarations, assignments, `for` inits, returns, arguments, struct fields,
  vector constructors and conditional arms. It was an int/float mismatch the author never
  wrote, and a refused `let` no longer leaves its name unbound.
- **The fp64 guard is read once per function, and its redundant multiplies are gone** (§39).
  Every float `df64_*` helper fetched the `_fp64` guard texel itself, so every helper CALL
  fetched it again: the `fp64-mandelbrot` escape loop read the texture up to 40 times per
  iteration, every one inside the loop. The helpers now take the guard as a trailing
  `_fp64_g: f32` parameter, the module's own functions pass the fetch, and after the optimizer
  `hoistGuardFetch` reads it into one `let _fp64_g` at the top of each function, so that loop
  reads it once per call of the function that holds it and never per iteration. The read moves
  after the optimizer rather than into `fp64Lower` because a `let` there makes every df64 call
  reference a local, and LICM, which hoists only what references none, would then leave a
  loop-invariant `df64_mul(a, b)` inside its loop; the optimizer treats the fetch as a leaf
  (`isCompound`) for the same reason, and the single read holds at `O0` too. A `var<private>`
  guard was measured and rejected: Tint refuses an f64 comparison that decides a branch around
  `textureSample` with the guard held there, and accepts it passed as a parameter. twoSum's
  error term multiplied by the guard three times in a row, a chain carried over from luma.gl;
  `guard(guard(x))` is `guard(x)`, so the scalar and vec twoSum and twoSqr are written with one,
  and `foldGuardChain` folds any chain that reaches the pass. The force-inlined `a / b` kernel
  is 408 arithmetic ops to 376, every removed op one of those multiplies (16 twoSums × 2). On
  GLSL ES 3.00 the guard is declared `uniform highp sampler2D _fp64;`, since that spec defaults
  `sampler2D` to lowp in both stages; a texture binding now honours `BindingDecl.precision` to
  spell it. Only the fp64 goldens move, and with the guard rewrite normalised away all 50
  WGSL and GLSL goldens are byte-identical to before. The docs now say what the ~48 bits rest
  on: round-to-nearest-even `f32` `+ - *`, which is hardware practice, while GLSL ES 3.00
  §4.5.1 leaves the rounding mode undefined and allows subnormal flush, and WGSL fixes no
  rounding mode.
- **A call that writes, inside a larger expression, runs in source order** (Rule 7.9, §26). A
  front-end pass, `src/compiler/ts/sequence.ts`, binds each such call (a method that changes its
  object, a helper that writes a module variable or a storage binding, an atomic) to a `let` of
  its own ahead of its statement, in the order TypeScript and WGSL evaluate it, and binds ahead
  of it an operand evaluated before it that reads what it writes: `vec2(rng.next(), rng.next())`
  is `let _seq0 = Rng_next(&rng); let _seq1 = Rng_next(&rng);` and a `vec2` of the two, and
  `rng.state + rng.next()` adds the state from before the draw. An arm of `?:` and the right
  operand of `&&` or `||` that hold one become an `if`, so the call runs only when it is chosen,
  where WGSL's `select` evaluated both arms. A call that is the whole of its statement is left
  where it is, and so is every registered example: no golden moved. What it fixes, measured
  before it: GLSL ES 3.00 leaves the order of an operator's operands open (§5.11); the algebraic
  pass folded `rng.bits() - rng.bits()` to `0u` and dropped both calls; GLSL's float `%` spelled
  a call in its operand twice; and `xs[c.n] = c.bump()` stored into different elements on the two
  targets, which evaluate the target first, and on the three CPU paths, which evaluated the value
  first. A `while` condition runs on every iteration, so it may hold such a call only as one side
  of its comparison, `while (rng.next() < 0.9)`; anywhere deeper is `TS8006` with the remedy.
  The rule is new in `docs/language-design.md`, with Rule 7.2's table naming the lowering.
- **`random` has a source, and the check that should have asked for one was reading the wrong
  thing** (§55, [#181](https://github.com/typeshade/typeshade/issues/181)). The free
  `declare function random(seed)` had no §9.3 row, no `TYPESHADE_EXTENSIONS` entry and no
  mention in any document, and `surface-names.test.ts` was green: `unaccounted()` classified by
  BARE NAME, so a free top-level function was credited to the ECMAScript MEMBER `Math.random`
  while `declaredNames()` recorded, and the classifier discarded, the declaration kind that says
  the two are different names (Rule 2.1(b)). The classifier now reads the kind: `Math` and
  `console` account for their MEMBERS, a free declaration must be a WGSL name or carry a row,
  and an unknown kind throws rather than defaulting to the permissive case. Twelve names lost
  their source when it was tightened, every one of them real and none of them new to the
  surface, and all twelve are recorded rather than removed: `random`, the five free spellings of
  a `Math` member WGSL has no builtin for (`log10`, `log1p`, `expm1`, `cbrt`, `hypot`) and the
  six free spellings of a `Math` constant (`PI`, `E`, `LN2`, `LN10`, `LOG2E`, `LOG10E`) beside
  `TAU`, which already had its row for exactly this reason. The table is 61 rows to 73, family 5
  is `mod`, `fill`, the five expansions and `random`, family 9 is the constants, and the eleven
  that are not `random` have no surface `§` of their own yet, which is now an Appendix B row
  against Rule 9.7.
- **`random`'s declaration says what its refusal says** (§55, #181). The parameter was
  `seed: number | vec2 | vec3` while the compiler answers
  `TS8003 random(seed) seed must be f32, vec2, or vec3` to a `u32`, an `i32` and an `f64`; it
  reads `seed: f32 | vec2 | vec3` now, and the hover with it. What that did NOT do is the
  measurement worth keeping: the three programs do not move into TypeScript's own checker,
  because the scalar brands are OPTIONAL properties
  (`type f32 = number & { readonly [f32Tag]?: true }`), so a `u32` is structurally an `f32` and
  the editor shows the same one `TS8003` it showed before. `vecTag` is required and carries the
  arity, which is why a `vec4` seed draws TypeScript's `2345` as well. An `f32` variable, a
  float literal and an integer literal (`random(3)`, an `f32` seed of 3.0 by Rule 5.1) compile
  exactly as before, each pinned in `src/language-service/random-seed.test.ts` together with the
  editor's silence and the reason for it. The return type is untouched: `f32` was always right.
- **What `random(seed)` actually computes is written down, including the part that is wrong**
  (§55, #181). The name was documented nowhere — zero mentions in the surface document,
  `AUTHORING.md`, `README.md` and this file — and the hover claimed "the same seed always gives
  the same value", which is true of the IR and false of a GPU. §55 gives the three seed shapes,
  the emitted text for each, the refusals, and the defect: WGSL bounds `sin` to 2⁻¹¹ absolute
  error on [-π, π] and not at all outside it, which is where a hash of
  `dot(seed, vec2(12.9898, 78.233))` lives, so moving `sin` by 2⁻¹¹ moves `random(0.5)` from
  0.9642 to 0.3306 and `random(12.)` from 0.3497 to 0.7161, and #181 measures the emitted
  expression against the f64 oracle at up to 0.8078 apart on a [0, 1) range. Nothing in the
  front end says so, which is the new Appendix B row against Rule 12.6; #181 replaces the hash
  with murmur3's `fmix32` over a counter, bit-exact on all four legs, and this change deliberately
  does not touch the lowering or `Math.random`.

- **A barrier's placement rule is the spec's, not a stricter one** (§54,
  [#161](https://github.com/typeshade/typeshade/issues/161)). `workgroupBarrier()` and
  `storageBarrier()` were refused inside any `if` or `switch` at all. What WGSL and Tint refuse
  is a branch on a value the invocations do not share: measured on Chromium 141 and 153 alike,
  a barrier under a condition on a uniform buffer value is ACCEPTED, and one under
  `if (id.x > 4u)` on `local_invocation_id` is `'workgroupBarrier' must only be called from
uniform control flow`. The rule is now the uniformity walk's verdict, which reports a barrier
  unless the control flow is PROVABLY uniform — so a kernel branching on a dispatch-wide flag
  compiles, a shape the walk cannot read keeps the refusal it had, and the code that moved is
  `TS8034` becoming `TS8052`.

- **A loop over data compiles: a `for` bound may be a runtime value, the 256-trip ceiling is
  gone, and a `while` is an open loop** (Rule 7.5, #203). A `for` still has to be counted: an
  `i32` or `u32` induction variable, a constant step and an exit that compares the variable to
  a bound. But the start and the bound may now be any integer expression the body does not
  write: a uniform field, a parameter, `a.length`, `verts.length / 3`. The loop emits as
  written on both targets, which #203 measured on Tint and on ANGLE. With a runtime part the
  compiler still checks what the header proves. A step away from the bound, or a
  multiplicative step from 0, is `TS8007`. `TS8006` covers `==` or `!=` against a runtime
  bound, a runtime-headed multiplicative step whose factor is not a whole 2 or more, and a
  bound the body writes. A constant header is still counted exactly. It has no ceiling:
  `for trip count 1024 exceeds 256.` is gone, since neither target limits a trip count and
  nothing read `MAX_LOOP_TRIPS` but the check. A `while` takes any `bool` condition. It is
  refused only as `while (true)` with no `break` or `return` of its own in the body (`TS8007`),
  where it used to need a comparison with a constant, which let `while (sp > 0)` and
  `while (i < 100000)` through by accident and refused `while (i < data.length)`. The counter
  the IR's one loop form gives a `while` is now an `i32` whatever the condition compares. It
  used to take the type of the comparison's left side, so `while (a < 4.)` emitted
  `var _w: f32`. The uniformity walk sees a runtime-bounded loop, so a barrier in a loop
  bounded by `local_invocation_index` is `TS8052`. `examples/loops-over-data.shade.ts` holds a
  uniform-bounded `for`, a stack walk and a converging `while (true)`, on the compile gate.
  An unannotated counter whose start is a non-negative integer literal takes the type of a
  `u32` bound, so `for (let i = 0; i < data.length; i++)`, the loop a TypeScript author writes
  first, compiles as written instead of `TS8003 cannot compare i32 and u32`. Checked end to
  end from the packed tarball in a fresh project: a mesh ray cast over `verts.length / 3`
  triangles, a stack walk with a converging `while (true)`, and a strided sum to a uniform
  count, compiled with `compile()`, run on WebGPU (SwiftShader), and matched to plain
  JavaScript and to the CPU oracle within 1.2e-6.
  Two user journeys carry it: a mesh ray cast over `verts.length / 3` triangles, and a tree
  walked with a stack beside a strided sum to a uniform count.
  Language design Rule 7.5 and its two §14 rows, and surface §17, change with it.

### Removed

- **The unexported `typeshadeVite()` pack transform** (`src/compiler/ts/vite.ts`). It was on no
  subpath, and it default-exported a JSON pack that dropped overrides, module variables and
  enables. `typeshade()` from `typeshade/vite` replaces it (change 0009).

- **`perInvocation<T>`, the second spelling of the per-invocation variable** (§24,
  [#83](https://github.com/typeshade/typeshade/issues/83)). #83 added it as the wrapper for
  WGSL's `var<private>`. #85 then made a plain top-level `let` that variable, because a
  module-level `let` already means "a value this run of the program owns" to a TypeScript reader
  and in a shader the run is the invocation, and kept the wrapper as an explicit alternative
  spelling. One variable with two spellings is a thing to learn and not a thing to use, so the
  wrapper is gone and the plain `let` is the whole surface. It could go without moving a byte of
  output: measured over 13 declaration shapes (scalar, vector, matrix, sized array, struct, bool,
  a negative initializer, no initializer, two names on one `let`, a helper that reads and writes
  it) and both authored examples, the two spellings emitted byte-identical WGSL and
  byte-identical GLSL for every stage, reflected the same, and gave the same answers from the
  oracle and the CPU codegen. The one difference found anywhere was the source spans, every one
  after the annotation shifted by the wrapper's own 15 characters, which is the position of the
  author's text in the author's file and not something downstream of the front end can see.
  `examples/private-state.shade.ts` and `examples/workgroup-scratch.shade.ts` write the plain
  `let` and their emit goldens did not move. Writing the wrapper is now TS8033 at the
  annotation, one sentence with the line to write instead:
  `perInvocation<T> was removed: a top-level let is already the per-invocation variable. Drop the wrapper and write let seed: u32.`
  The editor's ambient library no longer declares the name, so the hover and the `gpu` semantic
  token go with it. `workgroup<T>` stays required: workgroup memory has no TypeScript
  counterpart and no plain-`let` meaning. The rule it rests on is the language design rules'
  2.1(c) with §9.3, that a name an author can write is a WGSL name, an ECMAScript name as
  TypeScript spells it, or a reviewed row of the extension table, and a second spelling of a
  variable the surface already has is not a decision anyone reviewed; 13.7 governs the removal,
  so the §9.3 row is deleted, the Appendix A row now reads a bare top-level `let` for
  `var<private>`, and family 2's shape is that the private address space is the one with no
  spelling of its own (Rule 6.5).

### Added

- **The load-time emitter, `typeshade/emit`** (proposal 0025, step 6; design rules 11.10 and
  11.11; surface §64 and §69). `repack(manifest, { console })` emits a manifest again from the
  portable IR it carries. The program runtime takes it as a plug-in,
  `createRuntime({ emit: repack })`, so `load(m, { console: true })` records a program whose
  build did not record, as a host needs in a deployed build for one session.
  - The manifest carries the IR only on request: `packModule(m, { ir: true })` or
    `typeshade({ ir: true })`. The IR is written by `src/core/ir/portable.ts`: a callee by
    reference, one node where it is used twice, `-0`, `NaN` and the infinities kept, and spans
    only where an output reads them.
  - Emitted again, the IR gives every example's WGSL, GLSL, `reflect()`, console variant and
    manifest byte for byte.
  - Only the version that wrote the IR reads it. `repack` refuses another version's IR, naming
    both versions, and a manifest with no IR. The runtime refuses `console: true` without the
    emitter, naming the remedy.
  - The emitter's closure is 107 modules of `src/core/` and no front end or `typescript`,
    74,968 bytes minified and gzipped. `scripts/bundle-boundary.ts` holds both in CI with a
    budget of 82,500. Of what the proposal names the backends pulling in without using it:
    - the CPU runtime is gone, 3,112 bytes. Constant folding imported the CPU tier's builtin
      table, which is built when its module loads, so the whole table was bundled. It now folds
      with `src/core/scalar-arith.ts`, the arithmetic and the builtins with one correct answer,
      which the CPU tier applies too, so the fold and the oracle still agree by construction;
    - the lint engine reaches it only as `validate()`'s core rules, which every emit runs;
    - the IR builder stays, since the `f64` library is built with it when it loads. Written as
      IR, the library would be 15,862 bytes gzipped, more than the code that builds it.

- **The kernel proof's corpus, and what a nested loop dispatches** (Rule 8.22, surface §65,
  #350). `src/compiler/ts/kernel-corpus.test.ts` holds 15 loop patterns, each with the answer the
  proof must give, read in the compiler and in the editor. The accepted patterns are a stencil, a
  gather, an integer and a fixed-point scatter, a sum, a structure of arrays, two stages, a 2D grid
  written as nested loops and a 3D grid written as one flat loop. The refused ones are a read of a
  neighbour of the written array, a float scatter, an append, an outer iteration loop and a prefix
  sum. Each also runs on the CPU tier against a plain JavaScript reference. Rewrites that keep a
  pattern's meaning must keep its answer, the refusal's line and names included:
  - the bound from a parameter, or from another array of the same length;
  - a subexpression named with `const`;
  - two independent statements swapped;
  - the value computed by a helper.

  A rewrite that changes the meaning is shown to change the answer. The rewrites found #398.
  Surface §65 and `AUTHORING.md` now say that a loop nested in the dispatched one runs whole
  inside each invocation. A grid is one flat loop, `x = i % w`, when each cell should be its own
  invocation.

- **The engine journey** (proposal 0025, step 5; Rule 11.11; the gate #335 set before a reference
  engine). `journeys/engine/` is a small engine written as a host application writes one, on
  `typeshade/runtime`'s public exports alone. It has two materials that share a camera and lights,
  a shadow pass read by comparison, a render to a half-float texture and a tonemap pass. The
  camera is a `Resident` both materials bind, rewritten every frame for 60 frames. The harness
  (`kind: 'engine'`) refuses the engine on any import but `typeshade/runtime` and on any WebGPU
  call of its own. It runs the frames on a device it instruments and fails on any GPU object
  made after the first frame. It holds the last frame to a reference computed pixel by pixel in
  plain JavaScript: on SwiftShader the worst error is 0. Each check was shown to fail when broken:
  a texture made each frame, the shadow pass left out, and a buffer the engine makes itself.

- **A console line says where it ran, and a production build records when asked** (proposal
  0025, step 4; design rule 8.24; surface §64, §66 and §67).
  - Every `console.*` event the call layer or the program runtime prints starts with its tier,
    `GPU` or `CPU`, drawn as a label in a browser, then the call's file and line and the
    invocation: `GPU  particles.shade.ts:14  [3, 0, 0]  x 4.5`. The prefix is the format string
    and the event's arguments follow it, so the method stays and a label holding `%d` prints as
    written. A `console.table` prints the prefix on its own line, and the warning for calls that
    did not fit names the entry after the same prefix.
  - The call layer's CPU tier gives each event its invocation, the `global_invocation_id` of a
    dispatch or the pixel of a draw.
  - `typeshade({ console })` in `typeshade/vite` takes `'dev'`, the default and today's
    behaviour, `'always'`, which records in a production build too and says so when the build
    starts, or `'never'`, which records in neither. `TypeshadeViteOptions` is exported.

- **The call layer runs on the program runtime** (proposal 0025, step 3; design rules 8.24 and
  11.8; surface §65 and §69). `configure({ runtime })` hands the call layer a runtime, and every
  generated host function then dispatches and draws on its device; `runtime()` with no runtime
  configured wraps the device the call layer requested, so the two layers share one device either
  way. A `Resident` is a runtime binding as well as a call argument: `resident(value)` takes any
  host value, `write(value)` replaces its contents and `destroy()` frees its buffer, and a value
  both layers read is uploaded once and not again until a write. A `Texture` the runtime made is
  an image argument of a generated function on WebGPU; the WebGL2 path refuses it with a
  `TypeError` that says so. `typeshade/runtime` is now 10,151 bytes minified and gzipped, still
  inside its budget.

- **A shader module imports a package's by the package's name** (change 0024; Rules 3.9 and 3.2,
  surface §68 and §64, roadmap X6). `import { fbm } from "shade-noise"` in a `"use typeshade"`
  file finds `shade-noise` in `node_modules` from the file's directory up and reads the shader
  module its `package.json` publishes under the `typeshade` condition of `exports`, beside the
  JavaScript it publishes for hosts. `compile()`, the Vite plugin, `tshc check`, `tshc sync` and
  the language service resolve it by one rule, `resolveSpecifier` in
  `src/compiler/ts/specifier.ts`.
  - `exports` is read as Node reads it: a string target, subpaths with `*` patterns, an array's
    first valid target and `null` blocking a path, with the conditions `typeshade`, `import` and
    `default` tried in that order. Without `exports`, a subpath names a file of the package by
    the relative rule, and the name alone is refused with the file to write.
  - `readDocument` is asked for each `package.json` too, so a host that reads from disk follows a
    package with no change. A host that serves only files that begin with the directive serves
    `package.json` as well.
  - A program holds one copy of a package version, keyed by its name, its version and the file's
    path in it, however many paths reach it; the language service gives TypeScript the same
    `packageId`. Two versions are two copies, and a helper the module renames is named for its
    package and file, `shade_noise_noise_hash`, then `shade_noise_noise_hash_2`.
  - `TS8072`'s sentence for a package ("… is a package, and a shader module imports only a file
    of its own program …") is gone. A package no `node_modules` holds, a subpath `exports` does
    not name or blocks, the name alone of a package with no `exports`, a package's file that does
    not begin with the directive, a `#` specifier and a specifier that is neither relative nor a
    package name each have their own sentence (surface §68's table).
  - `tshc sync` compiles each module under its full path, so a package installed above the
    working directory is found; an error is still printed relative to it.
  - The README's `tsconfig.shade.json` sets `customConditions: ["typeshade"]`, so plain `tsc`
    reads the package's shader module too. Without it, measured on a package that publishes
    `dist/index.js` under `default`, the import is `TS7016` and a subpath only `typeshade` names
    is `TS2307`.
  - The import journey installs a packed shader package with npm, `journeys/_shade-package/`, and
    calls a function of it through a module that imports it by name.

- **The program runtime, `typeshade/runtime`** (proposal 0025, step 2; design rules 11.7 and
  11.11; surface §64 and §69). A host loads a compiled program's manifest and runs it on WebGPU:
  `createRuntime({ device })` on the host's device, or with no device on one it requests with the
  features `programs` need; `rt.load(manifest)`, which refuses another schema and a missing
  feature; `program.compute(entry)` and `program.render(state)`, cached pipelines laid out from
  the manifest; bindings by the source's names, a plain value packed by its layout into buffers
  the runtime reuses, a `Texture` or `Sampler` it makes, or the host's own GPU objects; `rt.frame()`
  with `dispatch()` and `pass()`, or the host's encoders with `rt.submit(encoder)`; and the
  recorded console, read back at the submit and handed to a sink or the console. A refusal names
  the entry, its line and the binding. The subpath imports nothing of the compiler, which
  `scripts/bundle-boundary.ts` holds in CI with a size budget: 26 modules, 9,493 bytes minified and
  gzipped. The op library generated modules import moves to `typeshade/runtime/internal`, still
  not API; `typeshade/runtime` keeps exporting `resident` and `configure`. The compile gate
  dispatches every compute entry of the examples through the runtime from its module's manifest,
  and each written value equals the call layer's on WebGPU.

- **A compiled program has a manifest, with a version** (proposal 0025, step 1; design rules 6.8
  and 11.10; surface §64 and §69). `packModule(m, options)` returns schema 1: `schema` and
  `compiler`, the version that wrote it; each binding with its `resource` in `reflect()`'s words,
  the `stages` that reach it, and a buffer's byte `layout` with every offset, size and stride
  under its `rule`, the `_fp64` guard among them; each entry with its `workgroupSize`, its
  `inputs` and `outputs` with their interpolation, the `bindings` it reaches and writes, a vertex
  entry's `vertex` buffer and its `line`; `overrides` and `features`; with `{ console: true }` the
  recorded variant; and `gl`, how the WebGL2 tier draws each full-screen fragment entry, and a
  storage array's `dataTexture`. The fields `packModule()` always gave keep their meaning. The
  builder is `src/core/manifest.ts`, which imports no TypeScript. A module's host import has a
  default export, its manifest, typed `Pack` in the host view; a bundle that imports it alone
  carries no CPU tier. `reflect().vertex` now reports the tightly packed layout the manifest
  carries, and the located fields of a struct parameter, where it gave std430-aligned offsets for
  loose parameters only (for `f32`, `vec3`, `vec2`: 0, 4, 16 and a stride of 24, where it said 0,
  16, 32 and 40).

- **A kernel function over doubles runs on the GPU** (change 0013, the last part; Rule 8.22,
  surface §65). A kernel function that takes an `f64` or an `array<f64>` now lowers and
  dispatches on WebGPU. Each double is two `f32`s in the buffers, and the runtime binds the
  module's `_fp64` guard.
  - An `f64` or `vecNf64` reduction folds by the same 256-wide tree, with the emulation's add,
    min and max. Its partials are `f64`s the runtime joins.
  - `min` and `max` start from the largest finite `f32`, the emulation's range, since Tint takes
    no infinity as a literal.
  - The CPU tier computes each double natively, so the tiers agree to about 2^-44, not bit for
    bit.
  - In the import journey, `dstats` (a map, a sum and a min over 70 000 doubles, WebGPU
    required) matches the double reference to 2.2e-14 in each element and 1.8e-15 relative in
    the sum.
  - The one refusal left was "an emulated f64, which a later part of change 0013 folds", and it
    is gone.

- **An emulated `f64` crosses the host boundary** (changes 0013 and 0016, the f64 split; Rules
  8.21 and 8.24, surface §65 and §67). The host passes an `f64` binding as a `number`, a
  `vecNf64` as a tuple, and an array of either as a `Float64Array`. The WGSL and the GLSL hold
  each double as two `f32`s, `hi` and `lo`, and a `vecNf64` as a plane of each. The runtime
  splits the caller's doubles into them and joins them back.
  - The runtime binds the `_fp64` guard of a module that emulates `f64`: a texel of 1.0, on
    WebGPU, and on WebGL2 where the program reads it. The host never passes it.
  - A `@compute` entry, a full-screen draw and a kernel function in such a module are no longer
    `never`. Each was refused with "waits for change 0013's f64 split".
  - The CPU tier computes each `f64` as a JavaScript double. A kernel function that takes one
    runs there until the next part of 0013 dispatches it on the GPU.
  - In the import journey, WebGPU results are within 7.4e-15 of the double reference. A band
    that an `f32` would smear draws the same on WebGPU, WebGL2 and the CPU tier.
  - A `matNxN<f64>` binding has no host value yet.
- A kernel function that writes a texture waits for #204's image (0013's decision 5, amended).
  Surface §65's "Not yet" says so.

- **The compile gate calls every entry of the examples on every tier** (change 0016, Rule 8.24).
  - The new leg, `scripts/entry-calls.ts` with its page half `scripts/entry-calls-page.ts`,
    bundles each `.shade.ts` example's generated host module with `typeshade/runtime`.
  - In the gate's Chromium it calls each `@compute` entry on WebGPU and on the CPU tier, and
    draws each full-screen `@fragment` entry on WebGPU, WebGL2 and the CPU tier. Each tier is
    compared with WebGPU.
  - A tier an entry has no form for is printed as skipped, with the reason.
  - Coverage: 9 compute entries (3 of them WebGPU only, through a barrier) and 10 fragment
    entries. Today every one matches WebGPU exactly.
  - With the leg in place, proposal 0016 is implemented.

- **A draw reads a `Resident`** (change 0016; Rules 8.21 and 11.8, surface §67).
  - A full-screen `@fragment` entry's storage array with no size may be a `Resident`, as a
    compute entry's may.
  - A draw that reads one runs among the kernel and entry calls, in the order they were made. It
    draws what the calls before it wrote, and a call made after it writes after the draw.
  - WebGPU binds the handle's device buffer, so a kernel function can compute an array that a
    draw shows without leaving the GPU. The CPU tier reads the handle's copy, brought up to date
    first.
  - A `Resident` for any other binding is a `TypeError`.

- **A `@compute` entry takes a `Resident`, queues, and follows `configure`** (change 0016; Rules
  8.24 and 11.8, surface §67).
  - A storage array binding with no size may be a `Resident`, 0013's handle. On WebGPU it is
    bound as the buffer it already has on the device, and nothing is read back until
    `await r.read()`. So one entry's output can be the next one's input without leaving the GPU.
  - When every binding the entry writes is a `Resident`, the host view's first signature returns
    `void`, and the call only queues.
  - Entry calls run in the same order as kernel calls, so the two can share a handle.
  - `configure({ prefer })` orders and restricts the entry's tiers, WebGPU and the CPU. A list
    that leaves only WebGL2, which has no compute stage, throws, naming why.
  - A `Resident` for a sized or non-storage binding, or one handle passed as two bindings, is a
    `TypeError`.
  - A misspelled binding in the bindings object is now `TS2769` (no overload matches) rather than
    `TS2353`, as it is for a kernel function.

- **The determinism report lists a kernel function's floating-point reduction** (change 0013;
  Rule 7.2, surface §38 and §65). `compile().determinism` gains the kind `order`: an `f32` or
  `f64` sum or product that a kernel function's accepted loop reduces. Every tier folds it in the
  256-wide tree, so it has one answer everywhere, but that answer is not the one the loop's
  sequential order gives. The row is listed under the function, after its own operations. A
  reduction by `min` or `max`, on integers, or in a loop that stays on the CPU is not listed.
  `DeterminismKind` gains `'order'`, and `DeterminismAccuracy` excludes it, as it excludes
  `'emulated'`.
- **A kernel function runs on WebGL2** (change 0013, part 8; Rule 11.8, surface §65). Where there
  is no WebGPU, or with `configure({ prefer: ['webgl2'] })`, a function whose every loop writes one
  array of `f32`, `i32` or `u32` at exactly `i` runs each loop as a fragment program: one pixel of
  an `R32UI` target per iteration, the arrays it reads as data textures, its scalars as uniforms,
  through the same compute→fragment lowering the compute runner uses. The target starts out
  holding the array, so a `continue` leaves its element as it was. Any other loop goes on to the
  CPU tier, with the reason in the tier error. The import journey renders the terrain and runs a
  map with a `continue` with WebGL2 required, in Chromium, and the compile gate links each
  kernel's WebGL2 program.

- **A `"use typeshade"` file imports what another one exports** (change 0022; Rules 3.9 and 3.2,
  surface §68). `import { fbm } from "./noise.shade.ts"` compiles on every path: `compile()` reads
  each import through a new `readDocument` option (with `resolveImport` beside it, the rule the
  language service resolves by), the Vite plugin and `typeshade sync` read from disk and the
  plugin watches what it read, `typeshade check` checks an imported module under its own path,
  and the editor's TypeShade half analyses the program its TypeScript half already read. Any
  top-level declaration can be imported (functions, generic ones included, classes, enums,
  constants, bindings, module variables, namespaces), by name, as a type, through `import * as`
  or a re-export. The file and what it imports are one module, holding what the file reaches and
  none of an imported file's own entry points; each file keeps its own scope, so two private
  `hash` helpers are two functions, the second emitted as `b_hash`, and an entry point, a binding
  or an override keeps its name. A mistake in an imported file is reported at that file. An import
  the compiler does not follow is the new `TS8072` on the import, and the use of its names says
  nothing more; before, every public path compiled one file, and a call into another was
  `TS8004`. A package import (roadmap X6) is `TS8072` too.
- **The particles journey is a loop** (change 0013, part 7). Its `step` is a kernel function over
  `array<Particle>` with the simulation's settings as a struct argument: no `@compute`, no
  `global_invocation_id`, no binding and no packing, and the host hands it plain objects. The
  harness gains a `kind: 'kernel'` run, which it checks on the CPU oracle; the import journey
  steps the particles 20 frames on WebGPU on a `resident` array, which only queues until its one
  read, against the same reference.

- **Four examples of a loop that becomes a kernel** (change 0013, part 6, surface §65).
  `loop-kernel` is the roadmap's terrain, `loop-reduction` a sum, a mean and a variance, and a
  histogram, `loop-struct-array` the particle step over `array<Particle>`, and `loop-on-cpu` one
  loop the proof refuses per rule (R1 to R6), each carrying its `TS8070` warning; the module still
  compiles. `examples/loop-examples.test.ts` holds every kernel function of the four to one answer
  on the CPU tier and the oracle, reductions included, and the compile gate now also hands Tint the
  WGSL each kernel function lowers to.

- **`resident` and `configure`: a kernel function's arrays stay on the device, and the caller
  orders the tiers** (change 0013, part 5; Rules 8.21 and 11.8, surface §65). `resident(array)`,
  from `typeshade` and `typeshade/runtime`, wraps a typed array or an array of objects once; a call
  on WebGPU uploads it the first time and binds the same buffer after, reading nothing back, and
  `await dev.read()` returns a new array of what it holds. A call whose written arrays are all
  resident and that returns nothing is typed `void` and only queues; kernel calls run in the order
  they were made, and a queued call's error is thrown by `read()`. `configure({ prefer })` sets the
  order of WebGPU, WebGL2 and the CPU tier; a list of one makes that tier required, and a call it
  cannot run on throws, naming why. With two signatures, a wrong array at a kernel call is `TS2769`
  in `tsc` where it was `TS2345`. The import journey renders into and reduces over resident arrays
  on WebGPU in Chromium.

- **A kernel function's scatter runs on the GPU by atomics** (change 0013, part 4; Rules 7.2 and
  8.22, surface §65). A loop the proof accepts that adds into an integer array at an index it
  computes, `bins[k] += 1` (and `&= |= ^=`, `min`, `max`), lowers to `atomicAdd(&bins[k], 1u)` on
  an `array<atomic<u32>>` binding, the same bytes as the caller's `Uint32Array`, which comes back
  with the counts added. The import journey builds a 64-bin histogram of 300 000 values on WebGPU
  in Chromium and matches the reference exactly.

- **A kernel function's reduction runs on the GPU, in one order on every tier** (change 0013,
  part 3; Rules 7.2 and 8.22, surface §65). `s += x`, `s *= x`, `min`, `max` (and `& | ^` on
  integers) in a loop the proof accepts are folded as the GPU folds them: each iteration from the
  operator's identity, 256 at a time by the workgroup tree, then the partials the same way until
  one is left. On WebGPU that is the loop's dispatch and one more per level of partials, and the
  function's `return` runs on the CPU tier with what they folded, so `await total(img)` returns
  the sum; the CPU tier, the oracle and the generated CPU code run the same tree
  (`core/kernel-tree.ts`), so a sum is the same bits on every tier, where the sequential reading
  differs in the last places. An `f32` `min` or `max` starts from the largest finite `f32`, since
  WGSL refuses an infinity in a constant expression. The import journey sums 300 000 `f32`s on
  WebGPU in Chromium and gets the tree's bits.

- **`console.table` in a shader** (§66, design rule 11.9, `changes/0019-console-table.md`). It
  takes one value (an array, a struct, a vector, a matrix or a scalar) and the host prints it with
  its own `console.table`: an array of structs as a row per element. A matrix is delivered as its
  columns, so `console.table(m)` of a `mat4x4f` is four rows of four; `console.log` keeps the flat
  form. It is recorded on WebGPU under `console: 'gpu'` like the other methods, and a stepped
  debug session delivers it too. The editor completes it after `console.`, and the host's second
  argument, the columns to show, is `TS8099` with the remedy.

- **A host file calls a kernel function through the import, and its loops run on the GPU**
  (change 0013, part 2; Rules 8.20 to 8.23, surface §64 and §65). `await render(k, 512, img)`
  dispatches each loop of `render` on WebGPU, one invocation per iteration, and fills `img` in
  place: the plugin lowers a kernel function whose every loop the proof accepts as a map to one
  `@compute` entry per loop, with its scalar parameters in a uniform and its arrays as storage, and
  a range function the call runs first for each loop's start and trip count. Before anything runs,
  the call checks each array against the indices a loop writes and refuses one too short, naming
  both numbers. A function that does not lower (a reduction, a refused loop, a `bool`, a module
  binding) and every call where there is no WebGPU run on the CPU tier, and the view's comment says
  why. The import journey calls three kernel functions on WebGPU in Chromium.
- **A kernel function, whose loops the compiler proves independent** (change 0013, part 1;
  Rules 7.5, 8.6, 8.8, 8.22 and 8.23, surface §65). An exported function that takes an array with
  no size, `render(k: vec4, size: u32, out: array<f32>)`, is a kernel function: its array is the
  caller's storage, written in place (`out[i] = …`) and sized at run time (`xs.length`), which
  `TS8018` and `TS8032` refused before. Each `for` at the top level of its body is proved
  independent (R1 to R6 of #252): a map at `a*i + c`, row-major or a texel, a reduction
  `s += x`, `s = max(s, x)`, or an integer scatter `bins[k] += 1` is accepted, and any other loop
  runs on the CPU with a warning, `TS8070`, that names the line and the author's names and gives
  the remedy, in the compiler and in the editor. The IR `for` carries the counted fact the front
  end proved (`counted`), and `FuncDecl` the `kernel` mark every backend reads to leave the
  function out of what it emits. A kernel function runs on the CPU oracle; its call through the
  import, which dispatches the accepted loops on the GPU, is the next part.

- **A debug session delivers the `console` calls it steps over** (§66,
  `changes/0018-debugger-console-sink.md`). `startDebugSession(m, entry, args, { consoleSink })`
  hands each call to the sink when the step that runs it runs, and nothing at a step that skips
  it; `startDebugSessionFromConfig(m, config, { consoleSink })` takes the sink beside the JSON
  launch configuration. An event is the one `compile().eval` delivers for the same entry and
  arguments, labels, span and `invocation` included. Without a sink a session behaves as it did.

- **`console.*` in an entry a host calls prints from the GPU in `vite dev`** (change 0016, part
  3; Rule 8.24, surface §67). The plugin compiles with the console recorded (0014) in `vite dev`,
  and the runtime reads the `_console` buffer back after each dispatch or draw and prints the
  events in the CPU tier's order; a production build records nothing. An entry's pipeline layout
  is now written out from its bindings, so a binding the optimizer stops using (a read only a
  dropped `console.*` call made) still binds. The import journey also runs the particles and
  plasma journeys' programs through the import, against their own references.

- **A host file draws a full-screen `@fragment` entry into a canvas through the import** (change
  0016, part 2; Rules 8.20, 8.21, 8.24 and 11.7, surface §67). `fs(canvas, { frame })` draws one
  frame with a full-screen triangle the runtime supplies, on WebGPU, then WebGL2, then the CPU
  tier, and the promise resolves at submission. The entry reads no builtin but `position` and
  `front_facing` and writes one `@location(0)` `vec4`. The first draw into a canvas decides its
  tier, and `position` counts rows from the top on every tier: the WebGL2 tier draws into a
  framebuffer and copies it upside down. A `texture_2d<f32>` binding takes an image source and a
  `sampler` takes `{ filter?, address? }`, for a draw and for a compute entry, on the GPU tiers.
  The import journey draws two entries on all three tiers in Chromium and holds each frame to the
  reference.
- **A host file calls a `@compute` entry through the import, and it runs on the GPU** (change
  0016, part 1; Rules 8.20, 8.21, 8.24 and 11.7, surface §67). `await step({ sim, particles }, 4)`
  dispatches the imported entry as written over four workgroups on WebGPU, with a device the
  runtime requests on first use, and reads every storage binding it writes back into the
  caller's values in place: a typed array element by element, an array of structs object by
  object. The bindings object is typed exactly in the host view, one property per binding the
  entry reaches. A runtime-sized array of scalars or vectors is a `Float32Array`, `Int32Array` or
  `Uint32Array`, padded to the WGSL stride by the call, and a written one-scalar binding is a
  typed array of length one. The plugin writes the WGSL and each binding's byte layout into the
  generated module at build time, so the bundle still ships no compiler. Where there is no
  WebGPU, as in Node, the entry runs on the CPU tier, invocation by invocation, and equals the
  interpreter's own dispatch; an entry that reaches a barrier needs WebGPU and says so, naming
  the barrier's line. The import journey now also calls two entries in Chromium on WebGPU from
  the packed tarball. A texture or sampler binding, a fragment entry, `Resident` and
  `configure` come later (0016 part 2, and 0013).

- **A host file imports a `.shade.ts` and calls its helper functions, on the CPU** (change 0009,
  roadmap item 16 first half; Rules 3.8, 8.20, 8.21 and 11.7, surface §64). Nothing here runs on
  the GPU: an entry point is `never` to the host until the second half of item 16 (16b). With `typeshade()` from the new
  `typeshade/vite` subpath in `vite.config.ts`, an ordinary `.ts` file writes
  `import { height } from './terrain.shade.ts'` and calls `height([0.5, 0.5], k)`. The call runs
  the module's own code on the CPU tier, the oracle's generated code at `f32` precision, written
  into the bundle as module code with no `new Function`. That code runs over the op library in
  `typeshade/runtime`, a subpath only generated modules import and which is not API. Host values
  are plain, and each argument is checked and converted (a `TypeError` names the function, the
  parameter and its type). A result aliases no argument, and the call is synchronous.
  A host can call an exported function that is not an entry point, not generic, takes no
  function, has a host value for each parameter and its result, and reaches no binding, no
  workgroup variable and no GPU-only builtin. Constants and enums are values, and structs are
  types. Every other export is declared `never` with the reason. `tsc` reads a generated host
  view, `name.shade.typeshade.ts`, through two lines of the host `tsconfig`
  (`moduleSuffixes: [".typeshade", ""]` and an `exclude` of the shader sources). The plugin
  rewrites the view as the module changes, and the new `typeshade sync` (`--check` to verify)
  writes every view before `tsc` runs on a clean checkout. A `.ts` that begins with the
  directive under another name is refused with the rename, and a module that does not compile
  fails the build with its `TS80xx` diagnostics. `bun run gate:journeys` gains the import
  journey: the tarball in a fresh Vite project, `tsc` clean and a wrong call caught,
  `vite build`, and Node running the bundle against a plain-JavaScript reference.

- **The `gpu-console` example and the `console-log` journey** (§66, `changes/0014-gpu-console.md`,
  now implemented). The compile gate hands Tint the WGSL of every example that logs twice, as
  written and under `console: 'gpu'` (`gpu-console+console`), and the journey gate runs a logging
  kernel from the packed tarball on WebGPU: the 163 lines `decodeConsole` reads back equal the
  CPU run's and the host's plain-JavaScript ones. A journey run takes a `console` field for it.

- **`console` calls reach the host from WebGPU, when the compile asks** (§66, design rules 6.11
  and 11.9, `changes/0014-gpu-console.md`; roadmap 0.2 item 6). `compile(src, { console: 'gpu' })`
  makes the WGSL record each `console.*` call a compute or fragment entry reaches, in one storage
  buffer the compiler binds, `_console`, at group 0 past the module's bindings (the `_fp64` rule).
  `result.console` gives the slot and the table of calls. `decodeConsole(words, result.console)`
  turns the buffer the host copies back into the `ConsoleEvent`s the CPU sink receives, ordered
  as the CPU runs a dispatch, each with its `invocation`. A call reserves its words with one
  `atomicAdd`; one that does not fit the buffer, whose size is the host's, is dropped whole and
  counted. `reflect(m, { console: 'gpu' })` lists the buffer. Measured on Tint and SwiftShader in
  Chromium 141: 331 events of a kernel decoded equal to the CPU's, invocation ids included; a
  fragment's helper and discarded invocations write nothing; a vertex stage that reaches the
  buffer is refused by Tint, so such a call is a new `TS8071` warning, as are an argument with no
  fixed size and a stage that already binds eight storage buffers. The default, `'cpu'`, moves no
  emitted byte, and GLSL ES 3.00 records nothing.

- **A string literal argument of a `console` call is a label** (§66, design rule 7.8,
  `changes/0014-gpu-console.md`). `console.warn("large value at", gid.x, y)` compiles; it was
  `TS8099 A string has no GPU representation`. The label never reaches a target: it is kept on
  the host, and the event the sink receives carries it where it was written
  (`["large value at", 136, 272]`), on the interpreter, the generated CPU code and the stepper
  alike. `ConsoleEvent.args` is `readonly (string | CpuValue)[]`, and the IR's `call` node gains
  an optional `labels` field, the arguments in the order written. A template with a value in it
  is still refused, now once and with the arguments to write (`TS8013 … Pass the text and the
value as two arguments: console.log("x =", x).`), where it drew a second `TS8099` about the
  same template. The editor's `Console` takes what the standard one does, so a label, a struct,
  an array and a matrix draw no error there either; the compiler already took the last three.
  WGSL and GLSL emit no byte more. The WebGPU half of 0014 is not in this entry.

- **`typeshade check`: the editor's answer and the backends', from the command line** (Rule
  12.7, Rule 12.3). The package gains a `typeshade` command whose `check` reports, for every
  `*.shade.ts` under the given paths, the language service's merged list (TypeScript over the
  ambient lib, with the false positives it filters, and the TypeShade front end) together with
  what `compile()` adds that the service never computes: a WGSL emitter that throws (`TS8015`,
  an error) and a GLSL ES 3.00 shortfall on a render module (`TS8015`, a warning). It exits 0
  with no error, 1 with one and 2 when it cannot run, and prints `tsc --pretty`'s layout
  without colour (`--format text`), one line per diagnostic (`--format short`) or the report as
  versioned JSON (`--format json`); `--deprecations` adds `TS8053`. Each file is analysed on its
  own, so two `"use typeshade"` files with no import or export, which TypeScript reads as
  scripts sharing one global scope, do not report each other's names. Measured over the 73
  `.shade.ts` examples: no error and 5 warnings, each a GLSL shortfall `compile()` also reports,
  where plain `tsc` configured as the README describes reports 542 errors on the same files,
  none of them real. It is the check CI and a coding agent should run, since an agent treats a
  compiler's errors as the truth and rewrites correct code to silence false ones. The npm
  tarball runs `dist/src/cli/bin.js` under Node (`scripts/publish-manifest.ts` derives the `bin`
  by the rule it applies to `exports`); this tree and a submodule run
  `bun src/cli/bin.ts check <paths>`. What it inherits from the service it inherits whole: an
  import from another shader file is `TS8004` (#187). The check is exported from
  `typeshade/language-service` as `checkDocuments`, and as `checkOpenDocument` for a tool that
  keeps its own service, so the MCP server in typeshade/vscode-typeshade can call it rather than
  keep a copy that could drift (Rule 12.7).

- **An array's `map`, `forEach`, `some`, `every` and `reduce` take a function and run as
  TypeScript runs them** (Rules 2.1, 7.2 and 8.18; surface §63, new, and §14; proposal 0005).
  Every method of an array was refused with `TS8099` and the advice to use a fold. The five now
  compile on an `array<T, N>`, and all but `map` on a runtime-sized storage array. Each call is a call of a function of the module made once for each
  array type and function handed over, a counted loop over the indices (Rule 7.5) that hands the
  function the element, its `i32` index and the array: `xs.map(sq)` calls `array_map_sq(xs)`, and
  a call stands in an argument, beside `&&` or in a loop's condition. The function is handed over
  as Rule 8.18 hands one, by its name or as an arrow function written in the call, and what it
  captures the loop takes and passes on, by reference where it writes it. The array is read as it
  goes, as TypeScript reads it: a binding, a module variable or a module constant in place, a
  variable the function captures through the one reference both use, so
  `xs.forEach((x, i) => { xs[i + 1] += x; })` adds each element into the next, and any other
  array by value. `some` and `every` stop at the element that decides them, and `reduce`'s running
  value takes its type from the function's first parameter or from the value to start from.
  Refused, each with the fix: the other methods of `Array.prototype`, whose message names the
  five and `for (const x of xs)`, `map` on a runtime-sized array, `reduce` with no value to start
  from on one, a function that takes a runtime-sized array, a `thisArg`, and every refusal Rule
  8.18 makes of a function handed over. The editor types the five: `interface Array<T>` declares
  them with a `this` of `array<T, N>` and `index: i32`, and `array<T, N>` picks them through
  `ArrayOps`. `src/compiler/ts/array-methods.test.ts` holds WGSL, GLSL ES 3.00, the CPU oracle,
  the codegen and the debugger to one value for each; `examples/array-methods.shade.ts` joins the
  compile gate, and the light-list journey runs them over a storage buffer on WebGPU.
  `src/compiler/ts/array-hof.ts`, a sketch of a free `map` and `reduce` that nothing imported, is
  gone.

- **A method, a static method, a constructor, a field that holds a function and a local function
  take a function, as a function of the file does** (Rule 8.18; Rules 7.2 and 8.10; surface §14
  and §26; proposal 0002). A parameter of function type on any of them was refused with
  `TS8020`, since only a function declared at the top of the file or of a namespace could take
  a function. Each is now compiled once for each set of functions its calls hand it, as a function of the
  file is: `s.each(sq)` calls `Swarm_each_sq(s)`, `new C(sq)` calls `C_new_sq()`, and a local
  `twice` handed an arrow function calls `run_twice_run_f(k, x)`. A copy of a method takes its
  object as the method does (Rule 8.10), and a copy of a local function its own captures. A
  variable both the copy and the function handed over reach is one parameter, by reference
  where either side writes it: a variable both capture, and the object the method is called on
  when the function handed over writes it. So `w.sixteen((i) => { w.x += … })` is
  `Walker_sixteen_walk_step(&rng, &w)`, and the steps move the walker `sixteen` reads, as in
  TypeScript. A call through `super`, an inherited method and a parameter handed on to another
  method copy the same way. Still refused, each with the fix: a parameter of function type on
  an accessor, whose value an assignment gives it, and on an entry point (`TS8020`), and a call
  that would take two references into one variable, one of them written, which WGSL's alias
  analysis refuses (`TS8099`). `src/compiler/ts/higher-order.test.ts` holds WGSL, GLSL ES 3.00
  and every CPU path to one value for each place and for the shared variable;
  `examples/higher-order.shade.ts` draws a ring of dots through a method, and the random-walk
  journey's `sixteen` is a method of `Walker`.

- **A setter with no type takes the type its getter's body returns** (Rule 8.19; surface §14
  and §26; proposal 0003). `get x() { return this.v * 2.; }` beside `set x(n) { this.v = n / 2.; }`
  was `TS8002 The setter "Gauge.x" needs a type for "n": write "set x(n: T)", or give the getter a
return type.` The value now takes what the getter returns, written or said by its body, as
  TypeScript types it: `fn Gauge_set_x(self_: ptr<function, Gauge>, n: f32)` on WGSL and
  `void Gauge_set_x(inout Gauge self_, float n)` on GLSL ES 3.00, for an instance and a static
  pair. An assignment that needs the type before the getter's body is lowered lowers it first,
  from any body and with the setter above its getter. Still refused with `TS8002`, once: a
  setter whose value has no type and no getter (TypeScript's implicit `any`), where an
  assignment to it used to add `TS8022 Unknown field` as well, and one beside a getter that
  returns nothing. `examples/inferred-returns.shade.ts` sets its orbit's size through such a
  pair; `src/compiler/ts/return-inference.test.ts` holds every CPU path to one value and to the
  program that writes the types.

- **A function that writes no return type returns what its body does, as TypeScript infers it**
  (Rule 8.19, new; Rules 7.2 and 8.16; surface §14 and §26). A helper with no annotation was
  `void` beside a `TS8021` "defaulting to void" warning, so one that returned a value was a type
  mismatch at every call; a local arrow function with an expression body was `"f" returns a
value straight away, so it needs a return type`, a getter with none `The getter "C.y" needs a
return type`, and a field that holds a function with an expression body refused the same way.
  A function of the file or of a namespace, a local function, each instance of a generic
  function and of a function that takes a function, a method, a getter and a field that holds a
  function now take the type of their first `return` with a value, and the ones after it are
  typed against it as against a written type. A call that needs the type before the body's turn
  lowers that body first, so a function may be called above its declaration and from another
  file. An arrow function whose expression body is an assignment, `++`, `--` or a call of a
  function that returns nothing runs it as a statement; a method whose every `return` is
  `return this` chains as one written `this` does. A call cycle, whose type would wait on
  itself, is refused as one, once, with its path; so are returns of two types, a bare `return`
  beside a value, and a default parameter value that calls such a function. The warning is
  gone. `src/compiler/ts/return-inference.test.ts`
  holds WGSL, GLSL ES 3.00 and every CPU path to one value for each form and each form to the
  program that writes its types; `examples/inferred-returns.shade.ts` joins the compile gate.

- **A function takes a function, and a call hands one over by its name or as an arrow function**
  (Rule 8.18, new; surface §14). `f: (x: f32) => f32` was `TS8002 Unsupported type syntax`, and an
  arrow function written as an argument `TS8099 Unsupported expression`. A function whose parameter
  has a function type, written out or through a type alias, is now compiled once for each function
  its calls hand it, as a generic function is once for each set of type arguments: `apply(sq, x)`
  calls `apply_sq(x)`, in which `f(x)` is `sq(x)`. A call hands a function over by its name (a
  module function, a local function, or a parameter of function type handed on) or as an arrow
  function or a function expression written there, which is a local function of the calling body:
  it takes its types from the parameter's type, may leave parameters off at the end, and reads and
  writes the variables around it (Rule 8.17), which the copy takes and passes on,
  `repeat3_run_body(&s, k)`. An arrow function whose type returns `void` runs an expression body
  as a statement, `() => n += k`. The folds `any`, `all`, `none` and `zip` take an arrow function
  the same way, and the one `zip` is handed returns what its body does; `sum`, `none` and `zip`
  join the §9.3 extension table, and the editor's ambient declarations gain every array fold, each
  of which it underlined before (TS2304, TS2554). A generic function a namespace declares can be
  called by its qualified name, `N.pick(a, b)`, which was `"N" has no function "pick"`. A function
  that does not fit, a choice made at run time, a parameter of function type on a method, a
  constructor, a local function or an entry point, a function type anywhere else, and copies that
  would never end are refused, each with the fix. `src/compiler/ts/higher-order.test.ts` holds WGSL,
  GLSL ES 3.00 and every CPU path to one value for each form; `examples/higher-order.shade.ts`
  joins the compile gate.

- **A local function reads and writes the variables around it, as a TypeScript closure does**
  (Rule 8.17, new; Rule 8.8; surface §14). A local function that read a name from the body
  around it was `TS8099 "f" reads "k" from the function around it. … Pass "k" as a parameter.`,
  and a `function` declaration inside a body was an unsupported statement. Each variable a local
  function reads from a function around it is now a parameter the emitted function takes ahead
  of its own, and every call passes it: by value while nothing writes it, and by reference once
  the function, or a local function it calls, writes it, `fn run_inc(n: ptr<function, f32>, k:
f32)` called as `run_inc(&n, k)` in WGSL and `void run_inc(inout float n, float k)` in GLSL
  ES 3.00. `this` in an arrow function is the method's object, written through as the method's
  own `this` is (Rule 8.10); a `function` declaration is hoisted; a local function in a method,
  and one in a generic function, made once per instance, compile where each was "Unknown
  function" at its call; and a fold's
  callback (`any(xs, near)`, `zip(xs, ys, f)`) passes what it captures to each call. A call at a
  point where a variable the function reads is not declared yet is refused, as TypeScript throws
  there, and a function named as a value (`const g = f`) is refused where it was "Unknown
  identifier". `src/compiler/ts/closures.test.ts` holds the oracle and the codegen at both
  precisions, the debugger, and the oracle over the optimized module to one value for each form;
  `examples/closures.shade.ts` is in the compile gate.

- **A path tracer example** (`examples/path-tracer.shade.ts`). Four spheres with diffuse and
  emissive materials, eight bounces as an iterative loop with an early `break`, cosine-weighted
  sampling from `random(seed)`, a constant array of structs as the scene, and sixteen paths per
  pixel, tone-mapped. It compiles with no diagnostic on both targets and in the editor, passes
  the compile gate's Tint, WebGL2 and render-pipeline legs, and renders on WebGPU (measured on
  Tint with SwiftShader). Writing it found what #203 (loop bounds) and #204 (multi-pass
  rendering) now ask to decide.
- **`grad(m, fn, param)` differentiates a function in forward mode** (roadmap 0.7 item 18). It
  is an IR → IR pass exported from `typeshade`: it adds `<fn>_d_<param>`, which takes `fn`'s
  arguments and returns the derivative of its result, and a `<g>_jvp` helper for each function
  the parameter reaches through a call. Every `f32`, float vector and float matrix carries a
  tangent beside its value; `if`, `switch` and `for` keep their primal conditions; the
  component-wise builtins, `dot`, `cross`, `length`, `distance`, `normalize`, `reflect`,
  `transpose`, `mix`, `smoothstep`, `pow` and `atan(y, x)` have their textbook rules; and
  `floor`, `ceil`, `round`, `trunc`, `sign` and `step` differentiate to zero. A vector parameter
  takes `{ direction }` and gives the directional derivative. Anything else the parameter
  reaches, a texture sample, `refract`, a struct or an array that would carry the derivative, a
  module variable written with it, is refused with the new `SD0118`, naming it, rather than
  given a zero derivative. Every rule is checked against a central finite difference on both
  CPU modules, and the generated functions for three modules covering every rule compile on
  Tint and on ANGLE. `grad` is a host API: no `"use typeshade"` spelling is added (Rule 2.1,
  §2.1), so the §9.3 extension table does not change.
- **A user-journey gate, `bun run gate:journeys`, in CI as `user-journeys`.** It packs the
  tarball the way the publish workflow does and installs it into a fresh project, with the
  README's `tsconfig.shade.json` copied verbatim. Then it checks each program in `journeys/`
  as its author would meet it. The installed `compile()` must report nothing, and so must the
  language service. Plain `tsc` may report only the error classes the README documents. Every
  run must match the journey's own plain-JavaScript reference on WebGPU (headless Chromium,
  SwiftShader) and on the CPU oracle. Two journeys to start, both written as a TypeScript
  developer writes them: a fullscreen fragment effect, read back per pixel (16,384 channels,
  worst error 2.1e-3 of a 5.9e-3 tolerance), and a particle system stepped once per frame for
  20 frames (1,600 floats, exact on WebGPU). A deliberately wrong reference, the README's
  previous tsconfig and a shader the compiler refuses each fail it. Its first run found an
  editor error on correct code: `const uv = p.xy * frame.scale` is a `number` to the editor,
  so `uv.x` is TS2339 (#162). The journey carries the annotation and names the issue, and
  `journeys/README.md` requires that of every workaround.
- **`for (const x of xs)` over an array** (Rules 7.2, 7.5). The other loop a TypeScript author
  writes over data was `TS8013 for-of / for-in iterate JS objects`. Over an `array<T, N>` or a
  runtime-sized storage array it is now a counted loop over the indices. The element is read at
  the top of each trip, and `let x` is a copy the body may change. The bound is the array's size,
  or `arrayLength(&xs)`. A vector (`TS8003`) and an array that is not a name or a path to one
  (`TS8006`) are refused with the remedy. `for…in` stays `TS8013`, now with a message that names
  both loops to use instead. The editor used to report TS2488 (the type "must have a
  `[Symbol.iterator]()` method") on every such loop. The ambient `array<T, N>` and list types are now iterable: the
  ambient file restates `Symbol` and `SymbolConstructor` as the standard library spells them,
  and the compiler still refuses `Symbol` as a value. `examples/loops-over-data.shade.ts` weighs
  its samples with one, on the compile gate.

- **Hover documents every type name the compiler takes.** `TYPE_DOCS` has rows for
  `sampler`, `sampler_comparison` and every `texture_*` name, each with its `declare const` form
  and the capability that keeps it off GLSL ES 3.00 where one does. `DOCUMENTED_TYPE_NAMES` is
  the documented rows, and a test holds it to every name the compiler supports.

- **Hover documents every matrix type, not only `mat4`** (Rule 12.7, surface §40). The language
  service's type table, which hover, completions and the reference pages read, had rows for
  `mat4` and `mat4x4` alone, while the compiler takes all nine `matCxR` and the three square
  `matN` shorthands; hovering `mat3x2` said nothing. The ten missing rows are there now, in the
  same voice, and `src/language-service/docs.test.ts` requires a row for every matrix name
  `SUPPORTED_TYPE_NAMES` holds.
- **A method that changes its object may return a value** (§26, Rule 8.10). A generator's
  `gen(): f32` that assigns `this.seed = …` and returns the draw was `TS8035 A method that
changes its object returns nothing (§26)` at the assignment: the rule of the protocol that
  returned the struct itself for the caller to store back. Since such a method takes its object
  by reference, the return is free, and it is WGSL's own idiom for a generator:
  `fn Random_gen(self_: ptr<function, Random>) -> f32` and `float Random_gen(inout Random
self_)`, with `const a = rng.gen()` emitting `let a = Random_gen(&rng);` and `float a =
Random_gen(rng);`. Called on its own line the value is dropped and the write kept. The
  receiver rules are the `void` method's, in any position: a `const`, a parameter or a value
  nothing holds is refused with the fix, and one that returns nothing still has no value to
  give. A write to `this` is now refused only in a base's body called through `super`, which
  reads its object only, and the message says that and names the `super` call, where it used to
  tell a `void` method to be `void`. `examples/rng-method.shade.ts` draws inside a `vec3(...)`
  and in an arm of `?:`; it compiles on Tint and links on a WebGL2 driver, and the CPU oracle,
  the codegen and the debugger agree on the generator in `class-methods.test.ts`. Rule 8.10 is
  new in `docs/language-design.md`, and Rule 8.8 says the object is not an authored parameter.
- **Getters and setters, private names, parameter properties and the rest of an ordinary
  TypeScript class** (§26, Rules 8.11 to 8.14). An accessor is a function of the module for each
  half, `get area()` as `fn Rect_get_area(self_: Rect) -> f32` and `set width(v)` as
  `fn Rect_set_width(self_: ptr<function, Rect>, v: f32)`: `r.area` calls the getter,
  `r.width = 4.` the setter, and `r.width += 1.`, `++` and `--` read through the one and write
  through the other; a static accessor is read on the class. A private name `#x` is emitted
  without its `#` (the field `#count` is the member `count`, the method `#step` is `Cls_step`)
  and may be named only inside the class that declares it, which the front end checks since it
  does not run TypeScript's checker. `constructor(public x: f32)` declares the field and assigns
  it before the initializers run; a field written without a type takes the one its initializer
  names (`hits = 0` an `f32` by Rule 5.1, `on = false` a `bool`, `v = vec3(0.)`, `p = new P()`);
  a static field the file writes is a `var<private>`, the variable a top-level `let` is, and
  `this` in a static member is its class, so `this.hits += 1.` writes it; a `readonly` field
  takes a write only in its class's constructor. Refused, each with the fix: a read of an accessor
  with no getter and a write of one with no setter, a write into what a getter returns (a copy),
  `#x` outside its class body, two members of one class chain that would share an emitted name,
  an object literal of a class with a private field, a field whose initializer names no type, a
  write to a `readonly` field, and a static block. What was measured before this: a getter or a
  setter was `TS8035` with "write it as a method", `#x` was `TS8010` ("Field names must be plain
  identifiers"), a parameter property declared no field (a class of them alone was `Struct has
no fields`), a field written without a type was dropped from the struct with nothing said at
  its declaration and `Unknown field` at every use, a static block was passed over in silence, a write to a static field was `Cannot assign to unknown name`, and a
  write to a `readonly` field compiled. `examples/class-syntax.shade.ts` compiles on Tint and
  links on a WebGL2 driver, and `class-syntax.test.ts` holds WGSL, GLSL ES 3.00, the CPU oracle,
  the codegen and the debugger to one value for each form. The four rules are new in
  `docs/language-design.md`, Rules 3.2 and 6.9 name private names and parameter properties, and
  Rule 7.2's table gains the three lowerings.
- **`super` on an accessor and on a base method that writes its object, statics through a class
  that extends, `new this()`, `private` and `protected`, and a chain of calls on one object**
  (§26, Rules 8.10, 8.11, 8.13 and 8.15). `super.value` in an override reads through the base's
  getter and `super.value = v` writes through its setter, the base's half lowered once more for
  the derived class (`Clamped_super_Counter_set_value`); a base's body called through `super`
  that writes `this` takes the object by reference, as any method that writes it does. A class
  inherits its base's statics, `Big.SCALE` and `Big.unit()`, and `this` in a static member is the
  class the call names, as TypeScript binds it, so `Big.unit()` runs `Shape`'s body lowered for
  `Big` (`fn Big_unit() -> Big`): `new this()` builds a `Big`, `this.SCALE` reads `Big.SCALE`,
  and `super.describe()` in a static member runs the class above's static with `this` still
  `Big`. `private` and `protected` are enforced as TypeScript's TS2341, TS2445 and TS2446 have
  them, and an object literal cannot build such a class. A method whose every `return` is
  `return this` hands back its object, and a chain that is the whole of a statement, an
  initializer or a `return` runs each call but the last on the place it starts from:
  `v.setX(1.).setY(2.)` is `V_setX(&v, 1.0); V_setY(&v, 2.0);`, and a `new` at the root is held in
  a temporary `_chain`. Refused, each with the fix: `super.x` naming a field or a half the class
  above does not declare, a write to a static through a class that does not declare it
  (`Big.count += 1.`, TS8005, write `Shape.count`), `super.K = v` in a static member (TypeScript
  writes `this.K`), `this.#k` in a static a derived class reaches (TypeScript throws), and a call
  that writes its object on the copy a `return this` method hands back inside a larger
  expression. What was measured on `main` before this: `super.v` was TS8099 ("`super` has no form
  here yet"), `super.v = x` TS8018, a write to `this` in a base's body called through `super`
  TS8035, `B.K` on a class that inherits it TS8022, `B.k()` on a class of statics alone that
  inherits it TS8035, `new this()` TS8013, `super.k()` in a static member TS8035,
  `v.setX(1.).setY(2.)` TS8035 ("a value that is dropped"), and `new A().n` on a `private n` or a
  `protected n` compiled. Rule 8.15 is new, Rules 8.10, 8.11 and 8.13 say the rest, and Rule
  7.2's table gains the chain and the inherited static.
  `examples/class-builder.shade.ts` compiles on Tint and links on a WebGL2 driver, and
  `class-syntax.test.ts` holds WGSL, GLSL ES 3.00, the CPU oracle, the codegen and the debugger to
  one value for each form.
- **A method that changes an object its object holds, a `const` object, a field that holds a
  function, an interface with methods, and a call cycle through methods** (§26, Rules 6.9, 6.10,
  8.4, 8.10 and 8.16). `this.hull.step(dt)` changes `this` when `step` changes its object,
  whichever class declares `step`: which methods change their object is worked out for every
  class of the file at once, through a field, an element, a getter and a `return this` chain, so
  `fn Ship_drift(self_: ptr<function, Ship>, dt: f32)` calls `Body_step(&(*self_).hull, dt)`. A
  local `const` leaves what it holds writable, as TypeScript's does: after
  `const ship = new Ship()`, the call `ship.drift(0.5)` makes the declaration a `var` at the first
  write through it, for `new`, an object literal, an array literal and a type's constructor, and
  a `const` nothing writes through stays WGSL's `let`; one that copies another name's value is
  refused as before, now saying why (TypeScript would change the object both names hold) and
  naming both fixes. That a struct local is a value, `let` or `const`, so `const w = v` copies
  where TypeScript shares the object, was so before and is recorded now, in Rule 7.2's table
  and §26. A field that holds
  an arrow function or a function expression is the method it is written as:
  `focus = (d: f32): f32 => d * this.gain` is `fn Lens_focus(self_: Lens, d: f32) -> f32`, and
  `this` is the object. A static one, type parameters, `async`, a generator and an expression
  body with no return type are refused with the fix. An interface that declares a method is a
  contract: `implements Shape` and `<T extends Shape>` compile, `total<T extends Shape>` being one
  function for each class it is called with, and a value of the interface's own type is refused
  once, where the interface declares the method, with the type parameter to write. A call cycle
  through methods, accessors or `new` is TS8031 at the call that closes it
  (`Recursive call: "N.f" -> "N.g" -> "N.f".`), read off the lowered calls; a static called
  through its class is named `"N.f"` rather than `"N_f"`, and a generic function's cycle is said
  once, under the name it was written with. What was measured on `main` before this: `drift`
  above was TS8035 ("reads its object only, so it cannot write "this""), a changing call on
  `const ship` TS8035 ("declare it with let"), each arrow field TS8035 ("A field holding a
  function is a method") with `"Lens" has no method "focus"` after it, `<T extends Shape>`
  TS8010 ("cannot have methods"), and mutual recursion through `this` compiled to WGSL that Tint
  refuses. Rules 6.10 and 8.16 are new, Rules 6.9, 8.4 and 8.10 say the rest, and Rule 7.2's
  table gains the `const` and the field. `examples/class-parts.shade.ts` compiles on Tint and
  links on a WebGL2 driver, a pointer to a field of the object behind a pointer,
  `Mover_step(&(*self_).center, dt)`, among it, and `class-syntax.test.ts` holds WGSL, GLSL ES
  3.00, the CPU oracle, the codegen and the debugger to one value for each form.
- **Each `.shade.ts` example registers itself** (#65). Every example used to be registered by
  appending an object literal to one hand-ordered array in `examples/_shade.ts`, so two branches
  that each added an example added adjacent lines to the same region and git could not tell the
  two additions apart: every such pair conflicted on every merge, five hand resolutions across
  three branches in one afternoon, none of them a real disagreement — and resolving one by
  taking a side dropped an example silently. The hand-written half `compile()` cannot infer
  (`title`, `blurb`, `renderable`, `twinOf`, and the refusal `reason`) now lives in the shader
  it describes, as a JSON block in a comment after the `"use typeshade"` directive, and
  `_shade.ts` scans the directory for them in id order. Two branches adding two examples touch
  two NEW files and no shared line.

  A sibling MODULE per example — the shape first proposed — does not work: `shadeExamples` is
  consumed at module scope as a plain array by five callers, so discovery has to be synchronous,
  which rules out `import()`; static imports would leave one import line and one array entry per
  example, halving the conflict class rather than removing it. A comment costs no new file and
  cannot drift away from, or outlive, the shader it describes. A `.shade.ts` file stays exactly
  as non-importable as it was, and the block is REQUIRED — a shader without one, or with one
  that is not JSON, or that claims `renderable: false` with no reason, fails loudly instead of
  going unregistered. No golden changed by the registry itself, and the gate is unmoved: it
  covers the same examples it did, discovered rather than listed.

- **The surface baker prints a union's members sorted** (#61). A union's constituent order in
  TypeScript is a function of the whole program rather than of the declaration, so adding
  `./debug` to `API_SUBPATHS` re-spelled `TypeshadeSymbolKind` in `src/__api__/surface.md` while
  `src/language-service/types.ts` was byte-identical on both sides — and every future subpath
  addition would have shuffled unrelated rows into its own surface diff, which is the noise that
  trains a reviewer to skim the one file this gate exists to have read. Members are a set, so
  sorting them loses nothing; the guard is that the printed form must split into balanced parts,
  which leaves `boolean` (internally `false | true`), an enum, and any union nested inside a
  signature exactly as TypeScript printed them. 27 such nested unions remain, all inside
  parameter lists, and sorting those needs the signature rebuilt from the type rather than
  post-processed as text. Measured both ways: before, removing `./debug` moved
  `TypeshadeSymbolKind`; after, it moves only `./debug`'s own rows. The re-bake in this commit
  is reordering alone — all 50 changed rows were checked to be permutations of their old
  members, token for token — and a new arm keeps every top-level union sorted from here.
- **The order that makes a shadowed varying correct is now asserted** (#62). Three porting
  twins emit a fragment `main()` that declares a local with the same name as an `in` varying,
  and the shader is correct only because the gather prelude is emitted BEFORE the body, so the
  one read of the global precedes the declaration that shadows it. Nothing said so and nothing
  checked it, while three plausible changes would reverse it — materialising the input aggregate
  lazily at first use, hoisting user declarations to the top of `main()`, or extending
  field-inlining to substitute the reads its collision guard currently rejects. Under any of
  them the shader still compiles, still links and reads the wrong `uv`, and the only signal
  would be a re-baked golden, which says "this moved" rather than "this is now wrong".
  `glsl-stages-parity.test.ts` now re-emits every renderable example, finds each varying a local
  shadows, and asserts the read is in front and is the only use in front — changing no golden
  and no emitter.
- **The roadmap carries the audit's twelve new rows** (#159, from #144 §8). Seven deferrals that
  existed only as a sentence in the surface document, and five gaps with no row at all, are now
  items with a size and an issue: 13a and 13b for the texture argument, stage and query work
  (#145, #147) and 13c for the §36 deferral list (offsets, `textureNumLevels`,
  `textureSampleBaseClampToEdge`, `texture_external`, storage 1d and 3d); 8a, 8b and 9a for the
  builtins (#150, #152, #154); and T11 to T15 and T17 for the language work, four of them the
  audit's BLOCKERs — uniform array stride (#156), `@interpolate(flat)` on an integer varying
  (#158), the shift right-hand side (#160) and derivative uniformity (#161) — beside literal
  typing (#148) and the `enable` spelling with the missing capabilities (#146). **Five of those
  seven rows are already gone again**, which is what a roadmap row is for: #168 shipped T11,
  T12, T14 and T17 whole, and most of T13, so those four were deleted and T13 narrowed to the
  two statement forms that measurably remain (`do…while` and a labelled `break`, each refused
  as TS8099 today). T15 stays, because #148 shipped only its deprecation window: `let i = 0`
  still types the literal `f32` and `xs[i]` is still `Index must be i32 or u32`, measured rather
  than assumed. Item 23 gains
  the five override rows in its Notes, the `f16` row gains the wiring order #153 records, and
  After 1.0 gains `atomic<vec2<u32>>`. The two rows this branch also proposed, for the matrices
  and the f64 holes, are not here: #166 shipped both while it was open, and `main`'s own T18
  records the f64 work as delivered.
- **Four structural tests, so a whole class of omission cannot come back** (#155, from the WGSL
  spec audit #144). A texture feature arrives in layers — a type spelling, an argument check, a
  stage rule, an emit, an ambient declaration, a CPU stub — and nothing forced them to arrive
  together, which is how six classes of program that this front end accepts and Tint refuses
  came to exist. Four suites now read an authority instead of a hand list.
  `src/core/spec-conformance/coredef-texture-overloads.test.ts` reads Tint's own overload table,
  baked from `core.def` into a checked-in fixture by `scripts/bake-coredef-textures.ts`
  (`bun run bake:coredef`), and
  forces every one of its 184 `fn texture*` rows to be claimed: SUPPORTED by a `"use typeshade"`
  witness synthesised from the row's own parameter list, or DEFERRED with a reason and the issue
  that owns it. `stage-rules.test.ts` derives the fragment-only, fragment-or-compute and
  compute-only sets from a second fixture off the same `core.def` — every builtin carrying a
  `@stage`, the derivatives, the barriers and the atomics included — and compares them with the
  two hand-written sets the compiler keeps in two layers, the pair that lost
  `textureSampleCubeArray`. `ambient-registry-closure.test.ts` pins the ambient library against
  the lowerer in both directions, the one pair of the four authorities nothing compared.
  `capability-reachability.test.ts` gains a `"use typeshade"` SOURCE witness per `Capability`,
  seven of thirteen today; of the six without one, the three a program could exist for carry the
  very probe that must keep failing, and the three host-only device features carry the reason
  there is no program to write.
  Every allowlist in the four is shrink-only: three of them by MEASUREMENT — an entry whose
  program has since started to work fails the suite that holds it — and the ambient closure by
  set membership, since "is this name declared" needs no program to answer.
- **The compile gate creates a render pipeline** (#155). `createShaderModule` compiles a module;
  it does not create a pipeline, so everything WebGPU validates about a module rather than
  inside it — the vertex state against the entry's `@location` inputs, the colour targets
  against its outputs — went unseen, and a shader whose attributes no buffer supplies compiles
  and cannot draw. The gate now builds one render pipeline per render pair (74 of the 85
  examples), with the layouts and targets derived from the IR entries rather than authored, and
  prints the reason for every example it does not build one for. Its own instrument check sits
  beside the two existing ones: a module Tint compiles, with a `@location` vertex input and no
  buffer supplying it, must be REPORTED, or the leg is blind. The audit expected the stage rules
  to surface here too; measured on this SwiftShader build they do not — `createShaderModule`
  reports them itself, and the gate's existing WGSL leg already sees that class.
- **The Tint-invalid emits were pinned as `it.fails` rows that a fix must flip, and every one
  of them has now been flipped** (#155). `src/compiler/ts/tint-invalid.test.ts` held four
  language programs that compiled clean here and were refused by Chromium: an `array<f32, N>` in
  a `var<uniform>` (stride 4 where WGSL requires 16), a shift with an `i32` right-hand side, an
  integer varying with no `@interpolate(flat)`, and a helper that assigns to its whole
  parameter. Each was re-measured on Tint on 2026-09-21, and each is now an ordinary assertion
  of the rule that closed it: #156 PADS the uniform array (`@align(16) xs: array<_Pad16_f32,
4>`), #160 wraps the shift operand as `u32(...)` and refuses the parameter write as TS8018
  naming the copy to make, and #158 derives `@interpolate(flat)` for an integer varying and
  leaves a float one alone. The ratchet is what reported all of it — with one instructive
  exception recorded in the file's header: the uniform-array row's body asked for a DIAGNOSTIC,
  and #156 closed it by padding, which produces none, so that row stayed green and its companion
  arm on the EMIT is what caught the fix. Where the defect is a non-const integer in a slot the spec types otherwise
  — the shift, and the texture rows — the operand comes from a UNIFORM, which is load-bearing:
  written as a `const` the front end folds it to a literal, and a WGSL integer literal is an
  abstract-int that converts on its own, so Tint accepts that program. The same shape covers the texture rows
  (`texture-dims.test.ts`, `storage-textures.test.ts`, `ambient.test.ts`), and the sweeps the
  audit asked for: every GPU stub's placeholder value and strict-mode throw, every PORTABLE id's
  CPU twin and its identical spelling through both real writers, every `INTRINSICS` row's text
  from one literal table, every `MATH_ARG_SPECS` rule against a wrong kind, a wrong count and a
  wrong shape, the precision line for each of the thirteen sampler types GLSL ES 3.00 does not
  predeclare, every handle kind `reflect()` can hold, and the golden set of both example
  registries with no orphan. The f64 rows this issue asked for are not here either: #166 landed
  a sweep driven by the pass's own exported twin registry, which supersedes the hand table. The
  fifth program the suite found — a struct field named with a WGSL reserved keyword, which used
  to compile with zero diagnostics and emit a module Tint refuses — is a closed row rather than a
  row waiting on a fix: #165 shipped the refusal, so it reads as a plain `it` pinning TS8068 over
  all ten names, the name and the target in the message, and a remedy.

- **Packing, bitcast and the constructors WGSL spells** (§44, #150). The IR and both backends
  have spelled the eight pack/unpack ids and the two `bitcast` ids since the registry was
  written, and nothing on this surface could NAME them: every one was `Unknown function`.
  `pack4x8unorm`, `pack2x16float`, `unpack2x16snorm` and their siblings are authorable now, with
  `pack4x8snorm`, `unpack4x8snorm` and `quantizeToF16` appended beside them. A pack takes exactly
  the vector its name says and yields a `u32`, an unpack the reverse, and a wrong shape is one
  sentence naming the single overload each has; the bit pattern of an unpack may be written as a
  bare number, since an integer literal is retargeted in every integer position. `bitcast<u32>(x)`
  names its target as a TYPE ARGUMENT as WGSL does, and says which of reinterpreting and
  converting it is when handed the wrong one. `quantizeToF16(x)` rounds to what an IEEE-754
  binary16 holds and comes back as an `f32`, on a scalar or a vector; WGSL spells it natively,
  and GLSL ES 3.00, which has no such builtin, gets a `packHalf2x16`/`unpackHalf2x16` round trip,
  one component at a time — pairing two into one `packHalf2x16` was measured to let an
  overflowing component carry into its neighbour, which WGSL's per-component builtin cannot do.
  It is a `target` row in the determinism report, naming the three divergences measured on a
  real driver: the exact half (the GLSL round trip rounds to nearest even, the driver moved),
  the magnitudes above the largest finite binary16 (an infinity on WGSL, a NaN through the GLSL
  round trip) and those below the smallest normal one (flushed to zero by the driver, kept by
  the round trip). `pack4x8snorm` is a `target` row beside its unorm twin for the same reason
  measurement gave rather than the one reasoning suggested: its inline spells WGSL's own
  `floor(0.5 + x)`, and the WGSL driver still rounded the tie to even. Its CPU twin rounds the
  scale to f32 before rounding, and clamps by WGSL's NaN rule, because a driver does both.
- **The three constructor spellings, and `all`/`any` on a bool** (§44, #150). `vec3()` is the
  zero value, `vec3<u32>(1, 2, 3)` names its element as a type argument, and `array(1., 2., 3.)`
  infers both its element type and its count. The middle one was a silent bug rather than a
  missing feature: the type argument was read by nobody, so `vec3<u32>(1, 2, 3)` compiled clean
  and emitted `vec3<f32>(1.0, 2.0, 3.0)` — a program that asked for an unsigned vector got a
  float one, and a following `f32(v.x)` looked like a cast while casting nothing. A short name
  already says its element, so `vec3u<f32>` is refused as a contradiction; `array(...)` refuses
  elements that disagree rather than guessing which was meant. `all(e)` and `any(e)` on a plain
  `bool` are overloads of both builtins in WGSL and both return the argument: the ambient lib
  always admitted the scalar and the front end refused it, so the editor and the compiler
  disagreed about a program WGSL defines. It lowers to the ARGUMENT, not to a call, since GLSL
  ES 3.00 has no `all(bool)` overload to emit. `f32()`, `i32()`, `u32()` and `bool()` are the
  scalar half of the same zero-value row and are spelled now too.
  The ambient lib gained the zero and type-argument forms, and it distinguishes `vec3<u32>` from
  `vec3<f32>` by `keyof` rather than by assignability, because the scalar brands are optional
  properties and so are mutually assignable. Only the SCALAR-component forms take a type
  argument: an ambient parameter has to be a concrete type for the vector-arithmetic filter
  (#43) to read a shape off it, so composing from a shorter vector or converting a whole one
  keeps the short name and the compiler refuses the long one, naming it.
  `examples/packing-bitcast.shade.ts` runs all of it on both halves of the gate.
- **Eleven fp64 twins: the `f64` surface read back as source** (§39). The thirteen `fp64-*`
  examples existed only as `fn()` EDSL modules, so the surface section that defines the `f64`
  type had no example an author could read in the language it describes. Eleven of them are
  now `.shade.ts` twins registered beside their originals: `fp64-deep-zoom`,
  `fp64-checker-plane`, `fp64-loran`, `fp64-rtc`, `fp64-julia`, `fp64-burning-ship`,
  `fp64-newton`, `fp64-mandelbrot-de`, `fp64-clock`, `fp64-cancellation` and
  `fp64-sine-sweep`. Each is the same shader rather than a second program that computes
  something similar: the same uniform struct field for field and in declaration order, the
  same binding at the same group and slot, the same entry names and stages, the same constants
  and the same arithmetic in the same order, so `reflect()` of the twin deep-equals
  `reflect()` of its original and `shade-twins.test.ts` pins what is left as goldens. Between
  them they spell most of §39: a lane read on a `vec2<f64>` (`u.center.x`), a literal lifted
  to a full double beside an `f64` (`* 0.5`, `let zx: f64 = 0.`), `f64(x)` to widen and
  `f32(x)` to narrow, `/` through `df64_div`, and `abs`, `floor`, `fract`, `sin` and
  `distance` through their `df64` bodies, with `pow`, `exp`, `log`, `step` and `smoothstep`
  reached only after a narrow the original already wrote. What the family does not reach is
  `min`, `max`, `mix`, `normalize` and a `sqrt` written directly on an `f64`: §39 gives all
  five an emulated-double body, but every `min`, `max` and `mix` these eleven shaders write
  sits on a narrowed f32 colour or coordinate, `normalize` is in none of the thirteen
  originals, and `df64_sqrt` is emitted only where `distance` on a `vec2<f64>` reduces to it.
  Nothing an author writes crosses an entry boundary as a double: each fragment stage reads
  the uniform itself, which is the remedy the `TS8038` varying refusal names.

  What each target emits is unchanged. The 55 new goldens are new files and not one existing
  golden moved, and the difference the structural goldens record is the one the earlier twins
  already showed: an EDSL `const` without `Let()` is a build-time JavaScript binding that
  inlines, a source-language `const` is a shader `let`, so each twin carries a few more lets
  and the literals that moved into them. The `interface` and `resources` buckets, the two a
  twin may never differ in, are empty in all eleven. The compile gate runs 98 examples with 0
  failures including the new twins, WGSL through Tint and GLSL ES 3.00 compiled and linked on
  a real WebGL2 context.

  Tint says a shader is legal, not that it computes the double it claims to, so
  `examples/fp64-twins.test.ts` is a third leg for this family: every twin and its original
  evaluated on the CPU oracle at the 101 inputs the port was measured on, as authored, where
  an `f64` is a JavaScript double, and fp64-lowered under `precision: 'f32'`, where every
  `f64` is the `splitF64` pair the host packs. The twin agrees with its original at |Δ| of
  exactly 0 on both rows on all 101, and on the 53 samples where the emulation is asked to
  track its own double it lands within 1e-6, the bound `fp64-lane-stripes.test.ts` holds the
  pair to. The other 48 are the f32 half, the `fp64: 0` toggle and the f64-half points where
  the emulation parts from its own double, which is the contrast these split screens are drawn
  to show, and the suite refuses a sample set that is all of one kind so neither arm can go
  quiet. `fp64-mercator-tiles` and `fp64-mandelbrot` have no twin and are recorded
  rather than rewritten: both read a loop bound from a uniform their sliders drive, a zoom
  level and an iteration budget, and §17 requires a counted `for` over a constant bound
  (`TS8006`). `examples/PORTING.md` moves the eleven rows from blocked to portable, strikes N1
  (a lane read on a `vec2<f64>`) and N2 (an f64 literal) as landed the way A6-f64 already was,
  leaves L-loop holding the two, and recomputes "Portable today" from 13 of 36 to 24 of 36.

- **Every `matCxR` is a type** (§40). `mat4x4` was the only float matrix the surface admitted,
  on the recorded ground that "a 2×2 or 3×3 float matrix lays out differently under the WGSL
  and GLSL std140 rules". Measured on a real WebGL2 driver and on Tint, that is half right:
  std140 rounds every matrix column up to 16 bytes while WGSL's column stride is
  `AlignOf(vecR<f32>)`, so a TWO-ROW matrix diverges (`mat2x2`, `mat3x2`, `mat4x2` — stride 8
  against 16) and a 3×3 does not. The divergence belongs to the uniform layout rather than to
  the type, so all nine shapes are types now and `wgslLayout` refuses exactly the three it
  cannot describe honestly, naming `matCx4` and the `vec2` fields as the spellings that work.
  An author can write `mat3(a, b, c)` from columns, `mat2x3(...)` from components column by
  column, `mat2()` for the zero matrix and `mat3(m4)` to truncate (widening is refused: the
  column it would have to invent is the author's choice); `m * s`, `s * m`, `m * v`, the ROW
  product `v * m` and `matKxR * matCxK`, each typed per wgsl.txt:9960-9995; `transpose` on
  every shape, which swaps the dimensions, and `determinant` on the square ones, which is
  where it exists. The IR matrix carries `cols` and `rows` instead of one `n`, so a shape that
  is not square can be spelled at all; `matT(cols, rows)` builds one. WGSL emits `matCxR<f32>`
  and GLSL `matN` or `matCxR`, both measured on Tint and a real WebGL2 context through
  `examples/normal-matrix.shade.ts`. Three bugs fell out of the shapes being real: `m[j]` read
  one component instead of column j in all three CPU evaluators, `v * m` threw in two of them,
  and `transpose` recovered its shape from the array length, which cannot tell a `mat2x3` from
  a `mat3x2`. The emulated-double matrices stay square, since the fp64 pass has one `df64`
  body per dimension, and a non-square `matCxR<f64>` is refused where it is written.
- **The emulated double as an authored type** (§39, roadmap T18). The `f64` surface now admits
  exactly what the fp64 lowering pass can lower, and refuses the rest where it is written. An
  author can write `s * 2.5` and `s * t` beside a scalar `f64` (the literal is lifted to an f64
  literal carrying the whole double, an `f32` widens exactly as `vec2<f32>(x, 0.)`, the rule
  `binResultType` already applied in the fn() EDSL); `const k: f64 = 0.1`, a literal in any
  declared `f64` position; `p.x`, `p.xy` and `p[1]` on a `vec64`, which the pass has always
  lowered as a swizzle of the hi and lo planes; `vec3(p)`, the per-lane narrow; `round(x)`,
  through a new `df64_round`. `length`, `distance`
  and `dot` on a `vec64` are now typed `f64` — the front end typed them `f32` while the pass
  emitted the f64 pair, so a correct program could not be written (the BLOCKER of the spec
  audit). What the pass cannot lower is refused at the CALL, the operator or the cast, with the
  twin list and a narrow that actually lowers, instead of reaching emit as an SD0041 with no
  source span: every builtin with no `df64` body, `determinant` on a matrix of doubles, `mix`
  with an `f64` interpolant, an operand the pass would mis-walk (a `vec3` beside a `vec3f64`,
  which compiled clean and emitted `w.hi` on an `f32` vector), `%` and `%=`, `i32(x)`/`u32(x)`
  on a double, an `f64` in a texture's level, bias, reference-depth, mip-level or layer slot,
  and an `f64` on an entry's `@location` or return — the last under its own code, `TS8038`,
  naming two ORDINARY remedies (narrow with `f32(x)`, or read the double in the stage that
  needs it, since a uniform or storage binding carries one and every stage can see it). There
  is deliberately no author-facing way to split a double into its two `f32` words and rebuild
  it: the words are the emulation's business, and a program written against them would be
  written against an implementation detail. Carrying them as flat varyings transparently
  would be exact but is not done, because the surface has no `@interpolate` attribute, so an
  author could neither ask for a flat varying nor see that one had been chosen. A SCALAR `f64` vertex attribute stays accepted:
  that `@location` is a buffer read, not a varying, and one slot holds the pair. A lane is a
  READ: `v.x = …` and `v[0] = …` are refused, since after lowering the vector is two hi/lo
  planes and a lane of it is a swizzle of both — the indexed form had been dropping the write
  silently and the swizzle form emitted text both compilers reject. `round` is WGSL's
  ties-to-even and is deliberately NOT `df64_nint`, whose ties go toward +∞ for the mod-2π
  reduction; the twelve points where the two conventions disagree, including `2³⁰ + 0.5` and
  `2³⁰ + 1.5` where the low word carries the parity, are pinned against the oracle. WGSL and
  GLSL ES 3.00 are unchanged in shape (pairs of `f32`); no existing golden moved. The ambient
  library follows the compiler — the componentwise twins take a `vec64` in the editor because
  the pass has a body for them, the ones it has no body for stay refused, and numeric-literal
  lane keys make the editor accept `p[1]` and refuse `p[i]` and `p[2]` on a `vec2f64` exactly
  as the compiler does. `examples/fp64-lane-stripes.shade.ts` runs both halves of the gate,
  WGSL on Tint and GLSL ES 3.00 on a real WebGL2 context, with nothing crossing its entry
  boundary, and its numeric core is evaluated twice — on the oracle as a double and on the lowered module under f32 rounding — with a
  discriminative case plain `f32` provably cannot compute.

- **A deprecation window before an integer-written literal types as `i32`** (§13,
  [#148](https://github.com/typeshade/typeshade/issues/148)). Where nothing declares a type —
  `let i = 0`, `const K = 5` — a literal still takes `f32`, so `xs[i]` is `Index must be i32 or
u32`. WGSL concretizes an abstract integer to `i32` when nothing else decides, GLSL's `5` is
  an `int`, and a TypeScript reader expects `let i = 0` to index an array, so that default will
  change. **It has not changed here.** This release carries step one of the window and nothing
  else: `compile(source, { deprecations: true })` reports a `TS8053` WARNING on every
  declaration the flip will move, naming the one-line edit that keeps `f32`, and the flag moves
  no emitted byte — `wgsl` and `glsl` are byte-identical with it on and with it off, which is
  what makes it safe to turn on in a build. A literal written as a float, and one in a position
  that declares a type, are both left alone: the flip does not move them.

  `RELEASING.md` §7 now states the policy a meaning change follows — one release with the
  diagnostic and no behaviour change, then one release that flips the default as a breaking
  change with every golden re-baked and reviewed — and carries the list of windows that are
  open. A change to what a spelling ACCEPTS breaks nobody; a change to what it MEANS breaks
  everybody, silently, and a shader is the hardest place to see a silent change.

- **Derivative uniformity is analysed, or switched off on request, before Tint sees the module**
  (§54, [#161](https://github.com/typeshade/typeshade/issues/161)). WGSL requires
  `textureSample`, `textureSampleBias`, `textureSampleCompare` and the screen-space derivatives
  to be called from uniform control flow, and its `derivative_uniformity` rule has default
  severity `error`. `textureSample` inside an `if` on a fragment input compiled here with zero
  diagnostics and died at `createShaderModule`. It is refused at the call now, naming the value
  the control flow depends on — `"VsOut.uv" (a fragment input at @location(0))` — and the three
  ways out: hoist the call, use `textureSampleLevel`, or write
  `@diagnostic("off", "derivative_uniformity")` on the entry, which emits WGSL's module-scope
  `diagnostic(off, derivative_uniformity);` and takes the module as written.
  `examples/sample-branch.shade.ts` compiles that whole path on Tint and on ANGLE.

  Measured on Chromium 141 (`chromium_headless_shell-1194`) and 153
  (`chromium_headless_shell-1243`, the build CI installs), identically on both, with the
  broken-shader instrument check passing on both compilers first: the bare form is
  `'textureSample' must only be called from uniform control flow`, the same under a uniform
  buffer value is accepted, `textureSampleLevel` is accepted anywhere, `dpdx` gets the same
  message, and both spellings of the diagnostic filter are accepted. All of it is reported by
  `createShaderModule` rather than only by `createRenderPipeline`, so the compile gate already
  runs Tint's own check on every example and needs no pipeline leg — the issue's acceptance
  item rests on a premise the measurement disproves.

  The severity is honoured rather than merely emitted: `off` silences the rule, `info` and
  `warning` demote it to a warning, `error` is the default it already has — and none of them
  silences a BARRIER, whose requirement is not `derivative_uniformity` and is not filterable
  (measured: Tint still answers `'workgroupBarrier' must only be called from uniform control
flow` with the directive in the module).

  The analysis is three-valued on purpose, because the two callers want opposite answers from
  one walk: a derivative is refused only when its control flow is DEFINITELY non-uniform, so
  anything the walk cannot follow goes through to Tint rather than becoming a false positive;
  a barrier is reported unless its control flow is DEFINITELY uniform, so the relaxation can
  only ever admit what has been proven and a shape the walk cannot read keeps its old refusal.
  It is FLOW-SENSITIVE — the environment threaded in statement order, branches merged at their
  join, loop bodies iterated to a fixpoint — and INTERPROCEDURAL, with entries starting uniform
  and each call site handing its callee both the control flow it is reached under and the class
  of each argument, joined per parameter position. Both are what make those thresholds true
  rather than merely stated: order decides, so `let g = v.uv.x; g = 0.25;
if (g > 0.5)` is accepted as Tint accepts it, and a copy chain of any length is followed, so
  a barrier under one is refused as Tint refuses it. A call into a user function is AT LEAST
  `unknown` and AT MOST as uniform as the arguments its RESULT DEPENDS ON — never `uniform`,
  since its body can read a module `var` or a built-in value the walk never sees; never more
  uniform than the arguments that reach the result, since otherwise a one-line helper launders
  the value; and never less, since an argument spent on a local, a side effect or a branch the
  return does not sit under cannot make the value vary. The fixpoint therefore computes a
  SUMMARY per function — the parameter positions its return value depends on, by data and by
  control dependence, transitively through its own callees — and a call site joins those
  arguments alone. Measured on Chromium 141, instrument first: Tint refuses
  `if (edge(v.uv.x)) { textureSample(…) }` for an `edge` that is just `x > 0.5`, refuses a
  sample under `if (x > 0.5)` inside a helper called as `shade(v.uv.x, …)`, and ACCEPTS
  `if (lightingMode(v.uv, k)) { … }` where the helper's answer comes from the uniform `mode` —
  so a helper is not a policy boundary in either direction. All nine programs are pinned in one
  table, because this arm was answered wrong twice before, each time in the direction opposite
  the last.

  Two more rules, both found as FALSE PROOFS rather than gaps. A write's TARGET is a
  computation: `a[u32(x)] = y` makes every element of `a` depend on `x`, and reading only the
  assigned value and the enclosing branch accepted a sample under `if (idx(v.uv.x, k) > 0.5)`,
  which Tint refuses — so the target's index expressions now join the written variable's class,
  in the walk and in the summary alike. And a read of `private`, `workgroup` or `read_write`
  storage is NON-UNIFORM BY ADDRESS SPACE, with no regard for what was written into it: that is
  Tint's own rule, measured down to its refusing a read of a variable nothing in the module
  writes, and `workgroupUniformLoad` is the carve-out — uniform by construction, and with a
  workgroup read non-uniform on sight it is the only spelling left that can carry a barrier.
  A `uniform` binding, a read-only storage binding, a module `const` and an `override` stay
  uniform. One bit on the return summary carries the answer out of a nullary helper, since a
  call's class floors at `unknown` and never looks inside a body. Every row was measured on
  Chromium 141 with the instrument reporting first, and no example in the corpus refuses under
  the new rule. A `return` under a non-uniform condition makes everything after it
  non-uniform; a `discard` does not, both measured — an invocation that discards is demoted to
  a helper and goes on contributing the neighbour a derivative differences against, which is
  why `discard` beside `fwidth` is the ordinary antialiased-cutout idiom. GLSL ES 3.00 needs
  none of it — an implicit derivative in non-uniform control flow is undefined there rather
  than refused — and its text does not move.

- **Entry IO attributes, and the interpolation an integer varying has no choice about** (§53,
  [#158](https://github.com/typeshade/typeshade/issues/158)). WGSL requires every integral
  user-defined IO to carry `@interpolate(flat)` — there is no interpolation for a `u32` — and
  the compiler emitted `@location(0) id: u32,` bare while the GLSL writer had always added
  `flat`. One source described two different programs, and the WGSL half was one Tint refuses.
  Measured on Chromium 141 (`chromium_headless_shell-1194`), with the broken-shader instrument
  check passing on both compilers first: the bare WGSL form is `integral user-defined vertex
outputs must have a '@interpolate(flat)' attribute` and the bare GLSL form is `'in' : must
use 'flat' interpolation here`; both are accepted with the qualifier. The attribute is
  derived from the TYPE now, for a scalar and a vector alike, on both writers, and for both
  spellings of a varying — a struct field and a bare entry parameter, which reaches no struct
  and so stayed bare (`integral user-defined fragment inputs must have a '@interpolate(flat)'
attribute`). A vertex entry's `@location` parameters are vertex attributes, not varyings, and
  are left alone. `examples/id-pick.shade.ts` compiles it on Tint and on ANGLE.

  `@interpolate`, `@invariant` and `@blend_src` are attributes an author writes, and all three
  reach the emitted struct: `@interpolate("perspective", "centroid")` is
  `@interpolate(perspective, centroid)` on WGSL and `smooth centroid` on GLSL ES 3.00,
  `@invariant` on `@builtin("position")` is `invariant gl_Position;` there, and a
  `@blend_src(0)` / `@blend_src(1)` pair at one `@location` derives the `dualSourceBlending`
  capability and emits `enable dual_source_blending;`. The three shapes GLSL ES 3.00 does not
  have — `"linear"`, the `"sample"` position, and the second blend source — fail the module
  CLOSED there rather than emitting something else: it simply has no GLSL half, the way a
  storage texture already does not. No example carries `@blend_src`:
  `adapter.features.has('dual-source-blending')` is false on the gate's adapter and Tint
  answers `extension 'dual_source_blending' is not allowed in the current environment`, so a
  gate example would test the adapter rather than the emit.

  **And seven shapes that emitted clean text nothing would run.** A `bool` at a `@location`;
  two members at one `@location` (a dual-source pair excepted — there the slot is the location
  AND the blend source), checked after `extends` splices a base's fields in and across an
  entry's parameter list as well as a struct; a `@location` on a compute entry, in both the
  bare-parameter and the struct spelling; a `@builtin` declared with a type WGSL does not give
  it; a non-`flat` `@interpolate` on an integer varying, which Tint refuses with
  `interpolation type must be 'flat' for integral user-defined IO types` while GLSL answers
  from the type and emits `flat` regardless; a `@blend_src` with no pair; and a vertex output
  and fragment input that disagree at one slot. The interstage pair is compared in WGSL's own
  canonical form, so `@interpolate(flat)` and `@interpolate(flat, first)` are one answer and so
  are `@interpolate(perspective, center)` and no attribute at all — comparing the spelling
  refused pairs both targets take. The last
  is the one that needed somewhere new to live: when both stages share a struct they agree by
  construction, but two structs — which is what an author writes when the fragment reads a
  subset — let them drift, and a `vec2` output read as a `vec3` input emitted clean WGSL and
  clean GLSL with the failure arriving at pipeline creation, in a message naming neither struct
  nor field. It is a CORE lint rule on the IR, so every authoring surface is covered at every
  emit, and the front end runs the same function to point at the fragment declaration. A vertex
  output the fragment ignores stays legal: WGSL constrains only the slots the fragment names.
  The slot and varying-type rules moved to the struct collector on the way, because raising
  them per entry printed one mistake twice — a vertex output and a fragment input are the same
  struct.

- **Operators, switch and statements as WGSL spells them** (§52,
  [#160](https://github.com/typeshade/typeshade/issues/160)). A shift amount is a `u32`
  whatever it shifts: `x << n` with an `i32` `n` emitted `(x << n)`, which Tint refuses with
  `no matching overload for 'operator << (i32, i32)'`, while `x << 1u` — the one spelling it
  accepts — was refused here by the equal-types rule. The binary path now casts the way the
  compound path always did, retyping a bare integer literal rather than wrapping it; `&`, `|`
  and `^` keep the equal-types rule. The kind rule reads the ELEMENT, so `vec2u << vec2u` is
  two lanes shifted rather than a type error, and a `vec2i` amount takes the same conversion
  one lane wider; a scalar amount on a vector target is refused naming the splat, because
  WGSL's only vector overload is `vecN<T> << vecN<u32>`. Measured on Chromium 141
  (`chromium_headless_shell-1194`): Tint takes `vec2<u32> << vec2<u32>` and
  `vec2<i32> << vec2<u32>`, and refuses both `vec2<i32> << vec2<i32>` and
  `vec2<u32> << u32` with `no matching overload`, while ANGLE takes all four — so the
  conversion is load-bearing and the broadcast GLSL ES 3.00 §5.9 allows is refused here. There
  is no gate example for it: TypeScript's own `<<` yields `number`, so a lane-wise shift is
  TS2322 under the ambient lib before the compiler sees it, and the rule lives in the lowering
  to keep one kind rule across `&`, `|`, `^` and the scalar shifts. `~x` lowers to `~x` on both targets, with the CPU oracle
  routing it by the static kind (`~5` is `-6` on an `i32`, `4294967290` on a `u32`); unary `+`
  is the identity both targets give it; and `-u` on a `u32` is refused naming both fixes,
  since WGSL defines unary minus for the signed and float kinds only. One switch clause may
  carry several selectors: `case 0: case 1:` is `case 0, 1:` on WGSL and stacked labels on
  GLSL ES 3.00, which is what the IR now holds, and it used to be refused as "fall-through" —
  the one shape that is not fall-through. An empty clause above `default:` is refused instead
  of joined, because a WGSL selector list cannot carry `default` and the selector would have to
  attach to some other clause's body: `case 1: default: r = 10.; break; case 2: r = 20.;`
  lowered to `case 1, 2: { r = 20.0; }` beside `default: { r = 10.0; }`, so `f(1)` was 20 on
  both GPUs and in the oracle where TypeScript says 10. The mirror image is refused too: an
  empty `default:` with a clause after it falls through into that clause in TypeScript and
  runs nothing on both targets, and it emitted `default: { }` with no diagnostic. An empty
  `default:` as the last clause does nothing in either language and stays legal. Calling an entry point is refused, `_ = f()` is
  WGSL's phony assignment rather than an unknown name — and has no second meaning, since §62's
  reserved-name rule refuses a local of that name — and a decimal literal past the f32 range is
  refused instead of reaching the writer as `1e+40`.

  **A parameter is a value, and the shadow that would have hidden it is not spellable.**
  `a = 1.` emitted `a = 1.0;`, which Tint refuses (`cannot assign to parameter 'a'`); the
  docs called it a bug the compiler did not catch. It is caught now, with the line to add in
  the message. The obvious fix — shadowing the parameter with `var a = a;` — was measured on
  Chromium 141 and is `redeclaration of 'a'`, because a WGSL function's parameters and its
  top-level locals share one scope; a shadow would have to rename what the author wrote, so
  the line is asked for instead. Every spelling that writes a parameter reaches the rule, not
  just `a = v`: `a++`, `++a`, `a--` and a `for` whose update is `a += k` each built their own
  write target and so emitted `a = (a + 1);` past it; one function raises it now, so the three
  sites cannot drift apart again.

  `do … while` and a labelled `break` are likewise refused with their own reason rather than the
  catch-all. For the first the reason is the IR's loop node, not a missing header — `while (c)`
  has no header either and is accepted, reading its bound from the condition. The IR has one
  loop shape, a top-tested `for`, and a `do … while` runs its body before the first test; both
  targets could carry it (`loop { body; break if !(c); }` on WGSL, `do … while` outright on
  GLSL ES 3.00), so what is missing is a bottom-tested `Stmt` kind through all three backends
  and the trip-count analysis. It is a recorded deferral, and its code says so: `TS8099`, not
  the loop-bound code it borrowed. Neither target has a label for the second.

  The bitwise complement's intrinsic id is the operator `~`, not a name. CSE keys a call by its
  `fn` alone, so an id an author could also spell would let a user function of that name and
  `~x` fold into each other — silently, on the GPU and in the oracle alike; `~` is not a
  TypeScript identifier, so no declaration can collide with it.

- **A uniform lays out the bytes `reflect()` reports** (§51,
  [#156](https://github.com/typeshade/typeshade/issues/156)). WGSL's uniform address space
  aligns every array element to 16 bytes, so `array<f32, 4>` in a `uniform` is sixty-four bytes
  and not sixteen. The compiler emitted it as written, with zero diagnostics, while `reflect()`
  had always reported it at stride 16 — the emit and the reflection described different memory,
  and the GLSL ES 3.00 std140 block linked on WebGL2 with the layout reflection described. The
  WGSL writer now pads: a wrapper struct carrying `@size(16)` for the element stride,
  `@align(16)` on the member for the array's offset, and every read rewritten one field deeper
  (`U.xs[i].v`). Both attributes are load-bearing — a struct's alignment comes from its members
  and `@size` does not raise it, so with the stride alone a member following a scalar lands at
  offset 4, which is the same disagreement one level down. Where a padded array is read WHOLE
  rather than indexed — a local, a call argument, a return, a struct built by value — the
  authored array is rebuilt from its elements rather than letting the wrapper type leak.
  A storage array is untouched (std430 has no such rule) and the GLSL text does not move, since
  std140 gives `float[4]` the 16-byte stride natively.

  **What was measured, and on which build.** Chromium 141 (`chromium_headless_shell-1194`) has
  no `uniform_buffer_standard_layout` language feature and therefore refuses the unpadded module
  (`'uniform' storage requires that array elements are aligned to 16 bytes, but array element of
type 'f32' has a stride of 4 bytes`), refuses `@align(16) @size(64)` on the member of a bare
  array with the same text (the stride rule is on the element), and reports the padded struct's
  offsets as exactly the ones `reflect()` gives, checked by hand on nine shapes. Chromium 153 —
  what `gate:compile` launches when `TYPESHADE_CHROMIUM` is unset, and what CI installs — HAS
  that feature and accepts the unpadded form. So the padding is not justified by "every driver
  refuses it": it is justified by emit and reflection agreeing, and by the module running where
  the relaxation is absent. A green compile gate is not evidence for it;
  `src/compiler/ts/uniform-layout.test.ts` and the `emit-reflection-conformance` sweep are.
  `examples/uniform-array.shade.ts` runs on both halves of the gate as the two-target example.

  **What the padding cannot reach is refused, not emitted.** A list of lists needs the rule at
  both levels and has one member to carry the attribute; a bare list as the whole binding has no
  member at all, and `reflect().uniforms` describes nothing for it; and one struct bound as both
  a uniform and a storage buffer would have its storage half's bytes moved by padding the
  uniform half. Each is refused naming the shape and the fix, and a list of `vec4` is exempt
  from all three.

  **Three shapes a struct used to hide.** A field's type does not say which address space it
  lands in, so each of these reached a backend as text a driver refuses: `bool` in a `uniform`
  or `storage` struct (`type 'bool' cannot be used in address space 'uniform' as it is
non-host-shareable` on both builds, and silently emitted into the std140 block by the GLSL
  writer — a divergence between the targets, not a shared failure), a runtime-sized `array<T>`
  that is not its struct's last field, and a runtime-sized array in a uniform. All three are
  `TS8051`. Separately, `array<T, 0>` and a negative or fractional length are refused at the
  type as `TS8002`, wherever written. A `bool` local, parameter or return is untouched: the
  rules are about host-shared bytes. `@size` and `@align` stay refused as author attributes,
  because applying them would mean teaching the layout engine `reflect()` shares with the GLSL
  writer to read them, and a half-applied attribute is the disagreement this change closes.

- **`enable`, `requires`, and the built-in values behind an extension** (§50,
  [#146](https://github.com/typeshade/typeshade/issues/146)). WGSL puts
  some built-in values behind an `enable` extension, and writing the id is now the whole
  declaration: `@builtin("clip_distances")` derives `enable clip_distances;`, the neutral
  capability `clipDistances` on `reflect().requiredFeatures` and the host feature
  `clip-distances`, and `@builtin("primitive_index")` the same for `primitiveIndex`. Both were
  previously unreachable or silently wrong — `clip_distances` was admitted by name with no
  stage rule and no size rule, so it sat on a fragment input and emitted WGSL Tint refuses
  (`use of '@builtin(clip_distances)' requires enabling extension 'clip_distances'`). Each id
  now carries its stage, direction and type at the authoring line: `clip_distances` is a vertex
  output of `array<f32, N>` with N from 1 to 8, `primitive_index` a `u32` fragment input, and
  the subgroup pair is accepted on a fragment entry as well as a compute one, which the spec
  always gave it. All four fail closed on GLSL ES 3.00, which has no row for any of them. The
  two extensions no use can derive have an author spelling at last: a `"enable subgroups"`
  string directive beside `"use typeshade"`, whose vocabulary is the WGSL backend's capability
  profile — `clip_distances`, `f16`, `primitive_index` and `subgroups` when this landed, and
  `dual_source_blending` since §53 — and whose misspelling is `TS8050` naming that list and
  enabling nothing. The other WGSL axis is reported too:
  `reflect().requiredLanguageFeatures` lists the language extensions a module needs and the
  writer emits `requires <feature>;`, with one row today —
  `readonly_and_readwrite_storage_textures` for a storage texture bound `read` or `read_write`,
  since core WGSL gives one `write` only. Measured against the Tint the compile gate runs:
  `requires readonly_and_readwrite_storage_textures;` is accepted;
  `requires uniform_buffer_standard_layout;` is refused by Chromium 141 and accepted by
  Chromium 153, and is emitted by neither — a `requires` naming a feature an implementation
  lacks is itself a shader-creation error, so it could only narrow where a module runs;
  `@builtin("global_invocation_index")`, `@builtin("workgroup_index")` and
  `@builtin("frag_depth", "less")` are all refused by that Tint, so none of the three is
  admitted and §50 records each with its message. A file that enables nothing emits the bytes
  it always did.

  **The compile gate asks for the features the corpus needs.** An extension-gated id costs a
  device feature, and `requestDevice()` with no `requiredFeatures` gives a device with none —
  Tint then says `extension 'clip_distances' is not allowed in the current environment`, which
  reads like a bad emit and is not one. `scripts/compile-gate.ts` now derives the list from the
  modules themselves (`hostFeaturesFor(wgslBackend, reflect(m).requiredFeatures)`), requests
  what the adapter has and prints what it lacks. `examples/clip-planes.shade.ts` is the new
  evidence: four user clip planes, WGSL-only, compiling on the gate's real Tint.
  `primitive_index` gets no example — `primitive-index` is not among that adapter's features —
  so its emit is pinned by `src/compiler/ts/builtin-values.test.ts`, and its host-feature
  string is the one value here no measurement could confirm. The one existing example whose
  bytes moved is `examples/storage-texture.shade.ts`, which now leads with `requires
readonly_and_readwrite_storage_textures;` for its `read_write` binding; that directive can
  only ever narrow what compiles, since a `requires` naming a feature an implementation lacks
  is itself a shader-creation error, and the feature is present on every WebGPU this compiler
  targets (measured in `navigator.gpu.wgslLanguageFeatures`).

- **The determinism report** (§38, roadmap 0.7 item 22). `compile()` returns `determinism`, the
  operations in the module whose result may differ by driver: a builtin WGSL §15.7.4 gives a
  ULP or absolute bound (`sin`, `exp`, `atan2`, `/`), one inherited from a formula the driver
  may reassociate or fuse (`pow`, `mix`, `fma`, `fract`, the matrix products), a derivative or
  `determinant`, a filtered texture read or gather, an operation the GLSL ES 3.00 spelling may
  answer differently on an input WGSL settles (`ldexp` at `e = 128`, the `pack` builtins at an
  exact half), and every emulated `f64` arithmetic operator and bounded builtin, each with the
  spec's bound in words, its count and the constants, variables and functions it occurs in, in
  first-appearance order. An empty list means every operation has one answer. `accuracyOf(op)`
  answers for one operation, and a structural test requires every intrinsic the compiler can
  emit to be placed in the exact column or the table.
- **Multisampled loads** (§37, roadmap 0.4 item 13). `textureLoad(t, coords, sampleIndex)` on a
  `texture_multisampled_2d<T>` yields one sample as a `vec4<T>`, and on the new
  `texture_depth_multisampled_2d` an `f32`; `textureNumSamples(t)` is the count. The type existed
  and nothing read it. A multisampled texture cannot be used with a sampler (WGSL §6.6.3), so
  every sampling, comparison and gather form is refused in one sentence naming the load. WGSL-only
  under the `msaaTextureLoad` capability the binding already derived, for the depth twin too. The
  element is no longer pinned to `f32`, as the spec parameterises the type by `f32`, `i32` or
  `u32`. `examples/msaa-resolve.shade.ts` runs on the Tint half of the gate.
- **The WGSL-only textures: `texture_1d`, `texture_cube_array`, `textureGather`** (§36, roadmap
  0.4 item 12, the second half). `declare const ramp: texture_1d<f32>` is sampled and fetched by
  one number and its size is a `u32`; `declare const envs: texture_cube_array<f32>` samples like
  a cube with the layer after the direction, on every sampling form, and
  `texture_depth_cube_array` compares the same way; `textureGather(component, tex, smp, coords)`
  reads one channel of the four texels a linear filter would blend, as a `vec4` of the
  texture's element, in any stage, with the component first on a colour texture and absent on a
  depth one, and `textureGatherCompare(tex, smpCmp, coords, ref)` returns four pass results.
  GLSL ES 3.00 has none of the three (measured on a WebGL2 driver), so each derives its own
  capability (`texture1d`, `textureCubeArray`, `textureGather`) with a WGSL row and no GLSL row;
  `reflect().requiredFeatures` reports them. An integer cube (`texture_cube<u32>`) is admitted
  now that gather reads it. Each refusal is one sentence: a component outside 0..3 or not written
  in the call, a component on a depth texture, a bias or gradient on a 1d texture, the wrong
  sampler kind. `examples/cube-array-gather.shade.ts` runs on the Tint half of the gate.
- **Cube and 3D textures, bias and gradient sampling** (§35, roadmap 0.4 item 12, the portable
  half). `declare const env: texture_cube<f32>` is looked up by a `vec3` direction and
  `declare const lut: texture_3d<f32>` by a `vec3` coordinate, with the read ids a 2D texture
  already has; `textureSampleBias(t, s, coord, bias)` shifts the implicit level of detail and is
  fragment-only on both targets, `textureSampleGrad(t, s, coord, ddx, ddy)` takes the gradients
  explicitly and is legal in any stage; `texture_depth_cube` is the shadow map of a point light,
  compared by direction. All core in both targets, so no capability. The front end checks each
  coordinate's and gradient's width against the texture's dim and refuses a cube `textureLoad`
  (neither target has one) and an integer cube (only sampled, and sampling is float-only), each
  in one sentence with the read to use instead. `textureDimensions` on a 3D texture is a `vec3u`.
  Measured on Tint and a WebGL2 driver: GLSL ES 3.00 has no `textureLod` for a
  `samplerCubeShadow`, so level 0 there is `textureGrad` with zero gradients, as on the 2D array
  shadow. Reflection's `textureDim` gains `'cube'` and `'3d'`. `examples/cube-env.shade.ts`
  runs on both halves of the gate.
- **Depth textures and comparison samplers** (§34, roadmap 0.4 item 11). The texture a
  shadow map is, read by comparison: `declare const shadowMap: texture_depth_2d`,
  `declare const shadowSmp: sampler_comparison`, then
  `textureSampleCompare(shadowMap, shadowSmp, uv, ref)` yields how much of the filter footprint
  passed, as an `f32`; `textureSampleCompareLevel` is the any-stage form at level 0, and both
  take a `texture_depth_2d_array` with the layer before the reference. Portable, unlike a
  storage texture: WGSL keeps two bindings and puts the comparison on the sampler, GLSL ES 3.00
  fuses them into one `sampler2DShadow` and folds the reference into the coordinate, and the
  header declares the precision a shadow sampler has no default for. A depth texture and a
  comparison sampler are each their own IR kind, so the two sampler kinds cannot be read as one
  another by accident; the front end refuses both pairings, and a comparison in a compute entry,
  in the words Tint would use a step later, and `tsc` refuses them independently through the
  ambient lib. Reflection carries `textureDepth` and `samplerComparison` for the host's
  `sampleType: 'depth'` and `type: 'comparison'`. A plain read of a depth texture is refused for
  now with the reason: on GLSL the fused sampler's type is decided by the read, so a texture
  read both ways needs separate samplers, a capability for a later item. Measured on Tint and on
  a WebGL2 driver, both of which take every accepted shape and refuse every refused one.

- **Storage textures and `textureStore`** (§33, roadmap 0.4 item 10). An image a shader reads and
  writes by texel coordinate, with no sampler and no filtering:
  `declare const dst: texture_storage_2d<"rgba8unorm", "write">`, then
  `textureStore(dst, at, vec4(...))`. The format and the access mode are part of the type, as
  they are in WGSL, and are written as string literal types, so `tsc` checks a mistyped format
  in the editor and a conditional type in the ambient lib gives the texel its format's own kind:
  a `"…uint"` format stores a `vec4u`, a `"…sint"` one a `vec4i`, every other one a `vec4`. A
  storage texture is its own IR kind rather than another `dim` on a sampled texture, so every
  site that has to decide between them fails to compile until it does. Reflection carries
  `storageFormat` and `storageAccess` in WebGPU's spelling, which a host's bind group layout has
  to repeat exactly. WGSL-only: GLSL ES 3.00 has no image load/store — that is ES 3.10 — so the
  new `storageTexture` capability fails a module closed on that target, the way a storage buffer
  or an atomic does.

  **Two refusals Tint does not make, because Tint compiles a shader and a device binds one.**
  Asked directly, Tint accepts every format at every access mode; a device asked to build a bind
  group layout for each pair accepts `"read_write"` at `"r32uint"`, `"r32sint"` and `"r32float"`
  only, and accepts no format outside the sixteen core ones without a feature request. Both were
  measured rather than read off a spec. Either spelling would otherwise pass the compile gate and
  then fail at `createBindGroupLayout` — a wrong program emitted without a diagnostic, which is
  the shape [#113](https://github.com/typeshade/typeshade/issues/113) was.

- **A generic class, by monomorphisation** (§32, roadmap 0.3 item T9,
  [#92](https://github.com/typeshade/typeshade/issues/92)). A WGSL or GLSL struct is one layout,
  its fields' types fixed, so `class Slot<T>` written at `f32` and at `vec3` is collected twice:
  `Slot_f32` and `Slot_vec3` are separate structs, each with its own constructor and its own copy
  of every method. Nothing called `Slot` is emitted, and a generic class nothing writes emits
  nothing at all. The instances are read off the source rather than discovered as the lowering
  runs, because a struct has to exist before anything is lowered against it; every use is a type
  node, an `extends`, or a `new`, so one walk finds them all. A type argument may itself be an
  instance (`Box<Box<f32>>`), and a class inside a namespace is reached by its dotted name
  (`N.Pair<f32>`). Alongside it: a type parameter's default is read the way TypeScript reads it,
  so `class Level<T = f32>` makes `Level` and `Level<f32>` one struct; a `new` may leave its type
  arguments to inference, answered from the instances the file writes, with one sentence naming
  the fix when several are in play; a static is one function under the class's own name, since
  TypeScript refuses a static that mentions the class's type parameters; and `extends Slot<f32>`
  now inherits that instance, where a base with type arguments used to be refused outright with
  "one declaration per argument set" as the reason. `examples/generic-class.shade.ts` carries the
  surface on both targets.

### Fixed

- **The Vite plugin keeps a module's `diagnostic(...)` directive** (surface §54). An entry with
  `@diagnostic("off", "derivative_uniformity")` samples a texture under a branch its invocations
  do not share, and `compile()`'s WGSL carries `diagnostic(off, derivative_uniformity);` for it.
  The module the plugin writes for a `.shade.ts` lost it: in a build, the manifest the program
  runtime creates the pipeline from; under `vite dev`, that manifest, its console-recording
  variant and the recorded WGSL a host call of the entry draws with. WebGPU refuses that WGSL,
  on a program `compile()` and the language service accept. The plugin's host face now carries
  the directives as `compile()` does, and `src/vite.test.ts` holds each of them to `compile()`'s
  directive, in a build and under `vite dev`.

- **`tshc` runs on Windows** (#384). `tshc check` and `tshc sync` said "no file or directory"
  for every path, since the command joined the working directory, `D:/work`, into `/D:/work`,
  which names nothing on a drive. A path on a drive now keeps its drive; `D:/`, `D:\` and a path
  that starts with `/` on the working directory's drive are absolute; `\` separates the segments
  of a path on a drive; and paths still print relative to the working directory. Off a drive a
  backslash stays a character of a name, as POSIX has it. `tshc --version` read the package's
  manifest from `/D:/...` too, and printed `unknown`. `src/cli/run.test.ts` drives the command
  from `D:/work` with relative, `D:/` and `D:\` paths, an import, and `sync`.

- **The program runtime lays out a multisampled `f32` texture as `unfilterable-float`** (Rule
  11.11). It gave every `texture_2d<f32>`-like binding `sampleType: 'float'`, and WebGPU refuses
  that on a multisampled texture, which no sampler filters: a render pipeline that loads a
  `texture_multisampled_2d<f32>`, as `msaa-resolve` does, could not be made. `unfilterable-float`
  takes every float format. `src/runtime/runtime.test.ts` holds the layout of a multisampled
  colour texture, a multisampled depth texture and a sampled one.

- **A module written with `fn()` has its GLSL and its vertex layout in its manifest** (Rule
  11.10). `buildManifest` read each entry's stage from the `stage` field, and a `fn()` handle,
  which is what `module()` puts in `funcs`, has none: its stage is in `attrs`. `stageOf`, which
  every other stage decision goes through, reads either. So each of the 34 examples assembled
  from `fn()` entries had no `glsl` pair in its manifest, though the GLSL ES 3.00 writer spells
  it. A module of `fn()` entries with a vertex input also lost its vertex layout, which
  `reflect()` reports. The manifest builder and `vertexLayoutOf` now read `stageOf`.
  `src/core/manifest.test.ts` holds, over every example, that the pair is there exactly when the
  module has an entry of each stage and the writer spells them. It also holds a `fn()` module's
  vertex layout to `reflect()`'s.

- **The editor takes vector arithmetic written as a texture read's argument** (Rule 12.7, #387).
  `textureSample(hdr, smp, p.xy / size)` compiled, but the editor reported TS2769, "No
  overload matches this call". TypeScript reports the first argument the last overload refused,
  here the texture, and the rule that drops TS2769 on vector arithmetic gave up on an argument
  that is not a vector. The whole-signature test now decides, every argument included, so a
  coordinate of the wrong size or the wrong sampler is still refused in both halves. The engine
  journey's tonemap pass writes the call inline again.

- **A storage array of vectors or structs indexed with an `i32` has GLSL** (#388). WebGL2
  reads a storage array from a data texture, and an element's first lane is its index times the
  element's stride, a `u32`. An index written as a literal (`vs[0]`, `ls[1].b`) or held in an
  `i32` made that product `i32 * u32`, which the module validator refuses. `compile()` gave the
  WGSL and no GLSL, with a `TS8015` warning in the validator's words. The index is now converted
  to `u32` first. The five shapes, and their `u32` neighbour, compile and link on WebGL2.

- **A kernel loop's row-major write runs on the GPU only with one width for the whole loop**
  (Rule 8.22, surface §65, #398). R3 takes a write at `i*W + x` over a nested loop of `x` below
  `W`, and the proof checked only that the width at the index and the inner loop's bound were
  the same expression. It accepted a width that changes from row to row, such as
  `out[y * (h - y) + x]` over `x < h - y`, or the same through a const the body declares. Rows of
  different widths overlap, so two invocations raced on one element: rows 0 and 1 both write
  `out[3]` when `h` is 4. It also accepted a const whose initializer reads a `let` set again
  before the loop (`const W2 = s * w; s = 2;`), and compared that initializer with the bound as
  if `s` had not changed. Each now runs on the CPU with TS8070. The proof now reads a row-major
  index through constants, as it already read `a*i + c`, so `const at = y * w + x; out[at] = …`
  and `out[row + x]` over `const row = y * w` now run on the GPU as `out[y * w + x]` does. The
  metamorphic tests of #350 found that they were refused.

- **Surface §38 no longer says an empty determinism report means one answer on every driver**
  (#378). WGSL lets a driver regroup a chain of operations (§15.7.5, "An implementation may
  reassociate operations"), and SwiftShader computed `(x + 1e8) - 1e8` as 2, where the expression
  as written gives 0 in `f32`. The report still reads one operation at a time. §38 now says that
  an empty list means each operation has one answer on its own, and names regrouping as the room
  outside the report, with the measurement.

- **A `clamp` whose constant bounds cross, and an `f32` constant expression past the range, are
  refused where they are written** (Rule 12.6, surface §22 and §52, #373, #374). Tint refused
  both, and `compile()` accepted both:
  - `clamp(x, 5, 2)`, and the same pair through module or local consts, compiled as
    `min(max(x, 5u), 2u)`, since #372 writes a pair the optimizer makes constant that way. It is
    now TS8003, which gives the value of a const bound and the component of a vector pair:
    `Crossed clamp bounds: the low bound 5 is above the high bound 2 on every invocation.`
  - `y + 1e30 * 1e30`, `const K: f32 = 1e30 * 1e30`, and `K * K` over `const K: f32 = 1e30`,
    reached Tint as a value no `f32` holds. Each is now TS8003 in the sentence a literal past
    the range gets, `"K * K" is about 1e+60, outside the range of f32 (about ±3.4e38)`.

  Both fold as the zero-divisor proof does. A float value is refused only where both of WGSL's
  readings leave the range or cross, exactly and in `f32` steps, so `clamp(y, 1.00000001, 1.)`
  and `1e38 * 3.4028234` compile as Tint compiles them. Each was measured on Tint with its valid
  neighbours, and each test reads both halves: `compile()`'s diagnostics and the language
  service's.

- **On WebGL2, an integer division, remainder and shift, and a float's conversion to an integer,
  give WGSL's answer on every input** (proposal 0027, Rule 11.12, surface §11 and §22, #382). The
  GLSL writer spelled each with the bare GLSL operator, and GLSL ES 3.00 gives some inputs no
  result. ANGLE answered otherwise than WebGPU and the CPU tier: `7 / 0` was -7 where WGSL gives
  7, `-7 % 3` was 2 where WGSL gives -1, and `i32(3e9)` was the least `i32` where WGSL saturates
  to 2147483520. So `i % n` over a negative `i` meant one thing on WebGPU and another on WebGL2.
  The GLSL writer now spells:
  - an integer `/` and `%` by a run-time divisor through `_idiv`, `_irem`, `_udiv` and `_urem`;
  - a shift by a run-time amount with the amount masked, `& 31u`;
  - a float's conversion to an integer through `_f2i` and `_f2u`, which saturate and turn NaN
    into 0.

  Each helper is written once per type the module uses. The bare operator stays for a literal
  divisor no input makes undefined and for a literal shift amount. The GLSL of 25 examples'
  goldens changes. The GPU differential's WebGL2 arm now holds these inputs to the oracle: over
  the 48 seeds CI runs, 47 816 values that reach one agree bit for bit.

- **The two examples drawn in several passes draw the same picture on WebGPU as on WebGL2**
  (change 0026). `feedback-trail` and `separable-blur` read a pass's output through `uv`, a
  varying computed from the clip-space position, which runs up the screen on both backends. A
  texture's rows run down from the top on WebGPU and up from the bottom on WebGL2, and a pass
  writes each pixel where its position says on both, so on WebGPU the texture came back upside
  down: the trail pass read its frame before mirrored on every frame and drew the dot's path
  beside its mirror image. Both now read a pass at the pixel's own position, as
  `textureLoad(trail, vec2i(v.pos.xy), 0)` or as the position over the resolution, and
  `examples/README.md` says so.
  The compile gate's passes leg drew each graph on WebGL2 alone; it now draws each on WebGPU too
  and holds frame 30 to WebGL2's.

- **The oracle's `abs` and negation of the least `i32` are that value itself, as on both
  targets** (Rule 1.3, surface §45). 2^31 has no `i32`, so `abs(-2147483648)` and
  `-(-2147483648)` wrap back to `-2147483648` on WebGPU and WebGL2 (wgsl.txt:21451-21453). The
  interpreter, the generated CPU code and the stepper answered `2147483648`, a value no `i32`
  holds: `max(2, abs(i32(u)))` over `u = 2147483648` was 2 on WebGL2 and 2147483648 on the CPU.
  A builtin is handed plain numbers, and the `f32` of the same magnitude has the real
  `+2147483648` answer, so each CPU walk now wraps an integer-typed builtin's result and a
  negation by its IR type. The GPU differential's GLSL arm (#349) drew it; the row #154 had left
  as an `it.fails` now passes.

- **A name that contains `$` is refused on its declaration** (Rule 3.2, surface §62, #376).
  TypeScript takes `$` in an identifier and WGSL does not, so `function scale$()` compiled with
  no diagnostic and Tint refused the module with `invalid character found`. Rule 3.2 required
  the refusal, and Appendix B listed it as not enforced. It is now `TS8068` on the declaration,
  in the compiler and in the editor alike, for a struct, a field, a binding, a module constant,
  a function, a parameter and a local:

  ```text
  "k$" contains "$", which a WGSL identifier cannot hold, so a local of that name cannot be
  emitted for the WebGPU target. Rename it.
  ```

- **A runtime-sized array's length on WebGPU is the length the host passed** (Rules 8.21, 8.24
  and 11.11, #367). The call layer packed a storage binding padded to a multiple of 16 bytes and
  bound the buffer whole, and the program runtime bound the buffer its pool had rounded up.
  WGSL's `arrayLength` is the bound size over the stride, so five `u32`s were an array of 8 to
  the kernel:

  ```ts
  export function stamp(out: array<u32>) {
    for (let i: u32 = 0; i < out.length; i++) { out[i] = out.length; }
  }
  ```

  `stamp(new Uint32Array(5))` wrote `[8, 8, 8, 8, 8]` on WebGPU and `[5, 5, 5, 5, 5]` on the CPU
  tier, and `bins[ks[i] % bins.length] += 1` over five bins lost the counts of the three it
  thought were past the fifth. An array whose byte size is a multiple of 16 was right, which is
  every array the journeys passed. A storage binding's bytes are now its data and no more, in a
  kernel call, an entry call, a draw and a `Resident`, and the program runtime binds a pooled
  buffer at its data's size. A uniform's bytes stay padded to 16. The GPU differential of #349
  found it: its own harness padded buffers the same way.

- **`compile()` emits no constant expression Tint refuses** (Rule 1.1, #368). WGSL evaluates a
  constant expression when it creates the shader, and refuses some that have an answer at run
  time. Each of these compiled with no diagnostic, and Tint refused the WGSL:

  ```ts
  data[1] = 7 / (x - x); // (7u / 0u): integer division by zero is invalid
  data[1] = y << ((x - x) + 33); // (y << 33u): shift left value must be less than the bit width…
  data[1] = x + (S << 31); // const S: i32 = 3: shift left operation results in sign change
  data[1] = clamp(x, (y - y) + 5, (y - y) + 2); // clamp called with 'low' (5) greater than 'high' (2)
  ```

  The optimizer folds `x - x`, `x ^ x` and `x * 0` to 0 on an integer, so the first, second and
  last lines were refused at the default level, O2, only. An operation over constants whose
  value its type cannot hold was refused at every level over a module `const` (the third line,
  and `M / -1` and `M % -1` over `i32`'s most negative value), and at O0 and O1 over literals,
  which O2 folded (`i32(2147483647) + i32(1)`); `u32(n)` of a negative local `const n` was
  refused at O1. A float constant converted to an integer divided by zero too: `u32(K)` of a
  module `const K: f32 = 0.5` at every level, and `u32(k)` of a local `const k: f32 = -0.25`
  at O2. Each emit now writes the value the target computes at run time, which is the
  value the CPU oracle already gave: `a / 0` is `a` and `a % 0` is 0, a shift amount keeps its
  low five bits, the operation over constants is its wrapped value, and a `clamp` whose
  constant bounds cross is `min(max(e, low), high)`. A module Tint accepted emits the same
  bytes. GLSL ES 3.00 gets the same answers: ANGLE compiled `(7u / 0u)` with a divide-by-zero
  warning and a value of its own. The generated-kernel differential of #349 found the first
  line on Tint.

- **An integer vector the optimizer folds to zero compiles** (#370). `(v - v).x`, `(v ^ v).y` and
  `(v * 0).x` over a `vec2u` failed with `TS8015`, whose text names the cause:
  `SD0017: literal cannot be spelled by the target`. The fold's zero was a vector-typed literal,
  which no target spells; it is `vec2<u32>(0u, 0u)` now.

- **Each scatter of a kernel function runs its own operator's atomic on WebGPU** (Rule 8.22). A
  kernel function whose loops combine one integer array at any index with different operators
  ran every loop's combine as the last loop's atomic:

  ```ts
  for (let i: u32 = 0; i < ks.length; i++) { bits[ks[i] % bits.length] &= ks[i]; }
  for (let i: u32 = 0; i < ks.length; i++) { bits[ks[i] % bits.length] |= 1; }
  ```

  The first loop's `&=` was dispatched as `atomicOr`. It set the bits of `ks[i]` where the program
  keeps only those bits. The CPU tier ran it as written. The lowering recorded one operator per
  array, the last it saw; each write now takes its own. The generated-kernel differential of #349
  found it.

- **A kernel loop may read the length of the array it writes** (Rule 8.22, #345). This loop ran
  on the CPU with `TS8070`, "line 5 reads "out", which another iteration writes":

  ```ts
  for (let i: u32 = 0; i < out.length; i++) { out[i] = f32(out.length); }
  ```

  `out.length` lowers to `arrayLength(out)`, which reads the length the host fixed when it bound
  the buffer and no element, and the proof read it as a read of `out`. It is a GPU kernel now, one
  dispatch, and Tint (Chromium 141) takes the WGSL it lowers to, which reads `arrayLength(&out)`.
  A read of an element the loop writes at another index is refused as before. The Rule 7.5 bound
  check had the same bug, fixed on its own ("A loop can write the array whose length bounds
  it", below).
  - What a builtin does with each argument is written once now, in `src/core/passes/access.ts`:
    the array `arrayLength` measures, an atomic's place, and the texture `textureStore` writes a
    texel of (#348). The bound check, uniformity and the kernel lowering each skipped inside
    `arrayLength` by hand, and the proof knew the atomics by name; all four ask the table.
  - `src/core/spec-conformance/argument-access.test.ts` holds the table to every overload of
    Tint's `core.def` that TypeShade takes, so a builtin that takes a pointer cannot arrive
    without an answer.

- **A struct member of a uniform sits where `reflect()` says** (§51's rule, extended from arrays
  to structs). In the uniform address space, WGSL aligns a member of struct type to 16 and
  starts the next member at least 16 bytes further on. `reflect()`'s std140 layout already
  reported those offsets, but the emit did not write them.
  - A uniform `interface U { k: f32; inner: In }` put `inner` at offset 4 against `reflect()`'s 16.
  - A `vec2f64` field, which the f64 emulation makes a `DF64Vec2` struct, landed at offset 8.
    Tint (Chromium 141) refused it with `the offset of a struct member of type 'DF64Vec2' in
address space 'uniform' must be a multiple of 16 bytes`, and a host that packs by
    `reflect()` would write bytes the shader read elsewhere.
  - The uniform layout pass now writes `@align(16)`, and `@size` rounded to 16, on such a
    member. The fp64 examples' WGSL goldens gain `@align(16)` on their `vec2f64` uniform
    members.
  - A struct bound as both a uniform and storage whose member would move is refused, as its
    padded arrays already are.

- **A fragment entry that takes its position in a struct marks its console lines with the pixel
  on the CPU, as it does on the GPU** (surface §66; design rule 11.9). `compile().eval` and a
  debug session looked for the invocation of a `console.*` event only in a parameter that takes
  `global_invocation_id` or `position`, so `fs(v: VsOut)`, whose position is a field of its
  input struct, delivered its lines with no `invocation`, where the same call decoded from the
  GPU carries `[x, y, 0]`: the recorded WGSL reads `v.pos`. The CPU now reads the builtin where
  the recorded WGSL reads it, from the parameter that takes it, else from the struct field that
  carries it.

- **The `TS8072` refusal of a package names the file once** (design rule 3.9; surface §68). For a
  specifier with a path after the package, the relative path it suggests took the last segment
  whole and added `.shade.ts`, so `import { fbm } from "shade-noise/noise.shade.ts"` was told to
  write `"./noise.shade.ts.shade.ts"`. The suggestion now leaves the segment's extension and a
  `.shade` off first, and says `"./noise.shade.ts"`; `"shade-noise"` still suggests
  `"./shade-noise.shade.ts"`, and `"#noise"`, a package's import map, suggests `"./noise.shade.ts"`
  where it suggested `"./#noise.shade.ts"`. `src/compiler/ts/link.test.ts` pins both halves on a
  subpath, a scoped package written with `.js` and a `#` specifier.
- **One mistake is one diagnostic where two passes both refused it, in `compile()` and in the
  editor** (proposal 0008 §3; design rule 12.4; surface §28 and §32). `semantic.ts` refused
  `for…in`, `try`, `throw`, `await`, `yield`, a template string and a spread, and the lowering then
  reached its catch-all and added `TS8099 Unsupported statement` or `Unsupported expression` about
  the same node; `throw new Error("neg")` read as four diagnostics in `compile()` and five in the
  editor. `semantic.ts` now records the nodes it refuses, per file, and the lowering's catch-alls
  leave those to it; a node the record does not hold still gets the catch-all, so no statement is
  dropped in silence. What a refused `throw`, `await`, `yield`, template string or spread holds
  is not read again, so `throw new Error("neg")` is one `TS8013`, and so is `await g(...xs)`,
  `await new Date()`, `yield await a` and a tagged template holding an `await`.
  The editor's merged list drops TypeScript's report of what the compiler refused whole: inside
  a refused `throw`, `await`, `yield`, template, spread, async function or generator, or a
  statement a namespace refuses whole (`Cannot find name 'Error'`, TS1308 on an `await`, TS2556
  on a spread argument, TS2322 on `export let T: array<f32, 3> = [...A, 3.]` in a namespace),
  about a value that holds one (TS2322 on a list with a spread, in a local, a field, a static
  field or a default), a global type TypeScript cannot find for such a form (TS2318, `Promise`), TS1103 on
  a refused `for await`, TS2407 on a scalar or a bool a refused `for…in` enumerates
  (`for (const k in 1.)`), and TypeScript's type of the rest element of a list the compiler
  refused as an assignment target. A class whose `extends` writes a base with its own type
  parameter, `class D<T> extends B<T>`, is that `TS8002` alone, where it was followed by `TS8010
"D<f32>" extends "B_f32"` naming the emitted struct, `TS8010` "has no fields" of a class whose
  base has one, `TS8035 "D" declares only static members … Call "D.f(...)"` at its `new`, and
  `Unknown field "x"` at a read of what the base would have given it. So `throw new Error("neg")`, `await fetch(a)` and an
  `async function` are one diagnostic in the editor too, where they were two or three.
  A `var` is refused once: `TS8013` in a body, and `TS8014` at the top level and in a namespace,
  in `compile()` and in the multi-file path alike. One in a body is lowered as the `let` it would
  have been, where the lowering refused it again with `TS8099`, and a `var` override is read as
  the `const` it is. A `var` that declares a parameter or an earlier `var` again is that
  variable, as JavaScript has it, where lowering it as a `let` added `TS8023 Duplicate binding`;
  a sentence about the declaration quotes it as written, `"var b" needs an array type annotation
to take a list, e.g. let b: array<f32, 2> = [...].`, where it quoted `let b`. A use of the name
  says nothing more wherever the `var` is written: `refused-names.ts` finds a `var` anywhere in
  the function around a read, as TypeScript scopes it, and `N.x` and `N.M.x` for a variable a
  namespace was refused no longer add `Unknown identifier "N"`; in the editor, TypeScript's
  TS2454 at a read after the block and its TS2403 on a redeclaration go too.
  An `async` function or a generator is one diagnostic on the function wherever it is written,
  in a body no call lowers too, under the code its position had (`TS8013` on a declaration,
  `TS8020` on a function written as a value, `TS8035` on a class's method or on the function a
  class field holds) and with a true reason in place of "TypeShade functions are pure and
  synchronous", "Generators are not TypeShade functions." and "a plain function or nothing: no
  async, no generator": `"h" is async, and a shader function runs to completion in one call:
there is no event loop to wait on. Remove "async" and each "await".` When the return type
  written is the wrapper, `Promise<f32>` or `IterableIterator<f32>`, the remedy names the type
  to write, `…, and write its return type as f32.`, where following it left a `Promise<f32>`
  the compiler refuses as a type. A mixin's method is named on the class that applies it, `"TD.m"`. Its
  `await` and `yield` add nothing, its body is not lowered, and a call of it is silent: `h(a)`,
  `N.h(a)`, one through an import, `c.m()`, `C.s()` and a mixin's `t.m()`, where these added a
  false `"N" has no function "h"` or `"TD" has no method "m"`; so is a local declared from one,
  `const y = h(a)`, where a read of `y` added `Unknown identifier "y"`. An object literal's async
  method is the literal's one refusal, where its `await` added `TS8013`.
  An interface or an object-type alias inside a namespace is refused once, where the same
  `TS8014` came twice on one span, and a type that names it, `N.I`, adds nothing, where it added
  `TS8002 "N.I" names no struct this file declares`.
  A spread in a list is refused wherever it is written, before the list is counted or asked for
  its type, and names the elements to write when the lowering reads its operand as a vector or an
  array of fixed length: `"...a" spreads a list into a list, which a shader array does not do:
write its elements, a[0], a[1].` (a vector's are `v.x, v.y, v.z`; a long array's `a[0], a[1],
…, a[7]`). Otherwise (a struct, a scalar, a body no call lowers, a namespace's constant, which
  reads no other by its short name) it is `"...s" spreads into a list, which a shader array does
not do: write the elements one by one.` It was `TS8013` "Spread is a JS runtime operation."
  beside `TS8099` "An array literal element must be a value", or beside a count sentence naming
  an arity the author never wrote. The name the list initializes says nothing more where it is
  used, a static field `C.K` included, where it added `"C" has no static field "K"`. A spread
  argument, `f(...args)`, keeps its sentence, once, and `...q` in a list assigned to,
  `[p, ...q] = a`, is the target's `TS8018` alone.
  A generic interface or object-type alias that something uses, directly or through a plain alias
  (`type GF = G<f32>`), is one `TS8010` naming the spelling §32 collects per instance, `"G" is a
generic interface; a generic struct is written as a class, class G<T> { x: T } (surface
§32).`, in place of the "no single set of field types" reason §32 retired and the `TS8002 Type
arguments are not supported yet` at each use. Nothing that names `G<f32>` adds to it: a
  parameter or a return of a function, a method, a static function, a constructor or a function
  a field holds, and a call, a `new` or a local declared from one, in the file that declares it
  or one that imports it (which said `"lib.ts" has no function "h"`); a local, a module constant
  or variable, a binding that holds one or an array of them (which said `Cannot index
struct:array`), and an `as`; and a field of a class or an interface, which a literal of it
  leaves out (it said `Struct H has no field "g"` or `Object literal { x } does not match a known
struct`), and a struct left with no other field. A method, a static function or a constructor
  whose signature names a type refused at its declaration, and a static field holding a function
  that `structs.ts` refused, are refused where written, so a call of one adds nothing.
  `honest-refusals.test.ts` pins 107 shapes whole, code and text, in `compile()` and in the
  editor's merged list with TypeScript's entries included, and seven in `compileTsSources`; each
  new pin fails with the source changes reverted. Measured against `main`: the 82 examples, 205
  neighbours of the changed checks and the docs' 66 `"use typeshade"` fences give identical
  diagnostics, WGSL and GLSL; of 202 fences read as shader files, the 36 that differ are host
  code whose top-level statement is now its one diagnostic in the editor too. Every remedy the
  new sentences name compiles and passes Tint. No code is added or renumbered.

- **A loop the compiler does not lower is refused, never dropped; `i = i + 1` is a counted
  step; `while (ON)` is `while (true)`; a loop's hidden counter is the compiler's own name; and
  an `&&` exit names the clause that is not its bound** (proposal 0008 §4 and §6; design rules
  7.5, 7.1, 2.2, 12.4 and 12.6; surface §17).
  A `FOR` WHOSE UPDATE ASSIGNS A MEMBER, AN ELEMENT OR AN UNKNOWN NAME WAS DELETED.
  `for (let i: i32 = 0; i < 16; v.x += 1.)`, `…; xs[0] += 1)` and `…; zz += 1)` compiled with
  no diagnostic, and the whole loop, body and all, was missing from the WGSL and the GLSL, which
  Tint accepted. The first two are now the sentence `v.x++` and `j += 1` already got,
  `TS8008 for-update must be i++ / i += <const>, or i *= / /= <const>.`, and the third is
  `TS8022 Cannot assign to unknown name "zz".`, as `zz++` is: the same sentence, on the name,
  with the remedy #210 gives a misspelled name (`Did you mean "count"?`) or one written above
  its declaration, and nothing more after a refused declaration of it. `lowerFor` keeps the
  invariant: a `for` it does not lower always leaves an error, and one no other refusal
  explains is a `TS8099` that says the loop was refused rather than left out. A header that
  reads a name whose declaration was refused (`i < n` after a refused `declare const n: i32`)
  is explained by that refusal and adds nothing to it (Rule 12.4), in `compile()` and in the
  editor; for `i = i + n` that also drops main's second `TS8099 Unsupported for-update.`. So
  does a header that calls a function whose signature was refused (`i < lim(1)` after
  `function lim(x?: i32)`, a parameter or return type nothing declares, a string, a rest
  parameter, `number[]`, `this: Foo`, an overload), in the bound, the start, the step and an
  `&&` clause: the one `TS8020` or `TS8002` main gives.
  ONE UPDATE MISTAKE, ONE SENTENCE. `i <<= 1`, `i %= 3`, `i = i * 2`, `i++, j++` and `-i` were
  `TS8099 Unsupported for-update.` (or `Unsupported update operator.`), which named no form,
  while `j += 1` was `TS8008`; every update that is none of the counted forms is that `TS8008`
  sentence now (Rule 12.4). `i = i + c`, `i = c + i` and `i = i - c` are `i += c` and `i -= c`
  spelled out, which the counter already read as `i++` lowers to, and they compile (Rule 7.5):
  `for (…; i = i + 1)` emits `i = (i + 1)`. The sum is typed as the same assignment in the
  body is (Rule 7.1): `i = i + 2.`, `i = i + f32(2)`, `i = i + u32(1)` and `i = i + s` for a
  `u32` `s` on an `i32` counter are the body's
  `TS8003 Type mismatch: cannot + i32 and f32 — no implicit int/float conversion. …` or
  `… cannot + i32 and u32 — WGSL has no implicit integer conversion. …`, where the header alone
  would have lowered the step, retyped it to `i32` and dropped the conversion the author wrote.
  `WHILE (ON)` NEVER ENDS, AND SAYS SO. `const ON = true; while (ON) { … }` with nothing that
  leaves it compiled with no diagnostic, a loop that never ends, where `while (true)` was
  `TS8007`. The loop's check now folds a module constant, a namespace's and a static readonly
  (`ON`, `N.ON`, `C.ON`), a local `const` copied from one, and `!`, `&&`, `||` and a
  comparison over constants (`!PAUSED`, `!false`, `ON && ON`, `N > 0`), so each is the same
  `TS8007`, naming the condition as written:
  `while (!PAUSED) has no break or return in its body, so it never ends. Leave it with a break, or write the exit into the condition.`
  A comparison of floats is folded only over literals and module constants that f32 holds
  exactly, with no arithmetic between (`while (H > 0.)` for `const H = 0.5` is `TS8007`),
  because both targets compute it in f32: `const A = 0.1; const B = 0.2;` then
  `while (A + B > 0.3)` is false there and the loop runs no trip, as `X > 16777216.` over
  `16777217.`, `E > 0.` over `1e-46` and `A + B !== C` are, and each compiles as on main. A
  `?:`, a call, a float comparison over arithmetic or a local (`H + H > H`), or a local `const`
  holding one of those (`const go = !OFF`) is still read as a runtime condition, as Appendix B's
  Rule 7.5 row records. The fold is the loop's own: what a `const` is given as its value, and so
  what a module constant emits, is unchanged.
  A `WHILE` CONDITION IS A `BOOL`, AS AN `IF` OR A `FOR` CONDITION IS. TypeScript reads any value
  there by its truthiness, and `while (k)` on an `f32`, `while (u)` on a `vec3u`, `while (a)` on
  an array, `while (new P())` and `while (E.A)` compiled with no diagnostic, and Tint refused the
  module (`for-loop condition must be bool, got f32`). Each is `TS8003` on the condition, naming
  its type as written, with the spelling that says a number's or a mask's truthiness:
  `while condition must be bool, got f32. Compare it with zero: while (k !== 0.).`, and
  `Reduce it: while (any(b)) or while (all(b)).` for a `vec2b`; a struct, an array, a vector of
  numbers or a constant is told its type alone.
  A LOOP'S COUNTER IS NOT A NAME THE SOURCE CAN REACH (Rule 2.2). A `while` counted with an IR
  local written as `_w` outright, so an author's `_w` in the function, or a second `while`,
  failed in the backend as `TS8015 … '_w' is declared more than once in fn 'main'`, anchored on
  the `"use typeshade"` directive. A `for…of` bound its counter `_i` as a source name, so an
  author's `let _i: u32 = 7` read inside the body read the counter instead, with no diagnostic
  (`s += y + f32(_i)` summed 16 where the program says 38), and `for (const _i of xs)` was
  `TS8023 Duplicate binding`. And a counter named after an author's `function _w`, `function _i`
  or `class _w` hid it from the loop's body, so Tint refused the module
  (`cannot use 'var _w' as call target`, `… as type`) and the compiler said nothing. Both
  counters, like every temporary the lowering names, take a name no local, module constant,
  binding, function or struct has, and bind no source name: `_w_1` and `_i_1` when the name is
  taken, an author's `_i` is the author's, and an `_i` nothing declares is `TS8022`, as the
  editor's `TS2304` already said.
  AN `&&` EXIT IS TOLD WHICH CLAUSE IS REFUSED. `for (let i: i32 = 0; i < 8 && i !== 3; i++)`
  was `TS8006 for exit must compare "i" to a bound`, which it does. It is now
  `TS8006 for exit joins the bound "i < 8" with "i !== 3", and a counted loop's exit is its bound alone. Make "if (i === 3) { break; }" the body's first statement, or write the loop as a while.`
  The bound may stand on either side; the extra clause is negated as one comparison only where
  that is exact (an equality, or an ordering of integers), as `ok` for `!ok`, and as `!(…)`
  otherwise, since `!(x > 0.)` is not `x <= 0.` for a NaN; a clause keeps the parentheses that
  make it one clause (`i < 8 && (a > 0 || b > 0) && c > 0` is told
  `"(a > 0 || b > 0) && c > 0"` and `if (!((a > 0 || b > 0) && c > 0)) { break; }`); and an
  unannotated counter takes its type from the clause that compares it, so
  `i < data.length && data[i] > 0.` gets this sentence and not `cannot compare i32 and u32`.
  Every remedy the sentence names compiles, Tint accepts it, and on the CPU it runs the trips
  of the header written as a `while`, for every input a test tries.
  MEASURED. On main, the member, element and unknown-name updates, `while (ON)`, `while (C.ON)`,
  `while (N.ON)`, `while (!PAUSED)`, `while (!false)`, `while (ON && ON)` and `while (N > 0)`
  gave no diagnostic; an author `_w`, two or nested `while` loops and an author `_i` failed in
  the backend or read the wrong value, and an author `function _w` or `function _i` called in
  the loop gave a module Tint refused. 450 valid programs (the neighbours of every change, all
  examples and journeys and all `"use typeshade"` fences of the docs) give the same
  diagnostics, WGSL and GLSL on main and here, except those main refused or handed Tint a module
  it refused. Measured again after #210: the 89 examples and journeys, the 66 docs fences and
  192 neighbours are identical, the 78 programs of this change that compile pass Tint, and a
  loop that reads a refused declaration is that declaration's one diagnostic in each of the 11
  shapes probed, where main gives two for a spelled-out step (`i = i + n`). Measured again for
  the review: 51 headers that call a function with a refused signature, or a refused class,
  namespace, method, generic or constant, give main's one diagnostic in `compile()` and in the
  editor; of 40 `while` loops on float, integer and bool constants, which main all compiles,
  33 compile identically here and the 7 that never end on either target are `TS8007`, and
  Tint's `const_assert` gives the f32 answer this fold now gives where doubles differed. The
  emit goldens and the API surface did not move. In one case a valid program's emit moves: a
  temporary whose name a function or a struct of the file already has, where nothing in its
  scope reaches that function or struct, takes the next free name (`_w_1`).

- **An operator is checked by the kind of its operands, a bool vector stays out of a binding,
  and a decorator nothing reads is refused** (proposal 0008 §4; design rules 6.7, 6.8 and 7.1;
  surface §1, §4, §7, §27 and §51). Each of these compiled with no diagnostic and then failed in
  Tint, or was silently not the program written (Rule 12.6).
  AN OPERATOR TAKES THE KINDS WGSL GIVES IT. The lowering checked that two operands had one
  type and stopped there, so `a + b` on two class instances or two arrays, `<` or `*` on two
  bools, arithmetic on a `vec3b`, `^` on a bool, `&` on two structs or matrices, `===` on two
  matrices, structs or arrays, any operator on a texture or a sampler, unary `-` on a bool, a
  matrix, a struct or an array, and `+`, `-`, `+=`, `-=` or `*=` on a matrix of doubles
  reached Tint as `no matching overload for 'operator + (A, A)'` (or, for a matrix of doubles,
  as a span-less `TS8015` from the fp64 pass). Unary `+` on a struct, an array or a texture
  lowered to the value itself, where TypeScript's `+a` is `NaN`. Each is now one `TS8003` on
  the line, naming the operator and the type as the author writes it, with the spelling that
  works where there is one:
  `Cannot + A: WGSL has no arithmetic on a struct. Write it field by field.`,
  `Cannot ^ bool: WGSL's ^ takes integers, not a bool. Write a !== b, which is the same.`,
  `Cannot === mat3x3: WGSL compares scalars and vectors, not a matrix. Compare it column by column, all(m[0] === n[0]).`,
  `Cannot *= mat3x3<f64>: the fp64 pass lowers the product of two matrices of doubles and not its compound assignment. Write m = m * n.`,
  `Unary "+" is not defined on A; it takes a number, a vector or a matrix, not a struct. Remove it.`
  `&` and `|` on a bool or a vector of bools stay, as WGSL's non-short-circuiting logical
  operators, and on two scalar `bool`s the editor now reads them as the compiler does: it kept
  TypeScript's TS2447 on the operator and, where the `number` TypeScript types the result as
  reached a `bool`, TS2322, TS2345, TS2363, TS2367 or TS2769, on a program that compiles. The
  projection reads the operation as the `bool` it is, `((a & b) as unknown as bool)`, and a
  cursor on the first character of the left operand reads that operand, not the inserted
  parenthesis, so hover, definition, references and rename on `p` in `p & q` work as they do on
  `u32` operands (the same holds for the parenthesis written before an arrow's one parameter,
  `xs.map(x => …)`); and the
  TS2447 filter's reason no longer calls `^` WGSL's xor on a vector of bools; `+m` on a matrix and `+x` on a number or a vector stay the identity. A float under
  `&`, `|` or `^` keeps the refusal #236 gave it, which leaves two whole numbers the front end
  folds alone: `const AB = A | B`, `const F: u32 = 1 | 2` and `case 1 | 2:` compile as before.
  The one table is `src/compiler/ts/lower/operator-kinds.ts`, and every remedy it names
  compiles. The editor shows the compiler's sentence alone: its merge drops TypeScript's
  TS2365, TS2362, TS2363 or TS2447 on the same operator, and any report about the value, which
  TypeScript types a `number` from the operator alone, in place, through a member or an element
  or through a local declared from it (`(a & b).x` was TS2339, `const b = -a; b[0]` TS7053,
  `const c = a * b; return c` TS2322). `a + b` on two class instances was TS2365 in the editor,
  and `a * b` on two bools returned from a `bool` function three TypeScript diagnostics.
  A VECTOR OF BOOLS IS NOT HOST-SHAREABLE EITHER. Only a scalar `bool` was refused in a
  uniform or storage binding; a `vec3b` field, a `storage<array<vec2b>>` and a bare
  `uniform<vec4b>` reached Tint as `type 'vec3<bool>' cannot be used in address space
'uniform' as it is non-host-shareable`. Each is `TS8051` now:
  `"U.b" is a vec3b; a uniform binding holds no bool, alone or in a vector (WGSL's host-shareable rule). Use vec3u.`
  A workgroup variable, a module `let` and a local hold one as before.
  A DECORATOR NOTHING READS IS REFUSED. TypeScript parses one on a `const` and its checker
  refuses it (TS1206), which `compile()` never ran, so `@group(2) @binding(5) declare const u:
uniform<U>` was emitted at group 0, binding 0, and `@id(7)` on an override and `@bogus` on a
  constant, a namespace's constant, a function's local, an enum, an interface, a type alias, a
  function declared in another function's body, a `static` field, a constructor, an overload
  signature, an abstract member, a mixin, a class expression or a local class vanished;
  `@fragment` on an overload signature left the module with no entry. So did a decorator that
  is not a name (`@N.k`, `@(fragment)`) anywhere, and an attribute of the list where the place
  does not apply it: `@location` on a class or a function, `@fragment` on a field or a
  parameter, `@blend_src` on a parameter, `@diagnostic` on a namespace's function. Each is
  `TS8028` now: `@group` and `@binding` as not applied, since `reflect()` reports the group and
  slot each binding gets, whichever form declares it
  (`"@group" is WGSL's attribute, and is not applied: reflect() reports the group and slot each binding gets. Remove it, and read the slot from reflect() on the host.`),
  `@id` as not applied since the host sets an override by its name, an attribute of the list
  by what it marks
  (`"@fragment" does not apply to a local function: it marks an entry function. Remove it.`;
  on an overload signature, `Write it on the implementation.`), a decorator that is not a name
  as not applied (`"@N.k" is not applied: an attribute is written "@name" or "@name(...)". Remove it.`),
  and any other name by the unknown-attribute sentence. `@builtin` or `@location` on a
  parameter of a function that is not an entry (a helper, a local function, a method) reached
  Tint as `'@location' is not valid for non-entry point function parameters`, and is
  `"@location" does not apply to a parameter of a function that is not an entry: it marks an entry's input or output. Remove it.`
  `@std140`, which vanished everywhere but on a class, says it is not applied:
  `"@std140" is not applied: WGSL lays out a struct by its own rules, which reflect() reports. Remove it.`
  A field that holds a function is a method (Rule 8.16), and its decorator is the method's
  `TS8035`, once, by the class's written name (`Box.get`, where a generic class said
  `Box_f32.get` and `Box_vec3.get`); a decorated method is lowered all the same, so a call of
  it no longer adds `"M" has no method "f"`, and a generic function's misplaced attribute is
  refused once, not once per instance. The editor's merge drops whatever TypeScript says
  inside a decorator the compiler refuses whole (TS1206, TS1239, TS1249, and TS2304 on a name
  the ambient library does not declare), in any decorator of a refused method, and the
  span-less TS2318 for `TypedPropertyDescriptor` a method's `@fragment` drew, so it says the
  one mistake once. A namespace's entry (`namespace N { @fragment export function fs() }`,
  emitted as `@fragment fn N_fs`) drew TS1206 in the editor on each decorator, a program the
  compiler accepts; the service's TS1206 filter takes a namespace's function and its
  parameters as it takes a top-level one's. Surface §4 no longer claims TypeScript cannot parse
  a decorator on a `const`.
  WGSL'S OWN ATTRIBUTES ARE NOT "UNKNOWN". `@workgroup_size`, `@size`, `@align`, `@group`,
  `@binding`, `@id`, `@must_use` and `@subgroup_size` are WGSL's (Rule 2.1), and the sentence
  says so and where the intent goes:
  `"@workgroup_size" is WGSL's attribute, written here as @compute's argument: @compute([64]) or @compute([8, 8]).`
  `@size` anywhere but a struct field, and `@align` anywhere but a field or a class, are named
  as the field's: `"@align" is WGSL's attribute for a struct field, not a function. Remove it.`
  `@align` on a function or a parameter, which compiled as if unwritten, is refused with it;
  `@align` on a class keeps `@align on a class is not applied.` A test holds these lists and
  the attributes the compiler reads to WGSL's own list in the spec-names fixture, `@const`
  aside (a keyword TypeScript does not parse as a decorator).
  MEASURED against main (`6c78035`): every program of the group's findings and of the two
  reviews, each of which main compiled into a module Tint refused or with the decorator
  dropped, is one diagnostic in `compile()` and in the editor. 362 files of examples,
  journeys, documentation fences and valid neighbours (folded bit flags, `+` on numbers,
  vectors, matrices and doubles, undecorated static fields, local functions, namespaces and
  declarations, overloads, a namespace's entry, a constructor, an arrow-function field, an
  abstract class, a mixin, a generic function, an entry's `@invariant @builtin("position")`
  and `@interpolate` parameters, `@diagnostic` on a helper, a `@blend_src` struct) give the
  same diagnostics, WGSL and GLSL as main, but for one intended refusal, a `*=` of two
  matrices of doubles Tint refused; the editor differs only on the three namespace entries,
  which lose TS1206. The emit goldens and the API surface did not move. The one test that wrote `@group(0) @binding(0)` on a declaration, and
  relied on it being ignored, drops it; the projection test that did `a + a` on a `mat<f64>`,
  which Tint refuses, does `a * a`; and three `BUILTIN_NAME` tests whose `vs` had no `@vertex`
  are vertex entries now.

- **A `break`, a `continue`, `&&`, `||` and `?:`, and `workgroupUniformLoad` answer to the
  uniformity walk** (proposal 0008 §4; design rule 8.5; surface §48 and §54). The walk modelled
  `return` alone, so after `if (lid.x > 2u) { break; }` or `continue;` the rest of the loop read as
  uniform, and a barrier, a derivative or an implicit-LOD sample in the body compiled with no
  diagnostic and failed at `createShaderModule`. A `break` or `continue` under a non-uniform
  condition now makes the rest of its loop non-uniform, the next iterations included, so a
  barrier above the jump is `TS8052` as well as one below it. The flow after the loop is the
  loop's own again, so a barrier below the loop still compiles. This holds for `for`, `while` and
  `for…of`. A `break` out of a `switch` case makes the rest of that case non-uniform and nothing
  after the `switch`. A jump carries the environment it was taken in to where it lands, so a
  local that a loop writes is non-uniform after a loop that a non-uniform jump left. A loop's
  condition is read on every iteration, so `i < lid.x + workgroupUniformLoad(w)` is refused. The
  right side of `&&` and `||` is under a branch on a non-uniform left side, so
  `lid.x > 2 && workgroupUniformLoad(w) > 0` and a `textureSample` right of a fragment input are
  refused. So is an arm of a `?:` that WGSL writes as an `if` because its `select` takes no
  struct, array, matrix or vector of doubles: `lid.x > 2 ? workgroupUniformLoad(tile) : z` on an
  array, and a `textureSample` in a struct `?:` on a fragment input, compiled and failed in Tint.
  A `?:` on a scalar or a vector is `select`, which evaluates both arms, and still compiles. An
  `&&`, `||` or `?:` whose operand calls a helper that writes, which the compiler writes as an
  `if` of its own (§26), reads as the operator the author wrote. A jump, a left side or a
  condition that the walk cannot classify, such as `if (done(i)) { break; }` on a helper, narrows
  nothing, as before. `out.length` on a `read_write` storage array (`arrayLength`) is the size
  the host bound, which is uniform: a barrier under `if (out.length > 4)` compiles now, where it
  was refused.
  `workgroupUniformLoad` goes through the same walk as a barrier. It had a rule of its own,
  `TS8034` for any `if` or `switch` around it. That rule refused `if (k > 0.5)` on a uniform and
  `if (wid.x > 2u)`, which now compile. It passed a load after `if (lid.x > 2u) { return; }`, in
  a helper called under a branch on `lid`, in a `while` or `for` that `lid` bounds, below a
  non-uniform `break`, and handed to a helper that writes on the right of `lid.x > 2 &&`, each of
  which is now `TS8052`. Where the walk cannot classify the flow, the load is refused inside an
  `if` or `switch` the author wrote, as before, and compiles elsewhere, as before:
  `opaque() > 0.5 && bump(workgroupUniformLoad(w))` still compiles.
  `TS8052` names the statement whose own condition first made the flow non-uniform, and the move
  that fits it. It used to say "Move it out of the branch" of a barrier that was in no branch:
  `workgroupBarrier() is reached in a loop some invocations leave by a break taken under "lid"
(@builtin(local_invocation_id)), and every invocation of the workgroup has to reach it: one that
does not is a workgroup that waits forever. Move it out of the loop, or break on a value the
whole workgroup shares (a uniform, a module const, @builtin("workgroup_id")).` The other places
  are a return, a loop condition, a continue, a break out of a switch case, the right side of
  `&&` or `||`, an arm of a `?:` ("in an arm of a ?: whose condition reads …", "Call it before
  the ?:"), and a return inside a loop. A loop inside a branch on `lid` is still reached "under"
  that branch, and a `break` on a uniform inside a loop that `lid` bounds names the bound. A
  derivative's sentence hoists the call to the same places. Each move compiles on Tint. The value
  is named as the author wrote it: a helper as it is called, `Lim.hit(…)`, `done(…)` or
  `Gate.open(…)`, where the sentence printed the emitted `Lim_hit(…)`, `main_done(…)` or
  `Gate_open(…)`, and a helper the walk cannot see through by its name, `opaque(…)`, where the
  sentence said "the expression" or "the entry". A derivative's sentence offers
  `@diagnostic("off", "derivative_uniformity")` where the file can carry it: on the entry when
  every entry is top-level, as before, on a top-level function when an entry is a namespace's,
  whose own `@diagnostic` is `TS8028`, and not at all when the file has no top-level function;
  it told a namespace's entry to write the attribute it then refused.
  Measured against main (`6c78035`, with #210) over 9674 probe programs on Chromium 141: 117 that
  compiled before are refused now. Tint refuses 112 of them as written. The other 5 passed Tint on
  main only because loop-invariant code motion moved the derivative out of the loop, which the
  front end does not count, as it did not before for a loop with a non-uniform bound. 25 that main
  refused now compile, and Tint accepts each. 41 refusals read the new sentences, and every other
  program is unchanged. The `?:` and writing-helper cases were measured on their own, on
  Chromium 141 and 153 alike: main compiled each refused one and Tint refuses it, and each one
  kept compiling passes Tint. The editor reports each refusal as `compile()` does, and each pin
  reads both. The examples and journeys give the same diagnostics, WGSL and GLSL as before, and
  the emit goldens and API surface did not move.

- **The editor says what the compiler says, and a message names a type as the author writes it**
  (proposal 0008 §5; design rule 12.7; surface §19, §20 and §52). A runtime-sized storage
  array's `length` hovers the `u32` the compiler reads through `arrayLength` (#271 declared it),
  a sized binding's and a local's keep their literal size, and the hover is pinned beside the
  compiler's one refusal of `src.length * 0.5`, which is also the editor's only diagnostic
  there. WGSL's phony assignment `_ = max(a, 1.)`, which
  compiles, drew TS2304 "Cannot find name '_'" in the editor, and `_ = a + 1.` read as two
  diagnostics. `_` has no WGSL, ECMAScript or §9.3 source, so it is not declared in the ambient
  library; the language service drops TS2304 on the `_` of the statement the compiler lowers as
  phony (an expression statement, or the body of an arrow that returns nothing) and nowhere
  else, so `_ = max(a, 1.)` is clean, `_ = a + 1.` is the compiler's one TS8099, and a `_` read
  as a value is the compiler's one TS8022 in the merged list.
  A message the front end writes names the type of a value, a field, a parameter or a return,
  and a class its sentence is about as a whole, through `authorTypeText` instead of the IR key
  or the emitted struct name: `Function "k" return type mismatch: declared B, got A.` where it
  said `declared struct:B, got struct:A`; `N.P` for a class in a namespace, which printed as the
  emitted `N_P`; `Slot<f32>` for an instance of a generic class, which printed as `Slot_f32`;
  `cannot * vec3u and vec3` for `vec3<u32> and vec3<f32>`; `mat3x3` for `mat3x3<f32>`; `vec3f64`
  and `vec2b` for `vec3<f64>` and `vec2<bool>`; `array<vec3u, 4>` for `array<vec3<u32>,4>`; a
  storage texture with the string literals the author writes, `texture_storage_2d<"rgba8unorm",
"write">`; and what `atomicCompareExchangeWeak` returns as the ambient library declares it,
  `{ old_value: u32; exchanged: bool }`. The sentences about a class read its written name too:
  its declaration (`Field "x" is declared twice on "Slot<f32>"`, `Optional field "y?" on "N.P"`,
  `Field names on "N.P" must be plain identifiers`, `Struct "N.P" is declared more than once`,
  `Struct "S.E" has no fields`), its base and its mixins (`"N.Q" extends "E"`, `"C" extends
"B<f32>"` where it printed `B_f32`, `"N.D" gets the field "t" twice through its mixins`,
  `"B" declares "f" as f32, and "A" declares it as N.P`), a literal, an entry or a
  method call of it (`Struct N.P has no field "z"`, `give "S.VOut" a field with
@builtin("position")`, `"N.P" has no method "q"`), and a struct two files of one program
  declare (`Struct "N.P" is declared in both "a.ts" and "b.ts"`). The interstage refusal (TS8010)
  reads `@location(0) leaves "vs" as vec3 (VOut.uv) and enters "fs" as vec2 (FIn.uv)`.
  A remedy that quotes a type or a call compiles when pasted: `Cast it, e.g. vec3(...)` was
  `vec3<f32>(...)` and `add ": vec4" to the signature` was `": vec4<f32>"`, both TS2315 in the
  editor; a module const whose annotation no call converts (`const K: A = sin(1.)`,
  `mat3x3<f64>`, and `const K: vec3u = u32(floor(2.))`, whose splat `vec3u(u32(...))` is not
  constant) is told `Change the annotation to u32.`, while `const K: vec3i = countOneBits(5)`
  keeps `Cast it, e.g. vec3i(...)`; a class built as a literal is told `new Slot<f32>(...)`; an
  array element of a struct type is no longer told to "cast it"; and a static called on a value
  names its class with no type arguments, `"Slot.m" is static; call it on the class:
Slot.m(...).`, where it said `"Slot<f32>" has no method "m"`. A static of a class in a
  namespace is called nowhere yet (`N.P.m()` reads `N` as an unknown value), so its sentence
  names no call: `"N.P.m" is static, so a value of N.P does not have it.`, where it named
  `N_P.m(...)`. A read or a write of a storage binding whose declared type was refused says
  nothing more (Rule 12.4): `storage<array<vec2h>>` and `storage<mat2x3<f64>>` hold a
  placeholder struct, and `vh[0]`, `vh++`, `mnd = mat2x3()` and `mnd *= 2.` each added a
  sentence about it (`Cannot index struct:array`, `cannot assign to struct:mat2x3
struct:mat2x3 and mat2x3<f32>`), and a function that writes no return type and returns such a
  read, `function g() { return vh[0].x; }`, a method or an arrow alike, made its caller say
  `cannot assign to f32 f32 and void`; each program is now its one TS8002 or TS8027, and a
  write to a read binding keeps its TS8005. A value returned from a function that says it
  returns nothing reads `returns a value of type vec3`, where #249's sentence said `vec3<f32>`.
  An assignment reads in the order it is written, `cannot assign B to A. Types must match.`,
  where it named the place twice (`cannot assign to A A and B`), and its remedy casts the value,
  `e.g. a = vec3(f32(b.x), f32(b.y), f32(b.z))` and `a = i32(b)`, where it added to the place
  (`a + vec3(…)`); a vector assigned to a scalar is no longer told to splat. An argument of
  another class names both, `Argument 1 of "N.f" is P, and "N.f" takes N.P. A struct is its own
type whatever its fields, so pass a value of type N.P.`, where it said `Argument 1 of "N.f" type
mismatch.` and nothing more: TypeScript takes one class for another with the same fields, so
  the editor is silent, and `N.f(new P())` with a top-level `P` beside the namespace's compiled on
  main only because the parameter's `P` resolved to the top-level class (§1); and the note on a
  base and a derived class names them as written;
  and the host import names a type as written where a call or a binding has no host value, `a
vec3f64 waits for change 0013's f64 split` for `an vec3<f64>`, and a binding in its runtime
  errors, `binding "pts" (array<vec2>)` for `(array<vec2<f32>>)`. So do the sentences main
  added since: an array with no size in a parameter, a result or a local (Rule 12.6) reads
  `array<vec4>` for `array<vec4<f32>>` and `N.T` for the struct `N_T`, and 0020's refusal of a
  static builder names an instance of a generic base `Base` and `Base<f32>`, where it said
  `Base_f32`; the form it names, `static make<C extends Base<f32>>(this: { new (): C; … }): C`,
  compiles, where the generic class's own copy of the static returned the class `Base`, which is
  no struct, and was refused as `declared Base, got Base<f32>`. The backend's TS8015, from
  `src/core`'s uniform layout, keeps WGSL's spelling (`array<vec2<f32>,4>`). Measured: the
  audit's and three reviews' probe programs (a class, a namespaced and a generic class, a
  vector, a matrix, an array, a sampler and a texture in each message family) print the author's
  spelling in `compile()` and in
  the editor, and `type-spelling.test.ts` pins them by code and text and pastes every spelling and
  every remedy back; 22 valid programs around `.length`, `_`, namespaced, generic and mixin
  classes, statics, object literals, entries, module consts, binding reads and writes and
  unannotated returns, and a two-file program, give the same diagnostics, WGSL and GLSL as on
  `main`, Tint accepts each, and the emit goldens and the API surface did not move.

- **Sentences written before classes say what is true now, once, where the member is written**
  (proposal 0008 §6; design rules 12.1 and 12.4; surface §26 and §27). Two bodies for one method
  were `TS8035 "C.m" is declared twice; a method has one body and no overloads.`, written before
  overload signatures compiled (#190). They are `"C.m" has two bodies; a method has one body, with
overload signatures above it for each shape it takes.`, said once of the class as it is written,
  where a generic class said it once per instance (`"P_f32.m"`, `"P_vec3.m"`) and a namespaced class
  named its struct (`"N_C.m"`). A second constructor of a generic class is `"P" declares two
constructors; ...` once, where it was `"P_f32"` and `"P_vec2"`, and one of
  a class in a namespace names it as the author writes it outside, `"N.P"`.
  Two bodies for a method, a getter or a constructor in a mixin's class expression compiled, the
  first winning where JavaScript runs the second; each is refused where the mixin writes it,
  `"Tinted(…).lit" has two bodies; ...` and `"Tinted(…)" declares two constructors; ...`, once,
  whether or not a class applies the mixin or writes the member over it.
  Two members that would be emitted under one name are said in the words they are written in,
  with no emitted function and no generic instance: `"P.f" and the static "P.f" would be emitted
under one name. Rename one of them.`, `"P.#m" and "P.m" ...`, `The getter "C.y" and "C.get_y"
...`, where the sentence was `"P_f32.f" and "P_f32.static f" would both be the function
"P_f32_f".` A call of either member adds nothing, where a call on the other side was told to
  call the one that won (`"C.m" is static; call it on the class: C.m(...).`) and a call on a
  generic class's instance was `"P_f32" has no method "m".`
  An `abstract` member with a body was `"D.m" is abstract; a shader function has one body.`,
  named for each class that inherited it, followed by `"D" has no method "m"` at a call, and
  not said at all when the class that extends overrode it (TS1245 in the editor). It is one
  `TS8035` where it is written: `"B.m" is abstract and has a body; remove "abstract", or remove
the body and let each class that extends "B" write it.` (a class that is not abstract, or a
  field that holds a function, is told only the first), for a method, an accessor and a field
  that holds a function alike, and `"Tinted(…).lit" is abstract and has a body; remove
"abstract".` once for a mixin's member. It is said whatever a generic class is instantiated
  with or when nothing instantiates it, and whether or not a class applies the mixin or
  overrides the member. An abstract field with an initializer (TS1267), which compiled, is
  `"B.x" is abstract and has an initializer; ...`.
  An abstract method or accessor with no body in a class that is not abstract (TS1244)
  compiled while nothing called it, and a call was `"B" has no method "m"`. It is one sentence
  at the member: `"B.m" is abstract, and "B" is not; mark "B" abstract, or remove "abstract" and
give "m" a body.`, and in a mixin, whose class cannot be abstract, `"Tinted(…).lit" is
abstract, and the class a mixin returns cannot be; remove "abstract" and give "lit" a body.`
  An abstract overload signature of a method whose body is not (TS2512) compiled, and a class
  extending one that wrote it first was told `"D" does not implement "m", which "C" declares
abstract`, though `C` writes the body `D` inherits; it is `A signature of "C.m" is abstract,
and its body is not; remove "abstract".` (`remove the signature.` below the body, where
  TypeScript takes no signature), and a method any of whose declarations has a body is
  implemented, whichever comes first.
  A class that is not abstract and leaves an abstract method or accessor of its chain
  unimplemented (TS2515) compiled while nothing called the member, and a call was `"D" has no
method "m"`. It is one `TS8035` at the class, `"D" does not implement "m", which "B" declares
abstract; write "m" in "D".`, the members listed in one sentence when there are several. In
  each of these a call, a read, a write or an inherited body that reaches the member adds
  nothing. The check reads the classes collected as structs, so a class in a function body is
  its one `TS8099`; it does not follow a mixin or a base the file does not resolve. An abstract
  field is a member of every struct below the class that declares it, so a class that does not
  declare it again still compiles, where TypeScript refuses it (TS2515).
  None of these sentences says why a class has no field, so a class with none is told that too
  (`Struct "Shape" has no fields. ...`), where the sentence about the member stood in for it and
  a class extending it was told only that its base is no struct; a call of what such a base
  would have given adds nothing. A class of statics alone with a second body for a static stays
  the namespace it is, where it was an empty struct and every use of it `Unknown identifier`.
  A statement at the top level was `TS8014 Unsupported top-level "IfStatement". A TypeShade
file is directive + types + functions + imports.`, TypeScript's node name (a `debugger` was
  "LastStatement") and an inventory from before classes, enums, namespaces and module
  variables. It is named by its keyword: `An "if" statement at the top level runs nowhere; a
shader file declares functions, classes, types, enums, namespaces, constants, module variables
and resources. Move it into a function.`, with the move offered only for what a function body
  takes, "Remove it." for an empty `;` and `debugger`, its own sentence for `import x =
require("./lib")` and `import k = N.k`, and the written text for any other statement. A
  top-level `try`, `throw` or `for…in` was that and `TS8013` on one span, and is `TS8014` alone.
  In a namespace a statement was `A namespace holds functions, constants, classes and
namespaces; this inside "N" has no flattened form. Declare it at the top level of the file.`,
  a remedy the top level refuses; it is `An "if" statement inside "N" runs nowhere; a namespace
holds functions, constants, classes and namespaces. Move it into a function.`, the namespace
  written as the author writes it (`A.B`), and a `try`, a `throw` or a `for…in` there keeps the
  one `TS8013` it gets anywhere. A statement a namespace refuses whole is that one sentence: a
  `try` inside an `if` there was also `TS8013`.
  Each of these reads once in the editor too. TypeScript refuses the same class shapes and
  top-level statements, and the editor showed its report beside the compiler's sentence:
  TS1245 beside `"B.m" is abstract and has a body`, TS2515 beside `"D" does not implement "m"`,
  TS2393 on each of two bodies, TS1108 beside a top-level `return`. The merged list (#210)
  pairs TS1244, TS1245, TS1253, TS1267, TS1318, TS2512, TS2676, TS2300, TS2392, TS2393, TS2515
  and TS2654 with `TS8035`, by the member or the class each is about (every declaration of a
  name declared twice or overloaded, and a class that inherits a base's abstract member with a
  body, through a generic base or a mixin), and TS1101, TS1104, TS1105, TS1108, TS1202, TS1315
  and TS2410 with `TS8014`, and keeps the compiler's sentence.
  Pinned with code and text in `class-methods.test.ts`, `inheritance.test.ts`,
  `semantic.test.ts` (20 top-level and 10 namespace shapes, each asserting the whole diagnostic
  list) and `class-syntax.test.ts`, the class and top-level pins reading both halves, the
  compiler's list and the editor's; each new pin fails without its fix. Measured against `main`:
  147 programs written to compile, the 82 examples among them (abstract members implemented by
  a method, an arrow field, a getter, a field, a parameter property, a class between and a
  mixin; overload signatures, of a method and of a constructor; generic and namespaced classes
  and their statics; a mixin's methods, accessors and a constructor a class overrides, and one
  nothing applies; a static beside an instance method of another name; a class extending a class
  of statics; namespace members; every top-level declaration), give identical diagnostics in
  `compile()` and in the editor, WGSL and GLSL, and every remedy the sentences name compiles and
  passes Tint. A program TypeScript refuses for an abstract member (TS1244, TS1245, TS1267,
  TS2512, TS2515) or for two bodies in a mixin (TS2392, TS2393) that compiled on `main` is
  refused now. No code is added or renumbered.
  A `new` of a class of statics alone names one of its statics, `Call "U.half(...)" directly.`,
  or for one of static fields alone `"K" declares only static members, so there is no value of
it to build. Read "K.a" directly.`, where it named a literal `U.f(...)` the class need not have.

- **A compound assignment to an `f32` rounds in the CPU backends' `f32` mode.** `s += x` computed
  its sum inside the statement, where `froundF32` (`core/passes/precision.ts`) did not reach it, so
  the interpreter and the generated CPU code kept it an f64 sum where `s = s + x` rounded; a host
  call (Rule 11.7) summing in a loop could part from the GPU in the last places. The pass now spells
  it `s = s + x` first, component-wise for a vector.

- **An array with no size is refused where it would leave its storage binding, not by Tint**
  (Rule 12.6, surface §20). A parameter or a result typed `array<T>`, or a struct whose last field
  is one, and a `let` that would copy one, compiled with no diagnostic and reached Tint, which
  refused the module (`runtime-sized arrays can only be used in the <storage> address space`).
  The front end now refuses each in the author's words (`TS8020` for a parameter or a result,
  `TS8099` for a local), with the remedy. A `const` that names the binding (`const a = src`) is
  now the binding, as in TypeScript: it used to emit `let a = src`, which Tint refused as soon as
  `a` was indexed, and now `a[i]`, `a.length` and writes through `a` read and write `src`.

- **`dispatch` and the debugger no longer throw on a `console` call.** The lockstep interpreter
  (`src/core/debug/interp.ts`) had no arm for one: `cpu.dispatch` of a kernel that logged threw
  `typeshade/debug: unknown fn console.log`, as did stepping over the call. It now evaluates the
  arguments and delivers the event to the sink `compileModule` took, with the invocation.

- **`f64()` keeps the whole double of a negated or computed literal** (Rule 5.2, §39).
  `f64(-0.1)`, `f64(-(0.1))` and `f64(1. / 3.)` carried only the `f32` rounding of their value,
  widened as `(x, 0.0)` with the tail lost, while `f64(0.1)` and `const k: f64 = -0.1` carried
  the double. §39 says the cast folds a literal argument at full precision, but it lifted only a
  bare literal: a negated one lowers to a unary minus over it, and `1. / 3.` to a division. The
  cast now folds its argument first, as the retype beside an `f64` does, so each emits the pair
  a declared `f64` carries. For `-0.1` that is
  `vec2<f32>(-0.10000000149011612, 1.4901161415892261e-9)`, where it emitted
  `vec2<f32>(-0.1, 0.0)`. That is the splat the `vecNf64` constructor refusals name, so
  `vec3f64(f64(-0.1))` now carries the double as well. `f64(f32(0.1))` moves the other way. The
  inner cast folds to an `f32` literal that still holds the double 0.1, and the outer one lifted
  that whole, undoing the narrow the author wrote. A call says which precision it means, as it
  does beside an `f64` operand, so the cast now widens that `f32` exactly, to
  `vec2<f32>(0.10000000149011612, 0.0)`, and the CPU oracle reads the same `f32`. The test is
  the retype's own, on the argument as a whole, so `f64(-f32(0.1))` folds as `s * -f32(0.1)`
  does and the two spellings still emit one pair. `f64-types.test.ts` pins each spelling on the
  oracle and on the lowered module under f32 rounding.
- **A refused declaration is the one diagnostic for its name** (Rule 12.4, #171). A declaration
  the front end refuses binds no name, so every later read of it added a
  `TS8022 Unknown identifier` to the refusal, naming a symbol the author did declare: `const y: f32 = g(x)` with
  a mismatched argument, `const r = g(x)` with one missing, `const c = a + b` on two vector
  sizes, `declare const x: f32`, a top-level `let x: uniform<f32>`, each reported once and then
  once per use. An assignment to the name, a compound assignment and a write through it
  (`y.x = 1.`) added `Cannot assign to unknown name` the same way, and `Date.now()` was
  `TS8012` and `TS8022` on the same identifier. The unknown-name report is now dropped only when
  an error stands inside the declaration the name resolves to, or on the name itself, and that
  is checked rather than assumed, so a declaration that was dropped without a diagnostic still
  has every use reported. The name is resolved by TypeScript's lexical rule, so a name read
  outside the block that refused it, read before its declaration, or declared nowhere is still
  `TS8022`. Appendix B's Rule 12.4 row is removed.

- **A GLSL or HLSL name is refused with TypeShade's spelling as the remedy** (#218, Rule 12.1).
  Models, and authors coming from those languages, write the names they know, and the
  compiler refuses them, which is right, but the second sentence pointed the wrong way: for
  `lerp(a, b, 0.5)` it was "Declare it in this file, or import it from another shader module."
  The refusal now names TypeShade's spelling, for the 112 names of the table:

  ```text
  TS8004 Unknown function "lerp". HLSL's lerp is mix here.
  TS8002 Unknown type "float3". HLSL's float3 is vec3 here.
  TS8022 Unknown identifier "gl_FragCoord". GLSL's gl_FragCoord is a parameter here: @builtin("position") pos: vec4.
  ```

  The same holds for `gl_Position = …` and `@numthreads`. `fmod` names the `%` operator and
  says that `mod` floors, since TypeScript's own guess for it, "Did you mean 'mod'?", is the
  one spelling that compiles and answers differently for a negative operand; the editor shows
  the compiler's sentence in its place. `TS8004` quotes the callee's name rather than the
  whole call, for every unknown function, and sits on the name. The table is the MCP server's from
  typeshade/vscode-typeshade, moved into the compiler (`src/compiler/ts/foreign-names.ts`) with
  the two invariants its tests held: every target is a name TypeShade has, and no source is
  one. It is exported from `typeshade/language-service` as `FOREIGN_NAMES`, so that server can
  read it from the compiler it pins. No name is added: accepting `lerp` as a second spelling of `mix` is what Rules 2.1 and
  9.6 exclude, and an alias for `fmod` would change what a program means.

- **One mistake reads as one diagnostic in the editor and in `typeshade check`** (Rule 12.4). A
  mistake both halves see was reported by both: `y = 2.` on a `const` as TypeScript's TS2588 and
  the compiler's `TS8005`, `g(x)` one argument short as TS2554 and `TS8019`, `colr` as TS2304
  and `TS8022`, `cross(v, w)` on a `vec2` `w` as TS2345 and `TS8036`. The language service now
  merges the two halves: where they report one mistake the compiler's diagnostic is kept, since
  it is what `compile()` and the build report and names the remedy in the surface's words, with
  no exception, a misspelled name included (below).
  TypeScript's own knock-on of a value it could not type goes as well: `return max(v, w)` with
  a `vec2` `w` added a TS2322 on the `return`, and now reads as the compiler's `TS8036` alone.
  The same holds for a name or a field TypeScript cannot find, which it types `any`, and for
  what is computed from it: after `const c = lerp(a, b, t)`, `vec4(c * x, 1.)` added a TS2345,
  and after `const t = frame.tiem * 2.`, a `vec3` declared from `t` a TS2322. A return of the
  wrong type was two diagnostics as well, the compiler's on the function's name and
  TypeScript's on the `return`; the compiler reports it on the `return` now, which also says
  which of two returns is wrong, and it reads once.
  `typeshade check` no longer adds a compiler row the service merged away: from `compile()` it
  takes only what the service cannot compute, the backends' `TS8015` and the opt-in `TS8053`.

- **A name the compiler cannot find names the one it is spelled like, in the build as in the
  editor** (Rule 12.1). The editor showed TypeScript's "Did you mean 'albedo'?" for `albdo`,
  and `compile()`, the build and an agent reading either said `Unknown identifier "albdo".` and
  nothing more. The compiler names the fix itself now, at every place a name is written: a
  value, a callee, a type, a field, a field of a struct literal, a `Math` member, a method, a
  static, an enum member, a function of a namespace, an assignment target, an attribute, a
  `@builtin` id, an `enable` extension and an import:

  ```text
  TS8022 Unknown identifier "albdo". Did you mean "albedo"?
  TS8004 Unknown function "clmap". Did you mean "clamp"?
  TS8002 Unknown type "vce3". Did you mean "vec3"?
  TS8022 Unknown field "tiem" on Frame. Did you mean "time"?
  TS8035 "P" has no method "lne". Did you mean "len"?
  ```

  One order holds everywhere: TypeShade's spelling of a GLSL or HLSL name first (`fmod` is the
  `%` operator, not `mod`), then a name of the same kind that exists there and is spelled like
  it, then the place's own remedy. The spelling rule is TypeScript's, so the editor loses no
  suggestion it showed (a test holds the compiler to every one TypeScript makes over a sweep of
  misspellings), with a swap of two adjacent letters counted as one edit, which finds `time` for
  `tiem` and `vec3` for `vce3` where TypeScript finds nothing. A callee is measured against the
  functions only, so `normailze(normal)` names `normalize` where TypeScript named the parameter
  `normal`. A name read above its declaration says that it is read before its declaration, and
  `discard()` that `discard` is a statement. The span is the name itself, and an unknown field
  names its struct as the author wrote it, `Frame`, where it said `struct:Frame`. A call of an
  unknown function still reports what its arguments get wrong, so
  `g(colr)` is both mistakes in the build too. With that, the merge keeps no TypeScript side for
  a misspelling: its TS2552 exception and the foreign-name check it needed are gone.

- **A type the file declares nowhere is refused** (Rule 12.6). A capitalized type name that
  named nothing became a struct of that name, so `l: Lihgt`, `uniform<Frmae>` and a `VsOt`
  return compiled with no diagnostic and died at Tint on a struct the author never declared,
  and `const v: Vec3 = …` read as a mismatch between `struct:Vec3` and `vec3<f32>`. Each is
  `TS8002 Unknown type "Lihgt". Did you mean "Light"?` now. A class declared below its use, an
  interface, an alias, an import and a type parameter stay the types they are, by TypeScript's
  lexical rule. The surface document's first resource snippet, which bound a `Camera` it never
  declared, declares one.

- **Every swizzle draws no error in the editor or in `typeshade check`** (Rule 12.7). The
  ambient library declared a vector's components and its prefix swizzles only, so `v.yx`,
  `v.xx`, `v.zyx`, `c.bgra` and `v.xyzz`, all ordinary WGSL the compiler takes, were TS2339 (the
  last with a wrong "Did you mean 'xyz'?"), so `typeshade check` failed each such program. Each
  vector type is now an interface with every swizzle its size admits, typed by its length, and
  keeps the index signature a native vector takes (below).
  The members are written out rather than generated by a mapped type: that form made every
  check about twice as slow, measured over the examples, and this one costs nothing measurable
  (3.1 s for the 81 examples, against 3.2 s before). A completion still lists the components
  and the prefix swizzles only. `VecOf`, `ScalarOf`, `ComponentKeys` and `Vec64`, the type
  machinery the old shape needed, are gone from the ambient library and from the extension
  table of the language design rules (§9.3), which is shrink-only.

- **An object literal of a class that declares methods draws no TypeScript error.** A local
  `let rng: Rng = { state: 1 }` was TS2741 "Property 'next' is missing" in the editor, the
  surface document's own `Rng` snippet among the programs, while the compiler builds the value from
  its fields (Rule 6.9). The diagnostic is dropped when every member TypeScript finds missing
  is a method or an accessor, and a literal that leaves out a field still reports. Each
  documentation snippet is now checked in the editor as well as compiled.

- **A destructured name whose declaration was refused says nothing more** (Rule 12.4, #171).
  `const { tiem } = frame` followed by a read of `tiem` added `Unknown identifier "tiem"` to the
  refusal of the pattern; a refused declaration is found through a destructuring pattern now,
  as through a plain name.

- **A local declared from a refused one says nothing more either** (Rule 12.4, #171).
  `const u = t * 2.` after a refused `const t = a * b` binds no `u`, since its read of `t` is one
  of the reads kept quiet, so `return u` read `Unknown identifier "u"` beside the one mistake in
  `t`. A declaration that reads a name whose own declaration was refused is now refused with it,
  and says nothing more.

- **A comparison, a bitwise or shift operator, a power or a unary operator on a vector draws no
  TypeScript error** (Rule 12.7). TypeScript types `a < b` on two vectors as a `boolean`, and
  `a & b`, `a << b`, `a ** b`, `~a` and `!m` as a `number` or a `boolean`, where the compiler has
  a mask, an integer vector or a vector of floats. On programs the compiler accepts,
  `return a < b` in a function that returns a `vec3b` was TS2322, `(a < b).x` was TS2339, and
  `select(a, b, (a < b) & (b > a))` was TS2447 and TS2345. The filters that drop arithmetic's
  false positives now read the operator table the projection reads (`ERASING_OPERATORS`), a
  comparison's shape being the `bool` vector of its operands' width, and a local declared from
  such an operation, or a function that returns one with no type written, is written into like
  one declared from arithmetic. A comparison of vectors of
  two sizes, or of a vector and a scalar, is one diagnostic, the compiler's `TS8003`: TypeScript's
  TS2365 and TS2367 are paired with it. The uses of a local whose operation the compiler
  refused, which has no type to write in, draw nothing beside the compiler's report either. `&`,
  `|` and `^` on two scalar booleans, which the compiler takes too, still draw TS2447.

- **A `case` that runs on into the next one is refused** (Rule 7.3, #202). WGSL's `switch` has
  no fall-through, so the lowering ended every clause where its statements ended, and a body
  with no `break` compiled to a different program than the one TypeScript runs, with no
  diagnostic: `case 0: x = 1.` above `case 1: x += 2.; break` gave `k = 0` the value 3 in
  TypeScript and 1 on the GPU. Such a clause, a `case` or a `default:`, is now `TS8017` at its
  label, and the message names the two fixes: end it with `break`, or repeat the shared
  statements in each case. Whether a body falls through is TypeScript's own reachability, the
  analysis `tsc` applies
  with `noFallthroughCasesInSwitch`: an `if` with no `else` leaves on one path only, and a
  `break` inside a loop leaves the loop. A clause that runs on only into empty clauses at the
  end of the switch runs nothing more in TypeScript either, so it is not refused. A program
  ported from WGSL, whose cases need no `break`, gains one per case. Appendix B's Rule 7.3 row
  is removed.

- **A read of workgroup memory no longer shows as unassigned in the editor on TypeScript 5.7 and
  later** (`docs/language-service-api.md` §6, surface §24). `let tile: workgroup<array<f32, 64>>`
  takes no initializer, and a kernel writes it through an element (`tile[i] = x`), so
  TypeScript 5.7 and later reported every read of it as TS2454,
  `Variable 'tile' is used before being assigned.` TypeScript 5.6, the version this repository
  installs, never reports it. The site's Playground bundles TypeScript 5.9, where
  `workgroup-scratch`, `workgroup-reduce`, `compute-sync` and `workgroup-tile-2d` showed the
  error and would not compile. The language service now drops TS2454 when the name resolves to
  a top-level `let` annotated `workgroup<T>`, and since the next entry to any module variable.
  A local read before its first assignment still reports it. Measured over the Playground's 82
  examples under TypeScript 5.9.3: 4 with an error before, 0 after.

- **A module variable with no initializer is zero on GLSL ES 3.00 too** (surface §24, Rule
  6.5). §24 says a per-invocation variable with no initializer is zero, and WGSL, the CPU oracle
  and the CPU codegen start it there, but the GLSL writer declared it bare, `uint hits;`, and
  GLSL ES 3.00 §4.3 lets such a global enter `main()` with an undefined value. A counter that
  starts at zero on WebGPU counted up from whatever the driver left in it on WebGL2, and so did
  a static field the file writes, which is the same variable (Rule 8.13). The writer now spells
  the zero of every shape the variable can hold: `uint hits = 0u;`, `vec3 tint = vec3(0.0);`,
  `mat3x2 m = mat3x2(0.0);`, `float[3] ring = float[3](0.0, 0.0, 0.0);`, and a struct's
  constructor over the zeros of its fields. The WGSL does not move, and no golden moves: no
  example that renders on WebGL2 declares such a variable. Each shape compiles and links on
  ANGLE and on Tint, the compile gate's two compilers. With the value defined on every target,
  the editor drops TS2454 on a per-invocation `let` as it does on workgroup memory: under
  TypeScript 5.7 and later, `let hits: u32` counted with `hits += 1` read as used before being
  assigned.

- **An `f64` module variable compiles** (surface §24 and §39, Rule 6.5). §39 says a pass
  rewrites every `f64` into `vec2<f32>` before a backend sees one, and the pass rewrote the
  constants, the structs, the bindings and the functions but not the module variables. So
  `let big: f64`, with or without an initializer, and a `vec3f64` or an `array<f64, 2>` one,
  reached the writers as `f64`, and `compile()` failed with TS8015
  (`SD0040 f64 type leaked past fp64Lower`) while the editor reported nothing. A module
  variable is now rewritten as a binding is, and its initializer, which the front end folds to
  literals, lowers to the pair a declared `f64` carries: `let big: f64 = 0.1` is
  `var<private> big: vec2<f32> = vec2<f32>(0.10000000149011612, -1.4901161415892261e-9);`, and
  with no initializer GLSL writes the zero, `vec2 big = vec2(0.0);`. Each shape compiles and
  links on ANGLE and on Tint, and the CPU oracle computes it as the double.

- **A module variable hovers as `let`** (Rule 6.5, Rule 12.7). #188 made every binding hover as
  `const name: T`, since a binding is always declared `const`. The front end records a module
  variable as a binding too, so from then on `let hits: u32` hovered as `const hits: u32`, and
  workgroup memory as `const tile: array<u32, 64>`. The hover now says `let` for a module
  variable, and a binding beside it keeps `const`.

- **The editor indexes a vector and an `f32` matrix by a runtime value** (Rule 12.7, surface
  §49). `m[i]` on a `mat4` or a `mat2x3` with an `i: u32`, a `for` counter as the index, `v[i]`
  and `v[0]` on a vector, and `m[0][1]` were `TS7053` in the language service on programs the
  compiler lowers, because the ambient library gave both types numeric literal keys only, the
  rule of an emulated double's constant lane. Both take an index signature now, as
  `array<T, N>` does. A `mat4<f64>` still takes no runtime index in either layer. An index past
  the end (`m[4]`) and an `f32` index are the compiler's to refuse (`TS8016`, `TS8003`), as on
  an array, and no longer draw a `TS7053` beside its sentence. A swizzle outside the components
  and the prefix swizzles (`v.yx`, `v.zyx`), which the README and the ambient library had called a
  false negative, was a false positive; every swizzle is declared now (above).

- **Two refusals around a vector of doubles name the reason and a remedy that compiles**
  (Rule 12.1, Rule 12.5, §27, §39). `select(a, b, m)` with `vec3f64` arms and a `vec3b` mask,
  which a comparison of two `vec3f64` now gives, read
  `select with a vec3<bool> condition picks per component and needs 3-component arms; got vec3<f64>.`
  The arms had three. The fp64 pass picks a vector of doubles whole, by one bool, and has no
  per-component pick over its hi/lo planes, so the `TS8003` now reads
  `select with a vec3<bool> condition has no emulated-double form; got vec3<f64> arms. The fp64 pass picks a vector of doubles whole, by one bool — narrow the arms, select(vec3(a), vec3(b), m), or keep the doubles with min(a, b) or max(a, b) where the pick is a componentwise minimum or maximum.`
  A mask of another width keeps the count sentence. A `vecNf64` compared with an `f64` or an
  `f32`, `a < b` or `a < 0.5` (whose literal is lifted to `f64`), read
  `Type mismatch: cannot compare vec3<f64> and f64. Types must match.` It now ends the way
  `vec3 < f32` does:
  `A vector of doubles combines with a scalar only through + - * /; splat the scalar with vec3f64(f64(x)) to get a vector.`
  The splat wraps the scalar in `f64()` because the constructor takes `f64` components only, so
  `vec3f64(0.5)` and `vec3f64(t)` with an `f32` `t` are `TS8019`, and `f64()` of an `f64` is
  that value. A `vecNf64` declared, assigned or a field given such a scalar gets the same
  sentence. Where a splat fixes nothing, the text is unchanged: `Types must match.` for an
  integer, another width, a vector of `f32`, and a `vecNf64` given to a declared `f64`. No code
  changes.

- **`&`, `|` and `^` refuse a float operand where it is written** (Rules 7.1 and 12.6). The
  binary operators compared only the two operand types, so `a & b` on two `f32`s compiled with
  no diagnostic and emitted `return (a & b);`, which Tint refuses with
  `no matching overload for 'operator & (f32, f32)'`. Two `vec3`s did the same, and two `f64`s
  or two `vec3f64`s reached the fp64 pass and came back as a span-less
  `TS8015 Backend emit failed: … [SD0041]`. Each is now one `TS8003` on the expression, naming
  the conversion that compiles:

  ```
  Bitwise "&" needs i32 or u32 operands, got f32. Convert first, e.g. u32(a) & u32(b), or
  reinterpret the bits with bitcast<u32>(a).
  ```

  A vector is told `vec3u(a)`, and an emulated double to narrow first, `u32(f32(a))` or
  `vec3u(vec3(a))`. A float beside an integer (`u & a`) gets the same sentence; it was a type
  mismatch whose remedy began with `f32(intVal)`, which makes two floats. Two whole numbers the
  front end folds are kept: `1 | 2`, or flags declared `const A = 1`, are `f32` by Rule 5.1's
  default, and an enum member, a module constant and a `case` label take the number (§12), as
  before. Where such a pair is emitted rather than folded, as `const x = 1 | 2` is in a function
  body, it still reaches the targets as `(1.0 | 2.0)`. The compound forms (`&=`, `|=`, `^=`)
  already refused a float target, `f32` included.

- **A comparison of two emulated-double vectors is a vector of bools** (Rule 7.1, §27, §39).
  `a < b` on two `vec3f64` was typed as one scalar `bool`, where every other vector comparison
  is the `vecN<bool>` of its width, as WGSL's typing table has it. So it was refused wherever a
  mask goes (`TS8003` returned as a `vec3b` or passed to a `vec3b` parameter, `TS8022` on `.x`)
  and accepted where a bool goes: `if (a < b)` compiled with no diagnostic and reached Tint as a
  `<` on two `DF64Vec3` structs, `no matching overload for 'operator < (DF64Vec3, DF64Vec3)'`.
  All six comparisons of two `vecNf64` of one width now yield `vecNb`, which `any`, `all` and
  `!` take, and `if (a < b)` is the `TS8003` two `vec3` operands get. The fp64 pass lowers them
  to `df64_vN_lt` through `df64_vN_ne`, which run the scalar comparator on each lane, so each
  operand is evaluated once. Like the scalar comparisons they read no guard, and a module whose
  only f64 work is comparing vectors gets no `_fp64` binding. A vec64 beside a scalar, another
  width or a vector of `f32` is still `TS8003`. Measured on SwiftShader: all six comparisons at
  widths 2 to 4, in both flavors, compile on Tint (module and render pipeline) and on WebGL2
  (both stages, linked). `f64-types.test.ts` holds the double on the CPU oracle and the lowered
  module on the f32-rounding oracle to one answer, lane by lane, where only the low word decides.
  The `double-bounds` journey tests points against a box near 1e7 with
  `all(box.lo <= p) && all(p <= box.hi)` on `vec3f64`, whose quarter-unit margins an f32 cannot
  see; it compiled before this with no diagnostic and emitted the structs' `<=`.
- **A vector of doubles built from an `f32` says so, and names `f64()` of it** (Rule 12.1,
  Rule 12.5, §39). `vec3f64(0.5)`, and `vec3f64(t)` with an `f32` `t`, read
  `Vector constructor component count mismatch.`, though one argument is the right count for a
  splat. A vector of doubles takes `f64` components only, and a constructor is not one of the
  places §39 retypes a literal, so the `0.5` is an `f32`. The `TS8019` now reads
  `vec3f64 splats an f64; got f32. Widen the scalar first: vec3f64(f64(x)).`
  Written out, `vec3f64(0.5, 0.5, 0.5)` read `Vector constructor element type mismatch: expected f64.`,
  which named no remedy. The `TS8003` now reads
  `vec3f64 takes f64 components; got f32. Widen each f32 component first, e.g. vec3f64(f64(x), f64(y), f64(z)).`
  Each sentence names the constructor as written, `vec3<f64>(0.5)` included, and the remedy
  at its width. Where `f64()` is not the fix, the text is unchanged: an integer, a bool, a
  vector of `f32`, a wrong count, and an `f32` given to a vector of integers. The constructor
  still takes no literal and no `f32`, and the codes are unchanged.

- **A loop can write the array whose length bounds it** (Rule 7.5). This loop over a
  runtime-sized storage array was `TS8006`, "for bound reads xs, which the loop body writes":

  ```ts
  for (let i = 0; i < xs.length; i++) { xs[i] = f32(i); }
  ```

  That is the loop the rule is written around, and the most common one over data. The bound
  check treated a write to an element as a write to the name, and `xs.length` lowers to
  `arrayLength(xs)`, which reads the name. A runtime array's length is fixed when the host binds
  the buffer, so the check no longer looks inside `arrayLength`. A bound that reads an element,
  or a field beside the array, is still refused when the body writes it.

- **The four noise twins hash their lattice exactly** (#184). `domain-warp`, `ocean`,
  `kaleidoscope` and `starfield` hashed a lattice point with `fract(sin(dot(p, k)) * 43758.5453)`
  on both surfaces. WGSL bounds `sin` only to 2^-11 on [-π, π], and the multiply puts that
  error above the fraction, so the GPU need not reproduce the oracle's value. Each now uses an
  integer hash, lowbias32 with xxHash's primes, keeping its top 24 bits and scaling them by
  `2^-24` rather than dividing, because WGSL lets `/` round. Nothing in the hash may differ by
  driver. `examples/lattice-hash.test.ts` pins that with the determinism report, and checks the
  oracle and the generated CPU code against a JavaScript reference bit for bit, negative
  lattice points included. The twins still reflect identically to their originals. The emit
  goldens of the eight files moved.

- **A hex literal with an `e` in it is an integer** (#182, Rule 5.1). `x * 0x9e3779b9` on a
  `u32` was `TS8003`, because the classifier took any `e` or `E` in a literal's text for a
  decimal exponent, prefix or not. `0xE` was the smallest case. Every standard hash constant
  has an `e` (`0x9e3779b9`, `0x85ebca6b`, `0xc2b2ae35`), so none of them could be written the
  way references spell them. A `0x`, `0b` or `0o` literal is now an integer whatever its
  digits, and emits the decimal it spells. A literal type in a union had the opposite defect:
  it read TypeScript's normalized text, in which `1.0` is `1`, so `type L = 1.0 | 2.0` was an
  `i32`. It is an `f32` now. Both read the source text through one helper, `isIntegerWritten`.
- **The editor types a function whose return is vector arithmetic as the vector it returns**
  (#162, surface §14, proposal 0004). A function that writes no return type returns what its
  body does (Rule 8.19), and TypeScript typed `return p * 0.5` on a `vec2` as a `number`: on a
  program the compiler accepts, `glow(uv).x` was TS2339, `tint(glow(uv))` TS2345, completion
  after `glow(uv).` offered nothing, and an arrow function handed to a call whose parameter
  returns a `vec2`, `apply((x) => x * k, uv)`, was TS2322 on its body beside a global
  `Cannot find global type 'Promise'`. The language service now writes the return type the front
  end gave the function into the text TypeScript reads, `: vec2` after the parameter list of a
  function, a method, a getter, an arrow function or a function expression whose return does
  arithmetic, with parentheses around an arrow function's bare parameter, and reads an arrow
  function's expression body as the value its TS2322 rule is about. The front end records each
  such type in a side table keyed by the function's node, so `CompileTsSourceResult` keeps its
  shape. Plain `tsc` is unchanged, and the README lists its TS2339 on such a call. The plasma
  journey's `toUv` returns a product with no type written, and the gate's editor check passes on
  it; `examples/inferred-returns.shade.ts` returns one from `Orbit.at`, and the path tracer drops
  the annotations it carried for the editor's sake.

- **The editor types a local built by vector arithmetic as the vector it is** (#162).
  `const uv = p.xy * frame.scale` gave `uv` the type `number` in the language service, because
  TypeScript has no operator overloading. So on a program the compiler accepts, `uv.x` was
  TS2339, `tint(uv)` was TS2345, completion after `uv.` offered nothing, and hover said
  `number`. The TypeScript program now reads each open document with the front end's type
  written in (`const uv: vec2 = …`), and every answer maps back to the text as written:
  diagnostics, hover, completion, references, rename, semantic tokens and `positionAt`. Only
  an unannotated `const` or `let`, a local or a module constant, is written into, when its
  initializer applies an operator TypeScript types as a `number` or a `boolean` and its type
  is a vector (of `f32`, `i32`, `u32`, `bool` or emulated doubles) or a matrix (of `f32` or
  `f64`). Plain `tsc` is unchanged: the README now lists the TS2339
  it reports on a swizzle of such a local among the documented classes. The plasma and ray-cast
  journeys drop their annotations, and the gate's editor check passes on them as written.

- **A local function or a parameter that takes a function is what its name means, whatever
  builtin shares it** (Rule 9.5). `step(i)` on a parameter `step: (i: i32) => void` reached
  WGSL's two-argument `step` and was `TS8019 step expects 2 argument(s), got 1`, and a local
  `const log = (x: f32): f32 => x * 100.` called as `log(2.)` computed WGSL's `log`, 0.693
  where TypeScript computes 200, with nothing said. A name a body declares now wins over every
  builtin, as TypeScript's lookup finds it first, a fold's callback included; a function of the
  module keeps the precedence Rule 9.5 records. An arrow function whose body is a barrier,
  `const sync = () => workgroupBarrier()`, runs it, where it was `TS8034 … is a statement with
no value`.
- **`return g()` where `g` returns nothing calls `g` and returns nothing** (Rule 8.19). In a
  function written `: void`, it emitted `return g();`, which WGSL refuses: a call of a function
  with no return type is no value to return. It is `g(); return;` now, in any function. A field
  that holds a function written `: void` whose body is an assignment, `hit = (d: f32): void =>
this.hp -= d`, was `TS8099 Unsupported binary operator`; it runs the assignment.
- **The CPU paths hand a function a copy of an aggregate it takes by value, as both GPU targets
  do.** A JavaScript vector, matrix, array or struct is the caller's own object, so a function
  that wrote what its caller passed changed its by-value parameter too: `a.add(a)`, with `add`
  writing its object, computed 4 on the oracle, the codegen and the debugger where WGSL and GLSL
  ES 3.00 compute 3, and `f(g)`, with `f` writing the module variable `g`, read 5 where both
  targets read 1. A function that writes anything now copies such a parameter as it is entered,
  and one that writes nothing, which cannot tell the two apart, pays for no copy. What an `inout`
  parameter holds as a function returns is stored back into the variable passed there, which a
  scalar a closure writes needs. The f32 rounding the debugger runs by default no longer wraps a
  parameter taken by reference, which is storage it would have made `__fround(n) = …` of.
  `src/core/cpu-aliasing.test.ts` pins both cases on every path.
- **`this` in a static a derived class inherits is the class the call names** (Rule 8.13, §26).
  It was the class that wrote the member, silently: `Derived.twice()` read `Base.K` where
  `Derived` declares its own `K` (6 where TypeScript computes 10), an overridden `this.k()` ran
  the base's (1, TypeScript 7), and `this.hits += 1.` run through `Derived.record()` wrote
  `Base.hits`, where TypeScript gives `Derived` a `hits` of its own. The static is lowered again
  for each class that inherits it, with `this` as that class, and the last is refused with the
  fix.
- **A static field beside a function of its name is refused, and a mistake in a body a class
  inherits is said once** (Rules 8.9, 8.12 and 12.4). `static #k = 2.` beside `static k()`
  compiled to `const A_k: f32 = 2.0;` beside `fn A_k() -> f32`, which WGSL refuses as a
  redeclaration, and so did a public static field beside an instance method of its name, which
  TypeScript keeps on two sides of the class; both are TS8035 now, naming the two members and the
  name they share. A body a class inherits is lowered again for that class, and an error in it was
  reported once per class that inherits it (`Unknown identifier "nope".` twice for one base and
  one derived class); it is reported once. One that fails only for the class that inherits it
  (`weigh(this)` with `weigh` taking the base, `this.#k`, a write through `this` to a static that
  class does not declare) is reported when an entry or a top-level function reaches it through
  calls, and dropped, with every function that calls it, when nothing does: a derived class that
  never called `score()` could not be declared before.
- **A member a class that extends declares as another kind is refused, as TypeScript refuses
  it** (Rule 8.16, §26). A method over a field of the class above, a method over an accessor
  and an accessor over a method compiled, each to the derived class's member, where TypeScript
  refuses the program (TS2425, TS2426, TS2423); each is TS8035 now, naming both members, and so
  are the same changes where one side is a field that holds a function, and `super.f` on such a
  field (TS2855). An accessor over an abstract field, which TypeScript takes, computed 0 where
  TypeScript computes the getter's value: the abstract field is a member of every struct below
  the class that declares it, and a body that class wrote read the member. It is refused with the
  fix, `abstract get f(): f32`, which means the same and reaches the accessor.
- **Field initializers run in TypeScript's order** (Rule 8.14, §26). Every initializer ran
  before the constructor's body, base first, and a derived class's initializer for a field its
  base initializes too was dropped: `class B extends A { limit: f32 = 5. }` built a `B` whose
  `limit` was `A`'s 1, where TypeScript gives 5. A base's initializers now run in its
  constructor, the derived class's parameter properties and its own initializers when
  `super(...)` returns, and those of a class that inherits its constructor when that body
  returns, so an initializer that reads `this.limit` reads what the base's constructor left.
  Measured on `main`: `B` above with `constructor() { super(); this.limit *= 10. }` over an `A`
  whose constructor adds 1 gave 20, TypeScript 50; it gives 50.

- **GLSL declares a struct before a module constant or variable of its type** (#179). The GLSL
  ES 3.00 writer emitted the constants and the top-level `let`s above the struct section, so a
  `const SPHERES: array<Sphere, 4>` or a struct-typed top-level `let` named a type that was not
  declared yet. ANGLE refused it with `'[' : syntax error` or `'Cursor' : syntax error`, on both
  stages, while Tint accepted the WGSL. The struct section now comes first. A module variable's
  struct type is also in every stage's scope, as a constant's already was, because a module
  variable is emitted into every stage: the #179 reproducer failed in the vertex shader for that
  reason alone, although only the fragment entry reads the variable. Measured on the compile
  gate's WebGL2: both stages compile and link. One golden moves, `class-syntax.fragment.glsl`,
  by the order of three lines.
- **The optimizer no longer shares a value across a write to what its callee reads.** A call's
  value depends on its arguments and on every module name its callee reads, and cse, licm and
  gvn saw only the arguments: `let a = h(x * 2.); gp = 5.; let c = h(x * 2.)`, with `h`
  reading the module variable `gp`, gave 12 at O1 where O0 gives 36, and licm lifted the same
  call out of a loop that writes `gp`. `passes/effects.ts` now keeps a second table, `fnReads`
  (the module names each function reads, through the functions it calls), and a call's roots
  include it. A helper that holds a barrier or `workgroupUniformLoad` now counts as an effect
  (it was taken for pure: `sync();` was dropped at O2 and two `ld()` were shared), and
  `workgroupUniformLoad` itself is an effectful intrinsic. DCE keeps an unread binding whose
  initializer has an effect: a write becomes the call statement it amounts to, and an effect
  that writes nothing, such as `workgroupUniformLoad`, keeps its declaration, since a
  `@must_use` builtin cannot stand as a call statement. None of these moves a golden byte.
- **`array<i32, N>(…)` and `array<u32, N>(…)` emit integer literals** (§18). The call form
  emitted `array<i32, 3>(1.0, 2.0, 3.0)`, which neither target accepts; it now types each
  element the way the list form does, one helper for both, so `array<u32, 2>(-1, 2)` is refused
  at the source.
- **The documents and comments name what the class rules and the directives accept.** The
  `TS8035` catalogue matches what #190 left refused, and surface §50 and AUTHORING.md no longer
  call `subgroups` an extension no use can derive (the subgroup built-in values derive it).
- **Test reasons cite roadmap rows by name, not line number**, and a test checks the cited row
  exists; CI's actions run on Node 24 (`actions/checkout`, `actions/setup-node` v5).

- **`capabilityMatrix` says `declarable: false` for all nine derived capabilities** (Rule 10.1,
  §50). `bgra8unormStorage` (#147, derived from a storage texture's format) and `packed4x8Dot`
  (#152, derived from the packed 4x8 calls) came back `declarable: true`, although
  `DeclarableCapability` excludes both and `module({ enables })` refuses them at compile time:
  the matrix read a hand list in `src/core/backend.ts` that still stopped at the seven kind- and
  call-derived ids, and its JSDoc still said three. The list now lives once, in
  `src/core/ir/derived-capabilities.ts`, private: `DeclarableCapability` is `Capability` minus
  its members and the matrix reads the same array, so the type and the table cannot part
  again. Measured after: eighteen rows, nine derived, nine declarable. `AUTHORING.md`'s
  capabilities section said "the seven", and says nine now; surface §50 and
  `docs/language-design.md` §10.1 state the same count. Pinned in
  `src/core/capability-matrix.test.ts`, whose expected set is checked against the type.
- **A bare `@location` parameter takes its value from a debug configuration** (`typeshade/debug`,
  `docs/debugging.md` §4). `fs(@location(0) uv: vec2)` with `"inputs": { "uv": [0.5, 0.25] }`
  ran on `[0, 0]` and returned `[0, 0, 0, 1]`: the resolver filed the value under `uv.uv`,
  the spelling it builds for a struct field, and the run read the parameter back under `uv`.
  A bare parameter is now spelled by its own name and nothing else, so the unknown-input
  sentence names `uv` rather than `uv, uv.uv`, and beside a struct field of the same name the
  bare name is the parameter and `s.uv` the field. The struct form is unchanged. Pinned in
  `src/core/debug/config.test.ts` through `startDebugSessionFromConfig` from `typeshade/debug`.
- **`TS8004` names what to do instead of a plan phase** (Rule 12.1, Rule 12.5). After
  `Unknown function "foo(a)".`, a call to a name nothing declares read
  `Function calls (Phase 6) need a visible callee.`, a pointer into a plan that finished long
  ago. The second sentence is now the remedy,
  `Declare it in this file, or import it from another shader module.`, and the code is the same.
- **The optimizer keeps what a call writes, and the debugger copies what it stores** (§19,
  §26). Each of these made the emitted shader, or the stepper, disagree with the CPU oracle:
  dead-code elimination dropped an unread `let` whole, write and all, so `const unused = next()`
  on a helper that bumps a module variable vanished from both emits while the oracle, which runs
  no optimizer, ran it (it now keeps the call as a statement); the effect table named a method's
  write by the callee's own `self_` instead of the receiver, so copy propagation read `p` where
  `const before = p` was written before `p.bump()`, and the GPU returned the bumped value where
  the oracle returned the one before; the struct-constructor fold turned `o.b = rng.next();
o.a = rng.next(); return o` into a constructor that evaluates its fields in declaration order,
  swapping the two draws, and now leaves a run with a call that has an effect as written; and the
  debug stepper bound an aggregate at `let`, `var` and assignment by reference, where the oracle
  and the codegen copy it as both targets do, so `before` showed the bumped value while stepping.
  Each is pinned in `src/compiler/ts/sequence.test.ts`, which fails with the fix taken out.
- **A product of two matrices of one non-square shape is refused at the operator**
  ([#169](https://github.com/typeshade/typeshade/issues/169)). WGSL's matrix product cancels
  the shared dimension, `matKxR * matCxK -> matCxR`, so the left operand's columns must equal
  the right operand's rows. `lowerBinary` compared the two operands' type keys and, when they
  agreed, typed the expression as the left operand — and two matrices of one non-square shape
  have one key, so nothing ever looked at their dimensions. `mat2x3 * mat2x3` compiled with
  zero diagnostics and reached Tint as `(a * b)`, which answers `no matching overload for
'operator * (mat2x3<f32>, mat2x3<f32>)'`; `binResultType` had refused the same pair in the
  `fn()` EDSL all along (`SD0001`), so the two surfaces disagreed. The check now runs on both
  spellings: `a * b` and `a *= b`, the latter also requiring the product to land back in the
  target's own shape. The compound path had a second hole of the same family — the refusal of
  `/` and `%` on a matrix lived only in `lowerBinary`, so `m /= n` and `m %= n` emitted on a
  shape WGSL gives neither operator; both are refused now. §40 said "A pair whose dimensions
  do not meet is refused, naming both shapes", which was true only of `m * v` and of two
  square shapes of different size; it is true as written now.

- **Two GLSL spellings that parted from WGSL, and two comments that misread the specs**
  (#141). `ldexp` built 2^e from ONE biased exponent, and `(e + 127) << 23` is the bit pattern
  of 2^e only while `e + 127` lands in [1, 254]. Swept against WGSL over every legal exponent,
  -149 to 128, on a WebGL2 driver with x = 1.0 and x = 0.75: the old spelling disagreed on 22 of
  278 (23 for 0.75) and the disagreements were not near misses — `ldexp(0.5, 128)` was +Inf
  where WGSL gives the finite 2^127, and below e = -127 the biased sum goes NEGATIVE, so
  `ldexp(1.0, -149)` was -1.6225928e32 where WGSL gives 0. That second, worse half was not in
  the issue. The scale is now built in two halves, which the same sweep found agrees on all 278
  for both mantissas; the alternative `e / 2` split was swept too and also agreed, and the
  comment says so in case a driver is ever found whose signed `>>` is logical.
  `pack4x8unorm`'s GLSL inline used `round()`, whose exact half GLSL ES 3.00 §8.3 lets an
  implementation resolve either way, where WGSL §17.12 DEFINES the pack as
  `⌊ 0.5 + 255 × min(1, max(0, e)) ⌋`. It now spells WGSL's own formula, which is the right
  spelling either way — but it does NOT make the pack deterministic across the two targets, and
  the first measurement that said it did was taken wrong. Eight inputs whose f32 product with
  255 is exactly an odd half were passed to a WGSL driver's native builtin as CONSTANTS, and the
  driver, the new inline and the CPU oracle all answered half-up. Tint const-evaluates a literal
  argument and answers its own way, so that says nothing about the instruction a driver issues:
  swept at RUNTIME over 511 inputs `e = f32(i) / 510`, the driver's builtin and the inline part
  on 34 of them (i = 1 packs 0 on WGSL and 1 on GLSL, i = 5 packs 2 and 3). The sweep carries
  the intermediates out losslessly, which settles the mechanism rather than guessing it: `e` and
  the f32 product `clamp(e, 0, 1) * 255` come back BIT-IDENTICAL from the two targets, so
  nothing upstream of the rounding differs; 66 of those products land exactly on k + 0.5, and on
  the 34 whose k is even the builtin answers k — the even one — while both the GLSL inline and a
  WGSL inline of the same formula answer k + 1. `pack4x8snorm` is the same picture and harder:
  509 inputs, 244 exact halves, 122 partings, and at a product of -125.5 the builtin packs the
  byte 130 (-126) against both inlines' 131 (-125). So both 4×8 packs stay `target` rows with
  the sweep in their notes; only `ldexp` leaves the column. The same const/runtime split is what
  made `ldexp(1.0, -149)` look like a subnormal. The `pack2x16*` rows stay too: those are native
  GLSL builtins defined with `round()`, and no spelling of ours reaches them.
  And the four `pack` rows are REACHABLE now. The determinism walk takes a node's float kind
  from its RESULT type, and a pack answers a `u32` of bytes, so every one of them was dropped
  before its accuracy row was consulted — a module calling all four and nothing else reported an
  EMPTY list. A pack's float kind is the one it READS, and the two `pack2x16*` rows had been
  dead the same way since the report was written. One row of that shape is left and is filed
  rather than fixed ([#175](https://github.com/typeshade/typeshade/issues/175)): a
  `textureGather` on an INTEGER texture is `filtered` for the same footprint reason a float one
  is, but `DeterminismEntry.elem` is the exported `'f32' | 'f64'` and an integer gather has no
  float kind, so reporting it widens a public union. An `it.fails` pins it.
- **The CPU oracle rounds a pack's scale in f32, the way both targets do.** `pack4x8unorm`,
  `pack2x16unorm` and `pack2x16snorm` multiplied by the scale in f64 and rounded that. A GPU
  multiplies in f32, so on a value whose f32 product lands exactly on k + 0.5 while its f64
  product lands just under, the oracle rounded DOWN where both targets round up: measured
  against the emitted GLSL inline over the 511 inputs `e = i/510`, the f64 form parted from it
  on 127 of them, and at `e = 0.8098039031028748` the oracle packed 206 against both targets' 207. An oracle that agrees with NEITHER target is the one thing it may not be. `pack4x8snorm`
  already had the `Math.fround` and documents the mechanism; its three siblings now match it.
  The `fma` comment claimed WGSL's is "a SINGLE rounding, atomic" in contrast to GLSL's
  `a * b + c`. Neither spec says that: WGSL §15.7.4.1 makes `fma` inherited from `x * y + z` and
  its note allows an ordinary multiply then an ordinary add, and GLSL ES 3.00 §4.5.1 allows the
  same two-step. The comment now states what both specs allow, and keeps the real point — that
  the `fma` spelling is the form Apple/Metal has not been observed to fold back into a plain f32
  product — as the observation about a compiler that it is. `const-fold`'s `EXACT_BUILTINS`
  comment now names `fract` as the entry whose exactness was checked rather than assumed:
  `fract` of a tiny negative may be 1.0 or the f32 below it, and measured,
  `fract(-1e-30)` is exactly 1.0 on WGSL AND on a WebGL2 driver, with the fold agreeing.
- **The ambient library declares what the compiler lowers** (§49, #157). Four rules the editor
  stated more NARROWLY than the compiler, which is the worse of the two drifts: red squiggles on
  a program that compiles. `select` takes any scalar or vector WGSL gives it, bools and bool
  vectors and emulated doubles included, where `T extends Numeric` refused the first two; the
  vector constructors take a component vector anywhere rather than first only, so `vec3(x, v2)`,
  `vec4(x, v2, w)` and `vec4(x, y, v2)` are clean in the editor as they always were in the
  compiler; and a cast takes a `bool` (`f32(true)` is 1.0), except `f64`, which widens an `f32`
  and takes nothing else. A new `ambient-parity.test.ts` asserts the AGREEMENT rather than
  either verdict, with rows on both sides — a row where both refuse is as much the subject as
  one where both accept, and several rows the audit listed as disagreements
  (`normalize` of a scalar, `sign` of an unsigned vector, `ldexp` with a float exponent,
  `arrayLength` of a fixed array) turned out to agree already and are pinned so.
  TWO rows are left disagreeing on purpose, with the cost measured: `vec4(x, v3)` and
  `vec4(v2, v2)` are real WGSL the compiler takes, and declaring either adds a second
  TWO-argument `vec4` overload, which costs TypeScript the contextual type it uses to infer
  through vector arithmetic — `vec4(mix(c * 0.5, d, 0.5), 1.)` then reports TS2769 on a program
  that compiles, because `mix` infers from the `number` the arithmetic erased rather than from
  the `vec3` the context supplied. `vec4(c * 0.5, 1.)` is far more common than either, so the
  editor is better off without them until the #43 filter can restore a shape through a nested
  call; both are pinned as `it.fails`. A binding declared with a TYPE LITERAL rather than an
  interface is still refused by both layers: accepting it means synthesising an anonymous
  struct, which is a compiler feature rather than a parity fix, and it is pinned as it stands.
- **Compare-exchange, the uniform load and the texture barrier** (§48, #152).
  `atomicCompareExchangeWeak(x, cmp, val)` stores `val` only when the location holds `cmp` and
  answers a STRUCT — what the location held before, and whether the store happened. WGSL gives
  that struct no writable name: measured on Tint, a variable declared with
  `__atomic_compare_exchange_result<u32>` is "invalid type for variable declaration", and
  `r.oldValue` is "struct member oldValue not found". So the result is bound by inference, its
  fields are spelled `old_value` and `exchanged` the way the target spells them, and NO struct
  declaration is emitted — WGSL's is built in, and declaring one would shadow it. The type
  exists in the IR and in the editor and in neither backend's output. `workgroupUniformLoad(w)`
  reads one value out of workgroup memory with a barrier on each side, so it carries a
  barrier's placement rules (Tint: "'workgroupUniformLoad' must only be called from uniform
  control flow") and takes a place in `workgroup<T>` memory rather than storage ("no matching
  call to 'workgroupUniformLoad(ptr<storage, u32, read_write>)'"); a render entry needs no rule
  of its own, because a workgroup variable read from one is already refused where it is read.
  `textureBarrier()` joins `workgroupBarrier` and `storageBarrier` with the same two rules, and
  belongs to the `readonly_and_readwrite_storage_textures` language feature, which
  `reflect().requiredLanguageFeatures` reports — it compiles with no storage texture in sight,
  so nothing else in the module says so. All three are WebGPU-only and fail closed on GLSL ES
  3.00, which has no compute stage. `examples/compute-sync.shade.ts` is the gate witness,
  registered `renderable: false`. The oracle does not exercise the "weak" in the name: it runs
  one invocation at a time, so a comparison that holds cannot be beaten to the location, and
  the retry loop WGSL documents is correct on a device and here.
  While adding that example the compile gate caught `'shared' is a reserved keyword` from Tint
  with no diagnostic from the compiler first: the identifier sanitiser guards GENERATED names
  only, so an author's local named after a WGSL reserved word reaches the driver unchanged. The
  example renames its own local and says why; closing the gap is its own change.
- **The packed 4x8 integer builtins** (§47, #152). Eight builtins that read a `u32` as four bytes
  or write four back — `dot4U8Packed`, `dot4I8Packed`, `pack4xU8`, `pack4xI8`, their two `Clamp`
  twins, `unpack4xU8` and `unpack4xI8` — were each an unknown name. They are authorable now,
  with the types WGSL gives them: the unsigned dot is a `u32` and the signed one an `i32`, but
  BOTH packs answer a `u32` — the signed pair included (index.bs:20307, :20341), because the
  result is four bytes in a word and not a number with a sign — and a plain pack TRUNCATES each
  component to its low byte while the `Clamp` form saturates first. Typing the signed packs
  `i32` emitted WGSL Tint refuses ("cannot assign 'u32' to 'i32'"). The
  values are not read off a specification: each call was DISPATCHED on a real device and the
  buffer read back, and the CPU oracle was written to those numbers — `dot4U8Packed(0x01010101,
0x01010101)` is 4, `dot4I8Packed(0x80808080, 0x01010101)` is -512,
  `pack4xU8(vec4u(0x1FF, 0, 0, 0))` truncates to 0xFF, `pack4xU8Clamp(vec4u(400, …))` saturates
  to the same byte, and `unpack4xI8(0x04FD02FF)` is (-1, 2, -3, 4).
  GLSL ES 3.00 has no form of any of them, so a module using one derives the new
  `packed4x8Dot` capability and fails closed there with the capability named, while its WGSL
  half still emits. On the WGSL side there is NOTHING to declare, and the issue's expectation of
  an `enable` directive is measurably wrong: Tint refuses `enable
packed_4x8_integer_dot_product;` as not an extension ("Possible values: 'clip_distances',
  'dual_source_blending', 'f16', 'primitive_index', 'subgroups'") and compiles every one of the
  eight with nothing declared. It is a WGSL LANGUAGE feature, so the emitted module carries no
  directive and `reflect().requiredLanguageFeatures` reports
  `packed_4x8_integer_dot_product` for a host to check on `navigator.gpu.wgslLanguageFeatures`.
  A file that declares its own function under one of the eight names keeps the call to its own
  function, and then needs neither the capability nor the language feature.
  `examples/packed-bytes.shade.ts` is the gate witness, registered `renderable: false`.
- **An unsigned texel coordinate reaches GLSL in a form it takes** (§46, #147). WGSL types a
  texel coordinate `i32, or u32` and this surface accepted both, but GLSL's `texelFetch` has no
  unsigned overload: measured on a WebGL2 driver, `texelFetch(t, uvec2(0u, 0u), 0)` is "no
  matching overloaded function found" while `texelFetch(t, ivec2(uvec2(0u, 0u)), 0)` compiles.
  So `textureLoad(t, vec2u(...), 0)` compiled clean here and failed on WebGL2. An unsigned
  coordinate now takes an id that wraps it in the signed constructor of the texture's own width,
  on the 2d, 3d and array forms; a SIGNED coordinate keeps the ids every existing program
  already uses, so no emit that worked moves a byte.
- **A texture is asked about a level, a storage array about its layers, and a gather about a
  const** (§46, #147). `textureDimensions(t, level)` was `expects 1 argument(s), got 2` while
  the GLSL column had spelled `textureSize(t, int(level))` all along — measured accepted on
  Tint and on WebGL2, including with a non-constant level. `textureNumLayers` on a
  `texture_storage_2d_array` answered "takes a sampled texture; … has no sampler", the wrong
  answer and the wrong reason; it is a `u32` now, WGSL-only like the rest of the storage family.
  And `textureGather`'s component takes a module `const`, because WGSL asks for a
  const-expression rather than a literal (a local is still refused: its value is not known until
  the shader runs).
- **`bgra8unorm` storage, behind the capability the device makes it need** (§46, #147). The
  format list held the sixteen a device stores to with nothing requested, because a format
  outside them compiles on Tint and then fails at `createBindGroupLayout`. `bgra8unorm` is the
  seventeenth and the first that is not core: measured on two independent Chromium builds, a
  device with no feature requested refuses it ("Texture format TextureFormat::BGRA8Unorm does
  not support storage texture access StorageTextureAccess::WriteOnly"), a device that requested
  `bgra8unorm-storage` takes it at `write`, and BOTH refuse it at `read` and at `read_write`.
  Tint compiles every one of those spellings, so no shader compiler and no compile gate can
  tell them apart. So the format is authorable at `write`, refused at the other two with the
  reason that is about this format, and derives the new `bgra8unormStorage` capability from the
  binding's own format — which is how `reflect().requiredFeatures` tells a host which feature
  to request.
- **`reflect().requiredLanguageFeatures`** (§46, #147). A WGSL LANGUAGE feature is not a device
  feature: it is not requested at `requestDevice`, it is either in the browser's WGSL
  implementation or not, and a host checks for it before it creates the shader module.
  Reflection now reports `readonly_and_readwrite_storage_textures` when the module binds a
  storage texture at `"read"` or `"read_write"`. Measured on Chromium:
  `navigator.gpu.wgslLanguageFeatures` reports the name, the module compiles with and without a
  `requires` directive, and a `requires` naming a feature the browser lacks is refused — so the
  check belongs at the host and the emitted source carries no directive.
- **A storage `textureDimensions` takes no mip level** (§46, #147). The sampled and depth
  textures gained the two-argument form with this item; a storage texture must not have it, and
  the difference is measured rather than reasoned: Tint answers `no matching call to
'textureDimensions(texture_storage_2d<r32float, read>, u32)'` against 33 candidates, because a
  storage texture has exactly one mip level. The extra argument is refused where it is written.
- **The ambient texture declarations describe what the compiler lowers** (§46, #147). `E` is
  constrained to `f32`, `i32` and `u32` ("T must be f32, i32, or u32"), so `texture_2d<bool>` is
  red in the editor as it always was in the compiler; `textureLoad` and `textureGather` are
  typed by the texture's element — the ARRAY gathers included, which declared the element
  parameter and then returned a plain `vec4` anyway — so a fetch or gather from a
  `texture_2d<u32>` is a `vec4u` in both layers rather than a `vec4` in one; every texel coordinate takes either integer vector; and
  the level query and the storage layer count are declared. Each of these was a program one
  layer accepted and the other refused.

- **The two portable spellings that were not** (§45, #154). `abs` and `dot` carried no registry
  entry, which claims a builtin spells the same on every target. Measured on a WebGL2 driver,
  `abs(uvec3)`, `abs(uint)`, `dot(ivec3, ivec3)` and `dot(uvec3, uvec3)` are each "no matching
  overloaded function found", while `abs(ivec3)` and `dot(vec3, vec3)` compile — so the claim
  held for most forms and not for two, and a shader using either emitted GLSL that no WebGL2
  context would take. An unsigned `abs` is now the identity on GLSL (which is what it is), and
  an integer `dot` becomes a `_idot` helper with one overload per vector type the module uses —
  a helper rather than an inline sum, because an inline splices both arguments once per
  component after every optimizer pass has run. The signed `abs` and the float `dot` keep the
  portable spelling. The choice is one exported rule, not one per front end: the `fn()` node
  graph is the other authoring surface, and while it built the portable id it kept emitting the
  same `abs(uvec3)` and `dot(ivec3, ivec3)`. It now asks the same function, and an integer `dot`
  there returns the integer kind its operands share instead of an `f32` the value never was.
  `examples/integer-math.shade.ts` is the gate witness: its GLSL half links only because of
  this.
- **The scalar conversions take a scalar, and a literal that fits** (§45, #154). `u32(-1)`
  emitted `u32(-1.0)` — a negated literal is not a literal, so the fold that retypes one never
  saw it — and Tint accepts that while refusing the `u32(-1)` the author wrote; it is now
  `u32(-1) is out of range: a u32 holds 0 to 4294967295, and the two targets compute different
values for a float that does not. …`, with the two numbers each of them answers and a `clamp`
  example carrying the TARGET's own bounds. The refusal is for FLOATS, because that is where the
  two targets disagree: measured, `u32(-1.)` is 0 on WGSL and 4294967295 on GLSL ES 3.00, and
  `u32(4.3e9)` is 4294967295 there and 5032960 here. It reaches a `const` REFERENCE as well as a
  spelled-out literal, which is the shape that actually got to a driver — const propagation
  writes the value into the call before either backend sees it — so a negated literal, an alias
  of another const and a `Math.floor(…)` initializer are all values the rule can see. A RUNTIME
  conversion is untouched: `let k: i32 = -1; u32(k)` stays a call, bit-preserving on both.
- **An integer conversion is folded, not range-checked** (§45, #154). `u32(i)` on an `i32` is a
  bit REINTERPRETATION, and both targets perform it and agree: measured, `u32(-1i)` compiles on
  Tint and is 4294967295, and a WebGL2 driver compiles `uint(-1)` and answers 4294967295 too.
  What Tint refuses is the unsuffixed `u32(-1)`, because an unsuffixed integer literal is an
  ABSTRACT integer and an abstract integer must be representable in its target — a fact about
  the spelling, not about the program. This backend writes `u32` literals with their `u` and
  `i32` literals with no suffix, so once const propagation had substituted a negative `i32`
  constant into a `u32()` call, the module Tint saw was the one it refuses, with nothing in the
  author's file saying `-1`. The conversion is now folded to the literal it yields — `u32(-1)`
  is emitted as `4294967295u` — so no spelling Tint refuses is produced and no legal program is
  turned away. The fold WRAPS the way the hardware wraps, through the same helper the const-fold
  pass uses: the compile-time folder worked in doubles while the pass worked in 32-bit integers,
  so the two disagreed about the same expression (`i32 100000 * 100000` is 1410065408 on both
  targets and 10000000000 in doubles, `i32 1 / 2` is 0 there and 0.5 here), and every rule that
  compares a compile-time value against what the GPU will compute was comparing the wrong one.
- **The scalar conversions, continued.** `f32(vec3(...))` was accepted by
  the surface, refused by Tint ("no matching constructor") and compiled by a WebGL2 driver as
  `float(vec3)`, which silently takes `.x` — the two targets disagreed about whether the
  program existed, and it is now `f32() takes a scalar; got vec3<f32>.` An emulated double is a
  scalar for this rule, so `f32(f64(x))` is unchanged. An integer-written literal in a builtin
  with no float form types as `i32`, the way WGSL materialises an AbstractInt, so
  `countOneBits(5)` compiles where it used to be refused as an `f32`; `countOneBits(5.)` keeps
  its refusal. On the CPU oracle, `length(e)` and `distance(e1, e2)` answer for a scalar (WGSL
  defines them as `abs(e)` and `abs(e1 - e2)`, and both targets compile them) where the oracle
  threw `v.reduce is not a function` on a program the GPU ran. `abs(-2147483648)` on an `i32`
  is recorded rather than fixed, with the reason, and pinned as an `it.fails`.

- **Every texture argument is checked before emit** (§42, #145). WGSL types each plain argument
  of a texture read exactly, and only the WIDTH of a coordinate and a whole-number LITERAL were
  checked, so anything else went through untouched: `const l: i32 = 2` as a level emitted
  `textureSampleLevel(t, s, p.xy, 2)`, an `f32` layer emitted
  `textureSampleLevel(t, s, p.xy, 1.0, 0.0)`, `textureSample(t, s, vec2i(0, 0))` emitted an
  integer sampling coordinate, `textureLoad(t, vec2(0., 0.), 0)` a float fetch coordinate,
  `textureSample(ramp, smp, u32(2))` on a `texture_1d` emitted `2u`, and a storage texture's
  coordinate was checked by nobody at all — Tint answers "no matching call" to each about
  generated code, and GLSL ES 3.00 silently rounds. An author now reads one sentence naming the
  cast in their own file: `textureSampleLevel level must be an f32; got i32. Write f32(l).`,
  `textureStore on a texture_storage_2d<rgba8unorm, write> takes a vec2 coordinate; got
vec3<i32>.` A sampled read takes a normalised `f32` coordinate, a texel fetch a whole `i32` or
  `u32` one, a layer, mip level and sample index an integer, and a `level`, `bias` and
  `depth_ref` an `f32`. A BARE number is still retargeted rather than refused, because it has no
  type of its own on this surface — `textureSampleLevel(t, s, uv, 0)` still emits `0.0` and
  `textureStore(dstArr, at, 0, v)` still spells its layer `0` — but an explicit `i32(0)` is
  answered like any other `i32` instead of having its cast silently deleted. The whole family
  now carries one code, `TS8041`: the width check and the fractional-literal check were
  `TS8003` before, and splitting one sentence shape across two codes gave no caller a reason to
  care. The TEXTURE being wrong — a sampled texture handed to `textureStore`, an access mode
  that forbids the call — stays `TS8003`.
- **The stage a texture read and an atomic belong to** (§43, #145). Three WGSL rules are now
  checked at the entry, over the call graph, with the chain named. `textureSample` and
  `textureSampleArray` join the front end's fragment-only table, which already held the bias and
  comparison forms, so a vertex entry sampling a plain 2D texture reads the front end's sentence
  and a span in its own file rather than the backend lint's `SD0109`; the lint's own table gains
  the thirteen ids it was missing (the three bias forms, the four comparison forms and the six
  coarse and fine derivatives), so the two layers now hold the same nineteen. `textureStore` was
  the only member of the fragment-or-compute table; it now holds every `atomic*` builtin
  ("Atomic built-in functions must not be used in a vertex shader stage", wgsl.txt:25422), read
  off the intrinsic catalogue so one added there is covered by existing, and ANY call touching a
  storage texture declared `"read_write"` — a read, a `textureDimensions`, a `textureNumLayers`
  — recognised by the argument's own type, because that rule is about the RESOURCE and
  `textureLoad` is the id a sampled texture uses too. A `"read"` storage texture and every
  sampled fetch stay legal in a vertex entry. The refusal is `"atomicAdd" is only valid in a
fragment or compute shader; "vs" is a vertex entry. WGSL allows an atomic built-in in a
fragment or compute stage only.`; `textureStore`'s wording moved from "is not valid in a
  vertex shader" to the same shape. `FRAGMENT_ONLY_CALLS` and the new
  `FRAGMENT_OR_COMPUTE_CALLS` are exported for the derivative-uniformity walk to seed from, and
  the front end's table and the lint's are pinned EQUAL by a test that derives what they should
  hold from the intrinsic catalogue, with every fix string pinned beside it. No emit changed:
  the compile gate's whole corpus (91 examples at this commit) is byte-identical.

- **A hover at the end of a name answers for that name**
  ([#56](https://github.com/typeshade/typeshade/issues/56)). The language service resolves a
  hover through `nodeAtPosition`, whose span test is half-open, so one offset past `k` in
  `let k = 1.` was the whitespace after it: the service fell through to TypeScript's quick
  info and answered `let k: number` where the compiler lowered an `f32` — the very answer the
  symbol-table hover replaced. The end of a name is where an editor leaves the caret after
  typing it. `getHover` now resolves through `touchingNodeAtPosition`, which mirrors
  `ts.getTouchingPropertyName`: a position inside a token still belongs to that token, and only
  one that lands in no identifier answers for the identifier ending exactly there. A local, a
  parameter and a struct field are each pinned at `name.end`. `nodeAtPosition` keeps its
  half-open rule for completions, rename and the TS1206 filter, which are written against it.
- **A name a target reserves is reported where it is written** (§62,
  [#103](https://github.com/typeshade/typeshade/issues/103), `TS8068 RESERVED_NAME`). A struct
  field named `half` compiled to WGSL Tint accepts and to GLSL ANGLE answers with
  `'half' : Illegal use of reserved word` — a line number in generated text, for a word the
  author wrote on a line of their own; the same held for a module constant, an override, a
  module variable, a struct's own name and, on the WGSL side, for each of the 146 tokens that
  spec reserves for future use. (A binding was already refused, but by the GLSL writer, with
  only the file's directive to point at.) The check runs on the name the emit CARRIES, so a
  class's static field is judged as `Cls_member` and a namespace's member as `Ns_member`, and
  the message names both spellings when they differ while underlining what the author typed;
  all three spellings of a struct are read, since a `class`, an `interface` and a `type` alias
  are one struct to the emitters. The severity follows the target's role: a WGSL word is an
  error, because WGSL is the program, and a GLSL ES 3.00 word a warning, this package's
  existing answer for "the second target cannot take this module" — `wgsl` stays, `glsl` comes
  back undefined, and the GLSL writer fails the emit closed on the same names, so a module that
  would not have produced GLSL anyway is never refused outright for a word it never emits. A
  compute kernel has no GLSL form at all and is not held to that list: `examples/array-length.shade.ts`
  now carries the `half` field and Tint takes it on every gate run. What the GLSL writer renames
  for itself — a local, a parameter, a function name — is not reported. Both lists are the
  target's own: WGSL's 26 keywords and 146 reserved words transcribed from the spec source,
  GLSL ES 3.00's read off ANGLE's version-gated lexer at shader version 300, which is why
  `buffer`, `shared` and `packed` are absent — all three are spellings a WebGL2 driver accepts
  and a later spec does not. Each language's SHAPE rules are read too: `__` at the front and
  the bare `_` for WGSL, and `gl_` at the front or `__` anywhere for GLSL ES 3.00, both
  measured on ANGLE rather than read off the spec.
- **The GLSL writer's rename can no longer land on a name already in scope**
  ([#103](https://github.com/typeshade/typeshade/issues/103)). `sanitizeReservedIdents` renames
  a local, a parameter or a function whose name GLSL ES 3.00 reserves, and it chose the new
  spelling knowing only the function's own names: a local named `float` beside a module
  constant named `float_` became two `float_`s in one scope, and the GLSL compiled cleanly and
  answered `4` where WGSL and the CPU oracle answered `12`. The rename now sees every
  module-scope name, and it numbers the suffix (`float_1`) instead of repeating the underscore,
  because `float__` is itself illegal: measured on ANGLE, an identifier containing `__` is
  "reserved as possible future keywords". The pass also renames a helper named `main`, which
  had been emitting a second `main` beside the stage entry of that name.
- **A `bool` module const that is neither true nor false is refused on its declaration**
  (§12, [#64](https://github.com/typeshade/typeshade/issues/64)). `const K: bool = 2` reached
  the fail-closed bool arm of each writer's `literal` and came back as
  `TS8015 Backend emit failed: … [SD0017]: bool literal 2`, anchored on the file's
  `"use typeshade"` directive — the one line that says nothing about the declaration — while
  its integer siblings have reported `TS8003` on the declaration since #17. The check now sits
  beside theirs at lowering: `true`, `false`, `1` and `0` still emit, and anything else is
  `Module const "K" is bool, but 2 is neither true nor false. Write true, false, 1 or 0.` on
  the `K: bool = 2` it underlines. Like the integer arms, the constant is not defined, so each
  use adds its own `TS8022`; the writers' `SD0017` arms stay, since the `fn()` EDSL surface can
  hand them a `ConstDecl` carrying anything.
- **Three texture programs Tint refused compiled clean.** `textureSample` on a
  `texture_cube_array` in a vertex or compute entry (the cube-array id was in neither
  fragment-only table) is now refused under the written name like the other implicit-LOD
  forms; `textureStore` in a vertex entry, or in a helper one reaches, is refused in one sentence
  (WGSL allows a texture write in a fragment or compute stage only); and the layer of
  `textureLoad` and `textureStore` on a `texture_storage_2d_array` is retyped to an integer, so
  a bare `0` no longer emits `0.0`. Found by the spec audit's test critique and confirmed with
  `compile()` on main.
- **`getDiagnostics` lists the two halves in document order.** The language service appended
  every TypeShade diagnostic after every TypeScript one, so a problem list could read 28:1
  before 27:3. The merged list is now sorted by span start, then span length, then source.
- **`compileTsSources` keeps the structs, bindings and overrides `compileTsSource` accepts**
  ([#74](https://github.com/typeshade/typeshade/issues/74), roadmap 0.5 item 14). The multi-file
  entry point lowered functions and module constants and collected nothing else, so a one-file
  program with a `class` struct, a `declare const atlas: texture_2d<f32>` or a
  `declare let heights: storage<array<f32>>` compiled through `compile()` and was refused
  through `compileTsSources` with "Unknown identifier", and a two-file program with either could
  not be compiled at all. Every file's structs, bindings and overrides are collected and merged
  now, a multi-file program being one module: a name two files declare is reported once, naming
  both, each file's `declare` bindings are numbered after the earlier files' so two firsts do
  not share a slot, and the result reports `structs`, `bindings` and `overrides`. Module
  constants keep the entry-only rule.
- **`@compute(...)` refuses an argument it cannot read instead of defaulting to 64**
  ([#118](https://github.com/typeshade/typeshade/issues/118), `TS8037 WORKGROUP_ARG`).
  `@compute({ workgroup: [8, 8, 1] })`, `@compute(128)`, `@compute("big")` and `@compute(SIZE)`
  compiled with zero diagnostics and emitted `@workgroup_size(64)`, so the author asked for one
  size and dispatched against another. The decorator is now read from its AST: `@compute` and
  `@compute()` keep the default of 64, an array literal of one to three whole numbers (across
  lines, or through `as const`) is the size, and anything else is reported at the argument in
  one sentence naming the form. The y/z rule (`TS8026`) is unchanged.

- **A conditional on a struct or a fixed-length array emitted code both backends reject** (§31,
  [#113](https://github.com/typeshade/typeshade/issues/113)). `c ? a : b` on two structs compiled
  with zero diagnostics and emitted `select(Ray, Ray, bool)` on WGSL, which Tint refuses —
  `select` is declared for a scalar or a vector, and WGSL has no ternary — and `((c) ? r1 : r2)`
  on GLSL, which a WebGL2 driver refuses too: `'?:' : ternary operator is not allowed for
structures in ESSL 1.0 and webgl`, and the same for arrays. That second half corrects a
  reading of the ES 3.00 spec, whose ternary takes any two operands of one type; the driver is
  what the emitted code has to satisfy. Neither target has an operator, so the rewrite is
  neutral and runs in the shared pipeline: the conditional is hoisted into a slot and an `if`,
  exactly as a multi-arm conditional expression is hoisted into a slot and a `switch`. A helper
  function would have been shorter and wrong — its arguments are evaluated before the call, so
  both arms would run, and an arm holding a call that discards would discard unconditionally.
  The `if` also retires a documented under-fix in the ANGLE workaround pass, which used to skip
  a conditional's arms for that reason and now hoists inside the branch. A scalar or vector
  conditional keeps the operator each target has, and the CPU backends read the IR and need
  none of it. `examples/pick-composite.shade.ts` joins the corpus
  so the gate compiles the shape on both targets from now on — nothing in it did before, and the
  constant folder hides the easy case, so it takes a runtime condition AND two distinguishable
  arms to reach.
- **The README's `tsconfig.shade.json` loads `typeshade/shade`.** Copied as written into a
  fresh project with `typeshade` installed, it failed with TS2688 (no type definition file for
  `typeshade/shade`) and TS2318 for `Array` and nine more global types, so no shader was
  type-checked at all. `typeshade/shade` is a subpath export, and TypeScript 5.x falls back to
  `node10` resolution, which does not read `exports`. The snippet now sets `"module": "esnext"`
  and `"moduleResolution": "bundler"`, and the README says why. Copied again, it leaves exactly
  the two error classes the README documents: TS1206 on decorators, and operators on vectors.

### Changed

- **Four sentences in the surface document, and three code comments, now say what main does**
  (#159, from the WGSL spec audit #144). Each was re-measured on this tree before it was
  rewritten. §8's field-metadata paragraph said `@size`, `@offset`, `@interpolate` and `@ignore`
  "parse but do not reach the emitted struct yet"; all four are `TS8028 Unknown attribute`, and
  the `@interpolate("linear")` in the example above it now carries the `(target)` marker
  `@align(16)` already had. §11 said `transpose` has no `f32` form — it and `determinant` take a
  `mat4` on both targets and have since roadmap 0.2 item 8; what is missing is the rest of the
  matrix table, which is now a roadmap row. §13 said a `u32` module constant is emitted as
  `const N: u32 = 16.0;` — it is emitted as `16u`, and the issue that paragraph described was
  fixed by #17. In the source: the ambient library's cube-texture JSDoc still said the editor
  refuses `texture_cube<u32>`, which stopped being true when `textureGather` admitted an integer
  cube; `ModuleDecl.enables` described `DeclarableCapability` as excluding "the three ids derived
  from the module's own shape" when it excludes seven; and the GLSL capability table said "FIVE
  of the six fail closed" when nine capabilities have no GLSL row and eight fail closed.
- **`renderable: false` now states WHY** (#155). A `.shade.ts` registration that claims no GLSL
  ES 3.00 form carries the refusal it expects, and `shade-examples.test.ts` checks it rather than
  accepting any refusal — so an example that loses its GLSL form for a NEW reason keeps a flag
  that no longer means what it says.
- **`examples/block-scope.shade.ts` carries a float `%=` on a vector to the gate** (§22,
  [#20](https://github.com/typeshade/typeshade/issues/20)). The compound-assignment emit sites
  route a float `%` through the backend's `floatMod` spelling at any width, but the corpus
  carried the scalar only, so the vector form — `cell %= 1.`, which WGSL keeps as the operator
  and GLSL ES 3.00 takes componentwise as `(cell - 1.0 * trunc(cell / 1.0))` — was pinned by a
  unit test and by no driver. The example now carries both, and Tint and a real WebGL2 driver
  compile each of them on every run of `bun run gate:compile`.
- **A method that changes its object takes it by reference** (§26). It took the struct and
  RETURNED it — `Particle_step(self_in: Particle, dt: f32) -> Particle` opening with
  `var self_ = self_in` and closing with `return self_` — and the call site read the receiver,
  called, and stored the result back: three copies of a struct for one method that moves a
  point. The reason the source gave was that both targets take a struct by value "so the IR is
  unchanged". Measured on real Tint and a real WebGL2 driver, both targets have something
  better: GLSL ES 3.00 has `inout Particle self_`, which takes any l-value argument, an array
  element included; WGSL has a pointer, `self_: ptr<function, Particle>`, read through as
  `(*self_)`, and it accepts `&ps[i]` into a `ptr<storage, …, read_write>` parameter.
  `FuncDecl.params[i].mode` now says which parameters a callee writes through, and each target
  spells it its own way. The call is a plain statement; nothing about the source changed.
- **The WGSL backend gives such a function one copy per address space its calls use.** The
  address space is part of a WGSL pointer's type, so a method called on both a local and a
  storage element is emitted as `P_bump_function` and `P_bump_storage`, each call naming the
  one it needs; one space and the function keeps its plain name. It is the backend's own pass
  and reaches neither the IR nor the GLSL, which writes one `inout` function.
- **The effect table counts a write through a reference** (§19). A write to a parameter used to
  read as "owned", which was true while every parameter was by value; with `inout` it is the
  caller's own value being written, so the callee is a writer and its call statement is not dead
  code. A callee's name for it means nothing to the caller, so it is translated:
  `ps[gid.x].step(dt)` writes `ps`.
- **`examples/orbit-inout.shade.ts`** joins the corpus: the render twin of `particle-step`, so
  the gate compiles AND links the `inout` spelling on a real WebGL2 driver rather than only
  checking WGSL on Tint.

### Added

- **Generics on a function, by monomorphisation** (§30, roadmap 0.3 item T9,
  [#92](https://github.com/typeshade/typeshade/issues/92)). Neither target has generics, so a
  generic declaration is compiled once per set of argument types the file calls it with:
  `pick<T>` on an f32 and on a vec3 emits `pick_f32` and `pick_vec3`, and nothing called `pick`.
  Two calls at the same types reach one instance, a generic nothing calls emits nothing, and a
  generic calling a generic instantiates both. A type parameter is a type wherever a type is
  written — a parameter, a return, inside `array<T, N>`, a local — and shadows a type of the
  same name. The type arguments come from what the call writes, `id<u32>(1)`, or from what its
  arguments show; a parameter neither form reaches is refused, naming the type argument as the
  fix. The substitution binds the name where a name becomes a shader type rather than rewriting
  the source. `examples/generic-helpers.shade.ts` is the gate's evidence, on Tint and on WebGL2.
  A generic CLASS is not here yet.

- **The mixin pattern, run when the file is compiled** (§29, roadmap 0.3 item T8,
  [#92](https://github.com/typeshade/typeshade/issues/92)). `class TintedDisc extends
Tinted(Disc)` is a class whose base is decided by running a function; TypeScript runs it at
  run time and gets a constructor, and there is no run time here, so it runs at compile time and
  gives a list of members. A mixin is a function whose body is one `return class … { … }`, whose
  class expression may extend the function's own parameter, a declared class, or nothing. Its
  members are spliced into the class that applied it, behind the base's and ahead of that class's
  own, which is the order TypeScript's mixin produces; chains nest innermost first, and
  `const Mixed = Aged(Particle)` names an application a class may extend. A mixin may carry a
  constructor (`super(…)` included), a static function, a decorated field that reaches entry I/O,
  and a method reading a base field. Nothing named `Tinted(Disc)` reaches the emitted code: it is
  no layout a value has, and dispatch is static, so each applying class carries its own copy of
  the methods. A name declared twice in the chain is an override, closest to the value winning;
  two fields of that name with different types are reported rather than picked between.
  `examples/mixin-surface.shade.ts` is the gate's evidence, on Tint and on WebGL2.
- **`AnyClass` in the ambient lib**: `new (...args: any[]) => object`, the constructor type
  TypeScript needs before it will take `class extends Base`. A mixin has to type-check in the
  editor before it compiles, and this is so a shader author does not have to know the
  incantation; declaring your own, as the TypeScript handbook does, reads the same to the
  compiler, which never looks at the constraint.

- **A tuple, a literal union and a brand are shapes TypeScript writes and the GPU already has**
  (§28, roadmap 0.3 item T10, [#92](https://github.com/typeshade/typeshade/issues/92)). A tuple
  is a list of a length the type fixes, which is what `array<T, N>` is, so `[f32, f32]` IS
  `array<f32, 2>`, named elements included; both targets take it wherever the array goes, a
  return included, spelled `array<f32, 2>` on WGSL and `float[2]` on GLSL ES 3.00. A union whose
  members all name one type names it too: `0 | 1 | 2` is an `i32`, `0.5 | 1.5` an `f32`,
  `true | false` a `bool`. A brand, `f32 & { readonly [m]: 'm' }` with
  `declare const m: unique symbol`, is erased: the parameter is an `f32` and the `declare`
  reaches no binding. `examples/tuple-and-brand.shade.ts` is the gate's evidence, on Tint and on
  WebGL2.
- **A list takes its type from the position it is written in.** It was accepted in a `const`
  with an array annotation and nowhere else; a return declared `array<f32, 2>`, an argument
  whose parameter declares one, and a struct field take it now. Every such position already
  carried its declared type into the expression lowering.
- **The examples show all three struct spellings** (§2): 32 example files declared a `class`,
  none declared an `interface` or an object type alias, and 14 of those structs were plain data
  with no decorator and no method. `hello-camera.shade.ts` declared `class Camera` while §2
  illustrates the same struct, by name, as `type Camera = { ... }`, so the document and its own
  example disagreed. `hello-camera` now matches §2 and one twin's uniform block is written as an
  interface. Nothing could have caught this: the three spellings produce the identical
  `StructDecl`, so the WGSL, the GLSL and the reflection are byte-for-byte the same, and the
  goldens confirm it, none of them changed. `examples/struct-spelling.test.ts` is the check,
  since a reader is the only instrument that sees the difference.
- **An entry's return: two constraints removed, one moved into the compiler** (§3,
  [#86](https://github.com/typeshade/typeshade/issues/86)). Checked against real Tint, five
  shapes compiled with zero errors and were rejected by the backend, and one that Tint accepts
  silently lost its WebGL2 target.
  - A **fragment** entry's bare return takes `@location(0)` at any width. Only `vec4` got the
    attribute before, so a bare `f32`, `vec2` or `vec3` emitted WGSL with no entry-point IO
    attribute on the return, which Tint refuses.
  - A **vertex** entry returning a bare `vec4` keeps its GLSL ES 3.00 target. The emitter
    refused every bare non-struct vertex output because a bare VARYING cannot link by name
    across the stages; a return carrying a builtin is `gl_Position`, links nothing, and is the
    simplest vertex shader there is. The refusal now covers only the varying it was written for.
  - A **vertex** entry that produces no position is refused where it is written: a struct return
    with no `@builtin("position")` field, a `void` return, and a bare type that is not a `vec4`.
    Each compiled clean before and was refused by Tint with "a vertex shader must include the
    'position' builtin in its return type".
  - New example `bare-position`, the smallest render pair, so the compile gate proves the pair
    compiles on Tint and links on WebGL2.
- **A class inside a `namespace`** (§26, [#107](https://github.com/typeshade/typeshade/issues/107)):
  a class there was "a class inside "N" has no flattened form. Declare it at the top level of
  the file", which was the one place left where declaring a class and constructing it did not
  work. It takes the same `Ns_member` flattening a function and a constant already take, so the
  struct is `N_P`, a method `N_P_at`, the constructor `N_P_new`, and `new N.P(...)` and
  `new P(...)` inside the namespace both call it. Nesting nests the name, and a namespace struct
  works as a field, a parameter, a return and a binding type. Two shapes are refused rather than
  guessed at: a short name two namespaces both declare, and, where a top-level declaration
  shares the name, the top-level one wins and the other is written `N.P`.
- **`new` says why, and a class of statics alone no longer emits a broken constructor** (§26,
  [#86](https://github.com/typeshade/typeshade/issues/86)): a `new` on anything but a declared
  class said "`new` allocates a JS object" first, which reads as a ban on `new` itself and sent
  a reader looking for a workaround they did not need. A class the file declares is built with
  `new`, and always was. Each refusal now names its own reason: an interface or a type alias
  carries no constructor, an `abstract` class has no instance to build, an unknown name is a
  host allocation, and `new P(1., 2.)` on a class with no constructor names both ways to write
  it. The abstract case is reported once rather than twice. `new U()` on a class whose members
  are all static emitted `fn U_new() -> U` with no `struct U` anywhere, which Tint refuses, and
  reported nothing; it is refused with the reason.
- **A local function is a function of the module** (§14, roadmap 0.3 item T7,
  [#92](https://github.com/typeshade/typeshade/issues/92)): `const f = (x: f32): f32 => x * 2.`
  was "TS8099 Unsupported expression" and the call after it "Unknown function". Neither target
  has a function value, so it becomes a function named after the body that declares it, `fs_f`,
  which is what lets two bodies each declare an `f` while both still write `f(x)`. A local
  function may declare one of its own, and one at the module top level or in a `namespace` is a
  module function already, under its own name or the flattened one. It may not capture: a name
  read from the body around it is refused with the parameter to add instead, since a shader
  function has no environment to carry one in. An expression body with no return type, a `let`,
  and a type on the const rather than on the function are refused with the reason.
- **`...` spreads a struct's fields into an object literal** (§16, roadmap 0.3 item T7,
  [#92](https://github.com/typeshade/typeshade/issues/92)): `{ ...p, y: 9. }` was `TS8013 Spread
is a JS runtime operation`, which is true of `f(...args)` and `[...xs]` and is not true of
  this one. It is the fields of `p` with `y` written over one of them, one read per field, and
  later wins as it does in TypeScript. The target struct comes from an annotation or from the
  field names the literal ends up with, a spread may fill part of a bigger struct, and a nested
  read (`...o.i`) spreads too. Refused with the reason: a value with no fields, a value that is
  not a plain read, since the spread reads it once per field, and a field the target struct has
  not got.
- **`extends`, `abstract` and `implements`** (§26, roadmap 0.3 item T5,
  [#92](https://github.com/typeshade/typeshade/issues/92)): every `extends` was refused, "A
  TypeShade struct is exactly the members written here, so the inherited ones would be dropped",
  and an `abstract` method was an unknown one. A derived struct is its base's layout with the
  derived fields on the end, through a chain of any depth, on a class or an interface, and an
  interface may extend several. A method is inherited by lowering the base's body again with
  `this` typed as the derived class, since WGSL has no vtable and dispatch here is static; an
  inherited body therefore calls an override, as it does in TypeScript. Static functions, field
  initializers and constructors come down the same way. `super(a, b)` runs the base's
  constructor and copies its fields in, and `super.m(p)` runs the base's body on this object,
  emitted per class and named after the base so a three-deep chain terminates. An abstract class
  is a base and never a value: no instance method of its own, and a constructor only because a
  derived `super(...)` calls it. A name typed as the base cannot hold a derived value, which is
  what makes static dispatch mean what TypeScript's does, and saying so is the refusal. Also
  refused with the reason: an undeclared base, a cycle, a field that changes type on the way
  down, a generic base and a base that is a call.
- **An overload signature is skipped, and the implementation is lowered** (§14, roadmap 0.3
  item T6, [#92](https://github.com/typeshade/typeshade/issues/92)): a function's overloads are
  body-less declarations above the one that has a body, and each was `TS8020 Function "lum"
needs a body (no ambient declarations)`, so a file using the shape did not compile. One
  function is emitted now, from the implementation, inside a `namespace` under the flattened
  name as well. A method, a static function and a constructor already took the shape and keep
  it. A body-less declaration with no implementation, and `declare function`, keep the error.
- **A default parameter value is filled in at the call site** (§14, roadmap 0.3 item T7,
  [#92](https://github.com/typeshade/typeshade/issues/92)): `function tint(c: vec3, k: f32 = 0.5)`
  parsed, and every `tint(c)` was then `TS8019 "tint" expects 2 argument(s), got 1`. Neither
  target has default arguments, so the emitted function keeps every parameter and the omitted
  ones are written where the call is. A default works on a function, a method, a static function
  and a constructor; it is lowered once in the module's scope, so it may read a module const, a
  binding or a variable, build a struct, and call another function, in either declaration order
  and with a default of its own. A default that reads another parameter or `this` is refused,
  since at the call site that parameter is an expression and would run twice; so are a default on
  an entry parameter and one that waits on itself. `b?: f32` stays refused and now names the
  default to write instead. The arity message counts the defaults: `"f" takes 2 to 3 argument(s),
got 1`.
- **A call cycle a default closes is caught** (§ recursion): a filled-in default carries its
  calls into the body that wrote the call, which the syntax-tree walk cannot see. `g` returning
  `f()`, where `f` defaults to `g()`, emits `f(g())` and calls itself; it compiled, and left Tint
  to refuse the module and the CPU oracle to overflow. Those calls are in the graph now, reported
  at the call that closes the cycle.
- **Argument checks for the math builtins** (§10, roadmap 0.2 item 9, #57): every free math
  builtin checks its arguments against WGSL's signature and reports the one that does not fit as
  `TS8036`, on that argument, with the fix (splat the scalar, cast one side, give the vectors one
  size). `dot(vec3, vec2)`, `clamp(v, 0., 1.)` on a vector, `mix` on integer vectors,
  `normalize(s)`, `cross` on a `vec2` and the rest compiled with no diagnostic before and were
  refused by Tint. `mix`'s factor and `mod`'s divisor keep their scalar forms; `refract`'s eta,
  `ldexp`'s exponent and the bit offsets have their own shapes. The result type follows the
  operand deciding the shape: `dot` of integer vectors is an integer, and a written number in a
  call's first position takes an integer peer's kind, so `min(1, i)` with an `i32` `i` is an
  `i32` call instead of the `min(1.0, i)` WGSL refused.
- **A claim about a type emits nothing** (§14, roadmap 0.3 item T7,
  [#92](https://github.com/typeshade/typeshade/issues/92)): `x as T`, `<T>x`, `x as const`,
  `x satisfies T` and `x!` were each "TS8099 Unsupported expression" and are now the operand
  they wrap, which is what they are in TypeScript. The claimed type is the contextual type for
  what it wraps, so `satisfies P` names a struct the way an annotation does. A claim of a type
  the operand does not have is refused with the conversion to write instead, since `as` emits
  nothing and the value would otherwise travel under a name it does not have.
- **A destructuring declaration is the reads it stands for** (§14, roadmap 0.3 item T7,
  [#92](https://github.com/typeshade/typeshade/issues/92)): `const { x, y } = v` was "TS8099
  Destructuring is not supported" in every form, and is now one declaration per name, in the
  order written. A struct is read by field and a vector by component or swizzle, the renaming
  (`{ y: b }`) and nesting (`{ i: { a } }`) forms hold, and `let` keeps the names mutable. The
  value on the right is evaluated once: a bare name is read again for each field, anything else
  binds an internal local that takes no source name, so a program may declare `_d` and a block
  may hold two of these. A default, a rest, a computed name, an annotation on the pattern and an
  array pattern are refused with the read to write instead.
- **A module const takes the struct its annotation names** (§12): `const O: P = { x: 0., y: 1. }`
  was "Object literal { x, y } does not match a known struct" because the collector's scope
  carried no struct table at all. It does now, so the annotation decides, nested literals
  resolve, and two structs of one shape can be told apart at module scope.
- **`namespace`** (§26, roadmap 0.3 item T4,
  [#92](https://github.com/typeshade/typeshade/issues/92)): a namespace was TS8014 "Unsupported
  top-level "ModuleDeclaration"" and is now a group of functions and constants flattened to
  `Ns_member`, nesting in both spellings. A name inside the body is looked up as TypeScript
  looks it up: the body, then each namespace around it, then the file. A class, an enum, a type
  or a variable inside a namespace is refused and told where to declare it.
- **A cycle through a dotted call is caught** (§ recursion): the check walked identifier calls
  only, so `A.f()` calling itself, or two namespaces calling each other, compiled and left Tint
  to refuse it and the CPU oracle to overflow. Such a call is in the graph now, under the name
  the module emits.
- **`enum` and `const enum`** (§12, roadmap 0.3 item T1,
  [#92](https://github.com/typeshade/typeshade/issues/92)): a numeric enum was TS8014
  "Unsupported top-level "EnumDeclaration"" and is now a set of module constants named
  `Enum_Member`, with TypeScript's own values: auto-increment, explicit initializers, and
  arithmetic over members declared before. The enum's name is an `i32` wherever a type stands,
  a member bounds a loop and stands in a `switch` case, and `<<`, `>>`, `&`, `|` and `^` over
  two whole numbers fold, which is what makes the bit-flag form constant. A string member, a
  value that does not compute, a value outside an `i32` and a `declare enum` are refused with
  the reason.
- **A class whose members are all static is a namespace of functions, and a static field is a
  module constant** (§26, roadmap 0.3 item T3,
  [#92](https://github.com/typeshade/typeshade/issues/92)): `class Util { static half(x) { ... } }`
  was refused for having no fields, and `static PI = 3.14` was refused with "declare it as a
  module const". The utility class compiles now and carries no struct into the emit, and a
  static field is the constant `Util_PI` on both targets and both CPU paths, folded by the same
  rules a top-level const follows. An instance member on a fieldless class keeps the
  empty-struct refusal, since a method needs a receiver.
- **A type alias is another name for its target** (§2, roadmap 0.3 item T2,
  [#92](https://github.com/typeshade/typeshade/issues/92)): `type Meters = f32`,
  `type Color = vec3`, `type Grid = array<f32, 16>`, `type Point = Camera`. Before this the
  alias became a struct named after itself, so `m * 0.5` was "cannot \* struct:Meters and f32"
  and a lowercase alias was an unknown type. It resolves wherever a type may stand, a chain
  resolves through, a builtin name still wins, and a cycle is TS8002 naming the chain. An alias
  over an object type is a struct as before.
- **An optional class field is refused** (§2): `y?: f32` on a class emitted a required member
  with no diagnostic, while the same member on an interface was already refused. Both say now
  that a struct field is always present in the buffer the host fills.
- **Builtin breadth** (§10, roadmap 0.2 item 8): `reflect`, `refract`, `faceForward`,
  `transpose`, `determinant`, `ldexp`, `countOneBits`, `reverseBits`, `countLeadingZeros`,
  `countTrailingZeros`, `firstLeadingBit`, `firstTrailingBit`, `extractBits`, `insertBits` and
  the coarse and fine derivatives (`dpdxCoarse` ... `fwidthFine`), on both targets and the CPU.
  GLSL ES 3.00 has no `ldexp` and none of the eight bit builtins (they are ES 3.10's, and
  WebGL2 refuses them), so `ldexp` is `x * intBitsToFloat((e + 127) << 23)` there and each bit
  builtin is a small GLSL helper function the emitter defines once per argument type a module
  calls it with (`_popcnt`, `_brev`, `_msb`, `_lsb`, `_clz`, `_ctz`, `_xbits`, `_ibits`),
  checked on ANGLE against the CPU functions over 1632 values. GLSL's one derivative of each
  kind stands in for the coarse and fine ones, and `faceforward` is its spelling. The bit
  builtins whose value differs between `u32` and `i32` take the argument's static kind on every
  CPU path. A bare literal exponent of `ldexp` is an `i32`, a bare offset or count of
  `extractBits`/`insertBits` a `u32`. The `bit-bump` example lights a bump with the geometry
  three and bands it with the bit builtins, on both targets. `frexp` and `modf` follow with
  the result struct they need.
- **Boolean vectors** (§27, roadmap 0.2 item 7): a comparison of two vectors is componentwise
  and yields `vec2b`/`vec3b`/`vec4b` (WGSL `vec3<bool>`, GLSL `bvec3`), which `any(m)` and
  `all(m)` reduce, `select(f, t, m)` picks through per component, `!m` flips, and `vec3b(...)`
  constructs. GLSL ES 3.00 spells the comparison as `lessThan` and its siblings and the pick as
  `mix` for floats or a componentwise ternary otherwise. The three CPU paths share one
  comparison and one pick, so a bool vector is an array of booleans on all of them. An ordering
  on bool vectors, a `select` whose arms do not match the mask, and `any`/`all` on anything but
  a bool vector or an array with a predicate are TS8003 with the fix. The `bool-select` example
  renders on both targets.
- **Methods that change their object** (§26, design #86 step 2): a method that assigns to a
  field of `this` (or `++`/`--` on one, or calls such a method on `this`) takes and returns the
  struct, `fn Particle_step(self_in: Particle, dt: f32) -> Particle` working on the copy
  `self_`, and a call of it is a statement that writes the receiver back:
  `ps[gid.x].step(dt)` is `ps[gid.x] = Particle_step(ps[gid.x], dt)`. The receiver is a `let`
  local, a module variable, a storage element, or `this` in a constructor or another changing
  method; a `const`, a parameter, a dropped value, and a call in expression position are
  TS8035 with the fix. Such a method returns nothing; a write to `this` in one that returns a
  value is TS8035 with the rule. The effect table counts the write-back. The `particle-step`
  example steps a storage array of particles through `tick`, `step` and `bounce`. In the
  editor, hover on a method reads `(method) Ray.at(t: f32): vec3` at its declaration and at a
  call, and go to definition lands on it, which the TypeScript checker gives for free and a
  test now pins.
- **Classes with methods, a constructor and static functions** (§26, design #86 step 1): a
  method is a function whose first parameter is the struct, `Ray_at(self_: Ray, t: f32)`, with
  `this` read as `self_` (WGSL reserves `self`) and `r.at(1.)` called as `Ray_at(r, 1.0)`; a static function is
  `Ray_up()`, called as `Ray.up()`; the constructor is `Ray_new(...)`, which starts from the zero
  struct, assigns the field initializers, runs the body and returns it, and `new Ray(a, b)`
  calls it. A class with no constructor answers `new P()` with the zero struct, spelled out on
  both targets. Both targets carry all of it as written and the IR is unchanged, so the three
  CPU paths run it as functions. A method that assigns to `this` is refused with the reason
  until step 2. TS8035 `CLASS_MEMBER` names the member shapes and the calls the rules refuse.
  The `ray-class` example renders a sphere through `Ray` and `Sphere` methods on both targets.
- **A plain top-level `let` is a per-invocation variable** (§24, from the review of #82):
  `let seed: u32 = 7` emits `var<private> seed: u32 = 7u;`, a plain global on GLSL ES 3.00, and
  starts over at every host-facing call on the CPU, exactly as `perInvocation<u32>` does. That
  wrapper was the explicit spelling until it was removed (see Removed, above); `workgroup<T>`
  stays required, since workgroup memory has no TypeScript counterpart. Without an annotation
  the type is the initializer's by the `const` rule. For the plain `let` an array takes a list
  and a struct an object literal as a constant initializer, and a math builtin over constants
  counts as one (#73). A `let` with neither type nor initializer, a resource type without
  `declare`, and a list without an array type are TS8033 with the fix. Before this a plain
  top-level `let` was TS8014.
- **Barriers and `dispatch`** (roadmap 0.2 item 5, design #82, step 2): `workgroupBarrier()`
  and `storageBarrier()` as statements, in a compute entry or a helper and never inside an
  `if` or `switch` body (TS8034 with the reason), emitted bare on WGSL and treated as effects
  by the optimizer. `compileModule(m).dispatch(entry, workgroups)` and the codegen's twin run a
  `@compute` entry over the workgroups of its declared size with every invocation of a
  workgroup in lockstep at each barrier, the compute builtins filled in, workgroup memory zero
  per workgroup and per-invocation variables at their initializers; a workgroup whose
  invocations disagree about a barrier is an error naming the line and the counts. A direct
  `fns` call or a debug session on a kernel with a barrier names `dispatch`. The `workgroup-reduce` example sums
  64 values through workgroup memory, WGSL-only.
- **Module variables** (roadmap 0.2 item 5, design #82): `let tile: workgroup<array<f32, 64>>`
  is WGSL's `var<workgroup>`, memory one workgroup's invocations share, zero at the start of
  each workgroup; `let seed: perInvocation<u32> = 7` is WGSL's `var<private>`, a value each
  invocation owns for its run, at its constant initializer. The name is not `private<T>`
  because TypeScript reserves the word. A `workgroup` array may hold atomics and the §23
  builtins take the location. GLSL ES 3.00 spells a per-invocation variable as a plain global
  and has no form for workgroup memory. The IR gains `ModuleDecl.vars` (`ModuleVarDecl`), which
  `reflect()` does not report; the effect table counts a write to one; the oracle, codegen and
  debugger hold per-invocation storage that starts over at every host-facing call and one
  implicit workgroup's memory for the module's lifetime. A `const` with a wrapper, a
  `workgroup` initializer, a type the space cannot hold, a non-constant initializer or
  workgroup memory read from a vertex or fragment entry is TS8033 with the fix. Barriers and
  the lockstep dispatch are the entry above.
- **Atomics** (roadmap 0.2 item 4): `atomic<u32>` and `atomic<i32>` inside a `let` storage
  binding (an array element, a storage struct field, a bare binding), and the ten builtins
  `atomicLoad`, `atomicStore`, `atomicAdd`, `atomicSub`, `atomicMin`, `atomicMax`, `atomicAnd`,
  `atomicOr`, `atomicXor` and `atomicExchange`. The location is written as the plain expression
  and WGSL receives the pointer, `atomicAdd(&bins[i], 1u)`; a read-modify-write returns the
  value the location held before. A plain read or assignment of an atomic, a `const` binding,
  a wrong value type or an atomic declared outside storage is refused with the fix. The
  optimizer treats every atomic builtin as an effect and the effect table counts an atomic
  write as a write to its binding; the CPU oracle, codegen and debugger run atomics as
  in-order reads and writes. GLSL ES 3.00 has none, so such a module emits WGSL alone; the
  `atomic-histogram` example is WGSL-only. The IR gains the `atomic` type kind, `atomicU32T`,
  `atomicI32T`, `ATOMIC_INTRINSICS` and `isAtomicIntrinsic` on the public barrel.
- **`arrayLength`** (#46): `xs.length` on a runtime-sized storage array, and the explicit
  `arrayLength(xs)`, read the bound buffer's length at run time as WGSL `arrayLength(&xs)`, a
  `u32`. The operand is the binding or a trailing array field of a storage struct; an element,
  a sized array or an array outside storage is refused with the fix that applies. The CPU
  oracle reads the bound array's length. GLSL ES 3.00 has no form, and the `array-length`
  example is WGSL-only.
- **A call as a statement** in `"use typeshade"` (#47): `store(gid.x)` with its result dropped
  lowers to the IR's new `call` statement, which WGSL spells bare for a user function and
  behind `_ = ` for a value-returning builtin, GLSL ES 3.00 spells bare, and the CPU oracle,
  codegen and debugger run for its effect. The optimizer gains an effect table
  (`passes/effects.ts`): a call to a function that writes a binding is never deduplicated,
  hoisted or dropped, and a read of that binding is never shared across it. The EDSL gets
  `Call(node)` for the same statement.
- The **`"use typeshade"` compiler surface**: a TypeScript source file opts in with the
  file-level directive and is compiled by `compile()` into the shared IR, then emitted as WGSL
  and GLSL ES 3.00. `compile`, `compileTsSource`, `isTypeshadeSource` and the directive helpers
  are on the public barrel.
- The **language service** (`typeshade/language-service`): diagnostics, completions, hover,
  definition, references, document symbols, signature help, rename, semantic tokens and
  compiled output, over a document store, with the ambient declarations the TypeScript program
  is checked against derived from the compiler's own tables.
- Vector-against-scalar **broadcast** in `"use typeshade"` arithmetic, and the surface-B
  authoring ergonomics (compound assignment, scalar-cast methods, free arithmetic functions).
- The **`.shade.ts` example corpus**, wired into the registry, the tests and the compile gate,
  each paired with the `fn()` example it mirrors and pinned by a twin diff.
- **`src/__api__/surface.md`**, a committed snapshot of every public export and its shape, with
  `bun run bake:api-surface` to re-bake it. A public-surface change cannot land without
  appearing in a diff.
- The package ships **built output**. `tsc --build` emits `dist/src/…`, `dist/examples/…` and
  `dist/shade.d.ts`; the manifest inside the npm tarball is derived from the repository's own
  `exports` map by `scripts/publish-manifest.ts` and points every subpath at it. In this
  repository, and for a git-submodule consumer, `exports` still resolves to `./src/*.ts`.
- **`typeshade/shade`**, a types-only subpath resolving to `dist/shade.d.ts`. It is the ambient
  authoring declarations, written out of `SHADE_DTS` at build time, so a `tsc` user outside the
  language service can put `"types": ["typeshade/shade"]` in a `lib: []` project. README has
  what it covers and what it does not.
- **Releases are cut by creating a GitHub release.** `.github/workflows/publish.yml` re-runs
  CI, builds, checks the tag against `package.json`, proves the packed tarball installs and
  imports, and publishes with provenance. [`RELEASING.md`](RELEASING.md) is the checklist.

### Changed

- **The honest refusals: one mistake reads as one sentence** (§28, roadmap 0.3 item T10,
  [#92](https://github.com/typeshade/typeshade/issues/92)). `symbol`, a union of two types, a
  tuple of several, a capturing closure and `instanceof` each say the reason and what to write
  instead, in place of "Unsupported expression" or "Unsupported type syntax"; `instanceof` used
  to report "Unknown identifier B" about the base class, the one part of the line spelled right.
  And nothing follows them: a parameter whose annotation was refused no longer adds that it
  "requires a TypeShade type annotation", which it has; a return no longer adds "Unsupported
  return type"; a call to a function this file declares and could not lower no longer says
  "Unknown function", which was untrue. A call to a name nothing declares still says so.
  `number`, `boolean`, `string` and a string expression name the shader type that is meant.

- **The package is `typeshade`.** It was `@xgis/shader-dsl`, a workspace of the X-GIS monorepo,
  which was never published to npm. Every `Exported from …` JSDoc line, every documentation and
  example import, and the subpaths (`typeshade/dev`, `typeshade/debug`, `typeshade/compute`,
  `typeshade/emit-prod`, `typeshade/core/ir`, `typeshade/language-service`) move with it.
- **`XGIS_SHADER_DSL_TRACE` is now `TYPESHADE_TRACE`.** No alias — nothing is published yet.
- The copyright line of `LICENSE` and `package.json`'s `author` name the owner,
  `Seungup Noh <seungup.noh@gmail.com>`, rather than X-GIS.
- Every comment reference to an X-GIS issue or pull request reads `(X-GIS #1234)`, so it cannot
  be mistaken for an issue in this repository.
- The generated monorepo-era changelog moved to `docs/HISTORY.md`; this file replaces it.
- **`ShaderDslError` is now `TypeShadeError`.** `ShaderDslError` stays exported as a
  `@deprecated` alias of the same class, so `instanceof` keeps working; what it cannot preserve
  is `error.name`, which reads `TypeShadeError` on every instance.
- **Error messages are prefixed `typeshade`, not `shader-dsl`** — the coded head
  `typeshade [SD0002]: …` from `formatMessage`, and the uncoded `typeshade: …` /
  `typeshade/cpu: …` throws. The `SD####` codes themselves are unchanged: they are documented
  and tested everywhere, and a new letter pair would collide with TypeScript's `TS####`.
- The cross-instance registry keys are `Symbol.for('typeshade.*')` rather than
  `Symbol.for('xgis.shader-dsl.*')`, and the GLSL compute-emulation path injects a fragment
  position parameter named `typeshade_frag_pos`.

### Fixed

- **A vector comparison was a scalar bool.** `a < b` on two vectors compiled with no
  diagnostic, typed as one `bool`: GLSL ES 3.00 got `bool m = (a < b);`, which is not a program,
  and the oracle compared the two arrays as numbers. It is a vector of bools now (§27), on every
  target and on the CPU.
- **A multi-file program's module variables reached the WGSL.** `compileTsSources` took the
  bare-functions emit whenever the entry had no module constant, so an entry with a
  per-invocation or workgroup variable and no `const` emitted functions that read a variable
  the text never declared. It now emits the module form when either exists. A top-level `let`
  in a file that is not the entry is TS8014 with where the declaration goes, instead of
  vanishing (roadmap item 14 carries the other files' declarations).
- **A call that returns nothing cannot initialize a local**: `const x = store(1)` emitted
  `let x = store(1u);`, which Tint refuses, with no diagnostic; it is TS8003 now with "call it
  on its own line".
- **Block scope reaches the IR** (#38): two sequential `for (let i ...)` loops, a `p` in a loop
  body beside a `p` in an `if` arm, and an inner `p` that shadows an outer one or a parameter
  all lower now. The second and later declarations of a name in one function take the IR name
  `i_1`, `p_1`, and so on; the first keeps the source name, resolution is unchanged, and
  diagnostics and the symbol table keep the author's spelling. Before, both bindings took one
  name and the emit refused the module with `SD0112` at line 1.
- **A shift by 32 or more is refused** (#71): `x >> 33`, `x >> (16 + 16)` and `x <<= 32` are
  TS8003 with the amount they fold to. They compiled clean and emitted `33u` for Tint to refuse,
  while GLSL ES 3.00 left the result undefined.
- **Division by a constant zero is refused wherever it is lowered** (#68): in a function body, in
  a compound `/=` or `%=`, and in a module const, with the divisor named. The proof is
  componentwise and follows negation, vector arithmetic and a vector const's initializer, the
  three shapes the earlier check in the const collector missed. A parameter that repeats a module
  const's name is TS8023 on the parameter, where it threw out of `compileTsSource` before. A
  vector module const's placeholder `cpuValue` no longer reads as the value 0 in a function's
  scope.
- **A float `%=` reaches GLSL ES 3.00 as `floatMod`** (#20): `x %= 0.7` is written
  `x = (x - 0.7 * trunc(x / 0.7));`, the spelling the binary `%` already took. The compound
  assignment wrote `x %= 0.7;`, which GLSL refuses for floats; WGSL is unchanged.
- **`typescript` is a required peer dependency** (`>=5.0.0 <6`), not an optional one.
  `src/index.ts` re-exports `compile` from a module that imports `typescript` at module scope,
  so `import { emitModule } from 'typeshade'` failed with `ERR_MODULE_NOT_FOUND` on a clean
  install. The upper bound is measured: unbounded, npm resolved TypeScript 7.0.2, whose default
  export carries no `SyntaxKind`, and the package threw at module load. No source changed: the
  manifest was describing the package wrongly.
- f64 vector constructors compose and validate their element types, and the canonical
  `vecNf64` type names resolve.

### Removed

- `scripts/monorepo-context.ts` and the test arms that asked which tree the package was being
  built in. There is one tree now.
