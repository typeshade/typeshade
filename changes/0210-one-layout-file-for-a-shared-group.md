---
id: "0210"
title: Shader modules that import one layout file give its bindings the same slots
status: implemented
rules:
  - "6.1"
surface:
  - 1
  - 68
exports: []
exports-removed: []
codes: []
examples: []
names: []
downstream:
  - repo: typeshade.github.io
    what: The guide on resources and bind groups shows the layout file for modules that share a group. Not searched. compiler-changes.md records 0210
  - repo: vscode-typeshade
    what: No code. The skill's text on resources gains the layout file. Not searched. compiler-changes.md records 0210
---

<!-- doc-refs: skip-file — the examples import shader files that this tree does not have -->

**Document control**

| Field                         | Record                                                                                                                                      |
| ----------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------- |
| Identity and status           | Change 0210, `implemented`. On 2026-12-23, `main` holds 0208 as its highest number, and the open pull request #2925 holds 0209.             |
| Date and attribution          | 2026-12-23, KST (authorship). Written by an agent session for issue #2941, which the owner opened on the same day.                          |
| Applicability / Effectivity   | The linker (`src/compiler/ts/link/`), `src/compiler/ts/bindings.ts`, Rule 6.1, surface §1 and §68. No release version is assigned.          |
| Review baseline               | `main` at `fb32f0da`. Each "Measured" line ran at that commit on 2026-12-23, with Bun. The WebGPU lines ran in Chromium 159 on SwiftShader. |
| Review and revision authority | Pull request #2944. Git records the revisions.                                                                                              |

**Measured** is the output of a run at the baseline. **Inference** is a conclusion that no run confirmed. Other text of
"What changes" is a proposal.

## What changes

### The case of the issue has a solution today

The two modules of issue #2941 can share group 1 with no change to the compiler. WebGPU takes both ways with one shared bind
group layout (Measured).

- **One entry file.** The two stage files stay as they are. A third file holds `export { vs } from './vs.shade.ts';` and
  `export { fs } from './fs.shade.ts';`, and the host compiles that file.
- **A layout file with `export *`.** The `declare` lines stand once, in `layout.shade.ts`. Each stage file imports what it reads,
  and it also holds `export * from './layout.shade.ts';`. The host still compiles two modules.

In both, `camera`, `image` and `imageSampler` take the slots 0, 1 and 2 of group 1.

The second way has a trap. An author writes the `import`, forgets the `export *`, and the slots collide with no word. The
cause is that a module holds only the bindings that it reads (Rule 3.9), and the compiler numbers only what the module holds.

### The proposal: the import is enough

The compiler numbers the bindings of an imported file as that file declares them, and it counts the ones that the module does
not read. Two modules that import one layout file then agree, with no `export *`, no option and no list of slots.

```ts
// layout.shade.ts: the layout of group 1, once
"use typeshade";
export interface Camera {
  matrix: mat4x4;
}
export declare const camera: group<1, uniform<Camera>>;
export declare const image: group<1, texture_2d<f32>>;
export declare const imageSampler: group<1, sampler>;
```

```ts
// fs.shade.ts
'use typeshade';
import { image, imageSampler } from './layout.shade.ts';

@fragment
export function fs(uv: location<0, vec2>): location<0, vec4> {
  return textureSample(image, imageSampler, uv);
}
```

The vertex file imports `camera` in the same way.

| The WGSL of         | Before (Measured)                                                 | After                                                   |
| ------------------- | ----------------------------------------------------------------- | ------------------------------------------------------- |
| the vertex module   | `@group(1) @binding(0) var<uniform> camera`                       | the same                                                |
| the fragment module | `@binding(0) var image`, `@binding(1) var imageSampler`: collides | `@binding(1) var image`, `@binding(2) var imageSampler` |

The module still holds only what it reads. The binding that it does not read leaves a gap and no text.

### Decisions

**D1. The rule.** When a module holds a binding of an imported file in group `G`, each `declare` binding of that file in group
`G` takes its place in the count, held or not. The order stays as it is today: the bindings of the entry file first, then
those of each imported file.

A declaration counts when the numbering of the imported file, compiled alone, gives it a slot. So a binding that is not exported
counts, and an `override` does not. A refused declaration follows the same test: `uniform<Nope>` takes a slot today and counts, and
a jagged array takes none and does not count. A declaration that the module does not hold gives no diagnostic, as today. The rule is the same for each group, group 0 included: one rule is easier to know than two.

