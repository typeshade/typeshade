---
id: "0220"
title: A page that draws on WebGPU loads the host code that its shaders need, not the general runtime
status: accepted
rules:
  - "11.11"
surface:
  - 69
  - 71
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
| Identity and status           | Change proposal `0220`, `status: accepted`. The front matter is the identity and lifecycle authority.                                                                               |
| Date and attribution          | Drafted 2026-12-24 UTC by a Claude agent. The owner accepted it on 2026-12-24 (Approval and plan record).                                                                           |
| Request source                | The conversation of 2026-12-24 with the owner (Owner's decisions, below), and issue [#2877](https://github.com/typeshade/typeshade/issues/2877). The owner asked for this proposal. |
| Applicability / Effectivity   | The Vite plugin, the generated module of a shader file and `typeshade/runtime`, in a production build. The release version is unassigned.                                           |
| Review baseline               | `main` at `3d5c52194`.                                                                                                                                                              |
| Review and revision authority | Pull request #3285. Git records the revisions.                                                                                                                                      |

## What changes

This section describes proposed behavior. `main` does not have it.

A production build with the Vite plugin writes, for each shader file, the host code that binds and draws that shader. The page loads that code and a small shared part. On WebGPU it does not load the general code that reads a manifest and works out the same steps in the browser.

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

What the browser runs for the uniform `world` changes. Before, the general runtime reads a description at each draw:

```js
{ name: 'time', offset: 28, layout: { kind: 'scalar', type: 'f32' } }
```

After, the page runs the step itself:

```js
num(world.time, "world.time", at);
data.setFloat32(offset + 28, world.time, true);
```

The names and the exact form of the generated code are internal. No author and no host writes them.

### The stages

Each stage is a pull request or more of its own, and each one is useful without the next.

1. **A page loads only the features that it can use.** In a production build the plugin gives the page a form of `typeshade/runtime` whose features are parts. It adds the import of a part to each file that can use the part (the table below).
2. **The build writes the code of a draw on WebGPU**: the layouts, the packing of each uniform and the binding of each resource. The general code moves to a chunk that a page loads only when it needs it (below).
3. **The same for a dispatch and for a kernel call.**

The plugin adds a part to a file when the file holds the trigger as a member name, a key or a string. A trigger that names something else costs bytes and breaks nothing.

| Part                       | Trigger                                                                                                                        |
| -------------------------- | ------------------------------------------------------------------------------------------------------------------------------ |
| The fuse recorder          | `fuse`                                                                                                                         |
| Arrays                     | `array`, `arrayAs`. The free `array()` calls `device.arrayAs` (`src/runtime/resource.ts`), so its own module imports the part. |
| Mipmaps                    | `generateMipmaps`                                                                                                              |
| Writes to a texture        | `write`                                                                                                                        |
| Indirect draws             | `indirect`                                                                                                                     |
| The general code (stage 2) | `load`, except in a direct call whose argument is the default import of a shader file. `emit`, `repack` and `packModule` too.  |

A runtime module or a generated module that uses a part imports it by itself. Compressed formats stay in every page: a format can arrive as a string at run time, so no name shows the use.

### When a page loads the general code

- **The tier is WebGL2 or CPU.** `createDevice()` is asynchronous, and it awaits the chunk of the tier today (`src/runtime/device/runtimes.ts`). It awaits the general code there too.
- **The page can load a manifest that the build did not write**, from `packModule()`, `repack()` or a fetch. The last row of the table finds the file, and the plugin adds the general code to it as a static import. `load()` is synchronous, so it cannot wait for a chunk.
- **The runtime loads another form of a program.** For a device that lacks an optional feature, `load()` takes `atomicFallback`, which is a new object (`src/runtime/runtime/device-features.ts`). The build writes the code of that form too, and the runtime finds it by the program and the form.
- **A kernel call falls back to WebGL2 or to the CPU** (Rule 11.8). Such a call does not pass through `createDevice()`. The call layer is asynchronous, and it awaits the general code with the chunk of the tier.
- **A package ships a module that the plugin did not build**, as `typeshade/algorithms` does. That module imports the general code.
- **The page is built without the plugin, or runs under `vite dev`.** `typeshade/runtime` is then what it is today, whole.

### What stays

- **The default export of a shader file stays the manifest that Rule 11.10 describes**, a plain JSON object with every field. The generated code stands beside it, and the runtime finds it by the identity of that object. A copy of the object has no generated code, so it runs through the general code. A page that imports only the functions of a shader file must still lose the manifest (surface §64), so the link between the two must be one that a bundler can remove.
  - Amended on 2026-12-28 by change 0223: in a production build, a page whose files only load the program gets the object without the values of `gl` and `glsl`. Every other page keeps every field.
- No host writes an import for a feature. `device.fuse()` "requires no registration import" (Rule 11.11) stays true.
- Every refusal of Rule 11.11 stays, with the same sentence: an unknown name, a missing binding, a value of the wrong shape, an unknown entry (OD-13).
- The WebGL2 tier and the CPU tier run the code that they run today (OD-11, OD-15).

### What this proposal leaves out

The manifest still carries its descriptions and its GLSL (`gl.draws`), which a WebGPU page does not run. To leave them out changes Rule 11.10, and `load()` is synchronous, so a page on WebGL2 could meet a manifest whose descriptions have not arrived. That needs an answer and a proposal of its own.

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
- The canvas was compared with today's at three moments with a fixed clock, for each row. No pixel differed.
- The runtime chunk alone was 159,054 bytes, 46,046 with Brotli. While both pictures of the home page played, 45,929 bytes of it ran.

**What this proposal gives of that.** The rows after the first also leave out the descriptions and the GLSL, and this proposal keeps them. The two shader modules and the host code are the 15 KB beside the runtime today. With the shared part, the packing and the checks, the page would load about 17 KB in place of 61 KB. That is an estimate from the sizes above, not a measurement. The 11 KB need the later proposal and `obfuscate()`.

Stage 1 alone gives at most 10.6 KB of the 46 KB: 4.0 for arrays, 2.4 for fuse, 2.4 for mipmaps, 1.1 for texture writes and 0.6 for indirect draws, each measured by removing it.

### What the measurement does not show

- The hand-written code leaves out a lost device, device limits, override values, vertex buffers, textures, samplers, the `f64` guard, console recording, the choice of a tier, the options of `createDevice()` and a manifest that arrives at run time. Each one that a page needs adds bytes. The real result will be larger than the estimate above.
- One picture was measured. A page with many shader files was not.
- No time was measured. On a fast connection the saved bytes are a few hundredths of a second.
- The table measures the end state, not one stage.
- The gain needs the direct form `device.load(program)`. A helper that takes a program, a list of programs, a re-export and `await import()` bring the general code. Such a page works and stays about as large as today. The build gives a note that names the file.
- `obfuscate()` is not part of this proposal. Issue [#3280](https://github.com/typeshade/typeshade/issues/3280) holds it.

### Why the runtime has this shape today

A bundler removes a function that nothing imports. It cannot remove a method of a class, because a page can call any method by a name that it computes. `Device` has every feature as a method. Pull request #2882 cut what could load later with no change of a rule. What it left is synchronous, so it cannot load at the first call.

### Alternatives

| Design                                                                 | Result                                                                                                                            |
| ---------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------- |
| **A. The build writes the host code (this proposal).**                 | It removes most of the general code from the page. It is the largest work.                                                        |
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

### Question for the owner

1. **Does the owner accept the direction, with the stages in this order?** Recommendation: yes. Stage 1 is small and can be undone, and stage 2 is expected to give more, and it is the larger work. The size is measured again after stage 1, before stage 2 starts.

## Why the compiler cannot do it

Not applicable: the proposal adds no author-facing name, rule, diagnostic code or surface form. The compiler and its plugin do all the work. It edits one rule, because that rule says how the runtime does what it does.

## What it touches

- Rule 11.11: "It builds each pipeline's layout from the manifest" and "packing a plain host value by the binding's layout" get the generated form beside the general one. "The runtime includes the synchronous fuse recorder" becomes true of a page that can use it.
- Surface §69 and §71: the sentence that `device.fuse()` includes its recorder gets the production build.
- Rule 11.10 does not change.
- Implementation: `src/vite.ts` and its modules, `src/compiler/ts/host-module.ts`, `src/runtime/device.ts`, `src/runtime/program.ts`. A part that adds a feature when it loads needs an entry in `sideEffects` of `package.json`, as `src/fuse.ts` has.

### Risks

| Risk                                                                             | What holds it                                                                                                                                             |
| -------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------- |
| A page builds the name of a feature from pieces, and the plugin does not see it. | The call throws a `TypeError` that says to write the name in the file. It never does nothing. The host adds no import.                                    |
| A script from outside the bundle uses the device of the page.                    | The same `TypeError`. A page that runs such a script writes the names of the features that it gives, `load` among them, for example in a list of strings. |
| The plugin reads files that are no JavaScript.                                   | It reads the JavaScript and TypeScript modules of a production build, packages included, and leaves the rest.                                             |
| The generated code and the general code pack a value in two ways.                | One table of layouts writes both. A test packs each layout of the examples with both and compares the bytes.                                              |
| Development runs the general code, and production runs the generated code.       | The render gate and the journeys must run on a production build too. Whether they do today was not read.                                                  |

### Draft impact estimate

- Compatibility: no change for an author or a host, except the first two risks above.
- Size: each stage reports the first load of a page that only draws, before and after, on a page that Vite builds, as `src/bundle-draw-lazy.test.ts` does. `scripts/bundle-boundary.ts` keeps every export of a subpath, so it cannot show this gain.
- Duration and cost: unknown.
- Validation that each stage needs: a page that uses each feature and a page that uses none, both built by Vite; a page that falls back to WebGL2 and to the CPU; a page that loads a fetched manifest; the refusals with their sentences on the built page; the render gate on WebGPU and WebGL2; the journeys.

### Independent review record

Reviewer: a Claude agent (Sonnet) that did not write this proposal. Date: 2026-12-24 UTC. It reviewed the first draft and advised against accepting that draft. It read the code and ran no test, and it did not repeat the measurements.

| #   | Finding                                                                                                                                                  | Answer                                                                                               |
| --- | -------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------- |
| 1   | Blocking. A page without the plugin, and the Playground, would have to import a part. Rule 11.11 says that `device.fuse()` needs no registration import. | Fixed. `typeshade/runtime` stays whole without the plugin, and no host writes an import.             |
| 2   | Blocking. The default export would stop being the JSON object of Rule 11.10.                                                                             | Fixed. It stays, and the stage that changed it is left out.                                          |
| 3   | Blocking. The WebGL2 and CPU tiers share the code that would leave the page, and a manifest can arrive at run time.                                      | Fixed. "When a page loads the general code" says what loads and when.                                |
| 4   | Blocking for stage 1. The free `array()` reaches `device.arrayAs`, and a compressed format has no member name.                                           | Fixed. The table of triggers has the first. Compressed formats stay in every page.                   |
| 5   | Should fix. Surface sections and `sideEffects` were missing.                                                                                             | Fixed.                                                                                               |
| 6   | Should fix. `scripts/bundle-boundary.ts` cannot measure a page that only draws.                                                                          | Fixed.                                                                                               |
| 7   | Should fix. The measurement was read as the result of one stage.                                                                                         | Fixed. The text gives an estimate of about 17 KB for this proposal, and names what was not measured. |
| 8   | Minor. The files that the plugin reads were not named.                                                                                                   | Fixed.                                                                                               |

The reviewer's answers to the questions of `README.md`, on the first draft: an author of a shader learns nothing; the compiler can do the work for a page that the plugin builds; the conflicts were findings 1 and 2; the host call is the same before and after; the change removes unused features and the general code from the first load.
**Second review**, by the same reviewer, of the revision at `63dbc642`. It found the findings 1, 2 and 4 to 8 closed or mostly closed, and it agreed that Rule 11.10 needs no edit. Finding 3 was open. The new findings:

| #   | Finding                                                                                                                            | Answer                                                                   |
| --- | ---------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------ |
| A   | Blocking. `load()` replaces the manifest by `atomicFallback` or by the result of `emit`, and the new object has no generated code. | Fixed. The build writes the code of both forms, and `emit` is a trigger. |
| B   | Blocking for stage 3. A kernel call falls back without `createDevice()`, and a prebuilt module has no generated code.              | Fixed. "When a page loads the general code" has both cases.              |
| C   | Should fix. A page could not ask for the general code by a name.                                                                   | Fixed. The name `load` in any form but the direct call is a trigger.     |
| D   | Should fix. Ordinary code brings the general code, and the gain disappears with no word.                                           | Fixed. The text states the cost, and the build gives a note.             |
| E   | Minor. The import of the general code read as a lazy one.                                                                          | Fixed. It is static.                                                     |
| F   | Minor. The link to the generated code can keep the manifest in a page that does not use it.                                        | Fixed. "What stays" requires a link that a bundler can remove.           |

The answers to A to F have had no third review.

### Approval and plan record

On 2026-12-24 (KST) the owner answered "승인" (English: "Approved") to a report that asked whether to accept this direction. The report showed the stages in this order, the sizes of the table above with the estimates marked as estimates, and three limits: the gain needs the direct form `device.load(program)`, a name built from pieces is refused with an error, and the time saved on a fast connection is small. The answer also covers the question of "Question for the owner".

- Approved revision: `39c9f01c`, in pull request #3285. The commit after it adds this record and the status.
- Scope: the three stages above. The manifest without its descriptions and GLSL is not in it.
- Responsible: the Claude agent that drafted the proposal implements stage 1. The same agent orchestrates stage 2. Stage 3 is unassigned.
- Milestones: the size is measured again after stage 1 and shown to the owner before stage 2 starts. No date is agreed.
- Start of stage 2: on 2026-12-28 (KST) the owner answered "네" (English: "Yes") to the question whether stage 2 starts. The owner had the sizes of stage 1 (45.6 KB to 39.0 KB with Brotli, a page that only draws) and those of a pilot on the home page of typeshade.dev. The pilot generates the host code of its two pictures in the site (typeshade/web#113): 63.4 KB to 15.5 KB for the flower. It stays: the measurement below shows that stage 2 would make that page larger.
- Order of stage 2: a prototype of the whole stage gave 41.3 KB of Brotli for the page with the two shaders of the flower, not the 17 KB of the estimate above. Nearly all of the gain came from moves of code that a page does not run. The generated host code of a draw gave 0.4 KB there, cost 1.8 KB more on a page with 17 shader files, and packed a uniform two to three times faster. On 2026-12-28 (KST) the owner answered "네" (English: "Yes") to the question whether to defer the generated host code, and to write first a proposal that makes the manifest smaller. The moves go on. OD-21 still asks for the generated code, so it is deferred and not dropped.

### Configuration and validation record

Delivery requires, for each stage, the commits, the tested configuration and the results of the validation above. Stage 1 is delivered (merge commit `aaa05b10`). Stage 2 is in progress. Stage 3 is not started.

**Stage 1**, pull request #3286, 2026-12-24 UTC, Bun 1.5.0, Vite 7.3.8. The commits are those that say `Change: 0220`.

First load of a page that opens a device and draws, built by Vite with `minify: 'esbuild'`, in bytes:

| Build                   |     Raw |   gzip | Brotli |
| ----------------------- | ------: | -----: | -----: |
| Before, with the plugin | 156,885 | 51,987 | 45,196 |
| After, with the plugin  | 132,570 | 43,977 | 38,502 |
| After, without it       | 157,562 | 52,156 | 45,496 |

The bytes that one part adds to that page (raw, gzip, Brotli): fuse 13,131, 4,379, 3,702; mipmaps 7,196, 2,456, 2,100; arrays 2,571, 808, 763; indirect 2,412, 792, 664; texture writes 370, 145, 152; all five 25,524, 8,686, 7,198.

Measured again after the reviews, on 2026-12-24 UTC, with a page that opens a device and draws into a canvas. Before is `origin/main` at 310b3e40, with the plugin. The table and the part sizes above are of the first commits and of another page.

| Build                           |     Raw |   gzip | Brotli |
| ------------------------------- | ------: | -----: | -----: |
| Before                          | 158,347 | 52,996 | 45,582 |
| After                           | 133,998 | 44,828 | 38,993 |
| After, without the added plugin | 159,400 | 53,253 | 45,994 |

Deviations from the text above, each open for the owner to see:

- The proposal gave at most 10.6 KB of Brotli for stage 1. The measured gain is 6.7 KB. Arrays give 0.8 KB, not 4.0 KB.
- The free `array()` moved to `src/runtime/free-array.ts`, which imports the arrays part. A generated module imports `src/runtime/resource.ts`, so an import there would keep the part in each such page.
- `typeshade/fuse` imports no part. It runs its recorder directly, and its own name brings the part to the page.
- A page built without the plugin grows by 1,082 bytes (0.7%), the registry of the parts. `src/bundle-draw-lazy.test.ts` held such a page to 157,000 bytes. It now holds it to 158,000, and a page with the plugin to 134,000.
- A server build holds every part. The plugin adds no import there.
- The plugin reads the built JavaScript of each module, not its source file. It does so in a second plugin, which the `options` hook of `typeshade()` adds. The same plugin empties the module that holds every part, so a bundler that does not take the added plugin keeps every part.
- The part of arrays gives 0.8 KB because the kernel calls that return arrays use the same code, through the owner hooks of `DeviceImpl`. Stage 2 has that work.
- A build that bundles the plugin into a file of its own keeps every part, because the parts are not beside that file. TypeNN does so: its build with the first version of this stage failed because it did not find the file of the arrays part.
- A worker gets parts only with the plugin in `worker.plugins`. Without it the worker holds every part.
- A script from outside the bundle and a computed name bring no part. The call is then a `TypeError`.
- No test builds a page with the Vue or the Svelte plugin. A test with a plugin that compiles markup stands for them.
- Not run locally: `gate:render`, the journeys and a real browser. CI runs the first two.
- A build with Rolldown (Vite 8) keeps every part, so its pages are as large as before. The second review tried the parts there with Vite 8.4.6 and Rolldown 1.6.0: a `.cjs` file with a word of the table failed the build, and a page with no TypeShade kept the parts that the plugin added. Open: the same gain on Vite 8.

Stage 2, slice 1, on 2026-12-28 (Bun 1.5.0, Vite, esbuild, the page of `src/bundle-draw-lazy.test.ts` with the plugin): the part of arrays owns the store of a device's `Buffer`s, their binding and their geometry. The first load goes from 132,870 bytes (gzip 44,186, Brotli 38,659) to 115,467 bytes (gzip 38,528, Brotli 33,995). A page with the two shaders of the flower goes from 201,617 bytes (Brotli 50,090) to 184,307 bytes (Brotli 45,420).

Deviations of slice 1, open for the owner to see:

- The table of triggers gains `callKernel` and `callMadeKernel`. The result of a kernel call is a `Buffer`, and a page that names no `array` reaches one. The plugin reads these two words in the generated code of a shader module and of this package, and in each other module.
- The fuse recorder's part registers the code of a `Buffer` too, for the scratch arrays of a scope.
- A page built without the plugin grows from 157,994 to 158,549 bytes, 0.4%: the class and the slot that the move adds.
- A build with plain Rollup and no resolver for packages takes the part even where it leaves the runtime outside: the review measured 1.4 KB of Brotli on such a library. Without a resolution the plugin cannot tell that build from a page that needs the part, so it keeps the part.
- `device.statistics` lists `variants` last. The values are the same.

Stage 2, slice 3, on 2026-12-28 (Bun 1.5.0, Vite, esbuild, the page of `src/bundle-draw-lazy.test.ts`). Slice 2 (the render plan, the override values and the compute checks) is set aside and is not in the tree: it gave 1.9 KB of Brotli, with a second copy of the decision on a render state and a later moment for the pipeline of a rare state. Slice 3 is measured on the tree of slice 1. It moves code and changes no refusal. Four things left the first load: the plan of a texture write, which the part `texture-write` holds; the decode and the print of the console, which load with the first pipeline that records; the hold of a WebGL2 context a host gives, which loads with the WebGL2 tier; and the WebGL2 names of the compressed formats, which the WebGL2 device gives as `caps.compressionNames`.

| Build                                               |     Raw | Brotli |
| --------------------------------------------------- | ------: | -----: |
| Before, with the plugin                             | 115,823 | 34,070 |
| After the plan of a texture write                   | 113,298 | 33,466 |
| After the console                                   | 111,034 | 32,658 |
| After the hold of a WebGL2 context                  | 109,344 | 32,101 |
| After the names of compressed formats               | 107,591 | 31,692 |
| As delivered, with the console loaded by a pipeline | 107,672 | 31,697 |
| Before, without the plugin                          | 158,905 | 45,913 |
| After, without the plugin                           | 153,301 | 44,139 |

The gates of `bun run gate:boundary`, before and after: the eager number goes from 8,288 to 7,439 of 8,293, and `split.total` of `typeshade/runtime` from 127,595 to 128,382 of 130,551. The page with the two shaders of the flower goes from 184,307 bytes (Brotli 45,420) to 176,507 bytes (Brotli 43,094).

Deviations of slice 3, open for the owner to see:

- The device limits stay in the page. A short test there is a second copy of the count of `needOfEntry`, and the check of a pipeline would wait for a chunk before it refuses. The most that both could give is about 2,300 bytes (630 with Brotli). The derivation alone gives 842 bytes (223 with Brotli), with a request before the device opens.
- A pipeline that records waits for the console chunk. When the chunk does not load, `compute()` or `render()` rejects with the error of the load, and the next call asks for it again. Chromium then fetches it again; other browsers were not checked. A first draft of the slice loaded the chunk at the submit. Its independent review found that the first lines then came out of order and that frames held their buffers during the load, so the load moved to the pipeline.

**Amendment, 2026-12-28.** The agent proposed to give a part only to a page that really uses the runtime, and the owner answered "네". Stage 1 gave a module its part for a word alone, so a page that never loaded the program runtime got runtime code (on typeshade.dev 92 pages grew by 4.8 KB of Brotli for a function named `write`). A first rule kept a part where one entry reached both the module and `runtime/parts`. A build of typeshade.dev showed that it did not help: the pages share the module with the Playground, which has the runtime.

The rule now (`src/vite-parts/reach.ts`), for a module that holds a word. A load is an entry or a target of `import()`, with what it takes through static imports. Entries that reach one module, directly or through a chain of entries, are one group (`src/vite-parts/share.ts`): a device can pass between them. A module of this package and a helper of the bundler join none.

1. No entry of the group reaches the registry, over static and dynamic imports: the part is off.
2. Each load that brings the module also brings the registry: the part is on for the module. A page that loads the runtime with `import()` is not such a case, so its first load holds no part (typeshade.dev loads it this way).
3. Otherwise the part is off for the module, and on for each module of the group that imports the runtime. It imports it by a `typeshade` name of the package or by a relative or absolute path into the package (typeshade.dev imports it by a relative path). Each word module of the group keeps its part where the group reaches a module that could give a device with no import of the plugin's own.
4. A build with `treeshake: false` and a library build (`build.lib`) keep the part of every word.

Each part exports `install()`, and an import of the plugin's own calls it. The plugin adds one for each word of a module, and one for each part to a module that imports the runtime, before its first import, so that a part is installed before a module of a cycle calls it. It sets their side effects in `moduleParsed`. While a module is still to parse, each word keeps its part.

Deviations from the text above:

- A part needs no entry in `sideEffects` of `package.json`, against the Implementation line above. `parts/all.ts` alone has one.
- A page that never loads the runtime holds no part, except in the cases of rules 3 and 4.
- A device that passes between entries that share no module no longer shares parts. Such entries pass it through `window`, through a chunk that a page loads by its URL, or in a consumer that joins the entries of a build without `build.lib`. The entry without the runtime gets the `TypeError` of a missing part.
- The graph is that of the modules, not of the code that tree-shaking keeps.
- A generated module whose `typeshade/runtime/internal` is external still gets no import. A plain Rollup build reads the TypeScript of the package otherwise, and fails on it.

## What it owes downstream

- `typeshade.github.io`: the site gets the smaller first load when its pin moves. It owes the search of its pages that the front matter names. The Playground runs host code that a visitor writes, so it must keep every feature: a file of it writes the name of each one, `load` among them, and so gets the general code.
- The other repositories: their use of the plugin was not read in this draft.
