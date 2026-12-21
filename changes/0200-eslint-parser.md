---
id: '0200'
title: An author lints a `"use typeshade"` file with ESLint through the package `@typeshade/eslint-parser`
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
| Identity and status           | Change proposal `0200`, `status: draft`. The front matter is the lifecycle authority.                                                                        |
| Date and attribution          | Drafted 2026-12-21 UTC by a Claude agent (Sonnet) for the orchestrating session. The date records authorship. The approval is in "Approval and plan record". |
| Applicability / Effectivity   | A new package `@typeshade/eslint-parser`. No file of `src/` changes. `eslint.config.mjs` changes in a later pull request. No release version (OD-6).         |
| Review baseline               | `origin/main` at the commit where this file was written.                                                                                                     |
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

The design reuses the decorator-masking design of change 0197, as the review of that change fixed it (0197, F1 to F4). The implementation writes its own code.

1. **Read the decorators from TypeScript's own tree.** Call `ts.createSourceFile` on the text. Visit every node, at any depth. Take each decorator that `ts.isDecorator` accepts, on any kind of node: a function declaration, an overload signature (`TSDeclareFunction`), a nested function, a namespace member, an `export default` function.
2. **Mask the decorators.** Replace the text of each decorator with spaces of equal length. Every offset, line and column in the file stays the same.
3. **Parse.** Call `parseForESLint` of `@typescript-eslint/parser` on the masked text, with the options that ESLint passed. The result holds the AST, the scope manager, the visitor keys and the services.
4. **Parse each decorator expression.** Cut the expression text out of the original text. Parse it inside parentheses. Shift every `range` and `loc` by the offset of the expression in the file.
5. **Attach.** Put the decorators on the declaration node, in the key `decorators`. Extend the range and `loc` of the host node to cover the decorator. The host is the `ExportNamedDeclaration` or the `ExportDefaultDeclaration` when the decorator came before `export`, and the declaration otherwise. The extended range lets ESLint attach comments and report a position.
6. **Add the key to the visitor keys.** Return the visitor keys of `@typescript-eslint/parser` with `decorators` added to the node types that can host one. A rule and the comment attacher then reach the decorators.
7. **Keep the scope.** The decorator expression refers to a name, for example `workgroup_size`. The scope manager of step 3 never saw it. The parser adds the references of the decorator expressions to the scope manager, so that `no-unused-vars` does not report an import that only a decorator uses. See Question 3.
8. **Refuse what cannot be placed.** If a decorator has no host node, the parser throws an error and returns no tree. The parser never drops a decorator.
9. **A file with no decorator.** Step 1 finds none. The parser returns the result of `@typescript-eslint/parser` unchanged, the same object it would return.

**[inference]** The type-aware path keeps working. The masked text has the same offsets as the original, so a type-aware rule that asks the TypeScript program for a node by position gets the right node. The program reads the masked text, and `tsc` would refuse the decorators of the original (`TS1206`). A masked program has no such error. Test 9 holds this.

### Rules that fit shader source

- **[fact] `no-undef` is not in the recommended set for TypeScript.** `typescript-eslint` turns `no-undef` off for TypeScript files, because the TypeScript checker reports an undefined name. An ambient shader name (`vec4f`, `builtin`, `location`) is therefore not reported by `tseslint.configs.recommended`. [inference] This is from the `typescript-eslint` documentation and was not measured here. Test 8 measures it.
- **[proposal] An author must not enable `no-undef` for `.shade.ts`.** The ambient names come from `shade.d.ts`, and ESLint's `no-undef` does not read it. The documentation says so.
- **[fact] A type-aware rule needs the ambient file.** The ambient shader types come from `shade.d.ts`. The README section "Type-checking `.shade.ts` with tsc" shows the `tsconfig.shade.json` that includes it. A type-aware rule (`parserOptions.project`, or `projectService`) must use that project. Without it, every shader type is `any` or an error type, and rules such as `no-unsafe-assignment` report noise.
- **[proposal] The documentation names two sets.** The syntactic set is `tseslint.configs.recommended`. It needs no project. The type-aware set is `tseslint.configs.recommendedTypeChecked`, with `parserOptions.project` set to `tsconfig.shade.json`.
- **[proposal] No preset in the first version.** The package exports no flat-config preset. The setup above is three lines, and a preset is a package API that this repository would hold for good. A preset can be added later, with its own record, if authors repeat the same lines. See Question 2.
- **[inference] Some rules fit the language poorly.** A shader has no `console`, no `async` and no classes, and the compiler already refuses these (Rule 12.5 texts). A lint rule adds nothing there. The documentation lists no rule to turn off. It names the ones that Test 8 finds noisy.

### What it does not change

