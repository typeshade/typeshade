<!-- Parent: ../AGENTS.md -->
<!-- Generated: 2026-12-06 -->

# src/cli

The `typeshade` command, which `@typeshade/cli` installs. Score 9: one distinct domain, the Node boundary in `command.ts`. `src/AGENTS.md` describes the commands.

## Where to look

| Task                              | Location                                    |
| --------------------------------- | ------------------------------------------- |
| Entry (Node host)                 | `command.ts` (`runCommand`)                 |
| Source entry                      | `bin.ts`                                    |
| Dispatcher, `CliHost`             | `run.ts` (`runCli`)                         |
| The help text                     | `usage.ts` (`USAGE`)                        |
| `typeshade init`                  | `init.ts` (`initializeProject`)             |
| The `AGENTS.md` section           | `agent-instructions.ts`                     |
| The `CLAUDE.md` hint              | `claude-import-hint.ts`                     |
| Code fences and block comments    | `markdown-lines.ts` (`markdownLines`)       |
| `typeshade migrate`               | `migrate.ts` (`migrateSource`)              |
| `typeshade explain`               | `explain/explain.ts` (`explain`)            |
| `typeshade explain --against`     | `explain/earlier-report.ts`                 |
| `typeshade explain --driver`      | `explain/driver.ts` (`openDriver`)          |
| `typeshade results`               | `results/results.ts` (`results`)            |
| `typeshade results --against`     | `results/saved-results.ts`                  |
| `--host`                          | `host/host-file.ts` (`openHost`)            |
| The linked text of `--host`       | `host/link-program.ts` (`linkedProgram`)    |
| Config and Vite edits             | `config-edit.ts`, `vite-config.ts`          |
| `CliHost` as an `API` file system | `host-file-system.ts` (`cliHostFileSystem`) |

## Conventions

- `run.ts` touches no Node API. It takes a `CliHost` (`readFile`, `writeFile`, `kind`, `isSymbolicLink`, `realPath`, `list`, `stdout`, `stderr`, `cwd`, `home`, `system`). `command.ts` supplies the Node one.
- `command.ts` loads `node:fs`, `node:url`, `node:child_process`, `node:os` and `process` by a string-typed dynamic import and its own interfaces (`NodeFs`, `NodeProcess`, `NodeUrl`).
- Paths use forward slashes. `command.ts` converts `cwd`.
- `command.ts` reads the version from the nearest `package.json`, so it works from source and from `dist`.

- Tests sit beside the source and import from `bun:test` explicitly.
- `ignore.ts` reads `.gitignore` for the directory walk. `gitignore-glob.ts` matches one pattern as Git does, in time bounded by the pattern length times the path length. `paths.ts` holds the shared path rules.
- `explain/` holds `typeshade explain`: `explain.ts` runs it and `json.ts` is the JSON record with its `version`. `src/compiler/explain/` holds what the MCP server uses too: `names.ts` finds the name in the source and `branches.ts` the words of a branch, `report.ts` builds the record, `text.ts` prints it. `src/core/explain/` computes the numbers, the characters of each function and the texture reads included. Who may import the two is held by `explain/boundary.test.ts`.
- `explain --against <report>` reads the JSON record of an earlier run (`explain/earlier-report.ts`). `src/compiler/explain/compare.ts` pairs entries, functions and loops, and `text-compare.ts` prints the numbers that differ of one file. `explain/comparison-text.ts` joins the files and says why one is not compared.
- `explain --driver fxc` reaches processes and temporary folders only through `CliHost.system` (`explain/system.ts`), which `command.ts` supplies. `run-limited.ts` starts each program in a small Node child, which ends the whole process tree by its id when the limit passes: `spawnSync` alone ends the parent first, and `taskkill /T` then finds no child. The same child removes the temporary folder, because `rmSync` of some Node versions fails in silence on a path that is not ASCII. `driver-rows.ts` plans what each entry is linked with (`driver-pairs.ts` says which entries fit, `output-reader.ts` writes the fragment shader for a vertex entry that is alone). `driver.ts` links every program of the call and makes the records. `launches.ts` decides each launch: one for a call, then one for each entry with no result, and never one that cannot help. `browser.ts` makes one launch and says what came back, `edge.ts` holds what is read about a browser and its switches, `page.ts` the page, and `temporary.ts` a folder that goes away. `count.ts` starts PowerShell for one count, and `slots.ts` gives D3DCompile the macro and the flags of ANGLE, or the count is not ANGLE's. A path goes to a program as an argument or in its environment, never in the text of a script. `NO_SIGN_IN_PROBE` of `edge.ts` is the `Local State` of each new profile: without it, a Chromium tries to sign in to Windows with a blank password, and each failure counts towards a lockout of the account (#3548). `driver-fixtures.ts` is the stand-in host of the tests. `scripts/driver-smoke.mjs` is the only check on a real Windows.
- `results/` holds `typeshade results` (change 0229): `call.ts` checks the call and reads the files of `--against` and `--inputs`, `results.ts` compiles and runs, `results-json.ts` writes the saved file and `results-comparison.ts` pairs the files. `saved-file.ts` reads a saved JSON file for `explain` and `results`. `src/compiler/results/` builds the record, compares and prints. `src/core/results/` makes the trial inputs and runs the CPU code. Who may import the two is held by `results/boundary.test.ts`.
- `host/` holds `--host` (change 0231): `call.ts` checks the call, `read-host.ts` reads and compiles the file, `refused.ts` names what it cannot hold, `exports.ts` and `declarations.ts` list both sides, and `match.ts` pairs them. `link-text.ts` puts the GLSL of one stage after its header, `slice.ts` cuts the host module to what that stage reaches. `rename-ir.ts` renames every authored name of that module on the IR before the emit, and `rename-text.ts` renames what the emitter itself declares. A value of the host is a uniform in that text. `stand-ins.ts` writes the stand-in of each host symbol that `--host` does not define (change 0232), also with no `--host`. The inserted text stands under `#line 1 1`, so that a log separates its lines from those of the emitted GLSL.
- A generated name never reaches the report, except inside the log of a driver that refused a shader. `explain/examples.test.ts` checks every example against the emitted text.
- `format.ts` writes the reports of `typeshade check` (`--format`). `unwritten-view.ts` gives the text for a view that `typeshade sync` does not write.

## Anti-patterns

- Do not add a static `node:*` import or an `@types/node` import to a file the library build compiles. The library build has `types: []`.
- `typeshade/cli` runs nothing on import. `packages/cli/src/bin.js` calls `runCommand`.
- Keep both run paths working: `dist/src/cli/command.js` under Node and `bun run typeshade` here.
- `migrate.ts` is near the limit of 400 lines. Put new commands in a new file. `parse-args.ts` reads the argument list.