**D2. What the author can rely on.** When every binding of group `G` is declared in one file (declared there, not re-exported), each module gives a binding of `G` the
same slot. That slot is also the one that the layout file gets when it is compiled alone. This is the sentence of the
documentation.

**D3. The condition of D2.** A stage file that declares a binding of its own in the shared group moves the others. Measured, with
`declare const tint: group<1, uniform<vec4>>` in the fragment file: `tint` 0, `camera` 1, `image` 2, `imageSampler` 3. The
compiler does not report this. It can see that two files declare in one group, and it cannot know that another module shares the
group (design 7). The order is not changed here, because surface §68 promises that
"an import never moves a slot of the entry's". The remedy is to declare the binding in the layout file. A new binding at the
end of that file moves no other slot.

**D4. Two shared groups.** Each group has its own counter. One layout file for each group is the clear form, and then the order of
the imports has no effect. Two files that both
declare in group 1 are not safe, also behind one file that re-exports both. Take `l1.shade.ts` with `a` and `b`, `l2.shade.ts` with
`c` and `d`, and a file with `export *` of each. A module that reads `a` and `d` gives `d` slot 3. A module that reads only `d`
gives it slot 1, because `l1.shade.ts` has no held binding (D5). A layout file that imports a binding of the same group from
another file has the same fault. The `export *` in each stage file keeps a split layout of re-exports equal, as it does today, only
when each stage file imports through that one file. An earlier `import` from `l2.shade.ts` changes the order (Measured by the review).

**D5. A file with no held binding in `G`** adds nothing to the count of `G`. A program that calls one function of a library
does not get gaps for the bindings of that library, when the function reads no binding.

**D6. The call form.** `uniform<T>({ group, binding })` keeps its written slot, and the counter goes past it as today. A call
form that the module does not hold counts in the same way and raises no error. One whose slot is not readable counts for nothing.
A counted binding can reach a written slot. That is an error, `TS8099`, with the text of today (Compatibility). The counter does not
skip the slot, because a skip would break D2.

**D7. The bindings that the compiler makes** are `_console` (Rule 6.11), the `_fp64` guard, `_atomicLog` (change 0194) and `_err`, the
run-time error record (change 0161), which needs no option. They stand in group 0, after the highest slot of the bindings that the module holds. That does not change. The compiler makes no
sampler binding. In a shared group 0 they can meet a binding of the other module, and one module that records the console also
moves `_fp64` (Measured by the review). So the documentation says to share a group other than 0. No binding that the compiler
makes is there.

