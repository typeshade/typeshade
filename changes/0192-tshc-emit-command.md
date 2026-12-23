---
id: '0192'
title: A host writes the compiled WGSL, GLSL and manifest of its shader modules to files with one command, `typeshade emit`
status: accepted
rules: []
surface:
  - 64
exports:
  - HostFace
exports-removed: []
codes: []
examples: []
names: []
downstream:
  - repo: typeshade.github.io
    what: The page that documents the `tshc` commands (a new section for the new command, in English and in Korean), and the host-import setup copy that lists `tshc sync`. Not searched.
  - repo: vscode-typeshade
    what: The skill's host setup text (`references/host.md`) gains one line that names the command and its output. Not searched.
  - repo: radiance
    what: Not searched. A host that loads the compiled text without Vite may use the command. The answer decides what it owes.
  - repo: typenn
    what: Not searched. Same question as radiance.
  - repo: typecv
    what: Not searched. Same question as radiance.
  - repo: typeaudio
    what: Not searched. Same question as radiance.
---

<!-- doc-refs: skip-file — a proposal names files, flags and members that it will add -->

**Document control**

| Field                         | Record                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| ----------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Identity and status           | Change proposal `0192`, `status: accepted`. The front matter is the identity and lifecycle authority. At the baseline, the highest number on `main` is `0188`.                                                                                                                                                                                                                                                                                                                                          |
| Date and attribution          | Written 2026-12-14 (Asia/Seoul) by a Claude Code session that the orchestrating session started. The owner approved drafting it the same day ("네"), after a user reported that no `tshc` command writes compiled output. This row is attribution, not approval of the design.                                                                                                                                                                                                                          |
| Applicability / Effectivity   | `src/cli/run.ts` (`USAGE`, the dispatcher, `CliHost`), a new file of `src/cli/` for the command, `src/cli/bin.ts` (the Node host), `src/compiler/ts/host-face.ts` and `src/compiler/ts/host-face/contracts.ts` (`HostFace`, exported from `typeshade/language-service`, change 0062), surface §64, `README.md` (the `tshc` section), `src/AGENTS.md`, `src/cli/AGENTS.md`, `AGENTS.md`. Targets: the three outputs of one compile (WGSL, GLSL ES 3.00 and the manifest). No release is assigned (OD-6). |
| Review baseline               | `origin/main` at `5087433a4c661fe7d9ddce3f132da6fae38ffb6f`, read on 2026-12-14. Every "Fact" was read at that commit.                                                                                                                                                                                                                                                                                                                                                                                  |
| Review and revision authority | Pull request #2282 (a draft), branch `claude/proposal-0192-tshc-emit`. Git records revisions. PR review and merge records establish decisions. This document does not name the hash of the commit that will contain it. One independent review ran on 2026-12-14 (see the independent review record below). The owner answered Questions 1 to 6 on 2026-12-14, and the review findings R2 and R3 the same day.                                                                                          |

Labels. **Fact** is read in the tree at the baseline. **Proposal** is not implemented. **Inference** is the drafter's reading. The drafter ran and measured nothing. The independent reviewer measured F10 to F13 on 2026-12-14 with scratch scripts that call `hostFace` and `compile()` at the review baseline; each is labelled **Measured**.

## What changes

`tshc` has four commands: `check`, `sync`, `init` and `migrate` (Fact F1). None writes the compiled WGSL, the GLSL or the manifest of a shader module. `sync` writes only the TypeScript host view. A host that wants the compiled text as a file has two routes today:

- It calls `compile()` and `packModule()` or `packJson()` from `typeshade/compiler` in its own script (F2).
- It lets the Vite plugin embed the text in a generated JavaScript module (F3).

The first route needs a script that each host writes again. The second route has no file to read, to diff in review or to hand to a tool that loads WGSL (a Tint or naga run, a GLSL linter, a runtime without Vite).

After this change, one new subcommand writes those files. The subcommand name is a question for the owner (Question 1). This document writes `emit` as a working name for it and for nothing else.

### Before and after

```text
# Before. No command writes compiled output.
$ npx tshc check src/
0 errors in 3 files.
$ ls build/
ls: cannot access 'build/': No such file or directory
# The host writes its own script around compile() and packJson().
```

```text
# After (Proposal). The working name is "emit".
$ npx tshc emit --out-dir build src/
wrote build/terrain.wgsl
wrote build/terrain.vert.glsl
wrote build/terrain.frag.glsl
wrote build/terrain.manifest.json
wrote build/fill.wgsl
wrote build/fill.manifest.json
6 files written, 0 up to date.
$ npx tshc emit --out-dir build --check src/ ; echo $?
6 files up to date.
0
# After an edit of terrain.shade.ts, in CI:
$ npx tshc emit --out-dir build --check src/ ; echo $?
build/terrain.wgsl is stale; run tshc emit.
1
```

`fill.shade.ts` has only a `@compute` entry, so it has no `.vert.glsl` and no `.frag.glsl` (D4).

### Scope of this proposal

- In: one new `tshc` subcommand that reads `*.shade.ts` modules and writes, for each module, its WGSL, its GLSL ES 3.00 vertex and fragment programs and its manifest.
- In: `--check`, a mode that writes nothing and fails on a missing or stale file, as `sync --check` does.
- In: one new optional member of `HostFace` that carries the manifest, so the command and the Vite plugin share one compile path (D2).
- Out: the generated JavaScript host module (`HostFace.code`). It is bundler glue, it imports `typeshade/runtime/internal`, and it is not a stable file format. A host without Vite loads the manifest file with `device.load(manifest)` (Rule 11.11).
- Out: a watch mode, a file deletion (`--clean`) and a bundling step.
- In: one `.glsl` file for each WebGL2 vertex and fragment program of a module that has no GLSL pair, from `gl.vertices` and `gl.draws` (D1; Question 4 as amended).
- Out: a separate `.glsl` file for each WebGL2 pass program of a compute entry. The manifest carries them under `gl.computes` (Rule 11.10; Question 4).
- Out: `--ir`. A later proposal may add it (finding R3).
- Out: baked fusion (change 0183, OD-19) and compact text (change 0187). The command writes the readable text of the whole module. See "Relation to changes 0183 and 0187".
- Out: any change to a `"use typeshade"` file, to the language, to a diagnostic code or to the Rules.

