---
id: "0197"
title: An author formats a `"use typeshade"` file with Prettier through the package `@typeshade/prettier-plugin`
status: implemented
rules: []
surface: []
exports: []
exports-removed: []
codes: []
examples: []
names: []
downstream:
  - repo: typeshade.github.io
    what: A page or a section on formatting, in English and in Korean, and the setup text for `.prettierrc`. Not searched.
  - repo: vscode-typeshade
    what: The skill's text on formatting, and the extension's use of the formatter for `.shade.ts`. Not searched.
  - repo: typecv
    what: Its `.prettierignore` excludes decorated shader files. It can drop the entry after the plugin is released. Not searched.
---

<!-- doc-refs: skip-file — a proposal names a package and files that it will add -->

**Document control**

| Field                         | Record                                                                                                                                                                      |
| ----------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Identity and status           | Change proposal `0197`, `status: implemented`. The front matter is the lifecycle authority. Implemented for this repository only: downstream work and release stay pending. |
| Date and attribution          | Drafted 2026-12-21 UTC by a Claude agent (Sonnet) for the orchestrating session. The date records authorship. The approval is in "Approval and plan record".                |
| Applicability / Effectivity   | A new package `@typeshade/prettier-plugin`. No file of `src/` changes. This repository's `.prettierignore` changes in a later pull request. No release version (OD-6).      |
| Review baseline               | `origin/main` at `c97c081`.                                                                                                                                                 |
| Review and revision authority | Git records revisions. PR review and merge records establish decisions. No PR is assigned when this text is written. No issue is assigned.                                  |

## What changes

This proposal adds tooling. It adds no construct to a `"use typeshade"` file. It changes no rule, no surface section and no diagnostic. It does not implement anything.

### The problem, measured

The measurements are of 2026-12-21. Tools: prettier 3.10.3, `@typescript-eslint/typescript-estree` 8.76.0, typescript 6.0.3.

- **[fact] Stock Prettier refuses every stage attribute.** `@fragment` before `export function fs()`, `@fragment()` before a function and `@compute([64])` before a function all fail alike: `SyntaxError: Decorators are not valid here. (2:1)`.
- **[fact] A change of spelling does not help.** The error does not depend on the argument list. Writing `@fragment()` in place of `@fragment` gives the same error.
- **[fact] `typescript-estree` can parse the file, with a loss.** With `allowInvalidAST: true` it parses the file. It drops the decorators of a function declaration from the ESTree tree. The range of the `ExportNamedDeclaration` starts after the decorator.
- **[fact] This repository excludes the files.** `.prettierignore` lists `*.shade.ts` with the reason "prettier cannot parse a decorated top-level function". `*.shade.ts` is never formatted today.
- **[fact] The surface refuses `@fragment()`.** Rule 8.1 and change 0130, amendment A1, refuse `@vertex()` and `@fragment()` with `TS8028`. The owner considered `@fragment()` to avoid the Prettier error. The measurement above shows it does not avoid the error. The surface does not change.

### The proposal

- **[proposal] A package.** Add `@typeshade/prettier-plugin`. It is a Prettier 3 plugin.
- **[proposal] A parser.** The plugin registers the parser `typeshade`. The parser reads a file, finds the stage attributes, and gives Prettier a tree that holds them.
- **[proposal] A language.** The plugin registers the language `TypeShade` for the extension `.shade.ts`. Prettier then selects the parser by file name, with no option from the author.
- **[proposal] A printer.** The plugin wraps Prettier's own `estree` printer. It prints each stage attribute on its own line before the declaration, or inline after `export` when the author wrote it there.

An author enables the plugin in `.prettierrc`:

```json
{
  "plugins": ["@typeshade/prettier-plugin"]
}
```

Before, `prettier --check src/water.shade.ts` stops with `Decorators are not valid here`. After, it formats the file, and `.shade.ts` leaves `.prettierignore`.

### Design

The design follows a spike that the drafting agent built on 2026-12-21, and the independent review changed it (F1 and F2 below). The spike is not in the repository, and the implementation writes its own code.

