---
id: '0180'
title: 'The CPU oracle samples a bound texture, computes derivatives over a quad, and evaluates one pixel of a textured fragment'
status: accepted
rules:
  - '11.7'
surface:
  - 15
  - 25
exports:
  - CpuModule
  - compileModule
  - compileModuleJs
exports-removed: []
codes: []
examples: []
names: []
downstream:
  - repo: typeshade.github.io
    what: The debugging page and the API reference of `CpuModule` (`setBinding`, the new `quad` method), in English and in Korean. Not searched yet.
  - repo: vscode-typeshade
    what: Check hover and completion for `CpuModule.quad`, and the skill's debugging reference. Not searched yet.
---

<!-- doc-refs: skip-file — this proposal names a method and files that do not exist before its implementation -->

**Document control**

| Field                         | Record                                                                                                                                                                                                                                                                     |
| ----------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Identity and status           | Change proposal `0180`, `status: accepted`. The front matter is the lifecycle authority. `0180` was free on `origin/main` and in the open pull requests on 2026-12-10.                                                                                                     |
| Date and attribution          | Drafted 2026-12-10 UTC by a Claude agent for the orchestrating session. The date records authorship. It is not an approval date.                                                                                                                                           |
| Applicability / Effectivity   | `src/core/cpu-texture.ts` and the three CPU walks that call it (`src/core/cpu-codegen-runtime.ts`, `src/core/oracle.ts`, `src/core/debug/gpu-stub-call.ts` with `src/core/debug/interp.ts`); `compileModule` and `compileModuleJs`. No release version is assigned (OD-6). |
| Review baseline               | `typeshade/typeshade` `origin/main` at `fe3428a` (merge of pull request #2205). The finding is read from `origin/claude/scratch-ocean-measurement`, `scratch/ocean/REPORT.md` §21.2 and `scratch/ocean/tools/dotcpu.ts`.                                                   |
| Review and revision authority | No pull request is assigned when this table is written; the pull request reference is recorded in "Approval and plan record". Git records revisions. Review and merge records are the decision evidence.                                                                   |

## What changes

The CPU oracle runs a fragment function for one pixel today. It cannot run a textured one. This is what the code does at the baseline.

- The three CPU walks (`compileModuleJs` in `src/core/cpu-codegen-runtime.ts`, `compileModule` in `src/core/oracle.ts`, the stepped debugger in `src/core/debug/gpu-stub-call.ts`) give a texture builtin to `cpuTextureCall` after the declared functions and `BUILTINS`. `cpuTextureCall` computes only `textureLoad`, `textureStore` and `textureDimensions`, over a 2D `CpuTexture` (change 0077).
- Every other texture builtin goes to `GPU_STUBS`. By default it throws: "not supported yet on the CPU tier (Rule 8.24)" in the two walks of the oracle, and "is GPU-only and not computable here" in the stepped debugger. With `gpuStubs: true` a sample returns `(0, 0, 0, 1)`, a comparison `1`, a size `1`, and a derivative zero.
- So with `gpuStubs: true` a textured fragment returns a plausible wrong number, also when the host bound the texture.

This proposal makes the oracle compute these calls over a bound texture. It has five parts.

### 1. A host binds texel data

`setBinding(name, value)` accepts, for a binding that the program declares as a texture, a texture descriptor. It is an inline object type, not an export:

```ts
{
  size: [number, number] | [number, number, number];  // as TextureOptions: [width, height, layers or depth]
  format: string;                       // 'rgba8unorm', 'r32float', 'rgba16float', 'depth32float', …
  dimension?: '2d' | '3d';              // '2d' when omitted, as TextureOptions
  levels: readonly ArrayBufferView[];   // levels[m]: the texels of mip level m, tightly packed
}
```

Each level holds the bytes of its format, as a texture of `device.texture()` holds them. A level of `rgba16float` is a `Uint16Array` of half-float bits. A `Float32Array` for it is refused. The names `size`, `format` and `dimension` are those of `TextureOptions`. `levels` is new. Whether the texture is a 2D array, a cube or a cube array comes from the type that the program declares for the binding, with 6 layers per cube. The descriptor becomes a `CpuTexture` inside `setBinding`. A `CpuTexture` that a CPU-tier device made is still accepted.

Formats, by stage (part 5 of "Staging"): the 16 formats of `FORMATS` in `src/core/cpu-texture.ts` stay. New: `rgba16float`, `rg16float`, `r16float`, `rgba8unorm-srgb`, `bgra8unorm-srgb`, `depth32float`, `depth16unorm`. A sRGB texel is decoded to linear before it is filtered, as WebGPU does. `depth24plus`, `depth24plus-stencil8`, `depth32float-stencil8` and compressed formats are refused: "not supported yet", with the format named, as `cpuFormatGap` does today (OD-9, OD-11).

Mip levels are the ones change 0177 gives the CPU texture (its item 6, milestone M5). This proposal reuses that storage and adds no second one. Change 0177 is `accepted`, and at baseline `fe3428a` `SamplerOptions` has no `mipmapFilter` (`src/runtime/resources.ts`) and a texture of more than one level is refused as kernel memory until M5. So stage 1 of this proposal waits for 0177's `SamplerOptions` fields and M5. Until then a sampler with a mip field and a texture of several levels are refused: "not supported yet". If 0177 stalls, an amendment of this proposal takes over the level storage.

A sampler binding takes a plain `SamplerOptions` object, as `device.sampler(options)` takes it: `filter`, `address`, `compare`, and from change 0177 `mipmapFilter`, `lodMinClamp` and `lodMaxClamp`. A `Sampler` object is not accepted: it holds only the device's sampler (`Sampler.sampler`), and the CPU backend refuses a sampler binding (`src/rhi/cpu/device.ts`). No field is added to `SamplerOptions`. The anisotropy of a GPU sampler is out of scope (part 5).

### 2. Real sampling

The oracle computes `textureSample`, `textureSampleLevel`, `textureSampleBias`, `textureSampleGrad`, `textureGather`, `textureSampleCompare`, `textureSampleCompareLevel` and `textureGatherCompare` (in stage 2: `textureSampleCompare` has an implicit LOD), and the size queries `textureNumLayers`, `textureDimensions3d` and `textureNumLayersStorage` (which return 1 today), with their array and cube forms where the stage allows (part 5), and `textureLoad` and `textureDimensions` with a level. The rules are those of the WebGPU specification (§ "Texture sampling") and of the WGSL builtins:

1. Address mode. `clamp` clamps a texel index to the edge. `repeat` wraps it. `mirror` reflects it.
2. `nearest`. The texel index is `floor(coord * size)` after the address mode.
3. `linear`. The position is `coord * size - 0.5`. The four texels (eight for 3D) around it blend with the fractional weights.
4. Level of detail. Implicit LOD: `rho = max(length(d(uv * size)/dx), length(d(uv * size)/dy))`, `lod = log2(rho)`, then plus the bias (clamped to `[-16, 15.99]` as WGSL says), then clamped to `[lodMinClamp, lodMaxClamp]` and to the level range. `textureSampleLevel` gives `lod`. `textureSampleGrad` gives the two gradients. A `lod` of 0 or less magnifies. Otherwise the texture minifies. The same `filter` serves both, as `SamplerOptions` has one.
5. `mipmapFilter: 'nearest'` takes level `floor(lod + 0.5)`. A GPU may round a tie the other way (Vulkan prefers `ceil(lod + 0.5) - 1`). That is a documented divergence. `'linear'` blends the levels `floor(lod)` and `min(floor(lod) + 1, last)`.
6. Gather. It reads the 2×2 footprint of the position in the order `(x0, y1)`, `(x1, y1)`, `(x1, y0)`, `(x0, y0)`, and returns one chosen channel of each. A gather reads level 0. A depth gather returns the depth.
7. Compare. The reference is clamped to 0 to 1 for a `unorm` depth format. The depth texel is compared with the reference by `compare`. A `linear` sampler blends the four comparison results. It does not compare a blended depth.
8. Arithmetic rounds at `f32` per operation at `precision: 'f32'`, as the rest of the CPU tier does (Rule 11.7).
9. Cube. A direction picks the face of its major axis, and the coordinate is derived as the specification says. Filtering at a face edge reads the texel row of the adjacent face. This is an inference from WGSL's "seamless" cube behaviour. The implementer must check it against the specification before stage 3, and the text of Rule 11.7 must state the rule that is pinned.

Conformance target: the WebGPU specification's sampling rules. An exact match with every GPU is not possible. The specification leaves the weight precision, the choice between coarse and fine derivatives, and the rounding of the level to the implementation. The tests therefore use two tolerances.

- Against a reference in the test file that follows the rules above: bit equality for `nearest`, `textureLoad` and `textureGather`. For `linear`: equality to a reference that blends in the same order, at `f32`.
- Against a GPU (the WebGPU journey, and the scratch ocean's measurements): at most one step of the format for a `unorm8` result, and at most `2^-9` of the range between the blended texels for a float format. Basis: Direct3D's functional specification gives the bilinear weight 8 fractional bits, which bounds the weight error by `2^-9`. This basis is reasoning, not a measurement. No GPU has been measured for this proposal. The implementation measures, and the tolerance is set to what it measures, with its device named. A tolerance is not widened to make a test pass without a record.

The CPU tier computes derivatives and weights as written above. Where a GPU differs inside the tolerance, that is a documented divergence of the oracle, not a defect. Two divergences have no bound: a GPU that uses coarse derivatives gives other values where a quantity is not linear across the quad, and a tie of the mip rounding. The tests do not compare them with a GPU.

### 3. Derivatives: a quad, replayed

A derivative needs the value of an expression at the neighbouring pixels. One pixel has none. Three options:

| Option                     | What the host gives                                           | Cost to the host                                                  | Cost to the oracle                                                                                              |
| -------------------------- | ------------------------------------------------------------- | ----------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------- |
| A. Quad (adopted)          | The inputs of the 2×2 quad that holds the pixel               | Three more sets of interpolated inputs                            | A driver that runs four lanes                                                                                   |
| B. Host derivatives        | A value for each derivative call                              | A GPU read of each value, as `dotcpu.ts` did, keyed by call order | A table lookup                                                                                                  |
| C. Both                    | Either                                                        | Both                                                              | Both, and a rule for a mix                                                                                      |
| D. One pixel and its steps | The inputs of the pixel and their change per pixel in x and y | One set of inputs and two deltas                                  | The oracle builds the three other lanes by a linear step; exact only for inputs that are linear in screen space |

Adopted: A. D costs the host less, but a perspective-correct varying is not linear in screen space, and the oracle then gives a derivative that no GPU gives; a host can still build the three lanes itself. B needs the values that only a GPU run gives, so a program cannot be debugged where no GPU run exists. Its keys also break when the author edits the shader. C has the cost of both. A host that has the GPU's values can still use A with its own interpolation. Whether B is added later is not decided here.

The new host-facing method is `CpuModule.quad(name, lanes, pixel?)`.

- `name`: a function of the module, usually a `@fragment` entry.
- `lanes`: four argument lists in the order top-left, top-right, bottom-left, bottom-right. Each is what `fns[name]` takes.
- `pixel`: 0 to 3, the lane whose result is returned. It is 0 when omitted.

A lane that executes `discard` ends its function on the CPU (it returns `undefined`). A GPU keeps such a lane as a helper. That is not supported yet: when a lane ends before the others reach a derivative call, the driver throws, as for any disagreement below.

The derivatives follow the WebGPU rules for a 2×2 quad. `dpdx` and `dpdy` use the fine rule: lane 1 minus lane 0 for the top row, lane 3 minus lane 2 for the bottom row, and the same by columns for `dpdy`. `dpdxCoarse` and `dpdyCoarse` use the top-left pair for all four lanes. `fwidth` is `|dpdx| + |dpdy|`. The WGSL specification leaves the choice between fine and coarse to the implementation for the plain names. The fine rule is the choice here, and a GPU that uses the coarse rule differs inside the tolerance of part 2 only where a quantity is not linear across the quad.

How the four lanes run in lockstep, with no change to the generated code. The generated function is straight code, so the driver runs it again where it must wait. A run again repeats the writes and the `console` calls of the earlier runs. So `quad` refuses, as "not supported yet", a function that reaches a write to a binding, an atomic, a `textureStore` or a workgroup variable. The driver holds the `console` events of every run and gives the ones of the last run only. The module's private variables are reset for each run, as for each host call.

1. Run each of the four lanes until its first derivative call. Record the argument of that call. Stop the lane at that call.
2. Resolve that derivative for all four lanes from the four recorded arguments.
3. Run each lane again from the start. The lane returns the resolved values at the derivative calls it has passed. It stops at the next one.
4. Repeat steps 2 and 3 until no lane stops.
5. Return the result of lane `pixel`.

The lanes must reach each derivative call in the same order. WGSL's uniformity rule requires that for a derivative, and Rule 8.5 hoists the derivatives of a non-uniform `textureSample`. When two lanes disagree, the driver throws `Error`: it names the derivative, its line and the call index at which the lanes parted. It never guesses a value.

Cost. A function with `D` derivative calls (an implicit-LOD `textureSample` counts as two) runs `4 (D + 1)` times at most, and the host has three more input sets to compute. The scratch ocean fragment has about a dozen such calls, so it runs about 50 times for one pixel. This is a debugging path. It is not a render path. Both walks of the oracle (`compileModuleJs` and `compileModule`) run the same replay over the call of `name`. The stepped debugger (`startDebugSession`) takes one lane and is a generator walk. A derivative in a debugger session stays "not supported yet", and its text changes from "GPU-only and not computable here" to the "not supported yet" form (OD-9, OD-11). A lockstep of generators, as `dispatchCompute` in `src/core/debug/dispatch.ts` does for a workgroup, is the later way for the debugger. `cpuTextureCall` is the one choke point of the three walks (`trace_path` of 2026-12-10: the callers `gpuStub`, `gpuStubCall` and `evalExpr`).

A derivative or an implicit-LOD sample that runs outside `quad` throws. It never returns zero, since a zero is a plausible wrong number (part 4).

### 4. What stays a stub, and an unbound texture

Rule 11.7 and the oracle's own text agree: "a plausible wrong number is the worst failure mode for a reference". OD-13 says that nothing is dropped with no word. OD-9 and OD-11 say that a form the compiler or tier does not support yet is refused as "not supported yet", never as impossible. So:

- A texture builtin over a texture that is bound with data computes, the size queries of part 2 included. It never returns a stub, with or without `gpuStubs`.
- A texture builtin over a binding that has no data throws. The text names the binding and the call: `typeshade/cpu: 'textureSample' has no texture data for 'tex'; bind it with setBinding('tex', { … }) (Rule 11.7).` A program that binds no texture still throws, as today. Only the text changes, and the tests that pin the old texts (Rule 12.5) change with it.
- With `gpuStubs: true`, a texture builtin over an unbound texture keeps today's placeholder. The flag is the host's explicit word that a placeholder is acceptable. `compileModule` says so in its documentation. This is a choice, and it is listed as question 3 for the owner.
- Stays a stub or a refusal, "not supported yet" (the work is open, not impossible): multisampled textures (`textureLoadMs`, `textureLoadDepthMs`, `textureDimensionsMs`, `textureNumSamples`), because a multisampled `CpuTexture` needs per-sample storage; the anisotropic filter, because `SamplerOptions` has none; the depth-stencil and compressed formats named in part 1; and `textureStore` into a sampled-only texture, which WGSL refuses.
- Also unchanged: a host call of a function that reaches a texture (Rule 8.20) and a draw of a fragment entry on the CPU tier (Rule 8.24). Both stay "not supported yet". A draw would need the runtime's texture object, not a `setBinding` value. A later change can lift the refusal over this proposal's sampling.

### Staging

One accepted proposal, three implementing pull requests:

1. Stage 1 (after change 0177's `SamplerOptions` and M5): the descriptor, the formats, 2D and 2D-array `nearest` and `linear`, the mip filter, `SampleLevel`, `Load`, gather, depth and `textureSampleCompareLevel`. It needs no derivative.
2. Stage 2: `quad`, the derivatives, implicit-LOD `textureSample`, `SampleBias`, `SampleGrad` and `textureSampleCompare`.
3. Stage 3: 3D, cube and cube array, and the face-edge rule.

### Before and after, one host example

A host debugs one pixel of a textured fragment. The shader is `water.shade.ts` of the scratch ocean, cut down:

```ts
"use typeshade";
declare const foam: texture_2d<f32>;
declare const smp: sampler;

@fragment
export function fs(uv: vec2): vec4 {
  const f = textureSample(foam, smp, uv * 4.);
  return vec4(f.rgb * (1. + 0.1 * fwidth(uv.x)), 1.);
}
```

Before (the baseline). With `gpuStubs: true` the sample is `(0, 0, 0, 1)` and `fwidth` is 0. The result is wrong with no word. The scratch tool rewrote the shader text in memory to bilinear reads of storage arrays and injected the GPU's derivatives.

```ts
const cpu = compileModuleJs(module, { precision: 'f32', gpuStubs: true });
cpu.fns.fs([0.3, 0.7]);   // [0, 0, 0, 1]
```

After. The host binds the data and gives the quad. The shader text stays as written.

```ts
const cpu = compileModuleJs(module, { precision: 'f32' });
cpu.setBinding('foam', { format: 'rgba8unorm', width: 1024, height: 1024, levels: [foamBytes] });
cpu.setBinding('smp', { filter: 'linear', address: 'repeat' });
const px = [0.3, 0.7], dx = 1 / 1920, dy = 1 / 1080;
cpu.quad('fs', [[px], [[px[0] + dx, px[1]]], [[px[0], px[1] + dy]], [[px[0] + dx, px[1] + dy]]]);
```

New host-facing names, which wait for the owner (OD-14): the method `CpuModule.quad`, and the property `levels` of the texture descriptor. The descriptor type is inline and no export, and its other properties are those of `TextureOptions`. No author-facing name is added.

## Why

Evidence. Scratch ocean `REPORT.md` §21.2 debugged seven pixels on the oracle. It needed `tools/dotcpu.ts`, which rewrites every sampled read and every derivative of the shader in memory. That is the workaround of `changes/README.md` ("A need from a downstream repository"). It is measured: CPU and GPU agreed to 3 digits on six of seven pixels. The finding states that "a textured fragment cannot be debugged on [the oracle] as written". The owner said on 2026-12-10: "그럴때를 위해 CPU 검증기가 있는거죠. Pixel 에 대해 디버깅 해봐요" (the CPU oracle exists for this; debug per pixel), and answered "네" to drafting this proposal.

Alternatives not chosen:

1. Keep the workaround in each downstream. Each host then writes its own sampler, and the sampler is not the compiler's. A host-written sampler can disagree with the GPU, and nothing tests it.
2. Sample through a real GPU read-back only. The oracle exists so that a program runs where there is no GPU, and so that a GPU result has an independent reference (Rule 11.1).
3. Return an unfiltered texel for a sampled read. It is a plausible wrong number.

Assumptions. The tolerance of part 2 is a proposal. The cube edge rule of part 2, item 9, is an inference.

## Owner's decisions

This proposal rests on these entries of `docs/owner-decisions.md`. It reverses none of them.

- OD-3. The compiler and the tier do the sampling. The author writes nothing new. The only new host name is one method.
- OD-4 and OD-14. The before and after example is in "What changes". The new method name `quad` waits for the owner.
- OD-6. Nothing is released. No compatibility promise is made.
- OD-9. A form not supported yet (multisampled, anisotropy, depth-stencil) is refused as "not supported yet". The oracle may compute a form in a way unlike the GPU, with the same result.
- OD-11. The CPU tier provides what the GPU API gives. No tier is dropped.
- OD-13. No texture call is dropped or answered with a stub with no word.
- OD-15. A defined divergence is recorded and a test holds it. Part 2 states each divergence of the oracle. Whether the determinism report needs a `target` row for the oracle is unknown and is a task of the implementation.
- OD-18. The bundle rise follows the milestone rule (below).
- OD-1, OD-2, OD-5, OD-7, OD-8, OD-10, OD-12 and OD-16 to OD-17 do not apply: no syntax, stage, parameter rule, number rule, decorator or array form changes.

## Why the compiler cannot do it

Not applicable: this proposal adds no author-facing name, rule of the language, diagnostic code or surface form. It adds a host method and a host property. The sampling itself is compiler work, as `changes/README.md` asks. The data of a texture, the state of a sampler and the inputs of the neighbouring pixels are not in the program, so the host passes them. A compiler cannot derive them from the program. Rule 11.7 is a rule about a host API, not about what an author writes.

## What it touches

- Rule 11.7: the sentence "Every other texture builtin … keeps the stub contract" becomes the contract of parts 1 to 4. Its "Enforced by" names the new files.
- Surface section 15 and 25: the oracle's texture binding and `quad`, with the example above.
- `CpuModule` of `src/__api__/surface.md` (`bun run bake:api-surface`): `quad`, and the widened `setBinding` value, with JSDoc.
- Implementation. `src/core/cpu-texture.ts` has 238 lines. New files in a directory named for the module, each one responsibility and at most 400 lines: formats and the `half` conversion; address and level selection; the filter; gather and compare; the quad driver. No comment in a file of `src/`, except `Why:` (`CLAUDE.md`, Comments). The three walks call the one driver.
- `reqs/`: a Doorstop item for the new text of Rule 11.7 (`bun run reqs:sync`), which a person reviews.
- Bundle. `cpu-texture.ts` is in the `typeshade/runtime` bundle (its importers include `src/runtime/runtime/cpu-memory-texture.ts`, `src/core/cpu-codegen-runtime.ts`, `src/core/host-kernel.ts`, `src/core/kernel-texture.ts` and `src/runtime/gl-draw/texture.ts`), and `cpuTextureCall` finds a builtin by name, so a bundler cannot drop the sampler. Estimate: 4 to 6 kB raw and 1.5 to 2.2 kB gzip. The basis is the size of comparable code in the tier and is not measured. At the baseline `scripts/bundle-budget.json` gives `typeshade/runtime` `bytes` 198072 and `split.initial` 64910. `EAGER_SLACK_BYTES` of `scripts/bundle-boundary/eager-runtime.ts` (6192) also holds, since `cpu-texture.ts` is a module the compiler shares. **Overrun.** The `split.initial` budget of `typeshade/runtime` is 64910 and its ceiling in `scripts/bundle-ceiling.json` is 65292: 382 bytes of room, against an estimate of 1.5 to 2.2 kB gzip. `bytes` has 3993 bytes of room. So the change passes the ceiling. The amendment of OD-18 of 2026-12-08 lets a pull request of this milestone run `bun run bake:bundle-ceiling` itself. If the milestone ends before the implementation, `CLAUDE.md` (Merging) says to stop and report to the owner. That is question 5. The implementing pull requests run `bun scripts/bundle-boundary.ts`, set each number to its measured size and write the change in its plain form. A cost to record: the runtime bundle grows with code that only a debugging host uses. A split that loads the sampler on first use would need an asynchronous load, and `setBinding` and the calls are synchronous (cf. change 0133). It is not proposed.
- The both-halves rule (`CLAUDE.md`, A test reads both halves) does not apply: the change is host-facing only. An author writes nothing new, no `TS8xxx` code is added, and the language service reads the shader vocabulary, which does not change (Rule 12.7). The editor shows no diagnostic for a shader that the oracle cannot run.

### Draft impact estimate

Technical work. Known: three CPU walks share one choke point, `cpuTextureCall`, so one driver serves them. Estimate, basis: line counts of the existing `cpu-texture.ts` (238) and the file-size limit: about 900 to 1300 lines of source in 6 to 8 files, and about 1500 lines of tests, in three pull requests. Duration and cost: unknown.

Compatibility. `setBinding` accepts one more kind of value. A program that bound no texture still throws, with a new text. A program that used `gpuStubs: true` and bound a `CpuTexture` now gets real values and not `(0, 0, 0, 1)`: an intended change of result. Costs recorded: a derivative outside `quad` throws where `gpuStubs: true` gave 0; a function with many derivative calls runs `4 (D + 1)` times for one pixel.

Required functional evidence, produced by the implementation:

1. Per format: a texel decodes as WebGPU decodes it, including `rgba16float` and sRGB.
2. Per address mode and filter: a hand-computed reference, at texel edges and at 0 and 1.
3. Mip selection: implicit LOD from a quad, bias, grad, clamps, both mip filters.
4. Gather and compare against references, including the order of the four texels.
5. The quad driver: the derivative values for a linear function; a replay with a derivative that feeds a later derivative; two lanes that disagree throw.
6. The three walks agree on each case, bit for bit (Rule 11.1).
7. The unbound texture, the `gpuStubs: true` case and each refusal throw or return the text that a test pins (Rule 12.5).
8. A measurement against a real GPU through the WebGPU journey, with the device named. A check that cannot run is reported as not run.
9. The scratch ocean's seven pixels run on the oracle with no rewritten shader.

Required document evidence: `scripts/changes.ts`, `bun run docs:refs`, `bun run docs:impact`, `bun run reqs:sync`, `python scripts/doorstop-check.py -C`, the API-surface bake and the prettier check.

### Open questions (answered by the owner on 2026-12-10; see "Approval and plan record")

1. New host name `CpuModule.quad` (OD-14): recommended. The alternative is an option on `fns[name]`, which changes the type of every function of the table.
2. Texture binding as an inline descriptor with the property `levels` (recommended) or an export of `CpuTexture` (a new name).
3. An unbound texture under `gpuStubs: true` keeps the placeholder (recommended) or throws too.
4. Plain `dpdx` and `dpdy` use the fine rule (recommended) or the coarse rule.
5. The bundle overrun: let the implementing pull request raise the ceiling of `typeshade/runtime` (recommended, while the milestone lasts, OD-18 amendment) or wait for the reset of the ceilings.

### Independent review record

Reviewer: a Claude Opus 5.5 sub-agent that did not write the proposal. Date: 2026-12-10 UTC. Revision reviewed: commit `59b3743`, on `origin/main` `fe3428a`. Method: each claim read against the code; the sampling rules read against the WebGPU and WGSL rules the reviewer knew; the five questions of `README.md`. The review found the both-halves exemption justified. The reviewer ran `scripts/changes.ts`, which passed and does not read the front matter. The answers:

1. Blocking, the replay repeats writes and `console` calls. Fixed: `quad` refuses a function that reaches a write, an atomic, a `textureStore` or a workgroup variable, and the driver keeps the `console` events of the last run only. The debugger stays refused.
2. Blocking, `discard` cannot make a helper lane. Fixed: the claim is removed. A lane that ends early makes the driver throw. Helper lanes after `discard` are not supported yet.
3. Blocking as a cost, the bundle ceiling. Fixed: the overrun is stated with its numbers and put to the owner as question 5.
4. `textureSampleCompare` is implicit-LOD. Fixed: it moves to stage 2. Stage 1 keeps `textureSampleCompareLevel`.
5. Wrong baseline statements. Fixed: the stub values, the order of the calls, the importers, the debugger's text (changed to the "not supported yet" form) and the pinned texts that change. The debugger is a generator walk, and the text now says so.
6. The title promised a debugger. Fixed: the title says "evaluates"; a debugger session stays out of scope.
7. The descriptor brought new names. Fixed: it uses `size`, `format` and `dimension` of `TextureOptions`. `levels` is the one new property and is listed for the owner.
8. Dependency on change 0177. Fixed: stage 1 waits for 0177's `SamplerOptions` fields and M5. A `Sampler` object is not accepted; only plain options are.
9. The layer and dimension stubs. Fixed: they are computed over a bound texture.
10. The coarse against fine sentence. Fixed: the unbounded divergences are recorded and excluded from the GPU comparison.
11. Front matter. Fixed: `compileModule` and `compileModuleJs` join `exports`. The descriptor is not part of `CpuValue`.
12. Sampling rules. Fixed: the gather reads level 0, the compare reference is clamped, the LOD uses the length, the bias clamp and the clamp of `floor(lod) + 1` are written, and the tie of the mip rounding is a divergence. The cube seam rule stays an inference, with OD-15 listing the seams as a divergence.
13. Missing alternatives. Fixed: option D is added with its reason. The generator lockstep is named as the later way for the debugger.

### Approval and plan record

- Pull request: #2208.
- Owner's answer, 2026-12-10, in the conversation of the orchestrating session: "네", to "1–5번 모두 추천대로 정해 제안 0180을 승인할까요?" The owner's answers to the open questions:
  1. The new host method is `CpuModule.quad`.
  2. A texture is bound as an inline descriptor; `levels` is its one new property. No `CpuTexture` export.
  3. An unbound texture under `gpuStubs: true` keeps the placeholder.
  4. Plain `dpdx` and `dpdy` use the fine rule.
  5. The implementing pull request raises the ceiling of `typeshade/runtime` while this milestone lasts (OD-18, amendment of 2026-12-08). If the milestone has ended, it stops and reports to the owner.
- The answer covers the merge of this proposal as `accepted` (OD-14, change 4). The approved design is this revision.
- Plan: three implementing pull requests, each with `Change: 0180`, in the order of the stages. Stage 1 starts after change 0177 M5 (the `SamplerOptions` fields and mip textures) is on `main`. Each pull request that adds `quad` or `levels` shows the owner its example before and after (OD-14, "What stays with the owner"); the names themselves are approved here.
- No schedule is assigned.

### Configuration and validation record

This record does not yet apply. No implementation and no check of the sampler has run. Delivery will require the accepted revision, the implementing commits and pull requests, the observed results of the checks above, and a record of each deviation.

## What it owes downstream

- `typeshade.github.io`. The debugging page describes the oracle's texture stubs and derivatives of zero. It must describe `setBinding` of a texture, `quad` and the tolerance. The API reference of `CpuModule` follows the pinned compiler. Not searched yet. Pending.
- `vscode-typeshade`. Check hover and completion for `CpuModule.quad`. The skill's debugging reference follows. No shader-language change. Pending.

Both obligations are pending. A compiler merge alone completes neither.
