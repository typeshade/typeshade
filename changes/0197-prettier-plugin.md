---
id: '0197'
title: An author formats a `"use typeshade"` file with Prettier through the package `@typeshade/prettier-plugin`
status: draft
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

| Field                         | Record                                                                                                                                                                 |
| ----------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Identity and status           | Change proposal `0197`, `status: draft`. The front matter is the lifecycle authority.                                                                                  |
| Date and attribution          | Drafted 2026-12-21 UTC by a Claude agent (Sonnet) for the orchestrating session. The date records authorship. The approval is in "Approval and plan record".           |
| Applicability / Effectivity   | A new package `@typeshade/prettier-plugin`. No file of `src/` changes. This repository's `.prettierignore` changes in a later pull request. No release version (OD-6). |
| Review baseline               | `origin/main` at `c97c081`.                                                                                                                                            |
| Review and revision authority | Git records revisions. PR review and merge records establish decisions. No PR is assigned when this text is written. No issue is assigned.                             |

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

The design follows a spike that the drafting agent built on 2026-12-21. The spike is not in the repository, and the implementation writes its own code.

1. **Parse.** Call `parse` of `@typescript-eslint/typescript-estree` with `allowInvalidAST: true`, `range`, `loc`, `comment` and `tokens`. The result is an ESTree tree without the decorators.
2. **Read the decorators from TypeScript's own tree.** Call `ts.createSourceFile` on the same text. Visit each `FunctionDeclaration`, at the top of the file and inside a `namespace`. Take the `modifiers` that `ts.isDecorator` accepts.
3. **Parse each decorator expression.** Cut the expression text out of the source. Parse it with `typescript-estree` inside parentheses. Shift every `range` by the offset of the expression in the file.
4. **Attach.** Put the decorators on the `FunctionDeclaration` under one key. Record whether the first decorator came before `export`. Extend the range of the host node to cover the decorator. The host is the `ExportNamedDeclaration` when the decorator came before `export`, and the function otherwise. The extended range lets Prettier attach comments and keep blank lines.
5. **Print.** Wrap `printers.estree` of `prettier/plugins/estree`. Add the key to `getVisitorKeys`. For a decorator before `export`, print `@expr` and a hard line before the declaration, once for each decorator. For a decorator after `export`, print `export @vertex function vs() {}` inline.
6. **Register.** Export `languages` (`TypeShade`, `.shade.ts`), `parsers` (`typeshade`) and `printers` (`typeshade-estree`).

**[fact]** The spike gave this output, and a second run changed nothing:

| Input                                         | Output                                       |
| --------------------------------------------- | -------------------------------------------- |
| `@fragment export function fs()`              | the same, with the attribute on its own line |
| `@compute([8, 8])` and `@workgroup_size([4])` | each on its own line, in the order written   |
| `export @vertex function vs()`                | `export @vertex function vs()`               |
| an entry inside a `namespace`                 | formatted like a top-level entry             |

**[fact] Known defect.** A comment between a decorator and `export` (`@fragment // why`) moves after `export`. The proposal treats it as a must-fix (Tests owed).

### A `"use typeshade"` file that is not named `.shade.ts`

The language registration selects the parser by extension only. A file with another name (`water.ts` with `"use typeshade"` on its first line) gets the stock parser, and Prettier refuses it.

- **[proposal]** Document an `overrides` entry in `.prettierrc`:

```json
{
  "plugins": ["@typeshade/prettier-plugin"],
  "overrides": [{ "files": "src/shaders/**/*.ts", "options": { "parser": "typeshade" } }]
}
```

- **[open]** Whether the parser also reads a `"use typeshade"` first line is a question for the owner (Question 2).

### What it does not change

- No rule of `docs/language-design.md`, no section of `docs/use-typeshade-surface.md`, no diagnostic code, no export of `src/__api__/surface.md`, no example, no author-facing name.
- No change to `compile()`, the language service or the three backends.
- The plugin formats text only. It does not check a program, so a file that `compile()` refuses (for example `@vertex()`, `TS8028`) is formatted as written and is refused by the compiler as before. Formatting never adds or removes an attribute.

### Versioning and dependencies

- **[proposal]** `peerDependencies`: `prettier` `^3`. The plugin uses `prettier/plugins/estree`, an entry that exists in Prettier 3. Prettier 2 is out of scope.
- **[proposal]** `dependencies`: `@typescript-eslint/typescript-estree` and `typescript`. The version range of `typescript` follows the range of the `typeshade` package (`>=5.6.3 <7`), so that one install serves both. The spike ran with typescript 6.0.3.
- **[inference]** The plugin reads a private shape of Prettier's `estree` printer. A minor release of Prettier can break it. A test that runs the plugin against the lowest and the highest supported Prettier 3 catches this.
- **[proposal]** The plugin version starts at `0.1.0`, as `typeshade` does. No release is made (OD-6).

## Why

