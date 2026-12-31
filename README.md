<p align="center">
  <a href="https://typeshade.dev/">
    <img height="112" src="https://typeshade.dev/favicon.svg" alt="TypeShade">
  </a>
</p>

<p align="center">
  <a href="https://github.com/typeshade/typeshade/actions/workflows/ci.yml"><img src="https://github.com/typeshade/typeshade/actions/workflows/ci.yml/badge.svg" alt="ci"></a>
  <a href="./LICENSE"><img src="https://img.shields.io/badge/license-Apache--2.0-blue.svg" alt="Apache 2.0 licence"></a>
</p>

<p align="center">
  <a href="https://typeshade.dev/guide/quick-start/">Quick start</a> |
  <a href="https://typeshade.dev/guide/language/">Language guide</a> |
  <a href="https://typeshade.dev/api/">API</a> |
  <a href="https://typeshade.dev/guide/examples/">Examples</a> |
  <a href="https://typeshade.dev/guide/checks/">Verification</a> |
  <a href="https://typeshade.dev/ko/">한국어</a>
</p>

# [TypeShade](https://typeshade.dev/)

**Write shaders in TypeScript. Start with `"use typeshade"`.**

TypeShade is a shader language and compiler built around the TypeScript authoring experience. A TypeScript source file opts into TypeShade with the file-level `"use typeshade"` directive, then uses TypeShade's typed resources, value layouts and shader-stage entry points.

- **TypeScript-shaped authoring.** Keep familiar functions, types, expressions and modules where they fit the GPU execution model.
- **GPU semantics at the language boundary.** `declare` resources, GPU value types and stage decorators make shader constraints explicit in the source.
- **One source, multiple targets.** The compiler lowers the TypeShade source to a shared IR and emits WGSL for WebGPU and GLSL ES 3.00 for WebGL2 where the example supports both.
- **Typed in the editor.** TypeScript catches wrong types and misspelled fields before shader code is emitted.
- **Reflection.** `reflect(module)` exposes bind groups, layouts and entry signatures from the same IR used for emission.

