---
id: '0204'
title: An author installs the command from `@typeshade/cli` and runs it as `typeshade`, in place of `tshc`
status: implemented
rules:
  - '3.8'
  - '3.9'
  - '6.6'
  - '6.7'
  - '8.25'
  - '11.20'
  - '12.7'
  - '13.10'
surface:
  - 2
  - 3
  - 7
  - 54
  - 64
  - 68
  - 70
exports: []
exports-removed: []
codes: []
examples: []
names: []
downstream:
  - repo: typeshade.github.io
    what: The setup and command text, in English and in Korean. The independent review read `tshc` in content/guide/ko/the-cpu-oracle.md, content/api/ko/hostface.json and compiler-changes.md
  - repo: vscode-typeshade
    what: The first line of the host-view fixtures of `packages/tsserver-plugin/src/fixtures.ts`, comments of the MCP server, and the skill (SKILL.md, references/host.md, references/language.md, references/diagnostics.md)
  - repo: radiance
    what: It installs `typeshade` from a source archive and runs `bun --bun tshc sync` in `prepare`. Run the source entry in place of the command until `@typeshade/cli` is published (D6). The review read `tshc` in package.json, tsconfig.json, bunfig.toml, README.md and bun.lock
  - repo: typenn
    what: Not read. A code search for `tshc` on 2026-12-22 gave 0 results, and that search also missed known uses in another repository. Search the tree at the pin
  - repo: typecv
    what: Not read. The same as typenn
  - repo: typeaudio
    what: Not read. The same as typenn
---

<!-- doc-refs: skip-file — a proposal names the package and the files that it will add -->

**Document control**

| Field                         | Record                                                                                                                                                                                                            |
| ----------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Identity and status           | Proposal `0204`, status `implemented`. Implemented for this repository only: the first publication and the downstream work stay pending.                                                                          |
| Date and attribution          | Written 2026-12-22 (Asia/Seoul) by a Claude Code session at the owner's request. This attribution is not an approval.                                                                                             |
| Applicability / Effectivity   | `package.json`, `src/cli/`, a new `packages/cli/`, the diagnostic texts that name the command, the publish workflow and the documents. All targets: no emitted shader changes. The release version is unassigned. |
| Review baseline               | `main` at `3da69b4144f1531347b31dc6d169552daa885a4e`.                                                                                                                                                             |
| Review and revision authority | The pull request that adds this file. Git records revisions; the review and merge records establish decisions.                                                                                                    |

## What changes

The command moves out of the package `typeshade` into a package of its own, `@typeshade/cli`, and
its name changes from `tshc` to `typeshade`.

|                               | Before                                      | After                                            |
| ----------------------------- | ------------------------------------------- | ------------------------------------------------ |
| Install                       | `npm install -D typeshade`                  | `npm install -D typeshade @typeshade/cli`        |
| Run in a project              | `npx tshc check src/`                       | `npx typeshade check src/`                       |
| Run with nothing installed    | `npx -p typeshade tshc check src/`          | `npx @typeshade/cli check src/`                  |
| A script of `package.json`    | `"prepare": "tshc sync"`                    | `"prepare": "typeshade sync"`                    |
| A diagnostic                  | `… or run "tshc migrate" (change 0130)`     | `… or run "typeshade migrate" (change 0130)`     |
| The first line of a host view | ``… Do not edit; `tshc sync` rewrites it.`` | ``… Do not edit; `typeshade sync` rewrites it.`` |

The subcommands and their options do not change: `check`, `sync`, `init`, `migrate`, and `emit` of
change 0192 when it is implemented.

1. **D1. The package.** `packages/cli/` holds `@typeshade/cli`. Its `bin` has one entry,
   `typeshade`. npm runs the one command of a package for `npx @typeshade/cli`.
2. **D2. The package `typeshade` installs no command.** Its `bin` goes. Two packages that install
   a command of one name would compete for `node_modules/.bin/typeshade`.
