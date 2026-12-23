<!-- Parent: ../../AGENTS.md -->
<!-- Generated: 2026-12-06 -->

# src/compiler/ts

## Purpose

The `"use typeshade"` front end. It is the largest directory of `src`: 618 files in the directory itself (1363 with subdirectories),
with a test beside each module. Score 27 (files >20, subdirectories >5, high fan-in). The file
table of `src/AGENTS.md` names the main modules. This file adds the rules for working here.

## Where to look

| Task                                       | Location                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| ------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Public barrel of the front end             | `index.ts`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| One file to IR                             | `source-file.ts` (`compileTsSource`) and `source-file/`                                                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| The `API` session, parsing and snapshots   | `program/` (change 0198; see `src/AGENTS.md`)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| Several files, import linking              | `module.ts`, `link.ts`, `link/`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| Lower an expression, statement or function | `lower/` (see `lower/AGENTS.md`)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| Scope, bindings, diagnostics context       | `context.ts`, `binding-model.ts`, `bindings.ts`, `diagnostic.ts`; `declared-name.ts` (`declaredNameAt`: the emitted name of the declaration an author name reads); `file-function.ts` (the declaration a callee or `N.member` names); `local-function.ts` (the function inside a function that a name gives, and the result type of a function parameter); `scope-statements.ts` (the statements of a block or of the clauses of a `switch`)                                                                                       |
| Diagnostic codes                           | `codes.ts` (`TS_CODES`), `code-gaps.ts` (`CODE_GAPS`)                                                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| `CompileOptions.resources` (change 0181)   | `resources/` (`check.ts` applies and checks a declaration, `sampler-check.ts`, `format-table.ts`)                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| Type names to IR types                     | `type-map.ts` and `type-map/`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| Structs, unions, tagged values             | `structs.ts` and `structs/`, `union/`, `tagged/`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| Number typing                              | `abstract-const.ts` and `abstract-const/` (`constructor-callee.ts` says which value constructor a call in the source names, and nothing where a declared function takes the call), `lit-coerce.ts`, `use-inference.ts`, `chosen-f32/` and `use-inference/`, `numeric.ts`, `operand-types.ts` (the type of a product and of a broadcast), `widen-to-double.ts`, `written-literal.ts`, `numeric-suffix.ts`, `untyped-integer.ts`, `double-value.ts`, `literal-doubles.ts`, `lower/written-positions.ts`, `lower/two-reading-uses.ts` |
| Optional values                            | `optional.ts` and `optional/`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| Host face and view of a shader file        | `host-face.ts` and `host-face/`, `host-view.ts`, `host-module.ts`, `host-module-gl.ts`, `host-module-cpu.ts`, `compact-shader-text.ts` (the `compact` option, change 0187)                                                                                                                                                                                                                                                                                                                                                         |
| Loop bounds                                | `loop-bound/`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| Refusal sentences and remedies             | `refused-names.ts`, `unknown-names.ts`, `mixed-precision.ts` (an `f32` beside a double), `compound-mismatch.ts` (the value of a compound assignment and the step of a loop), `remedies/`, `remedy-lines/`, `hidden-casts.ts` (a sentence offers no conversion that a declared function hides, Rule 9.5)                                                                                                                                                                                                                            |
| Host functions (change 0209)               | `host-functions/`: the `declare function` of a host symbol (checks, call, linking of one name, the guard of a build); `sequence/loop-condition.ts` refuses it in a loop update                                                                                                                                                                                                                                                                                                                                                     |

## Structure

Most directories pair with a sibling file of the same name (`link.ts` and `link/`). The file
is the facade. The directory holds its parts. Other code imports the facade, not the parts.
`index.ts` is the only barrel. Most modules have no barrel: import them by path.

## Conventions

- Import with the `.js` suffix, as every file here does.
- Keep one diagnostic code per refusal kind. Add a code to `TS_CODES` in `codes.ts`. Never
  reuse a retired number: `CODE_GAPS` lists the gaps, and a test reads it.
- Build a diagnostic with `makeDiagnostic` (`diagnostic.ts`). Lowering code calls
  `pushDiag` (`lower/push-diag.ts`).
- Write each refusal as a sentence with a remedy. Use `remedies/` and `remedy-lines/`
  before a new sentence helper.
- A module that imports `typescript` at module scope stays in this directory. Code that must
  load without the front end (`runtime`, `emit`, `fuse`) must not import from here.
- A test sits beside its subject, named with the suffix `.test.ts`. Tests here import from `bun:test`, and often
  `src/testing/both-halves.ts` (`bothHalves`) to hold the emitters and the oracle together.

## Anti-patterns

- Do not add an author-facing name here without the rule of `docs/language-design.md` and,
  for the ambient library, `bun run bake:author-names`.
- Do not read a source location from lowered nodes. Lowering rebuilds nodes. Read it from the
  authored module (`src/core/diagnostics/loc.ts`).
- Do not add a parallel file next to an existing facade. Extend the directory of that facade.
- Do not put a hotspot higher: `abstract-const.ts`, `lit-coerce.ts`,
  `module-const.ts`, `context.ts` and `source-file.ts` are 400 to 3400 lines. Split by
  concern into the matching directory when you add to one.
