---
id: '0192'
title: A host writes the compiled WGSL, GLSL and manifest of its shader modules to files with one `tshc` command
status: draft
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

| Field                         | Record                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| ----------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Identity and status           | Change proposal `0192`, `status: draft`. The front matter is the identity and lifecycle authority. At the baseline, the highest number on `main` is `0188`.                                                                                                                                                                                                                                                                                    |
| Date and attribution          | Written 2026-12-14 (Asia/Seoul) by a Claude Code session that the orchestrating session started. The owner approved drafting it the same day ("네"), after a user reported that no `tshc` command writes compiled output. This row is attribution, not approval of the design.                                                                                                                                                                 |
| Applicability / Effectivity   | `src/cli/run.ts` (`USAGE`, the dispatcher, `CliHost`), a new file of `src/cli/` for the command, `src/cli/bin.ts` (the Node host), `src/compiler/ts/host-face.ts` and `src/compiler/ts/host-face/contracts.ts` (`HostFace`), surface §64, `README.md` (the `tshc` section), `src/AGENTS.md`, `src/cli/AGENTS.md`, `AGENTS.md`. Targets: the three outputs of one compile (WGSL, GLSL ES 3.00 and the manifest). No release is assigned (OD-6). |
| Review baseline               | `origin/main` at `5087433a4c661fe7d9ddce3f132da6fae38ffb6f`, read on 2026-12-14. Every "Fact" was read at that commit.                                                                                                                                                                                                                                                                                                                         |
| Review and revision authority | No pull request is assigned yet. Git records revisions. PR review and merge records establish decisions. This document does not name the hash of the commit that will contain it.                                                                                                                                                                                                                                                              |

Labels. **Fact** is read in the tree at the baseline. **Proposal** is not implemented. **Inference** is the drafter's reading. Nothing was run and nothing was measured for this proposal.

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
- Out: a separate `.glsl` file for each WebGL2 pass program of a compute entry. The manifest carries them under `gl.computes` (Rule 11.10). Question 4 asks whether to write them as files.
- Out: baked fusion (change 0183, OD-19) and compact text (change 0187). The command writes the readable text of the whole module. See "Relation to changes 0183 and 0187".
- Out: any change to a `"use typeshade"` file, to the language, to a diagnostic code or to the Rules.

## Facts at the baseline

- F1. `USAGE` of `tshc` lists `check`, `sync`, `init` and `migrate` (`src/cli/run.ts:47-50`). `runCli` refuses any other command word (`:240`). `CliHost` has `readFile`, `writeFile`, `kind`, `list`, `stdout` and `stderr`, and no call that creates a directory (`:23-35`).
- F2. `typeshade/compiler` exports `compile`, `packModule` and `packJson` (`src/compiler.ts:1`, `:25`; `package.json` exports `./compiler`). `compile(source)` returns `wgsl`, `glsl` (`{ vertex, fragment }`, or `undefined` for a compute-only module) and the lowered `module` (`src/compiler/ts/compile.ts:29-70`). `packModule(m, options)` returns the manifest, and `packJson(m)` returns it as two-space JSON (`src/compiler/ts/pack.ts:35-47`).
- F3. `typeshade/emit` exports one function, `repack`. It emits a manifest again from the IR that the manifest carries (`src/emit.ts:36-56`; `src/__api__/surface.md`, section `./emit`). It is not the route that writes files from source, and a host that looks for one under that export finds none.
- F4. `hostFace(source, options)` is the compile path of the Vite plugin and of `tshc sync`. It calls `compileTsProgram`, then `buildManifest`, and returns `diagnostics`, `view`, `code`, `gl` and `files`. It does not return the manifest it built (`src/compiler/ts/host-face.ts:88`; `HostFace` at `src/compiler/ts/host-face/contracts.ts:51`). The manifest reaches the host only inside `code`, as the default export of the generated module.
- F5. The manifest is one JSON object with the WGSL (`wgsl`), the GLSL pair (`glsl`), the bindings, the entries, the structs, the overrides and the WebGL2 programs (`gl.vertices`, `gl.draws`, `gl.computes`) (`src/core/manifest-types.ts:287-343`; Rule 11.10). `PackEntry.line` and `PackBinding` positions carry `PackLine.file`, a path "as the compiler was given it" (`:208-212`). A path given as an absolute path puts the author's directory into the file. This is a determinism risk (D6).
- F6. `tshc sync` writes one file for each module, skips a file that already holds the same text, prints `wrote <path>` for each file written, and ends with a count line. It prints a module's errors and goes on to the next module. It returns 0, 1 or 2. `--check` writes nothing and says `<path> is stale|missing; run tshc sync.` (`function sync`, `src/cli/run.ts:302`).
- F7. `src/cli/run.ts` is 395 lines and `src/cli/migrate.ts` is 395 lines; `src/cli/AGENTS.md` names both as 396, and `src/cli/AGENTS.md` says that a new command goes in a new file. The limit for a file of `src/` that is not a test is 400 lines (`CLAUDE.md`, File size).
- F8. `HostFaceOptions.compact` (change 0187) is "set by the Vite plugin in a build and by the bake; `vite dev` and `tshc` leave it off" (`src/compiler/ts/host-face/contracts.ts:44`). It has no effect with `ir: true`.
- F9. `src/cli/AGENTS.md` and `README.md` say that `tshc` is "the command that checks and syncs". `changes/0023-tshc-command.md` ("What comes next") puts a command that writes `.wgsl` and `.glsl` files out of scope and says it would be its own proposal. This is that proposal.