- No rule of `docs/language-design.md`, no section of `docs/use-typeshade-surface.md`, no diagnostic code, no export of `src/__api__/surface.md`, no example, no author-facing name.
- No change to `compile()`, the language service or the three backends.
- The parser reads text only. It does not check a program, so a file that `compile()` refuses (for example `@vertex()`, `TS8028`) is parsed as written and refused by the compiler as before.

### Sharing the core with the Prettier plugin

Change 0197 and this proposal use the same steps 1, 2, 4 and 5: find, mask, parse the expression and attach. The two differ in the parse function (Prettier's, or `@typescript-eslint/parser`'s) and in what they do after the attach.

- **[proposal]** Put the shared steps in one internal module, with the parse function as an argument. See Question 1.

### Versioning and dependencies

- **[proposal]** `peerDependencies`: `eslint` `^9.0.0 || ^10.0.0`. The flat config and `languageOptions.parser` exist from ESLint 9. The legacy config of ESLint 8 is out of scope. The tests run on ESLint 9 (lowest) and the highest 10. See Question 4.
- **[proposal]** `peerDependencies`: `@typescript-eslint/parser` `^8`. The package wraps its `parseForESLint`. A project that uses the `typescript-eslint` package has this parser already.
- **[proposal]** `peerDependencies`: `typescript` with the range `>=5.6.3 <6.1.0`. It is the intersection of the range of the `typeshade` package (`>=5.6.3 <7`) and the range of `@typescript-eslint/typescript-estree` 8.76.0 (`>=4.8.4 <6.1.0`), as in change 0197.
- **[inference]** The parser depends on the shape of the AST that `@typescript-eslint/parser` returns (`range`, `loc`, the visitor keys, the scope manager). A minor release can change it. Test 12 runs the suite on the lowest and the highest 8.x.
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
- **2026-12-21, the owner's words.** "ESLint 파서랑 oxlint 문서화 진행해주세요". This answers the recommendation of the orchestrating session. It is recorded here and is not a new entry of `docs/owner-decisions.md`, because OD-1 already decides that tool support is the project's work.
- **2026-12-21, the placement.** The owner approved `packages/prettier-plugin/` for change 0197. This proposal uses the same placement, `packages/eslint-parser/`. The owner has not yet answered for this package (Question 5).

## Questions for the owner

1. **How the two packages share the core.** Recommendation: one internal module, `packages/decorator-core/`, marked `"private": true`. Each package bundles it at build time.
   - Action: add the module. Both packages import it. It is not published on its own.
   - Reason: the two packages then cannot drift. A fix of a masking defect lands once.
   - Risk: the build of each package must bundle the module. This is a build step that the repository has no example of today.
   - Undo: yes. The module can be copied into each package.
   - Other options: (a) `@typeshade/eslint-parser` depends on `@typeshade/prettier-plugin`: an ESLint user then installs Prettier, so this is rejected. (b) Two copies of the code: simple, and the copies drift.
2. **A flat-config preset.** Recommendation: ship none in the first version (Rules that fit shader source).
   - Reason: a preset is a package API that this repository holds for good. The setup is three lines.
   - Risk: every author writes the same three lines.
   - Undo: yes. A preset can be added later, with a record of its own.
3. **The scope references of a decorator.** Recommendation: add them (Design, step 7).
   - Reason: a decorator expression such as `@workgroup_size([4])` can name an import. A lint rule that reports unused imports is wrong without the reference.
   - Risk: this reaches into the scope manager of `@typescript-eslint/parser`, which is a less stable surface than the AST.
   - Undo: yes. Without it, the author disables `no-unused-vars` for those imports.
   - Other option: leave the scope as it is, and document the false report.
4. **The ESLint range.** Recommendation: `^9.0.0 || ^10.0.0`.
   - Reason: it is the range of the flat config. ESLint 10.17.0 is the measured version.
   - Risk: ESLint 9 is not measured yet. Test 12 measures it.
   - Undo: yes.
5. **Where the package lives.** Recommendation: `packages/eslint-parser/`, with its own `package.json`, as the owner approved for `packages/prettier-plugin/`.
   - Action: add the directory and its tests here.
   - Reason: the tests need `compile()` and the language service of this tree (Tests owed).
   - Risk: a second published package needs a publish path in `.github/workflows/publish.yml` and a place in `RELEASING.md`. Change 0197 has the same cost.
   - Undo: yes. The directory can move to its own repository before a release.
6. **The package name.** Recommendation: `@typeshade/eslint-parser`, as the owner said. [fact] On 2026-12-21 `npm view @typeshade/eslint-parser` returned `E404`: the name is free.

## Why the compiler cannot do it

[fact] The proposal adds no author-facing name, no rule, no diagnostic code and no surface form. It adds a parser outside the compiler.

**[inference]** The compiler cannot do it. ESLint selects its parser outside `compile()`, before the compiler runs. A linter inside `tshc` (alternative 2) was rejected for its cost: the project would own a rule engine.