1. **Start from Prettier's own parser.** Import `parsers.typescript` of `prettier/plugins/typescript`. Prettier runs its own pre-parse and post-parse steps there (the hashbang, for one). The plugin does not call `typescript-estree` directly.
2. **Read the decorators from TypeScript's own tree.** Call `ts.createSourceFile` on the text. Visit every node, at any depth. Take each decorator that `ts.isDecorator` accepts, on any kind of node: a function declaration, an overload signature (`TSDeclareFunction`), a nested function, a namespace member, an `export default` function.
3. **Blank out the decorators.** Replace the text of each decorator with spaces of equal length. Every offset in the file stays the same.
4. **Parse.** Give the blanked text to `parsers.typescript`. The result is Prettier's own tree, without the decorators.
5. **Parse each decorator expression.** Cut the expression text out of the original text. Parse it with Prettier's parser inside parentheses. Shift every `range` by the offset of the expression in the file.
6. **Attach.** Put the decorators on the declaration node under one key. Record whether the first decorator came before `export`. Extend the range of the host node to cover the decorator. The host is the `ExportNamedDeclaration` or the `ExportDefaultDeclaration` when the decorator came before `export`, and the declaration otherwise. The extended range lets Prettier attach comments and keep blank lines.
7. **Refuse what cannot be placed.** If a decorator has no host node, the plugin throws an error and prints nothing. The plugin never drops a decorator.
8. **Print.** Wrap `printers.estree` of `prettier/plugins/estree`. Add the key to `getVisitorKeys`. For a decorator before `export`, print `@expr` and a hard line before the declaration, once for each decorator. For a decorator after `export`, print `export @vertex function vs() {}` inline.
9. **Register.** Export `languages` (`TypeShade`, `.shade.ts`), `parsers` (`typeshade`) and `printers` (`typeshade-estree`).

**[fact]** The spike gave this output, and a second run changed nothing:

| Input                                         | Output                                       |
| --------------------------------------------- | -------------------------------------------- |
| `@fragment export function fs()`              | the same, with the attribute on its own line |
| `@compute([8, 8])` and `@workgroup_size([4])` | each on its own line, in the order written   |
| `export @vertex function vs()`                | `export @vertex function vs()`               |
| an entry inside a `namespace`                 | formatted like a top-level entry             |

**[fact] Known defects of the spike.** The review found four (Independent review record, F1 to F4): a decorator that the spike cannot place is deleted, the hashbang is lost, a comment inside the decorator range moves after `export`, and `export default` is printed wrongly. The design above fixes each one. The tests owed hold each fix.

### A `"use typeshade"` file that is not named `.shade.ts`

The language registration selects the parser by extension only. A file with another name (`water.ts` with `"use typeshade"` on its first line) gets the stock parser, and Prettier refuses it.

- **[proposal]** Document an `overrides` entry in `.prettierrc`:

```json
{
  "plugins": ["@typeshade/prettier-plugin"],
  "overrides": [
    { "files": "src/shaders/**/*.ts", "options": { "parser": "typeshade" } }
  ]
}
```

- **[proposal]** The parser does not read a `"use typeshade"` first line. The owner answered "승인" on 2026-12-21 (Question 2, answered).

### What it does not change

- No rule of `docs/language-design.md`, no section of `docs/use-typeshade-surface.md`, no diagnostic code, no export of `src/__api__/surface.md`, no example, no author-facing name.
- No change to `compile()`, the language service or the three backends.
- The plugin formats text only. It does not check a program, so a file that `compile()` refuses (for example `@vertex()`, `TS8028`) is formatted as written and is refused by the compiler as before. Formatting never adds or removes an attribute.

### Versioning and dependencies

