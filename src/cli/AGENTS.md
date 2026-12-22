<!-- Parent: ../AGENTS.md -->
<!-- Generated: 2026-12-06 -->

# src/cli

The `tshc` command. Score 9: 22 files, one distinct domain, the Node boundary in `bin.ts`. `src/AGENTS.md` describes the commands.

## Where to look

| Task                              | Location                                    |
| --------------------------------- | ------------------------------------------- |
| Entry (Node host)                 | `bin.ts`                                    |
| Dispatcher, `USAGE`, `CliHost`    | `run.ts` (`runCli`)                         |
| `tshc init`                       | `init.ts` (`initializeProject`)             |
| `tshc migrate`                    | `migrate.ts` (`migrateSource`)              |
| Config and Vite edits             | `config-edit.ts`, `vite-config.ts`          |
| `CliHost` as an `API` file system | `host-file-system.ts` (`cliHostFileSystem`) |

## Conventions

- `run.ts` touches no Node API. It takes a `CliHost` (`readFile`, `writeFile`, `kind`, `isSymbolicLink`, `list`, `stdout`, `stderr`, `cwd`). `bin.ts` supplies the Node one.
- `bin.ts` loads `node:fs`, `node:url` and `process` by a string-typed dynamic import and its own interfaces (`NodeFs`, `NodeProcess`, `NodeUrl`).
- Paths use forward slashes. `bin.ts` converts `cwd`.
- `bin.ts` reads the version from the nearest `package.json`, so it works from source and from `dist`.

- Tests sit beside the source and import from `bun:test` explicitly.
- `ignore.ts` reads `.gitignore` for the directory walk. `gitignore-glob.ts` matches one pattern as Git does, in time bounded by the pattern length times the path length. `paths.ts` holds the shared path rules.
- `format.ts` backs `tshc format`. `unwritten-view.ts` gives the text for a view that `tshc sync` does not write.

## Anti-patterns

- Do not add a static `node:*` import or an `@types/node` import to a file the library build compiles. The library build has `types: []`.
- Keep both run paths working: `dist/src/cli/bin.js` under Node and `bun run tshc` here.
- `run.ts` and `migrate.ts` are near the limit of 400 lines. Put new commands in a new file.
