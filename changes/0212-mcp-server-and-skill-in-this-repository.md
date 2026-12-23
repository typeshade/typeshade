---
id: '0212'
title: A coding agent checks a shader with the compiler of its project, and the MCP server and skill live in this repository
status: draft
rules: []
surface: []
exports:
  - DocumentSync
  - SyncHost
exports-removed: []
codes: []
examples: []
names: []
downstream:
  - repo: vscode-typeshade
    what: Delete packages/mcp-server, plugins/typeshade, publish-mcp.yml and docs/agents.md; import DocumentSync from the pinned compiler; point the marketplace entry at its new source
  - repo: typeshade.github.io
    what: The coding-agent section of the editor page, in English and Korean, and the link to the server's README
---

<!-- doc-refs: skip-file — a proposal names files that it will add and files of vscode-typeshade -->

**Document control**

| Field                         | Record                                                                                                                                                                      |
| ----------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Identity and status           | Change proposal `0212`, `status: draft`. The front matter is the identity and lifecycle authority.                                                                          |
| Date and attribution          | Drafted 2026-12-23 UTC by a Claude agent. The owner asked for a structure that keeps the MCP server current, and approved the direction below. Attribution is not approval. |
| Applicability / Effectivity   | A new `packages/mcp/`, a new `src/mcp/`, `src/language-service/`, `.github/workflows/publish.yml`, `RELEASING.md` and vscode-typeshade. No shader output changes.           |
| Review baseline               | `typeshade/typeshade` `main` at `d11ea242`. `typeshade/vscode-typeshade` `main` at `2c4125ca`, whose compiler pin is `20489def`.                                            |
| Review and revision authority | Pull request #3031. Git records revisions. The review and the merge of the pull request record the decisions.                                                               |

## What changes

`@typeshade/mcp` and the TypeShade agent skill move from vscode-typeshade to this repository. The
server answers with the compiler that the project installed, and with a bundled compiler where the
project has none that it can load. The VS Code extension, the tsserver plugin and the site keep
their repositories.

The owner asked on 2026-12-23: "mcp 라던가 그런게 메인에 비해 뒤쳐지는 문제가 있는데 그렇지 않게
하려면 구조를 어떻게 가져가야할까툐" (English: the MCP server and such fall behind `main`; which
structure avoids that). The orchestrating session recommended this direction, and the owner
answered "네 추천대로" (English: yes, as recommended):

1. The server and the skill move here, as `packages/mcp` beside `packages/cli`.
2. The server uses the compiler of the project, and falls back to a bundled one.
3. The skill's reference texts are generated from the compiler's own texts where those exist.
4. The extension and the site keep their repositories.

### One example

The MCP configuration of a user does not change:

```json
{ "mcpServers": { "typeshade": { "command": "npx", "args": ["-y", "@typeshade/mcp"] } } }
```

The shader `ramp.shade.ts`:

```ts
"use typeshade"

export function ramp(x: f32): f32 {
  let acc = 0.
  for (let i = 0; i < 4; i++) {
    acc += x * i
  }
  return acc
}
```

**Before**, observed on 2026-12-23 with `check` of `@typeshade/mcp@0.2.0` from npm, the latest
version. Its server info says `Bundles the TypeShade compiler 0.1.0 (6cc14c4e9).`

```text
ramp.shade.ts: 1 error

error TS8003 [typeshade] ramp.shade.ts:6:12
  Type mismatch: cannot * f32 and i32 — no implicit int/float conversion. Cast explicitly: f32(intVal) or i32(floatVal) / u32(floatVal).
    6 |     acc += x * i
      |            ^^^^^
```

The answer is wrong for `main`: the compiler at `d11ea242` accepts the file. The same server
source, built over that commit, answers `No problems: ramp.shade.ts`.

**After**, proposed. A project with a loadable compiler gets that compiler's answer, and the last
line names it:

```text
No problems: ramp.shade.ts
compiler: typeshade 0.1.0 of this project (node_modules/typeshade)
```

