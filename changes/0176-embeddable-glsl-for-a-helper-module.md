---
id: '0176'
title: compile() gives a module with no entry one embeddable GLSL text, so a host pastes it and strips nothing
status: accepted
rules: []
surface: []
exports:
  - CompileResult
exports-removed: []
codes: []
examples: []
names: []
downstream:
  - repo: typeshade.github.io
    what: The API page of `CompileResult` (the member `glsl`) and the authoring guide pages that mirror `AUTHORING.md` (the `compile()` outputs and the GLSL section) say that `glsl` is `{ vertex, fragment }` only. Each follows the new text. compiler-changes.md records 0176 (not searched)
  - repo: vscode-typeshade
    what: The skill's text on the outputs of `compile()`, if it names `glsl.vertex` and `glsl.fragment` as the only GLSL output (not searched). compiler-changes.md records 0176
---

**Document control**

| Field                         | Record                                                                                                                                                                                                                                                                                                                       |
| ----------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Identity and status           | Proposal 0176, `status: accepted`. The front matter is the identity and lifecycle authority.                                                                                                                                                                                                                                 |
| Date and attribution          | 2026-12-09, UTC (the drafting date). A Claude Code agent (Opus) drafted it from issue typeshade/typeshade#2161 and the recommendation of the orchestrating session. This row is attribution, not approval.                                                                                                                   |
| Applicability / Effectivity   | `src/compiler/ts/compile.ts` (`CompileResult.glsl`, `compile()`), `src/core/backends/glsl.ts` (`emitGlslFragment`, read, not changed), `src/__api__/surface.md` (`CompileResult`), `AUTHORING.md` (the `compile()` outputs). `Pack.glsl` (`src/core/manifest-types.ts`) does not change (D4). No release is assigned (OD-6). |
| Review baseline               | `origin/main` at `1735215e4d7b3079157a3804cbfc854957f20a02`. Every "today" claim below was read at that commit on 2026-12-09.                                                                                                                                                                                                |
| Review and revision authority | No PR is assigned yet when this text is written. The record below is updated with the PR reference when the draft PR opens. Git records revisions. PR review and merge records establish decisions.                                                                                                                          |

## What changes

### Facts at the baseline

