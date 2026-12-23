---
id: '0210'
title: A host gives a texture, a sampler or a buffer a fixed slot with the `resources` option of `compile()`
status: draft
rules:
  - '6.1'
surface:
  - 1
  - 15
  - 68
exports:
  - CompileOptions
  - ResourceDeclaration
exports-removed: []
codes: []
examples: []
names: []
downstream:
  - repo: typeshade.github.io
    what: The guide on resources and bind groups shows the layout file for modules that share a group. The API page of ResourceDeclaration gains the two members. Not searched. compiler-changes.md records 0210
  - repo: vscode-typeshade
    what: No code. The skill's text on resources gains the layout file and one line on the option. Not searched. compiler-changes.md records 0210
---

<!-- doc-refs: skip-file — the examples import shader files that this tree does not have -->

**Document control**

| Field                         | Record                                                                                                                                                                                         |
| ----------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Identity and status           | Change 0210, `draft`. On 2026-12-23, `main` holds 0208 as its highest number, and the open pull request #2925 holds 0209.                                                                      |
| Date and attribution          | 2026-12-23, KST (authorship). Written by an agent session for issue #2941, which the owner opened on the same day.                                                                             |
| Applicability / Effectivity   | `src/compiler/ts/bindings.ts`, `src/compiler/ts/resources/check.ts`, `src/compiler/ts/compile.ts`, `src/core/sampler-declaration.ts`, surface §1, §15 and §68. No release version is assigned. |
| Review baseline               | `main` at `fb32f0da`. Each "Measured" line ran at that commit on 2026-12-23, with Bun. The WebGPU lines ran in Chromium 159 on SwiftShader.                                                    |
| Review and revision authority | The pull request of the branch `claude/proposal-fixed-slots`. Git records the revisions.                                                                                                       |

**Measured** is the output of a run at the baseline. **Fact** is read in the tree at the baseline. **Inference** is a
conclusion from them. All other text of "What changes" is a proposal.

## What changes

### The case of the issue has a solution today

The two modules of issue #2941 can share group 1 with no change to the compiler. There are two ways, and WebGPU takes both
(Measured, F1 to F4).

**Way 1, one entry file.** The two stage files stay as they are. A third file re-exports the two entries, and the host
compiles that file:

```ts
// scene.shade.ts
'use typeshade';
export { vs } from './vs.shade.ts';
export { fs } from './fs.shade.ts';
```

**Way 2, a layout file.** The host still compiles two modules. The `declare` lines move to one file, and each stage file
re-exports it with `export *`:

```ts
// layout.shade.ts
'use typeshade';
export interface Camera { matrix: mat4x4; }
export declare const camera: group<1, uniform<Camera>>;
export declare const image: group<1, texture_2d<f32>>;
export declare const imageSampler: group<1, sampler>;
```

```ts
// fs.shade.ts
'use typeshade';
import { image, imageSampler } from './layout.shade.ts';
export * from './layout.shade.ts';

@fragment
export function fs(uv: location<0, vec2>): location<0, vec4> {
  return textureSample(image, imageSampler, uv);
}
```

With both ways, `camera`, `image` and `imageSampler` take the slots 0, 1 and 2 of group 1 in each module. Way 2 is not a
coincidence of the implementation: Rule 3.9 says that a module holds what it re-exports, and Rule 6.1 numbers the
bindings in source order.

The `export *` line is necessary. A stage file that only imports the layout file collides as before, because the module then
holds only the bindings that it reads (F5).

### What has no solution today

The two ways give slots that TypeShade numbers. They do not give a slot that something else fixed:

- An engine has a bind group layout of its own, and the texture is at slot 5 with a gap before it.
- The host keeps a list of slots, and its build overwrites the slots of the compiled module with that list. Issue #2358,
  item 5, reports such a build script.

A `uniform` and a `storage` take such a slot in the call form. A texture and a sampler do not. Change 0190, Decision 2,
says that "a host that needs a fixed slot keeps the sketch form", and that is not true for them.

### The proposal

1. Surface §68 documents the two ways, and `TS8023` names the layout file as a remedy (D8).
2. The option `resources` of `compile()` takes `binding`, and `group` as a check. Change 0181 made this option for what the
   host declares about a binding, by name.

