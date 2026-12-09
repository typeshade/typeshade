# Findings about TypeShade, part 4a (reference path tracer)

Configuration: branch `claude/scratch-ocean-measurement`, 2026-12-09, Bun 1.4.2. Check command: `bun scratch/ocean/check.ts <absolute path>`.
New modules: `src/pt-rng.shade.ts`, `pt-ref.shade.ts`, `pt-surface.shade.ts`, `pt-bed.shade.ts`, `pt-march.shade.ts`, `pt-medium.shade.ts`, `pt-trace.shade.ts`, `pathtrace.shade.ts`, `pt-flux.shade.ts`. All compile in both halves.

## 1. `select(2, 1, c)` is f32, so it cannot fill an `i32` field

Fact. Minimal source:

```ts
"use typeshade";
class Hit { t: f32; kind: i32; }
export function pick(c: bool): Hit { return { t: 0, kind: select(2, 1, c) }; }
```

Both halves print: `TS8003: Type mismatch: cannot field Hit.kind i32 and f32 — no implicit int/float conversion. Cast explicitly: f32(intVal) or i32(floatVal) / u32(floatVal).` The same literals written directly (`kind: 2`) are accepted as `i32`.
Done instead: `i32(select(2, 1, c))` compiles in both halves (checked); the module uses two `return` statements.
Inference (not tested further): an integer literal inside a call argument defaults to `f32` where the target type does not reach it.

## 2. A dispatch refuses a binding that its entry does not reach (known, met again three times)

Fact. The first `refcheck-c`, `refcheck-d` and `refcheck-e` runs each threw, for example: `"energyProbe" (pt-flux.shade.ts:121) reaches no binding "A"; it binds "probeOut", "V", "O", "R", "disp", "slope", "smp", "terrainTex", "clampSmp".` and `"inverseProbe" (pathtrace.shade.ts:60) reaches no binding "O"; ...`.
Done instead: `runProbe` in `ptcommon.ts` drops the names that an entry does not reach, one list for each entry. This is finding 5 of `REPORT.md` section 3 (the host keeps an exact list for each pipeline). The text of the error is clear; the cost is one failed run on a GPU for each new entry.

## 3. No defect found in the compiler, the runtime or the editor

Fact. Everything else compiled in both halves at the first run of `check.ts`: a class with an array field returned from a function (`Gather` with `array<vec4, 8>`), a class passed by reference and written in a callee (`Rng`, `Gather`), `u32` arithmetic with wrapping multiplication for a PCG hash, `break` in nested loops, a `storage<array<vec4>, "read_write">` with `+=` on an element, a uniform class with `u32`, `f32`, `vec2` and `vec3` fields, and `select` on `vec3`. The runtime ran all of it on the NVIDIA adapter. No result differed from an f64 reference by a float-precision amount except the open items of `REPORT-4a-reference.md`.

## 4. The repository hook reads `scratch/` by base name (known)

Fact. The first commit failed on `docs:impact` because `scratch/ocean/run.ts` matched `src/cli/run.ts` by base name (`AGENTS.md:51`, `src/cli/AGENTS.md:13, 20, 33`). A `Docs-Impact:` trailer that names the reviewed locations passed it. This is finding 7 of `REPORT.md` section 3.
