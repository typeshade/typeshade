---
id: "0209"
title: A shader module declares a function or a global that the host's own shader text supplies
status: draft
rules:
  - "6.1"
  - "6.12"
  - "8.20"
  - "9.6"
  - "11.10"
  - "11.11"
surface:
  - 1
  - 14
  - 69
  - 79
exports:
  - CompileOptions
  - ExternRequirement
  - LoadOptions
  - ModuleDecl
  - Pack
  - Reflection
  - compileModule
  - compileModuleJs
exports-removed: []
codes: []
examples: []
names:
  - extern
downstream:
  - repo: typeshade.github.io
    what: The resources page, the functions page and the GLSL migration table say that a symbol of the host prelude has no spelling in the language. They need the two forms, and the API pages of the exports change. Not searched. compiler-changes.md records 0209
  - repo: vscode-typeshade
    what: The hover and the completion of the two forms come with the language service. The skill's text and a snippet, if it lists the declarations, need the two forms. Not searched. compiler-changes.md records 0209
---

<!-- doc-refs: skip-file — a proposal names the files it will add, which this tree does not have -->

**Document control**

| Field                         | Record                                                                                                                                                                                    |
| ----------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Identity and status           | Change 0209, `draft`.                                                                                                                                                                     |
| Date and attribution          | 2026-12-23, KST (authorship). Written by an agent session for issue #2922, which the owner opened on the same day.                                                                        |
| Applicability / Effectivity   | `src/compiler/ts/`, the IR and the optimizer of `src/core/`, the three backends, `reflect()`, the manifest, `typeshade/runtime` and the language service. No release version is assigned. |
| Review baseline               | `main` at `87e38e50`. The measurements below ran at that commit on 2026-12-23.                                                                                                            |
| Review and revision authority | No pull request is assigned yet. Git records the revisions.                                                                                                                               |

In this document, the _host_ is the program that compiles the emitted shader text. A _host symbol_ is a
function or a global that the host's own shader text (its _prelude_) defines.

## What changes

A map or engine library adds its own GLSL to a shader before it compiles the shader. A shader that runs
there must call a function of that GLSL. The author knows the name and the signature, and has no body.

```ts
"use typeshade";
declare function hostProject(p: vec2, height: f32): vec4;
declare const u_gain: extern<f32>;

interface VsOut { pos: builtin<"position">; }

@vertex
export function vs(p: location<0, vec2>): VsOut {
  return { pos: hostProject(p * u_gain, 0.) };
}
```

|        | The shader file                                                                                                                                                          |
| ------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Before | `TS8020`: Function "hostProject" needs a body (no ambient declarations). `TS8099`: declare "u_gain" must be uniform<T>, storage<T>, a texture, a sampler or override<T>. |
| After  | It compiles. The GLSL and the WGSL hold the call and the read, and no definition, prototype or declaration of either name. `reflect()` lists both, with their types.     |

The body of the GLSL `main` after the change (the same module, measured through the IR builder's `externFn`
and `externVar`):

```glsl
vec2 p = a_p;
gl_Position = hostProject((p * u_gain), 0.0);
```

### The question for the owner: how the author writes it

The spellings are compared on the example above. Each one gives the same IR and the same emit.

| Spelling                               | The function                                                         | The global                           |
| -------------------------------------- | -------------------------------------------------------------------- | ------------------------------------ |
| **S1 (recommended)**, TypeScript's own | `declare function hostProject(p: vec2, height: f32): vec4;`          | `declare const u_gain: extern<f32>;` |
| S2, an attribute                       | `@extern declare function hostProject(p: vec2, height: f32): vec4;`  | `declare const u_gain: extern<f32>;` |
| S3, a type                             | `declare const hostProject: extern<(p: vec2, height: f32) => vec4>;` | `declare const u_gain: extern<f32>;` |

The entry is the same in all three: `return { pos: hostProject(p * u_gain, 0.) };`.

**What each spelling costs and gives.**