- **[proposal]** `peerDependencies`: `prettier` `^3`. The plugin uses `prettier/plugins/estree`, an entry that exists in Prettier 3. Prettier 2 is out of scope.
- **[proposal]** `peerDependencies`: `typescript` with the range `>=5.6.3 <6.1.0`. It is the intersection of the range of the `typeshade` package (`>=5.6.3 <7`) and the range of `@typescript-eslint/typescript-estree` 8.76.0 (`>=4.8.4 <6.1.0`). One install then serves both. The spike ran with typescript 6.0.3.
- **[proposal]** `dependencies`: only what the plugin needs beyond Prettier's own parser. The implementation lists it, and the independent review (F2) removed the direct use of `@typescript-eslint/typescript-estree`.
- **[inference]** The plugin reads a private shape of Prettier's `estree` printer. A minor release of Prettier can break it. [fact] Wrapping `printers.estree` with a tree that Prettier did not build is not a documented contract. `prettier/plugins/estree` is a public export path, and no more is promised (review F6). The risk stays, and it is stated here. Test 11 names Prettier 3.5 (the repository's `^3.5.3`) as the lowest version tested, and the highest supported 3.x as the other.
- **[proposal]** The plugin version starts at `0.1.0`, as `typeshade` does. No release is made (OD-6).

## Why

TypeShade has its own syntax (OD-1). OD-1 says that support for that syntax in TypeScript tools is the project's work, as it is for Vue single-file components and JSX. Change 0130 listed "a formatter path for `*.shade.ts` (a prettier plugin or a `tshc fmt` command)" as owed tooling and gave it a record of its own later. This is that record.

The owner said on 2026-12-21: "prettier 가 가능하게 만들고싶어" (the owner wants Prettier to work on TypeShade files). The orchestrating session recommended a proposal first, with the package name `@typeshade/prettier-plugin`. The owner answered: "네" (2026-12-21).

**Alternatives.**

1. **A plugin (proposed).** Authors keep the formatter they have. A project that uses Prettier for `.ts` adds one line.
2. **`tshc fmt`.** The project would own a printer for the whole language, or wrap Prettier itself. It is more work, and an author still needs Prettier for the files that are not shader files. Change 0130 named it as the other option. It stays possible later, and it is not excluded.
3. **Change the spelling to `@fragment()`.** Rejected by measurement: Prettier refuses it too. Rule 8.1 refuses it as well. OD-1 says that a tool's refusal is not a reason to change the language.
4. **Keep `*.shade.ts` in `.prettierignore`.** This leaves the files unformatted. It is the state today, and it is the cost this proposal removes.

## Owner's decisions

This proposal rests on these entries of `docs/owner-decisions.md`. It reverses none.

- **OD-1.** TypeShade is a language of its own. A TypeScript tool's refusal is not a criterion for the language. Support in those tools is the project's work. This proposal is that work for Prettier.
- **OD-2.** A stage is written `@vertex`, `@fragment` or `@compute`. The plugin prints these forms and changes none of them.
- **OD-6.** Nothing is released yet. The proposal plans no release.
- **2026-12-21, the owner's words.** These are answers to the questions of this proposal, recorded here. They are not new entries of `docs/owner-decisions.md`, because OD-1 already decides that tool support is the project's work.
  - "prettier 가 가능하게 만들고싶어".
  - "네" (2026-12-21): Question 3 (the name `@typeshade/prettier-plugin`) and opening the proposal first.
  - "승인" (2026-12-21): Question 1 (the package at `packages/prettier-plugin/` in this repository) and Question 2 (a file not named `.shade.ts`: document a Prettier `overrides` entry only).

## Questions for the owner

1. **Where the package lives.** [answered 2026-12-21, "승인": the recommendation holds.] Recommendation: a directory of this repository, `packages/prettier-plugin/`, with its own `package.json`.
   - Action: add the directory and its tests here.
   - Reason: the tests need `compile()` and the language service of this tree (Tests owed). One pull request can change the compiler and the plugin together.
   - Risk: this repository has one package today (`typeshade`, no workspaces). A second package needs a publish path in `.github/workflows/publish.yml` and a place in `RELEASING.md`.
   - Undo: yes. The directory can move to its own repository before a release.
   - Other option: a repository of its own, as `@typeshade/mcp` lives in `vscode-typeshade`. The tests then pin the compiler as a dependency.
