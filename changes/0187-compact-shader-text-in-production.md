---
id: '0187'
title: A production build ships WGSL and GLSL with no comments, no trailing commas and only the whitespace that separates tokens
status: implemented
rules: []
surface: []
exports:
  - HostFaceOptions
exports-removed: []
codes: []
examples: []
names: []
downstream:
  - repo: typeshade.github.io
    what: The bundle notes of the ocean demo (typeshade/web pull request #88) move to the new sizes. A page that shows the text of a built face shows one line. Not searched yet.
  - repo: vscode-typeshade
    what: Not searched. The editor reads the ambient library and never the emitted text, so it should owe nothing.
  - repo: radiance
    what: Not searched. It may import prebuilt faces and read driver errors. The answer decides what it owes.
  - repo: typenn
    what: Not searched. Same question as radiance.
  - repo: typecv
    what: Not searched. Same question as radiance.
  - repo: typeaudio
    what: Not searched. Same question as radiance.
---

**Document control**

| Field                         | Record                                                                                                                                                                                                                                                                                                                            |
| ----------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Identity and status           | Change proposal `0187`, `status: implemented`. The front matter is the lifecycle authority.                                                                                                                                                                                                                                       |
| Date and attribution          | Drafted 2026-12-11 UTC by a Claude agent for the orchestrating session. The idea is the owner's, stated the same day in the orchestrating session. The date records authorship. It is not an approval date. The agent verified file and line facts on `main` at `7b2682c8`. It did not repeat the measurements of "The evidence". |
| Applicability / Effectivity   | The Vite plugin (`src/vite.ts`), the host face (`src/compiler/ts/host-face.ts`, `src/compiler/ts/host-face/`, `src/compiler/ts/host-module.ts`), the bake of prebuilt faces (`scripts/bake-common-modules.ts`), the text compactor (`src/core/emit-minify.ts`). No release version is assigned (OD-6).                            |
| Review baseline               | `origin/main` at `35bd524fb`. Proposal `0183` is accepted on it, and its stage 1 (pull request #2237) is merged. The first draft stood on `7b2682c82`. It was numbered `0184`; pull request #2244 took that number, and `0185` and `0186` belong to pull requests #2242 and #2243.                                                |
| Review and revision authority | Git records revisions. PR review and merge records establish decisions. This draft is pull request #2239.                                                                                                                                                                                                                         |

## What changes

This proposal changes the text of the shaders that a production build writes. It adds no construct to a `"use typeshade"` file. It does not implement anything.

### What exists today

- `minifyShaderText` (`src/core/emit-minify.ts:191`) already compacts an emitted WGSL or GLSL string. It lexes the text with `lexShader`, drops comments and blank lines, keeps `#` directive lines on their own line, and writes a separator only where maximal munch would otherwise merge two tokens. It renames nothing.
- It is public as `typeshade/emit-prod` (`src/emit-prod.ts`, surface rows `minifyShaderText` and `MinifyOptions`). The `minify()` plugin and `obfuscate()` use it.
- No build path uses it. `hostFace` writes the readable text of `emitModule` (`src/compiler/ts/host-face.ts:229` and `:353`) into the generated module as `const __ts_wgsl = "…"` (`src/compiler/ts/host-module.ts:66` and after). `kernel-gl.ts:21` and `stage-faces.ts:101` do the same for GLSL. A bundler cannot touch a string literal, so the readable text reaches the page.

Two defaults of `minifyShaderText` go past "comments and whitespace": `numbers: true` re-spells a number (`0.500` → `.5`), and the pass drops a trailing comma before `)`, `}` or `]`. Question 2 asks about them.

### The proposal

In a production build, the compiler writes the WGSL and the GLSL of a face through `minifyShaderText(text, { numbers: false })`.

1. A production build is `vite build` (the plugin's `configResolved` reads `command !== 'serve'`, `src/vite.ts:187-188`) and the bake of prebuilt faces (`scripts/bake-common-modules.ts:81`).
2. The compacted text holds no comment. It holds one space only where two tokens would merge. A preprocessor line (`#version`, `#extension`) stays on its own line.
3. No identifier is renamed. A uniform, an attribute, a uniform block, an entry point and an override keep the name that a host looks up. A rename stays out of scope. `obfuscate()` is the existing tool for it, and a later proposal can ask for it.
4. `vite dev`, `tshc` output, the emit goldens and every compiler diagnostic keep today's readable text. The one exception is a prebuilt face that the bake writes, if the owner chooses (a) in Question 3: that file holds compacted text, so every consumer reads it compacted, in `vite dev` too. `tshc run` and the tools that run a generated module with no bundler leave the new option absent.
5. The new option is `compact?: boolean` of `HostFaceOptions` (`src/compiler/ts/host-face/contracts.ts:4-44`; surface subpath `typeshade/language-service`). The plugin and the bake set it. It is a type of the compiler, not a name an author writes. It is not an option of `TypeshadeViteOptions` (OD-3, OD-9).
6. Compaction applies to every string-valued shader field of the face and of the `Pack`: each `wgsl*` field (`wgsl`, `wgslInteger`, `wgslSubgroup`, `wgslSubgroupInteger`, the per-part `wgsl` of `KernelFace`, `src/core/host-kernel.ts`, the `projected` texts of `host-face.ts`, and the recorded console variant), and each `glsl`, `frag`, `vertex` and `fragment` field (`loops[].glsl`, `entry.gl`, `Pack.glsl`, `Pack.gl`). With 0183 stage 1 merged, the GLSL of `loops[].glsl` and `entry.gl.frag` sits in the module `<name>.gl.js` (`splitGlsl` and `glModuleText`, `src/compiler/ts/host-module-gl.ts`), and the manifest's `Pack.glsl` and `Pack.gl` stay inline in the default export. The implementation lists the fields from the types (`src/compiler/ts/host-face-contracts.ts`, `src/core/manifest-types.ts`) and a test fails on a shader field that stays readable.
7. A face built with `ir: true` keeps readable text (Question 1).

### The evidence

Measured 2026-12-11 on `main` at `7b2682c8` by the orchestrating session, with bun 1.4.4 and zlib gzip -9. The inputs are 218 WGSL texts and 346 GLSL texts of `examples/` and `journeys/`. The agent of this draft did not repeat the run.

| Text | Raw before | Raw after | Raw change | Gzip of the concatenation, before | Gzip, after | Gzip change |
| ---- | ---------- | --------- | ---------- | --------------------------------- | ----------- | ----------- |
| WGSL | 342,958 B  | 291,376 B | −15.0%     | 61,428 B                          | 57,679 B    | −6.1%       |
| GLSL | 301,442 B  | 258,797 B | −14.2%     | 50,401 B                          | 47,318 B    | −6.1%       |

- With all whitespace and comments removed from both forms, the raw text and the compacted text were identical for all 564 texts. This is the measured basis for "the token stream is unchanged".
- naga 31.0.1 and glslangValidator 15.1.0 gave the same pass or fail before and after.
- Not run: Tint and ANGLE. The implementation must run the compile gate on the compacted text (below).

## Why

A bundler minifies the JavaScript of a page. It cannot touch a string literal, so the page carries every indent, newline and comment of the shader text. The compiler wrote that text and knows its two languages have no string literals (`src/core/emit-minify.ts`, header), so the compiler can compact it with no risk to the token stream. The owner said it in the orchestrating session: "타입셰이드 컴파일러가 해주잖아".

The gain is 6.1% of gzip on each language and about 15% of the raw text, which a page that is not gzipped (a precache, a single-file build, a store of faces) carries in full. The change reuses one tested function. It adds no new compactor.

Alternatives:

- **A. A bundler plugin or a post-process of the output.** Cannot work: it would have to parse a string literal as shader text. Rejected.
- **B. Compact in the runtime.** Ships the lexer to every page and costs time at load. Rejected.
- **C. Rename identifiers too (`obfuscate()`).** Larger gain, but a host looks up a uniform, an attribute, a block and an entry by name, and a driver error then names an identifier the author never wrote. Out of scope by the owner's request.
- **D. Compact in dev too.** Costs the readable text and the line numbers that a driver error gives in `vite dev`. Rejected.

Assumptions that the implementation must check:

- `minifyShaderText` with `numbers: false` leaves every token the same, except a trailing comma. The 564-text measurement supports it. A test must hold it over every example.
- Tint and ANGLE accept the compacted text of every example. Only naga and glslangValidator ran.

## Owner's decisions

This proposal rests on these entries of `docs/owner-decisions.md`. It reverses none.

- OD-3: the compiler does the work. The proposal adds no option an author or a host writes, and no name.
- OD-6: nothing is released. A change of an internal option type owes no warning release.
- OD-9: the emitted text need not look like the source. The owner's cost note says the emit's size is the compiler's work. Compaction is that work.
- OD-11 and OD-15: both tiers get the same treatment. The proposal compacts the GLSL of the WebGL2 tier as it does the WGSL.
- OD-14, change 3: the agent chooses the words of a diagnostic. A test pins each text (Rule 12.5).
- OD-18: bundle budgets follow it (see "What it touches").
- OD-19 and proposal 0183: 0187 does not change them. It compacts the strings that 0183 stage 1 moved into `<name>.gl.js`.

## Questions for the owner

The recommendation comes first. No entry of `docs/owner-decisions.md` answers these questions. Rule 11.10 decides Question 1.

1. **A face built with `ir: true`: readable text or compacted text.**
   - Recommended: readable text. Action: `compact` has no effect when `ir` is `true`. Rule 11.10 (`docs/language-design.md:1588`) decides this question, and the recommendation follows the rule. The owner can still choose otherwise by changing the rule.
   - Reason: Rule 11.10 says that `ir`, emitted again, gives every other field of the manifest byte for byte. The load-time emitter (`repack`) writes readable text and records no compaction. Compacted fields would then differ from the emitted-again fields, and the rule would be false.
   - Risk: a page that ships `ir: true` ships readable text and gets none of the gain. That page ships the IR, which weighs about three times the WGSL in gzip (doc comment of `ir` in `src/vite.ts`), so the loss is small by comparison.
   - Undo: possible. A later proposal can record a `compact` fact in `emit` and let `repack` compact. It changes Rule 11.10 and schema 4.
   - The other choice is that this proposal records `compact` in the manifest now. It is larger, and it changes Rule 11.10.

   **Answered (2026-12-14): readable text.** The owner answered "네" to the recommendation. `compact` has no effect when `ir` is `true` (Rule 11.10).

2. **Spelling of numbers and trailing commas.**
   - Recommended: `numbers: false`, and accept the one token that `minifyShaderText` removes, the trailing comma of WGSL.
   - Reason: the owner asked for "only the whitespace that separates tokens". `numbers: false` keeps every literal as emitted. The trailing comma is optional in WGSL everywhere the backend writes one (`src/core/emit-minify.ts`, `CLOSERS`). Validation item 3 is the first check of this function on a real driver (Tint and ANGLE). `scripts/compile-gate.ts` never calls it, and the gate that two comments name (the spec `_emit-obfuscate-gate` of the playground, in `src/core/emit-minify.ts` and `src/emit-prod.ts`) does not exist. Those stale comments are a separate cleanup, an open item and not part of this proposal.
   - Risk: the token-stream test must say "equal except trailing commas before a closer". Re-spelling a number would be a smaller text again, but it is a claim about the context of the literal (`'f32'`) or a re-spelling of the text (`true`), and the owner did not ask for it.
   - Undo: possible. The option `numbers` already exists.
   - Another choice: add an option to `MinifyOptions` that keeps trailing commas. It reshapes an export of `typeshade/emit-prod`. The agent does not recommend it (OD-3).

   **Answered (2026-12-14): `numbers: false`.** The owner answered "네" to the recommendation. The compactor drops the optional trailing comma of WGSL and keeps every literal as emitted.

3. **The bake of prebuilt faces: compacted or readable.**
   - Recommended: (a) compact the bake. Action: `scripts/bake-common-modules.ts` sets `compact`, so `src/algorithms/face.ts` and `src/random/face.ts` hold compacted text.
   - Reason: the common modules are TypeShade's own tested code. A driver error in them is a bug of TypeShade, not of the author. `typeshade/algorithms` and `typeshade/random` get smaller, and the gate of Validation item 3 covers them.
   - Risk: every consumer of those two subpaths reads compacted text, in `vite dev` too. This goes against Alternative D for these two files. The baked `face.ts` is less readable in a diff.
   - Undo: possible. Run the bake with `compact` off and commit the diff.
   - (b) keep the bake readable. Action: the bake sets nothing. Reason: the dev text of every face stays readable. Risk: the two subpaths ship the larger text. Undo: possible, the same way.

   **Answered (2026-12-14): (a).** The owner answered "네" to the recommendation. The bake compacts the faces of `typeshade/algorithms` and `typeshade/random`.

## Why the compiler cannot do it

Not applicable: the proposal adds no author-facing name, rule, diagnostic code or surface form. The compiler does the whole work. `HostFaceOptions` is a type of the compiler that the plugin and the bake use.

## What it touches

- `exports: HostFaceOptions`: new optional `compact`. Baked in `src/__api__/surface.md` (`bun run bake:api-surface`). `TypeshadeViteOptions` does not change. `MinifyOptions` does not change under the recommended answer to Question 2.
- Writers: `src/compiler/ts/host-face.ts` and `src/compiler/ts/host-module.ts` call `minifyShaderText` on each shader string before they embed it. `src/compiler/ts/host-face/kernel-gl.ts` and `src/compiler/ts/host-face/stage-faces.ts` do the same for GLSL. The GLSL call sits where `splitGlsl` holds each text (`src/compiler/ts/host-module-gl.ts`), so the text of `<name>.gl.js` is compacted.
- Plugin: `src/vite.ts` sets `compact` when `command` is not `serve`. The cache key at `src/vite.ts:194` (`JSON.stringify([records(), options.ir === true, options.fuse, namespace, root])`) gains the value, since it changes the output.
- Bake: `scripts/bake-common-modules.ts` sets `compact`. The baked `face.ts` of each common module then holds compacted text, and the drift test of the bake reads it. The baked faces are less readable in a diff. This is a cost.
- Rule 11.10 and surface §69 are checked and not changed, under the recommended answer to Question 1.
- Goldens: the emit goldens (`examples/emit-goldens.test.ts`) read the readable text and do not change.
- Bundle budgets (OD-18): the compactor runs in the plugin and the bake, not in a runtime bundle. Under the recommended designs no budget of `scripts/bundle-budget.json` rises. Under (a) of Question 3 the baked faces make `typeshade/algorithms` and `typeshade/random` smaller. A floor never changes. The implementation measures, and states any rise with the bytes in `CHANGELOG.md`. <!-- doc-refs: skip — the budget file is gone since 2026-12-24 (OD-18) -->
- Codes: none declared. A driver-error text may gain a word (see "Risks"). The agent chooses it (OD-14, change 3) and a test pins it.
- Tests of both halves (`CLAUDE.md`, A test reads both halves): no program an author writes changes, so the language service half is unchanged. The tests are below.

### Validation the implementation must run

1. A test that extends `examples/minify-safety.test.ts`, which already holds token and value preservation, idempotence and the exclusion of trailing commas, over every example with the default `numbers: true`. The extension runs it with `numbers: false` and over every `journeys/` shader. It lexes the readable text and the compacted text with `lexShader` and finds the same token sequence, except a trailing comma before `)`, `}` or `]`.
2. A test that the compacted text holds no comment, that a `#` line stays on its own line, and that an entry-point name, a uniform, an attribute and a block name of the manifest each occur in the compacted text.
3. The compile gate (`scripts/compile-gate.ts`) with a leg that feeds the compacted WGSL to Tint through `createShaderModule` and the compacted GLSL to ANGLE through `compileShader` and `linkProgram`. The leg covers every example, as the readable legs do.
4. The entry-call leg and the user journeys (`AGENTS.md`, tests) on the packed tarball, on WebGPU and on WebGL2, built in production mode. The result must equal the result of the readable build.
5. A test that `vite dev`, `tshc run` and `ir: true` give the readable text, and that `vite build` gives the compacted text.
6. `bun scripts/changes.ts`, `bun run docs:refs`, `bun run docs:impact`, prettier, and `bun run bake:api-surface`.

The agent that implements this proposal records each result with its command, date and commit in "Configuration and validation record".

### Risks

- **A driver error loses its line structure.** A compacted WGSL text is one line, and a compacted GLSL text is its directive lines and one body line. Two paths read a driver's position today: `entry-program.ts` (`line ${lineNum}:${linePos} ${message}`, `src/runtime/host/entry-program.ts`, `moduleOn`) and `draw-painters.ts` (`src/runtime/host/draw-painters.ts`, `pipelineOf`), plus the GLSL log read at `src/core/compute/runner/webgl2.ts:30`. In a production build they report line 1 and a column of the compacted text. No code of `src/` maps a driver line back to a source line. The agent checked with `grep` for a line map and found none. `decodeShaderLog` (`typeshade/emit-prod`) maps renames only, and 0187 renames nothing.
  - What keeps working: every diagnostic of `compile()` and of the language service carries a position in the TypeScript source, not in the emitted text. Compaction does not touch them. `vite dev` and `tshc` keep the readable text, so a driver error reproduces there with its lines.
  - What does not: a driver error that happens only in a production build names a column, not a line. The thrown error names the module and the entry. It can say that the text is compacted only if the runtime gets that fact. No manifest field carries it today (`entry-program.ts`, `draw-painters.ts`). The implementation either writes a module-level constant in the generated module (`host-module.ts`), or drops the sentence. A manifest field would touch Rule 11.10 and is not proposed. The implementation chooses the words.
  - A map from a column back to a line would put the readable text, or a table of line starts, in the page. That costs the bytes this proposal removes, so the proposal does not add it. A driver refusal of compiler-emitted text is a bug of the front end (Rule 12.6). The fix is to refuse it at compile time, not to read it better at run time.
- **A compiler that reads `//` differently.** Neither language has string literals, so no `//` or `/*` hides in a string. The gates in "Validation" run Tint and ANGLE. The risk stays open until they run.
- **A raw statement.** A hand-written `raw` or `rawGlsl` text goes through the same lexer. The lexer reads every token it knows. A form it cannot lex must fail the build and not pass unchanged. The implementation checks `lexShader` for this and records the result.
- **Fused WGSL and 0183 stage 2.** The baked plan of 0183 stage 2 holds fused WGSL. The same call compacts it. The differential test of 0183 compares the planner's text with the baked text. Both go through the same function, or the test compares the readable forms. The implementation of stage 2 decides which.

### Draft impact estimate

- Known: the files named above. One existing function does the compaction.
- Known: no manifest schema changes under the recommended answers.
- Unknown: the bytes of the page that the ocean demo ships, and the gain on Tint and ANGLE. The orchestrating session measured the readable-versus-compacted size of 564 texts. It did not measure a built page.
- Unknown: time and cost. The basis for an estimate does not exist.
- Decisions settled before acceptance: Questions 1, 2 and 3, answered on 2026-12-14.
- Dependencies: none. 0183 stage 1 is merged, and the proposal builds on it. Stage 2 of 0183 is not merged.

### Independent review record

One independent review ran on 2026-12-14. The orchestrating session relayed it to the author, and the reviewer's identity and model were not given. Revision reviewed: `284faf03`, against `origin/main` at `f1717472`. No finding blocks. The author answered each finding in this revision.

| #   | Finding                                                                                                                                 | Disposition                                                                                                   |
| --- | --------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------- |
| 1   | Question 2 said the compile gate already runs the function. It does not, and the gate file that two comments name does not exist.       | Fixed. Question 2 says Validation item 3 is the first real-driver check. The stale comments are an open item. |
| 2   | Item 4 was false for baked faces: the bake writes `face.ts` of `algorithms` and `random` compacted, which conflicts with Alternative D. | Fixed. Item 4 names the exception. Question 3 asks the owner. The downstream section names the effect.        |
| 3   | The risk text said the runtime error says the text is compacted, but no mechanism gives it that fact.                                   | Fixed. The text names a module-level constant, or drops the sentence. A manifest field is not proposed.       |
| 4   | The list of strings in item 6 was incomplete.                                                                                           | Fixed. Item 6 defines the scope as every string-valued shader field and requires a test for it.               |
| 5   | Stale line references.                                                                                                                  | Fixed, against `35bd524f`.                                                                                    |
| 6   | Validation item 1 exists as `examples/minify-safety.test.ts`.                                                                           | Fixed. Item 1 extends it.                                                                                     |
| N   | Title, Question 1 decided by Rule 11.10, subpath name, OD-18 effect of the bake.                                                        | Fixed.                                                                                                        |

### Approval and plan record

- Decision: accepted. The owner answered Questions 1 to 3 on 2026-12-14 with "네" to the recommendations: Q1 readable text for `ir: true`, Q2 `numbers: false` with the trailing comma of WGSL dropped, Q3 (a) compact the bake.
- Approved revision: the revision of pull request #2239 that carries this record. The merge reference is the merge commit of #2239.
- Approved scope: "The proposal", items 1 to 7, under the three answers.
- Responsibility: the orchestrating session records the answers, splits the implementation and merges it (OD-14, change 4; OD-17).
- Milestones: one implementing pull request. It runs "Validation the implementation must run" and fills the configuration and validation record.

### Configuration and validation record

Implementation: pull request #2255, branch `claude/0187-compact-shader-text`, on `main` at `d7a80164`. Commits: `27c24f9` (the option, the plugin, the bake and the re-baked faces) and `c737409` (the tests, the compile gate leg and the reqs files). The record commit follows them. Tool versions: bun 1.4.4, vitest 5.0.5, doorstop 3.2. Date of every check below: 2026-12-14.

Scope delivered, by item of "The proposal":

| Item | Delivered                                                                                                                                                                                                                                                                                                         |
| ---- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1    | `src/vite.ts` sets `compact` when `command` is not `serve`. The bake (`scripts/bake-common-modules.ts`) sets it.                                                                                                                                                                                                  |
| 2, 3 | `compactText` of `src/compiler/ts/compact-shader-text.ts` calls `minifyShaderText(text, { numbers: false })`. Nothing is renamed.                                                                                                                                                                                 |
| 4    | `vite dev`, `tshc` and the emit goldens are unchanged. `src/algorithms/face.ts`, `face.gl.ts` and the two of `src/random/` are re-baked compacted (Question 3, (a)).                                                                                                                                              |
| 5    | `HostFaceOptions.compact` (`src/compiler/ts/host-face/contracts.ts`). It is not an option of `TypeshadeViteOptions`. The cache key of the plugin gains `!dev`.                                                                                                                                                    |
| 6    | `compactExport` and `compactPack` compact: `Pack.wgsl`, `glsl`, `console.wgsl`, `variants.console.wgsl`, `gl.vertices[].vertex`, `gl.draws[].fragment`, `gl.computes[].vertex`; the four `wgsl*` fields of `KernelFace.gpu`, of `projected` and of `held`; `gl.loops[].glsl`; `entry.gl.frag`, `entry.gl.vertex`. |
| 7    | `moduleExtras` turns `compact` off when `ir` is `true` (Question 1).                                                                                                                                                                                                                                              |

Results of "Validation the implementation must run":

| #   | Check                                                                                                                                                                                                                                                                                                                                                                                                                       | Result                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| --- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1   | `examples/minify-safety.test.ts`, `bunx vitest run --project shared`, at `c737409`. Added: `numbers: false` over the example corpus and over the journeys (302 cases).                                                                                                                                                                                                                                                      | Pass. The token stream equals the readable one except a trailing comma before a closer. The pass is idempotent.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| 2   | `src/compiler/ts/compact-shader-text.test.ts` (141 tests): every shader-looking string literal of the generated module and of the `gl` module of 138 programs (every `.shade.ts` of `examples/`, `src/algorithms/`, `src/random/`, and one inline program) equals the compaction of its readable text, holds no comment, and holds only directive lines and trimmed lines. A new shader field that stays readable fails it. | Pass. The manifest test finds each emitted entry name and each binding name in the compacted WGSL.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| 3   | `bun scripts/compile-gate.ts` with `TYPESHADE_CHROMIUM` set to the installed Chromium 1243 (software GPU). New leg: `scripts/compile-gate-compact.ts` adds a `<id>.compact` job for each readable job that the gate does not judge apart (the cut instrument, the sweeps, the refused spellings, the mutants).                                                                                                              | 286 compacted jobs: WGSL on Tint, GLSL ES 3.00 compile and link on WebGL2, render pipelines on Tint, all `ok`. The run (572 jobs) reports 312 failures. The run of `main` at `d7a80164` reports 310 failures in the same legs (see "Open items").                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| 4   | The entry-call leg and the user journeys on the packed tarball, WebGPU and WebGL2, built in production mode.                                                                                                                                                                                                                                                                                                                | Partly run, by CI. Implementation pull request #2255, head `084d7e304a4bb2c23d343b8df911b14064c87d98` (merged as `07371df2`). `user journeys (packed tarball, WebGPU)` passed at 2026-12-14T09:08:11Z: 39 journeys, 190 runs, every check passed. The job runs `bun run gate:journeys` (`scripts/user-journey.ts`), which builds the host examples and the gallery with `vite build`. `src/vite.ts` passes `compact: true` unless the plugin is in dev mode, so those pages used the compacted text. They ran on WebGPU and on WebGL2. `compile gate (Tint + WebGL2)` passed at 2026-12-14T09:11:53Z: 572 examples, failures 0, `entry calls` failures 0. Not run in production mode: the `entry calls` leg of `scripts/compile-gate.ts`. It reads the readable text, and `scripts/compile-gate-compact.ts` compacts only the compile jobs. |
| 5   | `src/vite-compact.test.ts` (5 tests) and `src/compiler/ts/compact-shader-text.test.ts`: `vite dev` readable, `vite build` one line, `ir: true` readable, the cache key differs. `tshc` passes no `compact`, so it stays readable.                                                                                                                                                                                           | Pass.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| 6   | `bun scripts/changes.ts --base origin/main`, `bun run docs:refs` (0 dead references), `bun run docs:impact` (no must-fix item), `prettier --check`, `eslint`, `tsc --noEmit` (both projects), `bun run bake:api-surface`, `bun run reqs:sync`, `python scripts/doorstop-check.py -C`.                                                                                                                                       | Pass. `bake:api-surface` adds `compact?: boolean` to `HostFaceOptions` and nothing else. `reqs:sync` adds two test references. `doorstop review` ran for RULE-1110 and RULE-1120, and `doorstop clear` ran for SURF-069, SURF-072 and SURF-073. The agent read the two rules and the three sections. The rule texts did not change.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         |

Other functional checks: `bunx vitest run` over the whole tree at `c737409` plus the fixes below fails 17 tests. Four of them read the built text of this change and are fixed in `c737409` (`src/vite.test.ts` §54, `src/vite-gl-module.test.ts`, `src/language-service/host-face-export.test.ts`, `src/reqs.test.ts`; each read the built text and now reads the compacted text). Ten of the other thirteen also fail on `main` at `d7a80164` in this container: `scripts/affected-tests.test.ts`, `scripts/doc-test-selection.test.ts` and `examples/mnist-training.test.ts`. The last three are not tests of this change and the agent did not run them on `main`: `scripts/publish-manifest.test.ts` (no `dist/`) and `scripts/scope-backtest.test.ts` (a commit that the shallow clone lacks). The agent did not re-run the whole suite after the fixes. It re-ran the five files above.

Sizes. Method: `bun scripts/bundle-boundary.ts` on `main` at `d7a80164` and on this branch. No budget of `scripts/bundle-budget.json` is exceeded, so none changes and `scripts/bundle-ceiling.json` is untouched. The command exits 0. <!-- doc-refs: skip — the budget file is gone since 2026-12-24 (OD-18) -->

| Item                                         | Before          | After           | Change      |
| -------------------------------------------- | --------------- | --------------- | ----------- |
| `typeshade/algorithms` `bytes` (gzip)        | 71,140          | 70,737          | -403        |
| `typeshade/algorithms` split initial / total | 68,238 / 70,125 | 68,001 / 69,740 | -237 / -385 |
| `typeshade/random` `bytes` (gzip)            | 52,064          | 51,969          | -95         |
| `typeshade/random` split initial / total     | 50,953 / 51,391 | 50,895 / 51,306 | -58 / -85   |
| `src/algorithms/face.ts` (raw)               | 381,777 B       | 371,377 B       | -10,400     |
| `src/algorithms/face.gl.ts` (raw)            | 34,251 B        | 28,194 B        | -6,057      |
| `src/random/face.ts` (raw)                   | 19,055 B        | 18,528 B        | -527        |
| `src/random/face.gl.ts` (raw)                | 1,731 B         | 1,445 B         | -286        |

`typeshade/runtime`, `typeshade/emit` and `typeshade/fuse` are unchanged. The bytes of a built page, such as the ocean demo, were not measured: that page is not in this repository.

Findings:

- Risk "A raw statement". `lexShader` never fails. It reads any character it does not know as a one-character token. Neither language has a string literal, so a character such as `"` carries no meaning for either compiler and compaction cannot change one. No form fails the build, and none passes with a changed meaning.
- Risk "A driver error loses its line structure". The implementation took the second choice of the proposal: it adds no module-level constant and no sentence. The text of every runtime error is unchanged. A driver error from a production build names a column of one line.
- A trailing comma before `)`, `}` or `]` of WGSL is the one token removed. The test of check 1 holds that.

Deviations:

- D1. `src/vite.ts` starts with `let dev = false`, so a plugin used without `configResolved` (a direct programmatic `transform`) now compacts, where it wrote readable text before. Disposition: accepted. A real Vite run always calls `configResolved` before `transform`, so `vite dev` stays readable. Two tests that used the plugin without the hook now call `configResolved({ command: 'serve' })` (`src/language-service/host-face-export.test.ts`) or expect compacted text (`src/vite-gl-module.test.ts`).

Open items:

- Check 4. CI ran the user journeys on the head of #2255 (see the table). The entry-call leg of the compile gate did not run on the compacted text. No check reads the entry-call leg in production mode. The action is to add a compact arm to that leg, or to accept the gap. Responsibility is unassigned.
- Closed. The two extra `FAIL` lines of `bare uniforms: vectorInt3 float host webgl2` came from the WebGL2 canvas of the container, which gives no context. The job `compile gate (Tint + WebGL2)` of CI on #2255 (job 151517625197) reports `bare uniforms: 264 host/manifest calls, ... failures: 0`. The agent read that job's log. The cause in the compacted text was never found, and none is needed.
- Gap of check 3. The compile gate leg compacts `job.wgsl`, `job.glsl.vertex`, `job.glsl.fragment` and `job.pipelineWgsl`. The jobs of the kernel functions already hold the GLSL of each loop as `emitGlslModule` writes it, which is the text of `gl.loops[].glsl`, so that text reaches ANGLE in compacted form. The texts of `Pack.gl.vertices`, `Pack.gl.draws` and `Pack.gl.computes` are not jobs of the gate, and no real-driver check reads them compacted. Adding them needs a job per example built from `packModule`, which is more than a small change. The unit test of check 2 holds each of those texts to its compaction, and the token test of check 1 holds the compaction itself.
- Downstream: unchanged from "What it owes downstream".

## What it owes downstream

- `typeshade.github.io` (the site, and typeshade/web for the ocean demo): the bundle notes move to the new sizes. A page that quotes the text of a built face shows one line. Expected, not searched. Responsibility is unassigned.
- `vscode-typeshade`: expected to owe nothing, since the editor never reads emitted text. Not searched. Responsibility is unassigned.
- `radiance`, `typenn`, `typecv`, `typeaudio`: not searched. Each may read a driver error from a production build, and then it reads a column and not a line. Under (a) of Question 3, each consumer of `typeshade/algorithms` or `typeshade/random` gets compacted faces in `vite dev` too. Responsibility is unassigned.
- After the compiler implements the proposal, each downstream pin records `0187` in its `compiler-changes.md` (`scripts/downstream-impact.ts`). That work stays pending.