**D8. The diagnostic.** One entry file fails when both stage files declare `camera`. The `TS8023` text of a binding says "rename
one", which gives two bindings for one resource. It becomes: `Binding "camera" is declared in both "vs.shade.ts" and
"fs.shade.ts". A program is one module, and the host knows a binding by its name. To share it, declare it in one file and
import it in the other; for two resources, rename one.` The texts for an override and an entry point do not change.

**D9. Each route has it.** The slots are in the module, so nothing has to pass an option.

| Route                                                 | How the layout reaches it                                                                                            |
| ----------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------- |
| `compile()`, `emitGlslModule(module, 'fragment')`     | `compile(source, { fileName, readDocument }).module` holds the slots, and each emit and `reflect(module)` read them. |
| `packModule()`, the manifest, the Vite plugin, `tshc` | The same module. No field and no schema number changes.                                                              |
| `typeshade/runtime`                                   | It binds by name. A pair of `render({ vertex, fragment })` is two entries of one program, so it never collided.      |
| WebGL2                                                | The GLSL holds no slot, and its text does not change. The host finds a block or a sampler by name.                   |
| The IR builder                                        | A binding of `module()` states its group and slot. No change.                                                        |

**D10. The editor.** Both halves take the same programs, and only the text of `TS8023` changes, in both. The hover shows the slot of
the file compiled alone (Measured: `@group(1) @binding(0)`). For a layout file that is the slot of each module (D2).

### Against the host of #2358

Item 5 of issue #2358 has two shared groups and many modules, and a build script that overwrites the slots from a list. A program
of that shape was measured: a layout file for each group, and `emitGlslModule(module, 'fragment')`, also with `obfuscate()`.

| Question                        | The layout file                                                                                     | The option of the issue                                       |
| ------------------------------- | --------------------------------------------------------------------------------------------------- | ------------------------------------------------------------- |
| Does it end the overwrite step? | Yes. The slots of a group are the same in each module.                                              | Yes.                                                          |
| Is the layout written once?     | Yes. The host reads the numbers from `reflect()` of the layout file or of the modules.              | No. The names and slots stand in the host, beside the source. |
| Does it hold for many modules?  | Yes, under the condition of D3.                                                                     | Yes, when each compile names each binding of the group.       |
| Does the host change?           | It reads the slots in place of a list. A slot that the host must dictate has no form for a texture. | It passes its list to `compile()`.                            |

One duty stays with the host. `reflect()` of one module knows the stages and the `sampleType` of its own reads only. A host that
builds one bind group layout for several modules joins their rows: the union of the `stages`, and the `sampleType` of the
module that reads the texture. The documentation says so.

## Why

Facts, measured at `fb32f0da`.

| Fact | Program                                                          | `camera` | `image` | `imageSampler` | WebGPU, one explicit layout |
| ---- | ---------------------------------------------------------------- | -------- | ------- | -------------- | --------------------------- |
| F1   | Two modules, as in the issue                                     | 0        | 0       | 1              | Refused                     |
| F2   | One entry file that re-exports `vs` and `fs`                     | 0        | 1       | 2              | Accepted                    |
| F3   | Both stages in one file                                          | 0        | 1       | 2              | Not run; the slots of F2    |
| F4   | Two modules, each with `export *` of the layout file             | 0        | 1       | 2              | Accepted                    |
| F5   | Two modules that import from the layout file, with no `export *` | 0        | 0       | 1              | Not run; the slots of F1    |

What each way of today costs:

- **F2 and F3**: one WGSL text of 517 characters for both stages, in place of 294 and 223. The GLSL has the same bytes as two
  compiles. The order of the re-exports gives the slots: with `fs` first, `image` is 0 and `camera` is 2. Each pair is one compile,
  so a host with many modules cannot keep them apart.
- **F4**, today: 393 and 316 characters, in place of 294 and 223, for the declarations that a stage does not read. The GLSL has the same
  bytes. The host view of a stage file lists each binding of the layout file. The `export *` is easy to forget (F5).

F6. The call form of a texture and a sampler is refused, as the issue says (`TS8004`, `TS8022`). F7. `compile()` has the option
`resources` (change 0181), a record by binding name, and it refuses `binding` in it today (`TS8003`).

### The designs that were compared

1. **The option `bindings: { image: { group: 1, binding: 1 } }` of `compile()`.** The host passes this, and the shader file does
   not change:

   ```ts
   compile(fragmentSource, {
     bindings: {
       image: { group: 1, binding: 1 },
       imageSampler: { group: 1, binding: 2 },
     },
   });
   ```

   Against: it moves the host's list into `compile()`, so the layout still stands in two places. The Vite plugin, `tshc` and the
   hover do not see it. A partial map can still collide between two modules. For it: it is the only design here that gives a
   texture a number that TypeShade did not choose, such as slot 5 of an engine's own layout. "The option, if the owner wants it
   too" settles its rules.

2. **A call form, `const image = texture_2d<f32>({ group: 1, binding: 1 })`.** Against: Rule 1.8 says that a construct "must not be
   written as a call of a function whose only role is to carry it", and change 0190 says this against its S4. It adds a call form
   for each texture and sampler type (OD-3), and each module repeats the numbers. For it: each route and the hover see it.
3. **A slot in the type, `group<1, texture_2d<f32>, 1>`.** Against: change 0190, Decision 2, which the owner accepted, keeps the
   slot out of the type, and each module repeats the numbers unless a layout file holds them.
4. **One compile of several stage modules.** One entry file does this today (F2).
5. **A layout from the `reflect()` of the other module.** Against: the second compile then depends on the first, and it needs
   design 1 to pass the numbers.
6. **The documentation of F4 alone.** It costs no code. Against: the trap of F5 stays, and it is silent.
7. **A warning for a group other than 0 that two files declare in**, beside the recommendation. It shows the silent cases of D3 and
   D4. Against: a program that is one module, such as an entry file with a library that has a binding in the same group, is right,
   and it gets the warning too. It is not recommended, and it can be added later.

## Owner's decisions

The proposal rests on these entries of `docs/owner-decisions.md`, and it reverses none.

- OD-3: the compiler does the work. The author writes the layout once and imports it, and learns no new form.
- OD-4: the example before and after, and the designs with their costs, are above.
- OD-6: the slots of some programs move, and nothing is released.
- OD-11: the program means the same on each tier. GLSL needs no slot.
- OD-13: the option below refuses two statements that differ.
- OD-14: the meaning of a slot changes, and no entry answers it, so the owner decides.
- OD-21: the slots are fixed in the build, and `typeshade/runtime` does not grow.

It keeps the choice of change 0190, Decision 2: the author states the group, and the compiler numbers the slots. The words of that
decision, "the next free slot", are no longer exact for an imported binding.

### Questions for the owner

1. The numbering. Recommended: accept D1 to D8. Reason: one layout file ends the collision of #2941 and the overwrite step of
   #2358, with nothing new to write. Risk: a program that reads only some bindings of an imported file gets new slot numbers with
   gaps, in group 0 too, so a host that writes the numbers by hand must read `reflect()`. A layout split over two files
   still collides with no word (D3, D4), and the compiler gives no warning (design 7). It can be undone before a release.
2. The option. Recommended: do not add it now. Reason: it keeps the layout in two places, and the issues do not say whether the numbers of the host are free. Risk: a host whose engine dictates the numbers of a texture still edits the compiled module.
   Question for you: are the numbers of your host free, or does something else fix them? If something fixes them, add the option
   with the rules below. It can be added later without a break.

### The option, if the owner wants it too

The rules of the option are below. It would then be a member of `resources`, `{ image: { group: 1, binding: 1 } }`: that
record already maps a binding name to what the host declares, with the error for an unknown name, and `externs` of change 0209
(draft) has the same shape. The name `bindings` of the issue is possible with the same rules.

- **The slot.** An entry with a `binding` fixes the slot of a `declare` binding, or of a call form that states none. It works for
  each kind of binding. The WGSL, `reflect()` and the manifest carry it. The GLSL does not change.
- **The group** stays in the source, as change 0190 decided against its S5. `group` in the option is a check. A difference is an
  error, also for a binding with no `group<G, T>`, which is in group 0. So the host of #2358 writes its groups in the source.
- **A partial map.** The count of D1 does not change: a fixed binding still takes its place in it, and that place stays empty. So
  `{ image: { binding: 5 } }` leaves `camera` at 0 and `imageSampler` at 2, also in a module that does not hold `image`. A binding
  whose place is a slot that the option names goes to the next free one, and the count goes on from there: `{ image: { binding: 0 } }`
  moves `camera` to 1. Only this second case can differ between two modules, so two modules that share a group name each binding.
- **A call form that states its slot** keeps it. The option may repeat the number and changes nothing. A different number is an
  error (OD-13).
- **The errors.** Each is an `error`, and the editor does not see it, as for a format today:

  | Case                                                        | Result                                                                                    |
  | ----------------------------------------------------------- | ----------------------------------------------------------------------------------------- |
  | An unknown name, an alias of an import, or `_console`       | `TS8022`, with the names of the module.                                                   |
  | A binding of an imported file that the module does not hold | `TS8022`, with the reason that nothing in this module reads it.                           |
  | A binding of an imported file that the module holds         | Accepted, by the name of its declaration. A program has one binding of a name.            |
  | A binding of the compiled file that no entry reaches        | Accepted. The module holds it.                                                            |
  | Two bindings on one slot                                    | `TS8099`, the text of today.                                                              |
  | No whole number from 0 to 2147483647                        | `TS8003`.                                                                                 |
  | A `group` or a `binding` that differs from the source       | `TS8003`, with both numbers and the line of that source form.                             |
  | A slot over the limit of the device                         | No compile error. The runtime refuses the pipeline by name (change 0051), or WebGPU does. |

- **The compiler's own bindings** take the slots after the highest one of group 0, fixed slots included. A slot past 2147483647
  that the compiler would have to give is an error.
- **The routes.** `compile()` and what reads its module. The Vite plugin takes no `resources` (change 0181, O2).
- **What it adds to this proposal**: Rule 11.10, whose text says that `resources` "leaves the emitted text as it is", surface
  §15, the export `ResourceDeclaration`, and one milestone. The front matter then changes before acceptance.

## Why the compiler cannot do it

The compiler does it. The proposal adds no name, no form and no option. It changes one sentence of Rule 6.1, and that is why
it needs a proposal. The author states one thing that the compiler cannot know: which bindings form one layout. The author
states it with a file and an `import`.

## What it touches

- Rule 6.1: "its binding slot is the source order of `declare` in the file within the binding's group" gains the case of an
  imported file (D1). Rules 1.8, 3.9, 6.11 and 11.10 hold as they are: the module holds the same bindings.
- Surface §1: the paragraph on the counter. Surface §68: the line on the numbering of an imported binding, and the layout file with
  its condition (D2 to D4, D7) and the duty of the host.
- Code: the linker drops the unread `declare` lines in `src/compiler/ts/link/emit-text.ts`, before `collectBindings`
  numbers the rest. The dropped lines must pass from `src/compiler/ts/link.ts` through `src/compiler/ts/source-file/compile-linked.ts`
  and `src/compiler/ts/source-file.ts` to the numbering. The text of a dropped line is not enough: whether it counts depends on its
  types, which the linker drops too. The numbering needs the group and the slot of each unread binding as its file compiled alone
  gives them. The text of D8 is in `src/compiler/ts/link/emitted-names.ts`.
- `AUTHORING.md`: its sentence on the slot. `CHANGELOG.md`.

### Impact estimate

Two milestones, one pull request each. Duration is unknown.

1. **M1, the numbering.** D1, D5 and D6, Rule 6.1, surface §1 and §68, `AUTHORING.md` and the text of D8 in both halves.
2. **M2, the proof on a device.** A case of the compile gate: two modules that import one layout file, one bind group, one draw on
   WebGPU, with the pixels of the one-module program. The same pair links on WebGL2.

Compatibility: a program with no import compiles to the same bytes. A program that holds some but not all bindings of an
imported file in one group can get other slots, in group 0 too, although it shares nothing. The files that are numbered after that
file move with it, and so do the compiler's own bindings. The number of such programs downstream is unknown. A gap raises the need for
`maxBindingsPerBindGroup`, which is one more than the highest slot (change 0051).

A program can also stop compiling. A library declares `a`, `a2` and `b` in group 1, and then
`x = uniform<vec4>({ group: 1, binding: 3 })`. The entry file declares `e` in group 1 and reads `b` and `x`. Today `e` is 0, `b` is 1
and `x` is 3 (Measured by the review). After the change `b` is 3 too, and the program fails with `TS8099`, as it does today with
`export *` (Measured by the review). It needs a call form with a written slot in an imported file. The remedy is a higher written slot
or a `declare`.

Validation required:

- The two modules of the issue with a layout file, and the host of #2358: two groups, and the same slots in each module.
- The property of D2: the slots of a module equal those of the layout file compiled alone, for each subset of its bindings.
- D3 to D6, each with a test that pins the numbers: the split layout of D4, a layout file that imports another, a private binding,
  a refused declaration, and a package beside a relative file.
- A program with a gap in a group runs on the three tiers.
- The program that fails with `TS8099` (Compatibility).
- `bothTake` for the programs and `bothRefuse` for `TS8023`.
- The GLSL of each program has the same bytes as before.
- The gates of `AGENTS.md#tests` that each milestone reaches.

