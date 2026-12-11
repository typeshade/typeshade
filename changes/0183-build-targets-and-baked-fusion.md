---
id: '0183'
title: A build carries the GLSL only a WebGL2 page loads, and carries no fuse planner when it bakes its fusion or uses none
status: draft
rules:
  - '11.10'
  - '11.11'
  - '11.13'
surface:
  - 64
  - 69
  - 71
exports:
  - TypeshadeViteOptions
  - HostFaceOptions
  - Pack
  - PackGlCompute
exports-removed: []
codes: []
examples: []
names: []
downstream:
  - repo: typeshade.github.io
    what: The Vite plugin options page and the API reference of `TypeshadeViteOptions` and `HostFaceOptions`, in English and in Korean. The ocean demo of typeshade/web (pull request #88) is the measured consumer; its bundle notes move to the new numbers. Not searched yet.
  - repo: vscode-typeshade
    what: The skill's text on the Vite plugin options and on `fuse`. Not searched yet. The editor shows nothing new under the recommended designs.
---

**Document control**

| Field                         | Record                                                                                                                                                                                                                                                                                                                                                         |
| ----------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Identity and status           | Change proposal `0183`, `status: draft`. The front matter is the lifecycle authority.                                                                                                                                                                                                                                                                          |
| Date and attribution          | Drafted 2026-12-11 UTC by a Claude agent for the orchestrating session. The date records authorship. It is not an approval date. The facts in "What changes" (1) and (2) come from the site session that builds the ocean demo (typeshade/web pull request #88). The agent verified the file and line facts on `main`; it did not re-measure the bundle sizes. |
| Applicability / Effectivity   | The Vite plugin (`src/vite.ts`), the host face (`src/compiler/ts/host-face/`), the manifest (`src/core/manifest-types.ts`), the program runtime (`src/runtime/`), the fuse recorder and executor (`src/core/fuse-record.ts`, `src/core/fuse-plan.ts`). No release version is assigned (OD-6).                                                                  |
| Review baseline               | `origin/main` at `d4ae417de01e20a6cb3b055059992886f76fdcf4` (merge of pull request #2227).                                                                                                                                                                                                                                                                     |
| Review and revision authority | Git records revisions. PR review and merge records establish decisions. The pull request of this draft is assigned when it opens. Proposal `0182` is in pull request #2230; this draft takes `0183` so the two do not collide.                                                                                                                                 |

## What changes

This proposal changes what a build puts in the page of a host. It adds no construct to a `"use typeshade"` file. It does not implement anything.

### The problem, with the numbers the site session measured

The site session measured these on 2026-12-11, with the compiler's Vite plugin (typeshade/web pull request #88). The agent did not repeat the measurement. The agent did read each file and line named here on `main` at `d4ae417`.

1. **Shader text.** The main chunk of a WebGPU page is 618 KB (gzip 178.9 KB). It holds 9 GLSL literals (143 KB, `#version 300 es` 16 times) and 4 WGSL literals (87 KB). A page that runs on WebGPU never reads the GLSL.
   - `src/compiler/ts/host-face/kernel-gl.ts:19-26` calls `emitGlslModule` for each loop of a kernel function and stores the text in `loops[].glsl`. Verified.
   - `src/compiler/ts/host-face/stage-faces.ts:82-85` (`glslSpelled`) and `:87-112` (`fragmentFace`) put the GLSL spelling and the draw program into the face. Verified.
   - `Pack.glsl` and `Pack.gl` (`src/core/manifest-types.ts:319` and `:346`) hold the GLSL in the manifest, which is the default export of the module. Verified.
   - `TypeshadeViteOptions` (`src/vite.ts:55-78`) names `originNamespace`, `console`, `ir` and `fuse`. `HostFaceOptions` (`src/compiler/ts/host-face/contracts.ts:7-36`) names `fileName`, `origin`, `runtime`, `console`, `ir`, `fuse`, `readDocument` and `resolveImport`. Neither names a backend. Verified. A build cannot leave GLSL out, load it per backend, or write shader text as a separate asset.
   - The runtime already loads its WebGL2 code lazily: `import('../gl.js')` in `src/runtime/device/runtimes.ts:49`, `src/runtime/runtime/gl-tier.ts:4` and `src/runtime/host/draw-runtimes.ts:84`. The GLSL text is not part of that lazy chunk. It lives in the manifest.
2. **The fuse executor.** A page that never calls `Device.fuse` or `fuse()` still emits the chunk `fuse-plan.js` (327.7 KB, gzip 106.7 KB). It holds the IR passes, the WGSL emitter and the reserved-word table.
   - `src/core/fuse-record.ts:47` is `const loadExecutor = () => (executor ??= import('./fuse-plan.js'))`. `:550-552` call it, inside the code that runs a fuse scope after its body has run. Verified.
   - The agent could not confirm the cited `src/runtime/device.ts:505-506`. Those lines build a `DeviceImpl`. `Device.fuse` is at `src/runtime/device.ts:272-279`, and it calls `runScope` from `src/core/fuse-record.ts`. This is a deviation of the report from `main`; it changes nothing in the facts.
   - `fuse()` of `src/fuse.ts:105` calls `runScope` too. Verified.
   - The executor emits the fused WGSL when the plan runs: `src/core/fuse-entry.ts:823` calls `emitModule` of `src/core/backends/wgsl.ts`. The group decision (`src/core/fuse-group.ts`) also runs then. Verified.
   - The bundler cannot drop the chunk, because `Device.fuse` is a method of every device and keeps the import reachable. Change 0085 chose this on purpose ("Neither call requires `import 'typeshade/fuse'`", "Bundlers may emit it as a local chunk"). Its text claims no removal of the bytes.
   - `src/vite-origin.ts` (change 0122) is build-time code for the identity of a fusion record. It does no fusion. The plugin option `fuse?: boolean` (`src/vite.ts:78`) only decides whether the face carries the facts of the kernel loops (`src/compiler/ts/host-face/kernel-fuse.ts`). Verified.
3. **The expectation of the owner.** The site session wrote that the owner expects the fused WGSL to be baked at build time and never planned in the browser. `docs/owner-decisions.md` holds no entry for this. The agent therefore treats it as a stated expectation, not as an entry. Question 4 asks the owner to record it.

### What the proposal changes, in one sentence for each item

- **Item 1.** The compiler writes the GLSL of a module into a file of its own, which the WebGL2 tier loads when it runs the module. A page on WebGPU loads none of it.
- **Item 2.** A build can declare that its fusion is baked, or that it uses none. In both cases the build carries no fuse planner and no WGSL emitter for fusion.

### Designs for item 1: where the GLSL goes

**1A. The host names its backends.** A plugin option lists the backends the build supports. The host face omits the GLSL, and the `gl` tables, when `'webgl2'` is not in the list. With both backends the GLSL stays in the manifest as today.

- Gain: a WebGPU-only build has no GLSL, and the compiler does not emit it.
- Cost: a host writes a new option. A host that lists one backend removes the other tier from its build. OD-11 and OD-15 make the WebGL2 tier part of TypeShade, so the option is a host choice, not a language choice. With both backends listed, the page still carries the GLSL, so the 143 KB do not move.
- It does not meet the stated need alone: the ocean demo supports both tiers.

**1B. The compiler writes the GLSL as a sibling module and loads it lazily (recommended).** For each shader module the plugin emits a second generated module that holds the `glsl` text, the draw programs and the compute pass programs (`Pack.glsl`, `Pack.gl`). The manifest keeps the metadata of the WebGL2 tier (names, layouts, bindings) and a reference to that module. The WebGL2 runtime loads it with one `import()` when it first runs the module. A bundler splits it as it splits `import('../gl.js')` today.

- Gain: a page on WebGPU never fetches the GLSL. The page needs no option, and a host that supports both tiers gets the saving with no change.
- Cost: the manifest schema changes (Rule 11.10, `schema` 4 to 5, since a reader of schema 4 would look for the text inline). OD-6 says nothing is released, so the change owes no warning release (Rule 13.10). A page that ships offline ships one more chunk per module, as change 0085 says of the executor. A single-file build inlines the module and gains nothing.
- The first WebGL2 run of a module awaits one chunk. The runtime already awaits `import('../gl.js')` on that path, so no call becomes asynchronous that was not.

**1C. Load-time emission from the IR.** The manifest carries the portable IR (`ir: true`), and the WebGL2 tier calls `repack` of `typeshade/emit` to emit GLSL. This route exists. It costs about three times the WGSL in gzip (the doc comment of `ir` in `src/vite.ts`), and it ships the emitter (`typeshade/emit`, 129142 bytes in `scripts/bundle-ceiling.json`). It moves the weight to the page. Rejected.

### Designs for item 2: the fuse executor

The executor is needed at run time today for three jobs: to decide the groups of a scope (`src/core/fuse-group.ts`), to emit the fused WGSL (`src/core/fuse-entry.ts`), and to submit and settle the work. Rule 11.13 requires that a scope give the bits the same calls give run apart. The groups depend on the buffers that a call receives. Rule 11.13 reads: "It records each kernel call whose written arrays are all `Buffer`s of scalars". The agent found no way, from the code read, to decide that for every scope at build time.

**2A. Make the executor unreachable in a build that uses no fusion.** The plugin, which owns the build of the program's modules, declares that the build runs no fuse scope with planning. The compiler's side (the plugin's `resolveId` for the executor, or a build constant that the runtime reads) replaces the executor with a small in-order runner. A scope then runs its calls in order, which is what `fuse: false` documents today ("scopes still run in order").

- Gain: a page that never fuses drops the 327.7 KB chunk.
- Cost: no fusion in that build. The in-order runner is new code in `typeshade/runtime`. Its size is unknown. Whether today's in-order path already lives outside `fuse-plan.js` is not established; the agent did not find it.
- Honest limit: it bakes nothing.

**2B. Bake the plan at build time, and run it with a small runner (recommended).** The plugin reads the host files that call `fuse(body)` or `device.fuse(body)`. For each scope whose body is a straight-line sequence of calls of kernel functions of `*.shade.ts` modules, the plugin runs the planner and the WGSL emitter at build time. It writes the groups and the fused WGSL as a generated module. At run time a small runner replays the baked plan. The runner holds no IR pass, no WGSL emitter and no reserved-word table.

- The runner checks the facts the plan assumed: the kind and the layout of each buffer, the tier, and the fp64 flavor. When a fact differs (for example the buffer is not a `Buffer` of scalars, or the device runs the CPU tier), the runner runs the calls in order. Rule 11.13 gives the same bits either way, so the check costs speed only. The report of the scope says it ran unfused, as Rule 11.13's report groups say today.
- A scope the build cannot recognise is refused at build time with its reason and the form that works, in a build that declares baked fusion. It is not dropped with no word (OD-13). The refusal is "not supported yet", never "impossible" (OD-9, OD-10).
- Built on 2A: the in-order runner of 2A is the fallback of the baked runner. Stage 1 of the implementation is therefore 2A, and stage 2 is the bake.
- Cost: the largest of the designs. The recogniser reads host TypeScript, which the plugin does not analyse today. The fused chunk size and the share of scopes it can recognise in the repositories downstream are unknown; the implementation measures both before stage 2 starts.
- `typeshade/fuse` stays: a host that registers the planner by import, and a build that declares runtime fusion, run as they do today.

**2C. Split the executor into smaller chunks.** Put the group planner, the WGSL emitter and the reserved-word table in separate chunks, and load only what a scope needs. This is a bundling change and needs no option. The emitter still ships in the page and still runs in the browser, so the expectation in Fact 3 is not met. A build that never fuses still emits the chunks. Rejected as the root fix; it stays open as a cheaper step if 2B turns out too large.

### Recommendation

1. Item 1: design 1B. It rests on OD-3 (the compiler's work is not pushed onto the author), OD-9 (the emitted form need not look like the source, so the GLSL may live in another file), OD-11 and OD-15 (the WebGL2 tier stays whole, and loads its GLSL when it runs). It adds no host option. It meets Rule 11.11's text that the runtime "loads a manifest and runs its entries" on each tier: the manifest is still the one JSON object of Rule 11.10 plus the file it names.
2. Item 2: design 2B, with 2A as stage 1. It rests on OD-9 (a compiler may decide fusion where it can; the page need not hold the planner), OD-13 (a scope the build cannot bake is refused with its reason), OD-14 (the new option value stays with the owner, Question 1) and Rule 11.13 (the bits do not change).
3. No design reverses an entry. OD-6 lets the schema change go with no warning release. OD-18 governs the bundle budgets below.

## Why

The compiler owns performance (`docs/compiler-owns-performance.md`), and a page should carry what the page runs. A WebGPU page carries 143 KB of GLSL it never reads. A page that never fuses carries 106.7 KB (gzip) of planner. The site session worked around neither: the workaround is a post-processing step in the consumer, which the request rejects. The repository's own rule for a downstream need (`changes/README.md`, A need from a downstream repository) asks for compiler work first. Both items are compiler work. Item 1 adds no host option under the recommended design. Item 2 needs one option value, because the compiler cannot know from the sources alone whether a host wants a fused scope refused or run in order.

Assumptions that the implementation must check:

- A bundler splits `import()` of a generated module that the plugin emits, in Vite and in Rollup, as it splits `import('../gl.js')`.
- The WebGL2 runtime can await one chunk before its first program run with no change to the contract of a call.
- The recogniser of 2B reaches the bodies that the site session writes. The agent has not read typeshade/web.

## Owner's decisions

This proposal rests on these entries of `docs/owner-decisions.md`. It reverses none.

- OD-3: the compiler does the work, and the author learns nothing. Item 1 adds no name. Item 2 adds one option value, which the compiler cannot decide.
- OD-6: nothing is released. The manifest schema change owes no warning release.
- OD-9: the emitted form need not look like the source. The GLSL moves to another file; the fusion moves to the build.
- OD-10: a form the compiler does not bake yet is refused as "not supported yet".
- OD-11 and OD-15: the WebGL2 tier stays whole. Design 1A, which removes a tier from a build, is therefore not recommended.
- OD-13: a scope the build cannot bake is refused with its reason.
- OD-14: a new name that a host writes stays with the owner. See Questions.
- OD-18: the bundle budgets of this milestone follow it. See "What it touches".

## Questions for the owner

Each item below asks for a decision. The recommendation comes first.

1. **Widen the plugin option `fuse` from `boolean` to `boolean | 'baked'`.** Recommended. Action: write the new value in `TypeshadeViteOptions` and `HostFaceOptions`. Reason: the compiler cannot know whether a host wants its fuse scopes baked (refused when it cannot), run in order, or planned in the browser. Risk: one more value for a host to learn. It can be undone before the first release (OD-6). The meaning of each value:
   - `true` (the default): the face carries the facts, and the browser plans. As today.
   - `false`: the face carries no facts, and a scope runs in order. The build carries no planner (2A).
   - `'baked'`: the plugin bakes each scope it recognises, and refuses one it cannot.

   Before (`vite.config.ts` of the ocean demo, 618 KB main chunk plus the 327.7 KB `fuse-plan.js`):

   ```ts
   export default defineConfig({
     plugins: [typeshade()],
   });
   ```

   After, a build that bakes:

   ```ts
   export default defineConfig({
     plugins: [typeshade({ fuse: 'baked' })],
   });
   ```

   After, a build that never fuses:

   ```ts
   export default defineConfig({
     plugins: [typeshade({ fuse: false })],
   });
   ```

   The alternative is a new option, such as `fusion: 'runtime' | 'baked' | 'off'`, beside `fuse`. Two options for one topic cost more to learn. Not recommended.

2. **Do not add a `targets` option now.** Recommended. Action: ship design 1B with no option. Reason: OD-3 and the recommendation above; a host that supports both tiers needs no word. Risk: a WebGPU-only host still ships the GLSL chunk as a file that no page loads, and the compiler still emits it. This can be undone later with a proposal. If the owner wants the option, the form is:

   Before:

   ```ts
   typeshade();
   ```

   After:

   ```ts
   typeshade({ targets: ['webgpu'] });
   ```

   This is design 1A, and it removes the WebGL2 tier from that build (OD-11, OD-15).

3. **Name the first recognised form of a baked scope.** Recommended: only a body of straight-line calls of imported kernel functions on named values and `scope.scratch()` results; a loop, a branch or a call of a local function in the body is refused. Reason: this is the form the planner can decide at build time. Risk: a scope that the site session writes may be refused until a later proposal widens the form. It can be undone. The refusal text is the agent's to choose (OD-14, change 3).

4. **Record the owner's expectation as an entry.** Recommended. Action: the owner states in the conversation whether "the fused WGSL is baked at build time and never planned in the browser" is a decision about what TypeShade is. If it is, an agent records it in a pull request that changes `docs/owner-decisions.md` only (`CLAUDE.md`, The owner's decisions). Reason: the site session reports it, and no entry holds it. Risk: without an entry, a later agent reads change 0085 ("a cached import of a package-owned module") against it. This proposal does not change `docs/owner-decisions.md`. If the owner says no, design 2A alone is enough, and 2B is dropped.

## Why the compiler cannot do it

Not applicable for item 1 under the recommended design: it adds no author-facing name, rule, code or surface form. The compiler decides where the GLSL lives.

For item 2, the compiler can decide the fusion at build time for a scope it recognises, and it does. What the compiler cannot decide from the sources is whether a build wants an unrecognised scope refused (`'baked'`), run in order (`false`) or planned in the browser (`true`). The host knows that: it is a trade between a build that fails and a page that is larger. The need comes from typeshade/web pull request #88, and no compiler issue is linked yet. The orchestrating session links it when it assigns one.

## What it touches

- Rule 11.10: the manifest holds the GLSL by reference (schema 5). The rule text and its `schema` number change, and so does `Pack` and the type that holds the reference.
- Rule 11.11: the WebGL2 tier loads the GLSL module before it builds a program. The sentence "runs a compute entry as the pass program the manifest carries (`gl.computes`)" names the file that carries it.
- Rule 11.13: a scope of a baked build runs the baked plan, with the same bits as the calls run apart. The text gains the three values of `fuse` and the refusal of an unrecognised scope.
- Surface §64 (calling a module from host code), §69 (running a compiled program) and §71 (a chain of kernel calls in one dispatch): the plugin options, the manifest and the scopes.
- Exports: `TypeshadeViteOptions` and `HostFaceOptions` (the `fuse` value), `Pack` and `PackGlCompute` (the GLSL by reference). Each is baked in `src/__api__/surface.md` (`bun run bake:api-surface`).
- Codes: none declared. A refusal of a scope that the build cannot bake needs a diagnostic code or a plugin error. The implementation decides which, and amends this front matter first if a code is added.
- Bundle budgets (OD-18): `typeshade/runtime` rises by the in-order runner and the baked runner and by the loader of the GLSL module; `typeshade/fuse` and its executor chunk should fall or stay. The implementation measures each number, sets each budget to the measured number and gives the bytes in `CHANGELOG.md`. No budget is estimated here: the sizes are unknown.
- Tests of both halves (`CLAUDE.md`, A test reads both halves): item 1 changes no program an author writes, so the language service half is unchanged. The tests assert that the manifest of a module has no inline GLSL, that the WebGL2 tier runs the same program through the lazy module, and that a WebGPU run never imports it. Item 2 adds a test for each value of `fuse`, for the refusal of an unrecognised scope, and for the same bits of a baked scope and of its calls run apart (Rule 11.13).
- The compile gate and the user journeys (`AGENTS.md`, tests): the packed tarball must run a baked scope on WebGPU, and the journeys must show that a build with `fuse: false` ships no `fuse-plan` chunk.
- Docs: `docs/use-typeshade-surface.md` §64, §69 and §71, `docs/language-design.md` Rules 11.10, 11.11 and 11.13, change 0085's text (the executor loading) and `reqs/` after `bun run reqs:sync`.
- The site (typeshade/web and the repository `typeshade.github.io`): the plugin options page, the API reference, and the bundle notes of the ocean demo. The demo's `vite.config` changes only if its authors choose `fuse: 'baked'`.

### Draft impact estimate

- Known: two files of the host face (`kernel-gl.ts`, `stage-faces.ts`) and the manifest type change for item 1; the plugin (`src/vite.ts`) and `src/core/fuse-record.ts` change for item 2.
- Known: the schema of the manifest changes, and a manifest of an older compiler fails its check (Rule 11.10). OD-6 allows it.
- Unknown: the bytes of the in-order runner, the baked runner and the GLSL loader; the share of the downstream scopes the recogniser reaches; the time of the work. No duration or cost is estimated. The basis for an estimate does not exist until the measurements above run.
- Decisions to settle before acceptance: Questions 1 to 4.
- Dependencies: none new. The plugin already reads host files for `typeshade-shader` imports; the recogniser reuses the parser that it has. This is an assumption, not a check.

### Independent review record

Not run. `changes/README.md` (Independent review) requires one review by an agent or a person that did not write this proposal, before the owner decides. This record states that no review has happened and invents none. The orchestrating session assigns the reviewer.

### Approval and plan record

This record does not yet apply. Acceptance will require the actual decision and the merge reference, the approved revision and scope, the owner's answers to Questions 1 to 4, assigned responsibilities and agreed milestones. Nothing here predicts an approval.

### Configuration and validation record

This record does not yet apply. Delivery will require the accepted revision, the implementing commits and pull requests, the measured size of each bundle before and after, and the checks that ran with their result. Required evidence is listed in "What it touches". Functional validation (tests, compile gate, user journeys) and document validation (`bun run docs:impact`, `bun run docs:refs`, `bun scripts/changes.ts`, `bun run reqs:sync`) stay separate. Compiler status `implemented` will not establish that the site has moved.

## What it owes downstream

- `typeshade.github.io` (the site, and typeshade/web for the ocean demo): the Vite plugin options page and the API reference of `TypeshadeViteOptions` and `HostFaceOptions`, in English and in Korean. The page that describes `fuse`, and the bundle notes of the demo. The work is expected, not yet searched. Responsibility is unassigned.
- `vscode-typeshade`: the skill's text on the plugin options and on `fuse`. The editor shows nothing new. Not yet searched. Responsibility is unassigned.
- After the compiler implements the proposal, each downstream pin records `0183` in its `compiler-changes.md` (`scripts/downstream-impact.ts`). That work stays pending.
