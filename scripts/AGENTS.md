<!-- Parent: ../AGENTS.md -->
<!-- Generated: 2026-12-06 -->

# scripts

## Purpose

Standalone tooling of the repository: gates, bakers, policy checks, benchmarks, hooks and the issue-scope reader. Score 27: 144 entries, 11 subdirectories, own test files, many CLI entries. `../AGENTS.md` (Tests, Gate discipline, Docs follow the code) says what each gate proves. This file says how the files are laid out.

## Structure

| Directory                               | Holds                                                                                        |
| --------------------------------------- | -------------------------------------------------------------------------------------------- |
| `node/`                                 | `register.mjs`: the Node hook that transforms `.ts` files and resolves `.js` to them.        |
| `bun-build/`                            | `bunBuild`: `Bun.build` for a Node script (`client.ts`), run by `worker.ts` under `bun`.     |
| `bundle-boundary/`                      | `sizes.ts` (ceilings, floors, the CI table) and `eager-runtime.ts` for `bundle-boundary.ts`. |
| `code-shape/`                           | Signals of `code-shape.ts`.                                                                  |
| `convert-evidence/`                     | Modules of `convert-evidence.ts`.                                                            |
| `f64-forms-arm/`                        | The cases, the shaders and the page code of `f64-forms-arm.ts`.                              |
| `move-declarations/`                    | Modules of `move-declarations.ts`.                                                           |
| `move-purity/`                          | Modules of `move-purity.ts`. The largest subdirectory.                                       |
| `remove-comments/`, `remove-reexports/` | Modules of the two removal tools.                                                            |
| `scope/`                                | Context-pack modules of `scope.ts` and `scope-backtest.ts`.                                  |
| `symbol-anchors/`                       | Grammar of the symbol anchors (`symbol-anchors/grammar.ts`).                                 |
| `test-shaders/`                         | The recorder, the judge and the known refusals of `test-shaders.ts`.                         |
| `wgsl-spec/`                            | Modules of `bake-wgsl-names.ts` and `check-wgsl-anchors.ts`.                                 |
| `benchmarks/`                           | Recorded benchmark JSON. Data, not code.                                                     |
| `__render-goldens__/`                   | Image golden of `render-rt-golden.ts`.                                                       |

## Where to look

| Task                       | Location                                                                                                                                                                                                                          |
| -------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Run a gate                 | `package.json` scripts `gate:*`; entries `compile-gate.ts`, `test-shaders.ts`, `gpu-differential.ts`, `compressed-row-order.ts`, `user-journey.ts`, `perf-gate.ts`, `driver-cost.ts`, `render-rt-golden.ts`, `bundle-boundary.ts` |
| Add a GPU differential arm | `gpu-differential.ts` imports each arm: `class-arm.ts`, `common-modules-arm.ts`, `f64-forms-arm.ts`, `libm-arm.ts`, `resident-failure-arm.ts`, `resource-call-arm.ts`, `rhi-conformance-arm.ts`                                   |
| Browser launch for a gate  | `gate-browser.ts`, `gate-children.ts`                                                                                                                                                                                             |
| Consumer type gate         | `consumer-gate.ts` (`bun run build` runs it; `--tsc <bin>` takes the `tsc` of any TypeScript version, which the CI job `consumer-types` uses), `consumer-gate/` (change 0182)                                                     |
| Re-bake a generated file   | `bake-*.ts`; run the matching `bake:*` script                                                                                                                                                                                     |
| Prose and trace checks     | `doc-refs.ts`, `doc-impact.ts`, `ifchange.ts`, `changes.ts`, `rule-citation.ts`, `reqs-sync.ts`, `doorstop-check.py`                                                                                                              |
| Commit policy              | `precommit.ts`, `hook-target.ts`, `install-hooks.ts`; `pr-checks.ts` runs the steps that CI runs only on a pull request                                                                                                           |
| Move and comment policy    | `move-purity.ts`, `comment-policy.ts`, `file-size-policy.ts`, `test-location-policy.ts`                                                                                                                                           |
| Test selection             | `affected-tests.ts`, `doc-tests.ts`, `doc-test-selection.ts`, `static-related.ts`, `test-inventory.ts`                                                                                                                            |
| Packaging                  | `publish-manifest.ts`, `package-smoke.mjs`, `build-info.ts`                                                                                                                                                                       |
| Bug-origin analysis        | `szz.ts`                                                                                                                                                                                                                          |
| Issue context pack         | `scope.ts`, `scope-backtest.ts`                                                                                                                                                                                                   |
| Tracked issue states       | `issue-status.ts` (`bun run issues:status`; a report, not a gate)                                                                                                                                                                 |

## Conventions

