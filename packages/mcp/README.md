# @typeshade/mcp

A [Model Context Protocol](https://modelcontextprotocol.io) server that gives coding agents
(Claude Code, Codex, Cursor, VS Code agent mode, Gemini CLI) TypeShade's own answers about
`"use typeshade"` shader files: the diagnostics the editor shows, the WGSL and GLSL the compiler
emits, where a shader spends its work, types and navigation, the vocabulary, and a run of a shader function on the CPU.

It is an adapter over the compiler's `TypeshadeLanguageService`, as the tsserver plugin and the
VS Code extension are, so an agent and a person looking at the same file see the same errors. The
design and the decisions are in
[`docs/agents.md`](https://github.com/typeshade/typeshade/blob/main/docs/agents.md).

## Tools

| Tool         | What it answers                                                                                                                                                                                                                   |
| ------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `check`      | The errors and warnings in a shader, a list of them, or every shader under a directory, plus anything the WGSL or GLSL emitter refuses. Also takes source text.                                                                   |
| `compile`    | The emitted WGSL, the GLSL ES 3.00 vertex and fragment programs, the reflection (bind groups, uniform layouts, entry points) or the determinism report.                                                                           |
| `explain`    | How often each loop and function of a shader runs at most in one run, who calls it, its math calls and arithmetic, what one run costs by branch, the characters it adds to the WGSL and the GLSL, and the texture reads. No time. |
| `hover`      | The compiler's type for the name at a position, and its documentation.                                                                                                                                                            |
| `definition` | Where the name at a position is declared.                                                                                                                                                                                         |
| `references` | Every use of the name at a position, across the workspace's shaders.                                                                                                                                                              |
| `outline`    | A shader's structs, resources with their `@group` and `@binding`, functions and entry points.                                                                                                                                     |
| `docs`       | A type, builtin, attribute or `builtin<"id">` id with every overload signature; a name from another shading language is corrected (`lerp` → `mix`).                                                                               |
| `run`        | One function run on the CPU at f32, with arguments, builtin inputs and uniform values, optionally stopping at lines to report every local.                                                                                        |

Every tool only reads. Positions are one-based lines, with either a column or the symbol's own
text (`{ "line": 13, "symbol": "tint" }`). The ambient declarations are also served as the
resource `typeshade://ambient/shade.d.ts`.

## Install

An MCP client starts the server with `npx -y @typeshade/mcp`, which is what the snippets below
do. It needs Node 20.16 or newer. npm installs TypeScript 7.1 beside it (versions before 0.3.0
installed TypeScript 5). When the system does not start TypeScript's native program, each tool that
needs the compiler answers with the program, the system's reason and what to do, and the server
stays up.

**Claude Code.** The plugin installs the server together with the TypeShade skill:

```text
/plugin marketplace add typeshade/vscode-typeshade
/plugin install typeshade@typeshade
```

Or the server alone, for this project (`--scope user` for every project):

```bash
claude mcp add typeshade -- npx -y @typeshade/mcp
```

**Codex CLI**, in `~/.codex/config.toml`:

```toml
[mcp_servers.typeshade]
command = "npx"
args = ["-y", "@typeshade/mcp"]
```

**Cursor** (`.cursor/mcp.json`) and **Gemini CLI** (`.gemini/settings.json`):

```json
{ "mcpServers": { "typeshade": { "command": "npx", "args": ["-y", "@typeshade/mcp"] } } }
```

**VS Code** (`.vscode/mcp.json`):

```json
{
  "servers": {
    "typeshade": { "type": "stdio", "command": "npx", "args": ["-y", "@typeshade/mcp"] }
  }
}
```

**From a checkout.** To try a change before it is released, build the package in a checkout of
this repository and use `node /path/to/typeshade/packages/mcp/dist/index.js` as the command in
place of `npx -y @typeshade/mcp`:

```bash
git clone https://github.com/typeshade/typeshade
cd typeshade && bun install && cd packages/mcp && bun run build
```

[RELEASING.md](https://github.com/typeshade/typeshade/blob/main/RELEASING.md) says how versions reach npm.

## Which compiler it carries

Each version bundles one build of the compiler, and it checks a shader as that build does. An older
version refuses newer syntax. `npx -y @typeshade/mcp --help` prints the version and commit of the
compiler, and the server reports them in the `description` of its server info. When the compiler
of your project is newer, look for a newer `@typeshade/mcp`.

## Which files it reads

Only files under its roots, after following symbolic links. The roots are, in order of
preference: the directories given with `--root <dir>` (repeatable); the workspace folders the
client reports through MCP roots; the directory the client started the server in. A client that
starts servers somewhere else and reports no roots needs `--root`, for example
`"args": ["-y", "@typeshade/mcp", "--root", "${workspaceFolder}"]` in VS Code.

## Develop

In the repository root, `bun run test` runs the suites: `src/mcp/tools.test.ts` calls every tool
on shaders written to a temporary directory, `server.test.ts` builds the bundle and speaks to it
over stdio with the official MCP client, under Node, `native-program.test.ts` removes the execute
bit of TypeScript's program in a copied install, and `skill.test.ts` compiles every shader of
the skill. Set `TYPESHADE_MCP_BIN` to run `server.test.ts` and `native-program.test.ts` against another copy
of the server, such as a packed tarball installed into an empty directory.
