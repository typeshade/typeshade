<!-- Parent: ../AGENTS.md -->
<!-- Generated: 2026-12-06 -->

# core/ir

## Overview

The IR types, nodes, the `Node` runtime and the builder. Score 17: about 68 files, the one published entry of `core/`, and a high reference count. `core/ir/index.ts` is `./core/ir` in `package.json`.

## Structure

| Path                                                       | What it holds                                                                                               |
| ---------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------- |
| `types.ts`, `types/`                                       | `ShaderType` and its families: scalar, vector, matrix, f64, texture, storage texture, composite             |
| `nodes.ts`, `nodes/`                                       | declaration and operator node shapes: struct, module var, entry and directive, host interface, capabilities |
| `node.ts`                                                  | the `Node` / `ReadonlyNode` runtime class                                                                   |
| `builder.ts`                                               | `fn()`, `Let`, `Var`, `If`, `Switch`, `.assign()`                                                           |
| `span.ts`                                                  | source span type                                                                                            |
| `visit.ts`, `collect-refs.ts`, `reached-structs.ts`        | tree walks                                                                                                  |
| `host-structs.ts`                                          | the structs whose names a host sees: those a binding's type or an entry's signature reaches                 |
| `kernels.ts`, `portable.ts`, `workgroup.ts`, `entry-io.ts` | readers for kernel, portable and entry facts                                                                |

## Conventions

- Import the IR through `core/ir`. Do not import `types.ts`, `nodes.ts`, `node.ts` or `builder.ts` directly.
- The module layering is a DAG: `types` <- `nodes` <- `node` <- `builder`. `index.ts` documents it.
- `index.ts` re-exports `src/core/sot.ts` last. `sot.ts` imports this barrel, so the order keeps module-scope code safe.
- Type and capability facts have one reader each (`types/predicates.ts`, `derived-capabilities.ts`). Do not re-derive them.
- A new public export changes `src/__api__/surface.md`. Re-bake with `bun run bake:api-surface`.
- Tests include `@ts-expect-error` probes. `bun run build` fails when one is stale.

## Anti-patterns

- NEVER make a `Let`, parameter or module constant a `Node`. Assigning one must stay a `tsc` error.
- NEVER give the IR a dependency on `compiler/`.
