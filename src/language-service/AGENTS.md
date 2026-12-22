<!-- Parent: ../AGENTS.md -->
<!-- Generated: 2026-12-06 -->

# src/language-service

Editor service over the compiler. Score 19: 193 files, 7 subdirectories, barrel at `index.ts`. `src/AGENTS.md` describes the subpath; this file holds the local rules.

## Structure

- `index.ts`: public barrel (the `./language-service` export). `service.ts`: `createTypeshadeLanguageService`. `types.ts`: shared `Typeshade*` types.
- `ambient.ts`, `docs.ts`: thin barrels over `ambient/` and `docs/`. `service/` holds the implementation behind `service.ts`.
- `diagnostics/` (31 files) is the largest part. `hover/`, `projection/`: one part each.
- `quick-info/` reads the symbol under a position on the 7.1 Checker and composes its display line, documentation, tags and span (`quick-info.ts`; `declaration-word.ts` is the table of the words a line starts with). `hover/` adds TypeShade's own lines to that, and renders one model of a name, `HoverName` (`name-model.ts`, `render-name.ts`, change 0201), for the hover, signature help and the completion's detail. A builtin's line comes from its forms (`forms.ts`, `call-line.ts`, `builtin-target.ts`, `builtin-hover.ts`): the `core.def` rows that `resolveBuiltinRow` selects and the ambient declarations. A name bound to a member of `Math`, by a `const` or a pattern, shows the line of the member (`bound-member.ts`). `ambient-library.ts` indexes the declarations of the ambient file once per text and holds the forms, written from the declarations' own type nodes, so a builtin away from a call costs no round trip and the forms survive snapshots; at a call only the resolved signature is asked (`hover/round-trips.test.ts` holds the bounds). The 7.1 API has no display parts and no documentation of a signature, so `tags-of.ts` reads the TSDoc of a declaration from its JSDoc nodes and renders a `{@link}` as Markdown. `signature-help/builtin-help.ts` gives the signatures of a builtin call from the same forms. `definition/` gives the declaration sites of the node under a position (`definition-sites.ts`); `definition-entries.ts` filters them by position (decorator, builtin id, type or value, resolved call) and `definition.ts` turns them into locations.
- `semantic-tokens/` classifies a document in three layers. `syntax-tokens.ts` walks the tokens of the syntax tree (keyword, number, operator, string). `symbol-tokens.ts` asks the checker for the symbol of every identifier in batches (`identifier-symbols.ts`, `type-reclassification.ts`: 964 identifiers in at most six batched round trips), and `token-kinds.ts` and `token-modifiers.ts` turn symbols into token kinds and modifiers. `overlay.ts` and `semantic-tokens.ts` add the TypeShade kinds (`gpu`, `entry`, `resource`, `decorator`, `builtin`). No token has the modifier `defaultLibrary`: the 5.6 service never set it, because the ambient lib was not a default lib.
- `completions/` answers in four steps. `completion-context.ts` tells a comment, a string and code apart. `builtin-ids.ts`, `slot-kinds.ts` and `typeshade-items.ts` give the TypeShade items (builtin ids by stage, attributes, `vec2/3/4` snippets). `typescript-completions.ts` asks `languageService.getCompletionsAtPosition` with `includeSymbol`, orders the list as the 5.6 service did (`sortText`, then the name, by `Intl.Collator`), and maps each entry through `completion-kinds.ts`; `builtin-details.ts` gives each entry's `detail` and `documentation` from the renderer, through the entry's symbol (`includeSymbol`); an entry with no symbol gets none, and the class name of a heritage clause is a type position. `entry-filter.ts` holds what 7.1 lists and the old service did not: computed-name entries after a `.`, names that are no identifier, class members outside a class body or an object literal, a type parameter inside its own declaration. The session sets `includeCompletionsForModuleExports: false`, or a scope completion throws.
- `session/` holds the one TypeScript 7.1 program of a service. `language-session.ts` joins the documents (`document-store.ts`, `imported-documents.ts`, `package-manifests.ts`), the plan of the program (`program-plan.ts`, `import-closure.ts`, `projections.ts`) and its snapshot (`program-snapshot.ts`, `ambient-base.ts`, `snapshot-pool.ts`). `request.ts` runs a request on the shared API and runs it again once after `TypeScriptProcessLost`; before `initCompiler()` in a browser it gives each request's empty answer, and `getDiagnostics` gives `TS8081` (`service/not-initialized.ts`). `program-view.ts` is what one request reads: the program, the checker, the language service and the program paths (`program-paths.ts`).
- A feature of the service takes `(view: ProgramView, uri, offset, ...)` and fetches no program of its own. `service.ts` imports each feature from its final file. Every feature is implemented, and nothing calls `notMigrated` of `service/not-migrated.ts` any more. `getCompiledOutput` is implemented in `compiled-output/` (the design gave it to LS-4). The last task deletes `service/not-migrated.ts`. `readers` in `service/import-hooks.ts` is an older module-level WeakMap that `importHooksOf` still reads. A request runs again once after `TypeScriptProcessLost`, so a request body only returns values, and the workspace remembers each host read and each `resolveImport` call for one store generation.
- `ambient/generated-builtins.ts` is hand-written code. It puts the overloads generated from `COREDEF` into `SHADE_DTS` and writes the TSDoc and the layout of each function declaration, with the helpers beside it (`declared-function.ts`, `function-layout.ts`, `function-doc-parts.ts`, `function-remarks.ts`, `function-links.ts`). The text of `SHADE_DTS` is built when the module loads. Nothing in `ambient/` is baked.
- `wgsl-spec/` holds the anchors and the descriptions of the WGSL specification. `anchors.ts`, `descriptions.ts` and `descriptions/` are generated by `scripts/bake-wgsl-names.ts` (change 0201). Do not edit them by hand.
- `parity-corpus/` holds the answers of the TypeScript 5.6.3 service (`data/*.json.gz`, gzipped JSON) and the code that captures and compares them (change 0198). Regenerate: extract `origin/main` into a separate folder, run `bun install --frozen-lockfile` there, then `bun src/language-service/parity-corpus/capture-cli.ts --root <that folder> --commit <its sha>`. `compareSource` of `parity-corpus/compare.ts` replays a source against another service.
  - Deviations from the design: the 4 MB cap is measured on the gzipped bytes (1.84 MB; labels-only completions do not bring it under 4 MB). The stamp is `cf31201d2` of `main`, re-captured with 5.6.3 under Bun 1.5.0 on 2026-12-22 after change 0201 batch 3 changed the doc texts on purpose (the capture before it: `2377254`, after batch 2) (design: `7f4317a9f`; first capture `1b6baa217`). `math-call` is never sampled, since no example calls `Math.`. Only 4 of the 9 fixture files export source text.
  - Each task enables its features in `parity-corpus/enabled-features.ts` and lists accepted differences with a cause in `parity-corpus/expected-differences.json`, narrowed by `at` or by the `labels` of what differs (the items of a completion list, the hovered name, the function of a signature help). An entry with no `source` holds in every source: a change of the documentation of a builtin is one entry with its labels. An entry, or a label of it, that reaches no difference fails the test.