## Facts at the baseline

- F1. `USAGE` of `tshc` lists `check`, `sync`, `init` and `migrate` (`src/cli/run.ts:47-50`). `runCli` refuses any other command word (`:240`). `CliHost` has `readFile`, `writeFile`, `kind`, `list`, `stdout` and `stderr`, and no call that creates a directory (`:23-35`).
- F2. `typeshade/compiler` exports `compile`, `packModule` and `packJson` (`src/compiler.ts:1`, `:25`; `package.json` exports `./compiler`). `compile(source)` returns `wgsl`, `glsl` (`{ vertex, fragment }`, or `undefined` for a compute-only module) and the lowered `module` (`src/compiler/ts/compile.ts:29-70`). `packModule(m, options)` returns the manifest, and `packJson(m)` returns it as two-space JSON (`src/compiler/ts/pack.ts:35-47`).
- F3. `typeshade/emit` exports one function, `repack`. It emits a manifest again from the IR that the manifest carries (`src/emit.ts:36-56`; `src/__api__/surface.md`, section `./emit`). It is not the route that writes files from source, and a host that looks for one under that export finds none. `typeshade/emit-prod` is a third use of the word: it exports `minifyShaderText` and the compact emit of change 0187 (`src/__api__/surface.md`, section `./emit-prod`). After this change the word "emit" names three things: the load-time re-emitter, the production text compactor and the command that writes files.
- F4. `hostFace(source, options)` is the compile path of the Vite plugin and of `tshc sync`. It calls `compileTsProgram`, then `buildManifest`, and returns `diagnostics`, `view`, `code`, `gl` and `files`. It does not return the manifest it built (`src/compiler/ts/host-face.ts:88`; `HostFace` at `src/compiler/ts/host-face/contracts.ts:51`). The manifest reaches the host only inside `code`, as the default export of the generated module.
- F5. The manifest is one JSON object with the WGSL (`wgsl`), the GLSL pair (`glsl`), the bindings, the entries, the structs, the overrides and the WebGL2 programs (`gl.vertices`, `gl.draws`, `gl.computes`) (`src/core/manifest-types.ts:287-343`; Rule 11.10). `PackEntry.line` and `PackBinding` positions carry `PackLine.file`, a path "as the compiler was given it" (`:208-212`). A path given as an absolute path puts the author's directory into the file. This is a determinism risk (D6).
- F6. `tshc sync` writes one file for each module, skips a file that already holds the same text, prints `wrote <path>` for each file written, and ends with a count line. It prints a module's errors and goes on to the next module. It returns 0, 1 or 2. `--check` writes nothing and says `<path> is stale|missing; run tshc sync.` (`function sync`, `src/cli/run.ts:302`).
- F7. `src/cli/run.ts` is 395 lines and `src/cli/migrate.ts` is 395 lines; `src/cli/AGENTS.md` names both as 396, and `src/cli/AGENTS.md` says that a new command goes in a new file. The limit for a file of `src/` that is not a test is 400 lines (`CLAUDE.md`, File size).
- F8. `HostFaceOptions.compact` (change 0187) is "set by the Vite plugin in a build and by the bake; `vite dev` and `tshc` leave it off" (`src/compiler/ts/host-face/contracts.ts:44`). It has no effect with `ir: true`.
- F10. **Measured.** A module with two `@vertex` or two `@fragment` entries gets no GLSL pair from `compile()`, and one `TS8015` warning: `the vertex stage has 2 entries (vsA, vsB) and a GLSL ES 3.00 shader has one main()`. The WebGL2 tier still runs such a module through the per-entry programs of the manifest (`gl.vertices`, `gl.draws`; Rule 11.11).
- F11. **Measured.** A module with no stage entry (helpers only) gets `glsl` with `vertex`, `fragment` and `library` from `compile()` (`src/compiler/ts/compile.ts:65`), but its manifest from `hostFace` has no `glsl`. On the three examples measured (`host-program`, `host-compute`, `rt-renderer-class`), `compile().wgsl` and `compile().glsl` equal the manifest's `wgsl` and `glsl`.
- F12. **Measured.** `hostFace` given an absolute `fileName` puts that absolute path into the manifest (`PackLine.file`); given a path relative to the working directory, the manifest holds the relative path and no absolute one. `tshc sync` passes the absolute path (`src/cli/run.ts:322`), and so does the Vite plugin (the module id, `src/vite.ts:254`). A relative `fileName` stops the search for a package's `node_modules` at the working directory (`ancestorsOf`, `src/compiler/ts/specifier.ts:181`), while `sync` today looks "above the working directory too" (`src/cli/run.ts:320`).
- F13. **Measured.** The default export that `hostFace(...).code` embeds is `compactPack(pack)` when `compact` is on and `ir` is off, and `pack` otherwise (`src/compiler/ts/host-module.ts:58`). With `compact: true` its `wgsl` differs from the plain one. With `console: 'gpu'` it is equal on the three examples. A manifest read from JSON carries no CPU program, so `device.load` of it does not run on the CPU tier (`src/runtime/runtime/no-cpu-program.ts:2`).
- F14. **Measured.** For a module with entries `vsA`, `vsB`, `fsA` and `fsB`, the manifest has no `glsl`; `gl.vertices` has `vsA` and `vsB`, each with `vertex`, `blocks` and `samplers`; `gl.draws` has `fsA` and `fsB`, each with `fragment`, `blocks` and `samplers`. Each text is a whole GLSL ES 3.00 program (`#version 300 es`). `PackGlVertex` and `PackGlDraw` hold one entry each, and `PackGlCompute` holds `varyings`, `layout`, `roots` and `recordTexels` beside its `vertex` (`src/core/manifest-types.ts:23`, `:259`, `:268`).
- F9. `src/cli/AGENTS.md` and `README.md` say that `tshc` is "the command that checks and syncs". `changes/0023-tshc-command.md` ("What comes next") puts a command that writes `.wgsl` and `.glsl` files out of scope and says it would be its own proposal. This is that proposal.

