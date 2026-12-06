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
| TypeNN downstream build                 | `workflows/downstream.yml`                |
| Tarball install on OS and Node matrix   | `workflows/package-smoke.yml`             |
| Issue context pack                      | `workflows/issue-scope.yml`               |
| MNIST WebGL2 stage checks               | `workflows/mnist-webgl2-validation.yml`   |
| Temporary SwiftShader probe for PR #556 | `workflows/mnist-overhead-probe.yml`      |
| Draft, `Move:` scope                    | `actions/change-scope/action.yml`         |
| PR body fields                          | `pull_request_template.md`                |
| Review ownership                        | `CODEOWNERS`                              |

## Conventions

- `workflows/ci-unit.yml` takes inputs `typescript`, `documents` and `shards`. `workflows/ci.yml` calls it in the jobs `unit-pinned`, `unit-typescript5` and `unit-typescript6`.
- `workflows/publish.yml` job `verify` calls `workflows/ci.yml` by `workflow_call`. Do not copy the checks into `workflows/publish.yml`.
- The composite action has inputs `event`, `base` and `title`, and the output `move` (`none`, `comments` or `pure`). `workflows/ci.yml`, `workflows/downstream.yml` and `workflows/package-smoke.yml` call it in a job named `scope`.
- Each TypeScript version is declared once in `workflows/ci.yml` as a YAML anchor (`typescript5`, `typescript6`). Use the anchor, not a second literal.
- A run on `main` is never cancelled. `cancel-in-progress` is false for `main` in `workflows/ci.yml`, `workflows/package-smoke.yml` and `workflows/downstream.yml` (change 0147, Rule 13.4).
- Scripts that a job runs are in `../scripts`. A job installs with `bun install --frozen-lockfile` and reads `.node-version` and `.bun-version`.
- `workflows/issue-scope.yml` never interpolates the issue text into a shell. It reads the issue through `../scripts/scope.ts`.
- Inline Node in `run:` steps is allowed in `workflows/ci-unit.yml`, `workflows/downstream.yml` and `workflows/package-smoke.yml`. Keep it short. Move larger logic to `../scripts`.

## Anti-patterns

- Do not rename the aggregate checks `check`, `typescript5` and `typescript6`, or the check name `typecheck + unit`. Branch protection requires them by name.
- A skipped job reports success to the ruleset. Make each aggregate check fail on a failed, cancelled or unexpectedly skipped dependency.
- Do not add a lifecycle script (`prepack`) to publish. `workflows/publish.yml` runs `../scripts/publish-manifest.ts` itself.
- Do not edit `.github/` without the owner. `CODEOWNERS` puts it under review.
- `workflows/mnist-overhead-probe.yml` is temporary. Remove it when PR #556 closes.
