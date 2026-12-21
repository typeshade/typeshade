<!-- Parent: ../AGENTS.md -->
<!-- Generated: 2026-12-06 -->

# examples

## Purpose

Shaders that show the DSL, and the helpers that test them. This directory earns its file because it holds 100+ files, its own registry, its own type project and most of the example tests. It is not part of the package build.

## Structure

| Path                        | What it is                                                                          |
| --------------------------- | ----------------------------------------------------------------------------------- |
| `examples/gallery`          | One folder per `"use typeshade"` example. Has its own `examples/gallery/AGENTS.md`. |
| `examples/hosts`            | Host-program examples, one folder each, with a generated registry.                  |
| `examples/path`             | Path-renderer examples, one folder each, with a generated registry.                 |
| `examples/__emit-goldens__` | Baked emit goldens, read by `examples/emit-goldens.test.ts`.                        |
| `examples/groups.json`      | Ordered example groups. Each group has a `rule`.                                    |

## Where to look

| Task                                 | Location                                                                                      |
| ------------------------------------ | --------------------------------------------------------------------------------------------- |
| Add or change an IR-builder example  | `examples/index.ts` lists it. Read `examples/_shared.ts` and `examples/_fullscreen.ts` first. |
| Find the files an example test reads | `examples/_example-file.ts`                                                                   |
| Read or check a `.shade.ts` example  | `examples/_shade.ts` (`shadeExamples`, `SHADE_TWINS`, `SHADE_REFUSALS`)                       |
| Parse the manifest and groups        | `examples/_manifest.ts`                                                                       |
| Discover examples on disk            | `examples/_scan.ts` (`discoverExamples`)                                                      |
| Compare tiers against the oracle     | `examples/_compare.ts`, `examples/_oracle.ts`                                                 |
| Host-call table                      | `examples/run-calls.ts`                                                                       |
| Porting a shader from another tool   | `examples/PORTING.md`                                                                         |

## Conventions

- A file that starts with `_` is a helper. It is not an example. `examples/_scan.ts` skips it.
- Examples import `../src/...` with a `.js` suffix. The suffix is NodeNext ESM.
- Tests sit in this directory, beside what they check. `scripts/run-tests.ts` runs `examples/**/*.test.ts`.
- `examples/tsconfig.json` is for the editor. The type gate is `tsc -p tsconfig.tests.json`, which `bun run build` runs. It leaves out `.shade.ts` files, `examples/hosts`, `examples/path` and `examples/gallery` host files.
- A `fp64-` id goes to the `precision` group in `examples/groups.json`. The `fp64` group of `scripts/test-groups.ts` runs the `fp64` tests isolated.
- Uniform contracts, mouse space and the coordinate spaces are in `examples/README.md`. Read it before you edit a fullscreen example.

## Anti-patterns

- Never edit a generated registry: `examples/index.ts`, `examples/hosts/index.ts`, `examples/path/index.ts`. Edit the generator, then regenerate.
- Never let a driver key shadow a uniform field. `examples/controls.test.ts` checks it.
- Never count a read of a binding as its declaration. `examples/emit-reflection-conformance.test.ts` checks it.
- Never mix units across the three coordinate spaces in one measurement.
- Never bake goldens to hide a drift. Bake only after an intended emit change.

## Commands

```bash
bun scripts/gen-example-registry.ts   # rewrite examples/index.ts after an example or groups.json change
bun examples/hosts/_registry.ts       # rewrite examples/hosts/index.ts
bun examples/path/_registry.ts        # rewrite examples/path/index.ts
bun run bake:goldens                  # after an intended emit change only
bun run gate:compile                  # Tint and WebGL2 compile of every registered example
```

## Notes

- `examples/fp64-twins.test.ts` (about 1,000 lines) and `examples/shade-examples.test.ts` are the largest tests here.
- `examples/_shade.ts` is the most imported helper: `src/` tests and `scripts/compile-gate.ts` read it.
- `experiments/rust-ir-keys` is a standalone Rust/WASM trial. Its README records a decision not to integrate it. It imports built `dist/` output, so run `bun run build` first.