## Design (Proposal)

Each decision below is a proposal. The recommendation is first. Questions 1 to 5 hold the decisions that the owner makes.

### D1. What the command writes

For each shader module `<stem>.shade.ts`, the command writes up to four files:

| Target (`--target`) | File                                                                                                                                                              | Content                                                                                                                                                                 | Written when                                                                                 |
| ------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------- |
| `wgsl`              | `<stem>.wgsl`                                                                                                                                                     | The module's WGSL: all entries and all helpers, as `compile()` and the manifest's `wgsl` give it.                                                                       | The module compiles.                                                                         |
| `glsl`              | `<stem>.vert.glsl`, `<stem>.frag.glsl`; or, with no pair, `<stem>.<entry>.vert.glsl` for each vertex entry and `<stem>.<entry>.frag.glsl` for each fragment entry | The manifest's `glsl` pair, which equals `compile()`'s (F11). With no pair, the `vertex` of each `gl.vertices` entry and the `fragment` of each `gl.draws` entry (F14). | The manifest has `glsl`, or it has a program in `gl.vertices` or `gl.draws` (F10, F11, F14). |
| `manifest`          | `<stem>.manifest.json`                                                                                                                                            | The manifest of Rule 11.10 as JSON: entries, bindings, layouts, overrides, features and the `gl` programs.                                                              | The module compiles.                                                                         |

Reasons:

1. One WGSL file for the whole module, not one file for each entry. A WGSL module holds shared helpers, structs and bindings, and WebGPU picks an entry by name at pipeline creation (`entryPoint`). Splitting by entry would copy the shared text or break it.
2. The GLSL pair is the pair that the manifest carries in `glsl`, the pair that `compile()` returns. It exists only for a module with at most one vertex entry and at most one fragment entry. A module with two entries of one render stage has no pair (F10). The WebGL2 tier runs it through the per-entry programs that the manifest carries (`gl.vertices`, `gl.draws`), so the command writes those programs, one file for each entry: `<stem>.<entry>.vert.glsl` for a vertex entry and `<stem>.<entry>.frag.glsl` for a fragment entry, where `<entry>` is the entry's authored name, as the manifest keys it. The manifest pairs no vertex program with a fragment program: `gl.vertices` and `gl.draws` are keyed by one entry each, and the render pipeline of the host links any vertex entry with any fragment entry (F14). So no file names a pair. A module that has the pair writes the pair only, and no per-entry file, so each program is written once. The uniform block and sampler names that each program declares are in the manifest (`blocks`, `samplers`), as the bindings' `emittedGlsl` are for the pair. An entry whose program is `{ none }` gets no file; D5 says what the command prints.
3. The compute pass programs (`gl.computes`) stay in the manifest only. A pass program is a vertex program for transform feedback: without its `varyings`, `layout`, `roots` and `recordTexels` (`PackGlCompute`) no host can run it, and the GLSL text alone is not a compute shader. A render program is an ordinary GLSL ES 3.00 program, so the reasoning that writes it does not reach a pass program (Question 4 as amended).
4. The manifest is the reflection file. It is what `device.load(manifest)` reads (Rule 11.11), so a host with no Vite loads the file at run time and does not call the compiler there.
5. The command writes no JavaScript. The generated host module is bundler glue and out of scope.

A module with no stage entry (helpers only) writes `.wgsl` and `.manifest.json`, and no `.glsl` file: its manifest has no `glsl` (F11). The command writes no file for `compile()`'s `glsl.library`; that is a separate target if a host asks for it.

A compute-only module has no `.vert.glsl` and no `.frag.glsl`. This is not an error: `compile()` returns no GLSL for it by design, and the compute entry runs on WebGL2 as the pass program that the manifest carries (Rule 11.8, OD-11). The command prints one line that says so.

### D2. One compile path

The command calls `hostFace` for each module, as `sync` does (F4, F6). It does not call `compile()` and `packModule()` a second time, because that would be a second path to the same text, and a difference between the two would be a bug that no test names.

`HostFace` gains one optional member:

```ts
export interface HostFace {
  // ...as today
  /** The module's manifest (Rule 11.10) before `compact` (change 0187): the object that the generated module exports as its default when `compact` is off. Absent when `diagnostics` holds an error. */
  readonly pack?: Pack;
}
```

`hostFace` already builds the manifest (F4), so this adds a field and no work. The command writes `pack.wgsl`, `pack.glsl` and `JSON.stringify(pack, null, 2)`. The Vite plugin does not read `pack` and does not change. A test holds that, with `compact` off, the bytes of `.wgsl` equal the `wgsl` of the manifest that the generated module embeds.

The one compile path does not make a file equal to what a Vite build ships. A Vite build compacts the text (F13), and the plugin passes an absolute module id, so its manifest holds absolute paths (F12). The files equal the manifest of the same compile with `compact` off, and the command's own path rewrite (D6) is their one difference.

This reshapes the export `HostFace` (surface row, `exports: [HostFace]`). Question 3 asks whether to prefer `compile()` and `packModule()` over the new member.

### D3. Layout and names

- `--out-dir <dir>` names the directory. It is required. There is no default: `sync` writes beside the source, but a compiled artifact beside the source would sit in the tree that the host searches for `*.shade.ts`, and a default would hide that choice (OD-3: the host states the one fact the command cannot know).
- Each output path is `<out-dir>/<directory of the module, relative to the working directory>/<stem>.<suffix>`, where `<stem>` is the file name without `.shade.ts`. The tree below the working directory is kept, so two modules named `fill.shade.ts` in two directories do not collide.
- A module outside the working directory is refused with exit status 2 and a message that names it, since it has no relative path.
- The command creates a missing directory. `CliHost` gains `makeDirectory(path)` (F1), which `bin.ts` fills with `mkdirSync(path, { recursive: true })`.
- Paths use `/`. Line endings are `\n`. Each file ends with one `\n`.

