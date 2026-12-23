---
id: "0209"
title: A shader module declares a function or a global that the host's own shader text supplies
status: implemented
rules:
  - "3.3"
  - "3.4"
  - "6.1"
  - "6.12"
  - "7.9"
  - "8.20"
  - "8.24"
  - "9.6"
  - "11.10"
  - "11.11"
surface:
  - 1
  - 14
  - 62
  - 64
  - 66
  - 67
  - 68
  - 69
  - 79
exports:
  - CompileOptions
  - CompileTsSourceResult
  - DebugSessionOptions
  - Expr
  - ExternFn
  - ExternFnDecl
  - ExternRequirement
  - ExternVarDecl
  - ModuleDecl
  - ModuleParts
  - Pack
  - Reflection
  - compileModule
  - compileModuleJs
  - startDebugSessionFromConfig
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
| Identity and status           | Change 0209, `implemented`.                                                                                                                                                               |
| Date and attribution          | 2026-12-23, KST (authorship). Written by an agent session for issue #2922, which the owner opened on the same day.                                                                        |
| Applicability / Effectivity   | `src/compiler/ts/`, the IR and the optimizer of `src/core/`, the three backends, `reflect()`, the manifest, `typeshade/runtime` and the language service. No release version is assigned. |
| Review baseline               | `main` at `87e38e50`. The measurements below ran at that commit on 2026-12-23.                                                                                                            |
| Review and revision authority | Pull request #2925. Git records the revisions.                                                                                                                                            |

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

### How the author writes it

The owner chose S1 for the function and `extern<T>` for the global on 2026-12-23 ("The owner's answers" below). S2 and S3 were
not chosen. The comparison stays as the record of what the owner decided on. The spellings are compared on the example above. Each one gives the same IR and the same emit.

| Spelling                          | The function                                                         | The global                           |
| --------------------------------- | -------------------------------------------------------------------- | ------------------------------------ |
| **S1 (chosen)**, TypeScript's own | `declare function hostProject(p: vec2, height: f32): vec4;`          | `declare const u_gain: extern<f32>;` |
| S2, an attribute                  | `@extern declare function hostProject(p: vec2, height: f32): vec4;`  | `declare const u_gain: extern<f32>;` |
| S3, a type                        | `declare const hostProject: extern<(p: vec2, height: f32) => vec4>;` | `declare const u_gain: extern<f32>;` |

The entry is the same in all three: `return { pos: hostProject(p * u_gain, 0.) };`.

**What each spelling costs and gives.** With each one, the author also learns the contract with the prelude (D1 to D3).

| Question                  | S1, bare `declare function`                                                     | S2, `@extern declare function`                                                                | S3, `declare const f: extern<(…) => R>`                                          |
| ------------------------- | ------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------- |
| New words of the language | The type `extern<T>`.                                                           | The attribute `@extern` and the type `extern<T>`.                                             | The type `extern<T>`.                                                            |
| Advantage                 | It is TypeScript's form for a function that something else supplies (Rule 1.4). | The file marks each host symbol with one word, and Rule 1.8 marks a function by an attribute. | One form for a function and a global.                                            |
| Disadvantage              | A global has a marker and a function has none.                                  | The attribute repeats what `declare` says. Rule 6.7's list grows.                             | A function is written as a value, although TypeScript has a form for a function. |
| A bare `declare function` | It is the form.                                                                 | It is refused, and the text names the attribute.                                              | It is refused, and the text names the type.                                      |
| Owner's entries           | OD-3 (no marker) and OD-12 (TypeScript accepts the form).                       | OD-13, if the owner reads the bare form as one with several meanings.                         | The same as S2.                                                                  |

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

**Where the mistake shows under S1.** The compiler cannot know that a host has no such function, and `compile()`
reports nothing. The places depend on the host:

| The host                                                | Where the mistake shows                                                                                                                                                                                         |
| ------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| It compiles the emitted text itself (the case of #2922) | The hover says "supplied by the host". `reflect().requires` lists the name, and the host sees the mistake there only if it compares the list with its prelude. Otherwise the driver reports an undeclared name. |
| `typeshade/runtime`                                     | The hover. A note of the build names each host symbol and its line. The runtime refuses the program at load, with the names (D8).                                                                               |

Under S2 and S3 the editor and `compile()` report that one mistake at its line. This is their real advantage.

**Recommendation: S1.** `declare function` already has this meaning in TypeScript, and Rule 6.1 already gives
the reason for `declare` on a resource: it is "TypeScript's own word for a value that exists elsewhere". A
marker would state it twice (OD-3). A refusal of the bare form would refuse what TypeScript accepts (OD-12).

**Why the global has a type and the function has none.** `declare const x: T` has several meanings on the GPU:
a uniform, a storage buffer, an override or a global of the prelude. Rule 6.1 asks the type to say which, and
a plain `T` is refused today. That refusal stays (OD-13), and it catches a forgotten `uniform<…>`. `extern<T>`
is one more row of the list. `declare function` has one supplier only, the host, so there is nothing to choose.

**When S2 would have been right.** The owner did not choose it. Issue #2922 says that the bare form may be too easy to write by mistake, and that a
marker is fine. If the owner reads a bare `declare function` as a form with two meanings ("the host supplies
it", and "I forgot an import"), OD-13 asks for a refusal, and S2 follows from Rule 1.8. The proposal then also
changes Rule 6.7, before acceptance. The refusal is:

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

**D1. The emit.** Both writers emit the call and the read under the name of D2. They emit no definition, no
prototype and no declaration. A site that ships joins the texts in its build (OD-21), and the page receives one
finished text:

```ts
// build script
const { module, wgsl } = compile(source);
const vertex = emitGlslFragment(module, "vertex", { entryPoints: true });
const glslText = [...vertex.preamble, GLSL_PRELUDE, vertex.source].join("\n");
const wgslText = `${wgsl}\n${WGSL_PRELUDE}`;
```

- GLSL ES 3.00 needs a declaration before its use, so the prelude goes between the header and the source.
  `compile().glsl.vertex` is the text with its header, and it does not compile alone.
- WGSL reads module-scope declarations in any order, so the prelude goes after the text. For the function it
  holds `fn hostProject(p: vec2<f32>, height: f32) -> vec4<f32>`. For the global it holds any module-scope
  value of that name (`const`, `override`, `var<private>` or `var<uniform>`).
- A library that joins the texts while the page runs, since only it knows its prelude, does the same join there.

**D2. The name.** The name is the contract with the host. No pass renames it: `mangle()`, `obfuscate()`, the
linker (Rule 3.9) and the writers keep it.

- _Another name of the module that meets it_ gives way, whoever wrote it: a temporary, a mangled name, a helper of a
  writer (`_cse0`, `mod_`, `a_p`), or a function of another file. A helper library with fixed names (`df64_*`,
  `_fp64`, `_rs_*`) cannot give way yet. A program that uses both is refused as "not supported yet".
- _A name that a target reserves or predeclares_ (`ref` in WGSL, `smooth` in GLSL, `sin` and `main`): the host cannot
  define it there, or its definition would capture the builtin calls of the joined text. In that target the
  name is the authored name with `_` after it: `ref_`, `sin_`. This follows Rules 3.3, 3.4 and 9.5. The spelling depends on the
  authored name alone, so an edit elsewhere in the module does not change it, and another name that meets it
  gives way. `requires` holds the spelling of each target (`wgsl`, `glsl`).
- _Two host symbols that meet in one spelling_ (`ref` and `ref_`) are refused.
- _A builtin's name that the target does not predeclare_ (`saturate` in GLSL) keeps its spelling. The call reaches the
  host's function and not the builtin, and `requires` lists it. The call node of the IR carries a mark for this.
- _A name whose shape a target cannot spell_, also with `_` after it: in WGSL a `$`, a leading `__`, or `_`; in GLSL a leading
  `gl_`, `webgl_` or `_webgl_`, a `__`, or a character that is not ASCII. A name that WGSL cannot spell is refused at the
  declaration (Rule 12.6). A name that only GLSL cannot spell gives no GLSL, with the `BACKEND` warning that any failed GLSL
  emit gives. Rules 3.3 and 3.4 state this exception to the fresh spelling.
- _A name that the same file also declares_ is refused, as a second declaration of one name.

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
  would also need the struct's emitted name, which the compiler can change. So an object is "not supported yet",
  and the sentence says to pass its fields. It is never passed as a silent copy.
- _`f64`_ is a pair that the compiler chose, and the author cannot spell the bridge (Rules 2.2 and 2.3). The
  sentence names `f32(x)`.
- A parameter that is optional or has a default, a rest parameter, a type parameter and a second signature are
  "not supported yet". The result type must be written, since no body gives it.
- A host function is only called. As a value (a callback, a `const` alias) or as the argument of `grad` it is
  "not supported yet".
- An `extern<T>` is read-only. A write is `TS8005`, and TypeScript's TS2540 or TS2588 merges into it, as for a
  `uniform<T>`. `declare let x: extern<T>` and `group<G, extern<T>>` are refused.

**D4. Where it stands.** The declaration stands at the top of a shader file. It may be exported, and another
shader file may import it (Rule 3.9), so a library can hold the declarations of one engine in one file. Two
files that declare one name with one signature declare one symbol. Two signatures are refused, since the host
has one function. A stage attribute on it is refused, since an entry needs a body. A `declare` inside a
namespace is "not supported yet": a member of a namespace is emitted as `N_f`, and the host's name has no such prefix.

A module constant, the initializer of a module variable, the default of an override and an array size cannot use a host
symbol. The refusal says to read it inside a function.

In the host view, an exported host symbol is `never`, with the reason. So is an exported helper, kernel function or class
member that reaches one. An exported entry keeps its type in the host view, and its call is refused as D8 says. Rule 8.20 gains the condition "reaches no host symbol (not supported yet)", and a call of it is a type error
at the host's own line.

**D5. What the optimizer assumes.** The author states no property, and the language has no word for one (OD-3).
The default is conservative:

- A host function can have an effect, read and write the state of the prelude, use a derivative, or discard. So
  each written call runs where it is written, as often as it is written, and in order (Rule 7.9). No pass
  merges, moves, speculates or removes one. An author who wants one call writes `const q = hostProject(p, 0.);`.
- It does not touch what the module declares: a module variable, a binding, workgroup memory. Their emitted
  names are not a contract, and the compiler may keep such a value in a local. The documentation tells the host.
- Its result is not constant. Its uniformity is `unknown` and at most that of its arguments, as for a function
  of the file today (`src/core/passes/uniformity/classify.ts`).
- The rewrite of Rule 8.5 does not move a derivative or a sample when the code to move holds a host call. The
  program gets the refusal that a derivative the compiler cannot move gets today. It also does not move code that reads an
  `extern<T>` across a host call.
- The compiler cannot see a derivative inside a host function. A call under non-uniform control flow gets no
  diagnostic. On WebGPU the device checks the joined text and refuses the program (F7).
- A loop with a host call is not proved independent, so it does not become a kernel (Rule 8.22).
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
  {
    kind: "global",
    name: "u_gain",
    wgsl: "u_gain",
    glsl: "u_gain",
    type: "f32",
  },
];
```

- The list holds each symbol that a function of the module calls or reads, exported or not, since the WGSL holds each of these
  functions and the IR does not record exports. The linker has already dropped the functions of an imported file that nothing
  reaches. A file that imports twenty declarations and calls one requires one. Today the list holds each declared `externVar`, read or not, so
  a builder module can get a shorter list.
- A global keeps the optional field `stage`, which the builder's `externVar` sets. The language does not set it.
- `emitFragment(…).requires` and `emitGlslFragment(…).requires` keep their shape, a sorted list of emitted
  names, and follow the same rule for the functions that the text holds. The GLSL list is that of the stage. A composer reads the types from `reflect()`.
- The manifest carries the same list in a field `requires`, and its schema number rises by one, so a runtime
  that does not know the field refuses the manifest (Rule 11.10).
- In the IR builder, the handle of `externFn` gains `.decl`, as `externVar` has, and `module({ externs })` takes both. A
  handle whose `.decl` is not listed works as today in each respect: the name is in `requires` of a fragment, `reflect()` cannot
  list it, and D2 and D5 do not hold for it. The compiler cannot tell it from the other documented use of `externFn`, a forward
  reference to a function that the module itself defines.

**D7. The CPU tier.** The host gives the implementation to `compile()`, beside `consoleSink`, the other host
function that the CPU run calls:

```ts
const compiled = compile(source, {
  externs: { hostProject: (p, height) => [p[0], p[1], height, 1], u_gain: 2 },
});
compiled.eval("vs", [[0.5, 0.5]]);
```

- Values are the host values of Rule 8.21: a number, a boolean, a tuple. The result is checked against the
  declared type and rounded to `f32`. `compileModule()`, `compileModuleJs()` and a debug session
  (`DebugSessionOptions`) take the same option. A launch configuration is data and holds no
  function, so `startDebugSessionFromConfig` takes `externs` in its third argument, beside `consoleSink`. A debugger that passes
  none gives the error below.
- `compile()` gives no diagnostic when an implementation is missing, since the emit does not need it. The
  error comes from `eval`, before the first statement runs, for a function that can reach the symbol:
  `Cannot evaluate "vs": it uses "hostProject", which the host supplies. Pass an implementation: compile(source, { externs: { hostProject: (p, height) => … } }).`
- A key of `externs` that the module does not declare throws a `TypeError` that names it.

**D8. `typeshade/runtime` and the host import.** The runtime makes its shader modules from the text of the manifest,
so no prelude can reach them. In this change `device.load()`, and the first call of an entry through an import,
refuse a program with a host symbol, on each tier, before any shader module is made:

`"scene.shade.ts" needs hostProject and u_gain, which the host's shader text supplies. typeshade/runtime does not take host shader text yet: join the text of emitGlslFragment() or compile() with yours in the build.`

The import itself does not throw, since a page may read the manifest only. A program that declares a host symbol
and has no function that uses it loads. `createComputeRunner`, which also makes a shader module from the emitted text, refuses
with the same words. The three tiers act alike, so the WebGL2 tier has no gap of its own (OD-11, OD-15).

**D9. `glsl.library` (change 0176, D8) stays absent** for a module with a function that uses a host symbol, with its one
warning. The reason of 0176 holds: the text alone does not say what it needs. `emitGlslFragment()` gives the text and
`requires` in one object, and the warning names it. Cost: a helper module with a host symbol gets that warning at
each compile. A module that declares a symbol and has no function that uses it has a `library`.

**D10. The editor.** Both halves take and refuse the same programs, with the same texts (Rule 12.7).

- Hover on `hostProject` shows the signature, the author's doc comment and "supplied by the host". Hover on
  `u_gain` shows `f32` and the same words. Completion offers both names. Go-to-definition opens the declaration.
- Completion offers `extern` where it offers `uniform`. Its declaration carries TSDoc (OD-20).

**D11. The texts of the refusals.** The agent chooses the words (OD-14, change 3). Under S1:

- `function f(x: f32): f32;` gets `Function "f" needs a body. If the host's shader text supplies it, write "declare function f(…)".`
- `declare const x: f32` gets the sentence of today with `extern<T>` in its list.
- `while (hostMore(p))` gets `TS8006`, as a call that writes does. Its sentence names the call as one that the host supplies.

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
- OD-18: M5 adds bytes to `typeshade/runtime`. Its budget rises to the measured number.
- OD-20: the declaration of `extern` carries TSDoc.
- OD-21: the join of the texts is a step of the build, and the documents show that way first (D1, D8).
- OD-8 is not touched: S1 adds no decorator.

S2 and S3 refuse a bare `declare function`. Only the owner can say that the bare form has a second meaning. The owner did not.

### The owner's answers

On 2026-12-23 (KST) the orchestrating session showed the owner the example before and after and the three questions below, with
their alternatives and risks. It asked whether to decide all three as recommended, and to go on with the merge and the
implementation. The owner's words: "승인" (English: "Approved"). So:

1. The function is S1, a bare `declare function`. S2, `@extern declare function`, was not chosen.
2. The global is `declare const u_gain: extern<f32>`, with the name `extern`. The name `host<T>` was not chosen.
3. `typeshade/runtime` refuses a program with a host symbol at load, as "not supported yet". The alternative,
   `device.load(m, { externs: { wgsl, glsl, cpu } })` in this change, was not chosen. An option for the host's text is a later proposal.

### The questions, as the owner saw them

1. The function. Recommended: S1, a bare `declare function`. Reason: TypeScript's form already means this, and
   the language gains no second marker. Risk: a `declare function` written in place of an `import` compiles, and
   a host that compiles the text itself can see it first as a driver error. Alternative: S2,
   `@extern declare function`, which reports that mistake at its line. Before a release, the choice can be undone (OD-6).
2. The global. Recommended: `declare const u_gain: extern<f32>`, with the name `extern`. Reason: a
   `declare const` says in its type what it is. Risk: one new name. Alternative: the name `host<T>`. It can be undone.
3. `typeshade/runtime`. Recommended: refuse a program with a host symbol at load, as "not supported yet", and
   add an option for the host's text in a later proposal, when a program needs it. Reason: the hosts of the
   issue compile the shader themselves. Risk: such a program does not run through `device.load()` until then, and
   the manifest does not split the GLSL header from the source, so a page that has only the manifest cannot join a prelude.
   Alternative: `device.load(m, { externs: { wgsl, glsl, cpu } })` in this change. It can be undone.

## Why the compiler cannot do it

The compiler sees a call of a name that no file declares. It cannot know the result type, whether the name is a
misspelling, or whether a host has the function. The author must state the name, the signature and the source.
Compiler work without a new form cannot do it: a placeholder body is inlined (F5), and no pass can tell a
placeholder from a real function.

For the global, the compiler cannot tell a binding that it must declare from a global that the prelude
declares. The two emit different text (F6), so the author states which one it is.

## What it touches

- Rule 6.12 (new): the meaning of a host symbol (D1 to D5). Rules 3.9 and 9.5 hold as they are.
- Rules 3.3 and 3.4: the spelling of a host symbol, `_` after the name, and the exception for a name whose shape a target cannot spell (D2).
- Rule 7.9: a call of a host function is a call that writes.
- Rule 6.1: its list of the `declare const` forms, and the `TS8099` sentence, gain `extern<T>`.
- Rule 8.20: an exported host symbol, and an exported function that reaches one, is not a function that a host file
  can call. Rule 8.24: the refusal of a call of an imported entry that reaches one.
- Rule 9.6: the row `extern`.
- Rule 11.10: the field `requires` of the manifest and the schema number. Rule 11.11: the refusal at load.
- Surface §1 (the table of the forms), §14 (the last paragraph, "a function no module can emit"), §62 (the spelling of a
  host symbol), §64 (what a host can call), §66 (the options of the CPU run and of the debugger), §67 (the call of an entry),
  §68 (what a file can import), §69 (the load) and §79 (new: host symbols).
- Exports: `CompileOptions`, `DebugSessionOptions`, `compileModule`, `compileModuleJs` and `startDebugSessionFromConfig` gain `externs`.
  `Reflection.requires` holds the new union `ExternRequirement`. `Pack` gains `requires`. `ExternFn` gains `.decl`, and
  `ModuleParts` and `ModuleDecl` take that declaration beside `ExternVarDecl`.
  `ExternFnDecl` is the type of `.decl` (new). The call node of `Expr` gains the mark of D2.
- `CompileTsSourceResult` gains `externs`, the declarations of the host symbols of the file (Amendment A1).
- No new diagnostic code. `TS8020`, `TS8099`, `TS8002` and `TS8005` carry the texts.
- `AUTHORING.md` (the GLSL table and the section on `glsl.library`) and `docs/ir-builder.md`.

### Draft impact estimate

Technical work: five milestones, each one pull request. Duration and bundle bytes are unknown.

1. **M1, the IR.** `module({ externs })` takes the declaration of a host function. D5 in each optimizer pass, D2 in the
   writers and the linker, and the functions in `reflect().requires`. It closes G1 to G4 for the IR builder. The
   language does not change.
2. **M2, the function.** The front end reads `declare function`, with D3, D4 and the texts of D11. Both halves,
   hover and completion. Surface §79 and §14, Rules 6.12 and 8.20. It holds two temporary guards: a build for the
   runtime refuses a module with a host symbol, and `eval` says "not supported yet" for one.
3. **M3, the global.** `extern<T>`, with Rules 6.1 and 9.6 and surface §1. The two guards of M2 also cover a global.
4. **M4, the CPU.** `externs` of `compile()`, `compileModule()`, `compileModuleJs()` the debug session and
   `startDebugSessionFromConfig` (D7). It
   replaces the guard of `eval`.
5. **M5, the manifest and the runtime.** `requires` in the manifest, the refusal at load and the build note (D6,
   D8). It replaces the guard of the build.

Compatibility: no program that compiles today changes. The type of `Reflection.requires` changes, and an IR
builder module that lists the `.decl` of an `externFn` and calls it twice emits two calls (G1). Nothing is released (OD-6).

Validation required:

- `bothTake` and `bothRefuse` tests for each row of D3 and D4, and for each mistake of the table above.
- An emit test on both targets with `mangle()` and `obfuscate()`, and one for each collision of D2.
- One test for each pass that merges, moves or removes a call (D5).
- The compile gate: the example with a prelude, joined as D1 says, compiles on Tint and links on ANGLE.
- The CPU: the example with `externs`, with a missing one, with an unknown key and with a wrong result.

It removes no construct of the language. It removes the need for the workaround of the issue.

Cost recorded: two equal calls of a pure host function run twice. A misspelled host name shows at the host and not
in `compile()`.

### Independent review record

One review, by an agent that did not write the draft, on 2026-12-23, of the revision `4e88344c`. The reviewer
measured F1 to F6 and G1 to G5 again and found them true. F7 was not measured again. It found no entry reversed.

- R1. D2 left `sin` in the WGSL, against Rule 9.5. Fixed: the spelling changes on each target that predeclares the name.
- R2. A fresh spelling depended on the rest of the module. Fixed: it is the authored name with `_`, and others give way.
- R3. The text overstated where a mistake shows under S1. Fixed: a table for each kind of host, and question 1.
- R4. OD-21, OD-11, OD-15 and OD-18 were missing. Fixed: D1, D8 and question 3 (the header of the manifest).
- R5. `externFn` leaves no declaration, so M1 could not work. Fixed: `.decl`, and the list of exports.
- R6. `ExternRequirement.stage` was dropped with no word. Fixed: it stays (D6).
- R7. The debugger was missing. Fixed: D7.
- R8. An exported function that reaches a host symbol had no place in Rule 8.20. Fixed: D4.
- R9. D5 did not cover module memory, the derivative rewrite and the kernel proof. Fixed: D5.
- R10. The comparison leaned toward S1. Fixed: a row of advantages and one of disadvantages, and Rule 6.7 is named.
- R11. A host function as a value, `grad`, the linker, the namespace and the gap between M2 and M4 were open. Fixed:
  D2, D3, D4 and M2.
- R12. `externs` could be an argument of `eval`. Kept on `compile()`: `consoleSink` is there. Cost: a test that needs a
  second value of `u_gain` compiles again, or calls `compileModule()` again.

A second review, by another agent that did not write the draft, on 2026-12-23, of the revision `03da1a45`. It read the fixes
of the first review. It found no entry reversed, and nothing that changes what the owner approved.

- F2-1. D6 could not compute "reaches", since the IR records no export, and a function that is emitted and not reached would hold an
  undeclared name. Fixed: the list holds what each function of the module uses (D6, D8, D9).
- F2-2. The front matter lacked rules, surface sections and exports that the design touches. Fixed: Rules 3.3, 3.4, 7.9 and
  8.24; §62, §64, §66, §67 and §68; `Expr`, `ExternFnDecl` and `startDebugSessionFromConfig`.
- F2-3. D7 was wrong about `startDebugSessionFromConfig`, which takes functions in its third argument. Fixed: D7 and M4.
- F2-4. D2 was wrong about a failed WGSL emit, which is an error, and left out name shapes. Fixed: D2.
- F2-5. D2 did not decide a builtin's name that a target does not predeclare. Fixed: D2.
- F2-6. D6 and the compatibility text disagreed about a handle whose `.decl` is not listed. Fixed, not as the reviewer
  suggested: such a handle works as today in each respect (D6). Cost: two equal calls through it still become one.
- F2-7. The derivative rewrite could move a read of an `extern<T>` across a host call. Fixed: D5.
- F2-8. D4 and D8 disagreed about an exported entry. Fixed: D4.
- F2-9. A loop condition and a module-scope initializer had no text. Fixed: D4 and D11.
- F2-10. M3 did not name the guards of M2, and D8 did not name `createComputeRunner`. Fixed: M3 and D8.
- F2-11. The records needed the owner's answers. Fixed.

No finding is open.

### Approval and plan record

- **Decision.** The owner's answer of 2026-12-23, as quoted under "The owner's answers". Under OD-14, change 4, it covers the
  merge once the reviews and the required checks pass.
- **Approved scope.** The design of this file, with the recommended answer to each of the three questions. The fixes of the
  second review came after the answer and change none of the three.
- **Responsibility.** One agent session implements M1 to M5. The orchestrating session merges each pull request.
- **Milestones.** M1 to M5 above, in that order. No date is set.

### Amendment A1, 2026-12-23: `CompileTsSourceResult` carries the host symbols

- **Finding.** The implementation of M2 found that `compileTsSource()` returns the declarations of a file one kind at a time
  (`funcs`, `structs`, `bindings` and the others) and has no place for a host symbol. A host that builds a module from this result
  gets a call of `hostProject` and no declaration of it. D5 does not hold for such a call: two equal calls become one, with no
  diagnostic, and `reflect().requires` does not list it.
- **Change.** `CompileTsSourceResult` gains `externs`, of the type of `ModuleDecl.externs`. The export joins the front matter.
- **What does not change.** What an author writes, the three answers of the owner, each rule and each diagnostic.
- **Milestone.** M2.

### Amendment A2, 2026-12-24 (KST): a host call may stand anywhere in a loop condition

- **Finding.** #2817 merged on 2026-12-23 UTC (2026-12-24 KST) as `b7632011`. It changed Rule 7.9: a call that writes may stand
  anywhere in a loop condition, and each test makes its calls in order. A call of a host function is a call that writes (Rule 7.9),
  so `while (more(p))` and `while (depth(p) > depth(q))` compile. Surface §79 says so.
- **Change.** The third item of D11, "`while (hostMore(p))` gets `TS8006`, as a call that writes does", no longer holds. The second
  form of the deviation of D5 below, a host call in a loop condition that is not one side of the comparison, is closed.
- **What does not change.** A host call in a loop update stays `TS8006`, with the sentence that `loop.test.ts` pins. It is not
  supported yet there. The raw statement of the IR builder stays open.
- **Basis.** OD-12: TypeScript accepts the form. #2817 delivered it with `Change: none`. This record holds no decision of the owner
  on the sentence of D11 by itself; the body of #2817 names the sentence of Rule 7.9 that changed.
- **Evidence.** `bun test src/compiler/ts/host-functions/loop.test.ts` at `b7632011`, Bun 1.5.0, 2026-12-23 UTC: 21 pass, 0 fail. The
  accepted forms are read by both halves (`bothTake`), and the refusal of the update by both (`bothRefuse`).

### Configuration and validation record

**Delivered configuration.** M1: pull request #2958, merged as `951dabe40`. M2 to M5: pull request #3070, branch
`claude/impl-0209-m5`, which holds the commits of #3030 (M2), #3047 (M3) and #3061 (M4). Amendment A1: #3014. Bun 1.5.0,
`typescript` as `package.json` pins it. One Claude Code child session of the orchestrating session implemented the change.

**Validation, observed results (2026-12-23, Linux).**

1. Tests. All of them at `e2ce1231b` in four shards: 35,746 pass. 9 tests of the document selection (`scripts/affected-tests.test.ts` and
   `scripts/doc-test-selection.test.ts`) fail in this container on `main` too, and pass in CI. After the merge of #3068, the CI of #3070 runs all
   of them on the final head.
2. Compile gate. `bun run gate:compile` at `3588dde2e`, which holds #3068 (Tint, and ANGLE on SwiftShader): 618 examples, WGSL on Tint 618, GLSL
   ES 3.00 on WebGL2 468, render pipelines on Tint 410, failures 0. It holds the example of a host prelude joined with the emitted text on both targets.
3. User journeys. `bun run gate:journeys` at `3588dde2e`: exit 0.
4. Order of the host calls. Random programs, each compared with a reference that runs them in the written order: 1,998 language programs against
   JavaScript on the authored module, the WGSL lowering and the GLSL lowering, 500 more also on `compileModuleJs` and the debug session, and 1,150
   IR programs that mix doubles with host calls. 600 more language programs ran after the merge of #3068. No difference.
5. Both halves. Each refusal and each accepted form of the language is a test with `bothTake` or `bothRefuse`.
6. Bundles. `bun run gate:boundary`: each budget is the measured number, under its ceiling.

Not run: a device with a real GPU. The CPU tier, Tint and SwiftShader stand for it.

**Deviations.** Each is closed inside the approved design unless its line says open.

- D1. The language binds the call before it stores it: `let _seq0 = hostProject((p * u_gain), 0.0);`. The IR builder keeps one call that is the
  only effect of its statement in the expression. The order of D5 is the same in both.
- D2. An entry, a binding and an override cannot give way, since the host knows their names too. One with the name of a host symbol is refused. So
  is a host symbol with the name of a value constructor, or, in the IR, of a constructor that the compiler generates (`VsOut_new_into`).
- D2. `EmitPlugin.transformIR` sees a host symbol under an internal name (`docs/ir-builder.md`).
- D3. A union or a wrapper inside `extern<…>` has a refusal of its own.
- D5. Not supported yet: a host call in the update of a loop and, in the IR builder, a raw statement in a function that reaches a
  host function. Open for a later change.
- D5. A host call in a loop condition that is not one side of the comparison was not supported yet at delivery. Closed by #2817
  (Amendment A2).
- D5. A `for` whose bound is a host global is a counted loop only when no call in it reaches a host function.
- D6. When a function holds a raw statement, `requires` lists each declared host symbol, since the raw text can name one.
- D6. `typeshade explain` reports `unknown` as the most texture reads of an entry that calls a host function, since the host's text can read a texture.
- D7. The error names the call that the host made: `compile(source, …)`, `compileModule(module, …)` or `startDebugSession(module, entry, args, …)`. It has a
  plural form. A key that a file of the program declares and that no function uses is accepted. A watch expression of the debugger that calls a host function is refused.
- D8. Each entry of such a module is refused, not only an entry that reaches the symbol, since the shader module holds the text of all. A compute call throws at once
  when it binds a `Buffer` or a `Uniform`, and any call inside `fuse()` does too, where a rejected promise would be lost. `Pack.file` carries the file's name for the sentence.
- D4. An exported enum with a member whose emitted name a host function has is `never` in the host view. Open.
- Inside a function, `declare const x: extern<f32>` shows TypeScript's TS1184 beside the refusal, as `uniform<f32>` does. Open.
- Exports. `ExternVarDecl` and `Reflection` are in the front matter, and their definitions did not change: the new shape is in `ExternRequirement`.
- Codes. No code is new. `TS8003`, `TS8006`, `TS8014`, `TS8023`, `TS8028` and `TS8033` carry texts for a host symbol too.

**Found and fixed on the way.** A call in a parameter default ran once for two fills. The calls of an object literal ran in the
order of the fields; #3068 has the same fix, and the branch uses that one.

**Found on the way, older than this change.** `obfuscate()` writes the WGSL statement `alias` in GLSL (#3015, open). The wrong order of a `match`
and the dropped operand of `select(c, x, x)` in the IR builder (#3016, #2962) are fixed on `main`, and a random program that failed on them now agrees.

**Independent reviews of the implementation.** Two for each of M1 to M5, and a short third one of the refusals of M5, by running them on each
tier. Three merges of `main` had a review too (two in
M1, and `00b8bdeb6`). The later merges, with the f64 change (#2801) and with #3068, had no separate reviewer: the full tests, the gates and
the random programs checked them. Each finding is fixed and pinned by a test, or stands in the list above.

## What it owes downstream

Expected work. No downstream repository was searched, and responsibilities are not assigned.

- `typeshade.github.io`: the pages on resources and on functions, the GLSL migration table, the API pages of
  the exports above, and a guide on a shader for a host with its own prelude. `compiler-changes.md` records 0209.
- `vscode-typeshade`: the pinned language service brings hover, completion and diagnostics. The grammar already
  colours `declare function`, as TypeScript (inference). The skill's text needs the two forms. `compiler-changes.md` records 0209.
- `radiance`, `typenn`, `typecv`, `typeaudio`: no work is expected.