A project without one gets the bundled compiler, and the reason:

```text
No problems: ramp.shade.ts
compiler: typeshade 0.1.0 (d11ea242) bundled with @typeshade/mcp 0.3.0; no node_modules/typeshade here
```

The version strings are examples. No version of the after state exists.

### D1. Layout

The split is the one of `@typeshade/cli` (change 0204, D3): the code that knows TypeShade is in the
compiler package, and the second package starts it.

| Path                    | Holds                                                                                                                               |
| ----------------------- | ----------------------------------------------------------------------------------------------------------------------------------- |
| `src/mcp/`              | What each tool does: today's `tools`, `run`, `vocabulary`, `workspace`, `documents`, `format`, `text`, `errors`                     |
| `typeshade/mcp`         | A new subpath over `src/mcp/`. It takes a file system and arguments, and returns text. It imports no MCP SDK, zod or `node:` module |
| `packages/mcp/`         | `@typeshade/mcp`: stdio, the MCP SDK, the tool schemas, the file system, the choice of the compiler, the bundle, the README         |
| `packages/mcp/skills/`  | The skill. `packages/mcp/` is also the root of the Claude Code plugin (D6)                                                          |
| `src/language-service/` | `DocumentSync`, which the tsserver plugin and the server both use                                                                   |

The code does not move unchanged. A review copied it into a scratch tree and compiled it with this
repository's `tsconfig.json`:

- `workspace.ts` and `documents.ts` import `node:fs`, `node:path` and `node:crypto`. The library
  build refuses them. So `typeshade/mcp` declares a file-system interface (read, real path, kind,
  list, hash), and `packages/mcp` implements it. That interface is part of the contract.
- `documents.ts` of the tsserver plugin names `ts.IScriptSnapshot`, which TypeScript 7.1 does not
  have. `SyncHost` declares its own snapshot type.
- The stricter compiler options report more than 20 errors.

`DocumentSync` is today `packages/tsserver-plugin/src/documents.ts`, and the server imports it by a
relative path. It moves here and becomes an export of `typeshade/language-service`, so that one
source serves both.

`./mcp` goes into `NOT_API_SUBPATHS` of `src/api-subpaths.ts`, as `./cli` is. It is a contract
between `@typeshade/mcp` and a compiler. Unlike `./cli`, the two can have different versions. So the
`package.json` of `typeshade` holds a contract number, `"typeshadeMcpContract": 1`, and a test
holds the shape that the number names.

The compiler gains no runtime dependency. The MCP SDK and zod are dependencies of `packages/mcp`.

### D2. Which compiler answers

1. For a file, resolve `typeshade/mcp` from the directory of the file, as `packages/cli/src/bin.js`
   resolves `typeshade/cli` from the working directory.
2. Load it when its contract number is one that the server knows.
3. Otherwise use the bundled compiler, and give the reason in the answer.
4. For a call with no file (`docs`, `check` with source text, the ambient resource), resolve from
   the first root.

The server reads the contract number from the installed `package.json` before it loads any code.
The reasons of step 3 are these:

- no `typeshade` is installed above the file;
- the installed version has no contract number (each version before this change);
- it is a source install: the subpath resolves to a `.ts` file, which Node does not run reliably;
- its contract number is unknown, and the answer names `@typeshade/mcp@latest`;
- the load failed, and the answer gives the error.

Further rules:

- A published build holds no commit. So the line of a project compiler names its version and its
  path, not a commit.
- The server keeps one language service for each compiler install. `references` searches the files
  that resolve to the same install. A `check` of a directory groups its files the same way.
- A version difference never stops the server. The command of change 0204 stops, because its two
  packages have one version. The server has its own version (D4).
- The server reads the `package.json` version of an install at each call. When it differs from the
  loaded one, the answer says to restart the server. Node does not unload a module.
- `--bundled-compiler` turns step 1 off.
- The handshake names the server and the bundled compiler, as today. No file is known at that time.

