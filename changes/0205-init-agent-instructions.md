---
id: '0205'
title: tshc init tells a coding agent how to check and repair a TypeShade project
status: implemented
rules: []
surface:
  - 64
exports: []
exports-removed: []
codes: []
examples: []
names: []
downstream:
  - repo: typeshade.github.io
    what: The setup guide that names `tshc init` says that the command also writes the agent section, and names `--agents` and `--no-agents`. Not searched for this draft.
  - repo: vscode-typeshade
    what: The skill's project-setup reference names the section and `tshc init` as the way to renew it. Not searched for this draft.
---

<!-- doc-refs: skip-file — a proposal names the files and modules that it will add -->

**Document control**

| Field                         | Record                                                                                                                                                                       |
| ----------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Identity and status           | Change proposal `0205`, `status: implemented`. The front matter is the identity and lifecycle authority.                                                                     |
| Date and attribution          | Drafted 2026-12-22 UTC by a Claude agent, at the owner's request of that day. Attribution is not approval.                                                                   |
| Applicability / Effectivity   | `tshc init`: `src/cli/init.ts`, `src/cli/run.ts` and a new file under `src/cli/`. `README.md`, `AUTHORING.md` and surface section 64. No release version is assigned (OD-6). |
| Review baseline               | `origin/main` at `45ec273`.                                                                                                                                                  |
| Review and revision authority | No pull request is assigned yet. Git records revisions. The review and the merge of the pull request record the decisions.                                                   |

## What changes

`npx tshc init` also writes a short section for coding agents in the project's `AGENTS.md`.

Today the command configures the Vite plugin, the host `tsconfig`, `tsconfig.shade.json`, the scripts and `.gitignore` (change 0085). It leaves nothing that tells an agent how to check a shader, or how to repair the setup. An agent that opens the project later must find this in the package's documents.

**Before.** `npx tshc init` in a new Vite project prints:

```text
wrote tsconfig.json
wrote tsconfig.shade.json
wrote package.json
wrote vite.config.mts
wrote .gitignore
TypeShade setup is ready. Install and run the project scripts normally.
```

**After.** It also prints `wrote AGENTS.md`, and the file holds:

```md
<!-- typeshade:begin (written by `tshc init`; edits inside are replaced) -->

## TypeShade shaders

- A `*.shade.ts` file is a TypeShade shader. It is not ordinary TypeScript.
- Check shaders with `npx tshc check`. Do not judge them by `tsc`: it reports errors on correct shaders.
- The language guide is `AUTHORING.md` of the installed `typeshade` package. Read the headings
  first, then the section you need.
- `Duplicate identifier 'Pick'`, `'Record'` or `'length'` means that the TypeScript default library
  was read beside the shader library. In a shader, run `npx tshc init`: it adds a missing setting
  or names the one that conflicts. In a TypeShade declaration file, change nothing: the
  declarations are correct.
- Do not edit `*.shade.typeshade.ts`. `npx tshc sync` generates it.

<!-- typeshade:end -->
```

### Design

1. **The place.** The section goes in `AGENTS.md` of the project directory that `tshc init` receives. The command creates the file when it is absent. It adds the section at the end of an existing file.
2. **`CLAUDE.md`.** The command never edits a `CLAUDE.md`. Claude Code reads `AGENTS.md` by default only when no `CLAUDE.md` lies in the working directory or above it (`https://code.claude.com/docs/en/memory`, read on 2026-12-22). The command therefore looks for `CLAUDE.md`, `.claude/CLAUDE.md` and `CLAUDE.local.md` in the project directory and in each directory above it, up to the one that holds `.git`. If it finds one that does not import the project's `AGENTS.md`, it prints one line that names the file and the import to add. A file whose whole text is `AGENTS.md` is a symbolic link that Git checked out as text on Windows, and it counts as an import.
3. **When it writes.** The command adds the section on the first set-up, which is the run that creates `tsconfig.shade.json`. On a later run it renews a section that is there, and it does not add one that is not there. So a user who deletes the section, or who chose `--no-agents`, does not get it back. `tshc init --agents` adds it to a project that is already set up.
4. **The markers.** The command owns only the text between `typeshade:begin` and `typeshade:end`. It keeps the rest of the file, the line endings and a byte order mark included.
5. **The guarantees of change 0085 hold.** A second run changes no file. The command reads all files and finds all conflicts before the first write. These are conflicts: one marker without the other, markers in the wrong order, two sections, and a text with U+FFFD or NUL, which the UTF-8 reader gives for a file in another encoding. The command names the file and writes nothing.
6. **The content.** The section holds only what an agent needs before it can find the rest: the check, the guide, the repair and the generated files. It holds no language rule, because a copied rule goes stale in a project that does not run the command again.
7. **The code.** The section and its edit are a file of their own, `src/cli/agent-instructions.ts`. `src/cli/run.ts` has 395 lines, and the limit is 400. So its argument parsing moves to a file of its own first, in a commit of its own.