It removes the need for the `export *` when one file declares the group, and the need to edit the slots of a compiled module.

### Independent review record

One review, by an agent that did not write the draft (model Opus 5.6), on 2026-12-23, of the revision `01a1f748`. That revision
recommended the option and documented F4. The reviewer measured F1, F2, F4 and F5 again, without WebGPU, and found them true.
It found no entry reversed. After the review the recommendation changed to the numbering of D1, because the option fails two of
the questions of #2358. A second review then read the new text (below).

- R1. Rule 11.10 says that `resources` leaves the emitted text as it is. Fixed: named in the section of the option.
- R2. A binding of the stage file's own moves the layout. Fixed: D3, and the condition in D2.
- R3. The `_fp64` slots differ when one module records the console. Fixed: D7.
- R4. The partial map and the call form contradicted each other. Fixed: a written slot is not a fixed one.
- R5. An entry with no `binding` was undefined. Fixed: only an entry with a `binding` fixes a slot.
- R6. One entry moves other bindings with no word. Fixed: both orders are shown.
- R7. The next slot after 2147483647 is out of range. Fixed for the option: it is an error. The call form has this fault today: it
  is a bug of its own, and it is open.
- R8. Two texts did not fit each source form. Fixed: the line of that source form.
- R9. The list of code was incomplete, and `TS8023` has three subjects. Fixed: D8 and "What it touches".
- R10. The relation to change 0190, Decision 2, was not shown. Fixed: the recommendation keeps it, and design 3 names it.
- R11. The script of #2358 also moves the group. Fixed: the rule of the group in the option.
- R12. The host must join the stages of two modules. Fixed: "Against the host of #2358".