## Design (Proposal)

Each decision below is a proposal. The recommendation is first. Questions 1 to 5 hold the decisions that the owner makes.

### D1. What the command writes

For each shader module `<stem>.shade.ts`, the command writes up to four files:

| Target (`--target`) | File                                   | Content                                                                                                    | Written when                                                 |
| ------------------- | -------------------------------------- | ---------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------ |
| `wgsl`              | `<stem>.wgsl`                          | The module's WGSL: all entries and all helpers, as `compile()` and the manifest's `wgsl` give it.          | The module compiles.                                         |
| `glsl`              | `<stem>.vert.glsl`, `<stem>.frag.glsl` | The GLSL ES 3.00 vertex and fragment programs, as `compile()` returns them in `glsl` (F2).                 | The module has a render stage and the GLSL backend takes it. |
| `manifest`          | `<stem>.manifest.json`                 | The manifest of Rule 11.10 as JSON: entries, bindings, layouts, overrides, features and the `gl` programs. | The module compiles.                                         |

Reasons:

1. One WGSL file for the whole module, not one file for each entry. A WGSL module holds shared helpers, structs and bindings, and WebGPU picks an entry by name at pipeline creation (`entryPoint`). Splitting by entry would copy the shared text or break it.
2. The GLSL pair is the pair that `compile()` returns. It is the pair of the first vertex entry and the first fragment entry. The per-entry GLSL programs of WebGL2 are in the manifest (`gl.vertices`, `gl.draws`) and stay there (Question 4).
3. The manifest is the reflection file. It is what `device.load(manifest)` reads (Rule 11.11), so a host with no Vite loads the file at run time and does not call the compiler there.
4. The command writes no JavaScript. The generated host module is bundler glue and out of scope.

A compute-only module has no `.vert.glsl` and no `.frag.glsl`. This is not an error: `compile()` returns no GLSL for it by design, and the compute entry runs on WebGL2 as the pass program that the manifest carries (Rule 11.8, OD-11). The command prints one line that says so.

### D2. One compile path

The command calls `hostFace` for each module, as `sync` does (F4, F6). It does not call `compile()` and `packModule()` a second time, because that would be a second path to the same text, and a difference between the two would be a bug that no test names.

`HostFace` gains one optional member:

```ts
export interface HostFace {
  // ...as today
  /** The module's manifest (Rule 11.10): the object that the generated module exports as its default. Absent when `diagnostics` holds an error. */
  readonly pack?: Pack;
}
```

`hostFace` already builds the manifest (F4), so this adds a field and no work. The command writes `pack.wgsl`, `pack.glsl` and `JSON.stringify(pack, null, 2)`. The Vite plugin does not read `pack` and does not change. A test holds that the bytes of `.wgsl` equal the `wgsl` of the manifest that the generated module embeds.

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
| `--ir`            | Put the portable IR in the manifest (`HostFaceOptions.ir`), so `repack` from `typeshade/emit` can emit it again. |
| `--format <...>`  | The format of diagnostics, as `check` has it.                                                                    |

Paths and the `.gitignore` search are those of `check` and `sync` (F6). The words `--out-dir` and `--target` are new. `--out-dir` is kebab-case, as `--allow-empty` is. Question 2 asks about the spelling.

### D5. Exit codes and diagnostics

The codes are the codes of `check` and `sync` (`USAGE`, last paragraph).

- 0: every module compiled, and every file was written or is up to date. In `--check`, every file is up to date.
- 1: a module has an error diagnostic, or `--check` found a missing or stale file.
- 2: the command could not run: a bad option, no `--out-dir`, a missing path, no files and no `--allow-empty`, a file that is not `*.shade.ts`, a module outside the working directory.