TypeShade has its own syntax (OD-1). OD-1 says that support for that syntax in TypeScript tools is the project's work, as it is for Vue single-file components and JSX. Change 0130 listed "a formatter path for `*.shade.ts` (a prettier plugin or a `tshc fmt` command)" as owed tooling and gave it a record of its own later. This is that record.

The owner said on 2026-12-21: "prettier 가 가능하게 만들고싶어" (the owner wants Prettier to work on TypeShade files). The orchestrating session recommended a proposal first, with the package name `@typeshade/prettier-plugin`. The owner answered: "네".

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
- **2026-12-21, the owner's words** (the entry that records the decision is not yet in the file; the orchestrating session adds it in a pull request that changes `docs/owner-decisions.md` only):
  - "prettier 가 가능하게 만들고싶어".
  - "네", to the recommendation: open a proposal first, with the package name `@typeshade/prettier-plugin`.

## Questions for the owner

1. **Where the package lives.** Recommendation: a directory of this repository, `packages/prettier-plugin/`, with its own `package.json`.
   - Action: add the directory and its tests here.
   - Reason: the tests need `compile()` and the language service of this tree (Tests owed). One pull request can change the compiler and the plugin together.
   - Risk: this repository has one package today (`typeshade`, no workspaces). A second package needs a publish path in `.github/workflows/publish.yml` and a place in `RELEASING.md`.
   - Undo: yes. The directory can move to its own repository before a release.
   - Other option: a repository of its own, as `@typeshade/mcp` lives in `vscode-typeshade`. The tests then pin the compiler as a dependency.
2. **A `"use typeshade"` file not named `.shade.ts`.** Recommendation: document the `overrides` entry only (Design). The parser does not read the first line.
   - Reason: Prettier selects a parser by file name. A parser that sniffs the first line cannot be selected for `water.ts` without an override anyway.
   - Risk: an author who forgets the override gets Prettier's own error.
   - Undo: yes. A later change can add a heuristic.
3. **The package scope.** Recommendation: use `@typeshade/prettier-plugin` as the owner answered. `RELEASING.md` says the scope `@typeshade` belongs to the same owner. [fact] On 2026-12-21 `npm view @typeshade/prettier-plugin` returned `E404`: the name is free.

## Why the compiler cannot do it

Not applicable: the proposal adds no author-facing name, no rule, no diagnostic code and no surface form. It adds a formatter plugin outside the compiler.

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
5. **Comments around decorators.** A comment before the decorator, after the decorator, between the decorator and `export`, and at the end of the line.
6. **Blank lines.** A blank line before and after a decorated function stays as Prettier keeps it for other statements.
7. **Idempotence.** A second run on the output changes nothing, for every case above.
8. **A refusal-free round trip.** For each case that `compile()` accepts, `compile()` on the formatted output gives the same diagnostics and the same emit as on the input.
9. **Both halves.** The language service gives the same diagnostics on the input and on the output. This follows the rule "A test reads both halves" of `CLAUDE.md`.
10. **A non-shader file.** A plain `.ts` file with no decorator formats as stock Prettier formats it.
11. **Prettier versions.** The suite runs with the lowest and the highest supported Prettier 3.

**Must-fix before acceptance of the implementation: the comment defect.** A comment between a decorator and `export` must stay before `export`. The test in item 5 holds this. A plugin that moves a comment past a declaration changes where the author's note reads, and no formatter may do that.

### Draft impact estimate

- **Known.** One new package. No change to `src/`. Dependencies: `prettier` (peer), `@typescript-eslint/typescript-estree`, `typescript`.
- **Known.** The spike is about 100 lines. The final size is unknown.
- **Unknown.** Time and cost are not estimated. Basis: no measurement exists.
- **Decisions before acceptance.** Questions 1 to 3.

### Plan

1. Merge this proposal as `accepted`.
2. Add the package and its tests in one pull request. Its commits say `Change: 0197`.
3. In a later pull request of its own, remove `*.shade.ts` from `.prettierignore` and run `bun run format`. The files that change are the formatter's output only. This pull request needs the plugin in `devDependencies` and in `.prettierrc`.
4. Release when OD-6 allows.

### Independent review record

Not yet applicable. An agent or a person that did not write this proposal reviews it before the owner decides (`changes/README.md`, Independent review).

### Approval and plan record

This record does not yet apply. Acceptance will require the owner's decision, the review or merge reference, the approved revision and the answers to Questions 1 to 3.

### Configuration and validation record

This record does not yet apply. Delivery will require the implementing commits, the tested configuration (Prettier, typescript-estree and typescript versions), the functional results of Tests owed and the document audit.

## What it owes downstream

Each item is expected work. No downstream repository was searched.

- **typeshade.github.io.** A section on formatting, with the `.prettierrc` text and the `overrides` text, in English and in Korean.
- **vscode-typeshade.** The skill's text on formatting. The extension's format-on-save for `.shade.ts`, if it has one.
- **typecv.** Its `.prettierignore` entry for decorated shader files, after the plugin is released.