The second review, by the same reviewer on the same day, read the revision `add19592`. It found that D2 holds when one file declares
the group, that the linker can do it, and that no entry is reversed. It read the code for a need of dense slots and found none; no
program with a gap was run.

- S1. The option contradicted D1, and two modules with one layout file could differ. Fixed: a fixed binding keeps its place.
- S2. A layout behind a file that re-exports two others fails with no word. Fixed: D2 and D4, with the numbers.
- S3. The compiler can see that two files declare in one group. Fixed: D3, design 7 and question 1.
- S4. `_err` was missing. Fixed: D7.
- S5. The count of a private, a refused and an unreadable declaration was open. Fixed: D1 and D6.
- S6. The compatibility text said too little. Fixed: group 0, the later files and the compiler's own bindings.
- S7. The path from the linker to the numbering was missing. Fixed: "What it touches".
- S8. The words of change 0190 and of question 2 were not exact. Fixed.

Question 1 states the lack of a warning (design 7) as a risk.

A third review, by a new agent (model Opus 5.6) on 2026-12-23, read only the fixes of S1 to S8, at `8b1188f8`. It ran the programs of
D3, D4, D6 and D7 as they are today. It found no conflict with an entry and no finding that changes a decision.

- T1. D1 gave two tests for a refused declaration, and they differed. Fixed: D1 has one test.
- T2. A program with a written slot in an imported file can fail with `TS8099`. Fixed: D6 and the compatibility text. The owner's
  answer came before this finding, so the report of the acceptance shows it.