- A CLI that loads the TypeScript front end runs under Node, because the native sync transport of `typescript/sync` fails under Bun 1.4.4 and 1.5.0 (under Bun the front end falls back to the slower wasm build). The form is `node --import ./scripts/node/register.mjs scripts/<file>.ts`: `node/register.mjs` transforms each `.ts` file with esbuild and resolves `.js` specifiers to `.ts` files, so the command takes no Node flag and runs on Node 24 and 26. Node's own type stripping refuses a parameter property, and Node 26 removed `--experimental-transform-types`. `node/register.test.ts` holds both. `package.json` names each CLI.
  - Node: `emit-shade-dts`, `consumer-gate`, `editor-plugin`, `compile-gate`, `user-journey`, `perf-gate`, `render-rt-golden`, `gpu-differential`, `bake-comment-baseline`, `bake-file-size-baseline`, `bake-libm`, `bake-capability-coverage`, `remove-comments`, `convert-evidence`, `move-purity`, `code-shape`, `move-declarations`, `remove-reexports`, `semicolons`, the three `bench-*` and `scatter-scratch` entries, `gl-compute-bench`, and `src/cli/bin.ts`.
  - Bun: `build-info`, `bake-api-surface`, `bake-author-names`, `bake-bundle-ceiling`, `bundle-boundary`, `bake-test-location-baseline`, `bake-coredef-textures`, `bake-wgsl-names`, `bake-webgl-extensions`, `compressed-row-order`, `pack-bench`, `publish-manifest`, `doc-refs`, `doc-impact`, `precommit`, `install-hooks`, `changes`, `ifchange`, `rule-citation`, `reqs-sync`, `szz`, `scope`, `scope-backtest`, `issue-status`, and `affected-tests` with `run-tests`. None of them loads the front end, except `affected-tests`: it starts `bun test`, so it runs under Bun, and its document reader (`doc-tests.ts`) parses with the wasm build. `bundle-boundary` reads sources and bundles with the async API of `typescript/async` (`bundle-boundary/parse.ts`), which works under Bun, and sizes them with Bun's own `Bun.build` and `zlib`.
  - Split: a script that needs the Bun bundler calls `bunBuild` (`bun-build/client.ts`) from Node. `bun-build/worker.ts` runs `Bun.build` under `bun` and returns the bundles as text. `entry-calls` and the `*-arm` files use it. A script that loads the front end cannot call `Bun.build` itself, and none of them can return to it.
  - Cost: the Node form of these scripts ran on 2026-12-21 (Node 22.23.5, `claude/ts71-cli3`): `code-shape` 36 s, `move-purity` on a one-commit range 23 s, `consumer-gate --tsc` 15 s, `remove-reexports --dry-run` 14 s. `bundle-boundary` under Bun: 17 s on 2026-12-21 (Bun 1.4.4). The other Bun forms are not measured.
- Nothing imports these files as library modules, except the tests and the sibling modules listed above.
- A test sits beside its subject (`ifchange.ts`, `ifchange.test.ts`). `scripts/run-tests.ts` runs `scripts/**/*.test.ts`.
- A policy script splits the rule from the entry. The rule is in a `*-policy.ts` file or a subdirectory. The entry exports `runCli` so that tests call it in process.
- A script links a directory with `symlinkSync(<absolute target>, <path>, 'junction')`. A `'dir'` or `'file'` link needs a privilege on Windows. `symlink-policy.test.ts` holds it for each file that is not a test.
- A baseline is a JSON file beside the script: `comment-baseline.json`, `file-size-baseline.json`, `test-location-baseline.json`, `gap-register-baseline.json`, `bundle-ceiling.json`. Re-bake with the matching `bake:*` script. Never edit a baseline by hand.
- `bench-*.mjs` and `package-smoke.mjs` are plain ESM JavaScript. All other code is TypeScript.
- Git and other tools run with an argument array and throw on a non-zero exit (`../AGENTS.md#gate-discipline`).
- The files `entry-calls-page.ts`, `gl-compute-page.ts`, `gl-kernel-page.ts` and `rhi-conformance-page.ts` are bundled for the browser. Keep Node-only imports out of them.

## Anti-patterns

- Do not edit `bundle-ceiling.json` in a pull request. `bun run bake:bundle-ceiling` writes it, and only the orchestrating agent runs it (`../CLAUDE.md`, Merging, The bundle ceiling).
- Do not add a gate that passes on an empty set. Add a test that feeds it a known failure first.
- Do not edit `gen-example-registry.ts` output by hand. It carries a DO NOT EDIT marker.
- `bake-capability-coverage.ts` output carries `doc-refs: skip-file`. Do not remove the marker.
- `compile-gate.ts` is 3,686 lines with embedded WGSL fixtures. Add a new case in its own module where one fits, as `compile-gate-recursion.ts` does.