The direction said "as `@typeshade/cli` does through its peer dependency". The server takes the
order of the CLI (the project first) and declares no peer dependency. npm installs a peer, and the
`typeshade` on npm is the placeholder `0.0.0` (OD-6). The bundle does the work of the peer.

**What runs today.** Until a `typeshade` with `typeshade/mcp` is installed from a packed tarball or
from npm, the bundled compiler runs. A source install (radiance, TypeNN) keeps the bundled one.

**Risk.** Step 1 runs code of the project. Today the server's own code only reads files. After this
change, any tool call, `docs` and the ambient resource included, can load the project's
`node_modules/typeshade`. Three facts set the size of the risk:

- The server marks each tool `readOnlyHint: true`, so a client can approve a call without asking.
  The server still writes nothing, and the hint stays.
- A user types `npx typeshade check` (change 0204, D4). An agent calls `check` by itself.
- The exposure exists already in one form: `npx -y @typeshade/mcp`, started in a project, runs a
  `node_modules/@typeshade/mcp` that the project holds. A review reproduced it. This change widens it.

See Question 1.

### D3. The bundle

`packages/mcp` has a build, unlike `packages/cli`: `bun build` into `dist/index.js`. It bundles the
server and the compiler's source. `typescript` 7.1.2, `@modelcontextprotocol/server` and `zod` stay
dependencies, as today: the SDK's build inlines code whose license notices a second bundle would
drop (`docs/agents.md` section 3.6 of vscode-typeshade). A test holds the `typescript` version
equal to the compiler's.

Measured on 2026-12-23, `npm pack` of the current package at pin `20489def`: 1.0 MB packed, 4.7 MB
unpacked, 5 files. `typescript` adds its native program for the machine (30 MB on linux-x64).
At `d11ea242`,
`bun build` of the same entry gives 4.83 MB. The new tarball also holds the skill, 160 KB unpacked.

### D4. Version

`@typeshade/mcp` keeps its own version. The next one is `0.3.0`.

The number of `typeshade` is not available. npm holds `@typeshade/mcp` 0.1.0, 0.1.1 and 0.2.0,
and `typeshade` publishes 0.1.0 first (OD-15). Question 2.

Each release of the compiler also releases `@typeshade/mcp`, built from the same commit. As for the
other two packages, the publish job skips a version that npm holds with the same content, so that a
failed release can run again. It stops before any upload when npm holds the version with other
content. Cost: a compiler release needs a new version in `packages/mcp`. `--version`, the server
info and each answer name both numbers.

**Release cadence.** A move does not update a user. Only a release does. The agent releases when the
language that `main` accepts differs from the last release: a merged change with a new rule, form,
code or name. It releases at most once a week, and also with each compiler release. Question 4.

### D5. Publication

`.github/workflows/publish.yml` publishes all three packages. It has two triggers:

| Trigger                 | Publishes                                       |
| ----------------------- | ----------------------------------------------- |
| A GitHub release `v<x>` | `typeshade`, `@typeshade/cli`, `@typeshade/mcp` |
| A pushed tag `mcp-v<y>` | `@typeshade/mcp` alone                          |

The second trigger stays because the compiler has no release yet. The owner decided on 2026-09-23
that `@typeshade/mcp` publishes before the compiler (`docs/agents.md` section 8 of
vscode-typeshade). A GitHub release with a new `mcp-v` tag raises both events, so the release path
skips a tag that begins `mcp-`.

`publish.yml` needs these edits:

- `verify` and each job of a release get a condition, so that a release tagged `mcp-` runs nothing.
- The tag path checks that the tag is `mcp-v` and the version of `packages/mcp`.
- The tag path does not pack, require or publish `typeshade` and `@typeshade/cli`. Today the job
  stops when `@typeshade/cli` is not on npm, and it is not there.
- Both paths check out the whole history and check that the commit is on `main`.
- The one job of today, which installs dependencies while it holds `id-token: write`, splits as
  today's `publish-mcp.yml` does. One job builds, packs and tests the installed tarball with no
  credential. The job with the credential installs nothing and uploads those bytes.