2. **A `"use typeshade"` file not named `.shade.ts`.** [answered 2026-12-21, "승인": the recommendation holds.] Recommendation: document the `overrides` entry only (Design). The parser does not read the first line.
   - Reason: Prettier selects a parser by file name. A parser that sniffs the first line cannot be selected for `water.ts` without an override anyway.
   - Risk: an author who forgets the override gets Prettier's own error.
   - Undo: yes. A later change can add a heuristic.
3. **The package scope.** [answered 2026-12-21, "네": the name holds.] Recommendation: use `@typeshade/prettier-plugin` as the owner answered. `RELEASING.md` says the scope `@typeshade` belongs to the same owner. [fact] On 2026-12-21 `npm view @typeshade/prettier-plugin` returned `E404`: the name is free.

## Why the compiler cannot do it

[fact] The proposal adds no author-facing name, no rule, no diagnostic code and no surface form. It adds a formatter plugin outside the compiler.

**[inference]** The reviewer's answer: the compiler cannot do it. Prettier selects its parser outside `compile()`, before the compiler runs. A formatter inside `tshc` (alternative 2) was rejected for its cost: the project would own a printer for the whole language.

## What it touches

The front matter lists no rule, surface section, export, code, example or name. The proposal touches these files:

- A new package directory (Question 1), with `package.json`, its source and its tests.
- `.github/workflows/publish.yml` and `RELEASING.md`, if the package lives here (Question 1).
- `.prettierignore` in a later pull request of its own (Plan).
- `CHANGELOG.md`, for the entry of the package.

### Tests owed

Each test runs the plugin on a source text and compares the output with a golden text.

1. **Every form of Rule 8.1.** `@vertex`, `@fragment`, `@compute`, `@compute()`, `@compute([64])`, `@compute([8, 8])`, `@compute([8, 8, 2])`, and `@workgroup_size([4])` with a stage.
2. **Both orders.** `@fragment export function` and `export @fragment function`, and a declaration with no `export`.
3. **A namespace entry.** An entry inside a `namespace`, exported and not exported.
4. **Several attributes.** `@compute([8, 8])` with `@workgroup_size([4])`, each on its own line, in the order written.
5. **Comments around decorators.** A comment before the decorator, after the decorator, between the decorator and `export`, and at the end of the line. Also a comment inside the arguments (`@compute([\n 64, // x\n 1,\n])`) and between two decorators (`@compute([8, 8]) /* between */ @workgroup_size([4])`).
6. **Blank lines.** A blank line before and after a decorated function stays as Prettier keeps it for other statements.
7. **Idempotence.** A second run on the output changes nothing, for every case above.
8. **A round trip.** For each case, `compile()` on the formatted output gives the same diagnostics and the same emit as on the input. This holds for the inputs that `compile()` refuses too (for example `@vertex()`, `TS8028`).
9. **Both halves.** The language service gives the same diagnostics on the input and on the output. This follows the rule "A test reads both halves" of `CLAUDE.md`.
10. **A non-shader file.** A file with no decorator formats byte-identical to parser `typescript`. The test runs over every tracked `.ts` file of the repository, and it covers the hashbang of `src/cli/bin.ts`.
11. **Prettier versions.** The suite runs with Prettier 3.5 (the lowest tested) and the highest supported Prettier 3.
12. **A decorator that is not at the top.** A function nested in a function (`function outer(){ @fragment function inner(){} }`), an overload signature (`@vertex function ov(): void;`), and `@fragment export default function d() {}`. Each keeps its decorator. The default export keeps `@fragment` before `export default`.
13. **Nothing is lost.** For every case, the test counts decorators and comments in the input and in the output. The counts are equal. A decorator with no host node makes the plugin throw, and the test holds that.

**Must-fix before acceptance of the implementation: the comment defect.** Any comment in the decorator range stays before `export`. This includes a comment inside the arguments and a comment between two decorators. The test in item 5 holds this. A plugin that moves a comment past a declaration changes where the author's note reads, and no formatter may do that.

### Draft impact estimate

- **Known.** One new package. No change to `src/`. Dependencies: `prettier` (peer), `@typescript-eslint/typescript-estree`, `typescript`.
- **Known.** The spike is about 100 lines. The final size is unknown.
- **Unknown.** Time and cost are not estimated. Basis: no measurement exists.
- **Decisions before acceptance.** Questions 1 to 3.