## Where to look

| Task                     | Location                                                                                                                                                                |
| ------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| A diagnostic             | `diagnostics/` (`diagnostics/refused-uses.ts`, `diagnostics/gpu-arithmetic.ts`)                                                                                         |
| Hover text               | `hover/hover-at.ts`, `hover/name-model.ts`, `hover/render-name.ts`, `hover/forms.ts`, `hover/call-line.ts`, `quick-info/`, `docs/function-docs.ts`, `docs/type-docs.ts` |
| Completions              | `completions/typescript-completions.ts`, `completions/entry-filter.ts`                                                                                                  |
| Projection to TypeScript | `projection.ts`, `projection/`                                                                                                                                          |
| Built-in signatures      | `builtin-signatures.ts`, `docs/parameter-names/` (the parameter names), `docs/form-texts/` (the parameter and result texts)                                             |
| Navigation and tokens    | `references/`, `rename/`, `signature-help/`, `navigation/`, `definition/`, `semantic-tokens/`                                                                           |
| The program of a service | `session/language-session.ts`, `session/program-snapshot.ts`                                                                                                            |

## Deviations and cautions

- `rename` and `prepareRename` refuse the keyword `this`. TypeScript 5.6 answered with the class name as placeholder and replaced every `this` with the new name, which is invalid code.
- Do not pass `TypeFormatFlags.NoTruncation` to `typeToString` in a hover or a label. 7.1 infers the alias-less mapped type `ReadView<vec2>` for a `uniform<T>` member, and an untruncated label is megabytes long (5.6 truncated).

## Conventions

- A test sits beside its source. The name of a fixture file ends in -fixtures (for example `src/language-service/ambient-fixtures.ts`).
- A test suffix names the concern: `-invariants`, `-parity`, `-refusals`, `-repeats`, `.backend-throw`.
- `ambient.ts` and `docs.ts` keep import paths stable. Add parts in the subdirectory, not in the barrel.
- Diagnostic files use a prefix: `refused-`, `same-mistake-`, `gpu-`.

## Anti-patterns

- `src/code-shape-core.test.ts` lets this directory import `core` only, among the layers it models.
- `src/both-halves-policy.test.ts` skips this directory by design.
- `src/api-surface.test.ts` pins the export count of `./language-service`, and `src/author-names.test.ts` pins `SHADE_DTS`. A new public export needs a re-bake: `bake:api-surface`, `bake:author-names`.
- Hotspot: `projection.ts` (360). Do not grow it.
