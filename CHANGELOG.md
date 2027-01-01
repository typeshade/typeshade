# Changelog

What changed in `typeshade`, one line for each change. The format follows
[Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and the project follows
[Semantic Versioning](https://semver.org/spec/v2.0.0.html). Before `1.0.0` the minor is the breaking
position: a breaking change ships only in a new `0.N.0`, and a `0.N.P` only fixes and adds.

- **Breaking changes** come first in each version, with the edit to make.
- **The full text** of each entry, with its cases, refusals and measurements, is in
  [`docs/changelog/`](https://github.com/typeshade/typeshade/tree/main/docs/changelog).
  Search it for the words of the line, or for its number or diagnostic code.
- **References:** "change 0230" is a proposal in
  [`changes/`](https://github.com/typeshade/typeshade/tree/main/changes), "#3391" is an issue or a
  pull request, and "§26" is a section of
  [`docs/use-typeshade-surface.md`](https://github.com/typeshade/typeshade/blob/main/docs/use-typeshade-surface.md).

How to write an entry is in [`docs/changelog/README.md`](https://github.com/typeshade/typeshade/blob/main/docs/changelog/README.md).
The history before TypeShade left the X-GIS monorepo is in
[`docs/HISTORY.md`](https://github.com/typeshade/typeshade/blob/main/docs/HISTORY.md).

## [Unreleased]

### Changed

#### Breaking: hosts and tools

- The command `tshc` is now `typeshade`, and the package `@typeshade/cli` installs it. Run `npm install -D typeshade @typeshade/cli`, replace `tshc sync` with `typeshade sync` in your scripts, and run `typeshade sync` once (change 0204).
- `createDevice()`, `configure()`, `device.load()`, `device.fuse()`, `device.sampler()` and `device.texture()` throw a `TypeError` for a key that they do not take, also where the key holds `undefined`. Correct the spelling, and take keys of your own off first.
- A dispatch or a draw into a render or compute pass of your own takes the encoder of that pass: `pipeline.draw(pass, bindings, geometry, { encoder })`. Without it, the call is refused outside `frame.pass` (change 0173).
- A `Buffer` or a texture of one GPU device given to a draw or an entry of another device is a `TypeError`. It drew nothing before. Make both with one `Device` (#1267).
- `render()` refuses a pair of a vertex and a fragment entry whose slot has two names or two interpolations. Give the slot one name and one interpolation on both sides (#2111, #2117).
- Binding numbers can rise in a program that reads some, not all, bindings of an imported file. Read the numbers from `reflect()`, not from your own constants (change 0210).
- A binding that only a condition without effect reads is no longer in the binding list of its entry. Do not pass it to `dispatch()` or `draw()` (#2923).
- Manifests have schema 5: build each one again. In `reflect()` and in the manifest, `interpolate` is a pair such as `["flat", "first"]`, not the string that you wrote (changes 0175 and 0209).
- `Geometry` is a type alias, not an interface. Replace `extends Geometry` with an intersection, `Geometry & { … }` (change 0185).
- A production build with the Vite plugin leaves unused parts out of a page. An entry that gets its device through `window`, or a `load` of your own that reads `manifest.gl`, gives a `TypeError`, and its text says which word to write in which file (changes 0220 and 0223).
- `typeshade explain --format json` writes version 2, and `--against` refuses a report of version 1. Write the old report again from the source before the edit (change 0230).

#### Breaking: values that change

- An expression of written numbers has the value that TypeScript gives, on every target: `floor(0.7 / 0.1)` is 6, where a function gave 7. To keep the old value, write `floor(f32(0.7 / 0.1))` (change 0216, §12).
- A `for` counter that starts at `1.0`, `f32(…)` or `f64(…)` counts in that type, not in `i32`. To index with it, start it at `1`, or write `xs[i32(j)]` (#1242, #2561).
- A function that you name like a value constructor takes the call: beside `function f32(…)`, `f32(2.)` calls your function. Rename it to reach the builtin (change 0206, §10).
- In a file with an `import` or an `export`, a type that you name like a builtin type is your type, not the builtin. Rename it to reach the builtin (change 0217, §28).

#### Breaking: programs that are refused now

- A file with no `import` or `export` may not redeclare a library type such as `f32` (`TS8023`). Take another name, or add `export {};` (change 0217, §28).
- An integer whose `u32` bits and TypeScript value can differ, such as `3000000000 | 0`, needs a conversion that says which one you mean (`TS8003`): write `u32(3000000000 | 0)` (change 0202).
- A quotient of integers with no written type is refused where TypeScript gives a fraction, as in `for (let q = (-7 | 0) / 2; …)` (`TS8003`). Write `f32(-7 | 0) / 2` (#2580, #2598).
- An `f64` does not go into an `f32`, an `i32` or a loop step with no word (`TS8003`). Write `y += f32(x)`, and `i += 1` for `i += f64(1)`.
- `mix` of two vectors of doubles takes no scalar as its second argument (`TS8036`). Write `vec2f64(x)`.
- A `const`, a variable or a parameter hides a function of its name, so `sin(x)` after `const sin = 2.;` is `TS8004`. Rename the variable, or call `Math.sin(x)` (#3321, §28).
- A kernel function may not write a struct or fixed-size array parameter, since the host never got the write (`TS8018`). Write into an `array<T>` parameter, or return a new value (#2814).
- A kernel function takes no 3D `Texture` for a 2D parameter, and no `texture_1d`, `texture_storage_2d_array` or `texture_storage_3d` parameter (`TS8099`). Bind a 2D texture (#3349, §65).
- A write to a `readonly` field of an interface or a type alias, and through a list assignment, is `TS8005`, as in TypeScript. Set the field where the value is made.
- A read or a write through a name is refused where a call can put another object in the place of that name (`TS8099`, `TS8074`). Read what you need before the call, or declare a local for the other object (§70).
- After a call that may clear an optional field, `w.d ?? r` is a copy. A write into it, a `for...of` over it and a right side of another type are refused (#3220).
- A field that is read while an object is built, before it has a value, is `TS8035`. It read as 0 before. Give the field its value first (change 0098, §26).
- After a call that can change a union, the test before the call no longer holds (`TS8003`). Test the union again after the call (§76).
- A derivative, a texture sample with an implicit level or a subgroup call under a choice that is not uniform is `TS8052` in more programs. Give the two function types different parameters, or make the choice with an `if` (#3306).
- `grad` refuses a value that passes through an `f64`, or that is made again from its bits (`SD0118`). It gave a zero derivative before (#3128).
- An option of `builtin<…>` or `location<…>` in a place that cannot hold it, or with a value that the compiler cannot read, is `TS8028` or `TS8010`. It was dropped with no word. Delete the option, or move it to an input or an output of the entry (§53).
- A type parameter with no constraint gives no members, and no arguments for a builtin. Write the constraint, `<Q extends A>` (`TS8003`, `TS8022`; §30).
- A type argument that does not fit the constraint of its type parameter is `TS8003` (#2434).
- Type arguments on a call of a function that declares none, `q<f32>(2.)`, are `TS8019`. Delete them (change 0206).
- A static field or a held function whose emitted name another function has is `TS8023`. Rename one of them (#2731).
- A member that its namespace does not export, or that its class or enum does not declare, is `TS8022` or `TS8004`. Export it (#2493, #2698).
- A name that one `case` clause declares is `TS8022` in another clause where an outer variable has the name. Give one of the two another name (#3305).
- With a workgroup array that an `override` sizes, `w.map(f)`, `new Array(w.length)` and `case w.length:` are refused, since the length is the value of the pipeline (#3089).
- A refusal inside a function that is written in the receiver of a chain, as in `ps.map((e) => { … }).length`, is no longer lost. Correct the code that it names (#2551).
- A name that is imported with `import type` is no value, so `x * N` is `TS8022`. Write `import { N }` (#1213).
- A fragment entry with two location inputs of one name is `TS8010`. Rename all but one (§53).
- `mat4x4<i32>(…)` is `TS8002`, since a matrix holds floats. Write `mat4x4<f32>(…)`.
- An enum member that reads an override or a binding of another file, under a member of that name, is `TS8022` (#3221).
- A few rarer forms that compiled before are refused too. The error says why, and the full text of the entry names each form.

#### Order, objects and references

- Two places where a call ran too early now keep the order that is written.
- The default of an absent argument runs after every argument, also in a call that passes an object (#3391).
- A call that only logs, or only calls a host function, keeps its place in an expression.
- A chain goes on with its object where a call of it puts another one there (#3528, §26).
- A name of the object that a call gives back is that object (#3498, #3499, #3500, §70).
- A `const` name of an object or of a function can stand in the head of a `for` (#3479).
- `==` and `!=` of two objects, two arrays or two matrices are refused as `===` and `!==` are.
- A pattern in a `const` is the reads it stands for, also at module scope (#3337).

#### Functions, closures and classes

- A constructor sets each of its parameter properties.
- A function value captures an object that holds a texture.
- A class with `super.m()` and a method `super_B_m` compiles (#2828).
- A mistake in the function that makes a callee is reported.
- A program compares two functions with `===`, `!==`, `==` and `!=`, as JavaScript does (change 0221).
- A `const` that gives a generic function another name is called as that function (#3339).
- A type alias of a type in parentheses is read.

#### Names and scopes

- A static field or an enum member no longer clashes with a value whose name joins to the same module name (#2870, §12, §26).
- A class member no longer clashes with a function whose name joins to the same function name (#2870, §26).
- A method reads your `self_`, not its object (#2685, #3247).
- A call of a class, an enum or a namespace says what the name is, also under a builtin function's name (§28).
- A `Math` call by a name that every JavaScript object has no longer stops the compiler.
- A declaration named like a member of every JavaScript object is read as any other.
- A bare call by a name that every JavaScript object has no longer stops the compiler.

#### Numbers and `f64`

- `type f32 = number` in a module is an alias of `number`, as `type N = number` is (change 0217, #1510).
- The emulated double costs fewer operations.
- The compiler computes an `f64` expression of written numbers.
- An expression of written numbers in the place of an `f64` is a double.
- The builder takes a double where it takes an `f32`.
- A constant of `Math` keeps the whole double through a `const`.

#### Entry points and attributes

- `texture_storage_3d<F, A>` is a type: a compute entry writes a 3D texture (change 0226, §33).

#### Kernel functions and the CPU tier

- A host call in the index of a store runs once in a kernel function.
- A kernel loop whose body calls a function that reads what the loop writes runs in order (#2752).
- The CPU run takes the implementation of each host symbol (change 0209).

#### Emitted WGSL and GLSL

- A function that calls itself in an expression body no longer overflows the stack of the compiler (#3529, #3537).
- The pass that inlines small functions simplifies a large function again only when what it knows of its callees changed (#2945).
- The compiler finds the functions that a call may run with less repeated work (#2945).
- The uniformity check walks each function twice, not once for each round (#2945).
- An imported shader file is parsed once, not twice (#2945).
- A loop whose copies would be large stays a loop in GLSL ES 3.00, and it counts down.
- `minify()` writes a short module constant at its uses (#3254).
- `inline()` folds the constants that it makes, and a WGSL emit with an IR plugin computes them in their declared type (#3254).
- An object that a constructor or a literal builds, and that only its fields are read from, is no struct value in the emitted shader (#3254).
- The pass that inlines small functions reads a function again only after a change, so a module of many small functions compiles faster (#2945).
- `reflect().requires` lists host functions too, and only what the module uses (change 0209).
- `extractBits` of a constant field calls no helper on GLSL ES 3.00 (#2638, §22).
- The GLSL writer leaves out an integer helper that no input needs (#2638, §22, §11).
- GLSL ES 3.00 reads a struct or array local that a call takes as a place by its name (change 0199, #2358).

#### Runtime and WebGL2

- The WebGL2 tier of `typeshade/runtime` makes a 3D `Texture` (change 0226, §69).
- `typeshade/runtime` throws a `TypeError` when a storage binding gets a `Texture` or a view of another dimension (change 0226, §69).
- A texture named `c`, `l` or `v` works in a storage texture dispatch on WebGL2.
- More code that a page on WebGPU does not run leaves its first load (change 0220, §69).
- A page that only draws loads no code of a `Buffer` (change 0220, §69).
- `typeshade/fuse` downloads the code for `f64` only when a fused group holds an `f64`.
- A page that opens a device and draws loads less code before its first frame (#2877).
- A page that imports only `createDevice` carries no fuse planner (change 0196).
- A page that opens only GPU tiers no longer loads the CPU tier with `createDevice` (#1259).
- A WebGPU page loads no GLSL of a face, and a build that mentions no `fuse` carries no fuse planner (change 0183).
- A texture format that a WebGL2 Device does not hold is refused with the formats that the CPU holds (change 0174).
- `createDevice` keeps the device-limit behaviour of `createRuntime` (change 0174).
- The refusal texts of `configure()` and of the option keys name the Device (change 0174).
- The limit refusal of a device that `createDevice()` opened names `createDevice({ programs })` and `createDevice({ limits })` (change 0174).

#### Editor

- The editor takes arithmetic on a type parameter whose constraint is numeric, as `compile()` does (#3215, §30, §32).
- A generic class imported under a vector name is read by the editor.
- The editor keeps an inferred result type in a file with an `import`.
- The hover of the word `constructor` in a class shows that constructor.
- The hover of a name bound to a `Math` member shows the line of the member.
- The hover, signature help and completion show one text for one name (change 0201).
- The file that go to definition opens is shorter and shows no diagnostic (change 0201).

#### Commands, builds and packages

- `typeshade explain` counts one arm of a branch, and shows the cost by branch (change 0230).
- `typeshade results` no longer says that no run reached an argument of a `select()` in a method (change 0229).
- A production build leaves the GLSL out of a page that only loads a program, and the WebGL2 tier loads it on demand (change 0223, §64 and §69).
- `typeshade results` says whether an edit kept each result (change 0229).
- `typeshade explain --against before.json` prints what an edit changed (change 0228).
- `typeshade explain` compiles a file one time less.
- `typeshade explain` counts the math calls and arithmetic of a shader (change 0227).
- A production build with the Vite plugin gives a page only the device features that its files can use (change 0220, §69).
- `@typeshade/mcp` 0.3.0 is released from this repository (change 0212).
- A shader module reads an object of a plain TypeScript file as a whole (#2638, §68).
- A build takes a module with a host symbol, and the runtime refuses it at load (change 0209).
- A module that lists an `externVar` or an `externFn` declaration in `externs` spells it for each target (change 0209).
- A refusal of two types names a conversion that compiles.
- The declarations of `typeshade` load the lib `esnext.disposable` (change 0198).
- The named input types that an option reaches accept `undefined` too (change 0182).
- Every optional member of an exported input `*Options` type accepts `undefined` (change 0182).
- A consumer with `lib: ["ESNext"]` and `types: []` meets no DOM name in the Node entries, and a gate holds the options of a consumer (change 0182, #2199).

### Removed

- `isUseTypeshadeDirective`. Compare a span with the result of `findUseTypeshadeDirective(text)` (change 0198).
- `createRuntime()`, `runtime()`, `Runtime`, `RuntimeOptions` and `createDevice({ runtime })`. Open one `await createDevice()` and call `load`, `texture`, `sampler`, `frame` and `submit` on it: `rt.device` is `device.native`, and `rt.destroy()` is `await device.dispose()`. `configure({ runtime })` takes `{ device: device.native }` or `null` (change 0174).
- `vec64Tag` of the ambient library. No program could use it.

### Added

#### Functions, closures and classes

- `@pure declare function` marks a host function that writes nothing and gives one value for equal arguments, so the compiler may share and drop its calls (change 0218, §79).
- A parameter takes a destructuring pattern (#3254, §14).
- Function values: fewer parameters, typed consts, field assignment, dropped results and captured parameters (change 0162).
- Function values: loop tests, optional arguments and setters (change 0162).
- Function values: shared objects and counted loops (change 0162).

#### Numbers and `f64`

- An `f64` takes the operations of an `f32` (§39).
- A `for` counter with no written type stands where a float is wanted (change 0207).
- A module constant or a module variable whose initializer holds a call outside the domain of its builtin, a float division or remainder by a constant zero, or an operation past the range of f32 compiles (change 0169).

#### Entry points and attributes

- `atomic<vec2u>`: the WebGL2 pass program (change 0194).
- `atomic<vec2u>`: the WebGPU fallback form (change 0194).
- `atomic<vec2u>`, `atomicStoreMax` and `atomicStoreMin`, native form (change 0194).
- A shader file declares a global that the host's shader text supplies (change 0209, §79).
- A shader file declares a function that the host's shader text supplies (change 0209, §79).
- `module({ externs })` takes a host function (change 0209).
- A constant names the length of an array where its type is written (change 0215, #2626).
- `TS8082`: a warning for a top-level `let` that only a host function writes (#453).
- `TS8083`: a warning at a read that a call may have cleared (change 0222, #3153, #3238).
- `TS8082`: the reads it follows and the name it suggests (change 0203, #2507, #3100).
- `compile()` takes the format of each sampled texture and the state of each sampler, and `reflect()` reports them (change 0181, #2214).
- An options object written as a named type is read as the options (change 0171, #2015).

#### Emitted WGSL and GLSL

- `reflect()` lists the layout of every struct, and each field has a shape (change 0175, #2160, #2162).
- `reflect()` and the manifest give each varying's interpolation and GLSL name and each vertex attribute's GLSL name (change 0175, #2158).
- `reflect()` lists the texture-sampler pairs of each entry, and a sampler has no GLSL name (change 0175, #2159).
- `compile()` gives a module with no stage entry its GLSL as one embeddable text (change 0176, #2161).

#### Runtime and WebGL2

- The WebGL2 tier runs a kernel function that computes with doubles.
- A texture fills its mip levels (change 0177).
- A `TextureView` is a pass target and a binding (change 0177).
- `device.textureCompression` and compressed textures on the host (change 0186).
- A texture takes a mip level count, a sampler takes mip options, and a texture gives a view of its levels (change 0177).
- A draw takes its counts from a `Buffer<u32>` (change 0185).
- A CPU texture has mip levels in kernels and the oracle (change 0177).
- A draw on the WebGL2 tier can start at a base vertex (change 0188).
- A host starts a direct draw at a first vertex, a first index, a base vertex and a first instance (change 0188).
- A host writes bytes into a texture (change 0050).
- A draw on the WebGL2 tier can start at a first instance (change 0188).
- `createDevice({ device })` takes a WebGL2 context (change 0174).
- A `Device` records frames, passes and draws (change 0174).

#### Editor

- `DocumentSync` and `SyncHost` in `typeshade/language-service` keep the language service in step with the documents of a host (change 0212).

#### Commands, builds and packages

- `typeshade explain --driver fxc` takes `--browser`, prints the log of a refused shader and counts `@vertex` entries (change 0232, #3548).
- `--host` gives the body of a host function to `typeshade results` and `typeshade explain --driver fxc` (change 0231).
- The MCP server has a tool `explain`: a coding agent asks what a shader costs (change 0225).
- `typeshade explain --driver fxc`: what FXC makes of a shader (change 0224).
- `typeshade explain`: the texture reads of one run (change 0211, #2638).
- `typeshade explain`: the characters of each function (change 0211, #2638).
- `typeshade explain`: the loops and the calls of a shader, by their lines (change 0211, #2638).
- `typeshade init` tells a coding agent how to check and repair a project (change 0205).
- A shader module imports the value of a constant from a plain TypeScript file (change 0208, #2638).
- `typeshade/wasm`: `compile()` in a browser (change 0198).
- `@typeshade/prettier-plugin`: Prettier formats a `"use typeshade"` file (change 0197).
- `group<G, T>`: a `declare` binding in a bind group of the author's choice (change 0190, #2358).
- The CPU-tier form of a generated module is a second module in a build (change 0195).
- `tiers` of the Vite plugin: a build that opens only GPU tiers leaves out the CPU tier (change 0195).
- A production build writes WGSL and GLSL with no comment and only the whitespace that separates tokens (change 0187).

### Fixed

#### Order, objects and references

- `<T>x` is `x as T` in every pass. `const q = <P>g;` made a copy of the object that `g` names, so `q` kept the old fields after a write, and a new object under `<P>` was refused as one that may have a name. `<P>g` is now refused where `g as P` is.
- `??=` on a local that a function in the body captures writes that local (#3370).
- A name keeps its object where a field initializer, a destructured getter or a static method puts another one in the variable (#3453).
- An element, a component or a list is read from before the index or the start value that replaces it (#3443, #3444, #3445).
- A name behind a function in a field, or behind an abstract method, that gives back `this` follows rule 5 of §70 (#3480).
- A name for a field of a method call that gives back `this` keeps the call (#3447).
- A name for an object that a call or a `?:` gives back is `TS8099` also where the value is computed first (#3434).
- An argument of a call of a held function stands once in the shader, before the choice (#3306).
- `g === flip()` reads `g` before the call where `flip()` returns an optional.
- A write to a caller's object is no longer lost with no diagnostic in more forms (change 0142, #2814).
- A loop condition may hold a call that writes anywhere (#2814).
- A read left of a call that holds a barrier runs before the barrier (#2814).
- A name of an element stays usable after a call that writes only fields (#2814).
- A new object may stand in the test of a loop, in its update and in an arrow function with no braces (#2814).
- An object that a function only gives back is passed on as itself (#2814).
- An object and a part of it may stand in one call where the function reads only the rest (#2814).
- A method of an object literal may hand a local object to a function that writes it (#2814).
- A call that gives an optional value, in an index of a receiver, runs once (#2896).
- A call that can `discard` runs where it is written, and is not dropped (#2953).
- A read stays before the call that writes what it reads (#2627).
- A method of an object literal writes the caller's object (#2902).
- A list assignment that is the body of an arrow function runs its right-hand side once (#2747).
- The expression that gives the function of a call runs once (#3044, #3096).
- A function writes into the object that it is given, and not into its replacement (#3053).
- A function that writes a parameter with a default object or list emits valid WGSL and GLSL for a call that leaves it out (#2655, #2836).
- `{ ...base, c: { … } }` is a new object where it writes each object field of `base` again.
- A spread shares the object fields that its type gets by `extends`, and says so.
- The fields of an object literal run in the written order (#2936).
- A lowering that only asks for a type leaves no statement behind (#2896).
- The update of a `for` runs its calls in order, and only those that TypeScript runs (#2999, #2961).
- What stands after `?.` does not run when the receiver is absent (#2934).
- A call in an argument of a held function value runs once (#2932).
- A call behind `??`, `?.`, `?:`, `&&` or `||` runs at its place in the expression (#2746).
- A call that writes a module variable runs after an earlier call that reads it, also where a parameter hides the variable (#2625).
- An object argument is a reference that a later argument of the call may write (#2544).
- A field read of a constructed value stays ahead of a call that writes its source (#2627).
- A loop whose counter a call changes keeps its trips (#2692).
- An object that a call gives back is the object itself where a later argument writes it (#3196).
- A name for a module array that a call gives back no longer keeps the old value (#3090).
- A write through a `const` that a function of a namespace or a local function gives is not lost (#2524).
- A local that a call takes as a place is one variable.
- A conditional with a costly arm and a function value run where the program evaluates them (#2960, #2994, #3041, #3016).
- A call whose value is dropped still runs (#2855, #2973).
- A name keeps its object where a called function puts another one in the variable (#3160, #3262).
- A vector, a matrix or a list that an index or a callback replaces is read from before (#3369, #2918).
- A list that is replaced in the statement that reads it stays the list from before (#2733, #3164, #3166, #3008).
- An array pattern with an empty place compiles in a file that reads a field with `??`.
- The arguments of a call run once, in order, and before its defaults (#2866, #3052, #2796, #2928).

#### Functions, closures and classes

- A method of an object literal calls the function that its outer function takes (#2905, #2556).
- A function that may be absent is called by its name after a test.
- A name of a generic function in a namespace is read as a value.
- An argument that a call leaves out takes the default of the method that runs (#3388).
- An exported alias of a class or an object type is usable from a host (#3439).
- Each instance of a generic class has a struct name of its own.
- `B.m` names the nearest static member of the class chain, whatever its kind.
- A function value of another type no longer reaches the shader where a function type is wanted.
- Function types that differ in string or `Record` keys, or in a nested function type, stay apart, and `null` and `undefined` do where two functions meet.
- A private member called on a parameter compiles that can hold a class below (#3249).
- Four forms of a mixin or of an incomplete object that gave a wrong value are refused (change 0098, #3237, §29).
- `super` in a class over a mixin reaches the mixin (#3239, §29).
- A constant at the top of a file or a namespace holds a function, as a constant inside a function does (change 0214).
- The own name of a function expression never reads the function of the file (#3147).
- A local function that calls itself compiles under `satisfies`, `as`, `!` and parentheses, and with a type on the const (#3173).
- A default value reads the module variable that a parameter of the caller hides (#2586).
- A local that gets its value later compiles in a function that calls itself, and across a barrier on WebGL2.
- A generic function or class takes a matrix of `f32` and one of `f64` in one file.
- A base constructor calls the override of the derived class (#3101).
- The check of an override that runs before its field has a value reads the program in the order that it runs (#3191).
- The field initializers of a mixin run in JavaScript's order (#3222).
- An override that a base constructor calls reads an optional field and a field that nothing sets (change 0098).
- The effect of a receiver that hoists a value happens once (#2551).
- A function takes two cells of one type (#2970).
- A list assignment writes the variable that a function holds (#2913).
- A local function that calls itself, or that a copy reaches, keeps its captures (#2432, #2433).
- A function that takes a function may have a default or an optional parameter (#2606).
- A default of a local function that reads a local is refused also where the module declares the name (#2644).
- A generic method compiles once for each set of type arguments (#2410, #2411).
- An inherited body is refused when, and only when, a program reaches it (#2408, #2409, #2566).
- A value keeps its class between two base types (#2581, #2684).
- A constructor that calls `super` writes only the fields of its own struct (#3099).
- A function in a field initializer of a class with no constructor is compiled (#2563).
- A method of an object literal reads what TypeScript reads (#2437, #2439, #2441, #2554, #2555).
- A function that ends in a loop that never exits needs no `return` after it (#2124).
- A field that a derived type declares again without `readonly` is writable.
- A recursive function takes an array on WebGL2 (#2940).
- The default of a local function that reads a local is checked against its parameter's type (#2115, #2124).
- A default of a local function that reads a name nothing declares is refused where it is written (#2115).
- A function that reaches the end of its body with no `return` is refused by the front end.
- The default of a parameter of a local function is filled in at the call.

#### Names and scopes

- A name that the body of a `while` declares ends with the body. `while (c < 1) { let k = 9.; … }` changed a `k` outside the loop, and two loops with a `const k` were refused. The block of a `for` can declare the name of its counter too (#2867, #3502, #3368).
- A name of yours that equals a struct the compiler adds no longer gives a shader with two declarations (#3377, §39, §51).
- With `console: 'gpu'`, your names no longer meet the names of the recording (#3377).
- A name that the compiler makes gives way to a name that you wrote, in more places (#3226, #3525, #2701, #3108).
- A parameter no longer hides a module variable or a binding from code that moves into its function (#2631, #2689, §62).
- A local named `_ret` no longer adds a wrapper to a fragment entry.
- A struct argument is passed by pointer whatever you name your local (#3384).
- A lane of a vector has one name inside the compiler, so each spelling of it means the same lane (#3412).
- The record of a run-time check takes no name of yours (#3383).
- A function that the compiler adds no longer takes a name of yours (#3186).
- A recursion keeps the author's names apart from its own (#2967, #3040).
- A function of a block hides the variable of its name around the block.
- A copy of a function is found by the function and its types, not by a joined name (#3004, #3081).
- Two declarations that flattened to one emitted name are two names.
- A name of the author no longer meets the name of an argument or a local that the compiler makes for a callback or an array method (#3145, #3332).
- A small local array no longer hides a module name such as `xs_0` (#3225).
- An override may be named `x`, `a` or like the parameter of an entry point on WebGL2 (#3192).
- A name inside a top-level `const` of a library is no name of the file (#3171).
- A parameter named like a module object is not taken for that object on GLSL ES 3.00 (#2628).
- A name of the file that is also a name of the cells stays apart (#2914).
- A local function gets an emitted name that nothing else has (#2422, #2792).
- A method no longer shares its emitted name with a class, a constant or a variable (#2645).
- A variable that holds a function hides the function of the file with its name where it is handed over.
- A class or a function of a namespace is not read as a module value of its emitted name.
- A name that a `case` clause declares without braces ends with its `switch` (#3305).
- An override named like a name of the WebGL2 compute emulation runs on WebGL2 (#2226).
- Two declarations of different kinds no longer share one emitted name (#2577).
- A static member is read from the class that declares it (#2698, #2806).
- A constant of a nested namespace and a function of a namespace held as a value are read (#2578).
- A name inside a namespace reads the declaration that TypeScript reads (#2493).
- A class of a file keeps its name beside a generic class that ends in it (#1228).
- A parameter of the tail of a kernel no longer takes the name of an authored name (#2228).
- A kernel local no longer takes a name the kernel lowering adds (#2139).
- A helper that the compiler adds is not hidden by an author name (#2141).
- A return-into pointer no longer takes an authored name (#2148).
- An optimizer temporary no longer takes an authored name (#2140).
- A module name `_dispatch` no longer makes a host kernel write nothing on WebGL2 (#2138).
- A name of the integer and bit helpers is not hidden by an author name (#2134).
- Unrolled copies of the loop locals `t` and `_t` no longer share one name (#2149).
- An entry parameter named like a name the GLSL writer declares takes a fresh GLSL spelling in `main()` (#2132).
- A host kernel with a local named `typeshade_frag_pos` keeps the WebGL2 tier (#2133).
- A local named like a name the GLSL writer declares takes a fresh GLSL spelling (#2129).
- An entry struct field named like a GLSL built-in function takes a fresh GLSL spelling (#2128).
- An entry parameter named like a name the GLSL writer declares takes a fresh GLSL spelling (#2121).
- A GLSL input and an output of one name in one stage are given two names (#2103).
- An entry parameter named like a struct of the module is respelled, so its entry can build the struct (#2053).
- A kernel parameter or a module name that hides a GLSL built-in function is respelled, so the call of the builtin stays valid (#2052).
- A GLSL fragment output no longer clashes with a fragment input of its name (#2093).
- GLSL no longer gets a name that WebGL reserves (#2094).
- A GLSL entry input, output or field named like a module name is respelled (#2025).
- A loop variable or a destructured name that shadows a module constant is read as itself.
- A conditional between two objects compiles beside a local named `_sel0`.
- A temporary of `if-convert` no longer hides a module variable of its name.

#### Unions, optionals and enums

- A key keeps its name in a wider set of keys. An override that gives back or takes another set (`g(): 'b'` over `g(): 'a' | 'b'`), and a spread into an interface with more keys, read the id of a key in the wrong set and compared it with another key (#3582). An override whose parameter takes fewer keys is refused where the ids differ.
- `r += 1.` is taken in the branch of `typeof r === 'number'` (§76).
- A name of a union or an optional of values holds a value of its own (#3124, §70, §76).
- `a.e?.r === undefined` is true where `a.e` is there and `r` is `undefined` (§76).
- A `switch` on a union that a call, an element or `this` gives is no longer dropped (#2996, #2930, §76).
- A test of a discriminant with several keys reads the key (§76).
- A test of a discriminant that is not a plain key is no longer false without a word (§76).
- A subclass that declares a key field with fewer keys holds the key it writes (§76).
- A class field of a union type with `undefined` and no initializer starts as `undefined` (§76).
- A test of a union no longer holds past a write that a call, an accessor or a second name makes (§76).
- A key type or a function value in a union is read as JavaScript reads it (§75, §76).
- A union of 32 or more members narrows to the member that the test names. It could read another member, with no diagnostic (§76).
- A union named in a union gives its members, and a value of a union goes into a union that holds them (§76).
- An object literal is the member of a union whose key it holds, so `{ kind: "b", v: 1. }` works where each member has a `kind` and a `v` (§76).
- A struct that holds itself through a union is refused.
- Two types with similar names no longer share one generated struct.
- `f(x)?.a.b ?? d` gives `d` where `f(x)` is absent (#2814).
- An optional that a call sets to `undefined` after a test or an assignment is passed as absent (#3054).
- A type alias that names itself in a union is refused, not a crash (#2780).
- A `?:` that chooses a struct, an array or an optional value works in the init and the update of a `for` (#3144, #3165).
- An enum member that names an earlier member reads that member (#3207).
- `??` on a scalar field reads the state of the field (#3190).
- A cleared optional reads as absent in each place that asks whether it is there (#3238, #3153).
- `??` on a field that a call may have cleared reads the state of the field (#3220).

#### Numbers and `f64`

- A constant integer vector that a float expression gives is read from a `let` where WGSL refuses it as a divisor or a shift amount (#3241).
- A power whose exponent is a float vector made from an integer vector keeps the sign of a negative base (#3429).
- `x ** 8.0` with a negative `x` has its ECMAScript value on the GPU (#3120).
- `u32()` and `i32()` of a copy or a destructured name of a compiler-chosen `f32` wrap as TypeScript does (change 0134, #1510).
- `i32()` and `u32()` of a constant `f32()` read the `f32` value, and constants are ordered as they run (#2599, #2600).
- A quotient of written integers over a constant 0 is 0 in an integer position (#2601).
- A declared `f32` keeps its value on WebGPU where its literal moves into a use (#2711).
- A constant `f32` folds to its run-time value (#2599).
- An operation over an `override` no longer fails the WebGPU pipeline (#2715).
- A module constant over a signed bit builtin holds the signed value (#2705).
- A constant zero divisor reached through a bit builtin compiles on the target (#1279).
- A whole quotient or root of `f64` values is whole on the GPU.
- `sin`, `cos` and `tan` of a large `f64` keep their digits (#2714).
- A uniform vector or matrix of doubles, and a list of double vectors, compile on WebGL2 (change 0178).
- A stage that reads only a host-owned uniform of doubles compiles beside a module-owned one (#3106).
- A matrix of doubles in a storage buffer or in workgroup memory works in a compute entry on WebGL2.
- An infinite `f64` stays an infinity on its way to the GPU.
- A module variable or constant of a computed `f64` compiles.
- A number from 2^31 to 2^32 beside an `f64` has one reading (change 0202).
- An expression of written numbers past the range of an `f64` is computed by the shader.
- A low word that comes from memory survives a fast-math driver in more places.
- A matrix constructor reads its type argument.
- An `f64` result past the largest `f32` is an infinity on the `'float'` flavour, where it was NaN (#2678, #1187).
- An `f64` operation with a large operand gives its value on the GPU, where it gave NaN (#2678).
- A class field takes its size from a length that is computed from constants (#2626).
- A write at an index out of range keeps a vector, a matrix or a fixed-size array whole on the CPU (#2468).
- `v *= m` with a vector and a square matrix compiles (#2673).
- A named integer constant and an enum member take the `u32` of the operand beside them (#2669).
- `Math.fround(x)` is `f32(x)`.
- A module `const` with a declared integer array type takes an untyped module list constant.
- `b += -1` on an integer takes the literal as the integer.
- `mod` of a constant and a divisor of 0 (`mod(2., 0.)`) compiles on WebGPU, which refused the shader.
- A module variable with a declared integer array type takes an untyped module list constant.
- `a op= literal` refuses a literal outside the target's range in the front end, in both halves.
- The zero of a `bool` vector field of a class is `false`.
- `|` and `&` on two bools or two masks give a bool on the CPU and valid GLSL. The CPU gave 0 or 1, so `!(p | q)` was wrong, and WebGL2 refused the shader.
- `|` and `&` on two bools or two masks compile on WebGL2 in a module constant, a static field and a module variable too. `const K: bool = F | T;` gave a shader that WebGL2 refused (#3585).

#### Derivatives and uniformity

- A helper that samples in a branch is called by the name it is declared under (#3377).
- `grad` compares what the result of an adjoint of `opts.custom` depends on with the bindings that change before it runs (#3184).
- A call of a `@pure` host function no longer stops the move of a derivative that reads an `extern<T>` (#3360).
- A derivative, an implicit-LOD sample or a subgroup call in a case that a union tag or a held function chooses is in uniform control flow, or is `TS8052`, where the compiler can read the choice (#3306, #3065, #3056).
- A `return` under an unknown value no longer hides a later `return` under a non-uniform one (#3307).
- A texture that `fwidth` of a sampled value needs early is read once (#3009).
- The uniformity analysis follows an object that a call writes, and a derivative that a helper returns (#2584).
- A value that the derivative rewrite computes early is not computed again (#2334).
- The derivative rewrite writes no variable of the author (#2569).
- `grad` gives no wrong derivative through a struct that a helper returns or takes, or through a place that a helper writes (#3123, #3128).
- `grad` in reverse mode takes a test that writes (#3201).
- The adjoint of `opts.custom` may have the name of a builtin (#3209).
- A parameter that its function assigns is followed to the argument of the call (#3303).
- `textureSample`, `textureSampleLevel`, `textureSampleBias` and `textureSampleGrad` refuse a value that is no sampler where the sampler stands, in both halves.
- A forward-mode derivative keeps the qualifiers of the parameters that it copies.

#### Entry points and attributes

- A `@compute` entry with a written result type is refused (#1297).
- A module variable that starts from a moved constant has its value in a text with no entry (#2788).
- A ternary over a texture, a sampler or a runtime-sized array is refused (#2115).
- `@workgroup_size` names a constant or an override as the WGSL declares it (#2820).
- A fragment entry that returns a bool, a vector of bools, a matrix or a list is `TS8003`. The shader was invalid, with no diagnostic.
- `select` over a texture, a sampler or a runtime-sized array is refused.
- A built-in or a location that one entry uses twice is refused, in both halves.
- An attribute type behind a type alias is read as its target (#2083).
- An integer input of a fragment entry gets `@interpolate(flat)` also in a module with no struct between its stages. WebGPU refused the shader.

#### Kernel functions and the CPU tier

- A call of a function that loads an atomic reads it each time (#3063).
- `some`, `every`, `findIndex` and `findLastIndex` on a kernel function's array stop at the element that decides where the callback writes (#3404).
- An array method of a kernel function sees every effect of its function (#3411, #3425, §65).
- A kernel store after the loops runs its index once where the index writes a variable of the module (#3406).
- The CPU engines run the index of a compound assignment once (#3058).
- An array method of a kernel function runs where its statement calls it (#3048, #2917, #2797).
- A reduction into a module variable or a storage binding starts from its value in `compile().eval` and in the debugger (#3356).
- A function handed to a method of a kernel function's array reads the module variable, not a parameter of the same name (#3331).
- A kernel loop holds the element it works on in a local, on WebGPU (#1128).
- The CPU oracle's `dispatch` keeps a write two levels inside an object that another invocation replaced (#3059).
- A kernel loop holds an element with doubles in a local too (#1128).
- The CPU oracle's `dispatch` keeps what a method writes to memory (#2579).
- A store into an array that a function makes keeps its value where it moves its own index.
- A kernel function and `createComputeRunner` compute an `f64` on the GPU as on the CPU.
- A function that a kernel function hands to an array method can assign its own parameters (#3303).
- `fma` on the CPU rounds as the precision of the run says.
- A function that grows an array sees a counter that an arrow function writes (#2931).
- A dispatch on the CPU reads each function of a kernel once before it runs.
- A closure of a kernel function reads a `Map` or a `Set` (#2665).
- A named function handed to an array method of a kernel function runs (#2727).
- An array method on a captured array in a closure of a kernel function runs on every tier (#2664).
- A closure of a kernel function that reads an array parameter runs on WebGPU and WebGL2 (#1244).
- A variable, a constant, an enum member or an override named like a member of `Object.prototype` keeps its value on the CPU tier (#2719).
- A write past the end of a run-time-sized array, or through an element that is not there, is dropped on the CPU (#2484).
- A read at an index out of range gives a value of its type on the CPU (change 0042, #2485).
- A kernel loop that multiplies by a matrix no longer folds it component by component (#2673).
- `program.compute()` on the CPU tier takes each constant that it is given (#2824).
- A field named `__proto__` holds its value on the CPU tier (#2803).
- `compileModule(m).dispatch` reads and writes a bound CPU texture.
- `compileModule(m).dispatch` gives each invocation its own copy of a private variable.
- `lowerComputeToFragment` refuses a compound write of the output.
- `lowerModule` refuses a `matchExpr` in a compound `for` update, and its slot avoids the declared names.

#### Emitted WGSL and GLSL

- A log is an effect for each pass of the optimizer.
- `obfuscate()` and `minify({ numbers: 'f32' })` keep the value of a WGSL constant expression (#3281).
- `inline({ maxGrowth })` caps every helper that it flattens (#3254).
- An emulated builtin of WebGL2 runs its argument once (#3080).
- A loop over the vectors of a read-only storage object emits valid WGSL (#2814).
- A module constant that GLSL ES 3.00 spells with a helper compiles on WebGL2 (#2706).
- A producer loop with a local of its own is expanded in a fused helper (#2218).
- A copy of a read-only storage array reads its data texture on GLSL ES 3.00 (#2483).
- `inline()` keeps a helper whose module variable a caller hides (#2585).
- `inline()` lifts a helper that only reads its class, struct or array parameter on WGSL again (#2382).
- `inline()` settles the constant expressions that it makes (#2517).
- The emit drops an `if` that dead code elimination emptied (#2923).
- The optimizer keeps a write that a called function makes (#2886).
- Nested vector constructors and nested reference arguments no longer take exponential time to compile (#1266, #2874).
- Each float data texture of a storage binding is `highp` in GLSL ES 3.00.
- A pointer parameter keeps its address space in the WGSL.
- A long sum compiles in a time that grows with its length (#2856).
- `mangle()` and `obfuscate()` keep each name of a module apart (#2819, #2546).
- A chain of property reads or method calls no longer takes exponential time to compile (#2551).
- `inline()` keeps a helper's own names apart from its temporaries (#2381).
- A bare array uniform on GLSL ES 3.00 is wrapped in a std140 block (#2358).
- No whole struct or array copy from LICM or the small-function inliner (#2358).
- The GLSL vertex text of a module with no vertex entry no longer holds the helpers of the fragment stage.
- The GLSL backend no longer copies a whole uniform or storage array into a local before a loop that only indexes it (#2215).
- Two `uniform<P>` bindings of one struct compile for WebGL2, and `reflect()` names the GLSL block of each uniform binding (change 0178, #2198).
- `uniform<array<array<f32, 2>, 4>>`, whose inner elements are closer than 16 bytes, is refused, as in a struct (§51). Core WGSL has no such layout.
- `obfuscate()` and `mangle()` keep the names of structs (#3097).
- A module constant of matrix type with a run-time value is computed in each function that reads it (#2026).
- A `let` or a `var` that inlining or unrolling renames keeps its source span.
- A copy of a whole value that holds an atomic (`a[1] = a[2]`, `workgroupUniformLoad(w)`) is `TS8099`. The WGSL was invalid, with no diagnostic.

#### Runtime and WebGL2

- `fuse()` loads its executor again after a load that failed.
- A draw on WebGL2 reads a storage array whose struct holds a `u32` beside floats, or doubles (#1269).
- Two draws that read one indirect record show the same copy on all three tiers (change 0185).
- A pipeline of the CPU tier takes the value of an override that WGSL respells (#2804).
- A draw into a WebGL2 context that the host made with antialiasing on appears (#2717).
- WebGL2 gives no stale or black result past `MAX_TEXTURE_SIZE` or after a restored context (#2718).
- The length of a workgroup array that an `override` sizes is the value of the pipeline (#3089).
- A WebGL2 draw reads every resident `Buffer` as the host held it when `draw()` recorded (change 0185).
- A vertex shader that reads `instance_index` has a WebGL2 program again (change 0188).
- A WebGL2 kernel program is compiled once for each context (change 0174).
- The host module of a `@fragment` entry holds its GLSL record once.
- Seven lifetime defects of the program runtime.
- A storage buffer bound twice with two sizes in one draw keeps both data textures on WebGL2.
- A buffer read after `destroyBuffer` rejects on WebGL2 and on the CPU RHI.
- The WebGL2 RHI rejects a texture read whose bytes per texel are not the bytes of the format.
- The WebGL2 and CPU RHIs refuse a colour clear value that has not four numbers.
- A buffer copy past the source or past the destination on WebGL2 is refused and reported in the scope.
- A write past the end of a buffer on WebGL2 is a `TypeError` that the validation scope reports.
- The WebGL2 RHI reads the 8-bit, 16-bit and half-float vertex formats as what they are.
- The WebGL2 RHI binds the first `size` bytes of a storage buffer.
- The WebGL2 RHI refuses a depth bias clamp on a context without `EXT_polygon_offset_clamp`.
- The WebGL2 RHI refuses a render pipeline whose targets blend or mask apart.
- The WebGL2 RHI refuses a render pipeline with `multisample.count` other than 1.
- The WebGL2 RHI refuses a render pipeline with an unknown topology, blend factor or blend operation.
- A WebGL2 buffer copy into an index buffer marks the first-vertex-last list stale.

#### Editor

- Accepting an attribute completion after `@` writes one `@`.
- Completions no longer throw in a `switch` over a union of literals or an enum, in an `import` that is not finished, or in a word at the end of a file.
- A debugger pause shows each local under its source name, as the binding in scope at the statement (#2223).
- The hover and signature help of `max(v, 0.5)` show the scalar parameter.
- A declaration written by hand quotes only the specification's overload that matches its parameter types (change 0201).
- The parameter texts of 25 more forms name the parameter of the specification (change 0201).
- The hover text of `atomicStoreMax` and `atomicStoreMin` states where they run (change 0194).
- A watch of the debugger reads a matrix of doubles, and calls a helper that returns a vector of doubles.
- The editor's hover of an `f64` parameter that its function writes no longer throws.
- The editor's semantic tokens give each called name one type.
- `typeshade check` and the editor take a uniform, or a read-only storage buffer, whose class has a `private`, a `protected` or a `#x` member, where a function takes that class. It was `TS2345` (#3564, §49).
- A held function in a list of values that are not functions (`const xs: array<f32, 2> = [g, 2.]`) is `TS8003`. It stopped `compile()` and the editor with an exception.
- The editor takes an array length that is computed from constants (#2617).
- `uniform<T>({ … })` and `storage<T>({ … })` refuse an option other than `group` and `binding`, and one that is given twice. `{ bindng: 3 }` compiled, and the binding took another slot (`TS8028`, §1).
- Rename of a destructured or a shorthand name keeps the program (change 0201).
- The hover of a type alias is the written alias on one line.
- The hover of a namespace's constant shows the name the author wrote (#1221).
- A name that one scope declares twice is refused where `compile()` took it and used one of the two: `const N` beside `function N`, a class or an import `N`, two arrow functions, two type aliases (`TS8023`), and two static fields (`TS8035`).
- A static member read on a value is one mistake in the editor (#1328).
- Signature help of a refused call lists only declared forms.
- A binding call shows `i32` for the group and the binding, and the type arguments of a library generic show TypeShade's form (change 0201).
- The editor shows the compiler's types at a call of a generic function (change 0201).
- The editor reports a binding that two modules declare, and a relative file name reads its imports.
- The editor takes a list of vector operations passed to an optional array parameter (#2123).
- A function whose last path is `discard` is taken by the editor, and the emit returns after it.
- A wrong option of `location<…>` reads as one sentence in the editor.
- The editor takes an array literal argument that holds an operation on a vector.
- The hover and signature help of a call give the types the compiler gives (change 0201).
- The declaration of `textureDimensions` for a `texture_depth_multisampled_2d` takes no `level`.
- The editor and the surface document give `random` and `fract` the range [0, 1] (§55).
- The editor follows `compile()` in six places that the audit of the outer directories found.

#### Commands, builds and packages

- `typeshade explain --driver fxc` no longer adds a failed sign-in to Windows (#3548).
- A `compile()` that an internal failure of the TypeScript wasm build stopped runs once more (#3224).
- `typeshade check` no longer warns about a file that is right (#3254).
- Five refusals of a write to an object parameter say what to write, and each program they ask for compiles (#2814).
- A refusal names an edit only where the edited program keeps TypeScript's value, for more forms (#2503, #2504, #2603, #2815).
- The refusal of a recursion that writes names what the author wrote (#2435).
- A host view is not written through a symbolic link at its path (§64).
- `tshc` matches a `.gitignore` pattern in bounded time, and reads a bracket as Git reads it (#1001).
- The first line of a generated file stays one line for any file name (§64).
- A program refused for its vertex results shows the error in its own document (#1212).
- An error of an imported declaration has one place in every reader (#1227).
- A refused integer tree of an imported file stands in that file, with that file's sentence (#1314).
- A function with no body is reported once (#1210).
- A Node build script that imports `compile()` and `reflect()` from their source files type-checks with no DOM lib (#2199).
- `||=` and `&&=` on a read-only target give the sentence of `=`.
- A return sentence names a local function and a namespace function as the author wrote them.
- The sentence of an unknown attribute lists `@workgroup_size`.
- A bare `return` in a method names the method as the author wrote it.
- A refused `blend_src` or `interpolate` value gives one diagnostic, and says why (#2061).

### Security

- `@typeshade/mcp` depends on `@modelcontextprotocol/server` 2.3.0 and `zod` 4.6.6, both pinned exactly, since `bun audit` reported advisories for the old versions.

## [0.1.0] - 2026-12-06

The first official release. It also carries the entries recorded on 2026-09-29 under a test build
of the same number, which was never published to npm. Nothing was released before it, so this is a
summary by topic. [The full text](https://github.com/typeshade/typeshade/blob/main/docs/changelog/0.1.0.md)
has its 648 entries, each with its cases and measurements.

### Added

#### Language

- `"use typeshade"` makes a TypeScript file a shader, and `compile()` gives its WGSL and GLSL ES 3.00.
- Entry points are functions with `@vertex`, `@fragment` or `@compute([8, 8])`. The compiler gives a location to each input and output that states none, and infers the result type (changes 0130, 0135 and 0136, §3 and §53).
- Resources are `declare const` bindings: `uniform<T>`, `storage<T, "read_write">`, textures, samplers and overrides (§1 and §7).
- Classes compile with methods, accessors, private names, statics, `extends`, `abstract`, generics and mixins (§26, §29 and §32).
- Functions take functions, read the variables around them, and may be generic (§14 and §30).
- `enum`, `namespace`, tuples, `T | undefined`, `T | null`, string literal unions and `Record` compile (§12, §26, §28, §75 and §76).
- Every `for` loop and `while` loop compiles, with a bound that the program computes (change 0136, §17).
- Arrays have `map`, `reduce`, `some`, `every`, `fill`, `indexOf`, `includes` and more (§63).
- `f64`, `vec3<f64>` and `mat4<f64>` run on every target as pairs of `f32` (§39).
- A written number takes its type from its uses, and `f32` where nothing decides (change 0134, §13).
- Storage, depth, cube, 3D, array and multisampled textures, atomics, barriers, workgroup memory and subgroups compile (§33 to §37, §48, §50 and §77).
- A shader module imports another one, by a path or from a package (changes 0022 and 0024, §68).
- `grad()` differentiates a function, in forward or in reverse mode (change 0056).

#### Host and runtime

- A host file imports a `.shade.ts` through `typeshade/vite` and calls its functions on the CPU, and its entries on the GPU (changes 0009 and 0016, §64 and §67).
- A kernel function is a function over arrays. The compiler proves its loops independent and runs them on the GPU (change 0013, §65).
- `typeshade/runtime` runs a compiled program on WebGPU, on WebGL2 or on the CPU, with pipelines, frames, textures and read-back (changes 0025, 0054 and 0120, §69).
- `Buffer`, `Uniform` and `createDevice()` hold data on the device between calls (changes 0071 and 0138, §65).
- `typeshade/fuse` runs a chain of kernel calls as one submission (change 0058, §71).
- `typeshade/algorithms` and `typeshade/random` are libraries written in TypeShade (change 0072, §72 and §73).

#### Tools

- `typeshade/language-service` gives diagnostics, hover, completion, signature help and go to definition, with the types of the compiler (§49).
- The command checks shader files, writes their host types and rewrites old forms: `tshc check`, `tshc sync` and `tshc migrate` (change 0023, §64).
- `typeshade/debug` steps through a shader on the CPU, and `console.log` in a shader reaches the host (§66).
- `reflect()` gives the bindings, layouts and entries of a module, and `determinism` lists the operations whose result can differ by driver (§38 and §51).

### Changed

- **Breaking:** the package is `typeshade`, not `@xgis/shader-dsl`, and `ShaderDslError` is `TypeShadeError`. Change your imports.
- **Breaking:** a binding is `declare const`, and a storage buffer that a shader writes is `storage<T, "read_write">`. Replace `declare let` and the `{ access }` option (§1 and §7).
- **Breaking:** the package root exports no IR builder. Import `fn`, `module` and the rest from `typeshade/core/ir` (change 0060).
- **Breaking:** `resident()` and `Resident` are gone. `array(value)` makes a `Buffer` (change 0138, §65).
- **Breaking:** an integer that the program does not type is no longer an `i32` by default. Its uses decide, and `f32` where nothing does (change 0134, §13).
- **Breaking:** a `case` that runs on into the next one is refused (`TS8017`). End it with `break` (#202).
- The license is Apache 2.0. It was MIT.

### Deprecated

- The written type of a built-in value, `builtin<"vertex_index", u32>`. Write `builtin<"vertex_index">`, or run `tshc migrate` (change 0135).

### Removed

- The stage calls `vertex(f)`, `fragment(f)` and `compute([…], f)`, and `export default` on an entry. Write `@vertex export function vs(…)`, or run `tshc migrate` (changes 0130 and 0140).
- `diagnostic`, as an option and as a decorator. Delete it: the compiler moves the sample or the derivative itself (change 0132).
- `arrayLength(xs)`, `pow(a, b)`, `PI`, `log10`, `sum(xs)` and the other names that ECMAScript has. Write `xs.length`, `a ** b`, `Math.PI`, `Math.log10` and `xs.reduce((a, b) => a + b)` (change 0112).
- `perInvocation<T>`. Write a plain top-level `let` (#83, §24).
- The warning `TS8053` (change 0134).