TypeShade ships the authoring and emit surface and a program runtime. `typeshade/runtime` loads a compiled program's manifest and runs it on WebGPU, or on WebGL2 where there is no WebGPU device: it creates the pipelines, binds resources by name, packs values by the manifest's layouts, dispatches compute entries and records draws ([surface §69](./docs/use-typeshade-surface.md#69-running-a-compiled-program)). A host that drives the GPU itself takes the emitted WGSL or GLSL and the manifest instead. A host file can also import a `.shade.ts` and call its helper functions, which run on the CPU at `f32` precision ([surface §64](./docs/use-typeshade-surface.md#64-calling-a-module-from-host-code)): that is how host code shares a shader's math. A `@compute` entry imported the same way runs on the GPU: `entry(bindings, workgroups)` dispatches it on WebGPU, or on WebGL2 where there is no WebGPU device, and a full-screen fragment entry draws into a canvas as `entry(canvas, bindings)` ([surface §67](./docs/use-typeshade-surface.md#67-calling-an-entry-point-from-host-code)).

The author-facing grammar is frozen in [`docs/use-typeshade-surface.md`](./docs/use-typeshade-surface.md). A program is written in `"use typeshade"`. The IR builder (`fn()`, `module()` and the rest) is not exported from the package root: it is the subpath `typeshade/core/ir`, for engines, tools, the compiler's tests and IR equality, with no stability promise before 1.0 ([`docs/ir-builder.md`](./docs/ir-builder.md)).

## Getting started

Start with the [Quick start](https://typeshade.dev/guide/quick-start/) and then follow the [Language guide](https://typeshade.dev/guide/language/). The recommended order is:

1. `"use typeshade"` and the file boundary
2. Types and value layouts
3. Functions and control flow
4. GPU types and resources
5. Shader stages
6. Complete examples
7. API reference when you need compiler details

Install it from npm:

```bash
npm install -D typeshade @typeshade/cli
```

`typeshade` is the library and the compiler. `@typeshade/cli` installs the `typeshade` command, and the two have one version. A project that runs no command needs only `typeshade`.

The tarball ships compiled ESM with type declarations, so `import { compile } from 'typeshade'` needs no TypeScript toolchain. Alongside them it ships the `.ts` sources the declaration maps point at, so "go to definition" lands on real source. The public subpaths are `typeshade`, `typeshade/compiler` (`compile()` and `reflect()` for a Node build script, with no DOM lib), `typeshade/dev`, `typeshade/debug`, `typeshade/compute`, `typeshade/emit-prod`, `typeshade/vite`, `typeshade/wasm` (`initCompiler()`, which starts the compiler in a browser), `typeshade/runtime` (the program runtime), `typeshade/emit` (its load-time emitter), `typeshade/fuse` (the scope that runs a chain of kernel calls as one plan), `typeshade/core/ir`, `typeshade/examples` and `typeshade/language-service`; `typeshade/runtime/internal` is what a module the Vite plugin generates imports, and is not API. `typescript` is a dependency of the package, pinned at `7.1.2` (change 0198), and npm installs it for you: `compile()` is a TypeScript front end, so the main entry needs it at run time. On Node it starts the native `tsc` process that the platform package `@typescript/typescript-<platform>` ships. The package does not read the `typescript` that your project installs, so your own TypeScript version, 5.9, 6.0 or 7.1, changes nothing `compile()` reads; it changes only how your `tsc` type-checks `shade.d.ts` and the declarations. The native transport fails under Bun 1.4.4 and 1.5.0. Under Bun, and on Node without the platform package, `compile()` starts the TypeScript wasm build by itself at its first call, when `@typescript/typescript-wasip1-wasm` is installed at the version of `typescript` (next sections).

A GitHub source archive has different contents: its CLI and exports point at TypeScript sources,
and it has no generated `dist/shade.d.ts`. Node refuses to strip types inside `node_modules`,
so the `typeshade` command and the Vite plugin do not run there under Node. Use the published package or a
built tarball whose manifest points at compiled JavaScript and generated declarations.
[The packed journeys](./journeys/README.md) validate that package layout. Building `dist/` alone
does not redirect the source package's entry points.

With a source archive installed, run CLI commands explicitly through Bun. Bun starts the compiler on
the TypeScript wasm build, so first install `@typescript/typescript-wasip1-wasm` at the version of `typescript` (`npm install -D @typescript/typescript-wasip1-wasm@7.1.2`):

```sh
bun node_modules/typeshade/src/cli/bin.ts check src
bun node_modules/typeshade/src/cli/bin.ts sync src
bun node_modules/typeshade/src/cli/bin.ts init
```

`init` writes configuration; it does not build the installed compiler or supply the missing
ambient declaration. Its generated scripts and the Vite plugin still need a compatible runtime.
Until `@typeshade/cli` is on npm, remove it from `devDependencies` after `init`, or the next install fails, and run each generated script through `bun node_modules/typeshade/src/cli/bin.ts`.
Use `check` through Bun to validate shaders from this source installation.

A source copy, whether an archive or a submodule, has no `dist/shade.d.ts` until a build writes
it, and an editor that reads a `tsconfig` for `.shade.ts` files then reports errors such as
`'location' refers to a value, but is being used as a type here`. `scripts/emit-shade-dts.ts`
writes the file from `SHADE_DTS` in `src/language-service/ambient.ts`. It needs Bun and
no other build step:

1. Run `bun vendor/typeshade/scripts/emit-shade-dts.ts`. Use the path of your copy.
2. Find the output at `dist/shade.d.ts` inside your copy. Name it in the `include` of the `tsconfig` for the
   shader sources, with the settings of the section "Type-checking `.shade.ts` with tsc" below.
3. Put step 1 in the `prepare` script of the host project, so a fresh checkout has the file.

`dist/` is ignored by Git, so the file is regenerated, never committed. Run step 1 again after
each update of the copy.

For repository development, or to pin a commit rather than a version, add TypeShade as a git submodule and compile it in place:

```bash
git submodule add https://github.com/typeshade/typeshade vendor/typeshade
tsc -p vendor/typeshade
```

Used that way the package resolves to TypeScript source, so the consuming build needs a toolchain that compiles it (Vite, `tsc`, esbuild). Every relative specifier carries an explicit `.js`.

### Importing the compiler from a Node build script

A build script that calls `compile()` and `reflect()` imports them from `typeshade/compiler`. That entry re-exports `compile`, `reflect`, `packModule`, `packJson` and their types, and its import graph holds no file of the runtime. It type-checks with `lib: ["ESNext"]` and `types: ["node"]`, with no DOM lib.

```ts
import { compile, reflect } from 'typeshade/compiler'; // from a submodule: './vendor/typeshade/src/compiler.ts'
```

The `.` entry (`typeshade`) also exports `createDevice`, so a program that type-checks it needs the DOM lib. A consumer that type-checks the TypeScript source needs the compiler options of this repository (`tsconfig.base.json`). The source type-checks under `strict`, `noUncheckedIndexedAccess`, `exactOptionalPropertyTypes`, `noPropertyAccessFromIndexSignature`, `verbatimModuleSyntax` and `isolatedModules` (change 0182), so a consumer with these options needs no built declarations.

### Compiling in a browser

Compile at build time with `typeshade/vite`. The page then ships the generated modules and the runtime, and no compiler. A site or a game calls nothing from this section. A build on Bun, or on Node without the platform package of `typescript`, needs only the package that is installed below.

The exception is a page that compiles source it receives while it runs, such as a playground. It runs the compiler on the TypeScript wasm build (change 0198). Install it at the version of `typescript`:

```sh
npm install @typescript/typescript-wasip1-wasm@7.1.2
```

The package is an optional peer dependency of `typeshade`. Wait once for `initCompiler()` from `typeshade/wasm`. After that, `compile()` is synchronous, on the main thread and in a Worker:

```ts
import { compile } from 'typeshade';
import { initCompiler } from 'typeshade/wasm';

await initCompiler();
const result = compile(source);
```

- A `compile()` before the init gives one error, `TS8081`: "The compiler is not initialized in this host. Compile at build time with 'typeshade/vite'. A page that compiles at run time, such as a playground, calls 'await initCompiler()' from 'typeshade/wasm' once before compile()."
- On Node with the native binary, `initCompiler()` with no argument resolves at once, starts nothing and keeps the native API. One host file serves Node and the browser.
- On Node with the native binary, a later `initCompiler(wasm)` with an argument still closes the native API and moves the compiler to the wasm build, which uses about 600 to 800 MB more memory.
- A call while an earlier start runs returns the promise of that start and ignores its own argument. Once the wasm build runs, a later `initCompiler()` call resolves at once and ignores its argument.
- `initCompiler(wasm)` also takes the build as a URL, a path, a `Response` or a compiled `WebAssembly.Module`. The version check runs only when it loads the package itself.
- `typeshade/vite` keeps the package out of Vite's dependency optimizer, so `vite dev` serves `tsc.wasm`. Without the plugin, add `optimizeDeps: { exclude: ['@typescript/typescript-wasip1-wasm'] }`.
- A page that never imports `typeshade/wasm` gets no `tsc.wasm` in its build.
- `tsc.wasm` is 53.7 MB, 13.5 MB with gzip. A page with a Content Security Policy needs `'wasm-unsafe-eval'` in `script-src`.
- The wasm build costs memory. Measured in Node 22 on 2026-12-21: the process grew by about 200 MB at the start and to about 1 GB after 20 gallery compiles. The reactor's own memory stayed at 35 MB; the rest is the machine code that V8 compiles from the 53.7 MB module. Run `compile()` and the language service in one Worker, or compile the `WebAssembly.Module` once and post it to each Worker for `initCompiler(module)`.
- A synchronous request cannot be interrupted. To stop a long compile, call `worker.terminate()`.
- A playground awaits `initCompiler()` before the first request of the language service. Before it, `getDiagnostics` reports `TS8081`, and the other requests give no answer.
- After an internal failure of the wasm build, the compiler starts again by itself from the kept module. In a Worker, on Node and on Bun the failing `compile()` runs once more, so it can call `readDocument` again, and it reports `TS8081` only when the second run fails too. The next `compile()` runs. On a browser main thread the start runs in the background: until `await initCompiler()` resolves, `compile()` reports `TS8081` "The compiler stopped after an internal failure, and it starts again."
- A source that nests too deeply overflows the stack of the wasm build. It gets `TS8081` "The source nests too deeply for the wasm build of the compiler. Shorten the nesting." The next source compiles.
- The nesting limit depends on the stack of the host. Measured on the wasm build in Node 22 on 2026-12-22: the first `compile()` of a process stops near 263 nested parentheses or 735 chained `else if` branches. After many compiles, the same host passes both depths. Near 2150 levels, `compile()` can then throw a raw `RangeError`, and no diagnostic reports it.
- On Bun, or on Node without the platform package, a missing or wrong wasm build gives `TS8081` "This host has no native TypeScript binary, and the TypeScript wasm build could not start." with the reason.
- `isTypeshadeSource`, `hasUseTypeshadeDirective` and `findUseTypeshadeDirective` read the directive with the TypeScript scanner, so they answer before the init. `hostFace` and `checkDocuments` report `TS8081` in their diagnostics.

## Language example

A minimal file-level shader starts with `"use typeshade"`. Resources are declared with `declare`, metadata lives on class fields, and shader stages are top-level exported functions. GPU builtins are explicit function parameters, so a shader never depends on an implicit `gid`, `vid`, or `pid` global.

```ts
"use typeshade";

class Camera {
  view: mat4;
  pos: vec3;
}

declare const camera: uniform<Camera>;
declare const pixels: storage<array<f32>, "read_write">;

@compute([64, 1, 1])
export function paint(gid: builtin<"global_invocation_id">) {
  const i = gid.x;
  pixels[i] = pixels[i] + camera.pos.x;
}
```

The same authoring model is used by the documentation and the compiler's official surface reference. The host runs the compiled program through `typeshade/runtime` (surface §69), consumes the generated shader source with a pipeline of its own, or imports the module and calls its helpers on the CPU (surface §64).

Every `"use typeshade"` block in this README, `AUTHORING.md`, `docs/` and `examples/*.md` compiles with the current compiler; `src/compiler/ts/doc-snippets.test.ts` extracts them and fails the build on any error diagnostic. Grammar that the compiler does not accept yet stays in [`docs/use-typeshade-surface.md`](./docs/use-typeshade-surface.md), marked as a target, and is not copied here.

For a complete compute-entry host, see
[`host-compute/host.ts`](examples/hosts/host-compute/host.ts) and its
[shader](examples/hosts/host-compute/host-compute.shade.ts). `run()` is the default call. The
extra `runSpecialized()` covers `entry(bindings, groups, { constants })` and workgroup selection
inside `device.fuse()`, and its report is held to each tier by
[`check.ts`](examples/hosts/host-compute/check.ts). Its output is checked on WebGPU, WebGL2 and the
CPU tier; the host calculates the group count
for the selected width and reads its `Buffer` output after the plan.

## Checking shaders from the command line

The command is `typeshade`, which the package `@typeshade/cli` installs (change 0204). `typeshade check` reports what the editor reports for a `"use typeshade"` file, plus what the WGSL and GLSL backends refuse, and exits non-zero on an error. It is the check to run in CI and the one to hand a coding agent: plain `tsc` over the same files reports errors the compiler does not have (next section), and a tool that reports errors on correct code gets correct code rewritten.

```sh
npx typeshade check src/              # in a project that installs both packages
npx @typeshade/cli check src/         # with nothing installed
bun vendor/typeshade/src/cli/bin.ts check src/    # from a submodule, which resolves to source
```

A directory is searched for `*.shade.ts` files, skipping `node_modules`, `dist`, `.git` and every path a `.gitignore` excludes; a file named on the command line is checked whatever its name. The `.gitignore` files are read as Git reads them, from the root of the repository (the nearest directory with a `.git`) down to each directory searched. A path named on the command line is searched even when a `.gitignore` excludes it, and `.git/info/exclude` and the global ignore file are not read. A symbolic link to a directory that no `.gitignore` excludes is followed. The same search serves `typeshade sync`, `typeshade migrate` and `typeshade explain`. Each diagnostic prints with the line it points at:

```text
src/light.shade.ts:4:10 - error TS8003: Type mismatch: cannot + vec3 and vec2. Vectors must have the same size.

4   return base + glow * k
           ~~~~~~~~~~~~~~~

Found 1 error in 1 file (1 file checked).
```

`--format short` prints one line per diagnostic, and `--format json` prints the report as data: one-based lines and columns, the UTF-16 span, and `source`, `"typeshade"` or `"typescript"`, for the half that raised it. `--deprecations` adds the warnings `compile(source, { deprecations: true })` reports. The exit status is 0 when no error was found, 1 when one was, and 2 when the command could not run. Over the 73 `.shade.ts` examples it reports no error and 5 warnings, each a GLSL ES 3.00 shortfall `compile()` also reports as `TS8015`.

The command runs the compiler of the project: the `typeshade` package that the working directory resolves. When the versions of `typeshade` and `@typeshade/cli` differ, it stops and names both.

The same check is exported from `typeshade/language-service`, as `checkDocuments` and, for a tool that keeps its own language service open, `checkOpenDocument`, so a tool that reports on shader files gives the command's answer rather than one of its own.

What it inherits from the language service, it inherits whole:

- **Each file is analysed on its own**, so a function imported from another shader file is `TS8004` ([#187](https://github.com/typeshade/typeshade/issues/187)).
- **A mistake both halves see is reported once**, in the compiler's sentence, as the editor shows it: a write to a `const` is the compiler's `TS8005`, not that and TypeScript's `TS2588` beside it. A misspelled name is the compiler's too, which names the fix itself: `Unknown function "clmap". Did you mean "clamp"?`.

## Finding what is large in a shader

`typeshade explain` reads the same files and reports, for each entry, the loops and the functions that it runs, the math calls and arithmetic of each (change 0227), what one run costs by branch (change 0230), the characters that each function adds to the emitted text, and the texture reads of one run (change 0211). It names only what the source names.

```sh
npx typeshade explain src/map.shade.ts
```

```text
fs, @fragment, line 15

                                          as written   WGSL   GLSL
  math calls in one run, at most                6272   6272   6272
  arithmetic in one run, at most               26947  26947  26947
  characters in the functions it reaches                989    871
  texture reads in one run, at least                      0      0
  texture reads in one run, at most                       0      0

  one run, by branch     in             math calls  arithmetic
  line 8   if            resolveColour        6272       26947
  line 8   else if       resolveColour        6005       26680
  line 8   else          resolveColour        6272       26413
  line 10  if            resolveColour        3068       10927
  line 10  if not taken  resolveColour        6272       26947
  and 1 branch with no operation; --format json gives all

  loops    turns  at most in one run  math calls in one turn  arithmetic in one turn    WGSL    GLSL  why it stays a loop
  line 17    264                 264                      16                      71  1 loop  1 loop  more than 8 turns
  line 11     12                3204                       1                       5  1 loop  1 loop  more than 8 turns
  line 19   2000                2000                       1                       4  1 loop  1 loop  more than 8 turns

  functions             line  at most in one run  math calls  arithmetic      WGSL      GLSL  called at line    in the text
  resolveColour            6                 267        4272       17622  508  51%  456  52%  17, 18 (3 times)  1 function
  fs                      15                   1        2000        9325  481  49%  415  48%  the entry         1 function
  no source line known                                     0           0    0   0%    0   0%
```

`turns` is the most turns each time the loop starts. `at most in one run` counts them through all enclosing loops and calls in one run of the entry, on the path that holds the most of them. A loop is `written out` when the target's text holds its body once for each turn, and `removed` when the text holds nothing of it. A function that calls itself runs in one loop that the compiler writes, marked `*`; a loop whose turns became steps of that loop is `in recursion`. A number that the compiler does not have is `unknown`, with the line and the reason. A target that cannot hold an entry gives its reason instead. The report gives no milliseconds, except the link time that `--driver` asks for, and a driver may still unroll a loop that TypeShade keeps.

`math calls` and `arithmetic` count operations (change 0227). The column `as written` reads the program before the optimizer. The columns `WGSL` and `GLSL` read the last program that the compiler has before it writes that text, after it has merged, removed, inlined and added code. A constant that the compiler computes while it reads the file, such as `2. * 3.`, is in neither.

- **Math calls** are calls of a built-in function that computes a value from its arguments, such as `sin`, `mix`, `dot`, `normalize`, `dpdx` and `unpack4x8unorm`. `**` is the math call `pow`.
- **Arithmetic** is `+ - * / %`, the bit operations, the comparisons, `&&`, `||`, `!`, a minus sign before a value and an assignment such as `+=`. The counter of a loop counts too.
- An operation on a vector or a matrix counts as one.
- Not counted: a conversion such as `f32(i)`, a constructor, a read of a field, an element or a buffer, a choice between two values, atomic and subgroup operations, barriers, the texture reads (they have their own two rows), the minus sign of a literal (`-1.`), the comparisons of a `switch`, the value of a module constant, a call of a function of the host and the arguments of a `console.*` call, which the text does not hold. An argument with an effect, such as a call that writes a buffer, runs before the `console.*` call, so it counts.
- A call of a function that you wrote is no math call, also when it has the name of a built-in function, such as `step`.
- A built-in call or an operator counts once, also where the text of the target spells it with several operations: `mod` in WGSL, and `%`, an integer `/`, `fma`, the bit functions and a conversion to an integer in GLSL.

Each `at most in one run` is the largest number that one path through the code gives (change 0230). Of `if` and `else`, of the cases of a `switch`, of the two sides of `?:` and of a present and an absent left side of `??`, one arm counts: the largest. What follows an early `return`, `break` or `continue` is the other arm, and code before it counts once and not in each turn. Code after a `discard` counts. Each number takes its own largest arm, so the math calls and the arithmetic of one row can come from two paths.

- `&&` and `||` count both sides.
- Two separate branches both count, also when their conditions exclude each other, as in `if (n > 7)` and later `if (n <= 7)`. The number is then above any real run.
- A call of `select()` counts both of its values. A target counts what its text computes: a `?:` of GLSL is one arm, and `select` in WGSL and `mix` with a `bvec` in GLSL compute both. A line such as `WGSL and GLSL compute both arms: line 18` names the branches of the source that a target computes so.
- As written, a branch with a constant condition keeps both arms. A target holds what the compiler left.

`one run, by branch` counts the program as written. A row is one whole run of the entry that reaches the branch and takes that arm each time, in every turn and every call. Every other branch takes its larger arm. The arms are `if`, `else if`, `else`, `case`, `default`, `?`, `:`, and `present` and `absent` for `??` and `??=`. `if not taken` is an `if` with no `else`, and `no case taken` is a `switch` with no `default`. An `else if` chain is one branch, and a later arm holds the tests before it. The line is that of the word in the source, or `line:column` when two branches of one function start on one line, or when two rows would have the same line, arm and function. The text shows the 8 branches whose arms hold the most operations, and the last line counts the others. A branch that only the compiler writes, such as that of a call on a union, has no row. With a recursion, a line gives the reason in place of the rows.

A loop with `unknown` turns counts as one turn, and each number that holds operations of it has a `+`, as in `86+`. The `+` stays when the arm with that loop is not the larger one. Such a number is neither a maximum nor a minimum. A recursion is one loop of steps in the compiled program: it counts one turn each time that code outside it starts it, with a `+`, every arm in it counts, and `as written` is `unknown` for every entry that reaches it. A number above the safe integers is `unknown`. A line under the entry says where a loop counts once on one side only.

`math calls in one turn` and `arithmetic in one turn` are one test of the condition, the step, the body and the functions that the body calls, on the path through one turn that holds the most. The last test, which ends the loop, is in the totals and not in the turn. Where the text holds several copies of the loop, each number is that of the copy with the most. A loop that the text holds as no loop of its own has `-`.

The number of a function is the operations that you wrote in it. When the compiler merges the code of two functions, some move to a neighbour, so the report compares the source and a target for the entry alone. `no source line known` holds the operations that no function of the entry has: code that the compiler wrote, such as most of the `f64` arithmetic, and code that it shared with a function that the entry does not reach. Each row is the most of its own function, and two functions can stand in two arms, so the rows together can be more than the total and are never less.

The functions and the loops with the most operations stand first. The text shows the 8 functions with the most operations, the 8 with the most characters and the entry, so at most 17 and at least 12 when the file has that many. The columns of the functions and the loops that count operations are those of WGSL, or of GLSL when WGSL cannot hold the entry.

The report gives no score, no weight and no time. The order of the operations is not the order of the time on a GPU: a driver compiles the text again and can write a branch as a choice of two values, and a GPU can run both arms for neighbouring pixels.

The characters are the text of the functions that the entry reaches, before any minifier. The declarations of structs, bindings, constants, inputs and outputs are not in them. Text belongs to the function that the author wrote it in, also after the compiler inlines it, and the rows add up to the total. `no source line known` is text that the compiler adds, such as the emulated `f64` functions and the loop of a `reduce`. It can also hold code that the author wrote. `call sites inlined` counts the calls that the compiler replaced with the body of the function. When it copies a function that holds a call, the call counts again in each copy: two calls in a function that it inlines at two places are four call sites. Copies that it makes after it inlines do not count. A function that calls itself, directly or through another function, is `in the loop of its recursion`, because its text is in that loop. When two functions share a value, its text belongs to one of them, and a function whose value the compiler computed has 0 characters. So a share does not say how much smaller the shader is without the function.

`texture reads in one run` gives two bounds. No run makes fewer reads than `at least` or more than `at most`, and it is possible that no run makes exactly that number. They count the emitted code of each target: one arm of an `if`, a `switch` or a `?:`, no read of the right side of `&&` or `||` at least, and an early `return`, `discard`, `break` or `continue`. A `?:` with `textureSample` in an arm runs both arms, because the sample takes its level from the neighbouring pixels. A loop with `unknown` turns that reads a texture makes `at most` unknown. The bounds can be wider in GLSL than in WGSL for a `continue` inside a `switch` of a loop, because GLSL carries that `continue` in a variable that the report does not follow. Each call of `textureSample*`, `textureLoad` or `textureGather*` is one read, however many texels the filter uses, and a size query is none. In GLSL a read of a storage buffer is a texture read, because WebGL2 holds the buffer in a texture. With `f64` numbers the compiler adds a read of a texture of one texel. The report says when it counts one of these two.

`--format json` prints the whole report as data with a `version`, which is 2 since change 0230, and the version of `typeshade`, and `null` for an unknown number. Each entry has `writtenOperations` and `writtenBranches`, each target `operations` and `noSourceLineOperations`, each function `operations` and each loop `operationsInOneTurn`. Each of these has `mathCalls` and `arithmetic`, with a `value`, the loops that counted it once (`countedOnce`) and the reasons of an unknown value (`unknown`). `writtenBranches` holds every branch, those with the most operations first, and is `null` with a recursion. A branch has `function` (the `id` of the function that holds it), `file`, `line`, `column`, `kind` (`if`, `switch`, `?:` or `??`) and `arms`. An arm has `kind`, `line`, `column` and `operations`, which is `null` when no run reaches the branch. A loop also has `inFunction`, the `id` of the function that holds it or `null` when no function of the source does, and `depth`, 1 for an outermost loop. The report ends with the errors and warnings of `typeshade check`, and it names each function that no entry reaches. That list does not hold a generic function, a member of a generic class or a function that takes a function when nothing calls it, because the compiled program does not hold it; the report says so. The exit status is 1 when a file has an error, 0 when none has and 2 when the command could not run. The kernels that a host calls and the WebGL2 pass program of a `@compute` entry are not there yet, and the report names them as `not reported yet`.

### What an edit changed

`--against` compares each file with a report that `--format json` wrote before an edit, and prints only the numbers that changed (change 0228):

```sh
npx typeshade explain --format json src/fbm.shade.ts > before.json
# edit the shader
npx typeshade explain --against before.json src/fbm.shade.ts
```

Here a loop of `fbm` went from 6 turns to 4:

```text
fs, @fragment, line 14

                                  WGSL before  after  change  GLSL before  after  change
  math calls in one run, at most          307    205    -33%          307    205    -33%
  arithmetic in one run, at most          314    212    -32%          314    212    -32%

  loops, WGSL, line  in    turns  at most in one run  math calls in one turn  arithmetic in one turn  in the text
  10                 fbm  6 -> 4            18 -> 12                      17                      17       1 loop
```

The changed functions follow in a table of their own. Entries and functions are paired by their names, so a renamed function is one that is gone and one that is new. Loops of one function are paired by their depth, turns, operations and form, and a loop that the command cannot pair stands there as `before` or `after`. The tables of the loops and the functions are those of WGSL, and a line says when GLSL changed in another way or not at all. A number with `+` gets no percentage. Entries with no difference stand on one line, `no number of WGSL or GLSL changed`, which does not say that the picture is the same.

A smaller number is not a shorter time on a GPU: measure both versions there. The compiler can share or merge code, so the numbers of a function can move with no edit to it. Not compared: the numbers as written, the rows by branch, why a loop stays a loop, the reason of an unknown number, the lines that call a function, the number of its copies, what the texture reads include, the functions that no entry reaches, the kernels that a host calls and the numbers of FXC. The JSON holds the version of `typeshade`, and a line says when another version wrote the earlier report.

A file goes with the record of its name, or with the only record when the report and the command each have one file. In Windows PowerShell 5.1, `>` writes UTF-16, which the command refuses: use cmd, PowerShell 7 or `| Out-File -Encoding utf8 before.json`. `--against` prints text only, so it takes no `--format json` and no `--driver`. It refuses a report of another `version` of the JSON, such as 1: write that report again, from the source before the edit. The exit status is that of `explain`: a number that rose does not change it.

### Did the result stay the same

`typeshade results` runs each function of a file on the CPU with trial inputs, and `--against` names what an edit changed (change 0229):

```sh
npx typeshade results --format json src/post.shade.ts > before.json
# edit the shader
npx typeshade results --against before.json src/post.shade.ts
```

Here an edit changed one formula of `toYCoCg`:

```text
src/post.shade.ts, against before.json

39 functions, 64 runs each
  21  the same
  17  the same, with stand-ins for textures or derivatives:
      historyAt, leftBy, blend, gather, copy, meter, ...
   1  differs

  function  where                 runs that differ  largest difference
  toYCoCg   src/post.shade.ts:85          62 of 64                 68%
```

A result is the return value, a `discard`, each stored texel, and what each written object, array, buffer and module variable holds; a module variable that a function only reads is no result. A struct is compared field by field, by name. A vector's component is compared with the largest component of the same vector before. A texture read and a derivative give a stand-in, and a function that used one is counted apart. The report names the lines of the branches that no run reached, and each function that it did not check, with the reason: a barrier, a function of the host, runs that all failed or gave NaN, nothing calls it, as with a generic function that has no types, or a parameter default changed, which no run uses because a run gives every argument. It gives the number of runs compared when that is fewer than 64. **Equal results are no proof that every result is equal**, and no GPU runs.

`--inputs inputs.json` gives your own values: `{"bindings": {...}, "invocations": {...}, "args": {...}}`, by the name of a binding, an entry and a helper function. What is left out keeps its trial value. The saved file holds them, so `--against` takes no `--inputs`. A function whose saved inputs no longer fit after the edit is not compared. The exit status is 0 when the comparison ran, also when results differ, 1 when a file has an error and 2 for a call that the command does not take.

A shader that calls a function of the host (`declare function`, or reads an `extern<T>`) is not checked until you give the body. `--host` names one `"use typeshade"` file that does (change 0231):

```ts
"use typeshade";
export function hostProject(position: vec2): vec4 {
  return vec4(position * 0.01, 0, 1);
}
```

```sh
npx typeshade results --host host.shade.ts --format json line.shade.ts > before.json
npx typeshade results --against before.json line.shade.ts
```

The file imports nothing and holds functions, constants and types only. An exported function gives the body of the declared function of the same name and types, and an exported constant gives the value of an `extern<T>`. A definition that does not fit stops the command with status 2. The saved results hold the text of the file, so `--against` uses that text, takes no `--host` and says when the file on disk changed. No row and no branch of the file is reported. A directory search leaves it out. **The results hold for the bodies you give**, not for the code of the host.

### What FXC makes of a shader

WebGL2 on Windows compiles a shader with FXC, Microsoft's shader compiler, and one program can take most of a minute to link. `--driver fxc` asks FXC about each `@vertex` and `@fragment` entry (changes 0224 and 0232):

```sh
npx typeshade explain --driver fxc src/scene.shade.ts
```

`--host host.shade.ts` links the bodies that the file gives, before each stage that calls them, with each value of the host as a uniform. The report names them; its counts of loops, calls and characters are of your shader alone, and the instruction slots hold the bodies. `--host` needs `--driver fxc` here.

An example of the lines that the option adds:

```text
main, @fragment, line 4255

  driver compiler: FXC, linked with the vertex entry "vs"
    link time on this machine      24.3 s   (Edge 159.0.4402.78, NVIDIA GeForce RTX 2080, Direct3D 11)
    instruction slots              11561   (d3dcompiler_47.dll 10.0.28000.2270, ps_5_0)
```

It needs Windows and a Chromium, and installs nothing. Without `--browser` it takes Microsoft Edge. `--browser` names the executable of another one, such as Chrome or the Chromium of Playwright:

```sh
npx typeshade explain --driver fxc --browser "C:\tools\chrome-win\chrome.exe" src/scene.shade.ts
```

On another system, or when no browser is there, the command says what is missing and exits with 2. It starts the browser once, with no window and a new temporary profile, and links the programs of all files there through Direct3D 11. It draws nothing, and the shader does not leave the machine. With a new profile a Chromium would try a sign-in to Windows with an empty password; the command prevents it. It then counts the instruction slots of the HLSL that the browser made, with the `d3dcompiler_47.dll` of the browser, or of Windows when the browser has none.

The link time is of this machine: it holds the work of ANGLE, of FXC for both stages and of the graphics driver. An instruction slot is FXC's own unit, and it is not a time on a GPU. The count uses the flags that the link tries first. When the link had to try other flags, the count describes another compile. Ctrl+C can leave a `typeshade-driver-*` folder in the temporary folder. The limit is 5 minutes for a launch of the browser and 5 minutes for each count. A launch starts no new link after 1 minute, and the next launch takes the programs that are left. When a launch fails, each entry with no result gets a launch of its own. A limit that passes, a refused shader, a renderer that is not Direct3D 11 and a count that cannot be read are lines of the report, and they do not change the exit status. Windows can forbid PowerShell to load a DLL; then the count is `not read` and the link time stays.

- **The pairs.** A `@fragment` entry is linked with the first `@vertex` entry of its file that writes each input that it reads, with the same location, type, name and interpolation. A file with no `@vertex` entry takes a full-screen vertex shader. A `@vertex` entry that no `@fragment` entry took is linked with the first one that fits it, or with a fragment shader that reads each output. The report names the other half. The count of a vertex entry belongs to that pair: an output that the fragment entry does not read can cost nothing, and a draw can make the driver compile the vertex shader again for the format of the buffers.
- **The host.** A `declare function` or an `extern<T>` that `--host` does not define gets a stand-in, so the program links. The report names each one. The slots hold the stand-in and not the code of the host. The stand-in uses each component of each argument, so the work for the arguments stays in the count, except for a function that returns nothing.
- **A refused shader.** The report says whether the vertex shader or the fragment shader did not compile, or whether the link was refused. It prints the log of the driver, at most 20 lines, with the lines and names of the emitted GLSL.

A `@compute` entry is `not reported yet`. With `--format json`, the record of a `@vertex` and a `@fragment` entry gains `driver`, with `standIns` and the whole `log` where they apply.

## Coding agents

`@typeshade/mcp` is a [Model Context Protocol](https://modelcontextprotocol.io) server that gives a coding agent the diagnostics, the emitted WGSL and GLSL, the vocabulary and a CPU run of a `"use typeshade"` file. In Claude Code, the plugin installs the server together with the TypeShade skill:

```text
/plugin marketplace add typeshade/vscode-typeshade
/plugin install typeshade@typeshade
```

Any other MCP client starts the server with `npx -y @typeshade/mcp`. Its [README](./packages/mcp/README.md) has the configuration of each client, and [`docs/agents.md`](./docs/agents.md) the design.

## Calling a shader's helpers from host code, on the CPU

A host file imports a `.shade.ts` and calls the helper functions it exports. **The call runs on the CPU, not on the GPU:** the module's own code, at `f32` precision, so a host-side height query, a picking test or a unit test computes what the shader computes, with plain values (a `vec2` is `[x, y]`, a struct an object). A `@compute` entry is the part that runs on the GPU: `await entry(bindings, workgroups)` dispatches it on WebGPU, then on WebGL2 as its pass program, then on the CPU tier (Rule 8.24), and reads what it wrote back into your arrays, and `entry(canvas, bindings)` draws a full-screen fragment entry into a canvas on WebGPU, then WebGL2 ([surface §67](./docs/use-typeshade-surface.md#67-calling-an-entry-point-from-host-code)). A function that loops over an `array<f32>` is a kernel function: `await render(k, 512, img)` runs each loop the compiler proves independent on the GPU, one invocation per iteration, and a loop it cannot prove runs on the CPU with a warning that names the line ([surface §65](./docs/use-typeshade-surface.md#65-a-loop-that-runs-as-a-kernel)).

```ts
import { height } from './terrain.shade.ts';

const h = height([0.5, 0.5], [1, 0.5, 2, 0.25]); // a number
```

Initialize an existing Vite project after installing both packages:

```sh
npm install -D typeshade @typeshade/cli
npx typeshade init
```

The command configures the Vite plugin, host-view resolution, shader project and synchronization scripts (change 0085).
It adds `typeshade` and `@typeshade/cli` to `devDependencies`, each where it is missing (change 0204).
It preserves unrelated settings, scripts and JSONC comments. Repeating it changes no file.
On the first set-up it also writes a short section for coding agents in `AGENTS.md`: how to check a shader
and how to repair the setup (change 0205). `--no-agents` leaves it out, `--agents` adds it to a project
that is already set up, and a `CLAUDE.md` is never edited.
It refuses conflicts before writing. The standard referenced Vite app project is selected automatically;
`--project` selects another host config. Dynamic Vite configurations retain the manual setup below.

Normal install, typecheck and build scripts then synchronize host views before they are read.
Generated scripts allow an empty shader tree. Explicit `typeshade check` and `typeshade sync` still refuse an empty tree unless `--allow-empty` is supplied.
Shader validation uses `typeshade check`, which reads the compiler and editor diagnostics, including shader decorators.

The manual setup remains supported. Add the plugin, host resolution settings and `typeshade sync` in `prepare`.
The generated host view (`terrain.shade.typeshade.ts`) is git-ignored:

```ts
// vite.config.ts
import { defineConfig } from 'vite';
import { typeshade } from 'typeshade/vite';

export default defineConfig({ plugins: [typeshade()] });
```

```jsonc
// tsconfig.json
"moduleSuffixes": [".typeshade", ""],
"exclude": ["src/**/*.shade.ts"]
```

What a host can call, the host value of each type, and what ships are in [surface §64](./docs/use-typeshade-surface.md#64-calling-a-module-from-host-code).

## Type-checking `.shade.ts` with tsc

The editor experience TypeShade supports is the language service (`typeshade/language-service`), which builds its own TypeScript program and knows which diagnostics to drop. For a project that wants plain `tsc` over its `.shade.ts` files as well, such as a Vite plugin build or a CI type-check, the package also ships the ambient declarations as a file:

```jsonc
// tsconfig.shade.json: a SEPARATE project, covering only the shader sources
{
  "compilerOptions": {
    "lib": [],
    "types": ["typeshade/shade"],
    "module": "esnext",
    "moduleResolution": "bundler",
    "allowImportingTsExtensions": true,
    "customConditions": ["typeshade"],
    "experimentalDecorators": true,
    "strictPropertyInitialization": false,
    "strict": true,
    "noEmit": true,
  },
  "include": ["src/**/*.shade.ts"],
}
```

`moduleResolution` has to be one that reads a package's `exports` map (`bundler`, `node16` or `nodenext`), because `typeshade/shade` is a subpath export. Without it TypeScript 5.x falls back to `node10`, which does not read `exports`: the entry is `TS2688 Cannot find type definition file for 'typeshade/shade'`, the stand-ins below never load, and every file fails with `TS2318 Cannot find global type 'Array'` and nine like it, so nothing in the shaders is checked.

`allowImportingTsExtensions` is what lets a shader module import another by its own file name, `import { fbm } from "./noise.shade.ts"` (surface §68). Without it that import is `TS5097 An import path can only end with a '.ts' extension when 'allowImportingTsExtensions' is enabled`; `noEmit` is what TypeScript asks of a project that sets it.

`customConditions` is what lets a shader module import a package's by the package's name, `import { fbm } from "shade-noise"` (surface §68): `tsc` then reads the file the package publishes under the `typeshade` condition of its `exports`, the file the compiler reads. Without it `tsc` reads what the package publishes for host code: measured on a package that publishes `dist/index.js` under `default`, the import is `TS7016 Could not find a declaration file for module 'shade-noise'`, and a subpath only the `typeshade` condition names is `TS2307`.

`lib: []` is required, not a preference. `typeshade/shade` declares its own `Array`, `Function`, `Object`, `Math` and `Pick` stand-ins because a `"use typeshade"` file is not a JavaScript program and must not see the JavaScript standard library. Loading both puts the two sets of declarations in the same program: measured on `hello.shade.ts` with the default lib, that is 19 errors, most of them reported _inside_ `lib.es5.d.ts` and `lib.dom.d.ts` (`Duplicate identifier 'Pick'`, `Cannot redeclare block-scoped variable 'Math'`, `Duplicate index signature for type 'number'`). Keep the shader sources in their own project and they do not meet.

`lib.typeshade.d.ts`, the file that an editor writes and opens at go to definition, is not yours to edit. It starts with `// @ts-nocheck`, so the editor shows no diagnostic in it. Without a `tsconfig.json` beside it, TypeScript 6 also loads its default library beside this file. To load the file alone, put this `tsconfig.json` beside it, then restart the TS server:

```json
{ "compilerOptions": { "noLib": true, "types": [] }, "files": ["lib.typeshade.d.ts"] }
```

### What it covers, and what it does not

Configured as above, the 114 `.shade.ts` files under `examples/` type-check with the following TypeScript limitations. The first is on every entry point:

```
hello.shade.ts(19,1): error TS1206: Decorators are not valid here.
hello.shade.ts(33,1): error TS1206: Decorators are not valid here.
```

There are 194 of those in 100 of the files: one on each stage attribute, `@workgroup_size` and parameter qualifier (`@inout`, `@out`). The second is arithmetic on a vector: TypeScript has no operator overloading, so `a + b` or `2.0 * v` on a GPU vector type is TS2362, TS2363 or TS2365 at the operator, with TS2322, TS2345 or TS2769 where the result is used, and TS2339 on a swizzle of a local the result was stored in (`const uv = p.xy * s; uv.x`) or of a call of a function that returns it with no return type written (`glow(uv).x`), since TypeScript typed that local or that function a `number`. That is 993 errors in 80 of the files. The third is TypeScript's inability to use a value as an array-length type argument: the workgroup override example reports TS2749 on `WG_SIZE`, and TypeScript 5.7 and later report TS2454 on reads of the workgroup array, which TypeShade interprets as the override-sized workgroup array. The fourth is a local that an `@out` argument fills first: it is declared `let q: vec2;` with no `!`, and `tsc` reports TS2454 where the call reads it, which the language service drops.

TS1206 fires on `@vertex` / `@fragment` / `@compute`, on `@workgroup_size` and on an `@inout` or `@out` parameter, because TypeScript does not allow decorators on function declarations or their parameters at all. TypeShade borrows TypeScript's syntax and is a language of its own, so whether `tsc` accepts a shader file is not a criterion for the language (`docs/language-design.md` Rule 1.8). No `.d.ts` can turn that off, because it is a grammar rule rather than a resolution failure. The language service drops it for exactly those positions, a function at the top level or in a namespace and its parameters, since the TypeShade grammar defines them, and on a decorator nothing reads (on a constant, a binding, an enum, an interface, a type alias, a namespace, a local function, a constructor, an overload signature), which the compiler refuses itself as `TS8028`; `tsc` on its own cannot. So the practical shape of this subpath is:

- **Covered.** Every type, resource and builtin name resolves: `f32`, `vec4`, `mat4`, `array<T>`, `uniform<T>`, `storage<T>`, `storage<T, "read_write">`, the `Math` aliases, the ids of `builtin<"...">`. Wrong types, misspelled fields and wrong arities are caught, and so is a write to a resource that is read-only: `src[i] = x` on a `declare const src: storage<array<f32>>` is TS2542 and `camera.fov = 1.` on a `uniform<Camera>` is TS2540, which is the write `compile()` refuses with `TS8005`. A `storage<T, "read_write">` binding is writable in the editor exactly as it is in the compiler. A vector lane and a matrix column take a runtime index (`v[i]`, `m[i]`) as they do in the compiler, of `f32` and of `f64` alike. Every swizzle the compiler takes type-checks, `v.yx`, `p.xz` and `c.bgra` included.
- **Not covered.** TS1206 on stage attributes and parameter qualifiers. Expect it on every entry point, and filter it in your build if the noise matters. Arithmetic operators on vector and matrix values: the compiler accepts `a + b` on two `vec3`s, and `tsc` reports it, because the ambient types cannot overload an operator. The language service does better: it reads the local, and a function that writes no return type, with the type the compiler gave it, so the editor shows no error there and completes `uv.` and `glow(uv).` (#162). For an override-sized workgroup array, `tsc` reports TS2749 because it sees `WG_SIZE` in a type position, and TS2454 at reads of the module-level workgroup array because it cannot see TypeShade's zero-initialization semantics; `compile()` and the language service understand both forms. A uniform or a read-only storage buffer whose class has a `private`, a `protected` or a `#x` member is TS2345 (TS2739, TS2741) where a function takes that class, because a mapped type loses the member; the language service and `typeshade check` take it (#3564). A WHOLE-binding write — `s = 1.` on a `declare const s: storage<f32, "read_write">`, as opposed to the `out[i] = x` and `p.field = x` a kernel actually writes — is TS2588 in the editor, because a binding is `declare const` and TypeScript will not assign to a const whatever its value type is; the compiler emits it, and `"use typeshade"` surface §49 has the row. An index past the end (`m[4]` on a `mat4`, `v[4]` on a `vec4`) or an `f32` index is the compiler's to refuse, as it is on an `array`: the language service shows its `TS8016` or `TS8003`, and `tsc` says nothing.
- **The authority is still the compiler.** `compile()` reports what TypeShade actually accepts, and the compile gate gives the emitted WGSL and GLSL to real drivers. `typeshade/shade` is an editor and CI convenience layered on top, never a second definition of the language.

The file is generated from `SHADE_DTS` in `src/language-service/ambient.ts` at build time, so the declarations the service loads and the ones `tsc` reads are the same bytes.

## Linting with oxlint

A `.shade.ts` file is shader source, not a TypeScript module. Its stage attributes (`@fragment`, `@vertex`, `@compute`) sit before a function declaration, and TypeScript syntax does not allow that. Measured with oxlint 1.98.0 on 2026-12-21, oxlint stops on such a file and exits with code 1. The message depends on the form of the file:

```
a.shade.ts:3:1: error: Unexpected token
b.shade.ts:1:1: error: Decorators are not valid here.
```

The second form is the one for `@fragment` before `export function`. The cause is the parser: oxlint parses every file as TypeScript. `oxlint --help` lists no option that replaces the parser, so no oxlint plugin can fix this. A shader file stays outside oxlint.

`typeshade check` validates the shader instead. It reports the language errors of the file (see "Checking shaders from the command line"). A formatter plugin for `.shade.ts` is planned in change 0197.

To keep oxlint off shader files, do these steps:

1. Open `.oxlintrc.json`, or create it in the project root.
2. Add `"ignorePatterns": ["**/*.shade.ts"]` to the top-level object.
3. Run `npx oxlint .` and check that the exit code is 0.
4. Add `typeshade check` to your CI for the shader files.

```jsonc
// .oxlintrc.json
{
  "ignorePatterns": ["**/*.shade.ts"],
}
```

To ignore the files for one run only, use the flag: `npx oxlint --ignore-pattern '**/*.shade.ts' .`.

Verified on 2026-12-21 with oxlint 1.98.0: a directory with a `.shade.ts` file that has `@fragment` before a function declaration exits with code 1. The same directory exits with code 0 with the `ignorePatterns` entry above, and with the `--ignore-pattern` flag.

A `"use typeshade"` file that is not named `.shade.ts` needs its own pattern in `ignorePatterns`, for example `"src/shaders/**/*.ts"`. oxlint chooses files by path, not by the `"use typeshade"` directive.

## Documentation

The documentation is at [typeshade.dev](https://typeshade.dev/), in English and [Korean](https://typeshade.dev/ko/):

- [Introduction](https://typeshade.dev/guide/introduction/), the language boundary and TypeScript relationship
- [Quick start](https://typeshade.dev/guide/quick-start/), your first `"use typeshade"` shader
- [Language guide](https://typeshade.dev/guide/language/), types, functions, control flow, GPU types, resources and shader stages
- [Examples](https://typeshade.dev/guide/examples/), complete programs and generated targets
- [API reference](https://typeshade.dev/api/), public compiler APIs
- [Verification](https://typeshade.dev/guide/checks/), compiler and output checks
- [Compiler internals](https://typeshade.dev/guide/internals/), implementation-facing compiler documentation
- [The developer experience](docs/dx.md), what TypeShade asks of a TypeScript developer and the bar it is measured against
- [Roadmap to 1.0.0](docs/roadmap.md), the order of work and the two rules that decide what is in it
- [Runtime architecture](docs/runtime-architecture.md), the proposed boundary between the compiler, host runtime and GPU backends
- [The IR builder](docs/ir-builder.md), assembling a module in code for an engine or a tool, from `typeshade/core/ir`, with no stability promise before 1.0
- [Hardware notes](docs/hardware-notes.md), what the downstream labs observed on real GPUs, with the labs' record ids, for a later backend or runtime decision to cite
- [The compiler owns performance](docs/compiler-owns-performance.md), a design note on reductions, compaction, device variants and `enable`, with the decisions it leaves open; not a rule

The site is [typeshade.dev](https://typeshade.dev/), and its source is in [typeshade/web](https://github.com/typeshade/web). The site is the primary place to learn the language; this repository is the source of the compiler and authoring surface.

## Examples

[`examples/`](./examples) holds runnable shaders and compiler output tests. The `*.shade.ts` files are `"use typeshade"` programs. The registry examples build their IR with the builder of `typeshade/core/ir` ([`docs/ir-builder.md`](./docs/ir-builder.md)), as IR-equality and golden-test machinery, and a twin holds each such example to its `"use typeshade"` file where one exists.

[`examples/hosts/`](./examples/hosts) holds the host examples: each is a `"use typeshade"` module and the `host.ts` that runs it, written as an application writes it. The host imports the module through the Vite plugin and runs it through `typeshade/runtime`: `host-draw` draws a fragment entry into a canvas, `host-compute` dispatches a compute entry, `host-kernel` calls a kernel function, `host-resident` chains kernel calls over `array()` Buffers, `host-helper` calls a helper on the CPU and draws with it on the GPU, `host-program` loads the manifest with `createDevice()` and `device.load()`, `loop-fuse` runs a chain of kernel calls as one dispatch with `fuse()` from `typeshade/fuse`, and `host-set-unique` collects into the host's own `Set` and `Map` from kernel functions (change 0080). Each `run()` resolves to what the host read back. The unit suite holds it to a plain JavaScript reference on the CPU tier, and `bun run gate:journeys` holds it to the same reference on WebGPU and on WebGL2. `typeshade/examples` lists them, with the text of both files, as `hostExamples`, and each one's `tiers`: the tiers its `run()` passed on.

`createDevice()` from `typeshade/runtime` includes the recorder for `device.fuse()` (change 0085).
No `import 'typeshade/fuse'` is required for that method. The body runs synchronously;
the queued plan loads its package-owned executor automatically. Deploy every emitted chunk.
The named `fuse` import remains supported for default-owner arrays.
The Vite plugin and `hostFace()` include eligible kernels' fusion facts by default.
`fuse: false` omits those facts to reduce generated size. Ordinary calls can still upload only live input fields;
resident and fused calls retain the full layout.

```bash
npx tsx examples/print.ts            # print WGSL, GLSL and reflection for every example
npx tsx examples/print.ts metaballs  # one, by id
```

## Develop

```bash
bun install --frozen-lockfile
bun run build
bun run test
bun run gate:compile
```

Repository development and CI use the versions in `.node-version` and `.bun-version`.
The committed `bun.lock` fixes dependency resolution. Update dependencies deliberately with
`bun install` or `bun update`, and commit the lockfile with the manifest change.
The package's supported consumer Node versions remain those in `package.json`'s `engines`.

Install the shared commit checks once per clone, after installing dependencies:

```bash
bun run hooks:install
```

This opts the clone into the tracked Git hooks with repository-local `core.hooksPath`,
which is shared by its linked worktrees.
The installer refuses an existing custom configuration or installed hooks instead of replacing
them. The hooks need `bun` on `PATH`; on Windows, use Git for Windows with its Git Bash shell.
`pre-commit` checks the files in Git's active index, including partial staging and
`git commit -a`; `commit-msg` checks the actual message's proposal and documentation records.
These are documentation and change-policy checks, not a replacement for build or test commands.

You can also run them directly after staging changes:

```bash
bun run precommit
bun run precommit --message-file /path/to/message
```

The first command checks files; the second also checks the pending commit message. Both use
an exported index snapshot without stashing or changing the working tree. Local hooks can be
bypassed with `--no-verify`, so the existing CI checks remain in place.
Agents must also read [AGENTS.md](./AGENTS.md) and [CLAUDE.md](./CLAUDE.md).

`dist/` is gitignored. `bun run build` writes it: `dist/src/…`, `dist/examples/…` and `dist/shade.d.ts`, mirroring the source tree. `bun run manifest:publish` prints the manifest the npm tarball carries, which is the same `exports` map rewritten onto those paths, and reports any entry point the build did not produce.

Releases are cut by creating a GitHub release; [`RELEASING.md`](./RELEASING.md) is the checklist and [`.github/workflows/publish.yml`](./.github/workflows/publish.yml) does the work.

The compile gate hands emitted shader code to the real target compilers and browser contexts used by the project, and the test shader gate (`bun run gate:test-shaders`) does the same with every shader that the unit tests emit. [`.github/workflows/ci.yml`](./.github/workflows/ci.yml) runs the build, tests and compile gate on pushes to `main` and on pull requests that are ready for review (a draft pull request runs no gate); a pull request that changes only documents runs the build, the tests and the traceability check; a pull request whose range declares `Move: comments` or `Move: pure` and passes `scripts/move-purity.ts` skips the `consumer-types` job and the render and perf gates, and a `Move: comments` range also skips the compile gate, the test shader gate and the user journeys (`AGENTS.md`, Tests).

## Contributing

Development happens in this repository. Run the commands under Develop before opening a pull request. Changes to compiler output may require updating the corresponding example golden files.

## License

Apache License 2.0. See [`LICENSE`](./LICENSE) and [`NOTICE`](./NOTICE). The license grants no right to use the TypeShade name (section 6). Commits before the change to Apache 2.0 were released under the MIT License, and stay available under it.