## What it touches

The front matter lists no rule, surface section, export, code, example or name. The proposal touches these files:

- A new package directory (Question 5), with `package.json`, its source and its tests.
- The shared module of Question 1, if the owner accepts it. Change 0197's package then imports it, in the pull request that adds it.
- `.github/workflows/publish.yml` and `RELEASING.md`, if the package lives here.
- `eslint.config.mjs` in a later pull request of its own (Plan).
- `CHANGELOG.md`, for the entry of the package.

### Tests owed

Each test runs the parser through ESLint on a source text.

1. **Every form of Rule 8.1.** `@vertex`, `@fragment`, `@compute`, `@compute()`, `@compute([64])`, `@compute([8, 8])`, `@compute([8, 8, 2])`, and `@workgroup_size([4])` with a stage. Each parses with no error, and the decorator is in the AST.
2. **Both orders.** `@fragment export function` and `export @fragment function`, and a declaration with no `export`.
3. **Placement.** A namespace entry, a function nested in a function, an overload signature (`@vertex function ov(): void;`), and `@fragment export default function d() {}`. Each keeps its decorator.
4. **Several attributes.** `@compute([8, 8])` with `@workgroup_size([4])`, in the order written.
5. **Comments.** A comment before the decorator, after it, between it and `export`, at the end of the line, inside the arguments and between two decorators. ESLint attaches each comment, and `getAllComments()` returns the same comments as for the masked text.
6. **Nothing is lost.** For every case, the count of decorators in the source equals the count of decorators in the AST. A decorator with no host node makes the parser throw, and the test holds that.
7. **A file with no decorator.** The AST, the scope and the lint results equal those of `@typescript-eslint/parser`. The test runs over every tracked `.ts` file of the repository with `tseslint.configs.recommended`.
8. **Ambient names.** A shader that uses `vec4f`, `builtin` and `location` gives no `no-undef` report and no parsing error with `tseslint.configs.recommended`. The test also runs `recommendedTypeChecked` and lists the rules that report noise.
9. **Typed linting.** With `tsconfig.shade.json` and the ambient file, a type-aware rule reports a real error and no error for a stage attribute. The test also holds that a node found by position is the right node.
10. **Both halves.** The same sources go through `compile()` and the language service, and the diagnostics are unchanged by the parser. This follows the rule "A test reads both halves" of `CLAUDE.md`.
11. **The scope.** An import used only in a decorator expression is not reported by `no-unused-vars` (Question 3).
12. **Versions.** The suite runs with ESLint 9 and the highest supported 10, and with `@typescript-eslint/parser` 8 at the lowest and the highest tested.
13. **Fixes.** An autofix of a rule on a decorated file keeps the decorator text byte for byte.

### Draft impact estimate

- **Known.** One new package. No change to `src/`. Dependencies: `eslint`, `@typescript-eslint/parser` and `typescript` (peers).
- **Unknown.** The size of the package and the cost of the scope step (Question 3). Basis: no spike was built for this text.
- **Decisions before acceptance.** Questions 1 to 6.

### Plan

1. Merge this proposal as `accepted`.
2. Add the package and its tests in one pull request. Its commits say `Change: 0200`.
3. In a later pull request of its own, remove the four `*.shade.ts` entries from the `ignores` list of `eslint.config.mjs`, set the parser for `**/*.shade.ts` and run `bun run lint`. The pull request fixes the reports or records each one.
4. Release when OD-6 allows.

### Related work

- **[proposal] oxlint.** A document says how an author ignores `*.shade.ts` in oxlint (`ignorePatterns`). It is a pull request of its own and not part of this proposal. oxlint 1.98.0 refuses the decorator and offers no option to replace the parser. The document says that a change of the oxc parser is the only fix, and that it is outside this repository.

### Independent review record

Not yet run.

### Approval and plan record

- **[fact]** 2026-12-21, "ESLint 파서랑 oxlint 문서화 진행해주세요": a proposal for the parser, and a document for oxlint.
- **[open]** Questions 1 to 6 have no answer. The status stays `draft`.
- **[open]** The merge reference and the approved revision are not yet recorded.

### Configuration and validation record

This record does not yet apply. Delivery will require the implementing commits, the tested configuration (ESLint, `@typescript-eslint/parser`, `typescript` versions), the functional results of Tests owed and the document audit.

## What it owes downstream

Each item is expected work. No downstream repository was searched.

- **typeshade.github.io.** A section on linting, with the `eslint.config` text and the type-aware setup, in English and in Korean.
- **vscode-typeshade.** The skill's text on linting. The ESLint extension then lints `.shade.ts` with the parser.
- **typecv.** Its ESLint ignore of decorated shader files, after the parser is released.
