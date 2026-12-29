<!-- Parent: ../AGENTS.md -->
<!-- Generated: 2026-12-06 -->

# .github

## Purpose

CI, release and review configuration. Score 10, distinct domain: YAML workflows and one composite action, no TypeScript. `../AGENTS.md` (Tests) describes what each job proves and the change-scope rules. This file lists the files and the rules for editing them.

## Where to look

| Task                                    | Location                                  |
| --------------------------------------- | ----------------------------------------- |
| Main gate and required checks           | `workflows/ci.yml`                        |
| One unit-shard set                      | `workflows/ci-unit.yml` (`workflow_call`) |
| Release to npm                          | `workflows/publish.yml`                   |
| TypeNN and vscode-typeshade downstream  | `workflows/downstream.yml`                |
| Tarball install on OS and Node matrix   | `workflows/package-smoke.yml`             |
| Issue context pack                      | `workflows/issue-scope.yml`               |
| MNIST WebGL2 stage checks               | `workflows/mnist-webgl2-validation.yml`   |
| Temporary SwiftShader probe for PR #556 | `workflows/mnist-overhead-probe.yml`      |
| Draft, `Move:` scope                    | `actions/change-scope/action.yml`         |
| PR body fields                          | `pull_request_template.md`                |
| Review ownership                        | `CODEOWNERS`                              |

## Conventions

- `workflows/ci-unit.yml` takes inputs `documents` and `shards`. `workflows/ci.yml` calls it in the job `unit-pinned`. The package depends on `typescript@7.1.2` (change 0198), so no job swaps the version.
- `workflows/ci.yml` and `workflows/ci-unit.yml` set `GIT_HTTP_LOW_SPEED_LIMIT` and `GIT_HTTP_LOW_SPEED_TIME`, so a fetch that stalls for 60 s fails and `actions/checkout` tries it again. A called workflow does not get the `env` of its caller, so each file sets both.
- `workflows/publish.yml` job `verify` calls `workflows/ci.yml` by `workflow_call`. Do not copy the checks into `workflows/publish.yml`.
- The composite action has inputs `event`, `base` and `title`, and the output `move` (`none`, `comments` or `pure`). `workflows/ci.yml`, `workflows/downstream.yml` and `workflows/package-smoke.yml` call it in a job named `scope`.
- The job `consumer-types` of `workflows/ci.yml` runs `../scripts/consumer-gate.ts --tsc <tsc>` with TypeScript 5.9.3 and 6.0.3 (7.1.2 runs in `bun run build`), on the source entries and on `dist/` installed under the publish manifest with `skipLibCheck: false`. It is not a required check. The versions are literals of that job.
- A script that loads the TypeScript front end runs under Node: `node --import ./scripts/node/register.mjs <script>`. The native sync transport of `typescript/sync` fails under Bun. `../scripts/affected-tests.ts` is the exception: it starts `bun test`, so `workflows/ci-unit.yml` runs it under Bun, where the front end starts the wasm build.
- The pushes to `main` share one `concurrency` group in each of `workflows/ci.yml`, `workflows/package-smoke.yml` and `workflows/downstream.yml`, with `cancel-in-progress` false. The run in progress finishes and only the newest waiting run is kept (change 0213, Rule 13.4). A dispatch, the schedule, a re-run and a release have groups of their own. `../scripts/workflow-concurrency.test.ts` holds this.
- Scripts that a job runs are in `../scripts`. A job installs with `bun install --frozen-lockfile` and reads `.node-version` and `.bun-version`.
- `workflows/issue-scope.yml` never interpolates the issue text into a shell. It reads the issue through `../scripts/scope.ts`.
- Inline Node in `run:` steps is allowed in `workflows/ci-unit.yml`, `workflows/downstream.yml` and `workflows/package-smoke.yml`. Keep it short. Move larger logic to `../scripts`.

## Anti-patterns

- Do not rename the aggregate check `check` or its check name `typecheck + unit`. Branch protection requires it by name.
- A skipped job reports success to the ruleset. Make each aggregate check fail on a failed, cancelled or unexpectedly skipped dependency.
- Do not add a lifecycle script (`prepack`) to publish. `workflows/publish.yml` runs `../scripts/publish-manifest.ts` itself.
- Do not edit `.github/` without the owner. `CODEOWNERS` puts it under review.
- `workflows/mnist-overhead-probe.yml` is temporary. Remove it when PR #556 closes.