**The owner registers trusted publishing.** npm allows up to 10 publishers for one package. A
connection cannot be edited, and a new one expires when no publish validates it within 2 days
(<https://docs.npmjs.com/trusted-publishers>, read 2026-12-23). So do these steps only when the
`0.3.0` tag is ready to push:

1. Sign in to npmjs.com as `su.noh`.
2. Open <https://www.npmjs.com/package/@typeshade/mcp/access>.
3. Under **Trusted publisher**, click **Add trusted publisher**.
4. Choose **GitHub Actions**.
5. Enter `typeshade` as the organization.
6. Enter `typeshade` as the repository.
7. Enter `publish.yml` as the workflow filename.
8. Leave the environment empty.
9. Check **Allow npm publish**.
10. Save, and confirm with the second factor.
11. Say so in the conversation.
12. The agent runs the dry run of `publish.yml` on the version commit, then pushes the tag.
13. After `0.3.0` shows `trustedPublisher` in the registry, delete the connection for
    `typeshade/vscode-typeshade` and `publish-mcp.yml`. This deletion cannot be undone; a new
    connection replaces it.

There is no token fallback: `NPM_ACCESS_TOKEN` of this repository covers `typeshade` only. The
first registration of `@typeshade/mcp` in vscode-typeshade never authenticated and had to be made
again (`docs/agents.md` section 6 there). A dry run that shows a refused exchange means the same
steps again. `RELEASING.md` section 0 says that the publisher of `typeshade` asked for a publish
before 2026-12-08. npm still holds `0.0.0` only, so that connection has probably expired (inferred,
not checked).

### D6. The Claude Code plugin

A user installed the plugin with `/plugin marketplace add typeshade/vscode-typeshade` and
`/plugin install typeshade@typeshade`. Both commands keep working, and no user has to act.

The marketplace file stays in vscode-typeshade. The names stay, so the install id stays
`typeshade@typeshade`. This repository gets no second marketplace file, since Claude Code holds one
marketplace for each name. The source of the one entry changes twice:

1. At M1, to the last commit of vscode-typeshade that holds the plugin. The skill then matches
   `@typeshade/mcp@0.2.0`, which npm serves until M2:

   ```json
   {
     "source": "git-subdir",
     "url": "https://github.com/typeshade/vscode-typeshade.git",
     "path": "plugins/typeshade",
     "sha": "<the 40-character commit>"
   }
   ```

2. At M2, after `0.3.0` is on npm, to the package itself:

   ```json
   { "source": "npm", "package": "@typeshade/mcp" }
   ```

With the npm source, one upload releases the skill and the server. No branch and no write permission
are needed. `packages/mcp/` holds `.claude-plugin/plugin.json`, `.mcp.json` and `skills/`, and its
`files` list ships them. Claude Code runs no install script of the package, and installs no
dependency where the package has no lockfile. The plugin needs neither: its server entry stays
`npx -y @typeshade/mcp`.

- The plugin's `version` equals the version of `packages/mcp`, and a test holds it. The manifest
  version decides whether an installed plugin updates.
- Auto-update is off by default for a third-party marketplace. A user who does not update keeps the
  cached 0.2.0 skill. The server entry is unpinned, so it still starts the newest server.

Source: <https://code.claude.com/docs/en/plugins/marketplace-reference.md> and
<https://code.claude.com/docs/en/plugins/loading.md>, read 2026-12-23. The documents do not say
what an installed user sees when only the source of an entry changes. Validation items 7 and 8
measure it.

### D7. What the skill can generate

The skill is five files of 160,204 bytes. About 31 KB of that is the padding of Markdown tables. The
counts below are of the text without the padding, 129,463 bytes.

| Part                                           | Bytes   | Source today                             | After this change                 |
| ---------------------------------------------- | ------- | ---------------------------------------- | --------------------------------- |
| Code and name columns of the diagnostics table | 1,006   | `src/compiler/ts/codes.ts`               | Generated                         |
| GLSL and HLSL name table                       | 700     | `FOREIGN_NAMES`                          | Generated                         |
| Table of types and resources                   | 1,342   | The ambient library (OD-20)              | Generated where it holds the text |
| Code of the four complete shaders              | 3,476   | `examples/gallery/`, close but not equal | Generated from the examples       |
| "Typical cause" and "Fix" of 52 codes          | 9,048   | A second table, for 33 codes (below)     | Question 3                        |
| All other prose                                | 113,891 | None                                     | Written by hand                   |

Today's sources cover 6.5 KB, or 5%. With the cause and fix texts in the compiler, the share is 12%.
`language.md` condenses the surface document and cannot be copied from it. `host.md` has no source.

`docs/language-service-api.md` holds a table of codes with a description of its own, for 33 of the
52 codes. Question 3 makes one source for both tables, so that no third copy appears.

A generator writes the parts, and a test fails when a committed part differs from its source. The
hand-written rest is held as today: each `"use typeshade"` block compiles, each code is listed, and
each foreign name matches. A test cannot show that a sentence of prose is true.

### D8. The move in vscode-typeshade

The rule: at no moment do two branches hold a source of the package that can change and be released.
The files exist in both `main` branches between two merges.

1. Merge in vscode-typeshade: delete `publish-mcp.yml`. Record the commit of `main`.
2. Merge here: `src/mcp/`, `packages/mcp/`, `DocumentSync` and the tests (milestone M1).
3. Merge in vscode-typeshade, at once after step 2, one pull request:
   - move the compiler pin to the commit of step 2;
   - import `DocumentSync` from the pin, and delete `documents.ts` and its test;
   - delete `packages/mcp-server/`, `plugins/` and `docs/agents.md`;
   - point the marketplace entry at the commit of step 1 (D6);
   - update `README.md`, `CLAUDE.md`, the build, type check, test and lock files.
4. Move the open issue vscode-typeshade #81 (the server ends when the system blocks the native
   TypeScript program) to this repository.