### Plan

1. Merge this proposal as `accepted`.
2. Add the package and its tests in one pull request. Its commits say `Change: 0197`.
3. In a later pull request of its own, remove `*.shade.ts` from `.prettierignore` and run `bun run format`. The pull request reformats the 241 tracked `.shade.ts` files. The files that change are the formatter's output only. This pull request needs the plugin in `devDependencies` and in `.prettierrc`.
4. Release when OD-6 allows.

### Independent review record

Reviewer: a Claude agent (Opus 5.5) that did not write the proposal. Date: 2026-12-21. Configuration: head `1b6f983`, prettier 3.10.3, `@typescript-eslint/typescript-estree` 8.76.0, typescript 6.0.3, node 22. The orchestrating session re-ran F1 and F2 and confirmed both.

**Findings and answers.**

- **F1, blocking. [fact]** The spike deletes a decorator that it cannot place. `function outer(){ @fragment function inner(){} }` gives `function inner() {}`. `@vertex function ov(): void;` (an overload signature, `TSDeclareFunction`) gives `function ov(): void;`. Cause: the walk of TypeScript's tree visits only the top level and namespaces, and the attach step matches only `FunctionDeclaration`.
  - Answer: fixed. Design steps 2, 6 and 7 carry every decorator at any depth on any kind of node. A decorator that cannot be placed makes the plugin throw, and it prints nothing. Tests owed 12 and 13 hold it.
- **F2, blocking. [fact]** Raw `typescript-estree` skips Prettier's own pre-parse and post-parse steps. Over 3,393 tracked `.ts` files, 3,392 outputs equal parser `typescript`. `src/cli/bin.ts` lost its `#!/usr/bin/env node` hashbang.
  - Answer: fixed. Design steps 1 to 4 build on `parsers.typescript` of `prettier/plugins/typescript`. The plugin blanks out each decorator with spaces of equal length, parses with Prettier's parser, and attaches decorators parsed from the original text. Tests owed 10 holds it over every tracked `.ts` file.
- **F3, should fix. [fact]** A comment inside the decorator range moves after `export`. Examples: `@compute([\n 64, // x\n 1,\n])` and `@compute([8, 8]) /* between */ @workgroup_size([4])`.
  - Answer: fixed. The must-fix covers any comment in the decorator range, arguments included. Tests owed 5 has both cases.
- **F4, should fix. [fact]** `@fragment export default function d() {}` becomes `export default @fragment\nfunction d() {}`.
  - Answer: fixed. Design step 6 handles `ExportDefaultDeclaration`. Tests owed 8 extends the round trip to refused inputs: the diagnostics of `compile()` are equal before and after formatting. Tests owed 12 has the default export.
- **F5, should fix. [fact]** The range of `typescript` (`>=5.6.3 <7`) is wider than the range of `typescript-estree` 8.76.0 (`>=4.8.4 <6.1.0`).
  - Answer: fixed. `typescript` is a peer dependency with the intersection: `>=5.6.3 <6.1.0` (Versioning and dependencies).
- **F6, note. [fact]** Wrapping `printers.estree` with a tree that Prettier did not build is not a documented contract. `prettier/plugins/estree` is a public export path.
  - Answer: kept as a stated risk (Versioning and dependencies). Tests owed 11 names Prettier 3.5 as the lowest version tested.
- **F7, note. [fact]** The records were not up to date.
  - Answer: fixed. "Owner's decisions", "Questions for the owner" and "Approval and plan record" now hold the owner's answers.
- **F8, note. [fact]** What works: all 241 tracked `*.shade.ts` files format with no error, and the output is idempotent. The count of stage attributes and the count of comment openers stay the same. JSDoc is kept. A namespace works in both orders. A non-stage decorator is kept. A decorated class formats as stock. CRLF formats as stock. The language is picked by file name.
  - Answer: no change needed.

**Answers to the five questions of `changes/README.md`.**