3. **D3. `@typeshade/cli` is a thin start of the compiler's own command.** The code and its Node
   host stay in the package `typeshade`, in `src/cli/`, since they read internal modules of the
   front end. A new subpath, `typeshade/cli`, exports one function that runs the command. It runs
   nothing on import. The subpath is listed in `NOT_API_SUBPATHS`, as an internal contract of the
   two packages, so no public export is added. `@typeshade/cli` is a few lines of JavaScript with
   no build. `typeshade` is its peer dependency at the same version.
4. **D4. The command uses the project's compiler.** It resolves `typeshade/cli` from the working
   directory first. Only where the project has no `typeshade` does it use the copy that npm
   installed as the peer. It passes its version to the function of `typeshade/cli`, which compares
   the two versions before it does anything else. When they differ, it stops and names both
   versions, the install command and `npx @typeshade/cli@<version of the project>`. Where a
   `typeshade` is found but has no `typeshade/cli`, the command stops in the same way. Where no
   `typeshade` exists (yarn 1 installs no peer), it stops and names the install command. The
   command and the Vite plugin then read a file with one compiler.
5. **D5. `init` installs what its scripts run.** `init` adds no dependency today. After this change
   it adds `typeshade` and `@typeshade/cli` to `devDependencies`, each where it is missing, at the
   version that runs. It replaces what an earlier `init` wrote: `tshc sync --allow-empty` in
   `prepare`, and `tshc sync --allow-empty && tshc check --allow-empty` in the build and typecheck
   scripts. It also replaces a leading bare `tshc sync`, as it reads one today.
6. **D6. No second name, and a source entry for a source install.** `tshc` goes, with no alias:
   nothing is released (OD-6). A project that installs the compiler from a source archive has no
   `@typeshade/cli` before its first publication. It runs
   `bun node_modules/typeshade/src/cli/bin.ts sync`, which works today and stays. In a source
   install, `typeshade/cli` is TypeScript, which Node refuses under `node_modules`. So such a
   project runs the command with Bun after the publication too.

## Why

