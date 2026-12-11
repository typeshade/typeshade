---
id: '0183'
title: A WebGPU page loads no GLSL, and a build that never plans in the browser carries no fuse planner
status: accepted
rules:
  - '11.11'
  - '11.13'
surface:
  - 64
  - 71
exports:
  - TypeshadeViteOptions
  - HostExport
  - HostFace
  - HostFaceOptions
  - TypeshadeVitePlugin
exports-removed: []
codes: []
examples: []
names: []
downstream:
  - repo: typeshade.github.io
    what: The Vite plugin options page and the API reference of `TypeshadeViteOptions`, in English and in Korean. The ocean demo of typeshade/web (pull request #88) is the measured consumer; its bundle notes move to the new numbers. Not searched yet.
  - repo: vscode-typeshade
    what: The skill's text on the Vite plugin options and on `fuse`. Not searched yet. The editor shows nothing new under the recommended designs.
  - repo: radiance
    what: Not searched. It may import faces or the default manifest, and it may call `fuse`. The answer decides what it owes.
  - repo: typenn
    what: Not searched. Same questions as radiance.
  - repo: typecv
    what: Not searched. Same questions as radiance.
  - repo: typeaudio
    what: Not searched. Same questions as radiance.
---

**Document control**

| Field                         | Record                                                                                                                                                                                                                                                                                                                                                                                                      |
| ----------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Identity and status           | Change proposal `0183`, `status: accepted`. The front matter is the lifecycle authority.                                                                                                                                                                                                                                                                                                                    |
| Date and attribution          | Drafted 2026-12-11 UTC by a Claude agent for the orchestrating session. Revised the same day after an independent review (see "Independent review record"). The date records authorship. It is not an approval date. The facts in "What changes" (1) and (2) come from the site session (typeshade/web pull request #88) and from the independent review. The agent verified file and line facts on `main`. |
| Applicability / Effectivity   | The Vite plugin (`src/vite.ts`), the host face (`src/compiler/ts/host-face/`, `src/compiler/ts/host-module.ts`), the face contracts (`src/compiler/ts/host-face-contracts.ts`), the program runtime (`src/runtime/`, `src/core/host-kernel-gl.ts`), the fuse recorder and executor (`src/core/fuse-record.ts`, `src/core/fuse-plan.ts`). No release version is assigned (OD-6).                             |
| Review baseline               | `origin/main` at `7a59953d0eb7883d65c157d130957afbde4e2c0c`. The first draft stood on `d4ae417de01e20a6cb3b055059992886f76fdcf4` (pull request #2227). The review ran on `809cff68`.                                                                                                                                                                                                                        |
| Review and revision authority | Git records revisions. PR review and merge records establish decisions. This draft is pull request #2232. The need is compiler issue #2234. Proposal `0182` is in pull request #2230.                                                                                                                                                                                                                       |

## What changes

This proposal changes what a build puts in the page of a host. It adds no construct to a `"use typeshade"` file. It does not implement anything.

### The problem, with the numbers of two measurements

Two measurements exist. They differ, and this proposal does not reconcile them.

- **Site measurement** (site session, 2026-12-11, typeshade/web pull request #88; the agent did not repeat it). The main chunk of a WebGPU page is 618 KB (gzip 178.9 KB). It holds 9 GLSL literals (143 KB, `#version 300 es` 16 times) and 4 WGSL literals (87 KB). The chunk `fuse-plan.js` is 327.7 KB (gzip 106.7 KB).
- **Review measurement** (independent review, 2026-12-11, on `809cff68`). The reviewer built a small WebGPU host with `src/vite.ts` (Vite 7.3.7, minify). The host imports `journeys/_host-import` `draw.shade.ts`, calls `fillRamp` and `plasma`, and never fuses.
  - Main chunk: 395.31 KB (gzip 115.67 KB), eager. It holds 4 `#version 300 es` literals (about 2.2 KB). Two come from the host faces (`gl: { frag }` and `gl: { loops: [{ glsl }] }`). Two are runtime full-screen vertex shaders of about 150 B each.
  - `gl` chunk: 102.23 KB (gzip 29.21 KB), lazy.
  - `fuse-plan` chunk: 466.04 KB (gzip 129.08 KB), lazy (`import("./fuse-plan-….js")`). It is also emitted with `fuse: false`.
  - The manifest (the default export) is tree-shaken when a host imports only faces.

The facts below are verified in the files named, on `main` at `7a59953d`.

1. **Shader text in the face.** A host that calls faces never ships the manifest, so the GLSL that stays in the main chunk lives in the face exports.
   - `src/compiler/ts/host-face/kernel-gl.ts:21` calls `emitGlslModule` for each loop of a kernel function and stores the text in `loops[].glsl`. This is the first face literal.
   - `src/compiler/ts/host-face/stage-faces.ts:105` puts `entry.gl` (`frag`, `blocks`, `samplers`) of a fragment entry in the face. This is the second face literal.
   - `src/compiler/ts/host-module.ts:52` and the lines after it emit the generated module, which holds both literals.
   - `Pack.glsl` and `Pack.gl` (`src/core/manifest-types.ts:302` and `:329`) hold GLSL in the manifest. A host that imports the default manifest carries them. A host that imports faces only does not.
   - `TypeshadeViteOptions` (`src/vite.ts:49-79`) names `originNamespace`, `console`, `ir` and `fuse`. `HostFaceOptions` (`src/compiler/ts/host-face/contracts.ts:5-37`) names `fileName`, `origin`, `runtime`, `console`, `ir`, `fuse`, `readDocument` and `resolveImport`. Neither names a backend.
   - The runtime already loads its WebGL2 code lazily: `import('../gl.js')` at `src/runtime/device/runtimes.ts:49`, `src/runtime/runtime/gl-tier.ts:4` and `src/runtime/host/draw-runtimes.ts:84`. The GLSL text is not part of that lazy chunk.
   - Not checked: how typeshade/web's ocean demo imports its modules (faces or default manifest). The answer decides how much of the 143 KB the face change moves.
2. **The fuse executor.** A page that never calls `Device.fuse` or `fuse()` still emits the chunk `fuse-plan.js`. It holds the IR passes, the WGSL emitter and the reserved-word table. The chunk is lazy: a page that never fuses never downloads it.
   - `src/core/fuse-record.ts:47` is `const loadExecutor = () => (executor ??= import('./fuse-plan.js'))`. Every scope awaits it (`src/core/fuse-record.ts:550-552`), and `runPlan` (`src/core/fuse-plan.ts:408`) then runs the scope. No in-order path exists outside the executor.
   - `src/core/fuse-plan.ts:11` imports `fuse-entry`, and `fuse-entry` imports `emitModule` statically (`src/core/fuse-entry.ts:63`, called at `:823`).
   - `Device.fuse` (`src/runtime/device.ts:272-279`) and `fuse()` (`src/fuse.ts:105`) both call `runScope`. `runScope` gets only the body (`src/core/fuse-record.ts:570`).
   - The bundler cannot drop the chunk, because `Device.fuse` is a method of every device. Change 0085 chose this ("The heavy executor uses a cached import of a package-owned, static module path", `changes/0085-host-api-defaults.md:123`). It claims no removal of the bytes.
   - The plugin option `fuse?: boolean` only decides whether the face carries the facts of the kernel loops (`src/compiler/ts/host-face/kernel-fuse.ts`). `src/vite-origin.ts` (change 0122) does no fusion.
   - Without kernel facts the planner forms single-call groups only. A prebuilt face with facts (`typeshade/algorithms`) would lose fusion under a build that drops the planner. This costs speed only (Rule 11.13).
3. **The expectation of the owner.** The owner wrote on 2026-12-11, in the orchestrating session: "퓨즈 플렌에 enable false fn for if let 이런거 구워져서 들어가야하는데 그렇지 않은 문제도 같이 봐줘". In English: the fuse plan should be baked in with `enable`, `false`, `fn`, `for`, `if`, `let` and the like, and it is not. `docs/owner-decisions.md` holds no entry for this. The agent treats it as a stated expectation, the source of Question 1, not as an entry.

### What the proposal changes, in one sentence for each item

- **Item 1.** The face of a module keeps its GLSL in a generated file that the WebGL2 tier loads when it runs the module. A page on WebGPU loads none of it.
- **Item 2.** A build that plans no fusion in the browser carries no fuse planner and no WGSL emitter for fusion.

### Designs for item 1: where the GLSL goes

**1B. The face holds a loader for its GLSL (recommended).** A face is JavaScript, so it can carry a thunk and keep no text. For each shader module the plugin emits a second generated module (`<name>.gl.js`) that holds the face's GLSL: `loops[].glsl` of `kernel-gl.ts:21` and `entry.gl` of `stage-faces.ts:105`. The face carries `() => import('./<name>.gl.js')` in their place. The WebGL2 runtime awaits the thunk once, when it first runs the module. A bundler splits the module as it splits `import('../gl.js')` today.

- Gain: a page on WebGPU never fetches the face's GLSL. The page needs no option.
- The manifest stays as it is: one inline JSON object at schema 4. `Pack.glsl` and `Pack.gl` do not move. A host that imports the default manifest still carries them. This is a cost of keeping the manifest plain JSON (Rule 11.10, surface §69). It is recorded here, not removed.
- Cost: `HostExport` (`src/compiler/ts/host-face-contracts.ts`), `src/core/host-kernel-gl.ts` (it reads `loop.glsl` at `:20`, `:28` and `:34` as text, so each read becomes an await of the loader), `src/runtime/host/draw-runtimes.ts` and the generated module (`src/compiler/ts/host-module.ts`) change. A single-file build inlines the module and gains nothing. A page that ships offline ships one more chunk per module.
- The two runtime full-screen vertex shaders (about 150 B each) stay in the main chunk.
- The first WebGL2 run of a module awaits one chunk. The runtime already awaits `import('../gl.js')` on that path, so no call becomes asynchronous that was not. The implementation must check this.

**1A. The host names its backends.** A plugin option lists the backends the build supports. The face omits the GLSL when `'webgl2'` is not listed. Gain: a WebGPU-only build has no GLSL. Cost: a new option, and a host that lists one backend removes the other tier from its build. OD-11 and OD-15 make the WebGL2 tier part of TypeShade. With both backends listed, the GLSL stays. Not recommended; Question 3 asks for it.

**1C. Load-time emission from the IR.** The manifest carries the portable IR (`ir: true`), and the WebGL2 tier calls `repack` of `typeshade/emit`. It costs about three times the WGSL in gzip (the doc comment of `ir` in `src/vite.ts`) and ships the emitter (`typeshade/emit`, 129142 bytes in `scripts/bundle-ceiling.json`). It moves the weight to the page. Rejected.

**1D. The manifest holds the GLSL by reference.** The first draft recommended this (design 1B of the first draft, schema 5). It is rejected, for these reasons:

- It moves the wrong bytes. A host that calls faces never ships the manifest.
- A manifest with a reference is not one JSON object. Rule 11.10 says "one JSON object" and says that `ir`, emitted again, gives every other field byte for byte. Surface §69 says "plain JSON … unchanged", so a host that is not TypeShade can build from the JSON alone. A reference needs `import()`, and JSON has none.
- A bundler resolves only a literal `import()`. `scripts/bundle-boundary.ts` refuses a computed one.
- `packModule()`, `repack` and `compile()` cannot write a sibling file.
- `journeys/_console-variants/page.mjs:3` imports `program.json`, so a manifest with a reference breaks a journey that reads it as data.

### Designs for item 2: the fuse executor

The executor is needed at run time today for three jobs: to decide the groups of a scope (`src/core/fuse-group.ts`), to emit the fused WGSL (`src/core/fuse-entry.ts`), and to submit and settle the work. Rule 11.13 requires that a scope give the bits the same calls give run apart.

**2A. A build that plans no fusion in the browser carries no planner (recommended, stage 1).** The plugin can drop the planner with no option when the build has no scope, or when every scope is baked. This needs a view of the whole build. A single module does not give it. A build with a scope that plans in the browser keeps the planner.

- Gain: the deployed artefact is smaller, and so is its precache. The chunk is lazy, so a page that never fuses does not download it today. The gain is not page weight. The first draft said it was; that was wrong.
- What replaces the executor is not a second copy of Rule 11.13. A module that `runPlan` shares must hold the scratch phases, the pre-call checks, the resident state and the `FuseReport`. The in-order runner and the planner both use it. This is new structure in `src/core/`. The implementation sets its size.
- `fuse-plan.ts:11` imports `fuse-entry`, which imports `emitModule` statically. The module that `runPlan` shares must not.
- How `scripts/bundle-boundary.ts` measures `typeshade/runtime` `split.*` when the executor is replaced is open. The implementation settles it (OD-18).
- Limit: it bakes nothing.

**2B. Bake the plan at build time (stage 2; the owner answered Questions 1, 2 and 4 on 2026-12-11).** The plugin runs the planner and the WGSL emitter at build time and writes the groups and the fused WGSL as a generated module. A small runner replays the plan.

- **The tie is open.** `runScope` (`src/core/fuse-record.ts:570`) gets only a body. Nothing ties a baked plan to the scope that runs. Two ways exist. In the first, the plugin rewrites each call site of `fuse(body)` and `device.fuse(body)` in host files. In the second, `Device.fuse` and `fuse()` take a new argument. Neither is in "What it touches" or "exports" of the first draft. Both change what a host writes or reads, so OD-14 holds each for the owner. The owner chose the first on 2026-12-11 (Question 2, option (a)): the plugin rewrites the call site, and the host source does not change.
- **The recogniser does not exist.** `src/vite.ts:174-186` only checks for the directive. The first draft named a "parser it has" and `typeshade-shader` imports. Neither exists. The recogniser is new code that reads host TypeScript.
- **The runner checks more facts** than the first draft named (`src/core/fuse-group.ts:68-81`, `src/core/fuse-plan.ts:195-225`):
  - the kind and the layout of each buffer, the tier and the fp64 flavor;
  - the identity of each array argument (two arguments that alias one array);
  - the range of each call, and the tier of each call;
  - `maxStorageBuffersPerShaderStage` of the device;
  - a held length (`{ array, length, offset? }`);
  - the workgroup size.

  When a fact differs, the runner runs the calls in order. The report says so. Rule 11.13 gives the same bits.

- **A scope the build cannot recognise.** The first draft refused it under `'baked'`. Rule 11.13 and OD-13 read against that: a scope with a loop has one meaning, and refusing it drops a form that TypeScript accepts (OD-12). The alternative is to run the scope in order and give a build note. The build note tells the author why and names the form that bakes. This is the recommendation. Question 4 asks.
- **Divergence check.** A baked plan must not drift from the runtime planner. The implementation adds a differential test: the baked groups and the baked WGSL equal those of the runtime planner byte for byte, under the same facts. It adds a bits check of both paths, against the calls run apart.
- Cost: the largest of the designs. The share of downstream scopes that the recogniser reaches is unknown. The implementation measures it before stage 2 starts.

**2C. Split the executor into smaller chunks.** This is a bundling change. The emitter still ships and still runs in the browser, so the expectation in fact 3 is not met. Rejected as the root fix. It stays open as a cheaper step if 2B turns out too large.

### Recommendation

1. Item 1: design 1B. It rests on OD-3 (the compiler's work is not pushed onto the author), OD-9 (the emitted form need not look like the source), OD-11 and OD-15 (the WebGL2 tier stays whole and loads its GLSL when it runs). It adds no host option and changes no manifest schema.
2. Item 2: design 2A as stage 1, then design 2B as stage 2, with the tie of Question 2 (a) and the in-order run with a build note of Question 4. The owner answered both on 2026-12-11. 2B rests on OD-9, OD-13, OD-19 and Rule 11.13.
3. No design reverses an entry. OD-6 lets an internal type change go with no warning release. OD-18 governs the bundle budgets below.

## Why

The compiler owns performance (`docs/compiler-owns-performance.md`), and a page should carry what the page runs. A WebGPU page carries GLSL it never reads. The two measurements above differ in size, and both show GLSL in the main chunk. A build that never plans in the browser carries a planner. The gain of item 2 is the size of the deployed artefact and its precache. It is not page weight, since the chunk is lazy.

The repository's rule for a downstream need (`changes/README.md`, A need from a downstream repository) asks for compiler work first. The issue is #2234. Steps 1 and 2 of that procedure are open: the site session wrote no workaround that it kept, and the measurements are not repeated on named devices. The issue records this.

Assumptions that the implementation must check:

- A bundler splits `import()` of a generated module that the plugin emits, in Vite and in Rollup, as it splits `import('../gl.js')`.
- The WebGL2 runtime can await the loader before its first program run with no change to the contract of a call.
- Not checked: whether typeshade/web's ocean demo imports faces or the default manifest.

## Owner's decisions

This proposal rests on these entries of `docs/owner-decisions.md`. It reverses none.

- OD-3: the compiler does the work, and the author learns nothing. Item 1 adds no name and no option. Item 2 (2A) needs no option: the plugin drops the planner when the build has no scope, or when every scope bakes. The answers to Questions 3 and 4 add no option value: a scope that the build cannot bake runs in order with a build note.
- OD-6: nothing is released. A change of an internal type owes no warning release.
- OD-9: the emitted form need not look like the source. The GLSL moves to another file.
- OD-10: a form the compiler does not bake yet is "not supported yet".
- OD-11 and OD-15: the WebGL2 tier stays whole. Design 1A, which removes a tier from a build, is not recommended.
- OD-12 and OD-13: a form with one meaning is read. A scope with a loop has one meaning, so it runs in order with a build note. It is not refused (see 2B, Question 4).
- OD-14: a new name that a host writes stays with the owner. See Questions. Under the answer to Question 2, a host writes no new name.
- OD-19 (pull request #2236): fused WGSL is baked at build time, and a page does not plan its fusion in the browser. Question 1 asked for this entry.
- OD-18: the bundle budgets of this milestone follow it. See "What it touches".

## Questions for the owner

Each item below asked for a decision. The recommendation came first. Question 2 depends on Question 1. Question 4 depends on Question 2. The owner answered all four on 2026-12-11, in the orchestrating session, with "네" to the recommendations.

1. **Record the owner's expectation as an entry.** Recommended. Action: the owner states in the conversation whether "the fused WGSL is baked at build time and never planned in the browser" is a decision about what TypeShade is. If it is, an agent records it in a pull request that changes `docs/owner-decisions.md` only (`CLAUDE.md`, The owner's decisions). Source of the expectation: the owner wrote on 2026-12-11, in the orchestrating session, "퓨즈 플렌에 enable false fn for if let 이런거 구워져서 들어가야하는데 그렇지 않은 문제도 같이 봐줘". Reason: no entry holds it, and a later agent reads change 0085 ("a cached import of a package-owned, static module path") against it. Risk: an entry that binds the design to baking, which no recogniser can yet meet for every scope. It can be undone only by the owner. If the owner says no, design 2A alone is enough, and 2B is dropped.

   **Answered (2026-12-11): yes.** The entry is OD-19, recorded in pull request #2236.

2. **Choose how a baked plan is tied to the scope that runs.** Depends on Question 1. Options: (a) the plugin rewrites call sites of `fuse(body)` in host files; (b) `Device.fuse` and `fuse()` take a new argument; (c) neither, and 2B is not built. Recommended: (c) until Question 1 is answered yes, then (a), since it adds nothing that a host writes. Risk of (a): a rewrite of host TypeScript, which the plugin does not read today. Risk of (b): a new argument that a host writes (OD-14). Each can be undone before the first release (OD-6). Before and after for (b):

   Before:

   ```ts
   await device.fuse((scope) => {
     fillRamp(buf, 1);
     plasma(buf, buf2);
   });
   ```

   After:

   ```ts
   await device.fuse(body, plan);
   ```

   Under (a) the host source does not change.

   **Answered (2026-12-11): (a).** The plugin rewrites the call sites of `fuse(body)` and `device.fuse(body)` in host files.

3. **Do not add a `targets` option now.** Recommended. Action: ship design 1B with no option. Reason: OD-3 and OD-11. A host that supports both tiers needs no word. Risk: a WebGPU-only host still ships the GLSL chunk as a file that no page loads. This can be undone later with a proposal. If the owner wants the option, the form is `typeshade({ targets: ['webgpu'] })`, which is design 1A and removes the WebGL2 tier from that build (OD-11, OD-15). The reviewer agrees with this recommendation.

   **Answered (2026-12-11): no `targets` option now.** Design 1B ships with no option.

4. **A scope that the build cannot bake: run in order with a build note, or refuse.** Depends on Question 2. Recommended: run it in order and give a build note. Reason: OD-12 and OD-13. A scope with a loop has one meaning, and Rule 11.13 gives the same bits. Risk: a page that was meant to be baked plans in the browser or runs unfused, and the author learns it from a note and not from a failure. The alternative is a refusal at build time with the form that works. It goes against OD-13 for a form that has one meaning. The first recognised form is: a body of straight-line calls of imported kernel functions on named values and `scope.scratch()` results. The refusal or note text is the agent's to choose (OD-14, change 3).

   Where a build-wide value is needed (only if Question 1 becomes an entry), it belongs in `TypeshadeViteOptions`, not in `HostFaceOptions`. `HostFaceOptions` describes one shader file. Baking is a property of the whole build. The first draft's `fuse: boolean | 'baked'` is withdrawn.

   **Answered (2026-12-11): run in order with a build note.** A scope that the build cannot bake is not refused. No build-wide value is added.

## Why the compiler cannot do it

Item 1 adds no author-facing name, rule, code or surface form. The compiler decides where the GLSL lives.

Item 2 under 2A adds none either: the plugin drops the planner when the build has no scope that plans in the browser. Under 2B, the compiler can bake a scope it recognises. What it cannot decide from the sources alone is how the baked plan reaches the scope that runs. That is Question 2. The need is compiler issue #2234.

## What it touches

- Rule 11.10 is checked and not changed. The manifest stays one inline JSON object at schema 4, with its `ir` clause. The first draft changed it; design 1D is rejected.
- Rule 11.11: the WebGL2 tier loads the GLSL module before it builds a program. The sentence that names where the pass programs come from (`gl.computes`) is read again.
- Rule 11.13: a scope that runs in order, or a baked scope, gives the bits of the calls run apart. The text gains what 2A and 2B declare.
- Surface §64 (calling a module from host code) and §71 (a chain of kernel calls in one dispatch). Surface §69 is read again: its sentence "plain JSON … unchanged" holds, since the manifest does not change.
- Exports: `TypeshadeViteOptions` (only if a build-wide value is added, see Question 4) and `HostExport` (the face's loader). Each is baked in `src/__api__/surface.md` (`bun run bake:api-surface`).
- Face types and the generated module: `src/compiler/ts/host-module.ts`, `src/compiler/ts/host-face-contracts.ts`, `src/compiler/ts/host-face/kernel-gl.ts`, `src/compiler/ts/host-face/stage-faces.ts`, `src/core/host-kernel-gl.ts`, `src/runtime/host/draw-runtimes.ts`.
- The call path of `Device.fuse` and `fuse()` (`src/runtime/device.ts`, `src/fuse.ts`, `src/core/fuse-record.ts`), and the module that `runPlan` shares.
- `vite dev`: `optimizeDeps` includes `typeshade/fuse` (`src/vite.ts:152-153`). A build that drops the planner must still serve dev. The cache key at `src/vite.ts:164` (`JSON.stringify([records(), options.ir === true, options.fuse, namespace, root])`) gains each new value that changes the output.
- `journeys/_console-variants/page.mjs:3` imports `program.json` and must still run.
- Bundle budgets (OD-18): `typeshade/runtime` rises by the shared module, the in-order runner and the GLSL loader. `scripts/bundle-boundary.ts` measures `typeshade/runtime` `split.*`; the implementation says how it measures them when the executor is replaced. The implementation measures each number, sets each budget to the measured number and gives the bytes in `CHANGELOG.md`. No budget is estimated here.
- Codes: none declared. A build note needs a plugin message. The implementation decides which, and amends this front matter first if a diagnostic code is added.
- Tests of both halves (`CLAUDE.md`, A test reads both halves): item 1 changes no program an author writes, so the language service half is unchanged. The tests assert that a face holds no inline GLSL, that the WebGL2 tier runs the same program through the lazy module, and that a WebGPU run never imports it. Item 2 adds a test for each path and the divergence check named in 2B.
- The compile gate and the user journeys (`AGENTS.md`, tests): the packed tarball must run on WebGPU and on WebGL2 with the lazy module. The journeys must show that a build that plans nothing in the browser ships no `fuse-plan` chunk.
- Docs: `docs/use-typeshade-surface.md` §64 and §71, `docs/language-design.md` Rules 11.11 and 11.13, change 0085's text (the executor loading) and `reqs/` after `bun run reqs:sync`.
- The site (typeshade/web and the repository `typeshade.github.io`): the plugin options page, the API reference and the bundle notes of the ocean demo.

### Draft impact estimate

- Known: the files named above.
- Known: no manifest schema changes under the recommended designs.
- Unknown: the bytes of the shared module, the in-order runner and the GLSL loader; the share of the downstream scopes that a recogniser reaches; the time of the work. No duration or cost is estimated. The basis for an estimate does not exist until the measurements above run.
- Decisions settled before acceptance: Questions 1 to 4, answered on 2026-12-11.
- Dependencies: none new.

### Independent review record

One independent review ran. Reviewer: an Opus agent. Date: 2026-12-11. Revision reviewed: `809cff68`. The reviewer built a host and measured it (see "The problem"). The author of this revision answered each finding. A finding marked fixed changed the text above. The owner sees every finding that is not fixed.

| #   | Finding                                                                                                                           | Disposition                                                                                                                                                                               |
| --- | --------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| B1  | 1B moves `Pack.glsl` and `Pack.gl`, which a host that calls faces never ships. The eager GLSL is in the face exports.             | Fixed. Design 1B now moves the face literals (`kernel-gl.ts:21`, `stage-faces.ts:105`) behind a loader. The ocean demo's import style is not checked.                                     |
| B2  | A manifest by reference is not one JSON object (Rule 11.10, surface §69), and no tool can write or resolve it.                    | Fixed. Design 1D records the rejection. The manifest stays inline at schema 4.                                                                                                            |
| B3  | 2B cannot tie a baked plan to the scope that runs; the recogniser does not exist.                                                 | Fixed in the text. The tie is now open (Question 2), the false claim about a parser is removed. 2B is not a recommended design until Question 1.                                          |
| S1  | `fuse-plan.js` is lazy, so the gain of 2A is artefact size and precache, not page weight.                                         | Fixed. "Why" and 2A say so.                                                                                                                                                               |
| S2  | No in-order path exists outside the executor. A 2A runner needs a module that `runPlan` shares. Prebuilt faces lose fusion.       | Fixed. 2A names the shared module and the loss of fusion for faces without facts.                                                                                                         |
| S3  | The baked runner must check more facts.                                                                                           | Fixed. 2B lists them.                                                                                                                                                                     |
| S4  | A divergence check is missing.                                                                                                    | Fixed. 2B names the differential test and the bits check.                                                                                                                                 |
| S5  | OD-13 is cited the wrong way for a refusal of a scope with a loop.                                                                | Fixed. Question 4 recommends run in order with a build note, and keeps the refusal as the alternative.                                                                                    |
| S6  | The plugin can drop the planner with no option. An option value is needed only if Question 4 of the first draft becomes an entry. | Fixed. 2A needs no option. Question 4 names where a value would go.                                                                                                                       |
| S7  | "What it touches" is missing items.                                                                                               | Fixed. The list now names face types, the generated module, the call path, dev, the cache key, the journey and the budget measure. Rule 11.10 and §69 are named as checked and unchanged. |
| S8  | Downstream: add radiance, typenn, typecv, typeaudio.                                                                              | Fixed in the front matter and below, each "not searched".                                                                                                                                 |
| S9  | `'baked'` does not belong in `HostFaceOptions`.                                                                                   | Fixed. Withdrawn. A build-wide value would go in `TypeshadeViteOptions`.                                                                                                                  |
| S10 | The downstream-need procedure has open steps.                                                                                     | Partly fixed. Issue #2234 is open. The workaround and the repeated measurement stay open and are recorded in the issue.                                                                   |
| N1  | Line numbers and quote.                                                                                                           | Fixed.                                                                                                                                                                                    |
| Q   | Order of questions; the owner's quote; keep the `targets` question.                                                               | Fixed. The owner's expectation is Question 1 and carries the quote. The `targets` question is Question 3, and the reviewer agrees.                                                        |

### Approval and plan record

- Decision: accepted. The owner answered Questions 1 to 4 on 2026-12-11 with "네" to the recommendations: Q1 yes (OD-19, pull request #2236), Q2 (a), Q3 no `targets` option, Q4 run in order with a build note.
- Approved revision: the revision of pull request #2232 that carries this record. The merge reference is the merge commit of #2232.
- Approved scope: item 1 design 1B; item 2 design 2A (stage 1), then design 2B with the call-site rewrite (stage 2).
- Responsibility: the orchestrating session splits the work and merges it (OD-17). Each stage is its own pull request.
- Milestones: stage 1 (1B and 2A) first. Stage 2 starts after the share of downstream scopes that the recogniser reaches is measured (2B, Cost).

### Amendment 1 (stage 1 delivery, 2026-12-11)

The agent that implements stage 1 found that its realisation of designs 1B and 2A changes three exports that the front matter did not name. Each is a type of the compiler or the plugin. None is a name an author of a `"use typeshade"` file writes. The agent widens the front matter before the implementing commit that changes them (`CLAUDE.md`, Change control). The orchestrating session decides whether to accept it (OD-17).

| Export                | Change                                                                                                                                       | Reason                                                                                                                                                                                       |
| --------------------- | -------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `HostFaceOptions`     | New optional `glModule`: the specifier the generated module imports its GLSL from. Absent, the GLSL stays in the generated module as before. | Design 1B. The plugin and the bake of the common modules name the second module. `tshc run` and the tools that run a generated module with no bundler leave it absent and change in nothing. |
| `HostFace`            | New optional `gl`: the JavaScript of that second module.                                                                                     | Design 1B. A caller that names `glModule` writes the file.                                                                                                                                   |
| `TypeshadeVitePlugin` | New `generateBundle` hook.                                                                                                                   | Design 2A. Only a hook of the bundle sees the whole build, so only it can drop the planner chunk when no module outside the package mentions `fuse`.                                         |

`HostExport` is not changed: the plugin and `moduleText` replace the GLSL of a face when they write the module, so the compile-time type of a face keeps a string. `TypeshadeViteOptions` is not changed: 2A needs no option.

### Stage 1 delivery record (2026-12-11)

Pull request #2237 delivers designs 1B and 2A. Each difference from the approved text is below, with its disposition.

| #   | Difference                                                                                                                                                                                                          | Disposition                                                                                           |
| --- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------- |
| D1  | The GLSL module is the shader file with the query `typeshade-gl`, resolved and loaded by the plugin, and not a `<name>.gl.js` file. The baked faces use `face.gl.ts`.                                               | Open. The proposal named `<name>.gl.js`.                                                              |
| D2  | `HostExport` is unchanged. `moduleText` replaces the GLSL of a face when it writes the module.                                                                                                                      | Closed by Amendment 1.                                                                                |
| D3  | A compute entry keeps its GLSL (`gl.vertex`) in the face. Its readers are synchronous (`host-overrides.ts`, `entry-manifest.ts`), so a WebGPU page with a compute entry still loads that GLSL.                      | Open. Stage 1 names kernel loops and fragment entries only. Moving compute GLSL needs its own change. |
| D4  | The plugin rewrites the package's own `fuse-executors.ts` in `vite build` so that both executor imports stay reachable. The condition is `Date.now() < 0`, which no page can set.                                   | Open. A source with both imports costs 204 bytes in the eager runtime chunk and passes its allowance. |
| D5  | 2A reads "no fuse scope" as: no module outside the package mentions the word `fuse`. A library build whose consumer calls `device.fuse` outside the build, an inline `<script>` and `device['fu'+'se']` are missed. | Accepted cost of 2A. A miss costs fusion only, since the in-order executor gives the same bits.       |
| D6  | A kernel call whose GLSL module fails to load runs on the next tier. A draw rejects with the load error, since the canvas has chosen its painter.                                                                   | Open. Both are tested.                                                                                |
| D7  | The journey checks cover the build shape (no `fuse-plan` chunk, the in-order chunk, the GLSL in its own chunk). No journey runs a WebGL2 browser through the lazy module. Unit tests cover that run.                | Open.                                                                                                 |
| D8  | Rule 11.20 and surface §72 list the baked files and omit `face.gl.ts`.                                                                                                                                              | Open. Neither is declared by this proposal.                                                           |

### Configuration and validation record

This record does not yet apply. Delivery will require the accepted revision, the implementing commits and pull requests, the measured size of each bundle before and after, and the checks that ran with their result. Functional validation (tests, compile gate, user journeys) and document validation (`bun run docs:impact`, `bun run docs:refs`, `bun scripts/changes.ts`, `bun run reqs:sync`) stay separate.

## What it owes downstream

- `typeshade.github.io` (the site, and typeshade/web for the ocean demo): the Vite plugin options page and the API reference of `TypeshadeViteOptions`, in English and in Korean, and the bundle notes of the demo. Expected, not searched. Responsibility is unassigned.
- `vscode-typeshade`: the skill's text on the plugin options and on `fuse`. The editor shows nothing new. Not searched. Responsibility is unassigned.
- `radiance`, `typenn`, `typecv`, `typeaudio`: not searched. Each may import faces or the default manifest, and may call `fuse`. Responsibility is unassigned.
- After the compiler implements the proposal, each downstream pin records `0183` in its `compiler-changes.md` (`scripts/downstream-impact.ts`). That work stays pending.