When a module has an error, the command prints its errors (as `sync` does with `formatBuildErrors`), writes none of its files, and goes on to the next module. It never overwrites a good file with a partial one. It does not delete the files of an earlier good run: a stale file stays, and the exit status 1 says that the run failed. Warnings print to stderr and do not change the exit status. A GLSL warning for a module with a render stage (`TS8015`, the GLSL backend refused the module) leaves out the `glsl` files of that module. With `--target glsl` named explicitly, the same case is exit status 1: the author asked for a file that cannot exist (OD-13: nothing is dropped with no word, and the word here is the status).

### D6. Determinism

The output is a function of the source text, the files that it imports (Rule 3.9), the options and the package version. Four rules hold it:

1. The command passes `hostFace` a file name relative to the working directory with `/` separators, not an absolute path, so `PackLine.file` carries no directory of the author's machine (F5).
2. The command writes no time, no host name and no absolute path.
3. The manifest carries `compiler`, the package version (Rule 11.10). A compiler upgrade changes the file, and `--check` fails once, as it should: the committed file is stale against the new compiler.
4. The command writes the files of a module in a fixed order (`wgsl`, `vert`, `frag`, `manifest`) and the modules in sorted path order, as the walk of `sync` does.

### D7. What it owes the golden tests

The text of `.wgsl` and `.glsl` is the text that the golden tests of `compile()` already pin. The command adds no new emit rule. The new tests (below) pin the file set, the names, the exit codes and the equality of the files with the Vite plugin's manifest.

## Candidate names (Question 1)

A new `tshc` command word is a host-facing name. It is not a name that a `"use typeshade"` file can write, so `names` stays empty and `src/__api__/author-names.md` does not change. It is still a new name that people read and type, and OD-14 leaves a new name with the owner. The candidates and their sources:

| Candidate | Source in this repository or in the ecosystem                                                                                                                                                                           | For                                                                                                                     | Against                                                                                                                                    |
| --------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------ |
| `emit`    | `typeshade/emit`, `emitModule`, `emitGlslStages`, "the emit" in Rules 11.10 and 11.11. `tsc` calls the writing of output "emit" (`--noEmit`, `--emitDeclarationOnly`), and `tshc check` is the `--noEmit` of this tool. | The repository's own word for the step. A user who looked for `typeshade/emit` finds the same word. Pairs with `check`. | `typeshade/emit` today exports only `repack`, a re-emit from IR (F3). The two uses of the word differ in what they do.                     |
| `compile` | `compile()` of `typeshade/compiler`, which returns the text.                                                                                                                                                            | The function of the same name returns the same text. A reader knows what it does.                                       | `check` also runs the backends "the way `compile()` does", so the line between `check` and `compile` is thin. `tsc` has no word `compile`. |
| `build`   | `vite build`, `tsc --build`, `npm run build`.                                                                                                                                                                           | Familiar.                                                                                                               | It suggests a bundle or a JavaScript output. This command writes neither. A reader may expect a minified, bundled result (change 0187).    |
| `pack`    | `packModule`, `packJson` and the `Pack` manifest.                                                                                                                                                                       | Matches the manifest's own type name.                                                                                   | `npm pack` makes a tarball. It names one of the three outputs, not the command.                                                            |
| `bake`    | The `bake:*` scripts of this repository, and OD-19 ("fused WGSL is baked").                                                                                                                                             | None that holds outside this repository.                                                                                | OD-19 uses "bake" for the build step that fixes a fuse plan. A second meaning would confuse the two.                                       |

Recommendation: `emit`. It rests on OD-3 (the host learns one word that matches the step it already reads about) and on OD-14 (a new name waits for the owner). It reverses no entry.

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

Each test of something an author or a host can write asserts both halves where both exist. This command is host-facing, so the language service has no diagnostic to read. The test file says so in its first lines, for `src/both-halves-policy.test.ts`, and names no `TS8xxx` code.

1. `src/cli/<command>.test.ts`, with the in-memory `CliHost`:
   - a render module writes four files with the names of D1, and the content of `.wgsl` and `.glsl` equals `compile()`'s `wgsl` and `glsl` on the same source;
   - a compute-only module writes `.wgsl` and `.manifest.json` and no `.glsl`, and prints the line of D1;
   - `--target wgsl,manifest` writes those two kinds only; an unknown word is exit status 2;
   - a module with an error writes no file, prints the errors and returns 1, while the next module is still written;
   - `--check` returns 0 on current files, and 1 with `is stale` or `is missing` on a changed or absent file, and writes nothing;
   - no `--out-dir`, a path outside the working directory and no files (without `--allow-empty`) return 2;
   - a second run writes nothing and says `0 files written`;
   - two modules with one stem in two directories do not collide.