### D4. Flags

| Flag              | Meaning                                                                                                          |
| ----------------- | ---------------------------------------------------------------------------------------------------------------- |
| `--out-dir <dir>` | Where to write. Required. A missing value is exit status 2.                                                      |
| `--target <list>` | A comma list of `wgsl`, `glsl`, `manifest`. Default: all three. An unknown word is exit status 2.                |
| `--check`         | Write nothing. Fail when an expected file is missing or differs. The same word and meaning as in `sync --check`. |
| `--allow-empty`   | Succeed when no shader file exists. The same word and meaning as in `check` and `sync`.                          |

Paths and the `.gitignore` search are those of `check` and `sync` (F6). The command prints a module's errors as `sync` does, with `formatBuildErrors`, and takes no `--format`, as `sync` takes none. The words `--out-dir` and `--target` are new. `--ir` is not part of this change (finding R3). `--out-dir` is kebab-case, as `--allow-empty` is. Question 2 asks about the spelling.

### D5. Exit codes and diagnostics

The codes are the codes of `check` and `sync` (`USAGE`, last paragraph).

- 0: every module compiled, and every file was written or is up to date. In `--check`, every file is up to date.
- 1: a module has an error diagnostic, or `--check` found a missing or stale file.
- 2: the command could not run: a bad option, no `--out-dir`, a missing path, no files and no `--allow-empty`, a file that is not `*.shade.ts`, a module outside the working directory, two output files with one path (for example `a.shade.ts` with an entry `x` and `a.x.shade.ts` with a pair, in one directory, both write `a.x.vert.glsl`).

When a module has an error, the command prints its errors (as `sync` does with `formatBuildErrors`), writes none of its files, and goes on to the next module. It never overwrites a good file with a partial one. It does not delete the files of an earlier good run: a stale file stays, and the exit status 1 says that the run failed. Warnings print to stderr and do not change the exit status. The command decides on the GLSL files from the manifest, not from a diagnostic code: a module whose manifest has neither `glsl` nor a program in `gl.vertices` or `gl.draws` gets no `.glsl` file. `TS8015` also marks a compute entry with no pass program in a module whose GLSL pair exists (Rule 10.3), so the code alone would drop a good pair. A render entry whose per-entry program is `{ none: <reason> }` gets one line on stderr that names the entry and the reason, and the run goes on. With `--target glsl` named explicitly, the same case is exit status 1: the host asked for a file that cannot exist (OD-13: nothing is dropped with no word, and the word here is the status). Only a truly refused program fails. A module with two entries of one render stage whose programs exist writes them and does not fail (F10, F14). A compute-only module and a module with no stage entry are not a failure under `--target glsl`: they have no render program by design (Rule 10.3), and the command prints one line for each.

### D6. Determinism

The output is a function of the source text, the files that it imports (Rule 3.9), the options and the package version. Four rules hold it:

1. The command passes `hostFace` the absolute path, as `sync` does, so an import of a package in a `node_modules` above the working directory still resolves (F12). Before it writes the manifest, it rewrites each `PackLine.file` to the path relative to the working directory, with `/` separators. No other field changes. A relative `fileName` would do this with no rewrite, but it would stop the package search at the working directory (F12).
2. The command writes no time, no host name and no absolute path.
3. The manifest carries `compiler`, the package version (Rule 11.10). A compiler upgrade changes the file, and `--check` fails once, as it should: the committed file is stale against the new compiler.
4. The command writes the files of a module in a fixed order (`wgsl`, `vert`, `frag`, `manifest`) and the modules in sorted path order, as the walk of `sync` does.

### D7. What it owes the golden tests

The text of `.wgsl` and `.glsl` is the text that the golden tests of `compile()` already pin. The command adds no new emit rule. The new tests (below) pin the file set, the names, the exit codes and the equality of the files with the Vite plugin's manifest.

## Candidate names (Question 1)

A new `tshc` command word is a host-facing name. It is not a name that a `"use typeshade"` file can write, so `names` stays empty and `src/__api__/author-names.md` does not change. It is still a new name that people read and type, and OD-14 leaves a new name with the owner. The candidates and their sources:

| Candidate | Source in this repository or in the ecosystem                                                                                                                                                                           | For                                                                               | Against                                                                                                                                    |
| --------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------ |
| `emit`    | `typeshade/emit`, `emitModule`, `emitGlslStages`, "the emit" in Rules 11.10 and 11.11. `tsc` calls the writing of output "emit" (`--noEmit`, `--emitDeclarationOnly`), and `tshc check` is the `--noEmit` of this tool. | The repository's own word for the step. Pairs with `check`.                       | `typeshade/emit` exports only `repack`, a re-emit from IR, and `typeshade/emit-prod` compacts text (F3). Three things share one word.      |
| `compile` | `compile()` of `typeshade/compiler`, which returns the text.                                                                                                                                                            | The function of the same name returns the same text. A reader knows what it does. | `check` also runs the backends "the way `compile()` does", so the line between `check` and `compile` is thin. `tsc` has no word `compile`. |
| `build`   | `vite build`, `tsc --build`, `npm run build`.                                                                                                                                                                           | Familiar.                                                                         | It suggests a bundle or a JavaScript output. This command writes neither. A reader may expect a minified, bundled result (change 0187).    |
| `pack`    | `packModule`, `packJson` and the `Pack` manifest.                                                                                                                                                                       | Matches the manifest's own type name.                                             | `npm pack` makes a tarball. It names one of the three outputs, not the command.                                                            |
| `bake`    | The `bake:*` scripts of this repository, and OD-19 ("fused WGSL is baked").                                                                                                                                             | None that holds outside this repository.                                          | OD-19 uses "bake" for the build step that fixes a fuse plan. A second meaning would confuse the two.                                       |

