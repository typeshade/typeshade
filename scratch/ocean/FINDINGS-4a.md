# Findings about TypeShade, part 4a (reference path tracer)

Configuration: branch `claude/scratch-ocean-measurement`, 2026-12-09, Bun 1.4.2. Check command: `bun scratch/ocean/check.ts <absolute path>`.
New modules: `src/pt-rng.shade.ts`, `pt-ref.shade.ts`, `pt-surface.shade.ts`, `pt-bed.shade.ts`, `pt-march.shade.ts`, `pt-medium.shade.ts`, `pt-trace.shade.ts`, `pathtrace.shade.ts`, `pt-flux.shade.ts`. All compile in both halves.

## 1. `select(2, 1, c)` is f32, so it cannot fill an `i32` field

Fact. Minimal source:

```ts
"use typeshade";
class Hit { t: f32; kind: i32; }
export function pick(c: bool): Hit { return { t: 0, kind: select(2, 1, c) }; }
```

Both halves print: `TS8003: Type mismatch: cannot field Hit.kind i32 and f32 — no implicit int/float conversion. Cast explicitly: f32(intVal) or i32(floatVal) / u32(floatVal).` The same literals written directly (`kind: 2`) are accepted as `i32`.
Done instead: `i32(select(2, 1, c))` compiles in both halves (checked); the module uses two `return` statements.
Inference (not tested further): an integer literal inside a call argument defaults to `f32` where the target type does not reach it.

## 2. A dispatch refuses a binding that its entry does not reach (known, met again three times)

Fact. The first `refcheck-c`, `refcheck-d` and `refcheck-e` runs each threw, for example: `"energyProbe" (pt-flux.shade.ts:121) reaches no binding "A"; it binds "probeOut", "V", "O", "R", "disp", "slope", "smp", "terrainTex", "clampSmp".` and `"inverseProbe" (pathtrace.shade.ts:60) reaches no binding "O"; ...`.
Done instead: `runProbe` in `ptcommon.ts` drops the names that an entry does not reach, one list for each entry. This is finding 5 of `REPORT.md` section 3 (the host keeps an exact list for each pipeline). The text of the error is clear; the cost is one failed run on a GPU for each new entry.

## 3. No defect found in the compiler, the runtime or the editor

Fact. Everything else compiled in both halves at the first run of `check.ts`: a class with an array field returned from a function (`Gather` with `array<vec4, 8>`), a class passed by reference and written in a callee (`Rng`, `Gather`), `u32` arithmetic with wrapping multiplication for a PCG hash, `break` in nested loops, a `storage<array<vec4>, "read_write">` with `+=` on an element, a uniform class with `u32`, `f32`, `vec2` and `vec3` fields, and `select` on `vec3`. The runtime ran all of it on the NVIDIA adapter. No result differed from an f64 reference by a float-precision amount except the open items of `REPORT-4a-reference.md`.

## 4. The repository hook reads `scratch/` by base name (known)

Fact. The first commit failed on `docs:impact` because `scratch/ocean/run.ts` matched `src/cli/run.ts` by base name (`AGENTS.md:51`, `src/cli/AGENTS.md:13, 20, 33`). A `Docs-Impact:` trailer that names the reviewed locations passed it. This is finding 7 of `REPORT.md` section 3.

# Part 4-a, PREPARE and scene cache (2026-12-09; compile checks only, NOT RUN on a GPU)

Check command for every item: `bun scratch/ocean/check.ts <absolute path>` (compile and editor, CPU). Modules checked: `pt-map`, `pt-bake`, `pt-upload`, `pt-surface`, `pt-march`, `pathtrace`, `pt-flux`: all "compile: ok, editor: ok" after the changes below.

## 5. Obstacles met in the new modules (each fixed; minimal source, exact diagnostic)

1. `pow` is removed. Source: `const span = pow(2.0, f32(k));`. Both halves: `TS8004: pow was removed: write a ** b.` Done: `2.0 ** f32(k)`.
2. A `u` suffix on a literal is refused. Source: `f32(1u << k)`. Compile: `TS8030: An identifier or keyword cannot immediately follow a numeric literal.` Editor: `typescript 1351` (same text) plus `2339`/`2554` follow-on errors. Done: `2.0 ** f32(k)`.
3. A relational operator on a `u32` whose bits the compiler cannot tie to a value is refused. Source: `const y1 = min((px.y + 1) << B.level, last); for (let y: u32 = y0; y <= y1; y++) { ... }`. Both halves: `TS8003: The compiler cannot prove that the u32 bits and the TypeScript value of "y1" agree, so the "<=" does not say which value it means. Declare "y1" with u32 or i32 to choose its value.` The same came for `>` and for a float: `let lo = 1e30; ... min(lo, h)` gave `TS8003 ... "lo" ... so the "min" does not say which value it means. Write u32(...) or i32(...) around "lo" to choose its value.` Done: declare each as `const y1: u32 = ...` and `let lo: f32 = 1e30`. Inference (not tested further): an initializer that contains a shift or a large literal has no inferred type. The text of the error is clear; the cost was four compile rounds.
4. `select` on a vector with a vector condition was avoided, not tested: the loop uses scalar `step(0, rate)` and a scalar `select`.