From step 1 until the registration of M2, nobody can release `@typeshade/mcp`. A fix such as #81
waits. A tag on an old commit of vscode-typeshade would still run its workflow, until the owner
deletes that publisher (D5, step 13). So push no `mcp-v` tag there.

Step 3 needs a pin move, and the pin of vscode-typeshade is behind (below). Another session repairs
the pin workflow. That work is a prerequisite of step 3.

vscode-typeshade #84 asked for the bundled compiler version in the server info. #85 delivered it in
0.2.0, and the issue is closed. D4 keeps it.

### D9. Texts that place these in the other repository

| Text                                                       | Change                                                                    |
| ---------------------------------------------------------- | ------------------------------------------------------------------------- |
| `docs/language-service-api.md`, section 1                  | The MCP adapter is here. The extension and the Language Server stay there |
| `docs/language-service-api.md`, section 9                  | Add `typeshade/mcp` and `@typeshade/mcp`                                  |
| `docs/language-service-api.md`, section 5                  | It places the MCP server in vscode-typeshade: place it here               |
| `docs/language-service-api.md`, section 10, items 9 and 12 | They say that no MCP adapter exists: correct both                         |
| `src/language-service/check.ts`, a doc comment             | "the MCP server of this repository"                                       |
| `docs/agents.md` of vscode-typeshade                       | Moves here as `docs/agents.md`, with sections 1 and 6 rewritten           |
| `typeshade.github.io`: `en.ts`, `ko.ts`, `links.ts`        | The repository of the server, and the README link, which would break      |
| Proposals 0197 and 0205                                    | Unchanged. Each states a fact of its date                                 |

## Why

Facts, measured on 2026-12-23:

| Fact                                                                                                                                         | Evidence                                                                                                 |
| -------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------- |
| The pin of vscode-typeshade is 291 commits behind `main`                                                                                     | `git rev-list 20489def..d11ea242`. The session that asked for this proposal counted 288 earlier that day |
| Its pin pull request #71 is open since 2026-12-21, with no assignee                                                                          | Pull request list                                                                                        |
| No pin merged from 2026-10-27 (#64) to 2026-12-21 (#68). #63 and #67 were closed unmerged. Then #68, #75, #79 and #83 moved it in three days | `git log -- vendor/typeshade`                                                                            |
| `@typeshade/mcp` had 0.1.0 and 0.1.1 on 2026-09-23, then 0.2.0 on 2026-12-23                                                                 | npm registry                                                                                             |
| `typeshade` on npm is `0.0.0`, and `@typeshade/cli` is not there                                                                             | npm registry                                                                                             |
| `downstream.yml` tests TypeNN only                                                                                                           | The workflow file                                                                                        |

Two causes make the server fall behind:

1. The server is in a repository that no compiler pull request tests.
2. A user's version is fixed at a release.

This change removes the first cause. It does not remove the second. The example above is the second:
0.2.0 was published that day, from a compiler one day older. The release cadence of D4 answers it,
and D2 removes it for a project that installs a compiler.

The first cause has broken no test so far. The 96 tests of the server and the skill pass at pin
`20489def` and on the compiler at `d11ea242`. Its effect so far is the pin: a release from
vscode-typeshade needs a pin move first, and pins stopped for eight weeks.

Alternatives:

- **Keep the repository, and automate the pin move and the release on a schedule.** It costs less
  than this change and cures the release lag as well as D4 does. A compiler pull request would still
  merge without the server's tests, and D2 would still need the tool code in the compiler or the
  last alternative below. The owner approved the move.
- **Test the server from the compiler's CI, with no move.** Another session does this for the
  extension. A change that breaks the server then needs two merges in two repositories.
- **A repository for the server alone.** The same problem with one more repository.
- **Load the public subpaths of the project's compiler** (`typeshade`, `typeshade/debug`,
  `typeshade/language-service`) from a server that holds the tool code. Each export change could
  break an old or a new project with no test. D1 ships the tool code with the compiler that it
  calls.

## Owner's decisions

- **OD-1.** A `"use typeshade"` file is read by TypeShade's own compiler. The server gives an agent
  that reading.
- **OD-3.** The language does not grow. A user's configuration does not change.
- **OD-4.** This proposal shows an example before and after.
- **OD-6.** Nothing is released, so the move owes no warning release.
- **OD-14.** Publishing and the deletion of a publisher cannot be undone, so the owner sees them.
- **OD-15.** `typeshade` 0.1.0 is published later, so D4 does not change its number.
- **OD-20.** The ambient library's TSDoc is a source for D7.

The proposal reverses no entry.

## Why the compiler cannot do it

Not applicable: the proposal adds no author-facing name, rule, diagnostic code or surface form. It
moves a tool, and adds two exports for hosts, `DocumentSync` and `SyncHost`.

## What it touches

- **exports.** `DocumentSync` and `SyncHost` join `./language-service`. `src/__api__/surface.md`
  changes.
- **`package.json`.** A `./mcp` subpath, the contract number, and development dependencies for the
  server's tests.
- **The gates of a new directory.** A row `mcp` in `scripts/code-shape/layer-order.json` and the
  matching zone in `bunfig.toml`; without the row the layer test passes without a check. An
  `exclude` line of `tsconfig.json` for the fixtures. A build of `packages/mcp` in the unit shards.
- **`src/mcp/`.** The moved code follows the rules of `src/`. `tools.ts` (485 lines) and `run.ts`
  (412 lines) are over the limit of 400, so each splits. The comments go (CLAUDE.md, Comments).
- **`.github/workflows/publish.yml` and `RELEASING.md`.** D5.
- **Documents.** D9, `README.md` (how to install the server and the plugin), `AGENTS.md`.

### Tests that move

