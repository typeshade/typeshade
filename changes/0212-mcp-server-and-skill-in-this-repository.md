---
id: "0212"
title: The MCP server and the agent skill live in this repository and are tested with the compiler
status: accepted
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

| Field                         | Record                                                                                                                                                            |
| ----------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Identity and status           | Change proposal `0212`, `status: accepted`. The front matter is the identity and lifecycle authority.                                                             |
| Date and attribution          | Drafted 2026-12-23 UTC by a Claude agent. Revised the same day with the owner's answers. Attribution is not approval.                                             |
| Applicability / Effectivity   | A new `packages/mcp/`, a new `src/mcp/`, `src/language-service/`, `.github/workflows/publish.yml`, `RELEASING.md` and vscode-typeshade. No shader output changes. |
| Review baseline               | `typeshade/typeshade` `main` at `d11ea242`. `typeshade/vscode-typeshade` `main` at `2c4125ca`, whose compiler pin is `20489def`.                                  |
| Review and revision authority | Pull request #3031. Git records revisions. The owner's answers below and the merge of the pull request record the decisions.                                      |

## What changes

`@typeshade/mcp` and the TypeShade agent skill move from vscode-typeshade to this repository. The
server answers with the compiler that is bundled in it, as today. The VS Code extension, the
tsserver plugin and the site keep their repositories.

Loading the compiler that a project installed is **deferred** (D2). It is not part of this
acceptance.

The owner asked on 2026-12-23: "mcp 라던가 그런게 메인에 비해 뒤쳐지는 문제가 있는데 그렇지 않게
하려면 구조를 어떻게 가져가야할까툐" (English: the MCP server and such fall behind `main`; which
structure avoids that). The orchestrating session recommended this direction, and the owner
answered "네 추천대로" (English: yes, as recommended):

1. The server and the skill move here, as `packages/mcp` beside `packages/cli`.
2. The server uses the compiler of the project, and falls back to a bundled one. The owner's
   answer to Question 1 deferred this item later the same day.
3. The skill's reference texts are generated from the compiler's own texts where those exist.
4. The extension and the site keep their repositories.

### One example

The MCP configuration of a user does not change:

```json
{
  "mcpServers": {
    "typeshade": { "command": "npx", "args": ["-y", "@typeshade/mcp"] }
  }
}
```

The shader `ramp.shade.ts`:

```ts
"use typeshade";

export function ramp(x: f32): f32 {
  let acc = 0;
  for (let i = 0; i < 4; i++) {
    acc += x * i;
  }
  return acc;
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

**After**, proposed. A release built from `main` accepts the file, and the server info names the
commit of the bundled compiler:

```text
No problems: ramp.shade.ts
```

```text
Bundles the TypeShade compiler 0.1.0 (d11ea242).
```

The version strings are examples. No version of the after state exists.

### D1. Layout

The split is the one of `@typeshade/cli` (change 0204, D3): the code that knows TypeShade is in the
compiler package, and the second package starts it.

| Path                    | Holds                                                                                                           |
| ----------------------- | --------------------------------------------------------------------------------------------------------------- |
| `src/mcp/`              | What each tool does: today's `tools`, `run`, `vocabulary`, `workspace`, `documents`, `format`, `text`, `errors` |
| `packages/mcp/`         | `@typeshade/mcp`: stdio, the MCP SDK, the tool schemas, the file system, the bundle, the README                 |
| `packages/mcp/skills/`  | The skill. `packages/mcp/` is also the root of the Claude Code plugin (D6)                                      |
| `src/language-service/` | `DocumentSync`, which the tsserver plugin and the server both use                                               |

`packages/mcp` imports `src/mcp/` by a relative path, and its build bundles it (D3). This change
adds no `exports` subpath and no contract number to `typeshade`. Both served D2 only, and nothing
would read them. `src/api-subpaths.ts` does not change.

The code does not move unchanged. A review copied it into a scratch tree and compiled it with this
repository's `tsconfig.json`:

- `workspace.ts` and `documents.ts` import `node:fs`, `node:path` and `node:crypto`. The library
  build refuses them. So `src/mcp/` declares a file-system interface (read, real path, kind, list,
  hash), and `packages/mcp` implements it. `src/cli/` does the same with `CliHost`. The path
  operations of `workspace.ts` are a pure module, as `src/cli/paths.ts` is, or part of the
  interface.
- `compiler.ts` of the server re-exports the bare names `typeshade`, `typeshade/debug` and
  `typeshade/language-service`. In `src/mcp/` those become relative imports, so that the layer
  policy sees them.
- `documents.ts` of the tsserver plugin names `ts.IScriptSnapshot`, which TypeScript 7.1 does not
  have. `SyncHost` declares its own snapshot type.
- The stricter compiler options report more than 20 errors.

`DocumentSync` is today `packages/tsserver-plugin/src/documents.ts`, and the server imports it by a
relative path. It moves here and becomes an export of `typeshade/language-service`, so that one
source serves both.

The compiler gains no runtime dependency. The MCP SDK and zod are dependencies of `packages/mcp`.
The `typeshade` tarball holds `src/mcp/`, as it holds all of `src/`, although no export reaches it.

### D2. Which compiler answers: the bundled one (loading the project's compiler is deferred)

The server answers with its bundled compiler, as 0.2.0 does. It loads no code of the project. No
answer gains a line, and the server gets no `--bundled-compiler` option.

**Deferred: load the compiler of the project.** The owner answered on 2026-12-23 (Question 1). The
reasons:

- A tool call in a hostile repository would run that repository's code without a question. The
  server marks each tool `readOnlyHint: true`, so a client can approve a call without asking.
- There is almost no use for it before `typeshade` is on npm. npm holds the placeholder `0.0.0`
  (OD-6).

**What brings it back:** a new answer of the owner. An amendment of this proposal then states the
design and its validation before any implementation. Do not implement it from this text.

The draft design, kept as a record for that amendment:

1. Resolve a `typeshade/mcp` subpath from the directory of the file, as `packages/cli/src/bin.js`
   resolves `typeshade/cli`.
2. Read a contract number from the installed `package.json` before any code of it is loaded.
3. Load it when the server knows the number. Otherwise use the bundled compiler and say why.
4. Keep one language service for each compiler install, and give a way to turn step 1 off.

One exposure exists with or without this item. `npx -y @typeshade/mcp`, started in a project, runs
a `node_modules/@typeshade/mcp` that the project holds. A review reproduced it.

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

**The release of `0.3.0` moves users from TypeScript 5 to 7.1.** `@typeshade/mcp@0.2.0` on npm
depends on `typescript` `>=5.0.0 <6`. vscode-typeshade #79 moved its `main` to 7.1.2 after that
release. vscode-typeshade #81 reports that on 7.1 the server exits when the system refuses to run
TypeScript's native program. So **#81 is fixed before the `mcp-v0.3.0` tag** (M2): the server stays
up, and a tool that needs the compiler answers with the reason.

### D4. Version

`@typeshade/mcp` keeps its own version. The next one is `0.3.0`. The tree holds `0.2.0` through
M1, and M2 sets `0.3.0`. No path of this repository publishes the package before M2.

The number of `typeshade` is not available. npm holds `@typeshade/mcp` 0.1.0, 0.1.1 and 0.2.0,
and `typeshade` publishes 0.1.0 first (OD-15). Question 2.

Each release of the compiler also releases `@typeshade/mcp`, built from the same commit. As for the
other two packages, the publish job skips a version that npm holds with the same content, so that a
failed release can run again. It stops before any upload when npm holds the version with other
content. Cost: a compiler release needs a new version in `packages/mcp`. The server info and
`--help` name both numbers, as 0.2.0 does.

**Release cadence.** A move does not update a user. Only a release does. The owner gave a standing
approval on 2026-12-23 (Question 4). The orchestrating session releases when the language that
`main` accepts differs from the last release: a merged change with a new rule, form, code or name.
It releases at most once a week, and also with each compiler release. It reports each release after
it. A fix of the server alone is not in this trigger. A release for one needs the owner's word.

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
- `workflow_dispatch` gets an input that selects the path. Today it has `dry_run` only, so no dry
  run can reach the tag path.
- The job compares all three packages with npm before the first upload. Today it compares and
  uploads one package at a time.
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
12. The orchestrating session runs the dry run of `publish.yml` on the version commit, then pushes
    the tag.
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
what an installed user sees when only the source of an entry changes. Validation items 4 and 5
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
| "Typical cause" and "Fix" of 52 codes          | 9,048   | A second table, for 33 codes (below)     | Generated (Question 3)            |
| All other prose                                | 113,891 | None                                     | Written by hand                   |

Today's sources cover 6.5 KB, or 5%. With the cause and fix texts in the compiler, the share is 12%.
`language.md` condenses the surface document and cannot be copied from it. `host.md` has no source.

`docs/language-service-api.md` holds a table of codes with a description of its own, for 33 of the
52 codes. The owner chose one table in the compiler, with one entry for each code (Question 3). It
generates the skill's table and the table of `docs/language-service-api.md`, so that no third copy
appears. The two tables differ: the skill has a short cause and fix, and the document has a longer
meaning with rule numbers. An entry holds all three, so that neither table loses text.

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
4. Merge in typeshade/web (`apps/typeshade`), with step 3 or before it: the link to the
   server's README and the repository of the server (D9). Step 3 deletes the target of that link.
5. Move the open issue vscode-typeshade #81 (the server ends when the system blocks the native
   TypeScript program) to this repository.

From step 1 until the registration of M2, nobody can release `@typeshade/mcp`. A fix such as #81
waits. A tag on an old commit of vscode-typeshade would still run its workflow, until the owner
deletes that publisher (D5, step 13). So push no `mcp-v` tag there.

Step 3 needs a pin move, and the pin of vscode-typeshade is behind (below). Another session repairs
the pin workflow. That work is a prerequisite of step 3.

vscode-typeshade #84 asked for the bundled compiler version in the server info. #85 delivered it in
0.2.0, and the issue is closed. D4 keeps it.

### D9. Texts that place these in the other repository

| Text                                                            | Change                                                                    |
| --------------------------------------------------------------- | ------------------------------------------------------------------------- |
| `docs/language-service-api.md`, section 1                       | The MCP adapter is here. The extension and the Language Server stay there |
| `docs/language-service-api.md`, section 9                       | Add `@typeshade/mcp`                                                      |
| `docs/language-service-api.md`, section 5                       | It places the MCP server in vscode-typeshade: place it here               |
| `docs/language-service-api.md`, section 10, items 9 and 12      | They say that no MCP adapter exists: correct both                         |
| `src/language-service/check.ts`, a doc comment                  | "the MCP server of this repository"                                       |
| `docs/agents.md` of vscode-typeshade                            | Moves here. Sections 1 and 6 and each reference to that repository change |
| The server's README and the skill's `language.md`               | Each reference to a file of vscode-typeshade changes                      |
| `apps/typeshade` of typeshade/web: `en.ts`, `ko.ts`, `links.ts` | The repository of the server, and the README link, which would break      |
| Proposals 0197 and 0205                                         | Unchanged. Each states a fact of its date                                 |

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
0.2.0 was published that day, from a compiler one day older. The release cadence of D4 answers it.
The deferred item of D2 would remove it for a project that installs a compiler.

The first cause has broken no test so far. The 96 tests of the server and the skill pass at pin
`20489def` and on the compiler at `d11ea242`. Its effect so far is the pin: a release from
vscode-typeshade needs a pin move first, and pins stopped for eight weeks.

Alternatives:

- **Keep the repository, and automate the pin move and the release on a schedule.** It costs less
  than this change and cures the release lag as well as D4 does. A compiler pull request would still
  merge without the server's tests. The owner approved the move.
- **Test the server from the compiler's CI, with no move.** Another session does this for the
  extension. A change that breaks the server then needs two merges in two repositories.
- **A repository for the server alone.** The same problem with one more repository.
- **Load the public subpaths of the project's compiler** (`typeshade`, `typeshade/debug`,
  `typeshade/language-service`) from a server that holds the tool code. This belongs to the
  deferred item of D2. Each export change could break an old or a new project with no test.

## Owner's decisions

- **OD-1.** A `"use typeshade"` file is read by TypeShade's own compiler. The server gives an agent
  that reading.
- **OD-3.** The language does not grow. A user's configuration does not change.
- **OD-4.** This proposal shows an example before and after.
- **OD-6.** Nothing is released, so the move owes no warning release.
- **OD-14.** The owner sees the deletion of a publisher before it (D5, step 13). Publishing follows
  the standing approval of Question 4 and is reported after it.
- **OD-15.** `typeshade` 0.1.0 is published later, so D4 does not change its number.
- **OD-20.** The ambient library's TSDoc is a source for D7.

The proposal reverses no entry.

## Why the compiler cannot do it

Not applicable: the proposal adds no author-facing name, rule, diagnostic code or surface form. It
moves a tool, and adds two exports for hosts, `DocumentSync` and `SyncHost`.

## What it touches

- **exports.** `DocumentSync` and `SyncHost` join `./language-service`. `src/__api__/surface.md`
  changes.
- **`package.json`.** Development dependencies for the server's tests. `exports` does not change.
- **The gates of a new directory.** A row `mcp` in `scripts/code-shape/layer-order.json`
  (`core`, `compiler`, `language-service`, `debug`) and the matching zone in `bunfig.toml`; without
  the row the layer test passes without a check. `server.test.ts` in `scripts/test-groups.ts`. An
  `exclude` line of `tsconfig.json` for the fixtures. A build of `packages/mcp` in the unit shards.
- **`src/mcp/`.** The moved code follows the rules of `src/`. `tools.ts` (485 lines) and `run.ts`
  (412 lines) are over the limit of 400, so each splits. The comments go (CLAUDE.md, Comments).
- **`.github/workflows/publish.yml` and `RELEASING.md`.** D5. `RELEASING.md` also records the
  standing approval of releases, with its date and the cadence of D4.
- **D7, at M4.** A new table under `src/compiler/ts/`, in a module that `compile()` does not
  import, so that no browser bundle grows. The generator, its test, the skill's references and the
  table of codes in `docs/language-service-api.md`.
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

The six files import `vitest`, which this repository does not have, so each moves to `bun:test`.
`tools.test.ts` uses the real disk, so it gets a Node implementation of the file-system interface.
`server.test.ts` starts the server with the runtime of the test. Under Bun the compiler never takes
the native transport, which users run. So `server.test.ts` joins `NODE` of
`scripts/test-groups.ts`, and the publish job runs it under Node too.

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
time on a GitHub runner is not measured, and no run under `node --test` is measured.

### Milestones

Each one stands alone. M3 was the deferred item of D2. It is not approved, and its number is not
used again.

| Milestone | Delivers                                                                       | A user gets                                  |
| --------- | ------------------------------------------------------------------------------ | -------------------------------------------- |
| M1        | D8, D9. The server and skill are tested on each pull request                   | No change: server 0.2.0 and its skill        |
| M2        | D5, the owner's registration, #81, `0.3.0`, the npm plugin source, the cadence | A server and a skill of the current compiler |
| M4        | D7: the generator and its test                                                 | Reference texts that follow their sources    |

Required validation:

1. `bun test` of the moved files, each on the same source as before the move.
2. The packed tarball, installed into an empty directory, passes `server.test.ts`.
3. The dry run of `publish.yml`, on each of its two paths.
4. Before D8 step 3 merges: install the plugin from the current marketplace, change the entry on a
   branch, update, and record what the user sees.
5. Before M2 moves the entry: `claude plugin validate`, and one real install from the npm source.

### Draft impact estimate

- Technical work: M1 is more than a move. It adds the file-system interface, the snapshot type,
  the strictness fixes, two file splits, the removal of comments and the test rewrites. No duration
  is estimated.
- Compatibility: a user's configuration, commands and answer format do not change.
- Bundle sizes of the browser packages: no change expected, since `src/mcp/` is in none. Not
  measured.
- Downstream: vscode-typeshade (D8) and typeshade.github.io (D9), read at `2c4125ca` and `bca2134`.

### The owner's answers

The orchestrating session showed the owner the example and its recommendations on 2026-12-23, and
asked whether to accept and merge this proposal, start the implementation, and release
`@typeshade/mcp` to npm at the agent's own judgement. The owner answered: "네 추천대로 진행해주세요"
(English: yes, go ahead as recommended).

1. **Load the compiler of the project by default.** Deferred. The bundled compiler answers until
   the owner decides. The draft of this proposal recommended yes. The orchestrating session
   recommended the deferral to the owner, for the reasons in D2.
2. **The version of `@typeshade/mcp`.** Its own number, `0.3.0` next. A published number cannot be
   undone.
3. **The cause and fix texts of the diagnostics.** One table in the compiler, which generates the
   skill's table and the table of `docs/language-service-api.md`.
4. **Releases.** A standing approval. The orchestrating session releases by the cadence of D4 and
   reports each release after it. A published version stays.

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
| 8   | Important | The contract number was read by running the code.                                                        | Fixed then. Deferred with D2.                                     |
| 9   | Important | A linked source install fails with an unclear error.                                                     | Fixed then. Deferred with D2.                                     |
| 10  | Important | The test list, the layer policy, the `publish.yml` edits and two doc sections were incomplete.           | Fixed: What it touches, D5, D9.                                   |
| 11  | Important | The risk of Question 1 was understated, and one part of it exists already.                               | Fixed: D2 and Question 1.                                         |
| 12  | Important | Between D8 step 1 and M2 nobody can release.                                                             | Kept: stated in D8. The gap ends with the registration.           |
| 13  | Minor     | 307 commits and the pin history were wrong; Bun 1.4.5 was not the pinned version; no dry run.            | Fixed: 291, #83, measured again on 1.5.0, D5 step 12.             |

To the five questions of `README.md`: an author learns nothing new. Neither reviewer found a reversed entry. Nothing that a user has today is removed.
Findings 8, 9 and 11 are about the design that D2 now defers.

A third review, by an Opus agent that did not write the proposal, read `6f7eeb07` on 2026-12-23,
read-only. It found no reversed entry.

| #   | Finding                                                                   | Answer                                    |
| --- | ------------------------------------------------------------------------- | ----------------------------------------- |
| 1   | `0.3.0` would be the first release with the TypeScript 7.1 crash, #81.    | Fixed: D3 and M2.                         |
| 2   | `server.test.ts` cannot take the users' transport under Bun.              | Fixed: Tests that move.                   |
| 3   | The release approval contradicted the OD-14 line and had no lasting home. | Fixed: Owner's decisions, `RELEASING.md`. |
| 4   | The downstream section and D8 omitted typeshade.github.io.                | Fixed: D8 and What it owes.               |
| 5   | The interface of D1 and the layer row were incomplete.                    | Fixed: D1, What it touches.               |
| 6   | The references to vscode-typeshade were more than D9 said.                | Fixed: D9.                                |
| 7   | The edits of `publish.yml` were incomplete.                               | Fixed: D5.                                |
| 8   | The files of D7 were not listed, and one table would lose text.           | Fixed: D7, What it touches.               |
| 9   | Text still assumed D2.                                                    | Fixed: the review record.                 |
| 10  | The release trigger ignores a fix of the server.                          | Kept as approved: stated in D4.           |
| 11  | The tests use `vitest` and the real disk.                                 | Fixed: Tests that move.                   |
| 12  | The version during M1 was not stated.                                     | Fixed: D4.                                |

### Approval and plan record

- Decision: the owner's answers of 2026-12-23, above. Pull request #3031 records them.
- Approved scope: D1 to D9, without the deferred item of D2. Milestones M1, M2 and M4.
- Responsibilities: a Claude implementation session does M1 and M2. The orchestrating session
  merges, runs the dry runs, pushes the release tags and reports each release. The owner does the
  npm registration of D5. No session is assigned to M4 yet.
- No dates and no resource estimate are agreed.

### Configuration and validation record

This record does not yet apply. Delivery requires the validation items above, with the commit,
the tool versions and the results.

Deviations of 2026-12-23, M2 (pull request #3060):

1. `typeshade.github.io` is archived, and the site is `apps/typeshade` of typeshade/web. D8 step 4,
   D9 and "What it owes downstream" now name it; typeshade/web#98 carries step 4. Open: the front
   matter `downstream:` and `DOWNSTREAM_REPOS` in `scripts/changes.ts` still name the archived
   repository (issue #3067).
2. D5: a manual run that uploads does so only from the tag of its path, and a dry run off `main`
   warns. An upload is rehearsed first, and its tag is checked again. The publish job takes the npm
   of the Node in `.node-version` and installs nothing.

## What it owes downstream

- **typeshade/web** (`apps/typeshade`, the site). D9, at D8 step 4: the coding-agent section of
  the editor page, in English and Korean, and the link to the server's README.
- **vscode-typeshade.** D8. `docs/design.md` keeps the editor design and loses its statements about
  the server. The extension's own tests of `DocumentSync` behaviour through tsserver stay.

Status: not started.