- F1. The issue. A module with no entry (`export function under(acc: vec4, c: vec4): vec4 { return acc + (1. - acc.a) * c; }`) gives `glsl.vertex === glsl.fragment`. Both start with `#version 300 es`, `precision highp float;` and `precision highp int;`. Neither has `main`. Measured on 2026-12-09: `compile()` returns `"#version 300 es\nprecision highp float;\nprecision highp int;\n\nvec4 under(vec4 acc, vec4 c) {\n  return (acc + ((1.0 - acc.a) * c));\n}\n"` for both, with no diagnostic.
- F2. Why both are equal. `compile()` calls `emitGlslStages(hasRenderEntry ? renderPart(module) : module)` (`src/compiler/ts/compile.ts:227`). `stageScope` returns `null` when the stage has no entry (`src/core/backends/glsl/stage-scope.ts:15`), and a `null` scope makes the whole module the scope (`assembly.ts:103-105`). Each stage then differs from the other only by its own `main`, and a module with no entry has none. `src/core/backends/glsl.ts:55-60` says: "the whole-module form is for modules without entries and for inspecting output".
- F3. The type. `CompileResult.glsl` is `{ vertex: string; fragment: string }` (`src/compiler/ts/compile.ts:62`, `src/__api__/surface.md:975`). The doc comment says a module "with only one render stage still gets both programs" (`compile.ts:51-60`). It says nothing about a module with no entry.
- F4. An embeddable emit already exists, and `compile()` does not use it. `emitGlslFragment(m, stage?, opts?)` (`src/core/backends/glsl.ts:159`, exported from `src/index.ts:49`) returns `{ source, preamble, declares, requires }` (`EmitFragment`, `src/core/fragment.ts:49-71`). `source` has no `#version`, no precision line and, by default, no entry. `preamble` carries the lines that `source` lacks, as data. The comment of `src/core/fragment.ts:1-21` gives the reason: a regex that strips the header is wrong on some modules, and it "threw away `precision highp usampler2D;`" (X-GIS #1703). So the rule of that file is that whatever the backend needs for correctness comes back as data, and never as a regex.
- F5. What the header holds. `assembleGlslParts` writes `#version 300 es`, an optional `#extension` line, `precision <p> float;`, `precision highp int;` and one `precision highp <T>;` line for each sampler type that has no default precision (`src/core/backends/glsl/assembly.ts:130-136`). Measured on 2026-12-09 on a helper that reads a `texture_2d<u32>` and an override: the header holds `precision highp usampler2D;` as well, and `source` starts at `#ifndef tint`. `source` is the header-less text.
- F6. Directives and macros. Only `multiview` has an `#extension` directive in the GLSL capability profile (`src/core/backends/glsl/backend.ts:24-30`, read at `:139-146`). The coverage record `src/core/coverage/webgl2-host/transform-feedback-queries-and-sync.ts:103` says `multiview` "is still unspellable from a use typeshade source". This proposal has not re-checked that claim (see D5). An override is written as `#ifndef NAME`, `#define NAME <default>`, `#endif` inside `source` (`assembly.ts:139-148`). Such a line is valid after the host's own `precision` lines.
- F7. What the precision lines mean. The option `floatPrecision` spells the `precision <p> float;` line "and nothing else" (`src/core/backends/glsl/options.ts:30-52`). So the meaning of the arithmetic of a helper depends on a line that stands outside the helper's text, today and after this change. GLSL ES 3.00 gives a fragment shader no default float precision and a default `mediump` int. A vertex shader has `highp` for both. These are facts of the GLSL ES 3.00 specification as the option's doc comment states them (`options.ts:35-36`), and the integer default is the agent's reading of the specification, not measured here.
- F8. `Pack.glsl` does not exist for such a module. `glslOfEntries` builds the pair only when `pair` is true (`src/core/manifest.ts:249-250`), and `pair` is "one entry of each stage" (`src/core/manifest.ts:581-584`, the doc of `buildManifest`). So the manifest of a helper-only module has no `glsl`.
- F9. Readers of `glsl.vertex` and `glsl.fragment`. At least 60 files of the repository read them (the search was limited to 60 files). Many read the text of a module with no entry, for example `src/compiler/ts/builtins.test.ts:76-90` (`expect(c.glsl?.fragment).toContain('clamp(y, 0.0, 1.0)')` on a source with one helper).

- F10. A module with entries. Measured on 2026-12-09 on a source with a helper `tone`, `@vertex vs` and `@fragment fs` that calls `tone`: `emitGlslFragment(module)` and `emitGlslFragment(module, 'fragment')` give `source` equal to `"\n"`, and `declares.entryPoints` is `["fs"]`. The helper is not in the text, although the source exports it. So no existing call gives the helpers of a module that has entries as embeddable text, and P2 does not remove a path that works today. The cause was not traced (inlining by the optimizer is the author's guess, not measured).
- F11. WGSL of a module with no entry. Measured on 2026-12-09 on the program of F1: `compile().wgsl` is `"fn under(acc: vec4<f32>, c: vec4<f32>) -> vec4<f32> {\n  return (acc + ((1.0 - acc.a) * c));\n}\n"`. It has no header. `emitFragment(module)` (`src/core/backends/wgsl.ts`, `src/index.ts`) gives the same `source` with `preamble: []`. For a module that needs an `enable` line, that line goes to `preamble` (`src/core/fragment.test.ts:163`, "an enable directive lands in the preamble, not the source"). So the WGSL of a helper-only module is embeddable as it is, for a module that needs no `enable`.
- F12. What the emitted text declares beyond the author's helpers. Measured on 2026-12-09 with `emitGlslFragment(module, 'fragment')`:
  - A helper named `mod` is emitted as `mod_` (Rule 3.4).
  - An `f64` helper adds `uniform highp sampler2D _fp64;` and the helpers `df64_twoSum`, `df64_quickTwoSum` and `df64_add`. `declares.bindings` lists `_fp64`, and the host binds it. The WGSL form adds `@group(0) @binding(0) var _fp64: texture_2d<f32>;`.
  - `countOneBits` adds a helper `_popcnt`.
  - A pair of mutually recursive helpers adds module variables `_rs_*` and a function `_rs_run`. WGSL adds `var<private> _rs_*`, `_err_stop`, `struct _Err` and `@group(0) @binding(1) var<storage, read_write> _err`.
  - A struct, a constant and every helper keep their authored names, and `declares` lists them.
- F13. The CPU. `compile().eval('under', [[0, 0, 0, 0.5], [1, 0, 0, 1]])` returns `[0.5, 0, 0, 1]` on the program of F1 (measured 2026-12-09). The CPU side has no header problem, and this proposal does not touch it.

### Proposal (not yet implemented)

P1. `CompileResult.glsl` gains one optional member, `library: string`. The type becomes `{ vertex: string; fragment: string; library?: string }`.

P2. `library` is present when all of these hold: no diagnostic has category `error`, the module has no function with a stage (`stageOf(f) === undefined` for every function), and the GLSL emit took the module. A module with a stage entry has no `library`. A module with only a compute entry has no `glsl` at all, as today.

P3. The text of `library` is the `source` of `emitGlslFragment(module)`, with one addition: the `precision highp <T>;` lines of the preamble for sampler types that have no default precision come first. It holds no `#version`, no `precision <p> float;`, no `precision highp int;`, no `#extension` and no `main`. It ends with a newline. A module with no declaration gives `''`.

P4. The host's contract has three parts. The compiler decides the text and takes no option (OD-3).

1. Before the pasted text, the host's shader declares `#version 300 es`, `precision highp float;` and `precision highp int;`. The text is then the same program that `glsl.fragment` holds.
2. The host supplies each resource the text declares. For a module that uses `f64` that is `_fp64` (F12). For a module with a uniform struct it is the block. `declares.bindings` of `emitGlslFragment` lists them, and `reflect()` gives the slots.
3. The host declares no name that the text declares (D7). The text spells some names that the author did not write (F12): `mod_`, `_fp64`, `df64_*`, `_popcnt`, `_rs_*`. `declares` lists the emitted names of the author's helpers, structs and constants. In the measured case it also listed `df64_*` and `_fp64`, but it did not list `_popcnt`. So `declares` is not a complete list of the names a host collides with (finding R3).

The contract does not hold for a source that needs a host symbol (`externFn`, `externVar`): `emitGlslFragment(...).requires` lists those, and `library` does not (D8).

P5. `glsl.vertex` and `glsl.fragment` stay as they are for every module, including a module with no entry (D2).

P6. A module whose preamble would carry an `#extension` line has no `library`, and `compile()` adds one `BACKEND` diagnostic of category `warning` (the existing code, as `compile.ts:229` does for a refused module). The text cannot hold the line (D5).

P7. No author-facing name, rule, diagnostic code, surface section or example changes. `Pack` does not change (D4).

### One example before and after

The helper of the issue (`repro.shade.ts`):

```ts
"use typeshade";
export function under(acc: vec4, c: vec4): vec4 {
  return acc + (1. - acc.a) * c;
}
```

Before, `compile(src).glsl`:

```ts
{
  vertex:   "#version 300 es\nprecision highp float;\nprecision highp int;\n\nvec4 under(vec4 acc, vec4 c) {\n  return (acc + ((1.0 - acc.a) * c));\n}\n",
  fragment: "#version 300 es\nprecision highp float;\nprecision highp int;\n\nvec4 under(vec4 acc, vec4 c) {\n  return (acc + ((1.0 - acc.a) * c));\n}\n",
}
```

After:

```ts
{
  vertex:   "…unchanged…",
  fragment: "…unchanged…",
  library:  "vec4 under(vec4 acc, vec4 c) {\n  return (acc + ((1.0 - acc.a) * c));\n}\n",
}
```

Host code before and after. The host owns a `#version 300 es` shader:

```ts
// before: a regex that knows the layout of TypeShade's header
const helpers = compiled.glsl.fragment.replace(/^#version[^\n]*\n(?:precision[^\n]*\n)*/, '');
// after
const helpers = compiled.glsl.library;
const fs = `#version 300 es\nprecision highp float;\nprecision highp int;\n${helpers}\nout vec4 o;\nvoid main() { o = under(vec4(0), vec4(1)); }\n`;
```

The regex of "before" removes `precision highp usampler2D;` too for a module that reads a `usampler2D` (F4, F5), and the pasted text needs that line. It leaves an `#extension` line in the text for a module that has one. The author's `"use typeshade"` source does not change.

## Why

The cause is F2 and F3. For a module with no entry, `compile()` returns two copies of a whole-module text that is not a program, and no member holds the declarations alone. The only way to the declarations is to cut a header whose layout is TypeShade's (F1). The backend already knows how to give the declarations apart from the header (F4). `compile()` is the call that the hosts of the issue use, and it does not give it.

### Alternatives

- A1. Change nothing; document `emitGlslFragment(compiled.module).source`. It costs no code. It is the cheapest alternative, and the finding of the issue shows that `compile()` is the call a host reads. It also drops the sampler lines (F5), which the host then reads from `preamble`. Rejected as the only answer; kept as a documentation item (What it touches). The cost of the chosen design is a second GLSL emit for a module with no entry only; the size of that cost is not measured (unknown, not zero).
- A2. An option such as `compile(src, { embed: true })`. The issue suggests it. OD-3 puts the choice in the compiler: the compiler knows from the module that no stage exists. Rejected.
- A3. Replace `vertex` and `fragment` for such a module with `{ library }` (a union type). It removes the two equal copies. See D2 for the reason it is not chosen.
- A4. Explicit `highp` on each declaration of the library text, so that the text means the same under any host default. See D3.

### Decisions

**D1. The name and shape. Recommended: `glsl.library?: string`.** The name says what the text is: the declarations of a module with no entry. A string is what the issue asks for. An optional member keeps the type of every reader of `vertex` and `fragment` unchanged. Alternatives: `glsl.embed`, `glsl.fragment` made `fragment-only`. Reversible: a name of a host-facing field, no release (OD-6).

**D2. What happens to `vertex` and `fragment`. Recommended: keep them.** OD-6 allows a break, so compatibility with a release is not the reason. The reason is that the two texts are the whole-module text that `glsl.ts:55-60` names as the inspection form, and F9 shows that tests and tools read it. The 60 or more readers would need a union narrowing (A3) for a text that is correct as an inspection form. The cost: a host that reads `vertex` of a module with no entry still gets a text that is not a program. The documentation of `CompileResult.glsl` says so, in the same sentence that names `library`. Risk if wrong: low. It can be reversed in a later change by removing the two members for such a module.

**D3. Precision. Recommended: the host declares `precision highp float;` and `precision highp int;`; the text carries no precision qualifier on its declarations.** Facts: the backend writes the default precision as a line, never as a qualifier on a declaration (F5, F7). A qualifier on each declaration (A4) changes the bytes of every function, parameter, local and struct member in library mode. It would still not cover an expression made of literals only, which takes the default precision (inference from the GLSL ES 3.00 specification, not measured here). So A4 costs bytes and does not give the guarantee. The contract of P4 is the one that `floatPrecision` already documents for `mediump` (`options.ts:44-52`): the host that declares `mediump` gets the arithmetic of `mediump`, which the option's comment describes as a host's decision. The cost: a host that declares `mediump int` (the default of a fragment shader) runs 32-bit integer helpers at the range of `mediump`. The documentation of `library` states the two lines. Cost recorded; no entry is reversed.

**D4. `Pack.glsl`. Recommended: no change.** F8: the manifest has no `glsl` for a module with no entry, so no field has the problem. A host that packs a module for the runtime does not paste helpers. If a later need appears, `Pack` follows in its own proposal; this one does not guess it.

**D5. A directive. Recommended: no `library`, and one warning (P6).** An `#extension` line must precede every non-preprocessor token of the host's shader, so the pasted text cannot hold it. F6 says `multiview` is the only directive and that a source cannot reach it. `docs/use-typeshade-surface.md:7127-7128` agrees: `multiview` is "still unspellable from a `"use typeshade"` source". The implementation still checks that claim with a test on `emitGlslFragment` of a module that declares `multiview`. If the claim holds, P6 is a guard that no source reaches today. If it does not hold, the warning is the word that OD-13 asks for.

**D6. The sampler lines. Recommended: they ride first in the text (P3).** A host that declares nothing for `usampler2D` gets a compile error from the driver, and it must read `preamble` of `emitGlslFragment` to learn why. The text carries what its own declarations need, as the rule of `fragment.ts:1-21` asks. Cost: a host that had declared another precision for the same sampler type has it replaced from that line on. Reversible. Alternative: no sampler line in the text and a documented list; rejected for the reason of F4.

**D7. Name collisions. Recommended: nothing now; recorded as a cost.** The host's shader may declare a name that the helpers declare. An override is a macro (F6), so a name such as `tint` rewrites each use of `tint` in the host's code after the paste. A host that needs the list of names reads `emitGlslFragment(compiled.module).declares` (`fragment.ts:29-47`, "Names are the emitted spellings, so they are the ones a host actually collides with"). A prefix or a rename option would put a new option and a new spelling rule in the compiler. This proposal does not add them. A later proposal may. The review (R3) shows that `declares` is not a complete list: it misses `_popcnt`. The implementation either completes the list in the same change or the documentation says that it is partial. This is a bug-fix question for `emitGlslFragment` and needs no owner decision.

**D8. A host symbol. Recommended: `library` is absent when the module has a host-provided symbol, with one warning.** `emitGlslFragment(...).requires` lists a symbol that the text uses and does not define (`externFn`, `externVar`; `EmitFragment.requires`, `src/core/fragment.ts:62`). A host that pastes `library` gets no list. The two alternatives: `library` stays and the documentation sends the host to `requires`, or `library` stays and `compile()` adds a `requires` member. The draft did not address this. It is recorded here as a decision for the owner (Q6).

**D9. WGSL and the CPU. Recommended: no change.** F11 and F13 show that `compile().wgsl` has no header and that `eval` has no header problem. A WGSL host that needs an `enable` line, or that collides with `_fp64`, `_err` or `_rs_*` (F12), reads `emitFragment(module)`. The documentation says so (What it touches).

### Where `library` is the right tool, and where it is not

- A `"use typeshade"` file that needs the helpers of another file imports it (Rule 3.9, `changes/0022-shader-imports.md`, "What a file may import"; `changes/0076-common-modules.md`). The compiler links one program. `library` is not for this case.
- A host that has no TypeShade at run time and pastes helpers into its own GLSL ES 3.00 shader uses `library` (this proposal), or `emitGlslFragment(compiled.module)` today.
- A host that needs `declares`, `requires`, an `#extension` line, a stage scope or a module with entries uses `emitGlslFragment`. `library` gives none of these (F10, D5, D8).
- A host of WGSL uses `compile().wgsl` for a module with no entry and `emitFragment(module)` for the rest (F11).

### Owner's decisions

The proposal rests on these entries of `docs/owner-decisions.md` and reverses none.

- OD-3 (the compiler's work is not pushed onto the author): the compiler decides from the module that no stage exists, and no option is added (A2). The host's contract of D3 is two lines that any fragment shader of GLSL ES 3.00 has to declare already. This is a cost the proposal records, and it asks nothing of an author.
- OD-6 (nothing is released): the type of a host-facing field may change without a warning release. The proposal does not rely on it (D2).
- OD-9 (a program need not translate one-to-one): the library text is not the text of any stage, and the compiler decides its form. The sampler lines of D6 are an example.
- OD-11 (a missing WebGL2 feature is TypeShade's work): not used. No WebGL2 feature is missing; the proposal adds none and drops no tier.
- OD-14 (what stays with the owner): a host-facing member is not an author-facing name (`docs/language-design.md` §2.1). `names` is `[]`. The proposal adds no construct and no spelling that an author writes. D1 and D6 are choices of meaning for a host. The entries do not answer them, so the owner decides them with this proposal.
- OD-17 (the agent decides a merge): the merge of this proposal follows the rules of OD-14, change 4, after the owner answers D1 to D7.

Check against every entry, by the independent review (R-OD). "Not touched" means that the proposal has no step that the entry governs.

| Entry                                      | Result                                                                                                                                                                          |
| ------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| OD-1, OD-2, OD-5, OD-7, OD-8, OD-10, OD-12 | Not touched. The proposal changes no form that an author writes.                                                                                                                |
| OD-3                                       | Rests on it. No option, no new construct (A2). The host's contract of P4 is a cost, recorded in D3 and D7.                                                                      |
| OD-4                                       | Rests on it. The example before and after is in the text, and the questions below show the options with their costs.                                                            |
| OD-6                                       | Used only to say that a host-facing type may change. D2 does not rely on it.                                                                                                    |
| OD-9                                       | Rests on it. The library text is not the text of any stage, and its form is the compiler's. The preamble stays data, so a change of the header layout does not break a host.    |
| OD-11, OD-15                               | Not touched. No WebGL2 feature is missing, and no tier is dropped. The text is for the WebGL2 tier.                                                                             |
| OD-13                                      | The draft's D5 and D8 follow its sentence: a form that the text cannot hold is not dropped with no word. `library` is absent and `compile()` says why.                          |
| OD-14                                      | A host-facing member is not an author-facing name, but no entry answers its spelling, so the owner decides it (Q2). The words of the warnings of D5 and D8 are the agent's.     |
| OD-16                                      | Not touched. The entries that this proposal meets have no new cost to record.                                                                                                   |
| OD-17                                      | The merge follows OD-14, change 4, after the owner answers the questions.                                                                                                       |
| OD-18                                      | The implementing pull request measures the bundle of `compile.ts` and raises its budget to the measured number if needed. The proposal does not shape the change to save bytes. |

No conflict between two rules or principles was found. The principle "ordinary TypeScript first" of `docs/roadmap.md` is not touched, since no author syntax changes.

## Questions for the owner

Each item gives its action, its reason, its risk and whether it can be undone. The recommendation is first in each item. `names` stays `[]`: no item adds a name that an author writes (OD-14).

1. Option for the host. Action: add `glsl.library` to `CompileResult` (D1, P1 to P7), with the contract of P4. Reason: `compile()` is the call that the host reads, and the regex of the issue breaks on `#extension` and on sampler lines (F4, F5). Risk: one more member to document and to keep (low), and the cost of a second emit that no one measured. Undo: yes, before a release (OD-6); after a release it is a removal that breaks a reader. Alternatives. A1: change no code and document `emitGlslFragment(compiled.module)`; it costs no code, and it gives `declares`, `requires`, a stage scope and `#extension`, which `library` does not. A2: a `compile()` option `{ embed: true }`; rejected under OD-3 (the compiler knows from the module that no stage exists). A separate function `compileLibrary(src)` is a new export for the same text and is not recommended.
2. The name of the member (D1). Action: `library`. Reason: it says what the text is. Risk: low; `fragment` would clash with the stage word. Undo: yes before a release. Alternatives: `embed`, `declarations`.
3. `vertex` and `fragment` of a module with no entry (D2). Action: keep both, unchanged. Reason: at least 60 files read them (F9). Risk: a host that reads them still gets two equal texts that are not programs. Undo: yes, by a later change.
4. The precision contract (D3). Action: the host declares `precision highp float;` and `precision highp int;`, and the text carries no precision qualifier on its declarations. Reason: a qualifier on every declaration changes every byte and does not cover an expression of literals. Risk: a host with `mediump int` (the default of a fragment shader, not measured) runs 32-bit integer helpers at that range. Undo: yes.
5. The sampler lines (D6). Action: `precision highp <T>;` lines for the sampler types that need them come first in the text. Reason: without them the driver refuses the text, and the regex of the issue drops them (F4). Risk: the lines replace a host's own precision for that sampler type from that line on. Undo: yes.
6. A host symbol (D8, new in this review). Action: when the module uses `externFn` or `externVar`, `library` is absent and `compile()` adds one warning. Reason: a host that pastes the text gets no list of the symbols it must supply, and `requires` is not in `library`. Risk: a module with an extern has no `library`, and the host then uses `emitGlslFragment`. Undo: yes. Alternative: keep `library`, and document `requires` of `emitGlslFragment`.
7. WGSL (D9, new in this review). Action: no change. Reason: F11. Risk: a WGSL host that needs an `enable` line reads `emitFragment`. Undo: not applicable.

D4 (`Pack.glsl`) and D5 (an `#extension` line) need no owner decision: the first changes nothing, and the second adds a warning whose words are the agent's (OD-14, change 3).

## Why the compiler cannot do it

Not applicable: the proposal adds no author-facing name, rule, diagnostic code or surface form. The compiler does the work: it decides the library text from the module (OD-3).

## What it touches

- Export `CompileResult` (`src/compiler/ts/compile.ts:62`, `src/__api__/surface.md:975`): the member `glsl` gains `library?: string`. `bun run bake:api-surface` bakes the line again, and the doc comment of the member says when `library` is present (P2), what it holds (P3) and the host's two lines (P4).
- `compile()` (`compile.ts:206-232`): for a module with no stage entry, it calls `emitGlslFragment(module)`, prepends the sampler lines, and adds the text as `library`. `compile.ts` has 290 lines; the limit of 400 holds. `emitGlslFragment` lives in the module that `compile.ts` already imports (`glsl.js`), so no new module enters the bundle.
- `docs/`: `docs/use-typeshade-surface.md` and `docs/dx.md` do not name `emitGlslFragment` or `emitFragment` (searched 2026-12-09 with `grep -rln`; only `src/`, `src/__api__/surface.md` and `docs/HISTORY.md` name them). The implementing pull request adds one paragraph that names `emitGlslFragment` and `emitFragment` as the route for `declares`, `requires`, `#extension`, a stage scope and a module with entries, and the table of "Where `library` is the right tool".
- CLI and editor: none. `src/cli/` writes no GLSL (`grep glsl src/cli/*.ts` finds no production hit), and the language service reads no `glsl` member. The ambient library has no `CompileResult` (no file of `src/language-service` names it). The site and the editor owe only the rows of `downstream`.
- `AUTHORING.md` (lines 34-35 and 297-335): "`glsl` is `{ vertex, fragment }` … for a module that has a vertex and a fragment entry point" gains the sentence on `library`.
- Rules, surface sections, codes, examples and names: none (`rules: []`, `surface: []`, `codes: []`, `examples: []`, `names: []`). The member is host-facing, so no change to `src/__api__/author-names.md`.
- Tests. Held by tests, not comments:
  1. The example of this file: `library` equals the text of F1 without its header. A test of a source with no entry reads `compile()` only. The language service reads no `glsl`, so `bothTake` does not apply; `src/both-halves-policy.test.ts` fails a file that names a `TS8xxx` code and does not read the language service, and this file names none.
  2. The invariant: for a module with no entry and no sampler line, `glsl.fragment === '#version 300 es\nprecision highp float;\nprecision highp int;\n\n' + library`.
  3. A module that reads a `texture_2d<u32>` has `precision highp usampler2D;` first in `library`.
  4. A module with an override keeps the three lines of F6 in `library`.
  5. A module with a `@fragment` entry has no `library`. A module with only a `@compute` entry has no `glsl`.
  6. The guard of D5, on `emitGlslFragment` of a module with `multiview`.
  7. Composition on the compile gate (`compile gate (Tint + WebGL2)`): the text of item 1 inside a host shader that declares the two lines of P4 compiles and links on WebGL2.
  8. The route that exists today, read from source: for the program of F1, `emitGlslFragment(compile(src).module)` has `preamble` of three lines and `[...preamble, '', source].join('\n') === glsl.fragment`. `src/core/fragment.test.ts` holds this on hand-built IR modules only (R4).
  9. The contract of P4 part 3: for the programs of F12, every name that `declares` lists is a name of the text, and a test pins `_popcnt` in or out of `declares` (R3).
  10. D8: a module with an `externFn` has no `library` and has one `BACKEND` warning.

### Draft impact estimate

Known: one optional member, one branch of `compile()`, one doc paragraph in `AUTHORING.md`, one baked line of `surface.md`, the tests above. Estimated, with no measurement: a small code change. Unknown, not zero: the size of the added bytes in the bundle that holds `compile.ts` (OD-18 and the rule of the bundle budget in `CLAUDE.md` apply; the implementing pull request measures with `bun scripts/bundle-boundary.ts` and reports it), and the time of the second emit for a module with no entry. Effort and schedule are not estimated. Decisions to resolve before acceptance: D1 to D7.

### Independent review record

Reviewer: a Claude Code agent, Sonnet, which did not write the draft. Date: 2026-12-09, UTC. Revision reviewed: `5a2cbf938` (the draft of the first commit) on `origin/main` at `1735215e`. The reviewer re-measured the facts with `bun` scripts that call `compile()`, `emitGlslFragment` and `emitFragment`, and read each cited file and line. The author (the Opus agent that wrote the draft) is archived, so the reviewer also made each fix below, and the owner or the orchestrating session can reverse any of them.

Verified as stated: F1, F3, F4, F5, F8, the line of `compile.ts:227`, the 290 lines of `compile.ts`, and F6 (now also backed by `docs/use-typeshade-surface.md:7127-7128`). F7 stays an inference of the GLSL ES 3.00 specification, not measured.

Findings and answers.

- R1. F2 gave a wrong mechanism ("the stage scope selects nothing"). `stageScope` returns `null` for a stage with no entry, and `null` means the whole module. Fixed in F2.
- R2. The draft did not say anything about WGSL or the CPU, and the brief asks for both. Fixed: F11, F13 and D9. Result: `compile().wgsl` of a module with no entry has no header, so no change is proposed for WGSL.
- R3. The contract of P4 was two lines, and the text declares more: `mod_`, `_fp64` and `df64_*`, `_popcnt`, `_rs_*`, and in WGSL `_err`, `_Err` (F12). `declares` of `emitGlslFragment` listed `df64_*` and `_fp64` but not `_popcnt` in the measured case. Fixed: P4 has three parts, and D7 states that `declares` is partial. Kept open: the completion of `declares` is an implementation item (test 9). The reviewer did not check whether `declares` misses other compiler helpers.
- R4. `src/core/fragment.test.ts` holds the byte equality on hand-built IR modules, and no test reads it from `"use typeshade"` source. Fixed: test 8 added.
- R5. A host symbol (`externFn`, `externVar`) is in `requires` and not in `library`. Fixed: D8, test 10, Q6.
- R6. The draft did not say when `library` is the right tool. Fixed: the section "Where `library` is the right tool, and where it is not". F10 shows that a module with entries gives no helper text through `emitGlslFragment` either, so P2 removes no working path.
- R7. The questions for the owner were not one numbered list, and the check against the entries named six of eighteen. Fixed: the table of R-OD and "Questions for the owner". No conflict between two rules or principles was found.
- R8. The strongest argument against the proposal: `emitGlslFragment(compiled.module)` already gives the header-less text and more (`declares`, `requires`, `preamble`, a stage scope), so `library` duplicates a part of it and adds a member that a host reads next to it. The draft's answer holds in part: `compile()` is the call that the host reads, and the sampler lines are easy to lose. Kept, with the argument shown to the owner as the alternative A1 in Q1. The reviewer does not decide it.
- R9. Not measured, and kept open: the cost of a second emit and the bytes of the bundle (the draft says so); the `mediump int` default of a fragment shader (F7); the claim that a module with only a compute entry has `glsl: undefined` (the reviewer's probe was refused by `TS8020` before it reached the emit, so it is not re-verified); the cause of F10; the 60-file limit of F9.

Checks that the reviewer ran, on 2026-12-09, with `bun` 1.4.4 on `main` at `1735215e`: the probes behind F10 to F13, and the line reads above. The documentation checks of this commit (`bun run docs:impact`, `bun run docs:refs`, `bun scripts/changes.ts`) are recorded in the pull request.

### Approval and plan record

- Decision: the owner answered Questions 1 to 7 on 2026-12-09 with "추천대로". The orchestrating session showed each question in the conversation with its recommendation first, the host code before and after, and alternative A1 with the fact that `emitGlslFragment` is already a public export. It wrote this record. The recommendation shown for each question is its Action above.
- What the answer decides: (1) `CompileResult.glsl` gains `library?: string` (P1 to P7); (2) the name is `library`; (3) `vertex` and `fragment` stay unchanged for a module with no entry; (4) the host declares `precision highp float;` and `precision highp int;`, and the text carries no precision qualifier; (5) the sampler precision lines come first in the text; (6) a module with `externFn` or `externVar` has no `library` and `compile()` adds one warning; (7) WGSL does not change.
- Names: the answer covers the host-facing member `library` (OD-14). No author-facing name is added.
- Evidence: this pull request, #2163. The merge with `status: accepted` records the acceptance (OD-14, change 4).
- Approved revision: the text of this pull request at its merge. The orchestrating session reads the final head.
- Scope: P1 to P7 with the seven answers. D4 (`Pack.glsl`) changes nothing. The open items of R9 stay open and the implementation measures them.
- Responsibilities and dates: a new session implements the proposal. No date is agreed.
- Plan: the implementation plan below. The implementing pull request says `Change: 0176`, measures the bundle (OD-18) and the cost of the second emit, and the merge report shows one example before and after.

### Implementation plan

1. Write the tests of items 1 to 6 first. They fail on `main`.
2. Add `library` to `compile()` and to the type of `glsl`. Bake the surface (`bun run bake:api-surface`).
3. Edit `AUTHORING.md`. Run `bun run docs:impact` and `bun run docs:refs`.
4. Add the compile-gate case of item 7.
5. Measure the bundles. Report the numbers and the second emit.

Each pull request says `Change: 0176` and stays inside what the front matter declares.

### Configuration and validation record

This record does not yet apply. Delivery will require the evidence below, at the delivered configuration: the commits and pull requests, the tests of the plan, `bun run docs:impact`, `bun run docs:refs`, `bun scripts/changes.ts --base origin/main`, the type check, the lint, the format check, the bundle check and the compile gate. Functional validation (the tests and the gate) and the document audit (`AUTHORING.md`, `surface.md` and this file match the delivered code) are recorded apart. No result exists yet.

Checks that ran for this draft, on 2026-12-09, over `origin/main` at `1735215e`: the probes of F1, F5 and F9 (`bun` scripts that call `compile()` and `emitGlslFragment`). The checks of this file (`bun run docs:refs`, `bun run precommit`, the format check) are recorded in the pull request.

## What it owes downstream

Expected work. Responsibilities are not assigned.

- `typeshade.github.io`: the page of `CompileResult` and the guide page that mirrors the `compile()` outputs of `AUTHORING.md` describe `glsl` as `{ vertex, fragment }`. Each gains the member `library`. Not searched in this session; zero hits would not be evidence of absence. The repository records 0176 in `compiler-changes.md` when its pin moves past it.
- `vscode-typeshade`: the skill's text on `compile()` outputs, if it names `glsl.vertex` and `glsl.fragment` as the only GLSL output. Not searched.
- `radiance`, `typenn`, `typecv`, `typeaudio`: no work is expected. They are not searched. A host that strips the header of `glsl.fragment` with a regex keeps working, because `vertex` and `fragment` do not change (D2). It may move to `library`.
- The reporter of #2161 replaces its regex with `compiled.glsl.library` and declares the two lines of P4 in its host shader.