- T3. `export *` does not keep each split layout equal. Fixed: D4.
- T4. The dropped text does not give the count. Fixed: "What it touches".
- T5. The option says that two modules name each binding, and its error table refuses the name of a binding that a module does not
  hold. Open, for the option only, which is not added. It must be settled before the option is proposed again.
- T6. The line on design 7 did not match question 1. Fixed: the line above.

### Approval and plan record

- **Decision.** On 2026-12-23, KST, the orchestrating session showed the owner what works today (`export *` of one layout file), the
  new rule with its risks, and the option with its alternative. It asked whether to decide both as recommended, and to go on with
  the merge of this proposal and the implementation. It asked the owner to say so if an outside engine fixes the slot numbers. The
  owner answered: "네 추천대로 진행해주세요" (English: "Yes, please go on as recommended").
- **Question 1.** The numbering changes as D1 to D8 say. A plain `import` is enough. No name, syntax or option is new.
- **Question 2.** The option of `compile()` is not added now. "The option, if the owner wants it too" stays as a record and is not approved.
- **Merge.** Under OD-14, change 4, the answer covers the merge once the reviews and the required checks pass.
- **Approved revision.** The summary that the owner answered described the revision `8b1188f8`. The fixes of T1 to T6 came after it, and they change no decision.
- **Responsibility.** The Claude Code session that recorded this acceptance implements M1 and M2. The orchestrating session merges.
- **Milestones.** M1, then M2, as the impact estimate says. No date is set.

### Configuration and validation record

