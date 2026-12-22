# Security policy

## Reporting a vulnerability

Do not report a vulnerability in a public issue, a pull request or a discussion.

1. Open the repository's **Security** tab on GitHub.
2. Select **Report a vulnerability**. This opens a private advisory that only the maintainers see.
3. Give the affected file paths, the TypeShade version or commit, and the configuration you used
   (Vite plugin, the `typeshade` command, the language service or a direct call of `compile()`).
4. Give the steps to reproduce, the smallest input that shows the problem, and its impact.

The maintainer answers within 7 days. A fix is made in a private fork of the advisory and is
published with the advisory.

## Supported versions

TypeShade has no official release yet. Security fixes go to `main`.

## Threat model

TypeShade is a compiler and a runtime. It is a build tool, not a sandbox.

### What the compiler does with its input

- `compile()`, the Vite plugin, the `typeshade` command and the language service read a `"use typeshade"` file and
  the shader files it imports, parse them with TypeScript and lower them to the IR. They do not
  execute the source.
- The compiler emits three kinds of text: WGSL, GLSL ES 3.00 and a JavaScript host module. An
  identifier or a string of the source reaches emitted text only as a checked identifier or as a
  quoted string literal. A name that is neither is refused (`TS8099`) or makes the emitter throw.
- The compiler bounds its own work for any input: a type alias is expanded once per type mapping,
  and the optimizer's unrolling and simulation have fixed limits. Input that makes the compiler
  hang or take memory out of proportion to its size is a vulnerability.

### What runs the input

- The CPU tier (`compileModule`, `compileModuleJs`, the CPU oracle, `eval()` of a compile result)
  evaluates the program on the host. `compileModuleJs` builds a JavaScript function from generated
  code with `new Function`. Treat these as running the input program, with its loops and its
  memory use. Run them on input you trust, or in a worker you can stop.
- The generated host module runs in the page or the process that imports it. Importing a module
  compiled from an untrusted `.shade.ts` runs code that the compiler generated from that file.
- Emitted WGSL and GLSL are handed to the platform's shader compiler (Tint, ANGLE or the driver).
  TypeShade does not protect against a defect in that compiler.

### What touches the file system

- The Vite plugin reads each imported shader file, from the project and from `node_modules`, and
  writes the host view `name.shade.typeshade.ts` beside each `*.shade.ts` it transforms.
- `typeshade sync` writes the same host views for every shader file it finds under the working
  directory.
- Neither writes a host view through a symbolic link at the path of the view. The writer reports an
  error that names the link, and the file that the link names keeps its text. A link to a directory
  above that path is followed.
- `typeshade migrate` and `typeshade init` rewrite the files they name.

### Out of scope

- A program that computes a wrong value because the author wrote it so.
- Denial of service by a program whose size or run time is what its source asks for, such as a
  loop of a billion steps on the CPU tier.
- Defects in TypeScript, Vite, the browser or the GPU driver.