| Question                            | S1, bare `declare function`                                | S2, `@extern declare function`                                                                      | S3, `declare const f: extern<(…) => R>`                                  |
| ----------------------------------- | ---------------------------------------------------------- | --------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------ |
| What the author learns              | Nothing for a function. The type `extern<T>` for a global. | The attribute `@extern` and the type `extern<T>`.                                                   | The type `extern<T>`, for both.                                          |
| What TypeScript says of it          | It accepts the form.                                       | It parses the form and reports TS1206. The service must drop that report, as it does for `@vertex`. | It accepts the form.                                                     |
| Rules 1.4 and 1.8                   | TypeScript's spelling carries the meaning (Rule 1.4).      | A mark on a function is an attribute (Rule 1.8).                                                    | A function is written as a value, although TypeScript has a form for it. |
| What a bare `declare function` gets | It is the form.                                            | A refusal that names the attribute.                                                                 | A refusal that names the type.                                           |
| Owner's entries                     | OD-3 and OD-12 point to it.                                | It stands only if the owner reads the bare form as one with several meanings (OD-13; see below).    | The same as S2.                                                          |

**What happens to a mistake.**

| The mistake                                                    | S1                                                      | S2 and S3                        |
| -------------------------------------------------------------- | ------------------------------------------------------- | -------------------------------- |
| The author forgets the body: `function f(x: f32): f32;`        | Refused (`TS8020`), as today.                           | The same.                        |
| The author calls a name that nothing declares                  | Refused (`TS8004`), as today.                           | The same.                        |
| The declaration misspells the host's name                      | It compiles. `reflect().requires` holds the wrong name. | The same.                        |
| The author writes `declare function` where an `import` belongs | It compiles. See "Where the mistake shows" below.       | Refused, with the marker to add. |
| The author forgets `uniform<…>`: `declare const tint: vec4;`   | Refused (`TS8099`), as today.                           | The same.                        |

So the three spellings differ on one mistake only. `declare` is a word that the author must write, and in
TypeScript it means "this exists, and something else supplies it".

**Where the mistake shows under S1.** The compiler cannot know that a host has no such function. It gives the
symbol at four places, before a driver reads the text:

1. The hover of the name says "supplied by the host".
2. `reflect().requires` and the manifest list it, and a host compares the list with its prelude.
3. A build for `typeshade/runtime` prints one note that names each host symbol and its line.
4. `typeshade/runtime` refuses the program at load, with the names (below).

**Recommendation: S1.** `declare function` already has this meaning in TypeScript, and Rule 6.1 already gives
the reason for `declare` on a resource: it is "TypeScript's own word for a value that exists elsewhere". A
marker would state it twice (OD-3). A refusal of the bare form would refuse what TypeScript accepts (OD-12).

**Why the global has a type and the function has none.** `declare const x: T` has several meanings on the GPU:
a uniform, a storage buffer, an override or a global of the prelude. Rule 6.1 asks the type to say which, and
a plain `T` is refused today. That refusal stays (OD-13), and it catches a forgotten `uniform<…>`. `extern<T>`
is one more row of the list. `declare function` has one supplier only, the host, so there is nothing to choose.