1. **What does an author learn?** Nothing in the language. An author adds one `plugins` entry to `.prettierrc`. A file not named `.shade.ts` also needs one `overrides` entry.
2. **Can the compiler do it?** No. Prettier selects its parser outside `compile()` (Why the compiler cannot do it).
3. **Does it conflict with a principle or a rule?** No. It rests on OD-1, OD-2 and OD-6 and reverses none. The proposal changes no rule.
4. **What does an example look like before and after?** Before, `prettier --check src/water.shade.ts` stops with `Decorators are not valid here`. After, it formats the file. On a Prettier error the site shows the error text next to the fix.
5. **What does it remove?** The `*.shade.ts` entry of `.prettierignore`, in a later pull request.

**Open findings:** none.

### Approval and plan record

- **[fact]** 2026-12-21, "네": Question 3 (the name `@typeshade/prettier-plugin`) and opening the proposal first.
- **[fact]** 2026-12-21, "승인": Question 1 (the package at `packages/prettier-plugin/` in this repository) and Question 2 (a file not named `.shade.ts`: document a Prettier `overrides` entry only).
- **[fact]** These answers are recorded here. They are not new entries of `docs/owner-decisions.md`, because OD-1 already decides that tool support is the project's work.
- **[fact]** The independent review ran on 2026-12-21 (above). All blocking findings are fixed in the text.
- **[fact]** The proposal was accepted by pull request #2357, merged on 2026-12-21 at `35c538f` (head `db2ca4d`). The approved revision is this file at `35c538f`.

### Configuration and validation record

**[fact]** Status `implemented`, set on 2026-12-21 by a Claude agent for the orchestrating session. The orchestrating session decides under OD-17. No owner or reviewer is named beyond the reviews in the pull request.

**[fact]** Implementing pull request: #2405, merged on 2026-12-21 as `48f3add` (head `41eed49`). Its commits, in order: `3eeeeee` (manifest), `ece6aac` (parser and printer), `c0d8faa` (tests and design-review fixes), `7ac4901` (documentation and this record), `b9dd7ae` (fixes of the two reviews), `7e9f429` (range refusal and `insertPragma`), `983c9ca` (range edge in the README), `41eed49` (`packages/` among the runnable test roots of move-purity).

**[fact]** Delivered configuration: the package `@typeshade/prettier-plugin` at `packages/prettier-plugin/`, `private`, with the language `TypeShade` (`.shade.ts`), the parser `typeshade` and the printer `typeshade-estree`. No file of `src/` changes. Peer range `prettier ^3`. Nothing is released (OD-6).

**[fact]** Validation evidence. Functional (2026-12-21). The pull request body lists the checks that ran on its head: the package tests, the policy tests, `tsc` for `tsconfig.tests.json` and for the package, `bun run build`, lint, format check, `bun scripts/bundle-boundary.ts` and `bun scripts/changes.ts`. The required checks of CI were green on `41eed49`. The orchestrating session re-checked the merged tree, the merge of `48f3add` with `main` at `8e02c83`: the package tests and the policy tests, 458 passed, and `tsc` for both configurations, 0 errors. Document (2026-12-21). `bun run docs:impact` was reviewed and `bun run docs:refs` found 0 dead references, both in the pull request. `bun run reqs:sync` needed no change, because no rule or surface document changed. The audit of the status line and this record is in the pull request that sets them.

