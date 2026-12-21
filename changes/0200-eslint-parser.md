---
id: '0200'
title: An author lints a `"use typeshade"` file with ESLint through the package `@typeshade/eslint-parser`
status: accepted
rules: []
surface: []
exports: []
exports-removed: []
codes: []
examples: []
names: []
downstream:
  - repo: typeshade.github.io
    what: A page or a section on linting, in English and in Korean, with the `eslint.config` text. Not searched.
  - repo: vscode-typeshade
    what: The skill's text on linting, and the ESLint extension's use of the parser for `.shade.ts`. Not searched.
  - repo: typecv
    what: Its ESLint ignore of decorated shader files. It can drop the entry after the parser is released. Not searched.
---

<!-- doc-refs: skip-file — a proposal names a package and files that it will add -->

**Document control**

| Field                         | Record                                                                                                                                                       |
| ----------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Identity and status           | Change proposal `0200`, `status: accepted`. The front matter is the lifecycle authority.                                                                     |
| Date and attribution          | Drafted 2026-12-21 UTC by a Claude agent (Sonnet) for the orchestrating session. The date records authorship. The approval is in "Approval and plan record". |
| Applicability / Effectivity   | A new package `@typeshade/eslint-parser`. No file of `src/` changes. `eslint.config.mjs` changes in a later pull request. No release version (OD-6).         |
| Review baseline               | Branch `claude/proposal-0200-eslint-parser` at `00bd098`.                                                                                                    |
| Review and revision authority | Git records revisions. PR review and merge records establish decisions. No PR is assigned when this text is written. No issue is assigned.                   |

## What changes

This proposal adds tooling. It adds no construct to a `"use typeshade"` file. It changes no rule, no surface section and no diagnostic. It does not implement anything.

### The problem, measured

The measurements are of 2026-12-21. Tools: ESLint 10.17.0 with the `typescript-eslint` recommended set, oxlint 1.98.0, `@typescript-eslint/typescript-estree` 8.76.0.

- **[fact] Stock ESLint refuses every stage attribute.** A file with `"use typeshade";` and `@fragment export function fs(): vec4f { … }` gives `2:0 error Parsing error: Decorators are not valid here`.
- **[fact] oxlint refuses it too.** oxlint 1.98.0 gives `a.shade.ts:2:1: error: Decorators are not valid here.` and exits with 1. `oxlint --help` lists no option that replaces the parser.
- **[inference] A project plugin cannot fix oxlint.** Only an option of the oxc parser could. That is outside this repository. oxlint is related work, not part of this proposal (see "Related work").
- **[fact] `typescript-estree` can parse the file, with a loss.** With `allowInvalidAST: true` it parses the file. It drops the decorators of a function declaration from the ESTree tree. Its `typescript` peer range is `>=4.8.4 <6.1.0`.
- **[fact] This repository excludes the files.** `eslint.config.mjs` ignores `examples/**/*.shade.ts`, `journeys/**/*.shade.ts`, `src/algorithms/**/*.shade.ts` and `src/random/**/*.shade.ts`. Its header says that `*.shade.ts` is shader source, and that the TypeScript parser refuses the stage attribute (change 0130).
- **[fact] Change 0130 owes this work.** Its section "Tooling owed by the project" lists "a lint path (a parser wrapper for typescript-eslint, or `tshc lint`)" and gives it a record of its own later. This is that record.

### The proposal

- **[proposal] A package.** Add `@typeshade/eslint-parser`. It is an ESLint parser. An author sets it in `languageOptions.parser`.
- **[proposal] One export.** The package exports `parseForESLint` and `parse`, and `meta`. These are the names that ESLint requires of a parser. The package exports nothing else (see "Rules that fit shader source").
- **[proposal] Scope of version 1.** The parser supports the syntactic rule sets only. Type-aware linting is out of scope (see "Type-aware linting is out of scope").
- **[proposal] A wrapper.** The parser wraps `@typescript-eslint/parser`. It hides the decorators from that parser, calls `parseForESLint`, and puts the decorators back on the tree. Scope analysis and type information stay those of `@typescript-eslint/parser`.

An author enables the parser in `eslint.config.mjs`:

```js
import tseslint from 'typescript-eslint';
import typeshadeParser from '@typeshade/eslint-parser';

export default tseslint.config(...tseslint.configs.recommended, {
  files: ['**/*.shade.ts'],
  languageOptions: { parser: typeshadeParser },
});
```