## 6. How a host uploads cached texel data to a runtime texture TODAY (finding D)

Facts, each read from the source:

- `TextureOptions` has `size`, `format`, `dimension`, `sampleCount`, `storage` and no `data` or `initial` field (`src/runtime/resources.ts:18-28`). `Texture` has `resize`, `read`, `readFloats`, `destroy` and the escape hatch `texture: object` (`src/runtime/resources.ts:36-38`); it has no `write`. Change 0050 (`write()`) is `status: draft` (`changes/0050-texture-write.md:3`); the coverage row of `GPUQueue.writeTexture` says "planned (0050)" (`docs/capability-coverage.md:145`). The WebGL2 tier has no host write at all (`docs/capability-coverage.md:145`, `:930`).
- `device.array(value)` makes a `Buffer` that holds a copy of a typed array (`src/runtime/device/types.ts:144-149`), so a host CAN fill a storage buffer. A buffer binds as `storage<array<vec4>, "read">` (`docs/use-typeshade-surface.md:57`). `device.texture({ size, format, storage: true })` makes a texture a compute entry can write with `textureStore` (`src/runtime/resources.ts:27-28`; `src/runtime/device/types.ts:157-165`); `texture_storage_2d_array` is a binding kind (`docs/use-typeshade-surface.md:6470`) and `sim.shade.ts` already writes one.
- Limits: a storage binding is capped by `maxStorageBufferBindingSize` and a buffer by `maxBufferSize`; the runtime throws a `RangeError` that names the limit before the dispatch (`src/runtime/program.ts:1573-1584`). `device.limits` reports them (`src/runtime/device/types.ts:141`). The WebGPU default for the binding is 128 MiB (WebGPU specification default; the adapter value was not read in this session).
- `device.native` is the host's own `GPUDevice` (`src/runtime/device/types.ts:182`), and `Texture.texture` is its `GPUTexture`; `device.texture` makes a texture that is a copy destination (`src/runtime/device/types.ts:157-158`). So `device.native.queue.writeTexture` on `Texture.texture` is possible, but it is `raw` (Rule 11.17 escape hatch), WebGPU only, and a host that writes it must know the `bytesPerRow` rule (256-byte alignment) and the half-float packing of `rgba16float` itself.

What this change does instead (typed, no `raw`): `src/pt-upload.shade.ts` has `copyHalf`, `copyFull`, `copyPair`, `copyLayer` (buffer to `rgba16float`, `rgba32float`, `rg32float`, `rgba16float` array layer by `textureStore`), and `exportLayer` (array layer to buffer, since `Texture.readFloats()` returns only the first layer, `src/runtime/resources.ts:45-52`). `cacheworld.ts` fills a `device.array(Float32Array)` buffer and dispatches one tile per submission through `pacer.ts`. The shader converts f32 to half on store, so the cache holds plain f32 and the half texture gets the nearest half (exact for data that came from a half texture).

Cost (counted, not measured): one extra buffer of the same size as the texture data in f32 (terrain 4 MiB, foam 16 MiB, combined map 64 MiB at 2048 x 2048, atlas 16 MiB), kept until `device.release`; one `writeBuffer` for the copy into the buffer; one dispatch per tile (1024 for a 2048 x 2048 map at tile 64, fewer when the pacer grows the tile); a 64 MiB map is under the default 128 MiB binding cap, a 4096 x 4096 map (256 MiB) is not. The f32 to half store rounds to nearest even, where a `queue.writeTexture` of pre-packed halves would not round. No upload from the typed path has been run.

Minimal API that removes the workaround (a proposal, not a decision): `Texture.write(data: ArrayBufferView, options?: { layer?: number; origin?: [number, number]; size?: [number, number] })` for a 2D or array texture, with `bytesPerRow` derived from the format (as `read()` packs rows tightly, `src/runtime/resources.ts:45-46`) and the data in the format's own bytes. That is the first half of change 0050; mip generation is not needed here. The WebGL2 tier would need `texSubImage2D` (`docs/capability-coverage.md:930`).

## 7. Finding: bindings the sampled-texture limit forces on a min/max pyramid (finding of the proposal 0177 question)

The runtime has no mip chain (change 0050 also covers `generateMipmaps`, draft). A min/max pyramid of L levels as separate textures costs L bindings (one `rg32float` texture per level, 6 for 6 levels) on top of the base map: 7 sampled-texture bindings, and a level cannot be chosen by a runtime index, so the shader needs an `if` chain over L names. Done instead: ONE `rg32float` atlas texture, level k at column `size - size/2^(k-1)`, so the pyramid costs 1 binding (2 with the base map `mapTex`) and one `textureLoad` per level with an offset. The atlas is `size - size/2^L` wide and `size/2` high (2016 x 1024 for 2048 and 6 levels), inside the default 8192 texel limit. The binding count of the reference tracer entries becomes: textures `skyTex`, `terrainTex`, `disp`, `slope`, `mapTex`, `pyrTex` = 6, samplers `skySmp`, `clampSmp`, `smp` = 3. The deviation from the brief (a texture per level) is recorded here and in `REPORT-4a-prepare.md`.
