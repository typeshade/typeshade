---
id: '0174'
title: A host records frames, passes and draws on the Device, and createRuntime() and runtime() go
status: accepted
rules:
  - '8.24'
  - '11.8'
  - '11.11'
  - '11.17'
surface:
  - 3
  - 64
  - 65
  - 66
  - 67
  - 69
exports:
  - Device
  - DeviceOptions
exports-removed:
  - createRuntime
  - runtime
  - Runtime
  - RuntimeOptions
codes: []
examples: []
names: []
downstream:
  - repo: typeshade.github.io
    what: Every page and Playground starter that shows `createRuntime`, `runtime()`, `rt.load`, `rt.frame`, `rt.texture`, `rt.sampler`, `rt.device` or `createDevice({ runtime })`, in English and in Korean
  - repo: vscode-typeshade
    what: The skill's references/host.md, if it names `createRuntime`, `runtime()` or `Runtime` (not searched)
  - repo: radiance
    what: Host code that calls `createRuntime`, `runtime()` or `configure({ runtime })` (not searched)
  - repo: typenn
    what: Host code that calls `createRuntime`, `runtime()` or `configure({ runtime })` (not searched)
  - repo: typecv
    what: Host code that calls `createRuntime`, `runtime()` or `configure({ runtime })` (not searched)
  - repo: typeaudio
    what: Host code that calls `createRuntime`, `runtime()` or `configure({ runtime })` (not searched)
---

**Document control**