Before, `eslint src/water.shade.ts` stops with `Parsing error: Decorators are not valid here`. After, it reports the lint results of the file, and the file leaves the `ignores` list.

### Design

The design reuses the decorator-masking design of change 0197, as the review of that change fixed it (0197, F1 to F4). The implementation writes its own code. The independent review of this change (F2 to F5, F7) fixed the steps below.

1. **Read the decorators from TypeScript's own tree.** Call `ts.createSourceFile` on the text. Visit every node, at any depth. Take each decorator that `ts.isDecorator` accepts, and that `typescript-estree` refuses. These are the decorators on a function declaration, on an overload signature (`TSDeclareFunction`), on a nested function, on a namespace member and on an `export default` function. They are the decorators where TypeScript reports `TS1206`.
2. **Leave class and member decorators to the stock parser.** A decorator on a class or on a class member is valid TypeScript. The parser does not mask it. The stock parser parses it. [fact] If the parser masked the class decorator but not the member decorator, `@dec class C { @dec m() {} }` made the spike throw `no host for decorator`, and the stock parser accepts that text (F2).
3. **Mask the decorators.** Replace the text of each masked decorator with spaces of equal length. Keep each `\n` and `\r` in place (F5). Every offset, line and column in the file stays the same.
4. **Parse.** Call `parseForESLint` of `@typescript-eslint/parser` on the masked text, with the options that ESLint passed. The result holds the AST, the scope manager, the visitor keys and the services.
5. **Parse each decorator expression.** Cut the expression text out of the original text. Parse it inside parentheses. Shift every `range` and `loc` by the offset of the expression in the file.
6. **Attach.** Put the decorators on the declaration node, in the key `decorators`. Extend the range and `loc` of the host node to cover the decorator. The host is the `ExportNamedDeclaration` or the `ExportDefaultDeclaration` when the decorator came before `export`, and the declaration otherwise. The extended range lets ESLint attach comments and report a position.
7. **Merge the tokens.** Each decorator adds the `@` token and the tokens of its expression to `ast.tokens`. The parser inserts them in the sorted order of their ranges (F4). A call such as `getTokenBefore(functionKeyword)` then returns the last token of the decorator. Test 14 holds this.
8. **Restore the comments.** The masked text has no comment inside a decorator. The parser parses the expression text of step 5, takes the comments of that parse, shifts them and merges them into `ast.comments` in sorted order (F3). Test 5 compares the result with the comments of the original text.
9. **Add the key to the visitor keys.** Return the visitor keys of `@typescript-eslint/parser` with `decorators` added to the node types that can host one. A rule and the comment attacher then reach the decorators.
10. **Keep the scope.** The decorator expression refers to a name, for example `workgroup_size` or an imported constant. The scope manager of step 4 never saw it. The parser adds one `Reference` for each identifier of a decorator expression. It skips the non-computed property key of a member expression (F7). See "Decisions of the orchestrating agent", item 3.
11. **Refuse what cannot be placed.** If a masked decorator has no host node, the parser throws an error and returns no tree. The parser never drops a decorator.
12. **A file with no masked decorator.** Step 1 finds none. The parser returns the result of `@typescript-eslint/parser` unchanged, the same object it would return.

### Type-aware linting is out of scope

- **[fact]** The independent review measured type-aware linting with the spike (F1). With `parserOptions.project` on the CLI, the single-run mode of `typescript-eslint` reads the original file from disk. Every decorated file then gives `Parsing error: Decorators are not valid here.`
- **[fact]** With `projectService`, the masked text is used. The rule `no-misused-promises` then crashes with `TypeError: Cannot read properties of undefined (reading 'arguments')`, because the decorator nodes are absent from `esTreeNodeToTSNodeMap`. The rule `no-unsafe-call` reports at every decorator.
- **[inference]** The earlier text of this proposal said that masked offsets keep type lookups right. That is false. The TypeScript program and the ESTree tree disagree on the decorator nodes, so a type-aware rule cannot rely on the map between them.
- **[proposal]** Version 1 supports and documents the syntactic rule sets only (`tseslint.configs.recommended`). It needs no project.
- **[proposal]** Type-aware linting is later work. It needs its own design and its own spike. [fact] An earlier type-aware lint run was costly on the owner's computer, so the later work also measures that cost.
- **[proposal]** The documentation says that a type-aware rule set is not supported. It names the two failures above. Test 9 holds the limitation (see "Tests owed").