Recommendation: `emit`. It rests on OD-14 (a new name waits for the owner). No entry decides the word. It reverses no entry. Cost: a host that searches for "emit" finds three things (F3). The implementing pull request says in `README.md`, next to the list of subpaths, that `tshc emit` writes files and that `typeshade/emit` re-emits a manifest at load time.

## Relation to changes 0183 and 0187

- Change 0183 (accepted) moves what a build puts in the page of a host: the GLSL goes to a separate module, and the fused WGSL is baked at build time (OD-19). It changes the Vite plugin's output and adds no `tshc` command. Change 0192 does not read the `targets` question that 0183 closed ("no `targets` option now"). The `--target` flag here names three file kinds to write. It does not remove the WebGL2 tier from any program (OD-11, OD-15): the default writes all three kinds. A fuse scope is a call site of the host's own code, and `tshc` reads only `*.shade.ts` files. The command therefore does not bake a fused plan, and a file that it writes is never the baked text of OD-19. A host that needs the baked plan uses the plugin. Both share `hostFace` (D2), so neither is a second compile path.
- Change 0187 (implemented) compacts the shader text of a production build through `HostFaceOptions.compact` and `minifyShaderText`. `tshc` leaves `compact` off (F8). The files are readable, so a reviewer can diff them. A host that wants small text runs `minifyShaderText` from `typeshade/emit-prod`, or lets the plugin do it. Question 5 asks whether to add a `--compact` flag later. This proposal adds none.
- Overlap: none. 0183 and 0187 change what a bundler ships, and 0192 adds a way to write files with no bundler. A later change to `HostFace` by either proposal merges with the `pack` member (D2) with no conflict, since the member is additive.

## Why

The need comes from a user report of 2026-12-14. The user wrote a host by hand and found no command to write compiled output. The facts support it: F1 lists four commands, none of which writes output; F3 shows that the export the user would try first does not do it; F2 shows that the work is possible but needs a script.

Evidence that files help:

- A reviewer can read a diff of WGSL and GLSL in a pull request. The text is today inside a string literal of a generated module (F4).
- A tool outside this repository (Tint, naga, a GLSL validator, a runtime with no bundler) reads files.
- A CI job can hold a committed output against the source with `--check`, as `sync --check` holds the views.

Alternatives:

1. Document the `compile()` and `packJson()` script. It costs nothing, but each host writes it again, and each copy can drift from the plugin's path (D2).
2. Add a `typeshade/emit` function that writes files. It needs the Node file system in a library export, and the library build has `types: []` (`src/cli/AGENTS.md`, Anti-patterns). The command is the right home: `bin.ts` is the one Node boundary.
3. Add a Vite plugin option that writes files. It ties the output to a bundler run. A host without Vite has no route.

The proposal rests on option 2's goal and on a command, not on a function.

## Owner's decisions

This proposal rests on these entries of `docs/owner-decisions.md`. It reverses none.