| Field                         | Record                                                                                                                                                                                                                                                                                                |
| ----------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Identity and status           | Proposal 0174, `status: accepted`. The front matter is the identity and lifecycle authority. The status becomes `accepted` when this pull request merges.                                                                                                                                             |
| Date and attribution          | 2026-12-08, UTC (the drafting date and the date of the owner's answers). A Claude Code session drafted it for the orchestrating session. The orchestrating session relayed the owner's answers to this session in a message on 2026-12-08. The owner's words are quoted in "Decisions of the owner".  |
| Applicability / Effectivity   | `typeshade/runtime`: `src/runtime/device.ts`, `src/runtime/runtime.ts`, `src/runtime/gl.ts`, `src/runtime/program.ts`, `src/runtime/resources.ts`, `src/core/host-entry.ts` (`configure({ runtime })`, `src/core/owner.ts`). The WebGPU, WebGL2 and CPU tiers. No release version is assigned (OD-6). |
| Review baseline               | `origin/main` at `41018902` (2026-12-08).                                                                                                                                                                                                                                                             |
| Review and revision authority | The pull request is #2151. The first commit of this text (`d9322fad`) had no pull request assigned. Git records revisions. PR review and merge records establish decisions.                                                                                                                           |

Each statement is labelled where the difference matters: **Fact** (read in the tree at the baseline), **Proposal**, **Decision** (made by the orchestrating session, for the owner's acceptance), **Estimate**, **Unknown**.

## What changes

**Before, Fact.** A host that renders and computes with TypeShade opens two objects.

- `createDevice()` (`src/runtime/device.ts`, changes 0071 and 0085) owns resident arrays, device textures, kernel calls, `fuse` plans, the pool and the statistics. Its tiers are `webgpu`, `webgl2` and `cpu`. It has no `load`, `frame`, `sampler` or `submit`. Its `texture()` takes `{ size, format, storage }` and a size of two numbers.
- `createRuntime()` and `runtime()` (`src/runtime/runtime.ts`, changes 0025 and 0054) own `load`, `texture`, `sampler`, `frame()` with `dispatch`, `pass`, `submit`, `RenderPass.draw` and the canvas targets. Their tiers are `webgpu` and `webgl2`. Their `texture()` takes `TextureOptions`, which has a third size number, `dimension` and `sampleCount`.
- The two share a `TextureImpl` and the RHI of change 0120 (`src/rhi/`, with a CPU backend and rasterizer). They share no object. `createDevice({ runtime })` joins them on one `GPUDevice`, for WebGPU only.

**After, Proposal.**

1. **One entry point.** `createDevice()` is the only way to open a device. `createRuntime()` and `runtime()` are deprecated with a warning, and removed in milestone 4.
2. **The members of `Runtime` move to `Device` as they are.** `device.load`, `device.texture` (with the full `TextureOptions`), `device.sampler`, `device.frame()`, `device.submit(...encoders)`. `Frame`, `RenderPass`, `PassTargets`, `DepthAttachment`, `RenderState`, `LoadOptions`, `Program`, `ComputePipeline`, `RenderPipeline`, `Texture` and `Sampler` do not change. `Runtime.device` becomes `Device.native`. `Runtime.destroy()` is part of `Device.dispose()`.
3. **No new call form.** There is no `device.draw`, no `DrawOptions`, no `VertexEntry` and no `FragmentEntry`. The entry call `fs(canvas, bindings)` stays as it is.
4. **The options move as they are.** `programs`, `console`, `consoleBytes` and `emit` join `DeviceOptions`. `device` takes a `WebGL2RenderingContext` as well as a `GPUDevice` (milestone 2). The table "Options" below names each conflict.

### Example before and after

The program is one manifest, `scene.shade.ts`, with a compute entry `step`, a vertex entry `vs` and a fragment entry `fs`, and one kernel function `exposure` of `post.shade.ts`. The host loads the program, makes a texture and a sampler, and dispatches one compute entry. It draws one render pass into a canvas. It calls one kernel function on a device array.

Before (every line is what `main` accepts at `41018902`; the forms come from `examples/hosts/host-program/host.ts`, `journeys/engine/engine.mjs`, surface sections 65 and 69, and `journeys/_host-import/src/gpu.ts`):

```ts
import { createDevice, createRuntime } from 'typeshade/runtime';
import scene from './scene.shade.ts'; // the manifest (§64)
import { exposure } from './post.shade.ts'; // a kernel function (§65)

const rt = await createRuntime({ prefer: ['webgpu'], programs: [scene] });
const device = await createDevice({ runtime: rt }); // a second object, on the runtime's GPUDevice

const program = rt.load(scene);
const step = await program.compute('step');
const draw = await program.render({ vertex: 'vs', fragment: 'fs', targets: ['bgra8unorm'] });
const hdr = rt.texture({ size: [256, 256], format: 'rgba16float' });
const smp = rt.sampler({ filter: 'linear' });
const particles = device.array(new Float32Array(1024 * 4)); // a Buffer of this device

const context = canvas.getContext('webgpu')!;
context.configure({ device: rt.device as GPUDevice, format: 'bgra8unorm' });

exposure(1.5, particles); // a kernel call, owner: device. It does not block.
await device.wait(); // no rule orders a kernel call before a frame, so the host waits
const frame = rt.frame(); // a frame, owner: rt
frame.dispatch(step, { params: { dt: 0.016 }, particles }, 16);
frame.pass({ color: [{ target: context, clear: [0, 0, 0, 1] }] }, (p) =>
  p.draw(draw, { src: hdr, smp }, { count: 3 }),
);
await frame.submit();

rt.destroy(); // first: createDevice({ runtime }) leaves the runtime's lifetime to the host
await device.dispose();
```

After (Proposal; the same program and the same calls; `createDevice` alone):

```ts
import { createDevice } from 'typeshade/runtime';
import scene from './scene.shade.ts';
import { exposure } from './post.shade.ts';

const device = await createDevice({ prefer: ['webgpu'], programs: [scene] });

const program = device.load(scene);
const step = await program.compute('step');
const draw = await program.render({ vertex: 'vs', fragment: 'fs', targets: ['bgra8unorm'] });
const hdr = device.texture({ size: [256, 256], format: 'rgba16float' });
const smp = device.sampler({ filter: 'linear' });
const particles = device.array(new Float32Array(1024 * 4));

const context = canvas.getContext('webgpu')!;
context.configure({ device: device.native as GPUDevice, format: 'bgra8unorm' });

exposure(1.5, particles);
await device.wait();
const frame = device.frame(); // a frame, owner: device
frame.dispatch(step, { params: { dt: 0.016 }, particles }, 16);
frame.pass({ color: [{ target: context, clear: [0, 0, 0, 1] }] }, (p) =>
  p.draw(draw, { src: hdr, smp }, { count: 3 }),
);
await frame.submit();

await device.dispose();
```

What differs: line 2 of the host (`createRuntime` and the join `createDevice({ runtime })`) is one line. The calls `rt.load`, `rt.texture`, `rt.sampler` and `rt.frame` are the same calls on `device`. `rt.device` is `device.native`. `rt.destroy()` and `device.dispose()` are one call. Every name after that line is the name that `main` has today.

### What differs from the withdrawn item 3 of change 0120

Amendment A2 of change 0120 withdrew item 3 on 2026-11-09. **Fact.** The owner judged the host code that item 3 gave scattered ("너무 중구난방이예요"). Item 3 gave `Device` four things: the members of `Runtime`, a `draw` method, `DrawOptions` with `VertexEntry` and `FragmentEntry`, and a `canvas` option. **Proposal.** This proposal keeps the first and drops the other three.

| Form of item 3 (0120)                                                         | This proposal                                                                       |
| ----------------------------------------------------------------------------- | ----------------------------------------------------------------------------------- |
| `device.load`, `device.sampler`, `device.frame()`, `device.submit(…)`         | Kept, as the members of `Runtime` are today.                                        |
| `device.native`                                                               | Kept (question 4).                                                                  |
| `device.texture(TextureOptions)`                                              | Kept.                                                                               |
| `device.draw(stages, options)`, `DrawOptions`, `VertexEntry`, `FragmentEntry` | Not added. A draw is `pass.draw(pipeline, bindings, geometry)` inside `frame.pass`. |
| `createDevice({ canvas })`                                                    | Not added. A canvas is a pass target, `{ color: [context] }`, as today.             |
| The host view types of a vertex entry                                         | Not changed. A vertex entry stays `never` in the host view (Rule 8.24).             |
| The deprecation of `createRuntime`, `runtime()`                               | Kept, with the order of milestones below.                                           |

**Decision.** The test is the one that the owner's judgement gives: a form is added only if a host that renders cannot do without it. The ocean measurement (below) did not use `draw`, `DrawOptions` or `VertexEntry`. It used the frame and pass forms of the `Runtime`, and both entry points.

## Why

**Fact, the measurement.** On 2026-12-08 a scratch session wrote a renderer with TypeShade (branch `claude/scratch-ocean-measurement`, the file scratch/ocean/REPORT.md of that branch, head `02f9911a`). Its report says that the typed code carried "22 compute entries and 4 render pipelines in 11 shader modules" (`REPORT.md`, line 128). Its host files the files sim.ts and scene.ts of scratch/ocean on that branch call `createRuntime`, `rt.load`, `rt.texture`, `rt.sampler` and `rt.frame()`. `sim.ts` makes a texture of size `[N, N, CASCADE_COUNT]`, three numbers, which `Device.texture()` refuses today. `sim.ts` also imports `array` (the default owner) from `typeshade/runtime`. The orchestrating session reports that the renderer needed the explicit frame and pass forms and both entry points. The drafting session did not run the renderer. It read the three files.

**Fact, the cost of two entry points.** A host that wants a frame and a kernel call on the same data opens two objects and joins them with `createDevice({ runtime })`. The join is WebGPU only: `createDevice({ runtime })` refuses a WebGL2 runtime (`src/runtime/device.ts`, "runtime takes a WebGPU runtime"), and `createDevice({ device })` refuses a WebGL2 context. So on WebGL2 a host cannot put a frame and a kernel call on one owner. `runtime()` shares a `GPUDevice` with the call layer's default owner, but that owner is one that the host cannot dispose or configure (`configure()` is deprecated, change 0138 Amendment A1).

**Fact, what the owner decided and what is open.**

- 0138, Amendment A1, Q8, owner, 2026-11-09: "createDevice 하나". A device is opened only by `createDevice()`. This entry stays (decision 1). It is the reason that `createRuntime` must go.
- 0138 plans the removal of `createRuntime` and `runtime` in milestone 9 (Migration), "left to a later proposal after a deprecation release" (0138, What it touches). Its milestone 5 (rendering as nodes, `fs(vs(vertices))`, `show`) has not started. It waits on eight open owner questions (Q3, Q5, Q15, Q-1 to Q-5) and on slices 4 to 6 of milestone 4.

**Decision 1.** "createDevice 하나" stays: one entry point.

**Decision 2.** The removal of the second entry point does not wait for the node forms. A real renderer needs the explicit layer (programs, frames, passes, draws, samplers, canvas targets) today: the measurement above used it for all of its 22 compute entries and 4 render pipelines. So the members of `Runtime` move to `Device` as they are. No new call form is added. Frame, pass and draw on `Device` are a **transitional explicit layer**. Decision 6 (below) says how they relate to R15 of 0138.

**Decision 3.** `createRuntime()` and `runtime()` warn as deprecated and are removed in milestone 4. OD-6 says nothing is released, so no warning release is owed (Rules 13.9 and 13.10).

**Decision 4.** 0138's milestone 5 stays as a later layer of node forms on the same `Device`. This proposal answers none of its open questions.

**Decision 5.** Texture write (draft proposal 0050) and mip levels (#637) are out of scope. They land on the shared `Texture` and on the RHI. They depend on no member that this proposal moves.

**Decision 6 (owner, 2026-12-08, "추천대로"), the relation to R15 of 0138.** The independent review found that 0138 R15 (milestone 8) is a different explicit layer. It uses WebGPU's names: `device.createCommandEncoder`, `beginRenderPass`, `device.createRenderPipeline({ vertex: vs, fragment: fs })`, `setPipeline`, `queue.submit`. The owner decided R15 on 2026-11-09. The orchestrating session showed the owner both forms and asked which holds. The three choices, with the recommendation first:

1. Move frames to `Device` now, state in 0174 that it is a transitional layer, and leave R15 as it is. (Recommended.)
2. Move frames to `Device` now and amend R15 to the frame forms.
3. Do not move frames. Wait for R15 and keep both entry points until milestone 8.

The owner chose choice 1. **Decision:** `device.frame()`, `frame.pass()` and `pass.draw()` are a transitional explicit layer. R15 of 0138 stays the long-term explicit layer, unchanged. 0174 does not amend 0138 about R15 or milestone 8. **Cost the owner accepted:** when 0138 milestone 8 implements R15, host code that uses frame, pass and draw changes once more. Nothing is released (OD-6).

**Alternatives.**

- **(a) Keep both entry points until milestone 9 of 0138.** The cost is that WebGL2 hosts have no single owner for a frame and a kernel call, until the node forms land. Those forms wait on eight open questions. The order of 0138's migration is the reason for the delay, not a need of the design. Not chosen.
- **(b) Give `Runtime` the kernel calls instead.** `createRuntime` would become the one entry point. This reverses "createDevice 하나". Not chosen.
- **(c) Add `device.draw` as in 0120 item 3.** The owner judged it scattered. Not chosen (above).

**Costs.**

- Two ways to draw remain, as today: the entry call `fs(canvas, bindings)` and the frame forms. This proposal does not join them. 0138's milestone 5 may.
- The frame layer is transitional (decision 6). Host code written on `device.frame()` changes once more when 0138 milestone 8 implements R15.
- 0120 Amendment A2 withdrew `load`, `frame` and `submit` on `Device`. This proposal makes that withdrawal wrong for those members. The owner accepted this change on 2026-12-08 (question 0, "Decisions of the owner").
- `Device` gets larger. `src/runtime/device.ts` is 927 lines and is in `scripts/file-size-baseline.json`. The change first moves one responsibility out (CLAUDE.md, File size).
- A host that cast `rt.device` with the type parameter, `createRuntime<GPUDevice>()`, writes `device.native as GPUDevice`. `Device.native` is `object | null`, since the CPU tier has none.
- The bundle. OD-18 records, for 2026-12-08 (#2116), 6 bytes of room in `split.initial` of `typeshade/runtime`. The owner decided on 2026-12-08 how this work meets that: see "Bundle budget" in the plan. **Estimate**: the rise is unknown. The implementing pull request measures it with `bun scripts/bundle-boundary.ts`.

## Owner's decisions

This proposal rests on:

- **OD-3** (the language stays small). It adds no author-facing name, rule construct or diagnostic code of a program. It removes an entry point and adds no call form.
- **OD-6** (nothing is released). No warning release is owed for the removal (Rule 13.10).
- **OD-9** (a program need not translate one to one). A frame on WebGL2 and on the CPU runs from the manifest's own programs, as it does today.
- **OD-11** (a feature WebGL2 lacks is TypeShade's work). `createDevice({ device })` takes a WebGL2 context in milestone 2. Milestone 4, the removal, waits on it, since `createRuntime({ device: gl })` works today.
- **OD-12** (a form TypeScript accepts is not refused for the compiler's convenience). The refusal of a WebGL2 context by `createDevice({ device })` is a gap, and milestone 2 closes it.
- **OD-13** (a form with one meaning is read; a form with none or several is refused with its reason). Each option and each member in the tables has one meaning after the change, or a refusal with its sentence. No option is dropped with no word.
- **OD-15** (WebGL2 parity before the first release). Workstream W3 is "the runtime's host surface". Milestone 2 belongs to it. The proposal narrows no WebGL2 capability.
- **OD-17** (the maintainer decides a merge). This proposal changes a recorded decision of the owner (0120 Amendment A2). So it waits for the owner's answer (OD-14, "What stays with the owner").
- **OD-18** (the bundle ceiling is per milestone). See the costs above.

It checks the other entries and finds no conflict: OD-1, OD-2, OD-4, OD-5, OD-7, OD-8, OD-10, OD-14 and OD-16. OD-4 holds: the owner sees the example before and after, above and in the pull request body. OD-16 holds: the proposal records the cost of its own decision.

**Reversal.** This proposal reverses no entry of `docs/owner-decisions.md`. **It changes two earlier decisions that are not entries:** the withdrawal of `load`, `frame` and `submit` on `Device` (0120 Amendment A2, 2026-11-09), and the order of 0138's migration, where the old forms stay until milestone 9.

## Why the compiler cannot do it

Not applicable: this proposal adds no author-facing name, no rule construct, no diagnostic code and no surface form of a `"use typeshade"` program. It moves host members from one host object to another and edits the text of four rules. A choice between two host objects is not a program's meaning, and the compiler does not read host code.

## What it touches

### Members of `Runtime`, `Frame` and `RenderPass`

| Member                                                                                               | Place after the change                                                                                                                              | Conflict or note                                                                                                                                                                                                                                                                                                                                                                  |
| ---------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `Runtime.info`                                                                                       | `Device.info`, same type and same frozen metadata.                                                                                                  | None. Both are `DeviceInfo` (change 0083).                                                                                                                                                                                                                                                                                                                                        |
| `Runtime.device`                                                                                     | `Device.native`: the `GPUDevice`, the `WebGL2RenderingContext`, or `null` on the CPU tier.                                                          | The type parameter `D` is lost. Question 4 names the member. Rule 11.17 lists the hatch.                                                                                                                                                                                                                                                                                          |
| `Runtime.tier`                                                                                       | `Device.tier`, same name. Its type is `Tier` (`webgpu`, `webgl2`, `cpu`).                                                                           | `Runtime.tier` is `webgpu` or `webgl2`. `RuntimeImpl.tier` already returns `cpu` for the CPU backend. Question 2.                                                                                                                                                                                                                                                                 |
| `Runtime.limits`                                                                                     | `Device.limits`, same.                                                                                                                              | None.                                                                                                                                                                                                                                                                                                                                                                             |
| `Runtime.load(program, options?)`                                                                    | `Device.load`, same signature.                                                                                                                      | On the CPU tier a manifest with no CPU program is refused with the sentence that `RuntimeImpl.load` has today (`NO_CPU_PROGRAM`).                                                                                                                                                                                                                                                 |
| `Runtime.texture(options \| object)`                                                                 | `Device.texture(options \| object)`. One `TextureOptions` (size of two or three numbers, `dimension`, `sampleCount`, `storage`) and a host texture. | `Device.texture` takes `{ size, format, storage }` and a size of two numbers today. **Fact:** it returns a `TextureImpl` on WebGPU, and on every tier with no `GPUDevice`, the `webgl2` tier as well as `cpu`, it returns the call layer's `CpuTexture` (`src/runtime/device.ts`, `if (this.#gpu === null)`). The RHI has its own `CpuTexture` (`src/rhi/cpu/canvas.ts`). See C6. |
| `Runtime.sampler(options? \| object)`                                                                | `Device.sampler`, same.                                                                                                                             | A sampler gets an owner (see "Owners").                                                                                                                                                                                                                                                                                                                                           |
| `Runtime.frame()`                                                                                    | `Device.frame()`, same.                                                                                                                             | None.                                                                                                                                                                                                                                                                                                                                                                             |
| `Runtime.submit(...encoders)`                                                                        | `Device.submit(...encoders)`, same. It refuses on WebGL2, as today.                                                                                 | None. Rule 11.17 lists the hatch.                                                                                                                                                                                                                                                                                                                                                 |
| `Runtime.destroy()`                                                                                  | Part of `Device.dispose()`. `Device` has no `destroy`.                                                                                              | `destroy` is synchronous and `dispose` returns a promise. See "Lifetime".                                                                                                                                                                                                                                                                                                         |
| `Frame.encoder`, `dispatch`, `pass`, `submit`                                                        | Unchanged.                                                                                                                                          | `Frame.submit` rejects after `dispose()` with a `TypeError`.                                                                                                                                                                                                                                                                                                                      |
| `RenderPass.raw`, `draw`, `setViewport`, `setScissorRect`, `setBlendConstant`, `setStencilReference` | Unchanged.                                                                                                                                          | None.                                                                                                                                                                                                                                                                                                                                                                             |
| `PassTargets`, `DepthAttachment`, `RenderState`, `LoadOptions`                                       | Unchanged exports.                                                                                                                                  | None.                                                                                                                                                                                                                                                                                                                                                                             |
| `createRuntime(options?)`                                                                            | Deprecated in milestone 3, removed in milestone 4. `createDevice(options?)` replaces it.                                                            | Migration table below.                                                                                                                                                                                                                                                                                                                                                            |
| `runtime()`                                                                                          | Deprecated in milestone 3, removed in milestone 4. It has no successor (question 1).                                                                | The default runtime shared a `GPUDevice` with the call layer's default owner.                                                                                                                                                                                                                                                                                                     |

### Options

| `RuntimeOptions`                                 | On `DeviceOptions` after the change                                                              | Conflict and resolution                                                                                                                                                                                                                                                                                                                                                                                                    |
| ------------------------------------------------ | ------------------------------------------------------------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `device?: D` (a `GPUDevice` or a WebGL2 context) | `device`: a `GPUDevice` or a `WebGL2RenderingContext`. The device never destroys it.             | **C1.** `createDevice({ device })` refuses a WebGL2 context today. **Decision** (OD-11, OD-12): milestone 2 accepts it. A Device on a host context runs frames, textures and its own kernel calls on that context. Until then the refusal says "not supported yet". A `webgl2` Device that opened without a host context runs frames on the call layer's context in milestone 1 (see C1 below). `Device.tier` is `webgl2`. |
| `prefer?: readonly RuntimeTier[]`                | `prefer?: readonly Tier[]`. Same name.                                                           | **C2.** The default is `['webgpu', 'webgl2']` for the runtime and `['webgpu', 'webgl2', 'cpu']` for the device. `createRuntime` rejects `'cpu'`. Question 2.                                                                                                                                                                                                                                                               |
| `programs?: readonly Pack[]`                     | `programs`, same meaning: the features and the derived limits that the requested device needs.   | **C3.** `DeviceOptions` has `features` and `limits` already. **Decision:** `programs` adds to them, and the larger limit wins where both name one, as `namedAndDerived` does today. `programs` with a supplied `device` is not checked at open: `load` refuses a missing feature, as today.                                                                                                                                |
| `limits?: Readonly<Record<string, number>>`      | `limits`, same name.                                                                             | **C4.** A runtime refuses `limits` with a WebGL2 `device`. A device with `limits` skips WebGPU on the `prefer` path and reports it in `skipped`. **Decision:** both rules hold at their entry. An explicit WebGL2 `device` with `limits` is refused with its reason (OD-13). The `prefer` path keeps `skipped`.                                                                                                            |
| `console?: 'print' \| ConsoleSink`               | `console`, same type.                                                                            | **C5.** The call layer prints entry-call console lines through `src/core/console-print.ts`. Question 3.                                                                                                                                                                                                                                                                                                                    |
| `consoleBytes?: number`                          | `consoleBytes`, same meaning: the console buffer of each dispatch and draw that a frame records. | None.                                                                                                                                                                                                                                                                                                                                                                                                                      |
| `emit?: (manifest, options) => Pack`             | `emit`, same meaning: the load-time emitter for `load(m, { console: true })`.                    | None.                                                                                                                                                                                                                                                                                                                                                                                                                      |

`DeviceOptions` keeps `features`, `poolBytes`, `fp64Flavor`, `subgroups` and `timeBudgetMs`. It loses `runtime` in milestone 4.

### Owners, lifetime, and the other members of `Device`

- **Owners (0071), and what a frame binds.** **Fact:** `device.texture()` records the owner of a texture in `textureOwners` (`src/core/owner.ts`), and a kernel call refuses a texture of another owner. **Fact:** a frame binding of a `Buffer` is bound on any `Buffer`, whatever its owner, on WebGPU: `ProgramImpl` binds the `Resident`'s buffer on the runtime's device (`src/runtime/program.ts`, binding of `residentState`). The ocean host binds `array()` Buffers of the default owner in `rt.frame().dispatch`. **Proposal (Rule 11.8):** a `Device` frame accepts a `Buffer` of the default owner and of the Device itself, as `main` does. It adds no owner check for a `Buffer`. **Fact, refused today and kept:** on the CPU backend a `Buffer` binding is refused ("the program runtime's CPU tier does not bind yet; pass its host value", change 0120, M4), and `Device.frame()` on the CPU tier keeps that refusal as "not supported yet" (OD-11). A frame adds no refusal for a texture or a sampler either. **Unknown:** whether a texture of one runtime works in a frame of another on one `GPUDevice`. Milestone 1 measures it and keeps today's result. `device.sampler()` and `device.texture(object)` wrap what they are given, and `dispose()` leaves a host object as it is.
- **`dispose()` against `destroy()`.** **Fact:** `dispose()` waits for the plans in flight, forgets the owner, destroys every array and texture, and destroys the `GPUDevice` it requested. `RuntimeImpl.destroy()` destroys the pool, the live textures, the guard texture and the bind-group cache, and the device if the runtime owns it. **Proposal:** `dispose()` does both. A use after `dispose()` is a `TypeError`: `load`, `texture`, `sampler`, `frame`, `submit`, and a `Program`, a pipeline or a `Frame` that the device made. A frame that was recorded and not submitted is dropped.
- **`lost`.** `Device.lost` is a promise that resolves when the `GPUDevice` is lost. A `Frame.submit()` on a lost device rejects with the validation error, as a runtime's does today. No new member.
- **`use()` and the default owner.** `device.load()` and `device.frame()` do not read the device in use: they are methods of one device. `device.use()` still sets the owner of a bare kernel call and of `texture()`, `array()`, `zeros()` and `uniform()` that a block makes. The default owner of the call layer stays as it is, and the host cannot name it (question 1).
- **`wait()`.** `wait()` fences the queue (`#fence`). **Unknown:** whether the fence covers a frame submitted through `device.submit`. Milestone 1 holds it with a test.
- **The two submit paths.** A frame submits to the `GPUDevice` queue in call order, as it does today. A kernel call goes through the kernel queue. This proposal adds no ordering rule between them. Hosts that need an order `await` the first.

### Conflicts that this proposal resolves by itself

| #   | Conflict                                                                                                                                                                                                        | Resolution                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| --- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| C1  | `createDevice({ device })` refuses a WebGL2 context. The kernel calls of the `webgl2` tier use the call layer's own context (`glContext()` of `src/core/gl-context.ts`).                                        | **Fact:** `runtime()` already falls to that same context (`onGl(glContext(), false)`), so a `webgl2` Device that opened with no host context can hold a `GlRuntimeImpl` on it in milestone 1. **Proposal:** milestone 1 does that. Milestone 2 does only the host-supplied context: a Device that is given a context uses it for frames, textures and its own kernel calls. **Unknown:** how many call-layer sites read `glContext()` directly. Milestone 2 starts with that count, and it may need its own amendment. |
| C6  | On the `webgl2` and `cpu` tiers `device.texture()` returns the call layer's `CpuTexture` (`src/core/cpu-texture.ts`). A frame needs the RHI backend's texture of that tier (`src/rhi/webgl2/`, `src/rhi/cpu/`). | **Proposal:** one `Texture` serves a kernel call and a frame on each tier. Milestone 1 makes the tier's `device.texture()` return the RHI backend's texture, or wraps one around the other. **Unknown:** which is smaller. A test of a kernel call and a frame on one texture, on each of the three tiers, decides.                                                                                                                                                                                                    |
| C7  | `RuntimeImpl.load` refuses a manifest with no CPU program on the CPU backend. A manifest as JSON carries none.                                                                                                  | Kept. A Device on the `cpu` tier refuses `load` of such a manifest with the sentence that exists (`NO_CPU_PROGRAM`), and a module's default export carries its CPU program.                                                                                                                                                                                                                                                                                                                                            |

### Migration of the forms that name the removed exports

| Form on `main`                                                             | After                                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| -------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `createRuntime()`                                                          | `createDevice({ prefer: ['webgpu', 'webgl2'] })`. The default of `createDevice()` also has `cpu`.                                                                                                                                                                                                                                                                                                                                                                |
| `createRuntime({ device: gpuDevice })`                                     | `createDevice({ device: gpuDevice })` (exists).                                                                                                                                                                                                                                                                                                                                                                                                                  |
| `createRuntime({ device: gl })`                                            | `createDevice({ device: gl })` (milestone 2).                                                                                                                                                                                                                                                                                                                                                                                                                    |
| `createRuntime({ prefer, programs, limits, console, consoleBytes, emit })` | The same names in `createDevice(…)`.                                                                                                                                                                                                                                                                                                                                                                                                                             |
| `createDevice({ runtime: rt })`                                            | `createDevice({ device: gpuDevice })`, or `createDevice()` alone. The option `runtime` goes.                                                                                                                                                                                                                                                                                                                                                                     |
| `await runtime()`                                                          | `await createDevice()`, and the host keeps the object (question 1).                                                                                                                                                                                                                                                                                                                                                                                              |
| `configure({ runtime: rt })`                                               | `configure({ runtime: { device: device.native } })`. **Fact:** the option is `{ readonly device: object } \| null` (`src/core/resident.ts`), not a `Runtime`, so it does not depend on `createRuntime`. It stays until 0138 removes `configure()`. `device.use()` is not its migration: `use()` does not move a draw with no owned resource, which keeps the default owner (0138, D-h), and `scripts/bench-fuse-scope.ts` relies on the option for exactly that. |
| `rt.device`                                                                | `device.native` (question 4).                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| `rt.tier`, `rt.limits`, `rt.info`                                          | `device.tier`, `device.limits`, `device.info`.                                                                                                                                                                                                                                                                                                                                                                                                                   |
| `rt.load`, `rt.texture`, `rt.sampler`, `rt.frame()`, `rt.submit(…)`        | `device.load`, `device.texture`, `device.sampler`, `device.frame()`, `device.submit(…)`.                                                                                                                                                                                                                                                                                                                                                                         |
| `rt.destroy()`                                                             | `await device.dispose()`.                                                                                                                                                                                                                                                                                                                                                                                                                                        |

### The entries of the front matter

- **Rule 8.24.** The sentence on `configure({ runtime })` loses the words "and the default program runtime shares" (`runtime()` goes). `configure({ runtime })` itself stays. The host forms of an entry call do not change.
- **Rule 11.8.** The paragraph on the owner gains frames, passes, samplers and textures, and the sentence that a `Device` frame binds a `Buffer` of the default owner and of the Device.
- **Rule 11.11.** `createRuntime`, `rt.limits`, `rt.tier` and `createRuntime({ prefer })` become `createDevice`, `device.limits`, `device.tier` and `createDevice({ prefer })`. The load-time emitter is "taken as `createDevice({ emit })`". The paragraph that opens with `createDevice({ runtime })` (`docs/language-design.md`, the second paragraph of the rule) goes. The sentence "a WebGL2 runtime is refused" goes with it.
- **Rule 11.17.** The list of hatches changes. `Runtime.device` becomes `Device.native`. `createRuntime({ device })` becomes `createDevice({ device })`. `Runtime.submit(…encoders)` becomes `Device.submit(…encoders)`. The sentence "Removing one, or narrowing what it accepts, is a breaking change (Rule 13.9)" holds: each hatch has its successor in the same change, and OD-6 owes no warning release.
- **Surface sections.** §69 is the main one (61 lines name `rt.` or `createRuntime`). §3, §64, §65, §66 and §67 each name `createRuntime`, `runtime()` or `rt.` once or twice. The sentence "`typeshade/runtime` loads a manifest and runs it" moves to the Device. The three examples that name `rt.device` become `device.native`.
- **Exports.** `Device` and `DeviceOptions` are reshaped. `createRuntime`, `runtime`, `Runtime` and `RuntimeOptions` are removed (milestone 4). `bun run bake:api-surface` after each change.
- **Diagnostics and runtime messages.** No `TSxxxx` code. The texts of the refusals are new: the refusal of `createDevice({ device })` for a WebGL2 context before milestone 2; the refusal of `limits` with an explicit WebGL2 `device`; the refusal of a texture, sampler or `Buffer` of another owner in a frame; the refusal of a use after `dispose()`. The orchestrating agent chooses the words and a test pins each (Rule 12.5; OD-14, change 3). The deprecation warning of `createRuntime` and `runtime()` uses `warnDeprecated` of `src/core/deprecation.ts`, with the form that replaces it.
- **Examples.** The set of `examples/*.shade.ts` does not change. The host files change: `examples/hosts/host-program/host.ts`, `examples/hosts/index.ts`, `examples/hosts/_drive.ts` call `runtime()`.
- **Documents.** `docs/language-design.md` (four rules above), `docs/use-typeshade-surface.md`, `docs/capability-coverage.md` (the `raw` rows that name `Runtime.device`, `createRuntime({ device })` and `Runtime.submit`), `docs/webgpu-runtime-survey.md`, `README.md`, `AUTHORING.md`, `journeys/README.md`, `journeys/mnist/README.md`, `reqs/rules/RULE-1108.md`, `RULE-1111.md`, `RULE-1117.md`, `src/AGENTS.md`, `src/runtime/AGENTS.md`, `CHANGELOG.md`. After `docs/language-design.md` changes: `bun run reqs:sync` and `python scripts/doorstop-check.py -C`.
- **Amendment of 0138.** See the next section.

### Call sites to migrate

**Fact.** Counted at `41018902` on 2026-12-08 with `git grep -lE '<pattern>' -- '*.ts' '*.tsx' '*.mjs' '*.js' ':!changes' ':!scratch'`, once for each pattern: `createRuntime\(`, `[^a-zA-Z_.]runtime\(\)` and `configure\(\{[^}]*runtime`. The counts are files, from a text search and not a parse. The Markdown count uses `git grep -lE 'createRuntime|runtime\(\)|rt\.load|configure\(\{[^}]*runtime' -- '*.md' ':!changes' ':!scratch' ':!docs/audits' ':!CHANGELOG.md'`.

| Form                          | Files outside tests                                                                                                                                                                                                                           | Test files                                                                                                 |
| ----------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------- |
| `createRuntime(`              | 44 files: `journeys/` 13, `scripts/` 8, `src/runtime/` 4, `src/core/` 2, `src/emit.ts` 1, `src/rhi/` 1, and 15 files of `src/core/coverage/` that name it in table text.                                                                      | 18 files.                                                                                                  |
| `runtime()`                   | 5 files: `examples/hosts/` 3 (`host-program/host.ts`, `index.ts`, `_drive.ts`), `scripts/user-journey.ts`, `src/runtime/runtime.ts` (its definition).                                                                                         | 3 files (`runtime.test.ts`, `host-entry.test.ts`, `host-draw.test.ts`).                                    |
| `configure({ runtime })`      | 13 files: `src/core/` 4, `scripts/` 5, `journeys/` 3, `src/runtime/` 1. This proposal does not remove the option. A call that passes a `Runtime` changes to `{ device: device.native }`, and a call that passes `{ device }` does not change. | 19 files.                                                                                                  |
| `createDevice({ runtime })`   | `src/runtime/device.ts` (the option) and `journeys/_host-import/src/gpu.ts`.                                                                                                                                                                  | 4 files (`device.test.ts`, `device-options-types.test.ts`, `device-capabilities.test.ts`, `info.test.ts`). |
| Documents that name the forms | 18 Markdown files, among them `src/__api__/surface.md` (baked) and `journeys/mnist/REPORT.md` (a report).                                                                                                                                     | None.                                                                                                      |

**Unknown:** the site and the four libraries (`radiance`, `typenn`, `typecv`, `typeaudio`) are not in this repository. Nobody searched them. The implementing pull requests search them (`changes/README.md`, A need from a downstream repository).

### Amendment of 0138

0138 states two things that this proposal changes.

1. R4 and the Draft impact estimate say that today's `fuse((scope) => …)` and the old host forms "stay until the deprecation of milestone 9". **Amendment owed:** `createRuntime`, `runtime`, `Runtime` and `RuntimeOptions` are removed by this proposal (milestone 4 below), not by 0138's milestone 9. Milestone 9 keeps the other old forms (`resident`, `configure`, the bindings-object calls, `fuse((scope) => …)`).
2. "The removals (`createRuntime`, `runtime`, the bindings-object and canvas calls) are left to a later proposal after a deprecation release." **Amendment owed:** this is that later proposal, for `createRuntime` and `runtime` only, and with no deprecation release (OD-6).

0138 milestone 5 and its eight questions do not change. The amendment of 0138 goes in 0138's own file, in a pull request of its own, after this proposal is accepted. This pull request edits no other proposal. `changes/README.md` has no rule that an amending proposal edits the amended file, and the existing practice is an `## Amendments` entry in the amended file (0120 A2, 0138 A1).

### Draft impact estimate

- **Estimate, work.** Five milestones, each one pull request or a short series. Milestone 1 is the largest: about 3 source files and 6 test files, plus a prerequisite move that takes one responsibility out of `src/runtime/device.ts` (927 lines in the baseline). No duration or cost is estimated (**Unknown**).
- **Fact, files near the size limit.** `src/runtime/device.ts` is 927 lines, `src/runtime/runtime.ts` 589 and `src/runtime/program.ts` 2019, all in `scripts/file-size-baseline.json`. A change that adds code to one first moves a responsibility out, in a commit of its own (CLAUDE.md, File size). The baseline holds the exact size, so a prerequisite pull request cannot reserve room.
- **Estimate, bundle.** The change adds code to `typeshade/runtime`, and milestone 4 removes `createRuntime` and `runtime()`. **Unknown** until measured. The room is 6 bytes in `split.initial` (OD-18, #2116). The rule that governs the rise is the owner's decision of 2026-12-08 under "Bundle budget" in the plan.
- **Compatibility.** A host that calls `createRuntime` or `runtime()`, or that passes a `Runtime` to `configure({ runtime })`, changes its code before milestone 4. OD-6 owes no warning release. The in-tree call sites are counted above.
- **Dependencies.** Milestone 2 depends on the count of `glContext()` call sites (C1). Milestone 4 depends on milestone 2 and on the migration of every in-tree call site.
- **Decisions to resolve before acceptance.** None open. The owner answered questions 0 to 4 ("Decisions of the owner"); the open items have their next actions there.

## Decisions of the owner

**Fact.** On 2026-12-08 the orchestrating session showed the owner the example before and after and the questions 0 to 4, with the recommendation first in each. The owner answered: "모두 추천대로" (all as recommended). Earlier that day, about the split of runtime and device, the owner said: "제 결정이 잘못된 걸 수도 있어요. 이전 결정에 연연하지 말고 결정해봐요". This session did not hear the answer. It received the answer from the orchestrating session by message, and it records it as relayed.

| #   | Question                                    | Decision (owner, 2026-12-08, "모두 추천대로")                                                                                                                                                                                                               |
| --- | ------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 0   | Replace the withdrawal of 0120 Amendment A2 | Accepted. `Device` gets the members of `Runtime` as they are: `load`, `texture`, `sampler`, `frame()`, `submit`, and `native`. No `draw`. 0120 A2's withdrawal of `load`, `frame` and `submit` on `Device` no longer holds for these members.               |
| 1   | A successor of `runtime()`                  | `runtime()` has no successor. A host keeps the `Device` that `createDevice()` returns. The default owner of the call layer stays and has no name for a host.                                                                                                |
| 2   | Frames on a `cpu` Device                    | `device.frame()` on a `cpu` Device records into the RHI CPU backend. `createDevice()` keeps its default of `['webgpu', 'webgl2', 'cpu']`. What the backend does not run is refused with "not supported yet" (OD-11, OD-13). Milestone 1 lists the refusals. |
| 3   | The scope of `console` and `consoleBytes`   | They govern the frames and the `submit` of the Device. Entry calls and kernel calls keep their own print path.                                                                                                                                              |
| 4   | The name of the escape hatch                | `Device.native`, type `object \| null`.                                                                                                                                                                                                                     |
| 5   | The relation to R15 of 0138 (B1)            | Choice 1: frames move to `Device` now as a transitional layer, and R15 stays as it is. See decision 6 of "Why", with the question as asked.                                                                                                                 |

The question texts, with their actions, reasons, risks and examples, are in the revision `3376b733` of this file (Git history).

**Scope of the acceptance.** The acceptance covers the direction (decisions 1 to 6 of "Why") and the names `native`, `device.load`, `device.frame`, `device.sampler` and `device.submit`. They are host names, and no author writes them. Each implementing pull request that adds an author-facing name still shows its example before and after to the owner before its merge (OD-14, "What stays with the owner"; `CLAUDE.md`, Merging).

**Open items that stay open.** Each has its next action.

| Open item                                                                                                      | Next action                                                                                                                                        |
| -------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------- |
| The room of `typeshade/runtime` `split.initial` is 6 bytes (OD-18, #2116). The rise of milestone 1 is unknown. | Milestone 1 writes the code in its plain form and measures with `bun scripts/bundle-boundary.ts`. The rule of "Bundle budget" in the plan applies. |
| The count of `glContext()` call sites (C1) is unknown.                                                         | Milestone 2 starts with the count. It may need its own amendment.                                                                                  |
| Two `CpuTexture` classes exist (C6).                                                                           | Milestone 1 reconciles them and holds the result with a test of a kernel call and a frame on one texture.                                          |
| The site and the four libraries are not searched.                                                              | The implementing pull requests search them (`changes/README.md`, A need from a downstream repository).                                             |
| Whether `wait()` covers a frame that `device.submit` submitted is unverified.                                  | Milestone 1 holds it with a test.                                                                                                                  |
| The CPU backend's list of refusals for frames is unknown.                                                      | Milestone 1 lists it (decision 2).                                                                                                                 |
| The amendment of 0138 (two statements) is owed.                                                                | A pull request of its own, after this one merges.                                                                                                  |

## Plan

Each milestone is one pull request, or a short series, with `Change: 0174` in each implementing commit. Each one keeps `main` green. The first one adds and removes nothing.

1. **Milestone 1: members added, three behaviours changed. WebGPU, `webgl2` without a host context, and CPU tiers.**
   1. Move one responsibility out of `src/runtime/device.ts`, in a commit of its own (`Move: pure` if `scripts/move-purity.ts` accepts it).
   2. Add the failing tests: a frame on a `Device` on each tier, `device.texture` with a size of three numbers, a `Buffer` of the default owner in a frame, a use after `dispose()`, `wait()` over a submitted frame, one texture in a kernel call and a frame on each tier (C6).
   3. Add `DeviceOptions.programs`, `console`, `consoleBytes`, `emit`, and `Device.native`, `load`, `sampler`, `frame`, `submit`. `texture` takes `TextureOptions | object`.
   4. A `Device` holds one `RuntimeImpl` (`GlRuntimeImpl` on `webgl2`), made at the first use of `load`, `sampler`, `frame` or `submit`, on the Device's own `GPUDevice` or context and its one RHI device. `device.texture()` makes its texture on that RHI device.
   5. A `Device` made with a host WebGL2 context is refused with "not supported yet" until milestone 2 (C1).
   6. Run `bun run bake:api-surface`, `bun run bake:file-size-baseline`, `bun scripts/bundle-boundary.ts`.
   - **What changes for an existing caller of `Device`.** (a) `device.texture()` accepts a size of three numbers, `dimension` and `sampleCount`, where it refused them; a caller that relied on that `TypeError` changes. (b) On `webgl2` and `cpu`, `device.texture()` returns a different object (C6). (c) `dispose()` also releases the frame layer (below). No other existing call changes.
   - **State a Device holds.** The `RuntimeImpl` has its own `BufferPool` of transient buffers (uniform, upload and console buffers). The Device keeps its own `FreePool` of arrays. They are two pools, and no buffer moves between them. `device.statistics` counts the arrays of the Device as before. It does not count the transient buffers or the textures of frames. **Proposal:** `dispose()` waits for the plans in flight and for each frame whose `submit()` has not settled, which includes the console readback of that frame. It then releases the frame layer. A frame that was recorded and never submitted is dropped. `Device.native` is `null` on the CPU tier (question 4, `object | null`).
2. **Milestone 2: a host WebGL2 context.** Count the `glContext()` sites. Make `createDevice({ device: gl })` and the frames, textures and kernel calls of that Device use that context. Remove the refusal of milestone 1. This is workstream W3 of OD-15 (below).
3. **Milestone 3: deprecate and migrate.** `createRuntime` and `runtime()` print one warning with the replacing form (`warnDeprecated`). `configure({ runtime })` is not deprecated by this proposal. Migrate the call sites in the order: `examples/hosts`, `journeys/`, `scripts/`, tests, documents. One pull request for each directory group. Rewrite §69 and the rules.
4. **Milestone 4: remove.** Remove `createRuntime`, `runtime`, `Runtime`, `RuntimeOptions` and `DeviceOptions.runtime`. Rewrite Rule 11.17's list. Bake the surface. It starts only when milestone 2 is merged and the in-tree call sites are gone. No warning release lies between milestones 3 and 4 (OD-6). `configure({ runtime })` stays until 0138 removes `configure()`.
5. **Milestone 5: document audit and downstream.** `bun run docs:refs`, `bun run docs:impact`, `bun run reqs:sync`, `python scripts/doorstop-check.py -C`. Search the site and the four libraries. Record the proposal id in each `compiler-changes.md` when its pin moves. Amend 0138 as above.

Texture write (0050) and mip levels (#637) are out of scope. They land on the shared `Texture` and the RHI, so no milestone above depends on them.

**Where this stands in OD-15.** OD-15 fixes the order W5, W4, W2, W1, W3, W6. **Fact:** the roadmap file that OD-15 names, `.omo/plans/webgl2-parity-roadmap.md`, is not in the tree at `41018902`, so this draft does not know which of W5, W4, W2 and W1 are done. **Proposal:** milestone 1 moves the behaviour that `Runtime` has on WebGL2 today. It adds no WebGL2 capability, so it is no workstream item and reorders nothing. Milestone 2 is W3 ("the runtime's host surface") and runs in W3's place of the order unless the owner moves it. Milestone 4 waits on milestone 2. So the removal inherits W3's place. **Open:** whether W3 may start earlier than the order says. Next action: the orchestrating session asks the owner.

**Bundle budget.** The owner said on 2026-12-08: "이번에는 여유를 무조건 올리면서 진행해줘요 어차피 한번은 해야하는 작업이고 저번처럼 여유없다고 이상하게 구현하면 오히려 복잡해져요". The owner then accepted ("추천대로", 2026-12-08) that this applies to the whole milestone, not only to 0174. The orchestrating session relayed both answers to this session, and records the second under OD-18 in its own pull request. **The orchestrating session's reading, which the owner can correct:** for each pull request of the milestone, including the 0174 implementation, write the code in its plain form. When a number would pass its budget, set the budget to the measured number. When a number would pass its ceiling, re-bake `scripts/bundle-ceiling.json` with `bun run bake:bundle-ceiling` in the same pull request, with each number before and after in the pull request body and in `CHANGELOG.md`. **Fact, a departure:** `CLAUDE.md` (Merging, the bundle budget) says a pull request never edits `scripts/bundle-ceiling.json`, and OD-18 sets the ceiling per milestone. This reading departs from both until the orchestrating session records it. This pull request edits neither document. The owner changes an entry.

### Independent review record

- Reviewer: an independent review run by the orchestrating session, with a stronger model than the drafter (Opus). The orchestrating session sent the findings to this session by message.
- Date: 2026-12-08.
- Revision reviewed: `de6f4f5e`.
- Result: no finding is open. B1 closed on 2026-12-08 by the owner's answer (decision 6).

| #   | Finding                                                                                                                                                              | Answer                                                                                                                                                                                                                             |
| --- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| B1  | The proposal cites 0138 milestone 8 / R15 as support for the frame layer. R15 is a different explicit layer with WebGPU's names, decided by the owner on 2026-11-09. | **Closed.** The sentence is removed. The owner answered on 2026-12-08 ("추천대로", choice 1, decision 6 of "Why"): the frame layer is transitional, R15 stays the long-term explicit layer, and 0174 does not amend 0138 about it. |
| B2  | A Device frame must not refuse another owner's `Buffer`. `main` binds any `Resident` in a frame.                                                                     | Fixed. "Owners (0071), and what a frame binds" states what `main` does and what is refused today, and keeps both.                                                                                                                  |
| S1  | The `webgl2` Device also returns a `CpuTexture`.                                                                                                                     | Fixed. The `texture` row and C6 name the tiers with no `GPUDevice`.                                                                                                                                                                |
| S2  | A CPU-tier frame refuses a `Buffer` today.                                                                                                                           | Fixed. `Device.frame()` on `cpu` keeps the refusal as "not supported yet".                                                                                                                                                         |
| S3  | The migration row of `configure({ runtime })` is not equivalent: `device.use()` does not cover draws.                                                                | Fixed. The option takes `{ device: object }`, so it stays. The row is `configure({ runtime: { device: device.native } })`.                                                                                                         |
| S4  | "M1 refuses frames on a `webgl2` Device" is a convenience.                                                                                                           | Fixed. Milestone 1 supports a `webgl2` Device without a host context. Milestone 2 does the host context only.                                                                                                                      |
| S5  | OD-15's order is not addressed.                                                                                                                                      | Fixed. "Where this stands in OD-15". One item stays open: whether W3 may start earlier.                                                                                                                                            |
| S6  | The "lazy import" way to fit the bundle budget conflicts with the owner's decision of 2026-12-08.                                                                    | Fixed. Removed. "Bundle budget" records the owner's words and the orchestrating session's reading, and the departure from `CLAUDE.md`.                                                                                             |
| S7  | The counts of call sites are wrong.                                                                                                                                  | Fixed. Recounted with the command in the section, by file.                                                                                                                                                                         |
| S8  | Rule 11.11 must change too.                                                                                                                                          | Fixed. The `createDevice({ runtime })` paragraph is in Rule 11.11, not Rule 11.8. Both bullets are corrected.                                                                                                                      |
| N1  | The after example does not order `exposure` before the frame. The before example does not state the order of `rt.destroy()` and `device.dispose()`.                  | Fixed. Both examples have `await device.wait()` and a comment on the order of the two releases.                                                                                                                                    |
| N2  | `device.native` on the CPU tier.                                                                                                                                     | Fixed. `null`.                                                                                                                                                                                                                     |
| N3  | Which `RuntimeImpl` a Device holds, the pools, `statistics`, and `dispose` with a pending console readback.                                                          | Fixed. Milestone 1, "State a Device holds". The behaviours are proposals, held by tests.                                                                                                                                           |
| N4  | Milestone 1 is not purely additive.                                                                                                                                  | Fixed. The milestone is retitled and lists what changes for an existing caller.                                                                                                                                                    |

### Approval and plan record

- Decision: the owner answered questions 0 to 4 on 2026-12-08 with "모두 추천대로". The orchestrating session relayed the answer by message. The owner's words are in "Decisions of the owner".
- Evidence: this pull request, #2151. The merge with `status: accepted` records the acceptance. The merge record is not yet written, since the pull request has not merged.
- Approved revision: the text of this pull request at its merge, with the head recorded in the merge. The orchestrating session reads the final head.
- Scope: the direction, the five decisions of "Why", the decisions 0 to 4 of the owner and the plan below. The scope excludes every open item above.
- Responsibilities and dates: unassigned. No milestone date is agreed.
- Plan: milestones 1 to 5 of "Plan". The amendment of 0138 follows this merge.

### Configuration and validation record

This record does not yet apply. Delivery will require, for each milestone, the implementing commits and pull requests, the delivered configuration, the functional checks that ran (`typecheck + unit`, the compile gate, the user journeys, `bun scripts/bundle-boundary.ts`, the file-size and comment policy tests) and the document audit (`bun run docs:refs`, `docs:impact`, `reqs:sync`, `doorstop-check`). The record of a milestone gives the bytes of `typeshade/runtime` before and after.

**Validation of this draft (not delivery).** The checks that ran on this text are in the pull request: `bun run docs:refs`, `bun scripts/changes.ts` and prettier. Their results are recorded there, not here.

## What it owes downstream

- `typeshade.github.io`: every page and Playground starter that shows `createRuntime`, `runtime()`, `rt.load`, `rt.frame`, `rt.texture`, `rt.sampler`, `rt.device` or `createDevice({ runtime })` is written again with `createDevice` and the `device` members, in English and in Korean. The implementing pull request searches for each name. The search is pending.
- `vscode-typeshade`: the skill's host reference file (references/host.md in that repository) is searched for `createRuntime`, `runtime()` and `Runtime`. The editor reads the ambient library, and a host file is not a `"use typeshade"` file. Pending the search.
- `radiance`, `typenn`, `typecv`, `typeaudio`: each is searched for `createRuntime`, `runtime()` and `configure({ runtime })`. Unknown until searched. Each records `0174` in `compiler-changes.md` when its pin moves.
- Actual downstream changes, pins and validation results are tracked separately after the compiler's work. Every item above stays pending.

## Milestone 1 record (implementing pull request #2155)

**Delivered.** `Device` gains `native`, `load`, `sampler`, `frame`, `submit`, and `texture(TextureOptions | object)`. `DeviceOptions` gains `programs`, `console`, `consoleBytes` and `emit`. One `FrameLayer` (`src/runtime/device/frame-layer.ts`) holds the `Device`'s program runtime: `RuntimeImpl` on WebGPU and CPU, `GlRuntimeImpl` on `glContext()` for a `webgl2` Device with no host context. `createDevice({ device })` refuses a WebGL2 context as "not supported yet" until milestone 2. Tests: `src/runtime/device-frames.test.ts` (WebGPU on a recording fake, CPU on the real backend) and `src/runtime/device-frames-gl.test.ts` (webgl2 on a fake context).

**Unknowns that milestone 1 measured.**

| Unknown                                                                | Result                                                                                                                                                                                                                                                                                                                                     |
| ---------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| C6, which is smaller: the RHI texture or a wrap                        | The RHI texture is the `Texture`. A kernel call reads it through `CPU_MEMORY` (`src/core/cpu-texture.ts`). On the CPU backend `CpuTexture` views the backend's own bytes, so there is no copy. On WebGL2 the call reads the texture back and writes a storage texture again. One texture in a kernel call and a frame passes on each tier. |
| `wait()` over a frame that `device.submit` or `frame.submit` submitted | Confirmed on the recording fake: the queue sees `submit` before the fence. Not measured on a real GPU.                                                                                                                                                                                                                                     |
| A texture of one runtime in a frame of another on one `GPUDevice`      | Not measured. It needs a real GPU. The behaviour of `main` is kept.                                                                                                                                                                                                                                                                        |
| The CPU backend's refusals for frames                                  | Listed and pinned in `device-frames.test.ts`: a `Buffer` binding, a texture or sampler binding, a multisampled texture, a colour target of `rgba16float`, and a manifest with no CPU program.                                                                                                                                              |

**Deviations from the proposal.**

| #   | Deviation                                                                                                                                                                                                                                                                                                                           | Disposition                                                         |
| --- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------- |
| D1  | On `webgl2` the module `gl.ts` is imported when the Device opens. The runtime itself is made at the first use.                                                                                                                                                                                                                      | Open. Needed because `load`, `frame` and `texture` are synchronous. |
| D2  | `programs` reaches the requested device through a new optional `CallRequest.derived` (`src/core/host-entry.ts`), capped at the adapter's limits.                                                                                                                                                                                    | Open, for the record of C3.                                         |
| D3  | On the CPU and webgl2 tiers a format that only the call layer's memory holds (`rgba8snorm`, `rgba8sint`, `rgba16uint`, `rg32uint` and others) stays a `CpuTexture` of kernel calls. A format that only the frame backend holds (`rgba16float`, depth formats) is now accepted by `device.texture()` on `cpu`, where it was refused. | Open. A kernel call on such a texture is refused by `CpuTexture`.   |
| D4  | A `Program`, a pipeline and a `Frame` refuse use after `dispose()` by guarding their methods on the instance.                                                                                                                                                                                                                       | Open.                                                               |
| D5  | The sentence of the CPU `Buffer` binding now reads "does not support yet; pass its host value (Rule 11.7)".                                                                                                                                                                                                                         | Closed by the proposal's own text ("not supported yet").            |
| D6  | `EAGER_SLACK_BYTES` rose from 6000 to 6142, the measured number. `scripts/bundle-budget.json` and `scripts/bundle-ceiling.json` rose as OD-18's amendment of 2026-12-08 says.                                                                                                                                                       | Open. `CHANGELOG.md` gives each number.                             |
| D7  | The text of `limitRemedy` and of the load refusals still names `createRuntime`.                                                                                                                                                                                                                                                     | Open until milestone 3.                                             |
| D8  | The sentence of Rule 11.8 on `device.texture()` with no WebGPU device ("makes a texture of the CPU tier's memory") is rewritten: it makes the tier's own texture, read by a kernel call through the CPU tier's memory.                                                                                                              | Closed by the rule text of this pull request.                       |