```ts
// Before. compile() has no way to state the slot. The host edits the compiled module.
const r = compile(fragmentSource);
const module = {
  ...r.module,
  bindings: r.module.bindings.map((b) => ({ ...b, ...SLOTS[b.name] })),
};
const wgsl = emitModule(module);
//   @group(1) @binding(0) var image: texture_2d<f32>;       r.wgsl, which collides with camera
//   @group(1) @binding(1) var imageSampler: sampler;
```

```ts
// After. The shader file does not change.
const r = compile(fragmentSource, {
  resources: {
    image: { group: 1, binding: 1 },
    imageSampler: { group: 1, binding: 2 },
  },
});
//   @group(1) @binding(1) var image: texture_2d<f32>;       r.wgsl
//   @group(1) @binding(2) var imageSampler: sampler;
```

The entry of a texture or a sampler still takes what it takes today: `image: { binding: 1, format: 'rgba8unorm' }`.

### Decisions

**D1. The slot.** `binding` fixes the slot of the named binding inside its group. It works for each kind of binding: a
uniform, a storage buffer, a texture, a storage texture and a sampler. `reflect()`, `module.bindings`, the WGSL and
`packModule()` all carry the fixed slot. A compile that names no slot gives the bytes of today.

**D2. The group stays in the source.** Change 0190 put the group in the type, and its S5 rejected a compile option for the
group, because the source then does not say where its bindings are. So `group` in the option is a check and never moves a
binding. It may be left out. A `group` that differs from the group of the source is refused. A binding with no `group<G, T>`
is in group 0 (Rule 6.1), and `group: 1` for it is refused too, with the line to write.

**D3. A partial map.** The binding reads as if the source stated the slot in the call form. The compiler goes through the
bindings of a group in source order, with one counter:

- A named binding takes its slot. The counter then stands after that slot, if it was not past it already.
- A binding that the option does not name takes the next slot of the counter, and skips each slot that the option names.

So a binding with no name in the option never meets a named one. The example of the issue also works with
`{ image: { binding: 1 } }` alone: `imageSampler` takes slot 2. A call-form binding with a slot in the source keeps the
rule and the collision error of today.

The compiler sees one module at a time. It cannot see that a slot it chose collides with the other module. The
documentation therefore says: name each binding of a group that two modules share, or use a layout file.

**D4. The call form.** For `uniform<T>({ group, binding })` the source states the slot. The option may repeat it. A
different number is refused, because two statements of one slot have no single meaning (OD-13). A call form with no
`binding` takes the slot of the option, as a `declare` does.

**D5. The errors.** Each one is an `error`, so the result has no `wgsl`. The codes exist, and the agent chooses the final words
(OD-14, change 3).

| Case                                                           | Result                                                                                                                                                                                    |
| -------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| An unknown name                                                | `TS8022`, as today. The list names every binding, not only the textures and samplers.                                                                                                     |
| Two bindings on one slot (two names, or a name and a call)     | `TS8099`, the text of today: `@binding(1) in group 1 is used by "image" and "imageSampler".`                                                                                              |
| `binding` or `group` is no whole number from 0 to 2147483647   | `TS8003`: `resources gives 'image' the slot 1.5. A slot is a whole number from 0 to 2147483647.` The range is that of the call form (surface §1).                                         |
| A slot over the limit of the device                            | No compile error, since the compiler does not know the device. The runtime refuses the pipeline by name (change 0051). A host with its own pipelines gets the error of WebGPU.            |
| A binding of the compiled file that no entry reaches           | Accepted. The module holds the binding, and it takes the slot.                                                                                                                            |
| A binding of an imported file that the module does not hold    | `TS8022`, with its own reason: `'camera' is declared in "layout.shade.ts", but nothing in this module reads it, so the module does not hold it. Remove the entry, or re-export the file.` |
| A binding of an imported file or package that the module holds | Accepted, by the name of its declaration. A program has one binding of a name (`TS8023`), so the name is enough. An alias (`import { camera as cam }`) is not the name.                   |
| `group` differs from the group of the source                   | `TS8003`: `resources puts 'image' in group 2, and the source puts it in group 1. The group is part of the type: write "declare const image: group<2, …>", or remove "group".`             |
| `binding` differs from the call form                           | `TS8003`: the text names both numbers.                                                                                                                                                    |

