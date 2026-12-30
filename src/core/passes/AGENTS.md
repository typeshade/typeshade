<!-- Parent: ../AGENTS.md -->
<!-- Generated: 2026-12-06 -->

# core/passes

## Overview

Every IR-to-IR rewrite, analysis and rule check. Score 20: about 143 top-level files, many subdirectories, about 40 files in `lint/rules/`. `src/AGENTS.md` lists the shared pre-emit pipeline. This file lists where each concern lives.

## Structure

| Path                                                                                 | Concern                                                                                                           |
| ------------------------------------------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------- |
| `opt/`                                                                               | `optimize` fixpoint (`opt/optimize.ts`), one pass per file, helper directories under `opt/` named like their pass |
| `lint/`                                                                              | `lint/engine.ts`, `lint/presets.ts`, `lint/rules/` (one rule per file)                                            |
| `kernel-lower*.ts`, `kernel-lower/`, `kernel-lower-ir/`, `kernel-push/`              | kernel function lowering to `@compute` entries                                                                    |
| `parallel-loop.ts`, `parallel-loop/`                                                 | independence proof of kernel loops                                                                                |
| `phase-split.ts`, `memory-words.ts`, `gl-compute.ts`, `gl-compute/`                  | WebGL2 pass program (change 0054)                                                                                 |
| `fp64-lower.ts`, `fp64-lower/`                                                       | `f64` lowering to df64                                                                                            |
| `derivative-rewrite/`, `uniformity/`                                                 | derivative and uniformity analysis                                                                                |
| `grad*.ts`, `grad/`                                                                  | reverse-mode gradient                                                                                             |
| `error-record/`, `recursion/`, `determinism/`, `console-buffer/`, `atomic-fallback/` | feature-specific passes                                                                                           |

## Where to look

| Task                                   | Location                                                                                                                                                                                                                                                                                                                                           |
| -------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| What a builtin does with each argument | `access.ts` (`eachOperand`, `callArgAccess`)                                                                                                                                                                                                                                                                                                       |
| Function effects (reads, writes)       | `effects.ts` (`FnEffects`: names of the module, and parameters by position), `effects/reads.ts`, `effects/shared-memory.ts` (the names that may be one memory), `effects/host-state.ts`, `effects/read-anew.ts` (the functions that load an atomic), `effects/logs.ts` (the functions that log: a call of one is an effect, and it writes nothing) |
| Second names of a handle               | `compiler/ts/lower/canonical-handles.ts` removes them; `opt/copy-prop.ts` does so in a hand-built module; `held-handles.ts` finds a function that keeps one as a value; `handle-variables.ts` gives the names that something assigns                                                                                                               |
| What a pass may do with a host call    | `host-calls.ts` (`mayRunEarly`: never move a marked call to where the program does not run it); `opt/cse/late.ts` places its temporary                                                                                                                                                                                                             |
| Is this name written here              | `opt/expr-utils/roots.ts` (`collectMutatedRoots`, `localsWrittenIn`), calls included                                                                                                                                                                                                                                                               |
| Inlining                               | `inline.ts`, `inline-small.ts`, `inline-linear.ts`, `inline-linear-places.ts`, `inline-capture.ts`, `inline-read-order.ts` (a call that reads an atomic keeps its count and its order), `force-inline.ts`, `inline-budget.ts` (`maxGrowth`), `auto-inline.ts`                                                                                      |
| Constant settling for WGSL             | `const-expr.ts`, `const-value.ts`, `const-matrix.ts`, `const-bind.ts`, `const-lift.ts`, `const-lift/start-function.ts`, `constant-literals.ts`, `override-operands.ts`                                                                                                                                                                             |
| Capability gate                        | `required-caps.ts`                                                                                                                                                                                                                                                                                                                                 |
| f32 rounding mode of the oracle        | `precision.ts`                                                                                                                                                                                                                                                                                                                                     |
| Validation                             | `validate.ts`                                                                                                                                                                                                                                                                                                                                      |

## Conventions

- Each pass is pure: `module -> module`. It never mutates its input.
- A pass that needs another pass's result calls it. It does not copy the logic.
- A test sits beside its pass as `<name>.test.ts`.
- A new lint rule is one file in `lint/rules/`, registered in the one lint registry.

## Anti-patterns

- NEVER test a builtin's name to learn what it does with an argument. Ask `eachOperand`.
- NEVER skip `raw` function bodies in a new pass without a reason. The existing passes skip them.
- NEVER put a target-specific rewrite here when it belongs in `../backends/`.
- NEVER read `getLoc` on a lowered module. Lowering rebuilds nodes.
