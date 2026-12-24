---
id: "0220"
title: A page ships the host code that its shaders need, and no general runtime
status: draft
rules:
  - "11.10"
  - "11.11"
surface: []
exports: []
exports-removed: []
codes: []
examples: []
names: []
downstream:
  - repo: typeshade.github.io
    what: Search the pages for the size of the runtime and for what a build ships. Not read in this draft. Record 0220 in compiler-changes.md when the pin moves.
---

**Document control**

| Field                         | Record                                                                                                                                                                              |
| ----------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Identity and status           | Change proposal `0220`, `status: draft`. The front matter is the identity and lifecycle authority.                                                                                  |
| Date and attribution          | Drafted 2026-12-24 UTC by a Claude agent.                                                                                                                                           |
| Request source                | The conversation of 2026-12-24 with the owner (Owner's decisions, below), and issue [#2877](https://github.com/typeshade/typeshade/issues/2877). The owner asked for this proposal. |
| Applicability / Effectivity   | The Vite plugin, the generated module of a shader file and `typeshade/runtime`, in a production build. The release version is unassigned.                                           |
| Review baseline               | `main` at `3d5c52194`.                                                                                                                                                              |
| Review and revision authority | No pull request is assigned yet. Git records the revisions.                                                                                                                         |

## What changes

This section describes proposed behavior. `main` does not have it.

A production build with the Vite plugin writes, for each shader file, the host code that binds and draws that shader. The page loads that code and a small shared part. It does not load the general code that reads a manifest and works out the same steps in the browser.

**What an author or a host writes does not change.** This host code is the same before and after:

```ts
import program from "./flower.shade.ts";

const device = await createDevice({ device: gpu });
const petals = await device
  .load(program)
  .render({ vertex: "petalVs", fragment: "petalFs", targets });
const frame = device.frame();
frame.pass({ color: [context], depth }, (pass) => {
  pass.draw(
    petals,
    { world: { view, look, time }, seats },
    { count: 1232, instances: 50 },
  );
});
await frame.submit();
```

What the build writes for the uniform `world` changes. Before, the page loads a description, and the runtime reads it at each draw:

```js
{ name: 'time', offset: 28, layout: { kind: 'scalar', type: 'f32' } }
```

After, the page loads the step itself:

```js
num(world.time, "world.time", at);
data.setFloat32(offset + 28, world.time, true);
```

The names and the exact form of the generated code are internal. No author and no host writes them.

### The four stages

Each stage is a pull request or more of its own, and each one is useful without the next.

1. **A page loads only the features that it names.** `device.fuse()`, `device.array()`, `generateMipmaps()`, `Texture.write()`, the compressed formats and the indirect draws move into parts of their own. The plugin finds a use of the member name in a file and adds the import of the part to that file. A bundler then places the part in the chunk of the pages that use it.
2. **The build writes the code of a draw.** For each shader file it writes the layouts, the packing of each uniform and the binding of each resource, for WebGPU.
3. **The first load drops the descriptions that the code replaces**, and the GLSL that the manifest still holds (`gl.draws`; change 0183 moved the GLSL of the face).
4. **The same for a dispatch and for a kernel call.**

### What stays

- Every refusal of Rule 11.11 stays, with the same sentence: an unknown name, a missing binding, a value of the wrong shape, an unknown entry (OD-13).
- The WebGL2 tier and the CPU tier run what they run today. They keep the general code, in the chunks that they load today (OD-11, OD-15).
- `vite dev` keeps the general code and every feature.
- A manifest that a page gets at run time (`packModule()`, `repack()`, a playground) runs through the general code. So does a page that is built with no plugin.
- A manifest is still one JSON object of schema 5 (Rule 11.10) for `packModule()` and for every reader outside a page.

## Why

A page that only draws loads code that it never runs, and it repeats in the browser work that the build has done.

### Measured

2026-12-24, compiler `d5224fd46`, the flower of the home page of typeshade.dev: two shader files, seven pipelines. Brotli bytes, Vite, minified. Chromium with SwiftShader.

| What the page loads for the flower                                                  |   Bytes | Brotli |
| ----------------------------------------------------------------------------------- | ------: | -----: |
| Today                                                                               | 237,587 | 61,138 |
| Generated host code, written by hand for this measurement, no checks                |  35,651 | 12,120 |
| The same, with `obfuscate()` on the WGSL                                            |  28,397 | 10,823 |
| The same, with checks of each binding, each field and each entry, in full sentences |  30,119 | 11,294 |

- The host code of the picture was the same file in each row, except for the import of the device.
- The canvas was compared with today's at three moments with a fixed clock. No pixel differed.
- The shared part had 670 bytes with Brotli before the checks, and the code beside the WGSL had about 200 bytes for each shader file. The descriptions that it replaces cost 1,772 bytes for the two files.

The runtime chunk alone was 159,054 bytes, 46,046 with Brotli. While both pictures of the home page played, 45,929 bytes of it ran. The parts of stage 1 took 45,220 bytes and 11,977 with Brotli. That number is an upper bound, since other code reads some of those parts.

### What the measurement does not show

- The hand-written code leaves out a lost device, device limits, override values, vertex buffers, textures, samplers, the `f64` guard, console recording and an owned device. Each one that a page needs adds bytes. The real result will be larger than 11,294.
- One picture was measured. A page with many shader files was not.
- No time was measured. On a fast connection the saved bytes are a few hundredths of a second.
- `obfuscate()` is not part of this proposal. Issue [#3280](https://github.com/typeshade/typeshade/issues/3280) holds it.

### Why the runtime has this shape today

A bundler removes a function that nothing imports. It cannot remove a method of a class, because a page can call any method by a name that it computes. `Device` has every feature as a method. Pull request #2882 cut what could load later with no change of a rule. What it left is synchronous, so it cannot load at the first call.

### Alternatives

| Design                                                                 | Result                                                                                                                            |
| ---------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------- |
| **A. The build writes the host code (this proposal).**                 | It removes both causes. It is the largest work.                                                                                   |
| B. A host imports each feature as a function, `fuse(device, body)`.    | A bundler does the rest. The owner refused it on 2026-12-24: it takes the convenience of `device.` from the host.                 |
| C. The plugin removes a feature that no file of the whole build names. | One page that uses `fuse` brings it to every page of the site. Stage 1 decides for each file.                                     |
| D. The descriptions in a binary form.                                  | Measured on the same page: 1,605 bytes in place of 1,772 as a file of its own, and 2,677 inside a script. The general code stays. |
| E. The runtime as WebAssembly.                                         | Not measured. WebAssembly calls WebGPU through JavaScript, so a page would load both.                                             |

## Owner's decisions

This proposal rests on these entries and reverses none:

- OD-21: work that the build can do is done at the build.
- OD-3: the host learns nothing new, and the compiler does the work.
- OD-13: no refusal goes away in a production build.
- OD-11 and OD-15: the WebGL2 tier stays whole.
- OD-19: the build already bakes the plan of a fuse scope. This is the same step for a draw.
- OD-6: nothing is released, so an internal form can change.
- OD-18: each bundle keeps its ceiling.

The owner's words of 2026-12-24:

- On alternative B: "아뇨 편의성은 없애버리고싶지 않아요 트리셰이킹에서 빠지도록 유도하는건요? 빌드타임에" (English: "No, I do not want to lose the convenience. What about leading tree shaking to drop it, at build time?").
- On the cause: "빌드 산출물이 최소단위면 되는거 아닌가" (English: "Should the build output not simply be the smallest unit?").

### Questions for the owner

1. **Does the work start with stage 1 or with stage 2?** Recommendation: stage 1. It is small, it can be undone, and stage 2 does not depend on a choice that it makes. Its gain is at most 12 of the 46 KB. Stage 2 gives the larger part and is the larger work.

## Why the compiler cannot do it

Not applicable: the proposal adds no author-facing name, rule, diagnostic code or surface form. The compiler and its plugin do all the work. It edits two rules, because they say how the runtime does what it does.

## What it touches

- Rule 11.10: the default export of a host import in a production build may leave out what the generated code replaces. A manifest from `packModule()` keeps every field.
- Rule 11.11: "It builds each pipeline's layout from the manifest" and "packing a plain host value by the binding's layout" get the generated form beside the general one. "The runtime includes the synchronous fuse recorder" becomes true of a page that names `fuse`.
- Implementation: `src/vite.ts` and its modules, the host face under `src/compiler/ts/host-face/`, `src/runtime/device.ts`, `src/runtime/program.ts`, `scripts/bundle-boundary.ts`.

### Risks

| Risk                                                                                         | What holds it                                                                                                                                                       |
| -------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| A page calls a feature by a computed name, `device[name]()`, and the plugin does not see it. | The call throws a `TypeError` that names the import to add. It never does nothing.                                                                                  |
| A package that is not built by the plugin calls `device.fuse()` on the device of a page.     | The plugin reads each module of the bundle, packages included. A script from outside the bundle meets the `TypeError` above.                                        |
| The generated code and the general code pack a value in two ways.                            | One table of layouts writes both. A test packs each layout of the examples with both and compares the bytes.                                                        |
| Development runs the general code, and production runs the generated code.                   | The journeys and the render gate run on a production build too.                                                                                                     |
| A host reads a field of the default export that stage 3 leaves out.                          | Open. Stage 3 starts only when this proposal is amended with an answer. An option is to keep the fields for a file that reads the import other than through `load`. |

### Draft impact estimate

- Compatibility: no change for an author or a host in stages 1, 2 and 4. Stage 3 has the open point above.
- Size: each stage reports the first load of a page that only draws, before and after, by `scripts/bundle-boundary.ts`.
- Duration and cost: unknown.
- Validation that each stage needs: a page that uses each feature and a page that uses none, both built by Vite; the refusals with their sentences on the built page; the render gate on WebGPU and WebGL2; the journeys.

### Independent review record

The review runs now. This section will record its findings and the answer to each one.

### Approval and plan record

This record does not yet apply. Acceptance will require the owner's answer to the question above, the reviewed revision and the merge.

### Configuration and validation record

This record does not yet apply. Delivery will require, for each stage, the commits, the tested configuration and the results of the validation above.

## What it owes downstream

- `typeshade.github.io`: the site gets the smaller first load when its pin moves. It owes the search of its pages that the front matter names. The Playground runs host code that a visitor writes, so it must keep every feature. Stage 1 names how: it imports each part.
- The other repositories: their use of the plugin was not read in this draft.