Cost of the first row: a host that holds one table for all its modules must pass each module the entries that it has. With
a layout file each module has all of them, and one table fits all.

**D6. The bindings that the compiler makes.** They are `_console` (Rule 6.11), the `_fp64` guard and `_atomicLog` (change
0194). Each takes a slot of group 0 after the highest slot of the module's own bindings (F7). That rule stays, and it runs
after the slots are fixed, so these bindings never meet a fixed slot of the module. The option does not name them:
`_console` in the option is an unknown name. The compiler makes no sampler binding.

Between two modules that share group 0, such a binding can meet a binding of the other module. A layout file gives each
module the same highest slot, so the `_fp64` slots agree, and one texture serves both. Two modules that both record the
console need two buffers on one slot, and that does not work. Way 1 has one buffer. A shared group other than 0 has no such
binding.

**D7. GLSL and WebGL2.** The GLSL holds no group and no slot: the host finds a block and a sampler by name. The option does
not change one byte of it, and the case of the issue has no collision there. `reflect()` reports the fixed slot on each
target, because one manifest serves both. The WebGL2 tier of `typeshade/runtime` gives units in its own count (change
0190), so a high slot costs no unit.

**D8. The diagnostic of two declarations.** Way 1 fails when both stage files declare the same binding, for example both
declare `camera`. The text of today says "rename one", which gives two bindings for one resource. It becomes:
`Binding "camera" is declared in both "vs.shade.ts" and "fs.shade.ts". A program is one module, and the host knows a
binding by its name. To share it, declare it in one file and import it in the other; for two resources, rename one.`

**D9. The ways to reach the option.**

| Route                                           | Fixed slots by the option                            | The two ways of today |
| ----------------------------------------------- | ---------------------------------------------------- | --------------------- |
| `compile()`                                     | Yes.                                                 | Yes.                  |
| `packModule(compile(…).module)`, `packJson()`   | Yes, since the module carries the slots.             | Yes.                  |
| The Vite plugin and the import of a `.shade.ts` | No. The plugin has no `resources` (change 0181, O2). | Yes.                  |
| The command `tshc`                              | No. `tshc emit` (change 0192) is not implemented.    | Yes.                  |
| `typeshade/runtime`                             | It reads the slots of the manifest.                  | Yes.                  |
| The IR builder, `module()`                      | Not needed: a binding states its group and slot.     | Not needed.           |

A page that imports a `.shade.ts` and draws with `typeshade/runtime` does not need a fixed slot. `render({ vertex, fragment })`
takes two entries of one program, and the host gives resources by name. So the pair is in one module, as in way 1, and
the slots agree. A page that takes `program.wgsl` from the import and makes its own pipelines uses a layout file. This
change therefore adds no option to the plugin and none to the command.

**D10. The editor.** The editor reads the shader file and does not see the option (surface §15 says this of a format). It
takes the same programs: no refusal of D5 is a refusal of the source, except the new text of `TS8023`, which both halves
show. The hover shows the slot that the file gets when it is compiled alone (F8). That is already not the slot of way 1.
Surface §15 says that `reflect()` gives the slot of a compile.

## Why

Facts, measured at `fb32f0da`. The sources are those of the issue.

| Fact | Program                                                          | `camera` | `image` | `imageSampler` | WebGPU, one explicit layout of three entries |
| ---- | ---------------------------------------------------------------- | -------- | ------- | -------------- | -------------------------------------------- |
| F1   | Two modules, as in the issue                                     | 0        | 0       | 1              | Refused                                      |
| F2   | Way 1: one entry file that re-exports `vs` and `fs`              | 0        | 1       | 2              | Accepted                                     |
| F3   | Both stages in one file                                          | 0        | 1       | 2              | Not run; the bindings are those of F2        |
| F4   | Way 2: two modules, each with `export *` of the layout file      | 0        | 1       | 2              | Accepted                                     |
| F5   | Two modules that import from the layout file, with no `export *` | 0        | 0       | 1              | Not run; the bindings are those of F1        |

What each way costs:

| Way                 | WGSL                                                                      | GLSL                        | What the author must know                                                                                                                                  |
| ------------------- | ------------------------------------------------------------------------- | --------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------- |
| One entry file (F2) | One text of 517 characters, in place of 294 and 223.                      | The same bytes as separate. | The order of the re-exports gives the slots: with `fs` first, `image` is 0 and `camera` is 2. Each pair is one compile. Two files cannot declare one name. |
| One file (F3)       | The same as one entry file.                                               | The same.                   | The two stages are no longer two files.                                                                                                                    |
| Layout file (F4)    | 393 and 316 characters, in place of 294 and 223: the unused declarations. | The same bytes as separate. | The line `export *` in each stage file. If it is missing, nothing reports it at compile time (F5).                                                         |

More facts:

- F6. The declarations of a layout file stay under `mangle()` and `obfuscate()`, with the same slots. The host view of a
  stage file then also lists each binding of the layout file. Those that are no host resource are `never`.
- F7. A module with a texture at slot 0 and a uniform at slot 7 of group 0 gets `_fp64` at slot 8. `_console` and `_atomicLog`
  follow the same rule.
- F8. The hover on `image` in the fragment file says `uniform resource at @group(1) @binding(0)`.
- F9. The call form of a texture gives `TS8004` and `TS8022`, as the issue says.
- F10. `resources: { image: { group: 1, binding: 1 } }` is `TS8003` today: "which takes only 'format'".

### The designs that were compared

**1. An option of `compile()`. Recommended, as two members of `resources`.** The host writes its table once. The shader file
does not change, and no name joins the language.

The issue spells it `bindings: { image: { group: 1, binding: 1 } }`. The meaning is the same. The proposal uses `resources`
because that option already maps a binding name to what the host declares, with the check of an unknown name. A second
option would give one texture two entries in two tables. Cost: `resources` says today that it does not change the WGSL, and
that a buffer takes no entry. Both sentences change. Question 2 asks.

It has the shape of `externs` of change 0209 (draft): an option of `compile()`, a record by the name in the shader file, and
an error for a name that the module does not have.

**2. A call form, `const image = texture_2d<f32>({ group: 1, binding: 1 })`. Not recommended.**

```ts
const image = texture_2d<f32>({ group: 1, binding: 1 });
const imageSampler = sampler({ group: 1, binding: 2 });
```

- Rule 1.8: "A construct must not be written as a call of a function whose only role is to carry it". A binding is
  described by its type. Change 0190 states the same against its S4.
- OD-3: the language gets about twenty new call forms, one for each type of texture and sampler.
- Surface §1: product code uses `declare`. This form moves an author away from it.
- For it: a fixed slot is visible in the source, in the hover and on each route of D9.

**3. A slot in the type, `group<1, texture_2d<f32>, 1>`. Not recommended.** It obeys Rule 1.8, it adds no name, and the hover
and each route see it. But it adds a form to the language, it writes the numbers of one host into the shader file, and
change 0190, Decision 2, decided against a slot in the type. If the owner wants the slot in the source, this form is better
than design 2.

**4. One compile of several stage modules into one layout. Not needed.** One entry file does this today (F2).

**5. A layout that comes from the `reflect()` of the other module. Not recommended as a feature.** The second compile would
depend on the first, and a change of the first moves the slots of the second. A host that wants it can compute
`resources` from `reflect()`.

**6. No option, and the documentation alone.** This solves the example of the issue at no cost. It leaves a texture at a
slot that something else fixed with no form, and the build script of #2358 stays. It is the alternative of question 1.

## Owner's decisions

The proposal rests on these entries of `docs/owner-decisions.md`, and it reverses none.

- OD-3: the author learns no new form. The slot is a fact of the host, and the compiler cannot know it.
- OD-4: the example before and after, and the designs with their costs, are above.
- OD-11: the option is accepted for a program on each tier. GLSL needs no slot (D7).
- OD-13: two statements that differ are refused with the reason, and no entry is dropped with no word (D2, D4, D5).
- OD-14: the option is a new form of the host API, so the owner decides. The words of the diagnostics are the agent's.
- OD-20: the two members carry TSDoc.
- OD-21: the slots are fixed in the build. The browser does nothing for them, and `typeshade/runtime` does not grow.

### Questions for the owner

