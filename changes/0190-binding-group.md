---
id: '0190'
title: An author puts a `declare` binding in a bind group of their choice with `group<G, T>`, on all three tiers
status: accepted
rules:
  - '1.8'
  - '6.1'
  - '6.7'
  - '6.11'
  - '11.11'
surface:
  - 1
exports: []
exports-removed: []
codes: []
examples: []
names:
  - group
downstream:
  - repo: typeshade.github.io
    what: The guide pages on resources and bind groups, en and ko, say that `declare` puts every binding in group 0. They gain `group<G, T>`. Not searched.
  - repo: vscode-typeshade
    what: The skill's references on resources say that a decorator on a binding is refused and that every `declare` binding takes group 0. They gain `group<G, T>`. Not searched.
---

<!-- doc-refs: skip-file — a proposal names members and files that it will add -->

**Document control**

| Field                         | Record                                                                                                                                                                                                                                                                                                                                               |
| ----------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Identity and status           | Change proposal `0190`, `status: accepted`. The front matter is the identity and lifecycle authority. At the baseline, the highest number on `main` is `0188`. No open pull request held `0189` or `0190` when this draft was written.                                                                                                               |
| Date and attribution          | Written 2026-12-14 (Asia/Seoul) by a Claude Code session that the orchestrating session started. The owner approved the drafting on 2026-12-14 ("네"), after a user of the compiler reported that every binding lands in group 0. This row is attribution, not approval.                                                                             |
| Applicability / Effectivity   | The front end (`src/compiler/ts/bindings.ts`, `src/compiler/ts/builtin-check.ts`), the ambient library (`src/language-service/ambient/binding-types.ts`), the program runtime (`src/runtime/program.ts`), the portable kernel runner (`src/core/compute/runner.ts`), surface §1 and the rules named in the front matter. Release version unassigned. |
| Review baseline               | `origin/main` at `5087433a4c661fe7d9ddce3f132da6fae38ffb6f` (merge of #2262). Every "Fact" was read at that commit on 2026-12-14. Every "Measured" line is the output of `compile()` of that tree, run with Bun on 2026-12-14.                                                                                                                       |
| Review and revision authority | No pull request is assigned yet. Git records revisions. PR review and merge records establish decisions. This document does not name the hash of the commit that will contain it. One independent review ran on 2026-12-14 (see the review record below).                                                                                            |

Labels. **Fact** is read in the tree at the baseline. **Measured** is the output of a run at the baseline. **Specification** is WebGPU or WGSL text that the drafter recalls and did not re-read for this proposal. **Inference** is a conclusion that the drafter drew from facts. **Proposal** is what this change would do.

## What changes

Today every `declare` binding takes group 0. The next free slot of group 0 is its slot, in source order (surface §1).

After this change, an author may write `group<G, T>` as the type of a `declare` binding. `G` is a whole-number literal. The binding takes group `G`. Its slot is the next free slot of group `G`. A binding with no `group<…>` keeps group 0, so a program that exists today compiles to the same bytes.

### Before and after (Proposal; the "before" is Measured)

A program has one uniform that changes once per frame, and one that changes once per object.

```ts
// Before. Both bindings take group 0.
//   @group(0) @binding(0) var<uniform> frame: Frame;
//   @group(0) @binding(1) var<uniform> obj: Obj;
declare const frame: uniform<Frame>;
declare const obj: uniform<Obj>;
```

```ts
// After (Proposal). The per-frame binding stays in group 0. The per-object binding is in group 1.
//   @group(0) @binding(0) var<uniform> frame: Frame;
//   @group(1) @binding(0) var<uniform> obj: Obj;
declare const frame: uniform<Frame>;
declare const obj: group<1, uniform<Obj>>;
```

The only way to write this today is the sketch form, `const obj = uniform<Obj>({ group: 1, binding: 0 })`. Measured: it compiles to `@group(1) @binding(0)`. Surface §1 says product code uses `declare`, and the sketch form is not `declare`.

### The form (Proposal)

- `group<G, T>` wraps the type of a `declare` binding: `uniform<…>`, `storage<…>`, a texture, a storage texture or a sampler. It is transparent: `group<G, T>` has the type `T` in every other respect. It has the shape of `location<n, T>` (Rule 6.6).
- `G` is a whole-number literal from 0 up. Rule 1.8 says a construct that describes a binding is part of its type, and this is such a construct.
- The slot inside the group stays the compiler's choice: the next free slot of group `G`, in source order. The compiler keeps one counter for each group. `reflect()` reports the group and the slot of each binding, as it does today.
- A binding with no `group<…>` is in group 0. The default stays automatic, and an author who never writes `group<…>` learns nothing new.

### Scope of this proposal

- In: `group<G, T>` on a `declare` binding, on the WebGPU, WebGL2 and CPU tiers, in the compiler and in the language service (Rule 12.7).
- In: the one slot counter of the front end becomes one counter for each group (Decision 3).
- In: the portable kernel runner of the call layer takes a binding outside group 0 (Decision 6).
- Out: an author-written slot, `binding<N, T>` (Decision 2). The sketch form keeps `{ group, binding }`.
- Out: dynamic offsets and sub-range bindings (issue #638). They are separate, and a bind group is what they act on.
- Out: skipping a repeated `setBindGroup` in the runtime (Decision 7).
- Out: `override<T>`. An override is not in a bind group.

## Decisions

1. **The name and the form.** The new author-facing name is `group`, written as a type `group<G, T>`. The name comes from WGSL, whose attribute is `@group(n)` (Rule 2.1, source (a)). The form comes from Rule 1.8 (a binding's construct is part of its type) and from the precedent of `location<n, T>` (Rule 6.6). The final name and form are the owner's (OD-14). "Candidate spellings" lists the others, and Question 1 asks.
2. **No `binding<N, T>`.** The author states the group, because the compiler cannot know how often a binding changes. The author does not state the slot, because the compiler can number the slots of a group in source order (OD-3). A host that needs a fixed slot keeps the sketch form.
3. **One slot counter for each group.** The front end keeps one counter over all groups: `next = Math.max(next, b.binding + 1)` (`src/compiler/ts/bindings.ts:47`, `:76`, `:99`). A binding in group 1 would then take a slot that group 0's count decided. After this change each group has its own counter. This changes the emit of a program that gives a sketch-form binding a group other than 0 and also writes a plain `declare` (see "The counter today"). It changes no program that uses group 0 only.
4. **A collision keeps its text.** Two bindings on one group and slot keep the diagnostic that they have: `@binding(0) in group 0 is used by "a" and "b".` (`TS8099`, Measured). A `group<…>` binding takes the next free slot of its group, so a collision can come only from a sketch-form binding that names a slot.
5. **The console buffer and the `_fp64` guard stay in group 0** (Rule 6.11). They take the slots after the highest group-0 slot of the module. A module with no group-0 binding gives `_console` slot 0 of group 0. Nothing in `bindingsOf` changes (`src/runtime/limits.ts:46-72`).
6. **The portable kernel runner takes any group.** Today it refuses a binding outside group 0 on the WebGPU tier, because it builds its layout with `getBindGroupLayout(0)` (`src/core/compute/runner.ts:44-56`, `src/core/compute/runner/webgpu.ts:80`). OD-11 says a missing fallback is open work. This change removes that refusal.
7. **The runtime does not change how often it calls `setBindGroup`.** It sets every group in order for each dispatch and draw (Fact 3). A skip of a repeated call is a separate performance change, and no measurement in this draft supports it.

## Candidate spellings

Rule 2.1 says a name comes from WGSL, from ECMAScript as TypeScript spells it, or from the table of §9.3. Rule 1.8 says where a construct is written. The owner decides the name (OD-14).

**S1. A wrapper type: `group<1, uniform<Obj>>`.** (Recommended.)

```ts
declare const frame: uniform<Frame>;
declare const obj: group<1, uniform<Obj>>;
declare const tex: group<2, texture_2d<f32>>;
```

- Name: WGSL's attribute `@group` (Rule 2.1, source (a)). Form: Rule 1.8 and Rule 6.6 (`location<n, T>`).
- For: Rule 1.8 puts the construct in the binding's type. The editor reads it as a transparent alias (Rule 1.7, Rule 12.7). It is plain TypeScript, so OD-12 does not apply. One rule covers every kind of resource.
- Against: a new type name, and nested angle brackets. The author learns one more wrapper.

**S2. A decorator: `@group(1) declare const obj: uniform<Obj>`.**

```ts
@group(1) declare const obj: uniform<Obj>;
```

- Name: WGSL's attribute `@group`. Form: Rule 6.7 and Rule 8.1 (an attribute on a declaration).
- For: it is WGSL's own spelling. A reader who knows WGSL sees no new shape.
- Against: Rule 6.7 lists the attribute names the compiler reads, and `group` is not one of them, so a decorator `@group` is refused today with `TS8028` (Measured). Change 0008 chose that refusal on purpose: it names `@group` and `@binding` as the host-side choice that `reflect()` reports (`changes/0008-diagnostics-say-what-is-true.md:157-161`). Rule 1.8 does not by itself exclude S2: its first sentence admits "an attribute `@name` or `@name(…)` on the declaration it marks" (`docs/language-design.md:108`). Its third sentence puts a construct that describes "a binding" in its type (`:110`), and it can be read either as covering the group or as covering only the value that flows through the binding. That reading is a question for the owner only if S2 is chosen. TypeScript itself refuses a decorator on a `const` (TS1206); OD-1 says no TypeScript tool's acceptance is a criterion, so this is a cost and not a reason. A compiler-owned decorator name also narrows what a library may declare (OD-8). Choosing S2 amends Rule 6.7 and reverses change 0008's choice for `@group` first, and settles the reading of Rule 1.8's third sentence. A conflict between two rules is the owner's to decide (`CLAUDE.md`, "The language design rules are normative").

**S3. A second type argument: `uniform<Obj, 1>`.** Rejected. No source for the name or the place. A `storage` already has its access mode in the second place (`storage<T, "read">`), and a texture has no second argument.

**S4. The sketch form, `const obj = uniform<Obj>({ group: 1, binding: 0 })`.** (Exists.) Name: ECMAScript call with an options object. It is the baseline. Against: surface §1 says product code uses `declare`. The author must state the slot too. Rule 1.8 says a construct must not be written as a call whose only role is to carry it. A texture or a sampler has no call form.

**S5. A compile option, `compile(src, { groups: { obj: 1 } })`.** The option is the host's, and it adds no name to the language (OD-3). Against: the group is then not in the source. A library file that declares `camera` cannot say the camera is per frame, and each host repeats the choice. Not recommended.

**S6. A group block or a file directive** (`group 1 { … }`, `"use typeshade group=1"`). No source for the name or the form. Rejected.

## Why

### What a host gains from a group (Inference, from facts)

WebGPU's usual advice is to put bindings that change at the same rate in the same group: a per-frame group set once, a per-material group set once for each material, a per-object group set once for each object. Two pipelines whose layouts agree in a group can share one bind group object. Today every `declare` binding is in group 0, so a host that wants this cannot get it from a `declare` program. It has to rewrite the program as sketch form and state a slot for each binding.

Facts at the baseline:

- Fact 1. The program runtime already builds one bind group layout for each group index from 0 to the highest group, and an empty layout for a group with no binding (`src/runtime/program.ts:1297-1308`).
- Fact 2. It caches a layout by its entries (`#layouts`, `:1304-1306`), and a bind group by its layout and the identity of what it holds (`bindGroup`, `src/runtime/runtime.ts:368-383`). Two pipelines with an equal layout in group 1 and the same buffers can get one bind group object. The stage visibility of an entry is part of the layout key, so equal layouts need equal stage reach. Nobody measured the sharing.
- Fact 3. The runtime sets the groups in order: `groups.forEach((g, i) => pass.setBindGroup(i, g))` (`src/runtime/program.ts:1736`, `:1755`, `:1827`). It sets every group for every dispatch or draw.
- Fact 4. The call layer makes a bind group for a pipeline and a group index, and keeps one for buffers that stay (`bindGroupFor`, `src/core/host-entry.ts:841-870`). Its key holds the pipeline, so it does not share across pipelines.
- Fact 5. `reflect()` reports each binding's group and slot, and lists the bindings by group (`src/core/reflect/module.ts:131`, `:179-183`). A host that builds its own bind groups from `reflect()` can set a per-frame group once for a frame.

Inference, from Facts 2 to 4: TypeShade's own runtime and call layer gain nothing measured from a second group today. They set every group for each dispatch and draw, and the call layer keys a bind group by its pipeline. The gain is for a host that builds its own bind groups from `reflect()` (`docs/dx.md`, principle 6: a lower layer), and the layout sharing of Fact 2, which nobody measured. Question 6 keeps a runtime saving out of scope.

### What a user reported

A user found that every `declare` binding lands in group 0. Fact 6 and Fact 7 show that this is a gap and not a decision.

- Fact 6. Surface §1 says that `declare` takes the next slot of group 0, and that `@group(2) @binding(5) declare const u: uniform<U>` does not move the slot. `src/compiler/ts/bindings.ts:247` and `:362` write `group: 0` for a handle and for a buffer. Measured: `@group(1) declare const a: uniform<A>` draws `TS8028 "@group" is WGSL's attribute, and is not applied: reflect() reports the group and slot each binding gets. Remove it, and read the slot from reflect() on the host.`
- Fact 7. No entry of `docs/owner-decisions.md` and no accepted proposal decides "group 0 for all". Change 0008 chose the `TS8028` refusal of a decorator that nothing read. Rule 6.11 and change 0051 put `_console` and `_fp64` in group 0, and derive `maxBindGroups` and `maxBindingsPerBindGroup` from the groups an entry reaches (`changes/0051-device-limits.md:240-241`).

### The counter today (Measured)

```ts
const a = uniform<A>({ group: 1, binding: 0 }); // @group(1) @binding(0)
declare const b: uniform<A>; //                   @group(0) @binding(1)  (slot 0 of group 0 is empty)
declare const c: uniform<A>; //                   @group(0) @binding(2)
```

```ts
declare const b: uniform<A>; //                   @group(0) @binding(0)
const a = uniform<A>({ group: 1 }); //             @group(1) @binding(1)  (the slot follows the global count)
declare const c: uniform<A>; //                   @group(0) @binding(2)
```

Decision 3 changes both. The first gives `b` slot 0 and `c` slot 1 in group 0. The second gives `a` slot 0 of group 1. The review searched this repository on 2026-12-14 (Measured, a text search). No file of `examples/` gives a binding a group other than 0, and the repository has no `examples/*.shade.ts`. One test pins a moved number: `src/compiler/ts/pure-alias.test.ts:261-265` (test 12). Nobody searched the downstream repositories. A host that hard-codes these numbers must read `reflect()` instead.

## Owner's decisions

- OD-3 (the language stays small). The author states the group, and the compiler cannot decide it. The compiler numbers the slots, so `binding<N, T>` is not added.
- OD-9 (a program need not map one to one). GLSL has no group. The compiler lowers the group as a placement label, and does not refuse the form.
- OD-11 (a feature WebGL2 lacks is TypeShade's work). WebGL2 has no bind group. The GLSL tier accepts `group<G, T>` and gives the same result.
- OD-12 (a form TypeScript accepts is not refused for the compiler's convenience). `group<1, uniform<Obj>>` is a plain TypeScript type, and the editor reads it as one.
- OD-13 (a form with one meaning is read; one with none is refused with its reason). `group<…>` on a non-binding is refused with a sentence.
- OD-14 (a new name waits for the owner). `group` is a new name. Question 1 asks.
- OD-4 (show the owner what changes). The example is above.
- OD-1 (a language of its own). The proposal does not rest on a TypeScript tool's acceptance of any candidate.

This proposal reverses no entry.

## Why the compiler cannot do it

The author writes the group, because the compiler cannot know how often a host changes a binding. Two uniforms of one type may change once a frame or once an object, and nothing in the program says which. The compiler cannot infer it from the types, from the stages that read the binding, or from the shader body. A host can choose a group after compilation only by repeating the choice in each host, and then the source no longer says where its bindings are (S5). The compiler does the rest: it numbers the slots, it keeps a counter for each group, it derives `maxBindGroups` and `maxBindingsPerBindGroup` from the groups the entry reaches, and it lowers the group on the GLSL tier.

## What it touches

- Rule 1.8: its sentence on a binding gains `group<G, T>` as an example. Rule 6.1: the forms of a resource gain `group<G, T>`, and its sentence "its binding slot is the source order of `declare` in the file" becomes the source order within the binding's group. Rule 6.7: `group` joins the attribute names the compiler reads, as a type like `builtin` and `location`. Rule 6.11: a sentence says a module may have no group-0 binding, and the console buffer is still in group 0. Rule 11.11: the sentence on the tiers says the group is a placement label on WebGL2.
- Surface §1: rows for `group<G, T>`. The sentence that `declare` takes group 0 becomes "group 0 unless the type says otherwise". The text on `TS8028` for `@group` names `group<G, T>` as the remedy. The sentence on the slot counter says it is one for each group.
- Names: `group` joins `src/__api__/author-names.md` (a WGSL attribute name used as a type, as `location` is).
- Codes: none new. The codes follow the precedents of the same shapes (Measured): a bad argument of `location<n, T>` is `TS8028` (`@location takes one non-negative integer literal: @location(0).`), and a `declare` whose type is no binding is `TS8099` (`declare "a" must be uniform<T>, storage<T>, a texture, a sampler or override<T>.`). A collision stays `TS8099`. The texts are chosen at implementation and pinned by tests (OD-14, change 3). Draft sentences:
  - `group<G, T> takes a whole number from 0 and a binding type. Write "declare const obj: group<1, uniform<Obj>>".` (`TS8028`, as `location<n, T>`)
  - `group<G, T> marks a binding of a declare statement. "x" is a local variable.` (`TS8002`)
  - `group<G, T> does not mark an override. An override has no bind group.` (`TS8002`)
  - `"obj" is marked with group<…> twice.` (`TS8002`)
- Front end: `src/compiler/ts/bindings.ts` reads the wrapper and keeps one counter for each group. `src/compiler/ts/builtin-check.ts:134-136` gets a remedy sentence for `@group`; `@binding` keeps its sentence. Other readers match a binding's type by its spelling and must see through the wrapper, or the wrapper is removed once before them: `src/compiler/ts/type-map.ts:840` (likely through `ATTRIBUTE_TYPES`, as `location`), `src/compiler/ts/object-reference/places.ts:25` and `src/compiler/ts/module-vars.ts:147`. The linker classifies any typed `declare` as a binding (`src/compiler/ts/link/statements.ts:85`), so it needs no change.
- Linked programs: `compileLinked` compiles one linked source with one call of `collectBindings` (`src/compiler/ts/source-file.ts:471-538`). The per-group counter therefore numbers the bindings of all linked files in the order of the linked source, as the single counter does today.
- Ambient library: `src/language-service/ambient/binding-types.ts` gains `type group<G extends number, T> = T`. The hover already writes `@group(n) @binding(m)` from the compiler's binding (`src/language-service/hover/binding-line.ts:36`).
- Runtime: `src/runtime/program.ts` already makes a layout for each group (Fact 1). `src/core/compute/runner.ts` and `src/core/compute/runner/webgpu.ts` read group 0 only, and both change (Decision 6). `src/rhi/cpu/binding.ts` and `src/rhi/webgl2/pipeline-slots.ts` already work for each group.
- Records: `docs/capability-coverage.md` (the bind group rows that issue #638 cites), `CHANGELOG.md`, `src/__api__/surface.md`.

### WebGL2 and the CPU tier

- WebGL2 (Facts). The GLSL writer binds each uniform block and sampler by name and writes no group (`glslBindingNames`, `src/core/backends/glsl/lowering.ts:28`). The RHI gives a block binding point and a texture unit in one count over all groups (`src/rhi/webgl2/pipeline-slots.ts:15-46`). The runtime's WebGL2 draw puts every binding into one synthetic layout, with the index `entries.length` (`src/runtime/gl-draw/render-programs.ts:154-205`), and sets group 0 only (`src/runtime/gl-draw/render-pipeline.ts:193`). So the group has no effect there, and two groups that each hold slot 0 do not collide. This is a lowering by OD-11, and it needs no refusal. `reflect()` still reports the group, for a plain host that maps by name.
- CPU (Facts). The RHI keys a bound resource by group and slot (`src/rhi/cpu/binding.ts:13-48`), and the oracle's `setBinding` takes a name (change 0181, F6). A second group goes through the same code. A test proves it.
- Inference: the WebGL2 draw is the one path that needs a test with two groups that each hold slot 0.
- Fact: the WebGL2 RHI pairs a texture with its sampler by a slot number in the texture's own group (`samplerBinding`, `src/rhi/rhi.ts:142`; `group!.entries.get(slot.sampler)`, `src/rhi/webgl2/render-pass.ts:311`). The draw above flattens all groups into one layout first, so a texture in group 1 and its sampler in group 0 still pair there. Inference: a path that keeps one layout for each group cannot pair them. Test 6 covers this case.

### Limits

`maxBindGroups` is one more than the highest group an entry reaches (`src/runtime/limits.ts:88-100`, `changes/0051-device-limits.md:240`). `maxBindingsPerBindGroup` is one more than the highest slot. Both derivations stay. Their effects:

- A program that uses only group 3 needs `maxBindGroups` 4. The runtime makes an empty layout for groups 0 to 2 (Fact 1). The cost is those layouts and bind groups.
- A pipeline whose need passes the device limit is refused by name before WebGPU is called (change 0051). The compiler does not know the device and refuses no `G` (Question 5).
- The WebGPU default for `maxBindGroups` is 4 (Specification, not re-read; the repository holds no copy of the limits table). The CPU RHI's table records the same number, `maxBindGroups: 4` and `maxBindingsPerBindGroup: 1000` (`src/rhi/cpu/device.ts:45-46`, Fact). The WebGL2 RHI reports no `maxBindGroups` (`src/rhi/webgl2.ts:131-137`, Fact). Inference: a program that uses group 4 runs on WebGL2 and is refused by name on the CPU tier and on a default WebGPU device. This is a cost of Question 5. A render pipeline also counts toward `maxBindGroupsPlusVertexBuffers` (change 0051).
- `maxBindingsPerBindGroup` falls for a program that mixes groups, because each group counts its own slots (Decision 3).

### Diagnostics

| Case                                                        | Result                                      |
| ----------------------------------------------------------- | ------------------------------------------- |
| `group<G, T>` with a `G` that is not a whole-number literal | `TS8028`, in the compiler and in the editor |
| `group<1, f32>` (`T` is no binding type)                    | `TS8099`, the text of a non-binding today   |
| `group<…>` on a local or a parameter                        | `TS8002`                                    |
| `group<…>` on an override                                   | `TS8002`                                    |
| `group<1, group<2, T>>`                                     | `TS8002`                                    |
| Two bindings on one group and slot                          | `TS8099`, text as today (Decision 4)        |
| A `@group(1)` decorator                                     | `TS8028`, the remedy names `group<G, T>`    |

### Both halves (Rule 12.7)

The compiler reads the wrapper in `bindings.ts`. The language service reads `type group<G extends number, T> = T`, so the checker gives `obj` the type that `uniform<Obj>` gives, and serves the editor. A test of each row above uses `bothTake` or `bothRefuse` of `src/testing/both-halves.ts` (`CLAUDE.md`, "A test reads both halves"). `src/language-service/ambient-parity.test.ts` holds the shape of a program that both must agree on.

### Tests (Proposal)

1. `compile()` of the example above gives `@group(0) @binding(0)` and `@group(1) @binding(0)`, and the GLSL carries no group.
2. A program with no `group<…>` compiles to the same bytes as at the baseline (a golden).
3. One counter for each group: three bindings in groups 0, 1 and 0 take slots 0, 0 and 1. The two programs of "The counter today" take the numbers of Decision 3.
4. Each row of the diagnostic table, in both halves.
5. `reflect()` reports the group, and the hover shows `@group(1) @binding(0)`.
6. The runtime on the CPU tier and on WebGL2 draws and dispatches a program whose bindings sit in two groups, and gives the same pixels or words as one group (OD-9). One case puts a texture in group 1 and its sampler in group 0. On WebGPU the same test runs in the gate that has a device.
7. The derived need is `maxBindGroups` 2 for the example, and 4 for a program that uses group 3 only.
8. A program that records the console and has no group-0 binding gets `_console` at group 0, slot 0, and a need of `maxBindGroups` 2 when it also uses group 1 (Rule 6.11).
9. The portable kernel runner takes a binding in group 1 on the WebGPU tier (Decision 6).
10. Tint accepts the WGSL of each valid form (Rule 13.3).
11. An exported `group<1, uniform<T>>` of an exported class is a `Uniform<T>` in the host view, as it is without the wrapper (Rule 6.1, change 0138).
12. Existing tests that pin the moved numbers change with the counter: `src/compiler/ts/pure-alias.test.ts:261-265` pins `live` at group 0, slot 5 after `explicit` at group 1, slot 4, and Decision 3 gives `live` slot 1. `src/compiler/ts/stage3.test.ts:668-672` pins the `@group` text that the new remedy changes.

## What it removes

- The global slot counter of `collectBindings` (`src/compiler/ts/bindings.ts:47`, `:76`, `:99`), and the surface §1 sentence that a mix of `declare` and the call form shares one slot counter.
- The need to rewrite a `declare` binding as the call form, with a stated slot, to put it outside group 0.
- The group-0 refusal of the portable kernel runner on the WebGPU tier (`src/core/compute/runner.ts:46-55`).
- Nothing an author writes today stops compiling. A program that uses group 0 only compiles to the same bytes (test 2).

## What it owes downstream

- `typeshade.github.io`: the guide pages on resources and bind groups, en and ko, gain `group<G, T>`, and their statement that every `declare` binding takes group 0 changes. The API reference comes from the compiler's source. When the pin moves, the site records `0190` in `compiler-changes.md`. Not searched.
- `vscode-typeshade`: the skill's reference on resources gains `group<G, T>`, and its sentence on a refused decorator changes. The completion list takes `group` from the ambient library. `compiler-changes.md` records `0190`. Not searched.
- Other downstream repositories are not in the front matter. A host that hard-codes the slot numbers that Decision 3 moves must read `reflect()`. Nobody searched them.

### Draft impact estimate

Known: one front-end reader, one ambient alias, one runner change, one surface section, one author name and about ten tests. Unknown: the effort of the portable runner change, and whether any downstream program has slot numbers that Decision 3 moves. No duration or cost is estimated. The owner answered every question below on 2026-12-14. No decision remains to resolve before acceptance.

## Questions for the owner

1. **The name and the form (OD-14).**
   - Action: choose S1, `group<G, T>`, or S2, the decorator `@group(G)`.
   - Recommendation: S1. The name `group` is WGSL's, and the form is Rule 1.8's and that of `location<n, T>` (Rule 6.6). It needs no change of a rule's direction: Rules 1.8, 6.1, 6.7, 6.11 and 11.11 gain text ("What it touches").
   - Risk: S1 adds a wrapper type. S2 needs an amendment of Rule 6.7 and a reversal of change 0008's `TS8028` for `@group` first.
   - Undo: possible before the first release (OD-6).
   - **Decision (2026-12-14).** S1, `group<G, T>`, as in `declare const frame: group<1, uniform<Frame>>`.
2. **No `binding<N, T>`.**
   - Action: add no author-written slot.
   - Recommendation: yes, add none. The compiler can number slots (OD-3).
   - Risk: a host that needs a fixed slot keeps the sketch form.
   - Undo: possible.
   - **Decision (2026-12-14).** No `binding<N, T>`.
3. **One slot counter for each group.**
   - Action: number the slots of each group on its own.
   - Recommendation: yes. A slot then depends on its own group only.
   - Risk: it moves the slots of a program that mixes sketch-form groups with `declare` (Measured).
   - Undo: possible. Nothing is released (OD-6).
   - **Decision (2026-12-14).** One slot counter for each group.
4. **The portable kernel runner.**
   - Action: remove its group-0 refusal in this change.
   - Recommendation: yes (OD-11).
   - Risk: one more file in the change.
   - Undo: possible.
   - **Decision (2026-12-14).** Remove the portable kernel runner's group-0 refusal in this change.
5. **A compile-time upper bound on `G`.**
   - Action: refuse a `G` above a fixed number at compile time, or none.
   - Recommendation: none. The runtime refuses a pipeline past the device limit by name (change 0051).
   - Risk: a `G` of 9 compiles and fails at pipeline creation on a default device. A `G` of 4 or more runs on WebGL2 and is refused on the CPU tier ("Limits").
   - Undo: possible.
   - **Decision (2026-12-14).** No compile-time upper bound on `G`.
   - Amendment (2026-12-21, review of PR #2366). The decision stands: no bound for a device limit. A `G` above 2147483647 does not fit the `@group` literal that the compiler emits, so it is refused as a bad `G` (`TS8028`, "group<G, T> takes G up to 2147483647, the largest i32."). Measured against Tint on 2026-12-21: an `@group` literal with no suffix is an `i32`, `@group(2147483647)` is accepted, and `@group(2147483648)` and `@group(4294967295)` are refused ("cannot be represented as 'i32'"). This is a validity bound, not a limit of a device.
6. **`setBindGroup` frequency.**
   - Action: include a skip of a repeated `setBindGroup` in this proposal, or not.
   - Recommendation: leave it out. No measurement supports it.
   - Risk: the runtime sets all groups at each dispatch, so a host sees no saving from the runtime alone. A host that builds its own bind groups from `reflect()` does.
   - Undo: possible.
   - **Decision (2026-12-14).** A skip of a repeated `setBindGroup` is out of scope.

**The owner's answer.** On 2026-12-14 the owner answered all six questions with "추천대로 진행해주세요" ("proceed as recommended"), in the orchestrating session's conversation. Each decision above is the recommendation of its question. This approves the name `group` and the form `group<G, T>` (OD-14). The implementing pull request still shows one example before and after, and waits for the owner's "merge", because it adds an author-facing name (`CLAUDE.md`, Merging). This revision sets `status: accepted`. The merge of this proposal is the agreement (`changes/README.md`, Accepted).

### Independent review record

One independent review ran on 2026-12-14 at branch head `baef308c4`, against `origin/main` at `5087433a4`. The reviewer was a Claude Opus sub-agent that did not write the proposal. It read `CLAUDE.md`, `docs/owner-decisions.md`, `changes/README.md` (Independent review), Rules 1.4, 1.6 to 1.8, 2.1, 6.1, 6.6, 6.7 and 6.11, `docs/dx.md`, `docs/compiler-owns-performance.md` and the cited code. It measured the "before" forms with `compile()` and `bothHalves` of `src/testing/both-halves.ts`, run with Bun.

The five questions of `changes/README.md`:

- What the author learns. One wrapper type, `group<G, T>`, and that a slot is counted within its group. An author who never writes it learns nothing new.
- Can the compiler do it. Not the group. The compiler can see which entries reach a binding, but not how often the host changes it. "Why the compiler cannot do it" holds. The slot stays the compiler's (Decision 2).
- Conflicts. Rule 1.8 against S2 is a matter of reading (finding R1). S1 fits both readings, since a type of the surface is one of Rule 1.8's three forms. No OD entry is reversed: OD-3 (the slot stays the compiler's), OD-8 (no decorator name is taken), OD-11 and OD-15 (WebGL2 accepts the form), OD-12 and OD-13 (a bad `G` has no meaning on the GPU and is refused with its reason), OD-14 (the owner chose the name).
- Before and after. "Before and after" above. Measured: the "before" emits `@group(0) @binding(1)` for `obj`, and `group<1, uniform<A>>` today draws `TS8099` in the compiler and `TS2304` in the editor.
- What it removes. "What it removes" above.

| #   | Finding                                                                                                                                                                                                                                                                                                                                    | Severity   | Answer                                                                                                                                                         |
| --- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ---------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| R1  | S2's "Against" said S2 conflicts with Rule 1.8. Rule 1.8 admits an attribute on the declaration it marks (`docs/language-design.md:108`). Its third sentence (`:110`) can be read either way for a binding's group. The real obstacles are Rule 6.7's list and change 0008's `TS8028`.                                                     | should-fix | Fixed. S2 "Against" and Question 1's risk.                                                                                                                     |
| R2  | Rule 6.7 lists the attribute names the compiler reads, `builtin` and `location` among them as types. `group` must join it. The proposal did not touch Rule 6.7.                                                                                                                                                                            | should-fix | Fixed. Front matter `rules` and "What it touches".                                                                                                             |
| R3  | Rule 6.1 says a slot is "the source order of `declare` in the file". The per-group counter changes that sentence, which "What it touches" did not name.                                                                                                                                                                                    | should-fix | Fixed. "What it touches".                                                                                                                                      |
| R4  | The diagnostic codes did not follow precedent. `TS8002` is `UNKNOWN_TYPE`. A bad `location<n, T>` argument is `TS8028`, and a `declare` of no binding type is `TS8099` (Measured).                                                                                                                                                         | should-fix | Fixed. "Codes" and the diagnostics table.                                                                                                                      |
| R5  | Three other front-end readers match a binding's type by its spelling: `type-map.ts:840`, `object-reference/places.ts:25`, `module-vars.ts:147`. Only `bindings.ts` was named.                                                                                                                                                              | should-fix | Fixed. "What it touches", Front end.                                                                                                                           |
| R6  | An existing test pins a number that Decision 3 moves: `src/compiler/ts/pure-alias.test.ts:261-265` (`live` at slot 5). `stage3.test.ts:668-672` pins the `@group` text. The draft said nobody searched.                                                                                                                                    | should-fix | Fixed. "The counter today" and test 12.                                                                                                                        |
| R7  | The WebGL2 RHI pairs a texture with its sampler by a slot in the texture's own group (`render-pass.ts:311`). The flattened draw layout hides it, but a test must hold a texture and its sampler in two groups.                                                                                                                             | should-fix | Fixed. "WebGL2 and the CPU tier" and test 6.                                                                                                                   |
| R8  | The CPU RHI caps `maxBindGroups` at 4 (`src/rhi/cpu/device.ts:45`), and WebGL2 reports no cap. With no compile-time bound, group 4 runs on WebGL2 and is refused on the CPU tier and a default WebGPU device.                                                                                                                              | should-fix | Fixed as a recorded cost of Question 5 ("Limits"). The owner accepted that recommendation.                                                                     |
| R9  | The draft did not say that TypeShade's own runtime gains nothing measured (Facts 3 and 4). The benefit is for a host on `reflect()`, a lower layer (`docs/dx.md`, principle 6).                                                                                                                                                            | should-fix | Fixed. "Why", the inference after Fact 5.                                                                                                                      |
| R10 | An exported `group<…>` binding must keep its host view (`Uniform<T>`, Rule 6.1, change 0138). No test held it.                                                                                                                                                                                                                             | should-fix | Fixed. Test 11.                                                                                                                                                |
| R11 | Fact 2 cited `src/runtime/program.ts:368-380` for `bindGroup`. It is `src/runtime/runtime.ts:368-383`.                                                                                                                                                                                                                                     | nit        | Fixed.                                                                                                                                                         |
| R12 | The README question "What does the change remove" had no answer.                                                                                                                                                                                                                                                                           | nit        | Fixed. "What it removes".                                                                                                                                      |
| R13 | Rule 2.1(a) names a WGSL attribute "reached as a decorator". `group<G, T>` reaches it as a type. `location` and `builtin` already do so, and `surface-names.test.ts:118` classifies them by `wgsl.attributes`, where `group` is listed. No collision: `group` is in no list of `src/__api__/author-names.md` or the ambient library today. | nit        | Open — the wording of Rule 2.1(a) lags the precedent of `location`. A separate `Change: none` documentation fix can align it. It does not block this proposal. |
| R14 | WebGPU's default `maxBindGroups` of 4 is not in the repository as specification text. The CPU RHI's table agrees.                                                                                                                                                                                                                          | nit        | Fixed. "Limits" says so.                                                                                                                                       |

Checked and found true: the counter lines of `bindings.ts`, `group: 0` at `:247` and `:362`, the runner's refusal, `getBindGroupLayout(0)`, Facts 1, 3, 4 and 5, Decision 5 (`console-buffer.ts:300` takes group 0 only), the GLSL and WebGL2 facts, `changes/0051-device-limits.md:240-241`, and the measured texts of `TS8028` and `TS8099`. `compileLinked` keeps working under a per-group counter ("What it touches", Linked programs).

No finding needs the owner. R13 is a follow-up: a `Change: none` documentation fix of Rule 2.1(a), in its own pull request.

### Approval and plan record

- Decision. On 2026-12-14 the owner answered all six questions with "추천대로 진행해주세요". "Questions for the owner" records each answer. No decision remains to resolve before acceptance.
- PR evidence. Pull request #2284, branch `claude/proposal-0190-binding-group`. Merging it with `status: accepted` is the agreement (`changes/README.md`, Accepted). Git records the approved revision. This document does not name its own commit hash.
- Scope. This document as merged: Rules 1.8, 6.1, 6.7, 6.11 and 11.11, surface §1, the author-facing name `group`, no new code, no export, no example.
- Independent review. One review ran (above). No finding is open for the owner.
- Follow-up. R13: a `Change: none` documentation fix of Rule 2.1(a), so that it covers a WGSL attribute reached as a type. Its own pull request. Status: not started.
- Owner's merge. The implementing pull request adds the author-facing name `group`. It shows one example before and after, and waits for the owner's "merge" (`CLAUDE.md`, Merging).
- Validation required. The tests of "Tests (Proposal)", the gates of `AGENTS.md#tests` that the change reaches, `bun run docs:impact`, `bun run docs:refs`, the golden and API-surface bakes and the compile gate.

### Configuration and validation record

This record does not yet apply. Delivery will require the accepted proposal revision, the implementing pull requests, and the results of the tests above, each with its tested configuration.