### Rules that fit shader source

- **[fact] `no-undef` is not in the recommended set for TypeScript.** `typescript-eslint` turns `no-undef` off for TypeScript files, because the TypeScript checker reports an undefined name. An ambient shader name (`vec4f`, `builtin`, `location`) is therefore not reported by `tseslint.configs.recommended`. [fact] The review measured it: `no-undef` did not fire over the 241 tracked `*.shade.ts` files. Test 8 holds it.
- **[proposal] An author must not enable `no-undef` for `.shade.ts`.** The ambient names come from `shade.d.ts`, and ESLint's `no-undef` does not read it. The documentation says so.
- **[proposal] The documentation names one set.** The set is `tseslint.configs.recommended`. It needs no project. The type-aware sets (`recommendedTypeChecked` and the like) are out of scope in version 1.
- **[proposal] No preset in the first version.** The package exports no flat-config preset. The setup above is a few lines, and a preset is a package API that this repository would hold for good. A preset can be added later, with its own record, if authors repeat the same lines.
- **[fact] The recommended set reports on shader source.** The review ran the untyped `recommended` set over all 241 tracked `*.shade.ts` files. There was no fatal error. There were 43 reports.

  | Rule                                       | Reports | Cause                                                           |
  | ------------------------------------------ | ------- | --------------------------------------------------------------- |
  | `prefer-const`                             | 28      | ordinary                                                        |
  | `@typescript-eslint/no-unused-vars`        | 11      | unused entry parameters such as `gid: builtin<…>`, among others |
  | `@typescript-eslint/no-unused-expressions` | 2       | `discard;`                                                      |
  | `@typescript-eslint/no-namespace`          | 2       | namespace entries, which Rule 8.1 allows                        |

  `no-undef` did not fire.

- **[proposal] The documentation names the rules to adjust for shader source.**
  - `@typescript-eslint/no-namespace`: off. Rule 8.1 allows a namespace entry.
  - `@typescript-eslint/no-unused-expressions`: allow `discard`, or off. `discard;` is a statement of the language.
  - `@typescript-eslint/no-unused-vars`: set an `args` pattern, or note it. An entry parameter that the shader does not read is part of the signature.
  - `prefer-const`: no change. It is an ordinary report.
- **[inference]** These are costs of the tool under OD-1. They are no reason to change the language.
- **[inference] Some rules fit the language poorly.** A shader has no `console`, no `async` and no classes, and the compiler already refuses these (Rule 12.5 texts). A lint rule adds nothing there. The table above is the measured list. Test 8 measures it again.

### What it does not change

- No rule of `docs/language-design.md`, no section of `docs/use-typeshade-surface.md`, no diagnostic code, no export of `src/__api__/surface.md`, no example, no author-facing name.
- No change to `compile()`, the language service or the three backends.
- The parser reads text only. It does not check a program, so a file that `compile()` refuses (for example `@vertex()`, `TS8028`) is parsed as written and refused by the compiler as before.

### Sharing the core with the Prettier plugin

Change 0197 and this proposal use the same steps of find-and-mask and of parsing and attaching the expression. The two differ in the parse function (Prettier's, or `@typescript-eslint/parser`'s) and in what they do after the attach.

- **[proposal]** Each package keeps its own small copy of find-and-mask. The two copies are tied with `LINT.IfChange` and `ThenChange`, so that an edit of one asks for the edit of the other. There is no shared private module. See "Decisions of the orchestrating agent", item 1.

### Versioning and dependencies

