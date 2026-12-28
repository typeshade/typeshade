<!-- Parent: ../AGENTS.md -->
<!-- Generated: 2026-12-06 -->

# src/runtime

Program runtime and the WebGL2 tier. Score 18: about 130 files, `program.ts` is 2150 lines, high reference count. `src/AGENTS.md` lists the entry; this file holds the local rules.

## Structure

- `runtime.ts`: `RuntimeImpl`, `ProgramRuntime`, `ProgramRuntimeOptions` and the types of a frame (`Frame`, `RenderPass`, `PassTargets`), the program runtime that a `Device` holds. `runtime/frame.ts`: `FrameImpl` and `viewOf`. `runtime/recording.ts`: `Recording`, `PendingConsole`, `rolledBack` and `frameScopes`. `runtime/console-reader.ts`: `consoleReader` and `readyToRecord`. `runtime/console-rows.ts`: `consoleRow`, which decodes and prints one buffer, loaded with the first pipeline that records (change 0220). `runtime/live-set.ts`: `LiveSet`. `runtime/is-webgl2.ts`: `isWebGl2`. `runtime/no-cpu-program.ts`: `NO_CPU_PROGRAM`. `runtime/limit-remedy.ts`: `limitRemedy` and `DeviceOrigin`, the sentence of a limit refusal by who opened the device (change 0174).
- `device.ts`: `createDevice`. `device/types.ts`: `Device`, `DeviceOptions`, `DeviceStatistics`, `DeviceUse`. `device/frame-layer.ts`: `FrameLayer`, the one program runtime of a `Device` (change 0174). `device/runtimes.ts`: the runtime of each tier and the frame options. `device/texture-options.ts`: `checkTextureOptions`. `device/kernel-only-texture.ts`: `kernelOnlyTexture`, the CPU-memory texture of a format that the tier's frames cannot hold, loaded with the CPU and WebGL2 runtimes only. `device/host-gl.ts`: `lostOf`, `checkHostGl`, the type `HostGl`, for the WebGL2 context a host hands to `createDevice({ device })` (change 0174, milestone 2). `device/host-context.ts`: `hostGl`, which holds that context, loaded with the WebGL2 tier (change 0220). `device/request.ts`: `requestFor`, `instanceRequest`, `checkCapabilities`. `device/settings.ts`: `readSettings`. `device/pooled.ts`: `Slot`, `elementOf`, `rezero`. `device/buffer-store.ts`: `BufferStore`, the arrays of one `Device`, its pool and its scratch leases. `device/buffer-part.ts`: `holdBuffers`, which fills the slot `buffers` of `parts.ts`. `device/chunk-option.ts`: `chunkOf`. `device/chunk-plan.ts`: `chunkedPlan`, the chunked plan of `fuse()`. `device/texture-compression.ts`: `compressionOf`, `checkCompressedTexture`, the report `device.textureCompression` and the refusals of `device.texture()` for a compressed format (change 0186). `runtime/cpu-memory-texture.ts`: `CpuMemoryTexture`, a CPU-backend texture that a kernel call reads in place (`CPU_MEMORY`). `cpu.ts`: `cpuRuntime`, which gives the runtime `CpuMemoryTexture`. `cpu-program.ts`: `cpuProgramOf`.
- `program.ts`: pipelines and layouts. `program/call-values.ts`: `CallWords` and `CallBuffer`. `program/resident-binding.ts`: the binding and the geometry of a `Buffer`, reached through the slot `buffers`. `program/binding-sizes.ts`: `checkBindingSizes`, the check of a binding against the limits of the device. `program/compute-pipeline.ts`: `ComputePipelineImpl` and `withResolve`, which gives the pipeline of an `atomic<vec2u>` entry its resolve pipeline (change 0194). `program/compute-load.ts`: `computePipelineOf`, which loads `program/compute-pipeline.ts` at the first compute pipeline, so a page that only draws does not load it. `program/atomic-log.ts`: `bindLog`, the request log a dispatch binds, and `refuseIndirect`. `program/dispatch-size.ts`: `checkDispatchSize`. `program/rejection-free-cache.ts`: `cacheUnlessRejected`. `program/layout-entry.ts`: `layoutEntry`, the bind group layout entry of a manifest binding. `program/pass-calls.ts`: `viewportOf`, `scissorOf` and `blendConstantOf`. `program/entry-checks.ts`: `workgroupsOf`, `targetsOf` and `checkDrawnPair`, the check of the vertex and fragment pair that a host draws (Rule 6.6). `program/host-pass-encoder.ts`: `recordsVia`, `passEncoders` and `submittedEncoders`, the encoder that a host pass names (change 0173). `resource.ts`, `resource-state.ts`, `resources.ts`: buffers, textures, samplers. `exported-buffers.ts`: `forgetOwner` and the set of exported `Buffer`s, the one value of the resources that `device.ts` imports. `texture-layout.ts`: `Layout` and `layoutOf`, the bytes of a texel and the float decoding of each format that `read()` copies.
- `geometry.ts`: `Geometry` (`DirectGeometry` or `IndirectGeometry`), its checks and `drawGeometry`. `indirect-geometry.ts`: the shape refusals of a draw with `indirect` and its `drawIndirect` call (change 0185). `gl-draw/host-record.ts`: the WebGL2 read of the record on the host. `device-owners.ts`: the owner of the `Device` that made a runtime, which a draw checks a `Buffer` against, the GPU device of each owner. `device-mismatch.ts`: the refusal of a `Buffer` of a `Device` that meets a GPU device other than its own (#1267, Rule 11.8); the texture's is `core/device-mismatch.ts`.
- `parts.ts`: the registry of the parts of a device (change 0220), one slot each for arrays, the code of a `Buffer` (`buffers`, which the parts of arrays and of fuse both fill), the fuse recorder, mipmaps, texture writes and indirect draws, and `partFor`, the `TypeError` of an empty slot. `parts/` fills the slots; `parts/all.ts` imports them all, and `src/vite-parts.ts` empties it in the production build of a page with Rollup. A module that calls through a slot imports `parts/all.ts`. `free-array.ts`: the free `array()`.
- `gl.ts`: the WebGL2 tier, with its parts in `gl/`. The drawing parts are in `gl-draw/`.
- `resources.ts`: `Texture`, `Sampler` and their options, and `TextureImpl`. `sampler-impl.ts`: `SamplerImpl`, which `resources.ts` re-exports. `texture-shape.ts`: `shapeOf`, the `TextureShape` of an RHI texture (change 0177). `texture-mips.ts`: `mipLevelCountOf` and `checkResize`, the rules of `mipLevelCount`. `texture-view.ts`: `TextureViewImpl`, `textureView` for `Texture.view()`, the check of a view as a pass target (`checkViewTargets`) and `foreignView`. `sampler-options.ts`: `mipStateOf`, the mip options of `device.sampler()`. `bound-resource.ts`: `boundResource`, the bind resource of a `Texture` or a `Sampler`. `value-text.ts`: `valueText`.
- `host/`: host calls. `host/runtime.ts` is the one aggregating module. `host/draw.ts` holds `callDraw`. `host/entry-program.ts` holds the `@compute` call.
- `program/buffer-pool.ts`: `BufferPool`. `testing/` and `program/testing/`: fixtures, not tests.

## Conventions

- A comment marks a rule as `// Implements: Rule N.N`.
- A class that implements a public interface ends in `Impl` (`GlProgramImpl`).
- Host number types are branded: `f32 = number & { readonly [tag]?: 'f32' }`.
- No `index.ts` barrels. Files use kebab-case names, and `draw-` groups the draw files.
- A test sits beside its source: the source name plus `.test.ts`, or plus a topic and `.test.ts`.

## Anti-patterns

- `runtime-rhi.test.ts` forbids a native WebGPU or WebGL2 member in the runtime files. Go through `../rhi`.
- `src/escape-hatch-policy.test.ts` gives each file an allowance of `eslint-disable`, `@ts-ignore` and similar. `resource.ts` has 3. Do not add one without the allowance.
- `src/self-contained.test.ts` keeps the import closure of `src/runtime.ts` inside the allowed directories.
- Keep a new file under 300 lines. Hotspots: `program.ts`, `resource.ts`. Split new work out.

## Tests

- `scripts/test-groups.ts` names `device-frames-gl.test.ts`, `device-host-gl.test.ts`, `gl-compute-host.test.ts` and `gl-compute-textures.test.ts` as mocked-module tests.
- Related gates: `gate:render`, `gate:differential`.