**When S2 is right.** Issue #2922 says that the bare form may be too easy to write by mistake, and that a
marker is fine. If the owner reads a bare `declare function` as a form with two meanings ("the host supplies
it", and "I forgot an import"), OD-13 asks for a refusal, and S2 follows from Rule 1.8. The refusal is then:

`Function "hostProject" has no body. If the host's shader text supplies it, write "@extern declare function hostProject(…)"; if another shader module exports it, import it.`

**The name `extern`.** WGSL and ECMAScript have no such name, so it is a row of Rule 9.6, in the family
"resources". C, C++ and HLSL use the word for "declared here, defined elsewhere", and the IR builder has
`externFn` and `externVar`. The alternative `host<T>` is not recommended: in this repository "host" also names
the JavaScript that imports a shader module (Rule 8.20), and `declare const u_gain: host<f32>` could be read
as a value that JavaScript sets.

**Other forms that were considered for the global.**

- `declare const u_gain: f32`. Rejected: several meanings, as above.
- `declare const u_gain: uniform<f32>` with a compile option that lists the names the host declares. It adds no
  name. Rejected: the shader and the host's configuration must then agree, the editor does not see the option,
  and a host global need not be a uniform. Without the option, that line emits a std140 block (F6).

### The meaning of a host symbol

The rules below hold for each spelling. They become Rule 6.12 and surface §79.

**D1. The emit.** Both writers emit the call and the read under the authored name. They emit no definition, no
prototype and no declaration.

- GLSL ES 3.00 needs a declaration before its use. A host that owns the header takes `source` and `preamble`
  from `emitGlslFragment(module, stage, { entryPoints: true })` and puts its prelude between them.
  `compile().glsl.vertex` is the text with its header, and it does not compile alone.
- WGSL reads module-scope declarations in any order (WGSL, "Declaration and Scope"). A WebGPU host appends its
  text: ``code: `${compiled.wgsl}\n${prelude}` ``. For a function, the prelude holds
  `fn hostProject(p: vec2<f32>, height: f32) -> vec4<f32>`. For a global it holds any module-scope value of that name (`const`,
  `override`, `var<private>` or `var<uniform>`).

**D2. The name.** The name is the contract with the host. No pass renames it: `mangle()`, `obfuscate()` and the
renames of the writers keep it.

- _A name the compiler makes._ A temporary, a mangled name or a helper of a writer (`_cse0`, `mod_`, `a_p`)
  gives way, and the host symbol keeps its name. A helper library with fixed names (`df64_*`, `_fp64`, `_rs_*`)
  is the exception until it can be respelled. A program that uses both is refused as "not supported yet".
- _A name that a target cannot spell._ The host cannot define it in that target either. Rule 3.3 for WGSL and
  Rule 3.4 for GLSL already give the answer: the writer uses a fresh spelling, and the record says it.
  `requires` holds `wgsl` and `glsl` for each symbol. An example is `ref`, which WGSL reserves and GLSL ES 3.00
  does not: the GLSL holds `ref`, and the host defines the WGSL function under the name in `requires[i].wgsl`.
- _A name that the file also declares_ is refused, as a second declaration of one name.
- _A name of a builtin_ (`sin`): the file's declaration wins (Rule 9.5), so the call reaches the host's function.
  GLSL ES 3.00 lets no shader redefine a builtin, so the GLSL uses the fresh spelling.

**D3. The types.** A parameter and a result take the types that have one spelling in both targets and that the
host can write without a declaration of the module.

| Type                                                              | Parameter         | Result              | `extern<T>`       |
| ----------------------------------------------------------------- | ----------------- | ------------------- | ----------------- |
| `f32`, `i32`, `u32`, `bool`, and the vectors and matrices of them | yes               | yes                 | yes               |
| no value (`void`)                                                 | not applicable    | yes, as a statement | no                |
| a struct, a class, an array                                       | not supported yet | not supported yet   | not supported yet |
| a texture, a sampler                                              | not supported yet | no (WGSL has none)  | not supported yet |
| `f64` and its vectors                                             | refused: `f32(x)` | refused             | refused           |
| a function                                                        | refused           | refused             | refused           |

- _Objects and OD-5._ JavaScript passes the caller's object, and a function that writes its parameter changes
  it. The compiler finds these writes in the body, and a host function has no body to read. The host's text
  would also need the struct's emitted name, which `mangle()` changes. So an object is "not supported yet",
  and the sentence says to pass its fields. It is never passed as a silent copy.
- _`f64`_ is a pair that the compiler chose, and the author cannot spell the bridge (Rules 2.2 and 2.3). The
  sentence names `f32(x)`.
- A parameter that is optional or has a default, a rest parameter, a type parameter and a second signature are
  "not supported yet". The result type must be written, since no body gives it.
- An `extern<T>` is read-only. A write is `TS8005`, and TypeScript's TS2540 or TS2588 merges into it, as for a
  `uniform<T>`. `declare let x: extern<T>` and `group<G, extern<T>>` are refused.

**D4. Where it stands.** The declaration stands at the top of a shader file. It may be exported, and another
shader file may import it (Rule 3.9), so a library can hold the declarations of one engine in one file. The
name stays as written in the file that declares it. Two files that declare one name with one signature declare
one symbol. Two signatures are refused. A stage attribute on it is refused, and so is a `declare` inside a
namespace. An exported host symbol is not a function that JavaScript can call. The host view gives it the type
`never`, with the reason, as Rule 6.1 does for some resources.

**D5. What the optimizer assumes: nothing.** The author states no property, and the language has no word for
one (OD-3). The compiler treats a host function so:

- It can have an effect, read state of the prelude, use a derivative or discard. So each written call runs where it
  is written, as often as it is written, and in order (Rule 7.9). No pass merges, moves, speculates or removes
  one. An author who wants one call writes `const q = hostProject(p, 0.);`.
- Its result is not constant. Its uniformity is `unknown` and at most that of its arguments, as for a function
  of the file today (`src/core/passes/uniformity/classify.ts`).
- The compiler cannot see a derivative inside it. A call under non-uniform control flow gets no diagnostic. On
  WebGPU the device checks the joined text and refuses the program (F7).
- An `extern<T>` holds one value for one invocation, except across a call of a host function, which can write
  it. Its uniformity is `unknown`.

**D6. `reflect()` and the manifest.** `reflect().requires` exists and lists `externVar` declarations. It gains
the functions, and becomes a union on `kind`:

```ts
[
  {
    kind: "function",
    name: "hostProject",
    wgsl: "hostProject",
    glsl: "hostProject",
    params: [
      { name: "p", type: "vec2<f32>" },
      { name: "height", type: "f32" },
    ],
    result: "vec4<f32>",
  },
  { kind: "global", name: "u_gain", wgsl: "u_gain", glsl: "u_gain", type: "f32" },
];
```

- The list holds each symbol that an entry or an exported function reaches. A file that imports twenty
  declarations and calls one requires one.
- `emitFragment(…).requires` and `emitGlslFragment(…).requires` keep their shape, a sorted list of emitted
  names. The GLSL list is that of the stage. A composer reads the types from `reflect()`.
- The manifest carries the same list in a field `requires`, and its schema number rises by one, so a runtime
  that does not know the field refuses the manifest (Rule 11.10).

**D7. The CPU tier.** The host gives the implementation where it asks for the CPU run:

```ts
const compiled = compile(source, {
  externs: { hostProject: (p, height) => [p[0], p[1], height, 1], u_gain: 2 },
});
compiled.eval("vs", [[0.5, 0.5]]);
```

- Values are the host values of Rule 8.21: a number, a boolean, a tuple. The result is checked against the
  declared type and rounded to `f32`. `compileModule()` and `compileModuleJs()` take the same option.
- `compile()` gives no diagnostic when an implementation is missing, since the emit does not need it. The
  error comes from `eval`, before the first statement runs, for a function that can reach the symbol:
  `Cannot evaluate "vs": it uses "hostProject", which the host supplies. Pass an implementation: compile(source, { externs: { hostProject: (p, height) => … } }).`
- A key of `externs` that the module does not declare throws a `TypeError` that names it.

**D8. `typeshade/runtime` and the host import.** The runtime makes its shader modules itself, from the text of the
manifest, so no prelude can reach them. In this change it refuses a program with a host symbol, on each tier,
at `device.load()` and at the first call through an import. It makes no shader module first:
`"scene.shade.ts" needs hostProject and u_gain, which the host's shader text supplies. typeshade/runtime does not take host shader text yet; compose the text of compile() or emitGlslFragment() with yours.`
The import itself does not throw, since a page may read the manifest only. A program that declares a host symbol
and does not reach it loads. A later change can add the text to `LoadOptions` (question 3).

**D9. `glsl.library` (change 0176, D8) stays absent** for a module that reaches a host symbol, with its one
warning. The reason of 0176 holds: the text alone does not say what it needs. `emitGlslFragment()` gives the text and
`requires` in one object, and the warning names it. Cost: a helper module with a host symbol gets that warning at
each compile. A module that declares a symbol and does not reach it has a `library`.

**D10. The editor.** Both halves take and refuse the same programs, with the same texts (Rule 12.7).

- Hover on `hostProject` shows the signature, the author's doc comment and "supplied by the host". Hover on
  `u_gain` shows `f32` and the same words. Completion offers both names. Go-to-definition opens the declaration.
- Completion offers `extern` where it offers `uniform`. Its declaration carries TSDoc (OD-20).

**D11. The texts of the refusals.** The agent chooses the words (OD-14, change 3). Under S1:

- `function f(x: f32): f32;` gets `Function "f" needs a body. If the host's shader text supplies it, write "declare function f(…)".`
- `declare const x: f32` gets the sentence of today with `extern<T>` in its list.

## Why

The IR, the writers and `emitGlslFragment` can express a host symbol since `externFn` and `externVar`. The
language cannot. `AUTHORING.md` says so in its GLSL table: "a symbol or a block the host prelude declares" has
no spelling, and the reader is sent to the IR builder.

Facts, measured at `87e38e50` with `compile()`, the language service and the IR builder:

- F1. `declare function hostProject(…): vec4;` is `TS8020` in both halves. TypeScript itself reports nothing.
  The hover already shows the signature and the doc comment, and a wrong argument count is already TS2554.
- F2. `declare const u_gain: f32` is `TS8099` in both halves, with the list of the forms to write.
- F3. `@extern declare function …` gives TS1206 in the editor beside `TS8020`. `@extern declare const …` gives
  `TS8028`. `declare const f: extern<(…) => vec4>` gives `TS8099` and TS2304.
- F4. A module of `externFn` and `externVar` emits the call and the read and no declaration, on GLSL and on WGSL.
  `mangle()` and `obfuscate()` keep both names, and a generated name avoids a host function named `b`.
- F5. The workaround of the issue is not stable. With a placeholder body, the optimizer inlines the function,
  and `glsl.vertex` holds `gl_Position = vec4(p, 0.0, 1.0);` with no call.
- F6. `declare const u_gain: uniform<f32>` emits `layout(std140) uniform u_gain_block_ { float _value_; } u_gain;`.
  It is not the loose uniform that a prelude declares.
- F7. Chromium 159 takes the joined texts of D1: the GLSL compiles and links on WebGL2, and Tint takes the WGSL
  with the prelude after it. Each text alone is refused (`'u_gain' : undeclared identifier`, `unresolved value
  'u_gain'`). Tint refuses a host function that calls `dpdx` where the module calls it under a non-uniform
  condition, and it takes the same call of a function with no derivative.

Five gaps of the present IR, which the implementation closes:

- G1. Two equal calls `hostProject(q, 0) + hostProject(q, 0)` become one `_cse0`. The pass assumes a pure
  function, while dead-code elimination keeps an unused call. D5 makes both conservative.
- G2. `reflect().requires` holds `u_gain` and not `hostProject`. `emitGlslFragment().requires` holds both.
- G3. A host name that a target reserves is written as it is: `smooth(…)` in the GLSL and `ref(…)` in the WGSL.
- G4. A host function that shares its name with a function of the module calls the function of the module, with
  no diagnostic. One named `sin` is missing from `requires`. One named `main` calls GLSL's `main`.
- G5. The CPU oracle throws `typeshade/cpu: unknown fn hostF` and
  `typeshade/cpu: host-provided global 'u_gain' has no CPU value`. No option takes an implementation.

## Owner's decisions

The proposal rests on these entries of `docs/owner-decisions.md`. The recommended spelling reverses none.

- OD-1: TypeScript's syntax is borrowed. Whether `tsc` accepts a form decides nothing here, so TS1206 is no
  argument against S2.
- OD-3: the author states only what the compiler cannot know: the name, the signature and that the host
  supplies it. The language has no word for purity (D5).
- OD-4: the example before and after, and the options with their costs, are above.
- OD-5: an object parameter is not passed as a copy with no word (D3).
- OD-9 and OD-12: a refusal says "not supported yet" where a compilation can exist (D3, D8).
- OD-13: `declare function` has one meaning and is read; `declare const x: T` has several and is refused.
- OD-14: the new form and the name `extern` are the owner's decision. The words of the diagnostics are not.
- OD-20: the declaration of `extern` carries TSDoc.
- OD-8 is not touched: S1 adds no decorator.

S2 and S3 refuse a bare `declare function`. Only the owner can say that the bare form has a second meaning, so
this proposal does not recommend them.

### Questions for the owner

1. The function. Recommended: S1, a bare `declare function`. Reason: TypeScript's form already means this, and
   the author learns nothing. Risk: a `declare function` written in place of an `import` compiles, and shows at
   the four places above. Alternative: S2, `@extern declare function`. Before a release, the choice can be undone (OD-6).
2. The global. Recommended: `declare const u_gain: extern<f32>`, with the name `extern`. Reason: a `declare
   const` says in its type what it is. Risk: one new name. Alternative: the name `host<T>`. It can be undone.
3. `typeshade/runtime`. Recommended: refuse a program with a host symbol at load, as "not supported yet", and
   add an option for the host's text in a later proposal, when a program needs it. Reason: the hosts of the
   issue compile the shader themselves. Risk: such a program does not run through `device.load()` until then.
   Alternative: `device.load(m, { externs: { wgsl, glsl, cpu } })` in this change. It can be undone.

## Why the compiler cannot do it

The compiler sees a call of a name that no file declares. It cannot know the result type, whether the name is a
misspelling, or whether a host has the function. The author must state the name, the signature and the source.
Compiler work without a new form cannot do it: a placeholder body is inlined (F5), and no pass can tell a
placeholder from a real function.

For the global, the compiler cannot tell a binding that it must declare from a global that the prelude
declares. The two emit different text (F6), so the author states which one it is.

## What it touches

- Rule 6.12 (new): the meaning of a host symbol (D1 to D5). Rules 3.3, 3.4, 3.9 and 9.5 hold as they are.
- Rule 6.1: its list of the `declare const` forms, and the `TS8099` sentence, gain `extern<T>`.
- Rule 8.20: an exported host symbol is not a function that a host file can call.
- Rule 9.6: the row `extern`.
- Rule 11.10: the field `requires` of the manifest and the schema number. Rule 11.11: the refusal at load.
- Surface §1 (the table of the forms), §14 (the last paragraph, "a function no module can emit"), §69 (the load)
  and §79 (new: host symbols).
- Exports: `CompileOptions`, `compileModule` and `compileModuleJs` gain `externs`. `Reflection.requires` holds
  the new union `ExternRequirement`. `Pack` gains `requires`. `ModuleDecl` gains the declarations of host
  functions, so each pass sees their names. `LoadOptions` changes only if the owner takes the alternative of question 3.
- No new diagnostic code. `TS8020`, `TS8099`, `TS8002` and `TS8005` carry the texts.
- `AUTHORING.md` (the GLSL table and the section on `glsl.library`) and `docs/ir-builder.md`.

### Draft impact estimate

Technical work: five milestones, each one pull request. Duration and bundle bytes are unknown.

1. **M1, the IR.** `ModuleDecl` holds host functions. D5 in each optimizer pass, D2 in the writers, and the
   functions in `reflect().requires`. It closes G1 to G4 for the IR builder. The language does not change.
2. **M2, the function.** The front end reads `declare function`, with D3, D4 and the texts of D11. Both halves,
   hover and completion. Surface §79 and §14, Rules 6.12 and 8.20.
3. **M3, the global.** `extern<T>`, with Rules 6.1 and 9.6 and surface §1.
4. **M4, the CPU.** `externs` of `compile()`, `compileModule()` and `compileModuleJs()` (D7).
5. **M5, the manifest and the runtime.** `requires` in the manifest, the refusal at load and the build note (D6,
   D8).

Until M5 merges, a build for the runtime refuses a module with a host symbol, so no program reaches a driver without its
symbol. M2 holds that guard.

Compatibility: no program that compiles today changes. The type of `Reflection.requires` changes, and an IR
builder module that calls an `externFn` twice emits two calls (G1). Nothing is released (OD-6).

Validation required:

- `bothTake` and `bothRefuse` tests for each row of D3 and D4, and for each mistake of the table above.
- An emit test on both targets with `mangle()` and `obfuscate()`, and one for each collision of D2.
- One test for each pass that merges, moves or removes a call (D5).
- The compile gate: the example with a prelude, joined as D1 says, compiles on Tint and links on ANGLE.
- The CPU: the example with `externs`, with a missing one, with an unknown key and with a wrong result.

Cost recorded: two equal calls of a pure host function run twice. A misspelled host name shows at the host and not
in `compile()`.

### Independent review record

No review has run on this revision.

### Approval and plan record

This record does not yet apply. Acceptance requires the owner's answers to the three questions, the independent
review and the merge of this file with `status: accepted`. Responsibilities are not assigned.

### Configuration and validation record

This record does not yet apply. Delivery requires the commits of M1 to M5, the delivered configuration and the
results of the validation above.

## What it owes downstream

Expected work. No downstream repository was searched, and responsibilities are not assigned.

- `typeshade.github.io`: the pages on resources and on functions, the GLSL migration table, the API pages of
  the exports above, and a guide on a shader for a host with its own prelude. `compiler-changes.md` records 0209.
- `vscode-typeshade`: the pinned language service brings hover, completion and diagnostics. The grammar already
  colours `declare function`, as TypeScript (inference). The skill's text needs the two forms. `compiler-changes.md` records 0209.
- `radiance`, `typenn`, `typecv`, `typeaudio`: no work is expected.