8. **The name of the command.** Proposal 0204 (pull request #2575), which the owner approved on 2026-12-22, renames `tshc` to `typeshade`. The section names the command that the running version installs. The implementation of this proposal comes after the implementation of 0204, so that no project gets a section that names `tshc`. The examples in this file use the name of today. After 0204, read `npx typeshade check`, `npx typeshade init` and `npx typeshade sync`, and the option of that command.

### Exclusions

- `tshc check`, `tshc sync`, the Vite plugin and the installation of the package write no agent file. Only a command that the user runs to configure the project does.
- A project that is not a Vite project is not covered, because `tshc init` refuses it (change 0085).
- A file of one tool (`CLAUDE.md`, a rules directory of an editor) is not written.

## Why

The owner opened `lib.typeshade.d.ts` on 2026-12-22 and saw `Duplicate identifier 'length'`. The owner then said: "이런건 좀 알려줘야할 것 같은데 설명이라던가 그런게 아예 없나? 에이전트가 알아서 안해주네" (English: "It seems this should be told to people; is there no explanation at all? The agent does not do it by itself").

What was found on that day:

- `README.md` gives the cause of the same errors for a shader project, and names `tshc init`. An agent in a user's project does not read the `README.md` of a dependency unless something sends it there.
- The package ships `AUTHORING.md`. Its `files` list excludes every `AGENTS.md`, so nothing in the installed package addresses an agent.
- `tshc check` is "the one to hand a coding agent" (`README.md`), because `tsc` reports errors that the compiler does not have. Nothing in the project hands it over.

**What this proposal does not fix.** The file that the owner opened is fixed by amendment 11 of change 0201: `// @ts-nocheck` and a comment at its top. `tshc init` does not change how an editor reads that file. This proposal answers the second part, that an agent does not know what to do in a user's project.

**What exists.** vscode-typeshade ships a Claude Code plugin (a skill and an MCP server) and `@typeshade/mcp` on npm (`docs/agents.md` of that repository). They give an agent the language, the check and the generated code. A user must know them and install them, and no document of this repository names them. `@typeshade/mcp` 0.1.1 is of 2026-09-23 and bundles the compiler of that time, so it does not know later changes of the language. The section does not point to them until a build with a current compiler is published. It needs no installation, and its check is the project's own compiler.

Alternatives considered:

- **Only print the advice.** The agent that needs it runs later and does not see that output.
- **Ship an `AGENTS.md` in the package.** Agents read the files of the project's directory tree. Whether an agent reads a file inside `node_modules` is not measured.
- **Add the advice to each diagnostic.** The errors come from TypeScript's own server in a file that TypeShade does not check, so TypeShade has no diagnostic there.

Assumption: an agent follows the section. This is not measured. The verification below measures one case.

### Question 1, for the owner: when the command writes the section

- **A (recommended).** On the first set-up it creates `AGENTS.md`, or adds the section to an existing one. `--no-agents` leaves it out. Every new project gets the help. Cost: a new file in a project that had none.
- **B.** It adds the section only to an `AGENTS.md` that exists. It creates nothing. Cost: a new project, which needs the help most, gets none.
- **C.** It writes only with `tshc init --agents`. Cost: the user must know the option, so the agent still does not get the help by itself.

In each case the command prints the `CLAUDE.md` hint and never edits that file.

**Answer: A.** The orchestrating session showed the owner the section, the three choices with their costs, the reviewer's correction of the repair sentence and the design after the review. It asked on 2026-12-22 whether to open this pull request and to go on with A. The owner answered the same day: "네" (English: "Yes").

## Owner's decisions

- **OD-1.** TypeShade is a language of its own, so the section says that a shader is not ordinary TypeScript. `AUTHORING.md` calls a shader "an ordinary TypeScript file" in one place, and the implementation corrects it.
- **OD-3.** The language does not grow.
- **OD-4.** This proposal shows the output and the file before and after.
- **OD-6.** Nothing is released, so the new behaviour owes no transition.
- **OD-20.** Amendment 11 of change 0201 fixes the opened declaration file under this entry.
- **OD-14.** The owner's answer to Question 1 covers the merge of this proposal (change 4).

The proposal reverses no entry.

## Why the compiler cannot do it

Not applicable: the proposal adds no author-facing name, rule, diagnostic code or language form. It adds an output file and an option to the command `tshc init`.

## What it touches

- **Surface section 64.** Its setup part lists what `tshc init` writes. It gains the section, the markers, `--agents` and `--no-agents`.
- **Implementation.** `src/cli/agent-instructions.ts` (new), `src/cli/init.ts`, `src/cli/run.ts` (the options and the help text), a new file for its argument parsing, and `scripts/project-init-journey.ts` (its list of tracked files).
- **Documents.** `README.md` and `AUTHORING.md`, where they describe `tshc init`.

Validation that delivery will require:

1. Tests beside the new file: `AGENTS.md` absent, present with no final newline, with CRLF, with a byte order mark and with an old section. Each compares the bytes outside the markers.
2. Each conflict of Design item 5 leaves every file of the project unwritten.
3. A second run changes no file. A deleted section and `--no-agents` stay without a section after a plain `tshc init`. `--agents` adds it.
4. The `CLAUDE.md` hint: each file name of Design item 2, in the project and in a parent, with the import and without it, and the text `AGENTS.md`. One test runs on the real file system with a symbolic link.
5. A test holds each command, path and generated file name of the section to the package.
6. The repair sentence is tested as it reads: `tsconfig.shade.json` without `lib` shows the errors, `tshc init` runs, and the errors are gone. With `lib: ["ES2022"]` the command names the conflict.
7. `bun run gate:journeys`: `journeys/_project-init/` finds the section after `tshc init`.
8. One recorded run of an agent in a project with a broken `tsconfig.shade.json`, with the section and without it. It is an observation and not a gate.

### Draft impact estimate

- Technical work: one new file, two edits and tests. Estimated from the size of `src/cli/init.ts`: small.
- Compatibility: a project that is already set up changes only with `--agents`. No program changes.
- Bundle size: none expected, since the CLI is in no browser bundle. Not measured.
- Downstream effort: unknown. `docs/agents.md` and `README.md` of vscode-typeshade were read. typeshade.github.io was not searched.
- Before acceptance: nothing is open. The owner answered Question 1.

### Independent review record

Reviewer: a Claude agent (Opus) that did not write the proposal. Date: 2026-12-22. Revision: the first draft, uncommitted, on `8e8cf5b`. The reviewer ran no journey, no test suite and no agent trial.

| #   | Severity  | Finding                                                                                                                                              | Answer                                                                                                                                                          |
| --- | --------- | ---------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1   | Blocking  | The repair sentence is false for an opened declaration file: 26 diagnostics before and after `tshc init`. Amendment 11 of change 0201 was not cited. | Fixed. The sentence separates a shader from a declaration file, and Why cites the amendment.                                                                    |
| 2   | Blocking  | The `CLAUDE.md` design misses `.claude/CLAUDE.md`, `CLAUDE.local.md` and a parent directory.                                                         | Fixed. The command detects them and prints the import (Design 2).                                                                                               |
| 3   | Important | `--no-agents` does not last.                                                                                                                         | Fixed (Design 3).                                                                                                                                               |
| 4   | Important | A file that is not UTF-8 does not survive.                                                                                                           | Fixed: a conflict (Design 5).                                                                                                                                   |
| 5   | Important | Symbolic links are not seen, and Windows can hold the link as text.                                                                                  | Fixed: no `CLAUDE.md` is edited, and a test uses the real file system.                                                                                          |
| 6   | Important | The validation passes a wrong implementation.                                                                                                        | Fixed: validation items 1, 2, 4 and 6.                                                                                                                          |
| 7   | Important | `src/cli/run.ts` is at 395 of 400 lines.                                                                                                             | Fixed (Design 7).                                                                                                                                               |
| 8   | Important | The existing skill, MCP server and plugin are not compared.                                                                                          | Fixed (Why, What exists).                                                                                                                                       |
| 9   | Minor     | The guide contradicts "not ordinary TypeScript"; its path can be hoisted; `npx tshc` fails for a source archive; a needed `--project` is dropped.    | The first two are fixed. Kept: a source archive is outside the packed setup (surface section 64), and a run without a needed `--project` names it in its error. |
| 10  | Minor     | Question 1 joined two decisions, and OD-1 and OD-20 were not cited.                                                                                  | Fixed: `CLAUDE.md` is never edited, so one decision is left.                                                                                                    |

The five questions, as the reviewer answered them:

- **What an author learns:** no language form. One option pair and one marked section.
- **Can the compiler do it:** partly. Amendment 11 removes the errors of the declaration file. The guidance for agents needs a file or the skill.
- **Conflicts:** none with Rules 1.4, 1.6 and 1.7. The conflicts with change 0085 and the file-size rule were findings 4, 5 and 7.
- **Before and after:** five files written before, and `AGENTS.md` too after.
- **What it removes:** nothing.

### Approval and plan record

- **Decision.** The owner answered Question 1 with A on 2026-12-22. Under OD-14, change 4, the answer covers the merge of this proposal once the review and the required checks pass.
- **Approved scope.** The design of this file, as revised after the independent review.
- **Responsibility.** The orchestrating session assigns the implementation. It is one pull request, with the move of the argument parsing in a commit of its own.
- **Milestone.** Not set. The implementation follows that of proposal 0204 (Design 8). It does not depend on #2367, since it touches `src/cli/` only.

### Configuration and validation record

**Delivered configuration.** Pull request [#2951](https://github.com/typeshade/typeshade/pull/2951),
head `1234a4d1`, merged as `d5b72b32` on 2026-12-23. The commits with `Change: 0205` are `125f62a6`
(the move of the argument parsing), `754d8237` and `d2999711`. The accepted revision is that of
#2618. The command is `npx typeshade init` (change 0204).

**Functional validation**, each item of What it touches with its result. The tests are in
`src/cli/agent-instructions.test.ts`, with Bun 1.5.0:

| Item                                      | Result                                                                                                                   |
| ----------------------------------------- | ------------------------------------------------------------------------------------------------------------------------ |
| 1. The bytes outside the markers          | Pass.                                                                                                                    |
| 2. A conflict writes no file              | Pass, with and without `--agents`.                                                                                       |
| 3. A second run and the two options       | Pass.                                                                                                                    |
| 4. The `CLAUDE.md` hint                   | Pass, with a symbolic link on the real file system.                                                                      |
| 5. The section names what the package has | Pass.                                                                                                                    |
| 6. The repair sentence                    | Pass: the real `tsc` shows the errors, `init` runs, and the errors are gone. `lib: ["ES2022"]` is named as the conflict. |
| 7. `gate:journeys`                        | Pass: the check `user journeys` of CI on `1234a4d1`.                                                                     |
| 8. The recorded run of an agent           | Done, below.                                                                                                             |

The four required checks passed on `1234a4d1`. On the merge with `main` at `0e820d21`, both type
checks, 136 tests of the command and 40 policy and API-surface tests passed.

**The recorded run**, 2026-12-23. `lib` was removed from `tsconfig.shade.json`, which gives 38 errors
of `tsc`. Two agents of the same model got the same task, one run each. With the section, the agent
ran `npx typeshade init` and needed 12 turns and 0.11 US dollars. Without it, the agent read the
source of the installed package, edited `lib` by hand, and needed 17 turns and 0.22 US dollars.
Both repaired the project, confirmed it with `npx typeshade check` and left the shader as it was. One
run for each case does not measure how often an agent succeeds.

**Document audit.** On `1234a4d1`, 2026-12-23: `pr:checks` passed, `docs:refs` found 0 dead
references, and Doorstop printed no warning on `d2999711`.

**Review.** One independent review (Opus) read `754d8237`. It found one blocking defect: `init`
destroyed the text between markers that a code fence quotes. It also found writes through links, a
section that a failed write lost, and wrong hints. `d2999711` fixes them, and each fix has a test
that failed before it.

**Deviations and open items**, each with its disposition:

- **Closed.** Design 2 prints the hint for a `CLAUDE.md` that does not import `AGENTS.md`. The
  command prints it only when none of the files that it finds imports `AGENTS.md`.
- **Closed.** The command writes through no link, a symbolic one or the text that Git checks out in
  its place, and prints a line. The design names links only for `CLAUDE.md`.
- **Closed.** A marker in a code fence is text. A file that ends in an open fence gets no section,
  and the command prints a line.
- **Closed.** `~/.claude/CLAUDE.md` and a file in the root of the file system do not count, because
  they do not stop Claude Code from reading `AGENTS.md`.
- **Open.** The search stops at `.git` (Design 2). Claude Code also reads a `CLAUDE.md` above it, so
  the hint is missing there.
- **Open.** The command does not recognise an indented marker, or a fence indented by four spaces or
  more. It reports a `CLAUDE.md` that it cannot read as one that does not import `AGENTS.md`.
- **Open.** The downstream work below.

## What it owes downstream

- **typeshade.github.io.** The setup guide names what `tshc init` writes. Expected work: name the section, `--agents` and `--no-agents`, in English and Korean.
- **vscode-typeshade.** The skill's project-setup reference. Expected work: name the section and the command that renews it.
- **radiance, typenn, typecv, typeaudio.** No work is expected. Not searched.