| From vscode-typeshade                   | Lines | To                      | Rewrite                                                    |
| --------------------------------------- | ----- | ----------------------- | ---------------------------------------------------------- |
| `mcp-server/src/tools.test.ts`          | 584   | `src/mcp/`              | A test file system                                         |
| `mcp-server/src/fixtures.ts`            | 275   | `src/mcp/`              | None expected                                              |
| `mcp-server/src/vocabulary.test.ts`     | 21    | `src/mcp/`              | It imports a helper of the tsserver plugin                 |
| `mcp-server/src/server.test.ts`         | 212   | `packages/mcp/src/`     | It imports fixtures of `src/mcp/`, and needs a build       |
| `mcp-server/src/skill.test.ts`          | 219   | `packages/mcp/src/`     | Paths. The marketplace check stays in vscode-typeshade     |
| `tsserver-plugin/src/documents.test.ts` | 135   | `src/language-service/` | It uses classic `typescript` and two helpers of the plugin |

### CI cost

Measured on 2026-12-23 on a 4-core Linux container, Bun 1.5.0 (`.bun-version`), compiler at
`d11ea242`, three runs:

| What                                                       | Time           |
| ---------------------------------------------------------- | -------------- |
| `bun test` of the four server and skill files, 96 tests    | 9.0 to 10.1 s  |
| `bun build` of the server                                  | 0.2 s          |
| The same tests under vitest, as vscode-typeshade runs them | 12.6 to 14.3 s |

The tests ran in vscode-typeshade after a `bun install` in its compiler submodule, with no source
change. For scale, the three unit shards of one pull request run here took 331, 450 and 763 s (run
`51253943766`). The expected cost is about 10 s of test time for each compiler pull request. The
time on a GitHub runner is not measured.

### Milestones

Each one stands alone.

| Milestone | Delivers                                                                          | A user gets                                  |
| --------- | --------------------------------------------------------------------------------- | -------------------------------------------- |
| M1        | D8, D9. The server and skill are tested on each pull request                      | No change: server 0.2.0 and its skill        |
| M2        | D5, the owner's registration, `0.3.0`, the npm plugin source, the release cadence | A server and a skill of the current compiler |
| M3        | D2: the project's compiler, and the compiler line in each answer. `0.4.0`         | The answers of the installed compiler        |
| M4        | D7: the generator and its test                                                    | Reference texts that follow their sources    |

Required validation:

1. `bun test` of the moved files, each on the same source as before the move.
2. The packed tarball, installed into an empty directory, passes `server.test.ts`.
3. D2: a test for each reason of step 3, and one that loads a project compiler.
4. A fixture install with another contract number runs none of its code and says why.
5. `--bundled-compiler` loads nothing from the project.
6. The dry run of `publish.yml`, on each of its two paths.
7. Before D8 step 3 merges: install the plugin from the current marketplace, change the entry on a
   branch, update, and record what the user sees.
8. Before M2 moves the entry: `claude plugin validate`, and one real install from the npm source.

### Draft impact estimate

- Technical work: M1 is more than a move. It adds the file-system interface, the snapshot type,
  the strictness fixes, two file splits, the removal of comments and the test rewrites. M3 is new
  code. No duration is estimated.
- Compatibility: a user's configuration and commands do not change. Each answer gains one line at
  M3.
- Bundle sizes of the browser packages: no change expected, since `src/mcp/` is in none. Not
  measured.
- Downstream: vscode-typeshade (D8) and typeshade.github.io (D9), read at `2c4125ca` and `bca2134`.

### Questions for the owner

1. **Load the compiler of the project by default.**
   - Recommendation: yes, with `--bundled-compiler` to turn it off.
   - Reason: it is the direction you approved.
   - Risk: an agent's tool call in a hostile repository runs that repository's code, and a client
     can approve the call without asking. The other choice is to load it only with a flag. Most
     users then keep the bundled compiler.
   - Can be undone: yes, by a later release.
