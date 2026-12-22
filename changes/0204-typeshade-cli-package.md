---
id: '0204'
title: An author installs the command from `@typeshade/cli` and runs it as `typeshade`, in place of `tshc`
status: draft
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
exports:
  - runCli
  - CliHost
exports-removed: []
codes: []
examples: []
names: []
downstream:
  - repo: typeshade.github.io
    what: The setup and command text, in English and in Korean. A code search for `tshc` on 2026-12-22 gave 0 results; search again at the pin
  - repo: vscode-typeshade
    what: The first line of six host-view fixtures of `packages/tsserver-plugin/src/fixtures.ts`, comments of the MCP server, and the skill (SKILL.md, references/host.md, references/language.md, references/diagnostics.md)
  - repo: radiance
    what: Install `@typeshade/cli` and rewrite each `tshc` command. A code search on 2026-12-22 gave 9 results; none was read
---

<!-- doc-refs: skip-file — a proposal names the package and the files that it will add -->

**Document control**

| Field                         | Record                                                                                                                                                                                                            |
| ----------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Identity and status           | Proposal `0204`, status `draft`.                                                                                                                                                                                  |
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
3. **D3. The command uses the project's compiler.** The code stays in `src/cli/`, since it reads
   internal modules of the front end. A new subpath, `typeshade/cli`, exports `runCli` and
   `CliHost`. `@typeshade/cli` holds the Node host of today's `src/cli/bin.ts` and calls it.
   `typeshade` is a peer dependency of `@typeshade/cli`, at the same version. The command and the
   Vite plugin then read a file with one compiler.
4. **D4. No second name.** `tshc` goes, with no alias. Nothing is released (OD-6).
5. **D5. `init` installs what its scripts run.** `typeshade init` writes scripts that call
   `typeshade sync` and `typeshade check`, so it adds `@typeshade/cli` to `devDependencies` when it
   is missing. It rewrites a script that runs `tshc sync`, as it reads one today.

## Why

The owner asked for it on 2026-12-22: "tshc 말고 @typeshade/cli 이걸로" (English: "not tshc, use
@typeshade/cli"). The session showed two readings: a new package that keeps the command `tshc`, or
a new name for the command too. The owner answered: "그냥 바꾸는게 좋아보여요. 다른 라이브러리들도
그런 느낌이라" (English: "Just changing it looks good. Other libraries feel that way too").

The session's inference is that the command takes the project's name. The owner has not named the
command. The `bin` entries that npm gave on 2026-12-22 support the inference:

| Package            | Command       |
| ------------------ | ------------- |
| `@babel/cli`       | `babel`       |
| `@vue/cli`         | `vue`         |
| `@tailwindcss/cli` | `tailwindcss` |
| `@tauri-apps/cli`  | `tauri`       |
| `@nestjs/cli`      | `nest`        |
| `@angular/cli`     | `ng`          |

The change also ends a cost of `tshc`. Change 0023 measured that npm refuses a package named
`tshc`, so `npx tshc` stops with `E404` where nothing is installed.

**What it reverses.** Change 0023 records that the maintainer named the command `tshc` on
2026-09-28. Its reason was that one word, `typeshade`, then names the package, the directive, the
language and the command. That cost returns. Change 0023 is not an entry of
`docs/owner-decisions.md`.

**Alternatives.**

1. The package `@typeshade/cli` with the command `tshc`. It changes less text. The owner chose to
   change the name.
2. The command stays in `typeshade` under the name `typeshade`. It needs one install, and
   `npx typeshade check` works with nothing installed. It has no `@typeshade/cli`.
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
- Exports `runCli` and `CliHost`: the new subpath `typeshade/cli` (D3).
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
of the work is a text change. D3, D5 and the publication of a second package are design work. Open
pull requests that touch a diagnostic text can conflict. Time and cost are not estimated.

A person with owner rights on npm must create the trusted publisher of `@typeshade/cli` before its
first publication. No package of that name exists (`E404` on 2026-12-22).

Validation needs: the packed tarballs of both packages installed in a fresh project;
`npx typeshade check` there; `npx @typeshade/cli check` in a directory with no install; `init` run
twice; the package smoke on Linux, Windows and macOS; and the user journeys.

### Questions for the owner

1. Is the command `typeshade`? Recommended: yes, as `babel` and `vue`. The other names cost a new
   word to learn.
2. Does the package `typeshade` stop installing a command (D2)? Recommended: yes. The cost is a
   second package in each project that runs the command.

### Independent review record

This record does not yet apply. One independent review must run before the owner decides.

### Approval and plan record

This record does not yet apply. Acceptance needs the owner's answers to the two questions.

### Configuration and validation record

This record does not yet apply. Delivery needs the evidence that the impact estimate lists.

## What it owes downstream

The front matter lists the work of each repository. The host-view fixtures of vscode-typeshade
match the compiler byte for byte, so its pin fails until they change. The searches that were not
read are open work for the pin of each repository.