- **[proposal]** `peerDependencies`: `eslint` `^9.0.0 || ^10.0.0`. The flat config and `languageOptions.parser` exist from ESLint 9. The legacy config of ESLint 8 is out of scope. The tests run on ESLint 9.39.5 and ESLint 10.17.0. [fact] The independent review measured both and found them equal (measured c).
- **[proposal]** `peerDependencies`: `@typescript-eslint/parser` `^8`. The package wraps its `parseForESLint`. A project that uses the `typescript-eslint` package has this parser already.
- **[proposal]** `peerDependencies`: `typescript` with the range `>=5.6.3 <6.1.0`. It is the intersection of the range of the `typeshade` package (`>=5.6.3 <7`) and the range of `@typescript-eslint/typescript-estree` 8.76.0 (`>=4.8.4 <6.1.0`), as in change 0197.
- **[inference]** The parser depends on the shape of the AST that `@typescript-eslint/parser` returns (`range`, `loc`, the visitor keys, the scope manager). A minor release can change it. Test 12 runs the suite on the lowest and the highest 8.x. A change of the visitor keys or of the scope manager is the likely break.
- **[proposal]** The package version starts at `0.1.0`. No release is made (OD-6).

## Why

TypeShade has its own syntax (OD-1). OD-1 says that support for that syntax in TypeScript tools is the project's work, as it is for Vue single-file components and JSX. Change 0130 listed a lint path as owed tooling. Change 0197 gave the formatter its record. This is the record of the linter.

The owner asked about oxlint and similar tools on 2026-12-21. The orchestrating session recommended two items: a proposal for an ESLint parser wrapper `@typeshade/eslint-parser`, and, for oxlint, a document that says how to ignore `*.shade.ts`. The owner answered: "ESLint 파서랑 oxlint 문서화 진행해주세요" (2026-12-21).

**Alternatives.**

1. **A parser wrapper (proposed).** Authors keep ESLint, typescript-eslint and their rule sets. One setting enables it.
2. **`tshc lint`.** The project would own a rule engine for the language. It is more work, and an author needs ESLint for the files that are not shader files. Change 0130 named it as the other option. It stays possible later.
3. **Change the spelling.** Rejected. OD-1 says that a tool's refusal is not a reason to change the language. Rule 8.1 refuses `@fragment()` too.
4. **Keep `*.shade.ts` in the `ignores` list.** This leaves the files unlinted. It is the state today, and it is the cost this proposal removes.
5. **Use `allowInvalidAST`.** Rejected by measurement: the decorators leave the tree, so no rule or comment sees them.

## Owner's decisions

This proposal rests on these entries of `docs/owner-decisions.md`. It reverses none.

- **OD-1.** TypeShade is a language of its own. A TypeScript tool's refusal is not a criterion for the language. Support in those tools is the project's work. This proposal is that work for ESLint.
- **OD-2.** A stage is written `@vertex`, `@fragment` or `@compute`. The parser reads these forms and changes none of them.
- **OD-3.** The language stays small. The proposal adds no construct and no name.
- **OD-6.** Nothing is released yet. The proposal plans no release.
- **OD-14.** The package is tooling. It adds no author-facing name and no meaning, so the agent decides the details.
- **2026-12-21, the owner's words.** "ESLint 파서랑 oxlint 문서화 진행해주세요". This answers the recommendation of the orchestrating session, which named `@typeshade/eslint-parser`. The owner approved the direction and the name. It is recorded here and is not a new entry of `docs/owner-decisions.md`, because OD-1 already decides that tool support is the project's work.
- **2026-12-21, the placement.** The owner approved `packages/prettier-plugin/` for change 0197. This proposal uses the same placement, `packages/eslint-parser/` (Decisions, item 5).
- **OD-17.** The orchestrating agent took the decisions of the former questions 1 to 6, because they are tooling details (OD-14).

## Decisions of the orchestrating agent

[fact] No question remains for the owner. The owner approved the direction and the name on 2026-12-21: "ESLint 파서랑 oxlint 문서화 진행해주세요". The orchestrating agent took the six decisions below under OD-14 and OD-17. They are tooling details. None adds an author-facing name or a meaning. Each can be undone.

1. **No shared private module.** Each package keeps a small copy of find-and-mask. The copies are tied with `LINT.IfChange` and `ThenChange`.
   - Reason: a bundled private module needs a build step. The repository has no such step, and one module does not justify one.
   - Risk: the copies drift. The tie of the two blocks asks for the edit of both.
   - Undo: yes. A shared module can replace the copies.
2. **No preset.** The documentation shows the config block, with the overrides of F6.
   - Reason: a preset is a package API that this repository holds for good. The block is a few lines.
   - Undo: yes. A preset can be added with a record of its own.