**[fact]** Pending, not done by this change: the downstream items below, a release (D6), the removal of the `*.shade.ts` entry (D5, tracked as issue #2417) and the choice for Prettier 3.5 (D1).

**[fact]** Implementation: pull request #2405, branch `claude/impl-0197-prettier-plugin`, from `origin/main` at `43d66cb`. Tested configuration: prettier 3.10.3 and 3.5.3, typescript 5.6.3, node 22.23.5, bun 1.5.0. The functional results and the document audit are in the pull request.

**Deviations of the delivered work from the approved text**, each with its disposition:

- **D1, open.** Prettier 3.5 does not select the parser by the name `.shade.ts`. It puts its own languages before a plugin's until 3.6.0 (measured: 3.5.3 infers `typescript`, 3.6.0 and later infer `typeshade`). The peer range stays `^3`, as approved. The README documents the `overrides` entry for Prettier 3.5, and `prettier-versions.test.ts` holds the fact. A peer range of `>=3.6.0` is the other choice, and it needs an amendment.
- **D2, closed.** A decorator on a class, a class member or a parameter of a class member stays with stock Prettier, which formats it. Design step 2 reads "any kind of node". The narrowing keeps those files byte-identical to stock (Tests owed 10, F8).
- **D3, closed.** A decorator on a parameter of a function is formatted inline, `function f(@location(0) x: f32)`. The approved text does not name parameters. Rule 6.6 and change 0111 D5 keep the form accepted with a warning, so the plugin must not refuse it.
- **D4, closed.** The approved text does not list these files, and the implementation changes them: the root `package.json` and `bun.lock` (devDependencies `prettier` 3.10.3 and `prettier-3-5`, `npm:prettier@3.5.3`, for the root suite), `vitest.config.ts` (`packages/**/*.test.ts`) and `tsconfig.tests.json` (`packages/*/src`), the runnable test roots of `scripts/move-purity/runnable-tests.ts` and their test in `src/move-purity-binding.test.ts`, which held the include line of `vitest.config.ts` to one line, and `AGENTS.md`.
- **D5, open.** Plan step 3 is out of date. Commit `270d996` (2026-12-21) moved this repository from Prettier to `bun fmt`, and `*.shade.ts` is now in `ignorePatterns` of `bunfig.toml`. The later pull request of step 3 must find out whether `bun fmt` can use the plugin. Update 2026-12-21: `bun fmt` has no plugin option. Issue #2417 tracks it. The deviation stays open until that issue is resolved.
- **D6, closed for the build and the publish job on 2026-12-23; the release stays open.** The implementation did not change `.github/workflows/publish.yml`. The entry of the package was TypeScript source, so a release needed a build and a publish job (`RELEASING.md`). Nothing is released (OD-6). The owner approved this work on 2026-12-23 (KST), without an upload: "네" (issue #2638, item 6). `packages/prettier-plugin/build.ts` bundles the entry into `dist/index.js`, with `prettier` and `typescript` external. The release path of `publish.yml` builds, packs, installs and tests the package, and uploads it after `@typeshade/mcp`. The `mcp` path does not change. The bundle has no type declarations: Prettier loads the plugin by its name.
- **D7, closed.** The parser sets `options.parser` to `typescript` before it parses, so the `estree` printer and range formatting act as for the parser `typescript`. This is not a documented contract of Prettier, as F6 says of the printer.
- **D8, closed.** The entry file is `src/prettier-plugin.ts`, not `src/index.ts`. `scripts/reqs-sync.ts` resolves a path of `docs/language-design.md` by its suffix, and a second `src/index.ts` made the reference of Rule 11.19 ambiguous.
- **D9, closed.** Tests owed 8 and 9 run `compile()` and the language service on every `"use typeshade"` file under `examples/` and on every case. The files under `src/` are formatted and checked for idempotence and for equal decorator and comment counts only, to keep the test time down.
- **D10, closed.** A decorator that is not on a function declaration or on a parameter of a function (on a `const`, an enum or an interface, or on a parameter of an arrow function, which TypeScript does not parse) makes the plugin throw. Design step 7 allows the throw. The plugin also refuses `rangeStart` and `rangeEnd`: with the parser name of D7, Prettier formats a range with its own parser, which refuses the decorators.
- **D11, closed.** The package is `private` until a build to JavaScript exists (D6), so that nothing publishes it by mistake. The build exists since 2026-12-23, so the manifest is no longer `private`. Nothing is uploaded before a release.

## What it owes downstream

Each item is expected work. No downstream repository was searched.

- **typeshade.github.io.** A section on formatting, with the `.prettierrc` text and the `overrides` text, in English and in Korean.
- **vscode-typeshade.** The skill's text on formatting. The extension's format-on-save for `.shade.ts`, if it has one.
- **typecv.** Its `.prettierignore` entry for decorated shader files, after the plugin is released.