2. A determinism test: the same source compiled under two working directories gives byte-identical files, and no file holds an absolute path or the string of the working directory (D6, F5).
3. A parity test: `.wgsl` equals the `wgsl` of the manifest that `hostFace(...).code` embeds, and `HostFace.pack` equals that manifest (D2).
4. `src/cli/run.test.ts`: the usage text lists the command, and an unknown command message is unchanged.
5. `bun run gate:journeys`: a journey packs the tarball, runs the command in a project, loads the written `.manifest.json` with `device.load` on the CPU tier or WebGPU, and runs one entry. This proves that the file is the manifest that the runtime takes. The tarball journeys already run `tshc sync` as `prepare`.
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

1. The name of the subcommand (OD-14: a new name waits for the owner).
   - Recommendation: `emit`. Reason: it is the repository's own word for the step, it pairs with `check` as `tsc`'s `--noEmit` does, and a user who looked for `typeshade/emit` finds the same word. Risk: the export `typeshade/emit` is a re-emit from IR, a narrower thing. The two share a word and differ in what they do. Undoable: yes, before a release (OD-6). The alternatives are `compile`, `build`, `pack` and `bake` (table above).
2. The spelling of the flags `--out-dir` and `--target`.
   - Recommendation: `--out-dir` and `--target wgsl,glsl,manifest`. Reason: `--out-dir` matches the kebab-case of `--allow-empty`, and `--target` is the word that the GPU world uses. Risk: `tsc` spells the same flag `--outDir`, so a user may type that. Undoable: yes.
3. Whether the command takes the manifest from a new `HostFace.pack` member (D2) or from `compile()` plus `packModule()`.
   - Recommendation: the new member. Reason: it keeps one compile path with the Vite plugin, so a file and the page's embedded manifest never differ. Risk: it reshapes the export `HostFace`. A host that builds a `HostFace` of its own by hand is unlikely, but is unchecked. Undoable: yes, before a release.
4. Whether to write the per-entry GLSL programs of WebGL2 (`gl.vertices`, `gl.draws`) and the compute pass programs (`gl.computes`) as files.
   - Recommendation: no, in this change. Reason: the manifest already carries them, a pass program needs its `varyings` and `layout` to be of any use (Rule 11.10), and a bare file without them invites wrong use. Risk: a host that wants one pass program as a file reads it out of the JSON. Undoable: yes, with a later proposal that adds a target word.
5. Whether to add a `--compact` flag (change 0187) to write compact text.
   - Recommendation: no, in this change. Reason: `tshc` leaves compact off by 0187's own record (F8), and readable files serve the review and the diff. Risk: a host that ships the files as they are carries larger text. It runs `minifyShaderText` itself. Undoable: yes.
6. Whether an explicit `--target glsl` on a module whose GLSL backend refuses it fails with exit status 1 (D5).
   - Recommendation: fail. Reason: OD-13, the author asked for a file that cannot exist. Risk: a CI line that names `--target glsl` for a whole tree fails on a module with a refused form, where the default run would only warn. Undoable: yes.

### Independent review record

Not yet done. This record does not yet apply. Before the owner decides, an agent or a person that did not write this proposal reviews it against `README.md` (Independent review) and records each finding and its answer here.

### Approval and plan record

This record does not yet apply. Acceptance will require the evidence that `changes/README.md` lists for the `accepted` stage: the owner's answers to Questions 1 to 6, the review and merge reference, and the approved revision.

### Configuration and validation record

This record does not yet apply. Delivery will require the evidence that `changes/README.md` lists for the `implemented` stage: the accepted revision, the implementing commits, the functional gates and the document audit listed above, each with its date, configuration and result.

## What it owes downstream

- **typeshade.github.io.** A new section on the page that documents the `tshc` commands, with the command, its flags and the file set (D1), in English and in Korean. The host-import setup copy may add one line for a host that wants the compiled files. The site records the id `0192` in its `compiler-changes.md` when its pin carries this change (`changes/README.md`, lifecycle 5). Not searched.
- **vscode-typeshade.** `references/host.md` of the skill gains one line: the command writes the compiled files and `--check` holds them in CI. The editor shows no new diagnostic. Not searched.
- **radiance, typenn, typecv, typeaudio.** Not searched. A host that loads compiled text without Vite may use the command in place of its own script. The answer decides what each owes. A repository that builds a `HostFace` by hand owes a check of the new optional member (D2).

## What comes next

- A per-entry file target, a `--compact` flag and a watch mode are separate proposals if the owner wants them (Questions 4 and 5).
- `changes/0023-tshc-command.md` ("What comes next") says that a command that writes `.wgsl` and `.glsl` files would be its own proposal. This is that proposal. The implementing pull request does not edit 0023: it records what was decided then.
