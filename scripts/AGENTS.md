<!-- Parent: ../AGENTS.md -->
<!-- Generated: 2026-12-06 -->

# scripts

## Purpose

Standalone tooling of the repository: gates, bakers, policy checks, benchmarks, hooks and the issue-scope reader. Score 27: 144 entries, 11 subdirectories, own test files, many CLI entries. `../AGENTS.md` (Tests, Gate discipline, Docs follow the code) says what each gate proves. This file says how the files are laid out.

## Structure

| Directory                               | Holds                                                                                    |
| --------------------------------------- | ---------------------------------------------------------------------------------------- |
| `node/`                                 | The Node loader for the scripts that load the front end (`register.mjs`, `loader.mjs`).  |
| `bun-build/`                            | `bunBuild`: `Bun.build` for a Node script (`client.ts`), run by `worker.ts` under `bun`. |
| `bundle-boundary/`                      | Fixture `bundle-boundary/eager-runtime.ts` for `bundle-boundary.ts`.                     |
| `code-shape/`                           | Signals of `code-shape.ts`.                                                              |
| `convert-evidence/`                     | Modules of `convert-evidence.ts`.                                                        |
| `move-declarations/`                    | Modules of `move-declarations.ts`.                                                       |
| `move-purity/`                          | Modules of `move-purity.ts`. The largest subdirectory.                                   |
| `remove-comments/`, `remove-reexports/` | Modules of the two removal tools.                                                        |
| `scope/`                                | Context-pack modules of `scope.ts` and `scope-backtest.ts`.                              |
| `symbol-anchors/`                       | Grammar of the symbol anchors (`symbol-anchors/grammar.ts`).                             |
| `benchmarks/`                           | Recorded benchmark JSON. Data, not code.                                                 |
| `__render-goldens__/`                   | Image golden of `render-rt-golden.ts`.                                                   |

## Where to look

| Task                       | Location                                                                                                                                                                                     |
| -------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Run a gate                 | `package.json` scripts `gate:*`; entries `compile-gate.ts`, `gpu-differential.ts`, `compressed-row-order.ts`, `user-journey.ts`, `perf-gate.ts`, `render-rt-golden.ts`, `bundle-boundary.ts` |
| Add a GPU differential arm | `gpu-differential.ts` imports each arm: `class-arm.ts`, `common-modules-arm.ts`, `libm-arm.ts`, `resident-failure-arm.ts`, `resource-call-arm.ts`, `rhi-conformance-arm.ts`                  |
| Browser launch for a gate  | `gate-browser.ts`, `gate-children.ts`                                                                                                                                                        |
| Consumer type gate         | `consumer-gate.ts` (`bun run build` runs it; `--tsc <bin>` takes the `tsc` of any TypeScript version, which the CI job `consumer-types` uses), `consumer-gate/` (change 0182)                |
| Re-bake a generated file   | `bake-*.ts`; run the matching `bake:*` script                                                                                                                                                |
| Prose and trace checks     | `doc-refs.ts`, `doc-impact.ts`, `ifchange.ts`, `changes.ts`, `rule-citation.ts`, `reqs-sync.ts`, `doorstop-check.py`                                                                         |
| Commit policy              | `precommit.ts`, `hook-target.ts`, `install-hooks.ts`                                                                                                                                         |
| Move and comment policy    | `move-purity.ts`, `comment-policy.ts`, `file-size-policy.ts`, `test-location-policy.ts`                                                                                                      |
| Test selection             | `affected-tests.ts`, `typescript-tests.ts`, `doc-tests.ts`, `doc-test-selection.ts`, `run-sharded-tests.ts`                                                                                  |
| Packaging                  | `publish-manifest.ts`, `package-smoke.mjs`, `build-info.ts`                                                                                                                                  |
| Bug-origin analysis        | `szz.ts`                                                                                                                                                                                     |
| Issue context pack         | `scope.ts`, `scope-backtest.ts`                                                                                                                                                              |

## Conventions

- Each CLI is a TypeScript file. A CLI that loads the TypeScript front end runs under Node, as `node --import ./scripts/node/register.mjs scripts/<file>.ts` (the loader is `node/loader.mjs`: it maps `.js` specifiers to `.ts` and strips types with esbuild), because the native sync transport of `typescript/sync` fails under Bun. Any other CLI is `bun scripts/<file>.ts`. `package.json` names each one. A script that needs the Bun bundler calls `bunBuild` (`bun-build/client.ts`), which runs `bun-build/worker.ts` under `bun`. Nothing imports these files as library modules, except the tests and the sibling modules listed above.
- A test sits beside its subject (`ifchange.ts`, `ifchange.test.ts`). The root `vitest.config.ts` includes `scripts/**/*.test.ts`.
- A policy script splits the rule from the entry. The rule is in a `*-policy.ts` file or a subdirectory. The entry exports `runCli` so that tests call it in process.
- A baseline is a JSON file beside the script: `comment-baseline.json`, `file-size-baseline.json`, `test-location-baseline.json`, `gap-register-baseline.json`, `bundle-budget.json`, `bundle-ceiling.json`. Re-bake with the matching `bake:*` script. Never edit a baseline by hand.
- `bench-*.mjs` and `package-smoke.mjs` are plain ESM JavaScript. All other code is TypeScript.
- Git and other tools run with an argument array and throw on a non-zero exit (`../AGENTS.md#gate-discipline`).
- The files `entry-calls-page.ts`, `gl-compute-page.ts`, `gl-kernel-page.ts` and `rhi-conformance-page.ts` are bundled for the browser. Keep Node-only imports out of them.

## Anti-patterns

- Do not edit `bundle-ceiling.json` in a pull request. `bun run bake:bundle-ceiling` writes it, and the orchestrating agent runs it at the end of a milestone (`../CLAUDE.md`, Merging).
- Do not add a gate that passes on an empty set. Add a test that feeds it a known failure first.
- Do not edit `gen-example-registry.ts` output by hand. It carries a DO NOT EDIT marker.
- `bake-capability-coverage.ts` output carries `doc-refs: skip-file`. Do not remove the marker.
- `compile-gate.ts` is 3,686 lines with embedded WGSL fixtures. Add a new case in its own module where one fits, as `compile-gate-recursion.ts` does.