- OD-3 (the language stays small; the compiler's work is not pushed onto the author). The command picks the file set, the names and the layout. The host states only the output directory, the one fact that the command cannot know.
- OD-6 (nothing is released yet). The new command word and flags owe no warning release and no compatibility shim.
- OD-11 and OD-15 (a missing WebGL2 feature is TypeShade's work, and the tiers reach parity). The default writes the GLSL beside the WGSL, and a compute entry's WebGL2 pass program stays in the manifest. `--target` removes no tier from a program.
- OD-13 (nothing is dropped with no word). A module with an error writes no file and says why. A GLSL refusal prints its warning. An explicit `--target glsl` that cannot be met fails.
- OD-14 (a new name waits for the owner). Question 1 holds the subcommand name, and Question 2 holds the flag words.
- OD-17 (the agent decides a merge). This proposal merges after the owner answers its questions (OD-14, change 4).
- OD-19 (fused WGSL is baked at build time). The command does not touch the baked plan (see "Relation to changes 0183 and 0187").

## Why the compiler cannot do it

Not applicable: this proposal adds no author-facing name, no rule, no diagnostic code and no surface form of a `"use typeshade"` file. It adds a host-facing command word (Question 1), flag words and one optional member of `HostFace`. The compiler cannot decide the output directory and the set of targets that a host wants, so a flag states each. The compiler already decides everything else: the text, the names and the layouts.

## What it touches

- Front matter `surface: 64`: the section "Calling a module from host code" names `tshc sync` and the views. It gains a paragraph for the new command and its files. `bun run reqs:sync` and `python scripts/doorstop-check.py -C` follow, as `CLAUDE.md` says.
- Front matter `exports: HostFace`: the new optional member `pack` (D2). The surface row of `HostFace` changes. `bun run bake:api-surface` refreshes it.
- `rules: []`. Rule 11.10 already says that the manifest is one JSON object. The command writes that object. The rule needs no edit. The independent review checks this reading.
- `names: []`. The command word is not a name of a `"use typeshade"` file.
- `codes: []`. The messages of the command are not diagnostic codes of the compiler. Each message that the command adds is pinned by a test, as the messages of `sync` are.
- `examples: []`.
- Files to add: one file of `src/cli/` for the command and its test beside it (F7), so `run.ts` stays under 400 lines. `run.ts` gains the dispatch, the `USAGE` lines and the parse of `--out-dir` and `--target`. `bin.ts` gains `makeDirectory`.
- Docs: `README.md` (the `tshc` section, line ~132, and the example list), `src/AGENTS.md` (line ~45, the `cli/` paragraph), `src/cli/AGENTS.md` (the table and the conventions), `AGENTS.md` (the `src/cli/` row), `journeys/README.md` (if a journey runs the command), `CHANGELOG.md`.

### Tests (Proposal)

Each test of something an author or a host can write asserts both halves where both exist. This command is host-facing, so the language service has no diagnostic to read. The test file names no `TS8xxx` code, so `src/both-halves-policy.test.ts` does not apply: the GLSL cases key on the manifest's `glsl`, not on `TS8015` (D5).

1. `src/cli/<command>.test.ts`, with the in-memory `CliHost`:
   - a render module writes four files with the names of D1, and the content of `.wgsl` and `.glsl` equals `compile()`'s `wgsl` and `glsl` on the same source;
   - a module with two `@vertex` and two `@fragment` entries writes `<stem>.<entry>.vert.glsl` and `<stem>.<entry>.frag.glsl` for each, equal to the manifest's `gl.vertices` and `gl.draws` texts, writes no `<stem>.vert.glsl`, and returns 0 with and without `--target glsl`;
   - a render entry whose program is `{ none }` prints its reason and returns 0, and with `--target glsl` returns 1;
   - a module with no stage entry writes no `.glsl` file, and returns 0 with and without `--target glsl`;
   - two output files with one path return 2 and write nothing;
   - a render module with a compute entry that has no pass program keeps its `.glsl` pair;
   - a compute-only module writes `.wgsl` and `.manifest.json` and no `.glsl` (no pass program file), and prints the line of D1;
   - `--ir` is an unknown option, exit status 2;
   - `--target wgsl,manifest` writes those two kinds only; an unknown word is exit status 2;
   - a module with an error writes no file, prints the errors and returns 1, while the next module is still written;
   - `--check` returns 0 on current files, and 1 with `is stale` or `is missing` on a changed or absent file, and writes nothing;
   - no `--out-dir`, a path outside the working directory and no files (without `--allow-empty`) return 2;
   - a second run writes nothing and says `0 files written`;
   - two modules with one stem in two directories do not collide.
2. A determinism test: the same source compiled under two working directories gives byte-identical files, and no file holds an absolute path or the string of the working directory (D6, F5, F12). A module that imports a package from a `node_modules` above the working directory still compiles.
3. A parity test: with `compact` off, `.wgsl` equals the `wgsl` of the manifest that `hostFace(...).code` embeds, and `HostFace.pack` equals that manifest (D2). The `.manifest.json` equals `HostFace.pack` except for the `file` fields that D6 rewrites.
4. `src/cli/run.test.ts`: the usage text lists the command, and an unknown command message is unchanged.
5. `bun run gate:journeys`: a journey packs the tarball, runs the command in a project, loads the written `.manifest.json` with `device.load` on WebGPU, and runs one entry. The CPU tier does not run a manifest read from JSON (F13). This proves that the file is the manifest that the runtime takes. The tarball journeys already run `tshc sync` as `prepare`.
6. The compile gate: `.wgsl` and `.vert.glsl`/`.frag.glsl` of one example go through Tint and the WebGL2 gate (Rule 13.3). This is not new work: the gate reads `compile()`'s text, which the files equal.

Gates to run before the implementing pull request is ready: `bun run typecheck`, the unit tests of `src/cli/`, `src/compiler/ts/host-face*`, `bun run docs:impact`, `bun run docs:refs`, `bun run changes:check`, `bun run reqs:sync`, `python scripts/doorstop-check.py -C`, `bun run gate:journeys`, and the bundle checks (`bun scripts/bundle-boundary.ts`). The command is in `src/cli/` and ships in no bundle that the budget tracks. This is an inference to confirm in the implementation.

### Draft impact estimate

Known impact:

- `src/`: one new command file (a rough guess of 150 to 250 lines, unknown until written), a `HostFace` member, one `CliHost` method, and the `USAGE` text.
- No compiler pass changes. No emit text changes. No golden changes.
- No diagnostic code and no rule changes.
- Compatibility: a purely additive command and an additive optional member. A host that reads `HostFace` sees one more optional field.

Unknown: the size of the change in lines and the time to write it. No estimate has a basis, so none is given. `run.ts` has 5 lines of room (F7), so the dispatch lines may force a move of one responsibility out of `run.ts` first (`CLAUDE.md`, File size). The implementing pull request records that move in its own commit.

Decisions to resolve before acceptance: Questions 1 to 5.

### Open questions for the owner

The owner answered all six questions on 2026-12-14 with the recommended options, in the words "추천대로 진행해주세요" (English: "proceed as recommended"). The decisions:

- Question 1: the subcommand is `emit`.
- Question 2: the flags are `--out-dir` and `--target wgsl,glsl,manifest`.
- Question 3: the manifest comes from the new optional member `HostFace.pack`.
- Question 4: no compute pass program file; the manifest carries them. Amended on 2026-12-14 ("네", finding R2): a module with no GLSL pair writes one file for each vertex and fragment program of `gl.vertices` and `gl.draws`.
- Question 5: no `--compact` flag in this change.
- Question 6: an explicit `--target glsl` that cannot be met fails with exit status 1 (OD-13).

The independent review found two points that the answers did not cover (findings R2 and R3 below). The orchestrating session showed them to the owner with a recommendation for each, and the owner answered on 2026-12-14 in the words "네" (English: "yes"):

- R2: a module with two or more entries of one render stage gets one `.glsl` file for each vertex and fragment entry, from the WebGL2 programs that the manifest carries, so `--target glsl` does not fail on a module that WebGL2 runs. It fails with exit status 1 only when a program is truly refused. This amends the answer to Question 4 for the render stages. The compute pass programs stay in the manifest only (D1, reason 3).
- R3: `--ir` is dropped from this change. A later proposal may add it.

1. The name of the subcommand (OD-14: a new name waits for the owner).
   - **Decision (2026-12-14): the recommendation.** Recommendation: `emit`. Reason: it is the repository's own word for the step, it pairs with `check` as `tsc`'s `--noEmit` does, and a user who looked for `typeshade/emit` finds the same word. Risk: the export `typeshade/emit` is a re-emit from IR, a narrower thing. The two share a word and differ in what they do. Undoable: yes, before a release (OD-6). The alternatives are `compile`, `build`, `pack` and `bake` (table above).
2. The spelling of the flags `--out-dir` and `--target`.
   - **Decision (2026-12-14): the recommendation.** Recommendation: `--out-dir` and `--target wgsl,glsl,manifest`. Reason: `--out-dir` matches the kebab-case of `--allow-empty`, and `--target` is the word that the GPU world uses. Risk: `tsc` spells the same flag `--outDir`, so a user may type that. Undoable: yes.
3. Whether the command takes the manifest from a new `HostFace.pack` member (D2) or from `compile()` plus `packModule()`.
   - **Decision (2026-12-14): the recommendation.** Recommendation: the new member. Reason: it keeps one compile path with the Vite plugin, so a file and the page's embedded manifest never differ. Risk: it reshapes the export `HostFace`. A host that builds a `HostFace` of its own by hand is unlikely, but is unchecked. Undoable: yes, before a release.
4. Whether to write the per-entry GLSL programs of WebGL2 (`gl.vertices`, `gl.draws`) and the compute pass programs (`gl.computes`) as files.
   - **Decision (2026-12-14): the recommendation.** Recommendation: no, in this change. Reason: the manifest already carries them, a pass program needs its `varyings` and `layout` to be of any use (Rule 11.10), and a bare file without them invites wrong use. Risk: a host that wants one pass program as a file reads it out of the JSON. Undoable: yes, with a later proposal that adds a target word.
   - **Amended (2026-12-14, "네", finding R2):** the per-entry render programs of a module with no pair are written as files (D1). The compute pass programs stay in the manifest. Risk: a file name now holds an entry name, so a rename of an entry renames a file, and two modules can collide on a path (D5, exit status 2). Undoable: yes, before a release (OD-6).
5. Whether to add a `--compact` flag (change 0187) to write compact text.
   - **Decision (2026-12-14): the recommendation.** Recommendation: no, in this change. Reason: `tshc` leaves compact off by 0187's own record (F8), and readable files serve the review and the diff. Risk: a host that ships the files as they are carries larger text. It runs `minifyShaderText` itself. Undoable: yes.
6. Whether an explicit `--target glsl` on a module whose GLSL backend refuses it fails with exit status 1 (D5).
   - **Decision (2026-12-14): the recommendation.** Recommendation: fail. Reason: OD-13, the author asked for a file that cannot exist. Risk: a CI line that names `--target glsl` for a whole tree fails on a module with a refused form, where the default run would only warn. After the amendment of Question 4, a module with two entries of one render stage does not fail (finding R2). Undoable: yes.

### Independent review record

One independent review ran on 2026-12-14 at branch head `206e64f00`, against `origin/main` at `5087433a4`. The reviewer was a Claude Opus sub-agent that did not write the proposal. It read the proposal with the owner's answers to Questions 1 to 6. It measured F10 to F13 with scratch scripts that call `hostFace` and `compile()`. Facts F1 to F9 were checked: F1, F2, F4, F5, F6, F7 and F8 hold at the cited lines; F3 was widened (R6).

| Finding                                                                                                                                                                                                                                                                                                                           | Kind       | Disposition                                                                                                                                                              |
| --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| R1 D1 said the GLSL pair is that of the first vertex and first fragment entry. A module with two entries of one render stage has no pair and a `TS8015` warning (F10).                                                                                                                                                            | Blocking   | Fixed. D1 reason 2 and the table row; F10; a test.                                                                                                                       |
| R2 With R1, the owner's answers to Questions 4 and 6 combined into this: a module with two `@vertex` or two `@fragment` entries got no `.glsl` file, and an explicit `--target glsl` failed on it, although the WebGL2 tier runs it.                                                                                              | Should fix | Closed. The owner answered "네" on 2026-12-14: per-entry render files (D1), failure only on a truly refused program (D5), compute pass programs stay in the manifest.    |
| R3 `--ir` is a new flag word of the command. No question asked the owner about it, and OD-14 leaves a new name with the owner.                                                                                                                                                                                                    | Should fix | Closed. The owner answered "네" on 2026-12-14: `--ir` is out of this change (Scope, D4). A later proposal may add it.                                                    |
| R4 D6.1 passed a relative `fileName`. That stops the package search of Rule 3.9 at the working directory, where `sync` looks above it (F12).                                                                                                                                                                                      | Should fix | Fixed. D6.1 passes the absolute path and rewrites `PackLine.file`; test 2 covers an import from above.                                                                   |
| R5 D2 said a file and the page's embedded manifest never differ. A Vite build compacts the text and holds absolute paths (F12, F13).                                                                                                                                                                                              | Should fix | Fixed. D2 and the `pack` doc comment say "before `compact`"; test 3 says `compact` off.                                                                                  |
| R6 The name `emit`: F3 and the candidate table listed the clash with `typeshade/emit` as a reason for the word, and left out `typeshade/emit-prod`.                                                                                                                                                                               | Should fix | Fixed. F3, the table and the recommendation state the three uses as a cost, and the implementing pull request adds one `README.md` line. The owner chose `emit` already. |
| R7 D5 keyed the GLSL files on `TS8015`. That code also marks a compute entry with no pass program in a module whose pair exists (Rule 10.3).                                                                                                                                                                                      | Should fix | Fixed. D5 keys on the manifest's `glsl`; tests.                                                                                                                          |
| R8 A module with no stage entry: `compile()` gives `glsl.library`, its manifest gives no `glsl` (F11). D1 did not say what is written.                                                                                                                                                                                            | Should fix | Fixed. D1 says `.wgsl` and `.manifest.json` only; D5 says `--target glsl` does not fail on it.                                                                           |
| R9 Test 5 loaded the JSON manifest on the CPU tier, which refuses a manifest read from JSON (F13).                                                                                                                                                                                                                                | Should fix | Fixed. WebGPU only.                                                                                                                                                      |
| R10 D4 listed `--format` "as `check` has it", but D5 prints errors as `sync` does, which reads no format.                                                                                                                                                                                                                         | Nit        | Fixed. No `--format`, as in `sync`.                                                                                                                                      |
| R11 The recommendation for the name cited OD-3. OD-3 is about the language, not a command word.                                                                                                                                                                                                                                   | Nit        | Fixed. It cites OD-14 only.                                                                                                                                              |
| R12 The test plan said the test file "says so in its first lines"; a comment in `src/` is not allowed, and the policy reads `TS8xxx` codes only.                                                                                                                                                                                  | Nit        | Fixed. The tests name no code.                                                                                                                                           |
| R13 `HostFace` reaches hosts through `typeshade/language-service`; the applicability row did not say so. `exports: [HostFace]` matches the README criterion "reshapes an export listed in `src/__api__/surface.md`" (section `./language-service`). `CliHost` is not in the surface, so `makeDirectory` needs no `exports` entry. | Nit        | Fixed. The applicability row.                                                                                                                                            |

The five review questions of `changes/README.md`, answered briefly:

1. What the author learns. A `"use typeshade"` author learns nothing. A host learns one command word, the flags `--out-dir` and `--target`, and the file set of D1, with the per-entry names of a module that has no GLSL pair. It also learns that `tshc emit`, `typeshade/emit` and `typeshade/emit-prod` are three things (R6).
2. Whether the compiler can do it. Mostly. The output directory is the one fact the command cannot know. `--target` could go, since a host can ignore a file. The owner chose to keep it (Question 2).
3. Conflicts. OD-14 against the unasked `--ir` (R3, closed by dropping it). OD-11 and OD-15: `--target wgsl` writes no manifest, but the default writes all three kinds, and the WebGL2 programs stay in the manifest; no tier is removed from a program. OD-19: the command writes no fused plan and plans no fusion; no conflict. Changes 0023, 0183 and 0187: no overlap in code. 0183 refused a `targets` option of the plugin that names tiers; `--target` here names file kinds, and the proposal says so.
4. Before and after. See "Before and after".
5. What it removes. Nothing. The hand-written script around `compile()` and `packJson()` becomes unnecessary.

### Approval and plan record

- Decision. On 2026-12-14 the owner answered Questions 1 to 6 with the recommended options. The words were "추천대로 진행해주세요". The same day the owner answered the recommendations for findings R2 and R3 with "네": Question 4 is amended for the render stages, and `--ir` is out. "Open questions for the owner" records each one.
- PR evidence. Pull request #2282, branch `claude/proposal-0192-tshc-emit`. Merging it with `status: accepted` is the agreement (`changes/README.md`, Accepted). Git records the approved revision. This document does not name its own commit hash.
- Scope. This document as merged. The impact declarations in the front matter are final: surface 64, the export `HostFace` (reshaped by the optional member `pack`), no rule, no code, no example, no name of a `"use typeshade"` file.
- Independent review. One review ran (above). No finding is open.
- The implementing pull request waits for the owner's "merge". It adds a host-facing name, the command word `emit` and its flags (OD-14, "What stays with the owner"; `CLAUDE.md`, Merging). Its body shows this example before and after:

  ```text
  # Before
  $ npx tshc emit --out-dir build src/
  tshc: unknown command "emit".
  # exit status 2

  # After
  $ npx tshc emit --out-dir build src/
  wrote build/terrain.wgsl
  wrote build/terrain.vert.glsl
  wrote build/terrain.frag.glsl
  wrote build/terrain.manifest.json
  wrote build/fill.wgsl
  wrote build/fill.manifest.json
  6 files written, 0 up to date.
  ```

- Milestones. Not set. If the dispatch needs room in `src/cli/run.ts` (F7), a move goes first, in a commit of its own.
- Validation required. The tests in "Tests (Proposal)", the gates of `AGENTS.md#tests` that the change reaches, `bun run docs:impact`, `bun run docs:refs`, `bun run reqs:sync`, `python scripts/doorstop-check.py -C` and `bun scripts/bundle-boundary.ts`.
- Resources. Not estimated. See "Draft impact estimate".

### Amendment A1. The command is `typeshade emit` (2026-12-23)

- Authority. Change 0204 renames the command `tshc` to `typeshade` and moves it to the package `@typeshade/cli`. The owner approved it on 2026-12-22 ("승인"). Its section "What it touches" says that the command of this proposal becomes `typeshade emit`. Pull request #2739 delivered 0204 as `f02faede`.
- Before: `npx tshc emit --out-dir build src/`. After: `npx typeshade emit --out-dir build src/`.
- Read each `tshc` of this document as `typeshade`: the command, the prefix of its error lines and `run tshc emit` in the text for a stale file. The text above stays as the record of what was reviewed.
- The Node host of the command is `src/cli/command.ts`, which `@typeshade/cli` runs. `src/cli/bin.ts` is only the source entry. A member that this change adds to `CliHost` goes to `src/cli/command.ts`.
- The command `emit`, its flags, its files, its exit codes and the answers to the six questions do not change. The front matter changes only in its title.
- The implementing pull request still waits for the owner's "merge" (OD-14).

### Configuration and validation record

This record does not yet apply. Delivery will require the evidence that `changes/README.md` lists for the `implemented` stage: the accepted revision, the implementing commits, the functional gates and the document audit listed above, each with its date, configuration and result.

## What it owes downstream

- **typeshade.github.io.** A new section on the page that documents the `tshc` commands, with the command, its flags and the file set (D1), in English and in Korean. The host-import setup copy may add one line for a host that wants the compiled files. The site records the id `0192` in its `compiler-changes.md` when its pin carries this change (`changes/README.md`, lifecycle 5). Not searched.
- **vscode-typeshade.** `references/host.md` of the skill gains one line: the command writes the compiled files and `--check` holds them in CI. The editor shows no new diagnostic. Not searched.
- **radiance, typenn, typecv, typeaudio.** Not searched. A host that loads compiled text without Vite may use the command in place of its own script. The answer decides what each owes. A repository that builds a `HostFace` by hand owes a check of the new optional member (D2).

## What comes next

- A file target for the compute pass programs, a `--compact` flag, `--ir` and a watch mode are separate proposals if the owner wants them (Questions 4 and 5, finding R3).
- `changes/0023-tshc-command.md` ("What comes next") says that a command that writes `.wgsl` and `.glsl` files would be its own proposal. This is that proposal. The implementing pull request does not edit 0023: it records what was decided then.
