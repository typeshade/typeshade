<!-- Parent: ../AGENTS.md -->
<!-- Generated: 2026-12-06 -->

# core/backends

## Overview

The WGSL and GLSL ES 3.00 writers. Score 16: about 86 files and a distinct domain. The neutral walk is `core/emit.ts`. A backend supplies spelling and divergent fragments through `core/backend.ts`. `src/AGENTS.md` states this rule.

## Structure

| Path                   | What it holds                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| ---------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `wgsl.ts`, `wgsl-*.ts` | WGSL writer and its workarounds (`wgsl-mod.ts`, `wgsl-ptr.ts`, `wgsl-return-into.ts`, `wgsl-let-places.ts`)                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| `wgsl/`                | `wgsl/spelling.ts`, `wgsl/capability-profile.ts`, `wgsl/typed-constants.ts` (an `f32` operation over literals alone keeps its `f32` value in Tint)                                                                                                                                                                                                                                                                                                                                                                                             |
| `glsl.ts`, `glsl-*.ts` | GLSL writer and its legalizing passes (`glsl-legalize.ts`, `glsl-sanitize.ts`, `glsl-int.ts`, `glsl-switch-continue.ts`)                                                                                                                                                                                                                                                                                                                                                                                                                       |
| `glsl/`                | `glsl/backend.ts`, `glsl/assembly.ts`, `glsl/lowering.ts`, `glsl/module-object-names.ts`, `glsl/compute-lowering.ts`, `glsl/constant-initializers.ts`, `glsl/entry.ts`, `glsl/entry-input-names.ts`, `glsl/entry-names.ts`, `glsl/fresh-local.ts`, `glsl/moved-locals.ts`, `glsl/storage-emulation.ts`, `glsl/spelling.ts`, `glsl/options.ts`, `glsl/count-down.ts` (counts down the loops that the unroller keeps for their size), `glsl/settled-integers.ts` (which integer operands need no helper, by the ranges of `glsl/value-range.ts`) |
| `smoothstep-helper.ts` | helper shared by both writers                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  |

## Where to look

| Task                            | Location                                              |
| ------------------------------- | ----------------------------------------------------- |
| A GLSL driver bug               | `glsl-*.ts` workaround, never the shared walk         |
| Storage buffers on GLSL ES 3.00 | `glsl/storage-emulation.ts`, `glsl/storage-copies.ts` |
| WebGL2 compute                  | `glsl/compute-lowering.ts`, with `../gl-compute.ts`   |
| Target spelling of a name       | `wgsl/spelling.ts`, `glsl/spelling.ts`                |

## Conventions

- Each writer runs `lowerForBackend` first, then its own lowerings and `optimize`.
- A writer never forks control-flow emit. A divergent intrinsic is one entry in `core/intrinsics.ts`.
- The golden emit text is pinned in `examples/__emit-goldens__/`. Re-bake with `bun run bake:goldens` after an intended change.

## Anti-patterns

- NEVER add a rewrite that every target needs here. Put it in `../passes/`.
- NEVER emit a `raw` payload for the wrong target. GLSL throws `UnsupportedFeatureError` when its payload is missing.
