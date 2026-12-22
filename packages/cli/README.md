# @typeshade/cli

The `typeshade` command for [TypeShade](https://github.com/typeshade/typeshade) projects.

```sh
npm install -D typeshade @typeshade/cli
npx typeshade check src/
```

| Command                        | What it does                                                      |
| ------------------------------ | ----------------------------------------------------------------- |
| `typeshade check [paths...]`   | Checks `"use typeshade"` files the way the editor and compiler do |
| `typeshade sync [paths...]`    | Writes the host view of each `*.shade.ts` beside it               |
| `typeshade init [directory]`   | Configures a Vite project, and adds both packages to it           |
| `typeshade migrate [paths...]` | Rewrites `*.shade.ts` files to the current forms of the language  |

Run `typeshade --help` for the options.

The command runs the compiler of your project: the `typeshade` package that the working
directory resolves. The two packages must have one version. The command stops, and names both
versions, when they differ.

With nothing installed, run `npx @typeshade/cli check src/`.