2. **The version of `@typeshade/mcp`.**
   - Recommendation: its own number, `0.3.0` next.
   - Reason: npm holds 0.2.0, and the compiler's first release is 0.1.0 (OD-15).
   - Risk: a user reads two numbers. The other choice makes the compiler's first release 0.3.0 or
     later.
   - Can be undone: a published number cannot.
3. **One source for the cause and fix texts of the diagnostics (9 KB).**
   - Recommendation: a table in the compiler, one entry for each code, which generates the skill's
     table and the table of `docs/language-service-api.md`.
   - Reason: two hand-written tables exist today, and a new code fails a test until it has a text.
   - Risk: more text in `src/`. A test cannot show that a text is true. The other choice keeps both
     tables by hand.
   - Can be undone: yes.
4. **When `@typeshade/mcp` is released, and who decides each time.**
   - Recommendation: a standing approval. The agent pushes the `mcp-v` tag by the cadence of D4, and
     reports each release after it.
   - Reason: a release that waits for a question is how a user falls behind.
   - Other choices: you say yes to each release; or releases only with compiler releases, of which
     none exists yet.
   - Risk: a wrong release is public before you see it.
   - Can be undone: no. A published version stays.

### Independent review record

Two Claude agents that did not write the proposal reviewed `5e85d388` on 2026-12-23: one Opus, one
Sonnet. Both were read-only. Neither installed the plugin or ran `publish.yml`.

| #   | Severity  | Finding                                                                                                  | Answer                                                            |
| --- | --------- | -------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------- |
| 1   | Blocking  | `src/mcp/` cannot be built from the files as they are.                                                   | Fixed: D1 and the estimate.                                       |
| 2   | Blocking  | M1 gave new users the skill of `main` with the server 0.2.0.                                             | Fixed: D6 pins the entry to a commit until M2.                    |
| 3   | Blocking  | The byte counts of D7 held table padding, and a second table of codes exists.                            | Fixed: D7 and Question 3.                                         |
| 4   | Blocking  | The example shows release lag, which a move does not cure. Releases had no cadence after M4.             | Fixed: Why, D4 and Question 4.                                    |
| 5   | Blocking  | typeshade.github.io names the other repository and links its README.                                     | Fixed: `downstream` and D9.                                       |
| 6   | Important | A branch for the plugin needs write permission. The npm plugin source needs none.                        | Fixed: D6.                                                        |
| 7   | Important | The stop before upload broke the re-run of a half release, and binds a compiler release to a new number. | The first is fixed. The second is kept and stated as a cost (D4). |
| 8   | Important | The contract number was read by running the code.                                                        | Fixed: D1 and D2.                                                 |
| 9   | Important | A linked source install fails with an unclear error.                                                     | Fixed: D2 detects a `.ts` target.                                 |
| 10  | Important | The test list, the layer policy, the `publish.yml` edits and two doc sections were incomplete.           | Fixed: What it touches, D5, D9.                                   |
| 11  | Important | The risk of Question 1 was understated, and one part of it exists already.                               | Fixed: D2 and Question 1.                                         |
| 12  | Important | Between D8 step 1 and M2 nobody can release.                                                             | Kept: stated in D8. The gap ends with the registration.           |
| 13  | Minor     | 307 commits and the pin history were wrong; Bun 1.4.5 was not the pinned version; no dry run.            | Fixed: 291, #83, measured again on 1.5.0, D5 step 12.             |

To the five questions of `README.md`: an author learns nothing new. A user sees a second version
number and one more line in each answer. Neither reviewer found a reversed entry. Nothing that a
user has today is removed.

### Approval and plan record

This record does not yet apply. Acceptance requires the owner's answers and the merge of this
proposal as `accepted`.

### Configuration and validation record

This record does not yet apply. Delivery requires the validation items above, with the commit,
the tool versions and the results.

## What it owes downstream

- **vscode-typeshade.** D8. `docs/design.md` keeps the editor design and loses its statements about
  the server. The extension's own tests of `DocumentSync` behaviour through tsserver stay.

Status: not started.