3. **Add the references of the decorator expressions to the scope.**
   - Reason: [fact] the review measured (a). Without the added references, `'N' is defined but never used` is reported for an import used only in `@compute([N])`. With about 15 lines of added references, only the truly unused import is reported.
   - Risk: the step reaches into the scope manager. [fact] `ReferenceFlag` is not exported (`ERR_PACKAGE_PATH_NOT_EXPORTED`), so the spike used the literal `1`. This is a risk of the scope step. Test 11 holds it.
   - Undo: yes. Without the step, the author disables `no-unused-vars` for those imports.
4. **The ESLint range is `^9.0.0 || ^10.0.0`.**
   - Reason: [fact] the review measured ESLint 9.39.5 and 10.17.0 with equal results (measured c).
   - Undo: yes.
5. **The package lives in `packages/eslint-parser/`.**
   - Reason: the tests need `compile()` and the language service of this tree. This is the placement of change 0197.
   - Risk: a second published package needs a publish path in `.github/workflows/publish.yml` and a place in `RELEASING.md`. Change 0197 has the same cost.
   - Undo: yes. The directory can move to its own repository before a release.
6. **The package name is `@typeshade/eslint-parser`.** [fact] On 2026-12-21 `npm view @typeshade/eslint-parser` returned `E404`: the name is free.

## Why the compiler cannot do it

[fact] The proposal adds no author-facing name, no rule, no diagnostic code and no surface form. It adds a parser outside the compiler.

**[inference]** The compiler cannot do it. ESLint selects its parser outside `compile()`, before the compiler runs. A linter inside `tshc` (alternative 2) was rejected for its cost: the project would own a rule engine.

## What it touches

The front matter lists no rule, surface section, export, code, example or name. The proposal touches these files:

- A new package directory (Decisions, item 5), with `package.json`, its source and its tests.
- The `LINT.IfChange` block of find-and-mask in the package of change 0197, and its `ThenChange` target, in the pull request that adds this package.
- `.github/workflows/publish.yml` and `RELEASING.md`.
- `eslint.config.mjs` in a later pull request of its own, including its header and a comment (Plan).
- `CHANGELOG.md`, for the entry of the package.

### Tests owed

Each test runs the parser through ESLint on a source text.

1. **Every form of Rule 8.1.** `@vertex`, `@fragment`, `@compute`, `@compute()`, `@compute([64])`, `@compute([8, 8])`, `@compute([8, 8, 2])`, and `@workgroup_size([4])` with a stage. Each parses with no error, and the decorator is in the AST.
2. **Both orders.** `@fragment export function` and `export @fragment function`, and a declaration with no `export`.
3. **Placement.** A namespace entry, a function nested in a function, an overload signature (`@vertex function ov(): void;`), and `@fragment export default function d() {}`. Each keeps its decorator. A class decorator and a member decorator stay with the stock parser.
4. **Several attributes.** `@compute([8, 8])` with `@workgroup_size([4])`, in the order written.
5. **Comments.** A comment before the decorator, after it, between it and `export`, at the end of the line, inside the arguments and between two decorators. ESLint attaches each comment. `getAllComments()` returns the same comments as a parse of the ORIGINAL text, not of the masked text (F3). The comments inside the arguments come from the parse of the expression.
6. **Nothing is lost.** For every case, the count of decorators in the source equals the count of decorators in the AST. A decorator with no host node makes the parser throw, and the test holds that.
7. **A file with no masked decorator.** The AST, the scope and the lint results equal those of `@typescript-eslint/parser`. The test runs over every tracked `.ts` file of the repository with `tseslint.configs.recommended`. [fact] The review measured 1292 repository `.ts` files: the spike parser and the stock parser gave the same 378 messages (measured d). The test also holds `@dec class C { @dec m() {} }`: the parser leaves class and member decorators to the stock parser and does not throw (F2). Test 3 holds the host rules of the other decorators.
8. **Ambient names and the adjusted rules.** A shader that uses `vec4f`, `builtin` and `location` gives no `no-undef` report and no parsing error with `tseslint.configs.recommended`. The test runs the 241 tracked `*.shade.ts` files and lists the reports. [fact] The review measured 0 fatal errors and 43 reports (F6). The test holds that the documented overrides remove the reports of `no-namespace` and `no-unused-expressions`.
9. **Type-aware linting is documented as unsupported.** The test holds the limitation of F1. A source with a decorator, linted with `parserOptions.project`, ends with the parsing error of the stock parser, and the documentation names that error. The test also reads the documentation and holds that it states the limitation. [proposal] A later change that adds type-aware support replaces this test.
10. **Both halves.** The same sources go through `compile()` and the language service, and the diagnostics are unchanged by the parser. This follows the rule "A test reads both halves" of `CLAUDE.md`.
11. **The scope.** An import used only in a decorator expression is not reported by `no-unused-vars` (Decisions, item 3).
12. **Versions.** The suite runs with ESLint 9.39.5 and 10.17.0, and with `@typescript-eslint/parser` 8 at the lowest and the highest tested.
13. **Fixes.** An autofix of a rule on a decorated file keeps the decorator text byte for byte. [fact] The review measured that `--fix` kept the decorators byte for byte (measured e).
14. **Tokens.** `getTokenBefore` of the `function` keyword returns the last token of the decorator. The `@` token and the expression tokens are in `ast.tokens` in sorted order (F4).

