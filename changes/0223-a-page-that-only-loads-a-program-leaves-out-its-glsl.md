---
id: '0223'
title: A page that only loads a shader program does not ship its GLSL
status: accepted
rules:
  - '11.10'
  - '11.11'
surface:
  - 64
  - 69
exports:
  - HostFace
  - HostFaceOptions
exports-removed: []
codes: []
examples: []
names: []
downstream:
  - repo: typeshade.github.io
    what: The pages that say what the default export of a shader file holds and what a build ships. `ConceptsWebgpuPage.astro` and the English and Korean texts name the manifest. Not read in full. Record 0223 in compiler-changes.md when the pin moves.
---

**Document control**

| Field                         | Record                                                                                                                                                       |
| ----------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Identity and status           | Change proposal `0223`, `status: accepted`. The front matter is the identity and lifecycle authority.                                                        |
| Date and attribution          | Drafted 2026-12-28 UTC by a Claude agent for the orchestrating session. The owner accepted it on 2026-12-28 KST. Amended the same day after a second review. |
| Request source                | The conversation of 2026-12-28 with the owner (Owner's decisions, below), and "What this proposal leaves out" of change 0220.                                |
| Applicability / Effectivity   | The Vite plugin in a production build, the generated module of a shader file, and the WebGL2 tier of `typeshade/runtime`. The release version is unassigned. |
| Review baseline               | `main` at `acba4a2ad2c017b009f82d09ec2287c21b0056ef`.                                                                                                        |
| Review and revision authority | No pull request is assigned. Git records the revisions.                                                                                                      |

## What changes

This section describes the behavior that the implementing pull request brings to `main`.

The default export of a shader file is the program's manifest: one JSON object with every fact of the program. A page that draws on WebGPU downloads all of it, with the GLSL that only WebGL2 runs.

After this change, a production build looks at how a file uses that import. When every file of a page only loads the program, the page gets the **load form**: the manifest without its GLSL, the fields `gl` and `glsl`. Every other field stays.

- `gl` goes to a second module of the shader file. The WebGL2 tier loads that module, and no other tier does.
- `glsl` is not in the page. No tier reads it: it repeats programs of `gl`.

**What a host writes does not change.** This file only loads:

```ts
import program from "./flower.shade.ts";

const device = await createDevice({ programs: [program] });
const petals = await device.load(program).render({ vertex: "petalVs", fragment: "petalFs" });
```

What the browser downloads for it changes:

```js
// Before
export default { schema: 5, wgsl: "…", bindings: […], entries: […], structs: […], gl: { vertices: {…}, draws: {…} } };
// After
export default loadForm({ schema: 5, wgsl: "…", bindings: […], entries: […], structs: […], gl: 0 }, "flower.shade.ts", () => import("./flower.gl.js"));
```

The names in this output are internal. A `0` holds the place of each of the two fields that the program has, since `in` and the order of the keys stay. A read of that field does not give the `0` (What throws).

### When a file gets the load form

Both conditions hold:

1. Each use of the default import in the file is one of two. It is the first argument of a call of a member named `load`. Or it is an element of the array `programs` in the object that a call of `createDevice` takes. `this.#load(program)`, `super.load(program)` and a plain `load(program)` do not count. `createDevice` counts only where the file imports it from `typeshade/runtime`.
2. The code of the file does not hold the word `manifest`, since `Program.manifest` gives the object back.

Each other file gets the **whole form**, every field, as today. Such a file reads a field, copies, posts or re-exports the program, passes it to its own function, or puts it in a table. So does a file that uses `import * as` or `import()`.

**A page holds one object for each program.** The whole form imports the load form and puts the two fields into the same object. So when one file of a page needs the whole form, every file of the page has it, from the moment that this file's import has run.

**These builds always give the whole form, so they gain nothing:**

- `vite dev`, a server build, and a build without the plugin;
- a build with Rolldown (Vite 8);
- a worker whose `worker.plugins` leaves the plugin out;
- a build whose Vite config is bundled with the plugin inside;
- a build whose bundler does not take the plugin that `typeshade()` adds in its `options` hook;
- a library build that leaves `typeshade` external;
- a build with `inlineDynamicImports`. It writes one file, so `gl` stays in the page and only `glsl` could leave. With the load form the flower picture grew by 342 bytes of Brotli there, and the other picture by 220.

All but the last two hold every part of change 0220 (surface §69). For the library build the plugin asks what the plugin of 0220 asks: whether the import of the runtime resolves to an external module. `packModule()`, `repack()` and a manifest from a file or a fetch do not change.

### What stays

- `load()` stays synchronous. On WebGL2 it starts the load of the second module, and `render()` and `compute()`, which return promises today, wait for it. A load that fails rejects that promise.
- WebGL2 draws and computes the same programs (OD-11, OD-15). It finds the second module through a `Proxy` of the program and through `Object.create(program)` too.
- The WebGL2 tier uses the second module only where the `gl` that the object gives is the load form's own. A `gl` that the host puts over it wins, as today: with `Object.create(program, { gl })`, with a `Proxy` whose `get` returns its own `gl`, with `Object.defineProperty`, or with an assignment.
- The type of the default export stays `Pack`, with `gl` and `glsl`. So `tsc` does not warn where a read would throw. The doc comments of `Pack.gl` and `Pack.glsl` will say when a read throws, and the editor shows them.

### What throws

A read of `gl` or `glsl` throws a `TypeError` while no file of the page has brought the whole form. So does what reads every field: `JSON.stringify`, `{ ...program }`, `Object.entries` and `structuredClone`. The read never gives `undefined` (OD-13). Code that works today meets it in these cases:

1. A method `load` that is not the device's reads or copies the program. It is the host's own, or a library's, such as a proxy of a worker that posts its argument.
2. One file loads the program, and another file reads `Program.manifest.gl`, or copies `Program.manifest`, or walks through every field of the loaded program, such as a deep watcher or a deep comparison.
3. The host passes its own function as `createDevice({ emit })`, and that function reads or copies the GLSL. `repack` does not.
4. The page has a file with the whole form, and one of the cases above runs before the import of that file.

Once a file has brought the whole form, each of these works, also on a program that the host froze or sealed before. An assignment to `program.gl` works in both forms. `Program.manifest` of a program with an `atomicFallback` is a copy, on a device that needs the fallback. The copy follows the program: it throws while the load form stands, and it gives the fields once the whole form is there.

The text, which the prototype gives:

> "gl" of flower.shade.ts is not in this page: each file that imports the program only loads it. To keep it, write the word "manifest" in the code of such a file, for example in a list of strings.

A word in a comment does not work in a TypeScript file, since the comment is gone before the plugin reads the file.

## Why

### Who reads each field

Measured 2026-12-28 UTC on the review baseline, Bun 1.5.0. Each number is what the manifest, as minified JavaScript, loses when the field is removed: raw bytes / Brotli bytes. The parts do not add up to the whole, since Brotli shares text between them. `flower` and `foliage` are one picture of the home page of typeshade.dev, and `bake` and `show` are the other. `softmax` is `journeys/mnist/softmax.shade.ts`, the compute example.

| Field                                           |         flower |        foliage |           bake |           show |        softmax | Read by                                                    |
| ----------------------------------------------- | -------------: | -------------: | -------------: | -------------: | -------------: | ---------------------------------------------------------- |
| **The whole manifest**                          | 31,546 / 6,404 | 37,448 / 6,718 | 38,129 / 5,399 | 39,156 / 5,564 | 58,249 / 4,769 |                                                            |
| `wgsl`                                          | 11,450 / 2,457 | 10,814 / 1,458 |  7,880 / 1,234 | 10,191 / 1,086 |    3,271 / 746 | WebGPU                                                     |
| `gl`                                            | 11,076 / 1,651 | 18,658 / 2,099 |    11,320 / 59 |   10,287 / 102 | 47,843 / 3,027 | WebGL2 only                                                |
| `glsl`                                          |              — |              — |    11,184 / 13 |     9,969 / 19 |              — | No tier. A host's own code. It repeats `gl`.               |
| `structs`                                       |    2,717 / 238 |    3,392 / 305 |    3,664 / 263 |    3,611 / 260 |      888 / 102 | No tier. A host's own code (0175).                         |
| `vertexLayout`                                  |              — |              — |              — |              — |              — | No tier. A host's own code. It repeats `entries[].vertex`. |
| `bindings`                                      |    1,012 / 210 |    1,599 / 322 |    1,335 / 267 |    3,878 / 421 |    4,157 / 366 | WebGPU, WebGL2                                             |
| of it `layout`                                  |       507 / 75 |      827 / 127 |      811 / 120 |      843 / 105 |     1,150 / 49 | WebGPU, WebGL2                                             |
| of it `emittedGlsl`, `dataTexture`, `glslBlock` |       106 / 26 |       166 / 57 |       108 / 33 |       305 / 58 |       381 / 93 | WebGL2, except `glslBlock`: a host's own code (0178)       |
| `entries`                                       |    5,181 / 378 |    2,875 / 319 |    2,636 / 253 |    1,110 / 243 |    1,980 / 221 | WebGPU, WebGL2                                             |
| of it `inputs` and `outputs`                    |    3,662 / 126 |    2,114 / 112 |     2,276 / 44 |       431 / 43 |       422 / 58 | The check of a drawn pair and of a target                  |
| of it `line`                                    |       756 / 88 |       340 / 86 |       164 / 58 |       164 / 73 |       325 / 54 | The refusals                                               |

- A number of `inputs` and `outputs` is the sum of two removals.
- `load()` or the opening of a device reads `overrides`, `features`, `optionalFeatures`, `requires`, `atomicFallback` and the console variant. In these five shaders they are empty or absent. `repack()` reads `ir`, `emit` and `file`.
- No tier reads `bindings[].emitted`, `stages` and `rule`, or `emitted` and `emittedGlsl` of an input or output.

How the readers were found: each field was removed from the type `Pack`, and the type checker listed the files of `src/` that no longer compile. A read through an untyped value would not show. `gl` is read in `src/runtime/gl/program.ts`, `src/runtime/gl-draw/render-programs.ts` and `src/runtime/host/draw-manifest.ts`. The last one builds a manifest for the call of a fragment entry, and does not read an imported one.

### The designs, measured

First load, built by Vite 7.3.8 with esbuild, in Brotli bytes. The flower picture has its real host code, and so has the picture of `bake` and `show`. Each row is a build of a prototype.

| Design                                                     | Flower picture | `bake`, `show` | Flower shaders, no other host code |  `softmax` |
| ---------------------------------------------------------- | -------------: | -------------: | ---------------------------------: | ---------: |
| Today                                                      |         50,188 |         46,686 |                             45,506 |     38,704 |
| **`gl` and `glsl` (this proposal)**                        |     **47,148** |     **44,069** |                         **42,501** | **35,960** |
| `gl` alone                                                 |         47,148 |         46,782 |                             42,501 |     35,960 |
| Four fields: `structs` and `vertexLayout` leave too        |         46,689 |         43,571 |                             42,063 |     35,880 |
| This proposal, without the names that no WebGPU page reads |         47,012 |                |                                    |            |
| This proposal, with short keys, and no decoder counted     |         47,076 |                |                                    |            |
| Bound: only the WGSL stays. It does not run.               |         45,637 |                |                                    |            |

| Raw bytes     | Flower picture | `bake`, `show` | Flower shaders, no other host code | `softmax` |
| ------------- | -------------: | -------------: | ---------------------------------: | --------: |
| Today         |        196,438 |        200,116 |                            184,872 |   174,124 |
| This proposal |        167,528 |        158,181 |                            155,952 |   127,024 |

**Measured again after the second review**, with the prototype of the amended design, on `main` at `29df58f562b115b0f29d6cbea4aabf6bacf39f94`. The table above keeps the first measurement, so that its rows compare one prototype.

| Brotli bytes (raw bytes) |   Flower picture |   `bake`, `show` | Flower shaders, no other host code |        `softmax` |
| ------------------------ | ---------------: | ---------------: | ---------------------------------: | ---------------: |
| Today                    | 50,179 (196,412) | 46,702 (200,108) |                   45,499 (184,846) | 38,715 (174,112) |
| This proposal, amended   | 47,156 (167,776) | 44,139 (158,447) |                   42,593 (156,200) | 36,034 (127,286) |

- `gl` alone makes `bake` and `show` 96 bytes larger, because `glsl` repeats the same text.
- **The four fields** save 459 bytes more on the flower picture and 498 on the other. `structs` and `vertexLayout` have readers outside: the surface document gives them to a host for its own buffers. More code that works today would throw.
- **The unread names** save 136 bytes and need a refusal inside each binding and input. **Short keys** save 72 bytes before a decoder. Both are left out.
- All further work on the descriptions can give at most 1,511 bytes. The WGSL is the largest part, and issue #3280 holds its names.

**Leaving the GLSL out of every production build** gives the same size and reads no file of the host. But a page that posts or copies the program works in `vite dev` and breaks in production. This proposal keeps that page whole.

Change 0183 rejected a manifest that names its GLSL by reference (its design 1D): JSON has no `import()`, and `packModule()` cannot write a second file. Each reader of a manifest as data keeps the whole form here.

### Observed with the prototype

Chromium 1243 on SwiftShader, 2026-12-28 UTC. The items marked (2) ran again, or for the first time, with the prototype of the amended design:

- The flower picture gave the same screenshots as today at three moments with a fixed clock, on WebGPU (2).
- A small draw and dispatch gave the same pixels and the same array as today, on WebGPU and WebGL2 (2).
- The same draw worked on WebGL2 through `reactive`, `readonly` and `shallowReactive` of Vue 3.5 and through `Object.create(program)` (2).
- On WebGL2, a `gl` of the host gave the host's pixels, as today: with `Object.create(program, { gl })`, a `Proxy` with its own `get`, `Object.defineProperty` and an assignment. The assigned one won also after the whole form had arrived (2).
- A frozen program drew on WebGL2. After another file imported the whole form, the frozen program gave its fields to `JSON.stringify`, a spread and `structuredClone` (2).
- The copy for `atomicFallback` followed the program, in a script with a made manifest and a device without the feature (2).
- The two conditions gave the expected form for twelve uses of the import, `#load`, `super.load`, a `createDevice` of the host and an external runtime among them. The script called the plugin's transform directly (2).
- A program that the host's own `load` kept threw on each read of the GLSL. After another file imported the whole form, the same object gave the same answers as today, except for the accessor (Costs) (2).
- The word `manifest` in a list of strings kept the fields. The word in a comment did not.
- `sizes({ programs: [program] })` got the whole form.
- 614 tests in 28 files of the runtime passed (2).

### Costs

- A page whose files all need the whole form grows by 344 bytes of Brotli (two shaders). A page that loads in one file and reads in another grows by 336 bytes (one shader). A page that imports only functions grows by 157 bytes, since the runtime grows.
- A table of programs, a helper that takes a program, and `load(given ?? program)` gain nothing. The ocean demo of the site has two loads of the last form.
- On WebGL2 a page makes one request more for each shader file. The scripts of the small page grew from 80,512 to 81,181 bytes of Brotli. The time was not measured. The runtime reads `gl` and catches the `TypeError`, so a debugger that pauses on caught exceptions stops there.
- `typeshade/runtime` grows by 215 gzip bytes as one file (121,954 to 122,169, ceiling 124,709) and by 72 in its initial split (61,799 to 61,871).

One difference gives no error. `gl` and `glsl` are accessors and not values, also after the whole form has arrived: `Object.getOwnPropertyDescriptor` and a console show it. `in`, `Object.keys` with its order, `for…in` and `===` answer as today.

## Owner's decisions

This proposal rests on these entries and reverses none:

- OD-21: the build finds out what the page needs, so the browser loads less.
- OD-3: the host learns no import, option or call.
- OD-13: a field that is not there is refused with its reason.
- OD-11 and OD-15: the WebGL2 tier keeps each program.
- OD-6: nothing is released.
- OD-14: the agent chooses the words of the `TypeError`, and a test holds them.
- OD-18: each bundle keeps its ceiling.

The owner's words of 2026-12-24 are in change 0220: "아뇨 편의성은 없애버리고싶지 않아요 트리셰이킹에서 빠지도록 유도하는건요? 빌드타임에" (English: "No, I do not want to lose the convenience. What about leading tree shaking to drop it, at build time?") and "빌드 산출물이 최소단위면 되는거 아닌가" (English: "Should the build output not simply be the smallest unit?"). On 2026-12-28 the owner answered "네" (English: "Yes") to this plan: defer the generated host code of 0220, and first write a proposal that makes this data smaller. The further condition, that nothing that worked stops working, came from the orchestrating session. This proposal does not meet it in the cases of "What throws".

### Question for the owner

1. **May a production build leave the GLSL out of a page whose files only load a program?**
   - Recommendation: yes. No host writes anything new, and the change can be undone in one pull request.
   - Gain: 3.0 KB of 50.2 KB on the flower picture, 2.6 KB of 46.7 KB on the other.
   - No gain: `vite dev`, a server build, a build without the plugin, Vite 8 with Rolldown, and the other builds under "When a file gets the load form".
   - Risk: code that works today throws, in a production build only, and `tsc` does not warn. The cases are a `load` that is not the device's and that reads or copies the program, a read of `Program.manifest.gl` or a copy of `Program.manifest` in another file, and the host's own `emit` that does so. How many hosts have such code is unknown.
   - Example of code that throws:

     ```ts
     // cache.ts
     export const cache = { load: (p) => localStorage.setItem("flower", JSON.stringify(p)) };
     // main.ts
     import program from "./flower.shade.ts";
     cache.load(program); // before: stores the manifest. after: TypeError, with the text above
     ```

     The host adds `const keep = ["manifest"];` to `main.ts`, or calls the method `save`.

   - Alternative, do nothing: nothing throws, and nothing is saved.
   - Alternative, the four fields: 3.5 KB in place of 3.0 KB on the flower picture. A read of `program.structs` or `program.vertexLayout` then throws in the same cases.

**Answer.** On 2026-12-28 (KST) the owner saw the sizes, the output before and after, the costs and the three choices, and answered "추천대로" (English: "As you recommend"). The GLSL leaves the page, and `structs` and `vertexLayout` stay.

**Amended after the answer.** The list of cases under "Risk" is shorter than the one the owner saw, because the second review removed risk. Three cases are gone: the host's own `createDevice`, an assignment to `program.gl`, and a program that the host froze. Two builds without a gain joined the list of "When a file gets the load form". Nothing else of the question changed.

## Why the compiler cannot do it

Not applicable: the proposal adds no author-facing name, rule, diagnostic code or form. The plugin does all the work. Rules 11.10 and 11.11 are edited, not added.

## What it touches

- Rule 11.10: the default export of a host import gets the load form, its conditions, its two fields and its refusal.
- Rule 11.11: "The manifest still holds its GLSL (`gl.draws`)" becomes true of the whole form only. The WebGL2 tier loads the GLSL of a load form before its first program.
- Surface §64, "The default export is the program" and "What ships", and surface §69, "It is plain JSON": the same.
- **Amendment of change 0220.** 0220 is accepted and says: "**The default export of a shader file stays the manifest that Rule 11.10 describes**, a plain JSON object with every field." This proposal changes that sentence: in a page whose files only load the program, the default export has no GLSL. The rest of that item of 0220 stands. Its link by the identity of the object works, since a page has one object for each program. The implementing pull request records the amendment in 0220.
- Exports: `HostFaceOptions` and `HostFace` of `typeshade/language-service` each get new optional fields: the name of the module that holds the load form, the name of the module that holds `gl`, and their texts. The host module writer builds those texts, as change 0195 did for the CPU form. No other export changes its shape: `Pack` changes only two doc comments, and the snapshot `src/__api__/surface.md` does not hold them.
- Implementation: `src/vite.ts` and `src/vite-parts.ts`, whose plugin already reads each module after the other plugins; `src/compiler/ts/host-module.ts`, `src/compiler/ts/host-module-gl.ts` and `src/compiler/ts/host-face/contracts.ts`; `src/runtime/gl/program.ts` and `src/runtime/gl-draw/render-programs.ts`; `src/runtime/runtime/device-features.ts`, which copies the manifest with a spread; `src/core/manifest-types.ts`, for the two doc comments; `src/runtime-internal.ts`; two new files in `src/core/`, one that the WebGL2 tier reads and one that the generated modules import.

### Draft impact estimate

- Compatibility: "What throws".
- Stages: one pull request, with the WebGL2 tier and the plugin in two commits.
- Duration and cost: unknown.
- Validation that the delivery needs:
  - a page for each use of the import, built by Vite, with the form that it gets, `import program, { name }` and `worker.postMessage({ programs: [program] })` among them;
  - one object for each program, whichever file runs first;
  - WebGL2 with a second module that loads and one that fails, through a `Proxy` and through `Object.create`;
  - WebGL2 with a `gl` of the host over the load form: `Object.create(program, { gl })`, a `Proxy` whose `get` returns its own `gl`, and `Object.defineProperty`;
  - `#load`, `super.load` and a `createDevice` that is not the runtime's: the whole form;
  - a frozen and a sealed program, before and after the whole form arrives;
  - a library build with `typeshade` external and a build with `inlineDynamicImports`: the whole form;
  - the refusal, with its text, for each case of "What throws", and the word that the text gives;
  - a program with `atomicFallback`, whose `Program.manifest` follows the program, and one with a console variant, in the load form;
  - a ceiling on the first load of a page with a shader import, beside `src/bundle-draw-lazy.test.ts`;
  - the render gate and the journeys.

Not checked: components of Vue and Svelte, a worker, a full library build, a real GPU, and the time that a page saves. The prototype is not in the repository and is no implementation: it finds the default export in the generated text with a pattern.

### Independent review record

Reviewer: a Claude agent that did not write this proposal. Date: 2026-12-28 UTC. It reviewed the first draft, which left out four fields. Verdict: accept after changes. The orchestrating session gave the findings to the author with a decision on each.

| #   | Finding                                                                                                                | Answer                                                                    |
| --- | ---------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------- |
| 1   | `structs` and `vertexLayout` have documented host readers. `gl` and `glsl` keep 86% of the gain.                       | Fixed. Only `gl` and `glsl` leave. The four fields are an alternative.    |
| 2   | A file that loads and a file that reads got two objects, so a lookup by the program gave `undefined` with no error.    | Fixed. A page has one object for each program.                            |
| 3   | `programs` counted in any object, so a post or an own function got the load form.                                      | Fixed. It counts only in the argument of `createDevice`.                  |
| 4   | The word of the error text does not work in a comment.                                                                 | Fixed. The text says where to write it and names the shader file. Tested. |
| 5   | WebGL2 did not find the GLSL through a `Proxy` or `Object.create`.                                                     | Fixed. The link is a property of the object. Tested on WebGL2.            |
| 6   | The builds with no gain were not all named.                                                                            | Fixed, in the text and in the question.                                   |
| 7   | Change 0220 says the default export stays whole, and the draft called that still true.                                 | Fixed. It is recorded as an amendment.                                    |
| 8   | The draft gave the owner a condition that the owner's words do not hold.                                               | Fixed. The words are quoted, and the condition has its source.            |
| 9   | The type still says `gl`, a reader was missing, the title was long, and the rules are edited, not added.               | Fixed.                                                                    |
| 10  | The question did not name each case that throws, an example, the gain, the builds without a gain and the alternatives. | Fixed.                                                                    |

### Second independent review record

Reviewer: a Claude agent that wrote neither the proposal nor the first review. Date: 2026-12-28 UTC. It reviewed the text after the first review and measured three rows again, within some tens of bytes of the first table: the flower picture 50,158 to 47,173, the flower shaders 45,573 to 42,504, `softmax` 38,781 to 35,964. Verdict: accept after changes. The orchestrating session gave the findings to the author with a decision on each.

| #   | Finding                                                                                                                    | Answer                                                                                                                                                                |
| --- | -------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1   | High. The WebGL2 tier looked for the link first, so a `gl` that the host put over the program was ignored with no error.   | Fixed. The tier reads `gl` itself, and the host's own wins. Tested on WebGL2.                                                                                         |
| 2   | High. `exports: []` would fail `scripts/changes.ts`, since the host module writer must return new module texts.            | Fixed. `HostFace` and `HostFaceOptions` are declared. The rules, the surface sections and the other lists were read again and stay.                                   |
| 3   | A library build with `typeshade` external keeps the whole form.                                                            | Fixed. It is in the list.                                                                                                                                             |
| 4   | `#load`, `super.load` and a `createDevice` that is not the runtime's counted.                                              | Fixed. They do not count, and the case of an own `createDevice` is gone.                                                                                              |
| 5   | A frozen program made a later import of the whole form fail, and an assignment threw. A `load` of a library was not named. | Fixed. The fields arrive in a place that the object does not hold. Two cases are gone, case 1 names a library, and the copy for `atomicFallback` follows the program. |
| 6   | The sample of the output did not show the place of each field.                                                             | Fixed.                                                                                                                                                                |
| 7   | A build with `inlineDynamicImports` still holds `gl`.                                                                      | Fixed. Measured: the load form makes that page larger, so the build keeps the whole form.                                                                             |
| 8   | The doc comments of `Pack.gl` and `Pack.glsl` did not say that a read can throw.                                           | Fixed, as a part of the delivery.                                                                                                                                     |
| 9   | The second review had no record.                                                                                           | This table.                                                                                                                                                           |

### Approval and plan record

The owner answered the question on 2026-12-28 (KST), as recorded under it. The merge of this proposal with `status: accepted` records the acceptance. The amendment after the second review removes risk and adds no case that throws, so the owner's answer covers it. The orchestrating session implements it in one pull request.

### Configuration and validation record

Implemented on `7ba41a03`, which holds the accepted text. The implementing commits are those that say `Change: 0223`. Measured on 2026-12-28 UTC with Bun 1.5.0, Vite 7.3.8 and Rollup 4.65.1.

First load, minified with esbuild, in Brotli bytes (raw bytes). Before is `7ba41a03`. It holds later parts of change 0220, so its sizes are below those of the tables above. After is `68b2e344`, which holds a later `main`, with the fixes that the reviews asked for.

| Page                                          |           Before |            After |
| --------------------------------------------- | ---------------: | ---------------: |
| Flower picture                                | 48,383 (190,979) | 45,432 (162,287) |
| `bake`, `show`                                | 44,364 (192,014) | 41,696 (150,294) |
| Flower shaders, no other host code            | 43,184 (176,885) | 40,186 (148,190) |
| `softmax`                                     | 36,350 (166,053) | 33,677 (119,166) |
| Only functions are imported                   | 57,792 (198,162) | 57,868 (198,324) |
| One file loads, another reads (one shader)    | 37,937 (139,232) | 38,253 (140,237) |
| Every file needs the whole form (two shaders) | 43,165 (176,931) | 43,553 (178,028) |

| Item of the validation                                         | Test                                                                                            |
| -------------------------------------------------------------- | ----------------------------------------------------------------------------------------------- |
| The form for each use of the import, `#load` and `super.load`  | `src/bundle-load-form.test.ts` on pages that Vite builds, `src/vite-load-form.test.ts` on texts |
| One object for each program, a frozen and a sealed one         | `src/bundle-load-form.test.ts`, `src/core/load-form.test.ts`                                    |
| WebGL2 with the second module, without it, and a host's `gl`   | `src/runtime/gl/program.test.ts`, `src/bundle-load-form.test.ts`                                |
| The builds with the whole form                                 | `src/bundle-load-form.test.ts`, `src/vite-build-kind.test.ts`, `src/vite-parts.test.ts`         |
| The text of the refusal, each case that throws, and the remedy | `src/bundle-load-form.test.ts`, `src/core/load-form.test.ts`                                    |
| `atomicFallback`, and a console variant                        | `src/runtime/runtime/device-features.test.ts`, `src/bundle-load-form.test.ts`                   |
| The ceiling of a first load                                    | `src/bundle-load-form.test.ts`: 111,000 bytes, minified; measured 109,777                       |

In Chromium 1243 on SwiftShader, a draw and a dispatch gave the same pixels and the same array as before, on WebGPU and on WebGL2. The flower picture gave the same three screenshots. A `Proxy`, `Object.create(program)`, a frozen program and a `gl` of the host gave the same pixels as before. A second module that failed once rejected `render()`, and the next call succeeded.

The journeys (44 journeys, 200 runs) and the render gate passed on SwiftShader, with the fixes, in a copy of the working tree. `bun run gate:boundary` passed under each ceiling. Twenty-eight wrong versions of the code each made a test fail, thirteen of them against the fixes.

Deviations from the text above, each open for the owner to see:

- These builds hold the whole form too, and the list above does not name them: a build by Rollup without Vite, whose output options the plugin cannot read in time; an output in the format `umd` or `iife`, which is one file; and a page whose `typeshade/runtime/internal` is another copy of the package.
- A file that imports the program through an alias that hides `.shade`, or with import attributes, gets the whole form.
- Found after acceptance, by a review: a walk through every field of `device.load(program)`, as with `for…in`, reaches `Program.manifest` and throws. It is part of case 2 of "What throws" now. The enumerability of `manifest` did not change.
- A worker in the format `iife`, Vite's default, holds the whole form too, since it is one file.
- The plan said two commits, for the WebGL2 tier and for the plugin. The delivery is one commit, `aa18e062`, and the fixes that the reviews asked for.
- The host file keeps its text. The build resolves its import of the shader file to the load form, so the order of evaluation, the lines and the columns stay. The first commit rewrote the import and moved it to the end of the file.
- An error of Rollup about a missing named import beside the program names the file with `?typeshade-load-names` after it.
- An assignment to `program.gl` of a sealed or frozen load form throws. On a sealed program it worked before.

## What it owes downstream

- `typeshade.github.io`: the pages that the front matter names. Its home page draws the two pictures with a host code of its own today, so it gains only if it loads them with `typeshade/runtime` again.
- The other repositories: no known duty. `typenn` imports no default export of a shader file. The others were not searched.
