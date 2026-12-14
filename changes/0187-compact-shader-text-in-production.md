---
id: '0187'
title: A production build ships WGSL and GLSL with no comments and only the whitespace that separates tokens
status: draft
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
| Identity and status           | Change proposal `0187`, `status: draft`. The front matter is the lifecycle authority.                                                                                                                                                                                                                                             |
| Date and attribution          | Drafted 2026-12-11 UTC by a Claude agent for the orchestrating session. The idea is the owner's, stated the same day in the orchestrating session. The date records authorship. It is not an approval date. The agent verified file and line facts on `main` at `7b2682c8`. It did not repeat the measurements of "The evidence". |
| Applicability / Effectivity   | The Vite plugin (`src/vite.ts`), the host face (`src/compiler/ts/host-face.ts`, `src/compiler/ts/host-face/`, `src/compiler/ts/host-module.ts`), the bake of prebuilt faces (`scripts/bake-common-modules.ts`), the text compactor (`src/core/emit-minify.ts`). No release version is assigned (OD-6).                            |
| Review baseline               | `origin/main` at `35bd524fb`. Proposal `0183` is accepted on it, and its stage 1 (pull request #2237) is merged. The first draft stood on `7b2682c82`. It was numbered `0184`; pull request #2244 took that number, and `0185` and `0186` belong to pull requests #2242 and #2243.                                                |
| Review and revision authority | Git records revisions. PR review and merge records establish decisions. This draft is pull request #2239.                                                                                                                                                                                                                         |

## What changes

This proposal changes the text of the shaders that a production build writes. It adds no construct to a `"use typeshade"` file. It does not implement anything.

### What exists today

- `minifyShaderText` (`src/core/emit-minify.ts:191`) already compacts an emitted WGSL or GLSL string. It lexes the text with `lexShader`, drops comments and blank lines, keeps `#` directive lines on their own line, and writes a separator only where maximal munch would otherwise merge two tokens. It renames nothing.
- It is public as `typeshade/emit-prod` (`src/emit-prod.ts`, surface rows `minifyShaderText` and `MinifyOptions`). The `minify()` plugin and `obfuscate()` use it.
- No build path uses it. `hostFace` writes the readable text of `emitModule` (`src/compiler/ts/host-face.ts:229` and `:353`) into the generated module as `const __ts_wgsl = "…"` (`src/compiler/ts/host-module.ts:52` and after). `kernel-gl.ts:21` and `stage-faces.ts:105` do the same for GLSL. A bundler cannot touch a string literal, so the readable text reaches the page.

Two defaults of `minifyShaderText` go past "comments and whitespace": `numbers: true` re-spells a number (`0.500` → `.5`), and the pass drops a trailing comma before `)`, `}` or `]`. Question 2 asks about them.

### The proposal

In a production build, the compiler writes the WGSL and the GLSL of a face through `minifyShaderText(text, { numbers: false })`.

1. A production build is `vite build` (the plugin's `configResolved` reads `command !== 'serve'`, `src/vite.ts:158-159`) and the bake of prebuilt faces (`scripts/bake-common-modules.ts:79`).
2. The compacted text holds no comment. It holds one space only where two tokens would merge. A preprocessor line (`#version`, `#extension`) stays on its own line.
3. No identifier is renamed. A uniform, an attribute, a uniform block, an entry point and an override keep the name that a host looks up. A rename stays out of scope. `obfuscate()` is the existing tool for it, and a later proposal can ask for it.
4. `vite dev`, `tshc` output, the emit goldens and every compiler diagnostic keep today's readable text. `tshc run` and the tools that run a generated module with no bundler leave the new option absent.
5. The new option is `compact?: boolean` of `HostFaceOptions` (`src/compiler/ts/host-face/contracts.ts:5-37`). The plugin and the bake set it. It is a type of the compiler, not a name an author writes. It is not an option of `TypeshadeViteOptions` (OD-3, OD-9).
6. Compaction applies to every string that `hostFace` writes into the generated module: the WGSL, the recorded console variant, the integer-flavor WGSL, `loops[].glsl`, `entry.gl`, and the strings of the manifest (`Pack.glsl`, `Pack.gl`). With 0183 stage 1 merged, the GLSL of `loops[].glsl` and `entry.gl.frag` sits in the module `<name>.gl.js` (`splitGlsl` and `glModuleText`, `src/compiler/ts/host-module-gl.ts`), and the manifest's `Pack.glsl` and `Pack.gl` stay inline in the default export.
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

The recommendation comes first. No entry answers either question.

1. **A face built with `ir: true`: readable text or compacted text.**
   - Recommended: readable text. Action: `compact` has no effect when `ir` is `true`.
   - Reason: Rule 11.10 says that `ir`, emitted again, gives every other field of the manifest byte for byte. The load-time emitter (`repack`) writes readable text and records no compaction. Compacted fields would then differ from the emitted-again fields, and the rule would be false.
   - Risk: a page that ships `ir: true` ships readable text and gets none of the gain. That page ships the IR, which weighs about three times the WGSL in gzip (doc comment of `ir` in `src/vite.ts`), so the loss is small by comparison.
   - Undo: possible. A later proposal can record a `compact` fact in `emit` and let `repack` compact. It changes Rule 11.10 and schema 4.
   - The other choice is that this proposal records `compact` in the manifest now. It is larger, and it changes Rule 11.10.

2. **Spelling of numbers and trailing commas.**
   - Recommended: `numbers: false`, and accept the one token that `minifyShaderText` removes, the trailing comma of WGSL.
   - Reason: the owner asked for "only the whitespace that separates tokens". `numbers: false` keeps every literal as emitted. The trailing comma is optional in WGSL everywhere the backend writes one (`src/core/emit-minify.ts`, `CLOSERS`), and the existing compile gate already runs the function.
   - Risk: the token-stream test must say "equal except trailing commas before a closer". Re-spelling a number would be a smaller text again, but it is a claim about the context of the literal (`'f32'`) or a re-spelling of the text (`true`), and the owner did not ask for it.
   - Undo: possible. The option `numbers` already exists.
   - Another choice: add an option to `MinifyOptions` that keeps trailing commas. It reshapes an export of `typeshade/emit-prod`. The agent does not recommend it (OD-3).

## Why the compiler cannot do it

Not applicable: the proposal adds no author-facing name, rule, diagnostic code or surface form. The compiler does the whole work. `HostFaceOptions` is a type of the compiler that the plugin and the bake use.

## What it touches

- `exports: HostFaceOptions`: new optional `compact`. Baked in `src/__api__/surface.md` (`bun run bake:api-surface`). `TypeshadeViteOptions` does not change. `MinifyOptions` does not change under the recommended answer to Question 2.
- Writers: `src/compiler/ts/host-face.ts` and `src/compiler/ts/host-module.ts` call `minifyShaderText` on each shader string before they embed it. `src/compiler/ts/host-face/kernel-gl.ts` and `src/compiler/ts/host-face/stage-faces.ts` do the same for GLSL. The GLSL call sits where `splitGlsl` holds each text (`src/compiler/ts/host-module-gl.ts`), so the text of `<name>.gl.js` is compacted.
- Plugin: `src/vite.ts` sets `compact` when `command` is not `serve`. The cache key at `src/vite.ts:164` (`JSON.stringify([records(), options.ir === true, options.fuse, namespace, root])`) gains the value, since it changes the output.
- Bake: `scripts/bake-common-modules.ts` sets `compact`. The baked `face.ts` of each common module then holds compacted text, and the drift test of the bake reads it. The baked faces are less readable in a diff. This is a cost.
- Rule 11.10 and surface §69 are checked and not changed, under the recommended answer to Question 1.
- Goldens: the emit goldens (`examples/emit-goldens.test.ts`) read the readable text and do not change.
- Bundle budgets (OD-18): the compactor runs in the plugin and the bake, not in a runtime bundle. Under the recommended designs no budget of `scripts/bundle-budget.json` rises. The implementation measures, and states any rise with the bytes in `CHANGELOG.md`.
- Codes: none declared. A driver-error text may gain a word (see "Risks"). The agent chooses it (OD-14, change 3) and a test pins it.
- Tests of both halves (`CLAUDE.md`, A test reads both halves): no program an author writes changes, so the language service half is unchanged. The tests are below.

### Validation the implementation must run

1. A test that, for every example and every `journeys/` shader, lexes the readable text and the compacted text with `lexShader` and finds the same token sequence, except a trailing comma before `)`, `}` or `]`.
2. A test that the compacted text holds no comment, that a `#` line stays on its own line, and that an entry-point name, a uniform, an attribute and a block name of the manifest each occur in the compacted text.
3. The compile gate (`scripts/compile-gate.ts`) with a leg that feeds the compacted WGSL to Tint through `createShaderModule` and the compacted GLSL to ANGLE through `compileShader` and `linkProgram`. The leg covers every example, as the readable legs do.
4. The entry-call leg and the user journeys (`AGENTS.md`, tests) on the packed tarball, on WebGPU and on WebGL2, built in production mode. The result must equal the result of the readable build.
5. A test that `vite dev`, `tshc run` and `ir: true` give the readable text, and that `vite build` gives the compacted text.
6. `bun scripts/changes.ts`, `bun run docs:refs`, `bun run docs:impact`, prettier, and `bun run bake:api-surface`.

The agent that implements this proposal records each result with its command, date and commit in "Configuration and validation record".

### Risks

- **A driver error loses its line structure.** A compacted WGSL text is one line, and a compacted GLSL text is its directive lines and one body line. Two paths read a driver's position today: `entry-program.ts` (`line ${lineNum}:${linePos} ${message}`, `src/runtime/host/entry-program.ts`, `moduleOn`) and `draw-painters.ts` (`src/runtime/host/draw-painters.ts`, `pipelineOf`), plus the GLSL log read at `src/core/compute/runner/webgl2.ts:30`. In a production build they report line 1 and a column of the compacted text. No code of `src/` maps a driver line back to a source line. The agent checked with `grep` for a line map and found none. `decodeShaderLog` (`typeshade/emit-prod`) maps renames only, and 0187 renames nothing.
  - What keeps working: every diagnostic of `compile()` and of the language service carries a position in the TypeScript source, not in the emitted text. Compaction does not touch them. `vite dev` and `tshc` keep the readable text, so a driver error reproduces there with its lines.
  - What does not: a driver error that happens only in a production build names a column, not a line. The text of the thrown error says that the text is compacted and names the module and the entry, so the author knows to rebuild without compaction. The implementation chooses the words.
  - A map from a column back to a line would put the readable text, or a table of line starts, in the page. That costs the bytes this proposal removes, so the proposal does not add it. A driver refusal of compiler-emitted text is a bug of the front end (Rule 12.6). The fix is to refuse it at compile time, not to read it better at run time.
- **A compiler that reads `//` differently.** Neither language has string literals, so no `//` or `/*` hides in a string. The gates in "Validation" run Tint and ANGLE. The risk stays open until they run.
- **A raw statement.** A hand-written `raw` or `rawGlsl` text goes through the same lexer. The lexer reads every token it knows. A form it cannot lex must fail the build and not pass unchanged. The implementation checks `lexShader` for this and records the result.
- **Fused WGSL and 0183 stage 2.** The baked plan of 0183 stage 2 holds fused WGSL. The same call compacts it. The differential test of 0183 compares the planner's text with the baked text. Both go through the same function, or the test compares the readable forms. The implementation of stage 2 decides which.

### Draft impact estimate

- Known: the files named above. One existing function does the compaction.
- Known: no manifest schema changes under the recommended answers.
- Unknown: the bytes of the page that the ocean demo ships, and the gain on Tint and ANGLE. The orchestrating session measured the readable-versus-compacted size of 564 texts. It did not measure a built page.
- Unknown: time and cost. The basis for an estimate does not exist.
- Decisions to settle before acceptance: Questions 1 and 2.
- Dependencies: none. 0183 stage 1 is merged, and the proposal builds on it. Stage 2 of 0183 is not merged.

### Independent review record

This record does not yet apply. An agent or a person that did not write this proposal reviews it against `changes/README.md` (Independent review) before the owner decides. The review is not run.

### Approval and plan record

This record does not yet apply. Acceptance will require the owner's answers to Questions 1 and 2, the independent review, the actual pull request reference and the merge as `accepted`. No approver, date or schedule is recorded here. The pull request that carries this proposal is #2239.

### Configuration and validation record

This record does not yet apply. Delivery will require the accepted revision, the implementing commits and pull requests, the measured size of each bundle and of a built page before and after, and the checks of "Validation the implementation must run" with their results. Functional validation (tests, compile gate, user journeys) and document validation (`bun run docs:impact`, `bun run docs:refs`, `bun scripts/changes.ts`) stay separate.

## What it owes downstream

- `typeshade.github.io` (the site, and typeshade/web for the ocean demo): the bundle notes move to the new sizes. A page that quotes the text of a built face shows one line. Expected, not searched. Responsibility is unassigned.
- `vscode-typeshade`: expected to owe nothing, since the editor never reads emitted text. Not searched. Responsibility is unassigned.
- `radiance`, `typenn`, `typecv`, `typeaudio`: not searched. Each may read a driver error from a production build, and then it reads a column and not a line. Responsibility is unassigned.
- After the compiler implements the proposal, each downstream pin records `0187` in its `compiler-changes.md` (`scripts/downstream-impact.ts`). That work stays pending.
