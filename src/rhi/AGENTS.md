<!-- Parent: ../AGENTS.md -->
<!-- Generated: 2026-12-06 -->

# src/rhi

Render hardware interface. Score 17: 113 files, own module boundary, distinct domain. `src/AGENTS.md` lists the entry; this file holds the local rules.

## Where to look

| Task                                    | Location                                                                                                                                                                                                                                |
| --------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Interface and descriptors (`RhiDevice`) | `rhi.ts`                                                                                                                                                                                                                                |
| CPU device                              | `cpu.ts` (barrel), `cpu/device.ts` (`cpuDevice`), `cpu/execute.ts`                                                                                                                                                                      |
| CPU raster and program                  | `cpu-raster.ts`, `cpu-program.ts`                                                                                                                                                                                                       |
| WebGL2 device                           | `webgl2.ts` (`webgl2Device`), `webgl2/`                                                                                                                                                                                                 |
| WebGPU adapter                          | `webgpu.ts`, `webgpu/` (texture and sampler ops, mip levels)                                                                                                                                                                            |
| Compressed formats                      | `compressed/` (format table, block checks, WebGL2 internal formats, `held.ts`: the families and formats a device holds, by the names of `caps.compressionNames` where the backend gives them, which `webgl2/compression-names.ts` does) |
| Recording wrapper                       | `recording-rhi.ts`                                                                                                                                                                                                                      |
| Conformance suite                       | `rhi-conformance.ts` (`runConformance`), `rhi-conformance/cases/`                                                                                                                                                                       |

## Conventions

- A texture has `mipLevelCount` levels (change 0177). `createView` takes a level range, a sampler takes LOD clamps, and `writeTexture` and `readTexture` take a level. A render attachment is a view of one level.
- Interface names mirror the X-GIS `RhiDevice`, so the two can converge.
- Descriptors use WebGPU words (`'uint32'`, `'clear'`, `'less-equal'`). Each non-WebGPU backend maps them.
- A handle is opaque. Only the backend that made it reads it.
- A backend brand is a literal readonly field, for example `readonly __rhi = 'buffer'`. CPU classes use ES private fields (`#scopes`).
- `CPU_PROGRAM` is `Symbol.for('typeshade.cpuProgram')`, a cross-realm symbol.
- WebGL2 has no command buffer. `caps.immediate` tells the runtime that each command runs when it is recorded.
- `drawIndirect` and `drawIndexedIndirect` (change 0185) read a record of `u32` words from a buffer. WebGPU hands them to the native pass. The CPU backend reads the record when the pass runs and refuses a first instance other than 0. The WebGL2 backend throws, because the runtime reads the record on the host on that tier.
- A conformance case is a pair: a source file and a test file with the same name in `rhi-conformance/cases/`. The test delegates to the case.

## Anti-patterns

- Do not write that a tier cannot run a form. Throw a `TypeError` "... is not supported yet on the <tier> tier" and cite the rule (Rule 11.7 or Rule 11.11). The root `AGENTS.md` explains why.
- Do not read a handle made by another backend.
- A test that changes shared state restores it in a `finally`. `scripts/run-tests.ts` runs the shared group with `--no-isolate`.