1. The option. Recommended: accept it, beside the documentation of the two ways of today. Reason: a texture at a slot that
   an engine fixed has no form today, and a host edits the compiled module with no check. Risk: the slots are then in two
   places, the host and the source order, and a partial map can still collide between two modules (D3). Alternative: the
   documentation and the new text of `TS8023` only, if your host can read the slots from `reflect()`. It can be undone
   before a release (OD-6).
2. The name. Recommended: `binding` and `group` as members of `resources`. Reason: one table by binding name. Risk: the option
   that did not change the WGSL now does. Alternative: a separate option `bindings`, as the issue spells it, with the same
   rules. It can be undone before a release.
3. The group. Recommended: the option checks the group and does not move a binding (D2). Reason: change 0190 put the group in
   the source. Risk: a shader file of someone else, with no `group<G, T>`, cannot move to group 1 without an edit.
   Alternative: the option may move a binding that has no `group<G, T>`. It can be undone, and it can be added later
   without a break.

## Why the compiler cannot do it

The proposal adds no author-facing name and no form of the language. It adds two members of a host option.

The compiler does what it can: it numbers the slots, and with one entry file or a layout file the numbers of two stages
agree. It cannot know a number that an engine chose, and in a compile of one module it cannot see the other module.

## What it touches

- Rule 6.1: the sentence on the slot gains "unless the host fixes it with the `resources` option of `compile()`". Rules 1.8, 6.11
  and 11.10 hold as they are. The manifest keeps its fields and its schema number.
- Surface §1: the paragraph on the counter, with D3 and a pointer to §68. Surface §15: the section on `resources`, with the two
  members, a buffer as a key, the errors, and the hover. Surface §68: the two ways, with the example of the issue.
- Exports: `ResourceDeclaration` gains `binding` and `group`. `CompileOptions` keeps its type, and its documentation changes.
- Code: `src/compiler/ts/bindings.ts` numbers the slots, and it must know the option before it numbers. `compile()` applies
  `resources` after the front end today, and the front end has the WGSL ready by then. The slots must reach that WGSL.
- `AUTHORING.md`, `docs/ir-builder.md` if it names the option, and `CHANGELOG.md`.

### Draft impact estimate

Three milestones, one pull request each. Duration is unknown.

1. **M1, the ways of today.** Surface §68 and a pointer in §1, the text of `TS8023` in both halves, and tests that hold F2, F4,
   F5 and F6. The compiler numbers nothing differently. This helps the issue at once.
2. **M2, the slot.** `binding` and `group` in `resources`: D1 to D6, Rule 6.1, surface §1 and §15, and the API surface bake.
3. **M3, the proof on a device.** A case of the compile gate: two modules, one bind group with a gap, one draw on
   WebGPU, with the pixels of the one-module program. The same pair links on WebGL2.

Compatibility: no program that compiles today changes its bytes. An entry of `resources` for a buffer changes from a refusal
to a declaration when it holds a slot. An entry for a buffer with `format` stays refused.

Bundles: `compile()` is not in `typeshade/runtime`. The bytes of the compiler bundles are unknown.

Validation required:

- One test for each row of D5, with `bothTake` for the editor half, since the source has no error. `bothRefuse` for `TS8023`.
- D3: a partial map with a named binding first, last and in the middle, and beside a call form.
- D6: `_console`, `_fp64` and `_atomicLog` with a fixed slot in group 0.
- D7: the GLSL has the same bytes with and without the option.
- The gates of `AGENTS.md#tests` that each milestone reaches.

It removes no construct. It removes the need to edit the slots of a compiled module by hand.

### Independent review record

No review has run on this revision.

### Approval and plan record

This record does not yet apply. Acceptance requires the owner's answers to the three questions, the independent review and
the merge of this file with `status: accepted`. Responsibilities are not assigned.

### Configuration and validation record

This record does not yet apply. Delivery requires the commits of M1 to M3, the delivered configuration and the results of
the validation above.

## What it owes downstream

Expected work. No downstream repository was searched, and responsibilities are not assigned.

- `typeshade.github.io`: the guide on resources shows the layout file. The API page of `ResourceDeclaration` gains the two
  members. `compiler-changes.md` records 0210.
- `vscode-typeshade`: the pinned language service brings the text of `TS8023`. The skill's text gains the layout file.
  `compiler-changes.md` records 0210.
- `radiance`, `typenn`, `typecv`, `typeaudio`: no work is expected.