### Impact estimate

- **Known.** One new package. No change to `src/`. Dependencies: `eslint`, `@typescript-eslint/parser` and `typescript` (peers).
- **Known.** [fact] A spike of about 150 lines exists outside the repository. The independent review built it and ran it (Independent review record). The final size is unknown.
- **Unknown.** The cost of type-aware support. It is out of scope and needs its own design.
- **Decisions before acceptance.** None open.

### Plan

1. Merge this proposal as `accepted`.
2. Add the package and its tests in one pull request. Its commits say `Change: 0200`.
3. In a later pull request of its own, remove the four `*.shade.ts` entries from the `ignores` list of `eslint.config.mjs`, set the parser for `**/*.shade.ts` and apply the rule overrides of F6. The same pull request rewrites the header of `eslint.config.mjs` (lines 6 and 7, "so it is not linted") and the comment at lines 28 and 29. The pull request then adds 241 files to `bun run lint`. It fixes the reports or records each one.
4. Release when OD-6 allows.

### Related work

- **[proposal] oxlint.** A document says how an author ignores `*.shade.ts` in oxlint (`ignorePatterns`). It is a pull request of its own and not part of this proposal. oxlint 1.98.0 refuses the decorator and offers no option to replace the parser. The document says that a change of the oxc parser is the only fix, and that it is outside this repository.

### Independent review record

Reviewer: a Claude agent (Opus 5.5) that did not write the proposal. Date: 2026-12-21. Configuration: ESLint 10.17.0 and 9.39.5, `typescript-eslint` and `@typescript-eslint/parser` 8.76.0, typescript 6.0.3, node 22.23.5. Basis: a spike of about 150 lines at `/tmp/claude-0/s/382174076930/scratchpad/eslint-spike/`. The spike is not in the repository.

**Findings and answers.**

- **F1, blocking. [fact]** Type-aware linting fails. With `parserOptions.project` on the CLI, the single-run mode of `typescript-eslint` reads the original file from disk, and every decorated file gives `Parsing error: Decorators are not valid here.` With `projectService`, the masked text is used, but `no-misused-promises` crashes (`TypeError: Cannot read properties of undefined (reading 'arguments')`, decorator nodes absent from `esTreeNodeToTSNodeMap`) and `no-unsafe-call` fires at every decorator. The inference of the first text, that masked offsets keep type lookups right, is false.
  - Answer: fixed. Version 1 supports and documents the syntactic rule sets only. Type-aware linting is out of scope and is later work with its own design and spike. The inference is rewritten, and Tests owed 9 holds the documented limitation. The text cites an earlier type-aware lint run that was costly on the owner's computer.
- **F2, should fix. [fact]** `@dec class C { @dec m() {} }` makes the parser throw (`no host for decorator`). The stock parser accepts it.
  - Answer: fixed. Design steps 1 and 2 mask only the decorators that `typescript-estree` refuses. Class and member decorators stay with the stock parser. Tests owed 7 has the case.
- **F3, should fix. [fact]** Test 5 must compare comments with the original text. Comments inside decorator arguments are masked away and must be added back from the expression parse.
  - Answer: fixed. Design step 8 and Tests owed 5.
- **F4, should fix. [inference]** The `@` token and the expression tokens must be merged into `ast.tokens` in sorted order.
  - Answer: fixed. Design step 7. Tests owed 14 holds `getTokenBefore` of the `function` keyword.