The owner asked for it on 2026-12-22: "tshc 말고 @typeshade/cli 이걸로" (English: "not tshc, use
@typeshade/cli"). The session showed two readings: a new package that keeps the command `tshc`, or
a new name for the command too. The owner answered: "그냥 바꾸는게 좋아보여요. 다른 라이브러리들도
그런 느낌이라" (English: "Just changing it looks good. Other libraries feel that way too").

The session inferred that the command takes the project's name, and the owner approved it on the
same day (Approval and plan record). The `bin` entries that npm gave on 2026-12-22 support the inference:

| Package            | Command       |
| ------------------ | ------------- |
| `@babel/cli`       | `babel`       |
| `@vue/cli`         | `vue`         |
| `@tailwindcss/cli` | `tailwindcss` |
| `@tauri-apps/cli`  | `tauri`       |
| `@nestjs/cli`      | `nest`        |
| `@angular/cli`     | `ng`          |

The gain is a command that looks like those of other libraries, and a short form that works with
nothing installed (`npx @typeshade/cli`). Today that form is `npx -p typeshade tshc`.

**Costs.**

1. A project that runs the command installs two packages, whose versions move together.
2. `npx typeshade check` with nothing installed stops with `could not determine executable to run`,
   since the package `typeshade` has no command.
3. The project publishes a second package.
4. In a project on an older version, `npx @typeshade/cli` fetches the newest version and stops. The
   message names the version to ask for (D4).

**What it reverses.** Change 0023 records that the maintainer named the command `tshc` on
2026-09-28. Its reason was that one word, `typeshade`, then names the package, the directive, the
language and the command. That cost returns. Change 0023 is not an entry of
`docs/owner-decisions.md`.

**Alternatives.**

1. The package `@typeshade/cli` with the command `tshc`. It changes less text. The owner chose to
   change the name.
2. The command stays in `typeshade` under the name `typeshade`. It needs one install, and
   `npx typeshade check` works with nothing installed. It has none of the three costs. It has no
   `@typeshade/cli`, which the owner asked for.
3. `@typeshade/cli` bundles a compiler. It needs no peer, and a project can then check a file with
   one compiler and build it with another.

## Owner's decisions

The proposal rests on OD-6 (nothing is released, so no alias and no warning release are owed). It
adds one thing to install, which is a cost under OD-3. It reverses no entry.

## Why the compiler cannot do it

Not applicable: the proposal adds no name, rule, diagnostic code or form that a `"use typeshade"`
file writes. It renames a command and adds a package.

## What it touches

- Rules 3.8, 3.9, 6.6, 6.7, 8.25, 11.20, 12.7 and 13.10: their text names `tshc`. What each rule
  requires does not change.
- Surface sections 2, 3, 7, 54, 64, 68 and 70: they name the command or quote a diagnostic.
- The subpath `typeshade/cli` in `package.json` and `src/api-subpaths.ts` (D3). It is no public API.
- `src/cli/`, the texts of `src/compiler/ts/` that name `tshc migrate` or `tshc sync`, and the tests
  that pin them in both halves (Rule 12.5).
- `scripts/publish-manifest.ts`, `scripts/package-smoke.mjs`, `scripts/user-journey.ts`,
  `scripts/project-init-journey.ts` and `.github/workflows/publish.yml`: two packages are packed,
  tested and published together, with `typeshade` first.
- `README.md`, `AUTHORING.md`, `SECURITY.md`, `RELEASING.md`, `docs/`, the `AGENTS.md` files and
  the items of `reqs/`.
- Not rewritten: `CHANGELOG.md` entries of the past and earlier proposals, which are records.
  Change 0192 is accepted and not implemented, so its command becomes `typeshade emit`; its record
  needs an amendment.

### Draft impact estimate

At the baseline, `git grep tshc` gives 137 files and 566 lines, records of the past included. Most
of the work is a text change. D3, D4, D5 and the publication of a second package are design work. Open
pull requests that touch a diagnostic text can conflict. Time and cost are not estimated.

**Publication.** `RELEASING.md` section 0 says that the token in CI is scoped to the package
`typeshade`, and that npm stops accepting such tokens for publishing in January 2027. That token
cannot publish `@typeshade/cli`. A trusted publisher is set on the page of a package that exists.
So the owner publishes a placeholder of `@typeshade/cli` once, and then registers the publisher, as
for `typeshade`. No package of that name exists (`E404` on 2026-12-22).

Validation needs: the packed tarballs of both packages installed in a fresh project;
`npx typeshade check` there; `npx @typeshade/cli check` in a directory with no install; `init` run
twice, and over the scripts of an earlier `init`; a project whose `typeshade` has another version (it stops); the package smoke on Linux, Windows and macOS; and the user journeys.

### Questions for the owner

The owner approved both recommendations on 2026-12-22.

1. Is the command `typeshade`? Recommended: yes, as `babel` and `vue`. The other names cost a new
   word to learn.
2. Does the package `typeshade` stop installing a command (D2)? Recommended: yes. The cost is a
   second package in each project that runs the command.

### Independent review record

One review ran on 2026-12-22, by an Opus sub-agent that did not write the proposal, on the revision
`3b736772`. It tested stub packages on a local registry with npm 10.9.9, pnpm 10.28.0, Bun 1.4.5
and yarn 1.22.22. Its verdict was: revise before the owner decides; the direction holds.

The same reviewer read the revision `510895d1` on 2026-12-22. It found no blocker, and it confirmed
that D3, D4 and D6 work with a prototype. It asked for seven corrections. The text of D4, D5, D6
and the costs now holds them, and the reviewer said that no third review is needed.

| Finding                                                                                                                  | Answer                                                                                                      |
| ------------------------------------------------------------------------------------------------------------------------ | ----------------------------------------------------------------------------------------------------------- |
| F1, blocker. radiance installs a source archive, so D2 leaves it with no command, and no published package gives it one. | Fixed: D6 and `downstream`.                                                                                 |
| F2, high. `npx @typeshade/cli` ran the compiler of the npx cache, not the project's.                                     | Fixed: D4.                                                                                                  |
| F3, high. pnpm and Bun let two versions mix, and npm stops with `ERESOLVE`.                                              | Fixed: the host stays in `typeshade` (D3), and a difference stops the command (D4).                         |
| F4, high. The pattern of `init` does not read the scripts that `init` writes, and `init` adds no dependency.             | Fixed: D5.                                                                                                  |
| F5, high. The token of CI cannot publish the second package, and its page must exist first.                              | Fixed: Publication.                                                                                         |
| F6, medium. The build of `packages/cli/` had no design.                                                                  | Fixed: no build (D3). `publish-manifest.ts` and `publish.yml` handle one package today and must handle two. |
| F7, medium. The text overstated the gain.                                                                                | Fixed: Costs.                                                                                               |
| F8, medium. The front matter was incomplete.                                                                             | Fixed. No public export is added now.                                                                       |
| F9, low. With a `bin` in both packages, the link followed the install order.                                             | Kept: it supports D2.                                                                                       |

### Approval and plan record

The session showed the owner the revised design (D1 to D6), its costs and the two questions, each
with the recommendation "yes". The owner answered on 2026-12-22: "승인" (English: "approved"). So:

1. The command is `typeshade`.
2. The package `typeshade` installs no command.

The approved scope is this document at the revision that sets `status: accepted`. The pull request
is [#2575](https://github.com/typeshade/typeshade/pull/2575). The session that wrote the proposal
implements it. The owner publishes the placeholder of `@typeshade/cli` (Publication). No dates are
agreed.

### Configuration and validation record

**Delivered configuration.** Pull request [#2739](https://github.com/typeshade/typeshade/pull/2739),
head `04705b1e`, merged as `f02faede` on 2026-12-23. The owner approved the merge on that day ("네").
The accepted revision is that of #2575 (`c9197b4a`). Both packages have version 0.1.0, and neither
is published. The amendment of change 0192 is #2943 (`5bf12e99`).

**Functional validation**, each need of the impact estimate with its result:

| Need                                                                                              | Result                                                                                                                                                                                                                               |
| ------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Both packed tarballs in a fresh project, `npx typeshade check` there, on Linux, Windows and macOS | Pass. The package smoke of CI on `f02faede`, 2026-12-23: Linux with Node 20, 22 and 24, Windows and macOS with Node 24.                                                                                                              |
| `npx` in a directory with no install                                                              | Pass with the two local tarballs: `npx -p <typeshade tarball> -p <cli tarball> typeshade check` on `e58bda99`, 2026-12-23, Linux, Node 22.24.0. The form `npx @typeshade/cli check` needs the published package and is not verified. |
| `init` run twice, and over the scripts of an earlier `init`                                       | Pass: `src/cli/init.test.ts`.                                                                                                                                                                                                        |
| A project whose `typeshade` has another version                                                   | Pass, it stops with status 2: `packages/cli/src/bin.test.ts`, `src/cli/command.test.ts`.                                                                                                                                             |
| The user journeys                                                                                 | Pass: CI on `f02faede`.                                                                                                                                                                                                              |

Every job of the CI run of `main` on `f02faede` passed. The publish workflow has not run with two
packages.

**Document audit.** On `04705b1e`, 2026-12-23: `docs:impact` was read, `docs:refs` found 0 dead
references, and Doorstop printed no warning. The word diff of `docs/language-design.md` against
`main` changes only the name of the command.

**Reviews.** Two reviews ran on `8e768c05`, and one more on `3c2577f4` after the merge of TypeScript
7.1. None found a blocker. Their findings are fixed in `0660513b` and `d6e16903`.

**Deviations and open items**, each with its disposition:

- **Closed.** D6 says that a source install runs the command with Bun as it did. Since change 0198,
  Bun starts the compiler on the TypeScript wasm build, so such a project also installs
  `@typescript/typescript-wasip1-wasm`. `README.md` and surface section 64 say so.
- **Closed.** `init` also names each script that still runs `tshc` and that it did not rewrite. The
  text of D5 does not ask for it.
- **Open.** The owner publishes the placeholder of `@typeshade/cli` and registers its trusted
  publisher before the first release (`RELEASING.md`, section 0). Until then an install after `init`
  fails, and `README.md` gives the way around it.
- **Open.** The first dry run of the publish workflow with both packages, before that release.
- **Open, not caused by this change.** Issue #2872: the command prints a stack and exits with 1 when
  the compiler cannot start.

## What it owes downstream

The front matter lists the work of each repository. The host-view fixtures of vscode-typeshade
match the compiler byte for byte, so its pin fails until they change. The searches that were not
read are open work for the pin of each repository.