**Delivered configuration.** Accepted revision: this file at `d74c812ee` (#2944). M1: pull request #2955, head `624e5c171`, merged as
`2081dcd0b`. M2: pull request #3028, from `main` at `2081dcd0b`. Bun 1.5.0. Implemented by the Claude Code session
that recorded the acceptance, with sub-agents.

| Commit      | Content                                                                                     |
| ----------- | ------------------------------------------------------------------------------------------- |
| `4941b5391` | D1, D5, D6 and D8: the linker, the numbering and the text of `TS8023`                       |
| `bb1e965f2` | The tests of the slots and of `TS8023`                                                      |
| `083c65652` | The run of a program with gaps through `typeshade/runtime`                                  |
| `511c1e6e9` | `AUTHORING.md` and `CHANGELOG.md`                                                           |
| `9da96b37f` | Rule 6.1, surface §1 and §68, and a binding that shares its statement with an override      |
| `b2bb0b175` | The call form in the texts, the hover text of `group<G, T>` and three tests (second review) |
| `c3911547b` | The check of a named edit knows the places of the unread bindings (first review)            |
| `624e5c171` | The merge with #2985, which changed the same steps of the linker                            |
| `fafe31d30` | M2: the case of the compile gate                                                            |
| `fb9103912` | M2: the gap in the draw, and the proof of its comparison (reviews of M2)                    |

**Validation items, observed 2026-12-23 (KST), Linux.**

1. The modules of #2941, the two groups of #2358, D2 for each subset, D3 to D6, the split layouts, the refused and private declarations, the
   package and the `TS8099` program: `src/compiler/ts/link/layout-slots.test.ts`, with `bothTake` and `bothRefuse`. `obfuscate()` with
   `emitGlslModule()` was run by a reviewer, and no test holds it.
2. D2 at random: 3,000 programs with 6,438 bindings against `compile()` of each layout file alone, before the reviews. A reviewer compared
   1,406 other programs with a model of D1, D5 and D6. No slot differed.
3. `bothRefuse` for `TS8023`: `src/language-service/imported-binding-clash.test.ts`, for a clash with an imported file.
4. A gap on the three tiers. `scripts/shared-layout-arm.ts` draws with a gap on WebGPU and on WebGL2 in Chromium.
   `src/runtime/slot-gaps.test.ts` runs a gap on the CPU tier, and it holds the layouts of `typeshade/runtime` on the fake WebGPU device.
   Not run: a gap through `typeshade/runtime` on WebGL2 or on a device, and a native GPU.
5. The device proof of M2: the case of `bun run gate:compile`. Two modules, one bind group layout and one bind group give the 16 pixels of the
   one-module program, on WebGPU and on WebGL2. With the slots of before this change, WebGPU refuses the pipeline. The whole gate gave 0
   failures on `cc8d1955d`, with 584 examples. The case alone gave 0 failures on `fb9103912`, and it failed for each of eight planted faults.
   The results of CI are on #3028.
6. The GLSL has the same bytes. This is held in part: a test compares one program with a gap and the same program with no gap, and a reviewer
   compared six outputs with `main`.
7. The four required checks of CI were green on `624e5c171`.

**Compatibility.** No example, journey or golden of the repository moved. A module that reads two of the three bindings of a layout file
compiles in 17.6 to 18.8 ms, against 14.2 to 15.2 ms before (Bun, median of 40 compiles, three runs).

**Deviations from the approved text.**

| Difference                                                                                                                                                                                                                                                                                       | Disposition     |
| ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | --------------- |
| D7 says that no binding of the compiler stands outside group 0. The WebGL2 pass of a compute entry has buffers at group 1, slot 0, and at group 2, slot 0. A file with a compute entry, a fragment entry and a binding there gets `TS8015` and no WebGL2 pass. It did so before this change too. | Open, #2990     |
| D10 says that only the text of `TS8023` changes, in both halves. When two imported files clash, only `compile()` reports `TS8023`. It did so before this change too.                                                                                                                             | Open, #2991     |
| One statement that declares an override and then a binding moves, also when the module reads each binding. The linker numbered that binding last. D1 asks for the source order.                                                                                                                  | Closed in #2955 |
| "What it touches" says that the dropped lines pass to the numbering. The linker assembles the imported file as an entry of its own, that text is numbered, and only the places pass on. The hover text of `group<G, T>` and the check of a named edit changed too.                               | Closed in #2955 |
| The fault of R7 (a slot past 2147483647) is not part of this change.                                                                                                                                                                                                                             | Open, #2947     |

## What it owes downstream

Expected work. No downstream repository was searched, and responsibilities are not assigned.

- `typeshade.github.io`: the guide on resources shows the layout file, its condition and the duty of the host.
  `compiler-changes.md` records 0210.
- `vscode-typeshade`: the pinned language service brings the text of `TS8023` and the hover text of `group<G, T>`. The skill's text gains the layout file.
  `compiler-changes.md` records 0210.
- `radiance`, `typenn`, `typecv`, `typeaudio`: a host that writes slot numbers by hand for an imported binding reads them from
  `reflect()`. Not searched.