- **F5, should fix. [fact]** Masking must keep `\n` and `\r` in place.
  - Answer: fixed. Design step 3.
- **F6, should fix. [fact]** The untyped `recommended` set over all 241 tracked `*.shade.ts` files gave 0 fatal errors and 43 reports: `prefer-const` 28, `@typescript-eslint/no-unused-vars` 11 (among them unused entry parameters such as `gid: builtin<…>`), `@typescript-eslint/no-unused-expressions` 2 (`discard;`), `@typescript-eslint/no-namespace` 2 (namespace entries, which Rule 8.1 allows). `no-undef` did not fire.
  - Answer: fixed. The documentation names the rules to adjust and why ("Rules that fit shader source"). These are costs of the tool under OD-1, not reasons to change the language. The sentence that no rule needs to be turned off is replaced.
- **F7, note. [fact]** The scope step uses the exported `Reference` class. `ReferenceFlag` is not exported (`ERR_PACKAGE_PATH_NOT_EXPORTED`), and the spike uses the literal `1`. The step skips non-computed member property keys. Measured (a): without added references, `'N' is defined but never used` is reported for an import used only in `@compute([N])`. With about 15 lines of added references, only the truly unused import is reported.
  - Answer: recorded as a risk of the scope step (Design step 10, Decisions item 3). Tests owed 11 holds it.
- **F8, note.** Most questions are tooling details that the agent decides under OD-14 and OD-17.
  - Answer: fixed. Questions 1 to 6 are now decisions with reasons ("Decisions of the orchestrating agent"). The owner's words of 2026-12-21 approve the direction and the name. No open owner question remains.
- **F9, note. [fact]** Plan step 3 must also rewrite the `eslint.config.mjs` header (lines 6 and 7, "so it is not linted") and its comment at lines 28 and 29. It adds 241 files to `bun run lint`.
  - Answer: fixed in Plan step 3.
- **F10, note.** The impact estimate said that no spike was built.
  - Answer: fixed. A spike of about 150 lines exists outside the repository (Impact estimate).

**Other measurements. [fact]**

- (c) ESLint 9.39.5 and 10.17.0 gave identical results.
- (d) Over 1292 repository `.ts` files, the spike parser and the stock parser gave the same 378 messages.
- (e) `--fix` kept the decorators byte for byte.

**Answers to the five questions of `changes/README.md`.**

1. **What does an author learn?** Nothing in the language. An author sets the parser for `*.shade.ts` in `eslint.config.mjs` and adjusts a few rules.
2. **Can the compiler do it?** No. ESLint selects its parser outside `compile()`.
3. **Does it conflict with a principle or a rule?** No. It rests on OD-1, OD-2, OD-3, OD-6 and OD-14, and reverses none.
4. **What does an example look like before and after?** Before, `eslint src/water.shade.ts` stops with `Parsing error: Decorators are not valid here`. After, it reports the lint results of the file.
5. **What does it remove?** The four `*.shade.ts` entries of the `ignores` list of `eslint.config.mjs`, in a later pull request.

**Open findings:** none.

### Approval and plan record

- **[fact]** 2026-12-21, "ESLint 파서랑 oxlint 문서화 진행해주세요": the owner approved the direction (a proposal for the parser, and a document for oxlint) and the name `@typeshade/eslint-parser`. The recommendation that this answers named the package.
- **[fact]** The independent review ran on 2026-12-21 (above). All findings are fixed in the text. Open findings: none.
- **[fact]** The orchestrating agent took the decisions of the former questions 1 to 6 under OD-17 ("Decisions of the orchestrating agent").
- **[open]** The merge reference and the approved revision are not yet recorded.

### Configuration and validation record

This record does not yet apply. Delivery will require the implementing commits, the tested configuration (ESLint, `@typescript-eslint/parser`, `typescript` versions), the functional results of Tests owed and the document audit.

## What it owes downstream

Each item is expected work. No downstream repository was searched.

- **typeshade.github.io.** A section on linting, with the `eslint.config` text and the type-aware setup, in English and in Korean.
- **vscode-typeshade.** The skill's text on linting. The ESLint extension then lints `.shade.ts` with the parser.
- **typecv.** Its ESLint ignore of decorated shader files, after the parser is released.
