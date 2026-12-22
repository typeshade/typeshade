<!-- Parent: ../AGENTS.md -->
<!-- Generated: 2026-12-06 -->

# journeys

## Purpose

User journeys: programs written the way a TypeScript developer writes them, checked against the packed tarball. `journeys/README.md` is the full guide. This file earns its place because the layout, the language (plain `.mjs`) and the gate differ from `src`.

## Structure

- A folder with no `_` prefix is one journey. It holds `journey.mjs`, which default-exports a descriptor, and its `.shade.ts` sources.
- A folder with a `_` prefix is a harness, not a journey: `journeys/_host-import`, `journeys/_project-init`, `journeys/_console-variants`, `journeys/_shade-package`, `journeys/_browser-compile`.
- `journeys/_harness.mjs` runs every journey. It imports nothing but `typeshade`.
- `journeys/_bench.mjs` is a benchmark helper with a `journeys/_bench.d.mts` sidecar. Several `scripts/bench-*` files import it.
- `journeys/engine-boundary.mjs` holds `WEBGPU_CALL` and `engineOffence`.
- `journeys/mnist` is the one large journey. It has its own `journeys/mnist/README.md` and `journeys/mnist/tsconfig.json`.

## Where to look

| Task                               | Location                                                                       |
| ---------------------------------- | ------------------------------------------------------------------------------ |
| How the gate packs and runs        | `scripts/user-journey.ts`                                                      |
| What each journey must prove       | `journeys/README.md`                                                           |
| Engine and fuse host import rule   | `journeys/engine-boundary.mjs`, `src/journeys-boundary.test.ts`                |
| Host-import and auto-fuse journeys | `journeys/_host-import/src/gpu.ts`, `journeys/_host-import/reference.mjs`      |
| Largest journey descriptors        | `journeys/pipeline-state/journey.mjs`, `journeys/pass-attachments/journey.mjs` |

## Conventions

- Host code is `.mjs`. Shader sources are `.shade.ts`. `bun lint` skips `journeys/**/*.shade.ts`.
- Journeys are not `bun test` files. `bun run gate:journeys` runs them. `journeys/mnist` tests use `node:test`.
- Each run is held to an independent plain-JavaScript reference. It runs on WebGPU, on WebGL2 and on the CPU oracle.
- `journeys/mnist` imports `.mjs` siblings with an explicit `.mjs` suffix. Some of its files import `dist/`, so they need `bun run build` first.

## Anti-patterns

- An engine or fuse host imports only `typeshade/runtime`, `typeshade/fuse` and its own `.shade.ts` files. It never calls WebGPU.
- Never seed an asserted output from its expected answer (`journeys/mnist/journey.mjs`).
- Never accept a CPU or WebGPU fallback as WebGL2.
- Never let a native run fall back silently to software.
- Never read `journeys/mnist` wall times as GPU timestamps.
- Never use a WebGL2 skip for an fp64 journey.

## Commands

```bash
bun run build
bun run gate:journeys
node --test journeys/mnist/test.mjs
```

## Notes

- `journeys/_console-variants/page.mjs` imports three sibling files (a baseline, a program and an enabled list). They are not in the tree. Check whether the harness generates them.
