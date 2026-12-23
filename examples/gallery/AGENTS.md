<!-- Parent: ../AGENTS.md -->
<!-- Generated: 2026-12-06 -->

# examples/gallery

## Purpose

About 100 examples in the `"use typeshade"` source form. Each has a shader source and, for most, a host. It earns its file because its layout, type project and harness differ from the rest of `examples`.

## Structure

- One kebab-case folder per example, for instance `examples/gallery/hello`.
- Each folder holds one `<name>.shade.ts` source, an `example.json` and, if it has a host, a `host.ts` that exports `run()`.
- A folder may hold more shader files, for instance `examples/gallery/separable-blur`.
- `examples/gallery/_drive.ts` imports each host by name and runs it.
- `examples/gallery/_reference.ts` holds the expected values (`INPUTS`) and the `Drive`, `Outputs` and `Surface` types.

## Where to look

| Task                             | Location                                                                                                                             |
| -------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------ |
| Tests that run the gallery       | `examples/gallery-hosts.test.ts`, `examples/shade-examples.test.ts`, `examples/shade-twins.test.ts`, `examples/emit-goldens.test.ts` |
| The largest source, 4,000+ lines | `examples/gallery/capsule-corp-namek-class/capsule-corp-namek-class.shade.ts`                                                        |
| fp64 twins, one per fp64 example | `examples/gallery/fp64-julia-twin` and its siblings                                                                                  |

## Conventions

- A `.shade.ts` file starts with `"use typeshade";`. It is not plain TypeScript.
- A file that starts with `_` is a harness file. It is not an example.
- `examples/gallery/tsconfig.json` sets `moduleSuffixes` to `[".typeshade", ""]`. So an import of a shader source resolves to the host view that `typeshade sync` writes beside the source. The view is git-ignored.
- That tsconfig includes `*/host.ts` and `_drive.ts`. It excludes `**/*.shade.ts`.
- Files use CRLF line endings.
- Tests live in `examples`, never in a gallery folder.

## Anti-patterns

- Never add a host import to `examples/gallery/_drive.ts` without a matching `_reference.ts` entry. `examples/gallery-hosts.test.ts` holds each host to `_reference.ts` on the CPU tier.
- Never remove `examples/gallery/kernel-push/example.json` or `examples/gallery/loop-on-cpu/loop-on-cpu.shade.ts`. Policy tests in `src` name them.
- Never rename `clip-planes`, `cube-array-gather`, `msaa-resolve` or `packed-bytes`. `src/testing/source-mutation-known.ts` lists them.
- Never edit the generated host view.

## Commands

```bash
bun run typeshade sync    # write host views (gallery-hosts.test.ts runs it)
tsc -p examples/gallery/tsconfig.json
bun run bake:goldens # after an intended emit change only
```
