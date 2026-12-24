# Audit of the outer directories of `src/`: duplication, re-implementation and repeated defect patterns

Status: complete, one pass. This file is a report. It changes no code and no test.

- Date: 2026-12-07.
- Audited commit: `b65e6a27d911267c0d6793707554523097d9dcb8` (`origin/main`). The request named
  `c0f2e472`; `origin/main` moved before the audit started. `git diff --stat c0f2e47 b65e6a2 -- src`
  shows 2 files of the scope, with 3 changed lines.
- Scope: `src/language-service/`, `src/runtime/`, `src/rhi/`, `src/testing/`, `src/algorithms/`,
  `src/cli/`, `src/debug/` and `src/random/`. `src/core/` and `src/compiler/` are the subjects of
  two other audits (draft pull requests #2067 and #2068, branches
  `claude/audit-core-duplication` and `claude/audit-compiler-duplication`). This audit read them only to name an owner or to compare
  a rule with its copy.
- The owner's question (2026-12-07): which code has nearly the same form in more than one place,
  which code builds again a thing that already exists, and which defect patterns repeat.

## 1. Verdict

1. Copy-and-paste is rare. The local scan found 227 equal lines in 29 pairs in the files that a
   person wrote, which is 0.7% of 33,300 lines (section 6). `src/algorithms/face.ts` and 5 more
   files are generated, so their repeats are no finding (OUT-DL-1).
2. The defects are the result of this audit: 27 reproduced defects and 13 suspected ones, against
   23 rows of duplication. The orchestrator ran each reproduction again. Almost each defect is one
   rule that two places state, where the places differ at an edge:
   - The editor and the compiler (Rule 12.7). The filters of the editor unwrap parentheses only,
     so a vector expression inside `as`, `satisfies`, an arrow body or a default value draws a
     TypeScript error that `compile()` does not give (OUT-D8). The ambient library states the
     overloads of `mod`, `min`, `max` and the vector constructors by hand, and lacks forms that
     the compiler takes (OUT-D22). Two differences are defects of the compiler that the editor
     shows: a list assignment to a `readonly` field (OUT-D9) and a `textureSample` call with no
     sampler, which goes into the WGSL (OUT-D23).
   - The tiers of the runtime and of the RHI. The WebGL2 side checks options that the WebGPU and
     CPU side passes on (OUT-D6), and the WebGL2 RHI takes pipelines that the CPU RHI refuses
     (OUT-D18). One invalidation is in `writeBuffer` and not in `copyBufferToBuffer` (OUT-D17).
   - The life of a pooled buffer. The fixes `781cb24` and `85845c8` each closed one path. Three
     more paths are open: two encoders of the host share one list, and a host reads wrong data
     (OUT-D19); an open frame is not reached by `destroy()` (OUT-D1); a frame that is not
     submitted leaves its validation scope (OUT-D20).
3. The cross-layer questions of the audit of `src/core/` are settled (section 4.2):
   - HOST-4: `src/rhi/` and `src/runtime/` hold no copy of the compile-and-link code. The owner
     `compile` of `src/core/gl-compute/program-cache.ts` is already in the lowest layer.
   - HOST-7: the numbers agree in the 9 tables; the owner must be a module of `src/core/`.
   - HOST-10: the two calls of a `@compute` entry are not two tiers. One entry runs through
     `src/core/` in a `fuse()` plan and through `src/runtime/host/` alone. The split is the design.
     The audit compared the two step by step: the results agree on the CPU tier; one entry is
     compiled 2 times on one device; a lost pending clear is in the two copies (OUT-D21). No test
     compares the two paths.
4. The duplication is small helpers and tables with no shared home: about 1,200 lines in the 23
   rows of sections 4.2 and 4.3 (a sum of the estimates), of 33,300. The largest groups are the
   JSDoc of the ambient library (OUT-LS-8), the checks of `program.ts` (OUT-RT-3) and the tables
   of the compiler that the language service states again (OUT-LS-2, OUT-LS-6).
5. `src/runtime/program.ts` (2,196 lines) holds 9 responsibilities (section 4.5). It is the one
   file of the scope where the file size hides repeats.

Counts, of 73 ledger rows (a row with two questions counts for each):

| By question                | Rows |
| -------------------------- | ---: |
| A, near-duplicate          |   22 |
| B, re-implementation       |   23 |
| C, repeated defect pattern |   45 |

| By classification                | Rows |
| -------------------------------- | ---: |
| Defect, reproduced               |   27 |
| Suspected defect                 |   13 |
| Measured waste                   |   14 |
| Safe under the frozen test suite |    8 |
| Blocked by pins                  |    1 |
| Deliberate — do not fix          |    8 |
| Rejected                         |    2 |

## 2. Size

Measured at the audited commit: `git ls-files src/<dir>`, the files that end in `.ts`, split by
the suffixes `.test.ts` and `.spec.ts`, and `wc -l`.

| Directory               | Files, non-test | Lines, non-test | Files, test | Lines, test |
| ----------------------- | --------------: | --------------: | ----------: | ----------: |
| `src/language-service/` |              99 |          10,409 |          94 |      17,013 |
| `src/runtime/`          |              44 |           9,809 |          42 |      18,281 |
| `src/rhi/`              |              69 |           5,999 |          44 |       4,560 |
| `src/testing/`          |              27 |           3,205 |           3 |         583 |
| `src/algorithms/`       |               7 |           1,891 |           0 |           0 |
| `src/cli/`              |              10 |           1,830 |           5 |       1,350 |
| `src/debug/`            |               9 |           1,525 |           6 |       2,236 |
| `src/random/`           |               5 |             232 |           0 |           0 |
| Total                   |             270 |          34,900 |         194 |      44,023 |

Of the 34,900 lines, 1,600 are generated: `face.ts`, `view.ts` and `index.ts` of
`src/algorithms/` (1,448 lines) and of `src/random/` (152 lines). `scripts/bake-common-modules.ts`
writes them from the `.shade.ts` sources. A person wrote 33,300 lines.

## 3. Ledger

Questions: A is a near-duplicate, B is a re-implementation, C is a defect or a repeated defect
pattern. Effort: S is under 1 hour, M is half a day, L is more. Route: BF is a bug fix that needs
no proposal; IC is the internal cleanup of `CLAUDE.md`, Merging; "Owner" needs a decision of the
owner first. No row needs a change proposal by itself. A defect comes before a cleanup. The
defects are in the order in which the audit would act on them.

| ID        | Q    | Finding                                                                                                                     | Classification                                                      | Effort | Route          | Status                                                                        |
| --------- | ---- | --------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------- | ------ | -------------- | ----------------------------------------------------------------------------- |
| OUT-D19   | C    | Two host encoders share the pooled buffers: a submit of one recycles the buffers of the other                               | Defect                                                              | S to M | BF             | Proposed                                                                      |
| OUT-D23   | C    | `compile()` takes a `textureSample` call with no sampler and emits it (site in `src/compiler/`)                             | Defect                                                              | S      | BF             | Proposed                                                                      |
| OUT-D9    | C    | `compile()` takes a list assignment to a `readonly` field (site in `src/compiler/`)                                         | Defect                                                              | S      | BF             | Proposed                                                                      |
| OUT-D8    | C    | The editor reports a TypeScript error for a wrapped vector expression that `compile()` takes                                | Defect                                                              | M      | BF             | Fixed, 2026-12-08                                                             |
| OUT-D22   | B, C | The ambient library lacks `mod(vec, f32)`, `min`/`max` of an f64 vector, `vec2f64(v)`                                       | Defect                                                              | S      | BF             | Fixed, 2026-12-08                                                             |
| OUT-D1    | C    | `BufferPool.destroy()` does not reach the buffers of an open frame                                                          | Defect                                                              | S      | BF             | Proposed                                                                      |
| OUT-D20   | C    | A frame that is not submitted leaves its validation scope open                                                              | Defect                                                              | S to M | BF             | Proposed                                                                      |
| OUT-D21   | A, C | A pending clear is lost when the call fails before the submit (2 copies)                                                    | Defect                                                              | S      | BF             | Proposed                                                                      |
| OUT-D2    | C    | A refused call leaves a console buffer and a console row                                                                    | Defect                                                              | S      | BF             | Proposed                                                                      |
| OUT-D3    | C    | A rejected pipeline creation stays in the cache                                                                             | Defect                                                              | S      | BF             | Proposed                                                                      |
| OUT-D4    | C    | `TextureImpl.resize` destroys the old texture first; no destroyed state                                                     | Defect                                                              | S      | BF             | Proposed                                                                      |
| OUT-D5    | C    | `rt.destroy()` does not destroy the textures of `rt.texture()`                                                              | Defect                                                              | S      | BF             | Proposed                                                                      |
| OUT-D6    | C    | WebGL2 checks the options of a texture, a sampler and a topology; WebGPU and CPU do not                                     | Defect                                                              | M      | BF             | Proposed                                                                      |
| OUT-D7    | C    | `targetsOf` reads `i32` and `u32` as one class                                                                              | Defect                                                              | S      | BF             | Proposed                                                                      |
| OUT-D17   | C    | WebGL2 `copyBufferToBuffer` into an index buffer leaves a stale index list                                                  | Defect                                                              | S      | BF             | Proposed                                                                      |
| OUT-D18   | C    | The WebGL2 RHI takes a pipeline that it cannot draw (5 edges)                                                               | Defect                                                              | S each | BF             | Proposed                                                                      |
| OUT-D10   | B, C | `tshc check` computes line and column by hand and differs on `\r`                                                           | Defect                                                              | S      | BF             | Proposed                                                                      |
| OUT-D11   | C    | The editor shows a second TypeScript report beside a refusal, for unlisted codes                                            | Defect                                                              | M      | BF             | Partly fixed                                                                  |
| OUT-D24   | B, C | `getCompiledOutput` lacks a warning that `compile()` gives                                                                  | Defect                                                              | M      | BF             | Proposed                                                                      |
| OUT-D25   | B, C | The completion after `@` does not offer `@workgroup_size`                                                                   | Defect                                                              | S      | BF             | Proposed                                                                      |
| OUT-D26   | C    | `getDocumentSymbols` leaves out a `namespace` and an `enum`                                                                 | Defect                                                              | M      | BF             | Proposed                                                                      |
| OUT-D27   | C    | A wrong options type draws a second TypeScript error                                                                        | Defect                                                              | S to M | BF             | Fixed                                                                         |
| OUT-D12   | C    | `tshc` stops with a stack trace on a cycle of symbolic links                                                                | Defect                                                              | S      | BF             | Proposed                                                                      |
| OUT-D13   | C    | `tshc migrate` cuts the file when two rewrites overlap; mixed line ends                                                     | Defect                                                              | S      | BF             | Proposed                                                                      |
| OUT-D14   | B, C | A watch of a `bool` vector has the type of an unsigned vector                                                               | Defect                                                              | S      | BF             | Proposed                                                                      |
| OUT-D15   | C    | The debug configuration does not refuse a storage texture before the run                                                    | Defect                                                              | S      | BF             | Proposed                                                                      |
| OUT-D16   | C    | `startDebugSessionFromConfig` takes values that its schema forbids                                                          | Defect                                                              | M      | BF             | Proposed                                                                      |
| OUT-S1    | C    | After `closeDocument`, the host keeps the old text of an imported file                                                      | Suspected defect                                                    | S      | BF or owner    | Proposed                                                                      |
| OUT-S2    | C    | `max` and `maxAxis` differ on `-Infinity`; `argMaxAxis` and `max` differ on `NaN`                                           | Suspected defect                                                    | S      | Owner          | Proposed                                                                      |
| OUT-S3    | C    | `scan`, `compact`, `histogram`: no check of the length at computed indices (CPU)                                            | Suspected defect                                                    | M      | Owner          | Proposed                                                                      |
| OUT-S4    | C    | Two WebGL2 pipelines with one shader text share the sampler units                                                           | Suspected defect                                                    | S to M | BF             | Proposed                                                                      |
| OUT-S5    | B, C | The WebGL2 vertex format table reads 8-bit and 16-bit attributes as 32-bit integers                                         | Suspected defect                                                    | S      | BF             | Proposed                                                                      |
| OUT-S6    | C    | The WebGL2 RHI does not restore the GL state of the host                                                                    | Suspected defect                                                    | S to M | BF             | Proposed                                                                      |
| OUT-S7    | C    | Console lines of a failed checked call: printed in `fuse()`, dropped outside                                                | Suspected defect                                                    | S      | BF             | Proposed                                                                      |
| OUT-S8    | A, C | `createRuntime` and `createDevice` differ for a device with no limits                                                       | Suspected defect                                                    | S      | IC             | Proposed                                                                      |
| OUT-S9    | B, C | The call layer makes its own `RuntimeImpl` with no options                                                                  | Suspected defect                                                    | M      | Owner          | Proposed                                                                      |
| OUT-S10   | C    | Three releases that only the normal path runs                                                                               | Suspected defect                                                    | S      | BF             | Proposed                                                                      |
| OUT-S11   | C    | `select` over a matrix, a struct or an array: the halves differ                                                             | Suspected defect                                                    | S      | Owner or OD-13 | Proposed                                                                      |
| OUT-X1    | B    | HOST-4: no compile-and-link copy outside `src/core/`; 2 copies of the vertex text in `src/rhi/`                             | Measured waste                                                      | S      | IC             | Proposed                                                                      |
| OUT-X2    | B    | HOST-7: 3 flag tables in `src/rhi/`, 6 in `src/core/`, equal numbers; owner in `src/core/`                                  | Measured waste                                                      | S      | IC             | Proposed                                                                      |
| OUT-X3    | B    | `dataTexture` built in two ways; the width 2048 in 4 places                                                                 | Measured waste                                                      | S to M | IC             | Proposed                                                                      |
| OUT-X4    | B, C | HOST-10: one entry runs through `src/core/` in a plan and through `src/runtime/host/` alone; no parity test; 2 compilations | Deliberate — do not fix (parity test and shared pipeline: Proposed) | S, M   | IC; owner      | Proposed                                                                      |
| OUT-RT-1  | A, C | The check of the bindings of a call is written for each tier                                                                | Measured waste                                                      | M      | IC             | Proposed                                                                      |
| OUT-RT-2  | A    | The check of a geometry `Buffer` is a copy of 17 lines                                                                      | Measured waste                                                      | S      | IC             | Proposed                                                                      |
| OUT-RT-3  | A    | Repeats inside `program.ts` (5 groups)                                                                                      | Measured waste                                                      | M      | IC             | Proposed                                                                      |
| OUT-RT-4  | B    | Small rules and tables beside an owner (runtime)                                                                            | Safe under the frozen test suite                                    | S each | IC             | Proposed                                                                      |
| OUT-RT-5  | A, B | Small copies in `host/`, `gl-draw/` and `device.ts`                                                                         | Safe under the frozen test suite                                    | S each | IC             | Proposed                                                                      |
| OUT-RHI-1 | C    | Defaults and edges that differ between the three RHI backends (8 rows)                                                      | Suspected defect                                                    | S each | BF             | Proposed                                                                      |
| OUT-RHI-2 | C    | Objects of the WebGL2 RHI that nothing deletes                                                                              | Measured waste                                                      | M      | BF             | Proposed                                                                      |
| OUT-RHI-3 | B    | Half-float conversion: 3 decoders, 2 encoders; format name pattern twice                                                    | Safe under the frozen test suite                                    | S, M   | IC             | Proposed                                                                      |
| OUT-RHI-4 | A    | Repeats in the conformance suite                                                                                            | Measured waste                                                      | S      | IC             | Proposed                                                                      |
| OUT-LS-1  | A    | `typedFromFailure` and `fromRefusedOperation` are one walker                                                                | Measured waste                                                      | S      | IC             | Proposed                                                                      |
| OUT-LS-2  | B    | Lists and predicates of the compiler stated again in `diagnostics/` (7 sites)                                               | Measured waste                                                      | M      | IC             | Proposed                                                                      |
| OUT-LS-3  | A    | Small helpers written many times in `diagnostics/`                                                                          | Safe under the frozen test suite                                    | S      | IC             | Proposed                                                                      |
| OUT-LS-4  | A    | A branch for TS2454 that nothing reaches                                                                                    | Measured waste                                                      | S      | IC             | Proposed                                                                      |
| OUT-LS-5  | A, B | The hover spells a type as WGSL does, not as the author does                                                                | Blocked by pins                                                     | M      | Owner          | Proposed                                                                      |
| OUT-LS-6  | B    | Tables of the compiler stated again outside `diagnostics/` (4 groups)                                                       | Safe under the frozen test suite                                    | M      | IC             | Proposed                                                                      |
| OUT-LS-7  | A    | Small helpers written several times outside `diagnostics/`                                                                  | Safe under the frozen test suite                                    | S to M | IC             | Proposed                                                                      |
| OUT-LS-8  | A    | The JSDoc of an ambient function attached by hand 102 times                                                                 | Safe under the frozen test suite                                    | M      | IC             | Proposed                                                                      |
| OUT-LS-9  | A    | Wrong `Why:` comments and one forwarding export                                                                             | Measured waste                                                      | S      | IC             | Proposed                                                                      |
| OUT-SM-1  | C    | The flags of `tshc` are checked for `init` only                                                                             | Measured waste                                                      | S      | IC; BF         | Proposed                                                                      |
| OUT-SM-2  | A, B | Test support that states one thing several times                                                                            | Measured waste                                                      | S each | IC             | Proposed                                                                      |
| OUT-SM-3  | B, C | `lowerFace` copies `fuseRecord` with no `declared`                                                                          | Deliberate — do not fix (guard gap, comments: Proposed)             | S      | IC             | Proposed                                                                      |
| OUT-SM-4  | B, C | `cpuEntriesOf` is a second `noCpuTier`; they differ on a barrier                                                            | Suspected defect                                                    | M      | IC             | Proposed                                                                      |
| OUT-SM-5  | A, B | Small repeats in `src/cli/` and `src/debug/`                                                                                | Safe under the frozen test suite                                    | S      | IC             | Proposed                                                                      |
| OUT-DL-1  | A    | `face.ts`, `view.ts`, `index.ts` of `src/algorithms/` and `src/random/`                                                     | Deliberate — do not fix                                             | -      | -              | Deliberate — do not fix                                                       |
| OUT-DL-2  | A    | Repeated bodies in the `.shade.ts` kernels                                                                                  | Deliberate — do not fix                                             | -      | -              | Deliberate — do not fix                                                       |
| OUT-DL-3  | A    | Three RHI backends with parallel methods; the refusals of the CPU RHI                                                       | Deliberate — do not fix                                             | -      | -              | Deliberate — do not fix                                                       |
| OUT-DL-4  | A    | `FramePass` and `GlPass`; the tables of `host-types.ts`, `STATE_KEYS`, `PASS_KEYS`                                          | Deliberate — do not fix                                             | -      | -              | Deliberate — do not fix                                                       |
| OUT-DL-5  | B    | The models of `src/testing/fuse-chain/`; `stepped-session.ts` against the oracle                                            | Deliberate — do not fix                                             | -      | -              | Deliberate — do not fix                                                       |
| OUT-DL-6  | A    | The same-mistake tables; the hand text of the ambient library; `service/projected.ts`                                       | Deliberate — do not fix                                             | -      | -              | Deliberate — do not fix                                                       |
| OUT-R1    | B    | Test support in the tree that ships (fixtures, fake context, recording RHI)                                                 | Known                                                               | -      | -              | Rejected: the same finding as CMP-041                                         |
| OUT-R2    | A    | `cpu-raster.ts` as a leftover of `cpu/`; three functions named `cpuProgramOf`                                               | Not a duplicate                                                     | -      | -              | Rejected: `cpu/execute.ts` imports the first; the three have different inputs |

## 4. Findings

Each site is `path:line` at the audited commit. Each count names its command. Each command ran on
2026-12-07 in the repository root. Each reproduction ran with Bun 1.4.4 from a script outside the
repository tree that imports the modules of `src/`; the name of the script is in the finding. The
sub-agent that found a defect ran its script, and the orchestrator ran it again and read the
output. A row that says "suspected" was not reproduced, or its intended result is not written.
No reproduction ran on a GPU or in a browser: the CPU RHI, the fake WebGL2 context
`src/rhi/webgl2-fake-gl.ts`, the recording RHI and fake WebGPU devices stood in.

### 4.1 Defects and suspected defects

#### OUT-D1. `BufferPool.destroy()` does not reach the buffers of an open frame, and the pool works after `destroy()`

- Question: C. Classification: defect, reproduced.
- Fixed instances of the shape: `781cb24` "Destroy the buffers of a pending release when the buffer
  pool is destroyed" and `85845c8` "Give each frame its own pooled buffers and console buffers".
  The second commit made a list for each frame, and the first commit's `destroy()` does not know
  that list.
- Sites: `src/runtime/program/buffer-pool.ts:19-27` (`within`), `:29-36` (`release`), `:38-44`
  (`destroy`); the callers `src/runtime/runtime.ts:413-421` (`recording`) and `:470-474`
  (`RuntimeImpl.destroy`).
- What happens: `destroy()` destroys the free list, the current `#taken` list and the `#pending`
  lists. The list of a frame that is recorded and not yet submitted is in none of them. A
  `release()` after `destroy()` puts its buffers back into the free list of the destroyed pool. A
  `take()` after `destroy()` makes a new buffer.
- Reproduction (script `pool1.ts` on the fake device `src/runtime/program/testing/pool-device.ts`,
  and `pool2.ts` through `createRuntime`):

  | Sequence                                                                  | Observed                               | Expected    |
  | ------------------------------------------------------------------------- | -------------------------------------- | ----------- |
  | `pool.within(own, …)` takes 2 buffers, then `pool.destroy()`              | made 2, destroyed 0                    | destroyed 2 |
  | `pool.destroy()`, then `pool.release(done, own)`, then `take()`           | made 1, destroyed 0, the buffer reused | destroyed 1 |
  | `rt.load(m, { console: true })`, `rt.frame().dispatch(…)`, `rt.destroy()` | made 2, alive 2                        | alive 0     |

- Behaviour that must survive: the three "destroy of the pool" tests of
  `src/runtime/program/buffer-pool.test.ts`; a pending buffer is destroyed one time only;
  `RuntimeImpl.destroy` does not destroy a device of the host.
- Canonical owner: `BufferPool`. It records each list that `within` receives, and a destroyed
  pool destroys what `release` and `take` give it.
- Pins: `src/runtime/program/buffer-pool.test.ts` (no test with an open frame).
- Public export touched: no. Effort: S. Route: a bug fix that needs no proposal.

#### OUT-D2. A call that is refused for a binding leaves a console buffer and a console row

- Question: C. Classification: defect, reproduced. Severity: low (one empty row for each refusal).
- Sites: `src/runtime/program.ts:1969-1975` (`ComputePipelineImpl.#dispatch`), `:1995-2000`
  (`record`), `:2084-2090` (`#draw`); `src/runtime/runtime.ts:399-406` (`consoleBuffer`).
- What happens: the comment at `program.ts:1969` says "The checks run before the console buffer
  is taken, so a refused call leaves no row (R5, R6)". Only `checkBindingSizes` and
  `checkDispatchSize` run before `rt.consoleBuffer(…)`. `bindGroups` runs after it, and
  `bindGroups` refuses a missing binding, an unknown name and a value that does not fit. The next
  `submit` copies the buffer and reports a row for a call that did not run. The comment is wrong.
- Reproduction (script `consolerow.ts`; a program loaded with `{ console: true }`, one frame):

  | Bindings of the refused call       | Console rows after `submit`                |
  | ---------------------------------- | ------------------------------------------ |
  | workgroups `'x'`                   | `[]`                                       |
  | `{}` (the binding `xs` is missing) | `[{"entry":"main","lines":0,"dropped":0}]` |
  | `{ xs: 'nope' }`                   | `[{"entry":"main","lines":0,"dropped":0}]` |

  Expected: `[]` in each row.

- Canonical owner: `ProgramImpl.bindGroups`, which takes the console buffer after the bindings
  resolve (OUT-RT-3 makes one function of the three call sites).
- Pins: the tests of R5 and R6 in `src/runtime/`; `buffer-pool.test.ts` ("console of an open
  frame").
- Public export touched: no. Effort: S. Route: a bug fix that needs no proposal.

#### OUT-D3. A pipeline creation that is rejected stays in the cache

- Question: C. Classification: defect, reproduced. Severity: low (most rejections are
  deterministic).
- Sites: `src/runtime/program.ts:1548-1570` (`#compute` stores the promise in `#pipelines`
  before it settles), `:1587-1599` (`callPipeline`), `:1620-1643` (`#render` and `#gpuPipelines`).
- Reproduction (script `cachedreject.ts`): a fake `createComputePipelineAsync` throws on its first
  call only. The first `compute('main')` is rejected. The second `compute('main')` is rejected
  with the same sentence. The fake was called 1 time. Expected: the second call tries again.
- Behaviour that must survive: callers at the same time share one creation; a synchronous refusal
  of a limit caches nothing.
- Canonical owner: one helper of `program.ts` that stores a promise and deletes the key when the
  promise is rejected, for the four caches.
- Pins: none tests a second try. Public export touched: no. Effort: S. Route: a bug fix that
  needs no proposal.

#### OUT-D4. `TextureImpl.resize` destroys the old texture before the new one exists; no texture knows that it was destroyed

- Question: C. Classification: defect, reproduced on the CPU RHI; suspected on WebGPU (not run).
- Sites: `src/runtime/resources.ts:251-261` (`resize`), `:286-288` (`destroy`); the WebGL2 sibling
  `src/runtime/gl-draw/texture.ts:80-87` (`resize`), `:131-134` (`destroy`).
- What happens: `TextureImpl.resize` calls `destroyTexture(old)` and then `#make`. When `#make`
  throws, the object holds the destroyed texture and a stale view. `GlTextureImpl.resize` sets the
  new width and height before `#make()`, so after a throw it reports the new size over the old
  handle. Neither class has a destroyed state: `read()` after `destroy()` goes to the native
  object, and `resize()` after `destroy()` makes a live texture again. `Buffer` has that state
  (`Core.live` of `src/runtime/resource-state.ts` throws "was disposed").
- Reproduction (script `texresize.ts`, CPU RHI): `resize(1e6, 1e6)` threw
  `RangeError: Out of memory`; the object kept the same native texture with `destroyed: true`.
  After `destroy(); destroy();`, `read()` resolved with 16 bytes. `resize(3, 3)` after `destroy()`
  gave a live texture.
- Behaviour that must survive: `resize` to the same size does nothing; a texture of the host is
  not destroyed; `GlTextureImpl.destroy` waits for the kernel queue.
- Canonical owner: one order in the two classes (make, swap, destroy the old one) and one
  destroyed state.
- Public export touched: no (`Texture.resize` and `Texture.destroy` keep their signatures; the
  sentence of a use after `destroy()` is new). Effort: S. Route: a bug fix that needs no proposal.

#### OUT-D5. `rt.destroy()` does not destroy the textures that `rt.texture()` made

- Question: C. Classification: defect, reproduced.
- Sites: `src/runtime/runtime.ts:356-358` (`texture` keeps no list), `:470-474` (`destroy`). The
  sibling that is right: `src/runtime/device.ts:311` (`#textures`), `:459`, `:560-561`.
- Reproduction (script `rtdestroy-tex.ts`): two `rt.texture(…)`, then `rt.destroy()`: 0 calls of
  `destroyTexture`. The doc comment of `destroy` of the program runtime (removed from the exports by change 0174) said "Release what the runtime made".
- Canonical owner: `RuntimeImpl`, with the pattern of `DeviceImpl`.
- Public export touched: no. Effort: S. Route: a bug fix that needs no proposal.

#### OUT-D6. The WebGL2 tier checks the options of a texture, a sampler and a topology; the WebGPU and CPU side does not

- Question: C (a check on one tier that its sibling lacks). Classification: defect, reproduced on
  the CPU RHI and in `planOf`; the result on a WebGPU device is suspected (not run).
- Sites: `src/runtime/resources.ts:205-221` (`TextureImpl`), `:291-317` (`SamplerImpl`),
  `src/runtime/program.ts:753-933` (`planOf`), against `src/runtime/gl-draw/texture.ts:17-40`,
  `src/runtime/gl-draw/sampler.ts:25-35` and `src/runtime/gl-draw/render-programs.ts:260-263`.
- Reproduction (scripts `texvalid.ts`, `sampler.ts`, `plan-targets.ts`):
  - `rt.texture({ format })`, `rt.texture(5)` and `rt.texture(null)` throw the raw
    `undefined is not an object (evaluating 'this.#options.size[0]')`. The WebGL2 class gives a
    sentence that names the call.
  - `SamplerImpl` passes `{ filter: 'cubic' }` and `{ compare: 'bogus' }` to the device, and
    `{ address: 'bogus' }` gives an address mode `undefined`. The WebGL2 class gives `linear`,
    refuses the comparison and gives `clamp-to-edge`.
  - `planOf` does not check `targets`: a string gives the raw `forEach is not a function`; `[5]`
    and `[{ format: 5 }]` pass. `primitive.topology: 'bogus'` passes; the WebGL2 tier refuses it.
- Behaviour that must survive: a `GPUSampler`, a `GPUTexture` and a descriptor of the host pass
  unchanged; the pinned sentences of the WebGL2 tier (Rule 12.5).
- Canonical owner: one check of the options in `src/runtime/` that the four classes share.
- Pins: the sentences in `src/runtime/gl-draw/*.test.ts`; `src/runtime/render-state-parity.test.ts`.
- Public export touched: no signature; new refusal sentences. Effort: M. Route: a bug fix that
  needs no proposal; the agent chooses the sentences (OD-14, change 3).

#### OUT-D7. `targetsOf` reads `i32` and `u32` as one class

- Question: C (a rule written more coarsely than the rule that it guards). Classification: defect,
  reproduced. Severity: low (the pipeline is refused later with a general sentence).
- Site: `src/runtime/program.ts:514-515`: `wantsInt = /(^|<)(u32|i32)\b/` against
  `isInt = /(uint|sint)$/`.
- Reproduction (script `targets.ts`): a fragment that returns `vec4i` (manifest type `vec4<i32>`)
  with the target `rgba32uint` is accepted. WebGPU needs a `sint` format for an `i32` output.
- Canonical owner: `targetsOf`. Pins: the sentence for `rgba32uint` in the render-state tests.
- Public export touched: no. Effort: S. Route: a bug fix that needs no proposal.

#### OUT-D19. Two host encoders on one runtime share the list of pooled buffers: a submit of one gives the buffers of the other back to the pool

- Question: C. Classification: defect, reproduced on the CPU RHI. A host reads wrong data with no
  error.
- Fixed instance of the shape: `85845c8` "Give each frame its own pooled buffers and console
  buffers". Its message says that two host encoders still share the list.
- Sites: `src/runtime/program/buffer-pool.ts:12-18` (`take` writes the shared `#taken`), `:29-36`
  (`release` takes `this.#taken` by default); `src/runtime/runtime.ts:423-464` (`takeConsole`,
  `submit`); `src/runtime/program.ts:1896` (`#packed`) and `:2190` (`#upload`) take from the
  shared list when the target is an encoder of the host.
- Reproduction (script `shared-pool.ts`, `cpuRuntime`): encoder B records with `scale = 10`;
  encoder A records; `await rt.submit(A)`; encoder C records with `scale = 100`;
  `rt.submit(B, C)`. Observed: the output of B is `[100, 100, 100, 100]`. Expected:
  `[10, 10, 10, 10]`. `submit(A)` gave the uniform buffer of B to the free list, and C took it.
- Behaviour that must survive: `submit(...encoders)` of the program runtime (now `Device.submit`, change 0174) takes encoders of the host (Rule
  11.17); a pooled buffer returns after the work is done; a frame keeps its own list.
- Canonical owner: `RuntimeImpl.recording()` of `src/runtime/runtime.ts:414`, with one list for
  each native encoder, as a frame has.
- Pins: `src/runtime/program/buffer-pool.test.ts`, `src/runtime/runtime.test.ts`.
- Public export touched: no signature. Effort: S to M. Route: a bug fix that needs no proposal.

#### OUT-D20. A frame that is made and not submitted leaves its validation scope open

- Question: C. Classification: defect, reproduced on `src/rhi/recording-rhi.ts`. OUT-D1 is the
  buffer side of the same frame.
- Sites: `src/runtime/runtime.ts:482-485` (the constructor of `FrameImpl` calls
  `pushValidationScope()`); the one pop is in `submit` (`:540`).
  `src/runtime/host/draw-painters.ts:178-188` makes a frame and leaves it when the pass throws.
  `src/runtime/host/entry-program.ts:156-157` pushes a scope before `createCommandEncoder()`,
  outside the `try` that starts at `:158`.
- Reproduction (script `frame-scope.ts`): two frames that are made and dropped leave 2 open
  scopes. A frame whose `pass()` threw leaves 1 more. A submitted frame pops 1.
- Effect on WebGPU (not run): an open error scope takes each later validation error of the host
  on that device.
- Canonical owner: `FrameImpl`, which pushes the scope at `submit` or at the first record.
- Public export touched: no. Effort: S to M. Route: a bug fix that needs no proposal.

#### OUT-D21. A pending clear is consumed before the submit, and it is lost when the call fails

- Question: A, C. Classification: defect; the lost state is reproduced with a fake device, in the
  two copies; stale bytes need a GPU.
- Sites: `src/runtime/host/entry-program.ts:190-204` (`pendingClears.delete` at `:198`) and
  `src/core/host-entry.ts:1498-1516` (`:1506`): the same block. The `catch` blocks
  (`entry-program.ts:219-225`, `host-entry.ts:1568-1573`) do not put the entry back.
- Reproduction (script `lost-clear.ts`): a `Resident` with a pending clear; the next
  `createBindGroup` throws one time. The commands of the failed call are
  `["write", "push", "write", "clear", "pop"]` with no `submit`. After it,
  `pendingClears.has(buffer)` is `false` and `clearPending` is `false`, for a call alone and for a
  call in `fuse()`. On a GPU the clear of an encoder that is not submitted does not run, so an
  array that is zero by contract keeps old data.
- Canonical owner: one function of `src/core/` for the two sites, which gives back the list to
  restore in the `catch`.
- Pins: `src/core/host-entry-program-invariants.test.ts` (3 tests, none with a failure).
- Public export touched: no. Effort: S. Route: a bug fix that needs no proposal.

#### OUT-S7. The console lines of a checked call that fails are printed in a `fuse()` plan and dropped outside one

- Question: C. Classification: suspected defect, by reading; the fake device models no check
  record.
- Sites: `src/runtime/host/entry-program.ts:226-243` throws `checkRaised` at `:234`, before
  `printed` at `:242`. `src/core/host-entry.ts:1610` prints inside `flush`, and
  `src/core/host-entry/recorded-batch.ts:61-70` throws after `super.flush()`.
- Effort: S. Route: a bug fix that needs no proposal.

#### OUT-S8. `createRuntime` takes `limits` for a device that reports no limits; `createDevice` refuses them

- Question: A, C. Classification: suspected defect at one edge; reproduced with a fake device. A
  real `GPUDevice` reports its limits.
- Sites, removed by change 0174: `src/runtime/runtime/device-limits.ts:53-70` (the device check returned when the device
  reported no limit), `:4-25` (the adapter check, the same return);
  `src/runtime/device.ts:909-929` (`checkCapabilities` has no such return).
- Reproduction (script `limits-edge.ts`): with `limits = { maxBindGroups: 4 }`, `createRuntime`
  accepts and `createDevice` throws `"maxBindGroups" is not a limit this device reports.`
- Canonical owner: one function beside `checkLimitValues` of `src/core/device-limits.ts:35`.
- Public export touched: no signature. Effort: S. Route: internal cleanup; one rule for the empty
  case.

#### OUT-S9. The call layer makes its own `RuntimeImpl` with no options

- Question: B, C. Classification: suspected defect, by reading, and measured waste.
- Sites: `src/runtime/host/draw-runtimes.ts:74-79` (`webgpuRuntimeOf` calls
  `new RuntimeImpl(…, {}, false)`), `:81-94`; `src/runtime/runtime.ts:670-693` (`runtime()` makes
  one more for the same `GPUDevice`); `src/runtime/cpu.ts:15-17`.
- What follows, by reading: the options `console` and `consoleBytes` of `createRuntime` do not
  reach an entry call. Each `RuntimeImpl` holds its own pool and bind group cache for one device.
  `CONSOLE_BYTES = 1 << 20` is written in `src/runtime/runtime.ts:258` and in
  `src/core/host-entry.ts:1230`.
- Public export touched: yes, the meaning of an option of `createRuntime` for the call layer.
  Effort: M. Route: needs the owner.

#### OUT-S10. Three releases that only the normal path runs

- Question: C. Classification: suspected, by reading (needs a WebGL2 context).
- Sites: `src/runtime/host/draw-painters.ts:152-157` makes `errorTexture`, which only the inner
  `finally` at `:213-229` destroys; a synchronous throw of `runPass` reaches the outer `finally`
  at `:233-236` only. `src/runtime/gl-draw/render-pipeline.ts:195-214` destroys its `made` buffers
  after the draw, with no `finally`. `src/core/host-kernel-gl.ts:57-76` and
  `src/core/compute/runner/webgl2.ts:17-45` do not delete the vertex shader when the fragment
  shader fails.
- Effort: S. Route: a bug fix that needs no proposal.

#### OUT-D17. On WebGL2, `copyBufferToBuffer` into an index buffer leaves the "first vertex last" index list stale

- Question: C (the sibling path lacks the invalidation). Classification: defect, reproduced on
  the fake context `src/rhi/webgl2-fake-gl.ts`.
- Sites: `src/rhi/webgl2/encoder.ts:40` sets `staleBuffer` and `staleTexture` only.
  `src/rhi/webgl2.ts:223-224` (`writeBuffer`) also clears `b.first.key`. The cache is
  `src/rhi/webgl2.ts:171-182`.
- Reproduction (script `r8.ts`): a pipeline with a `flat` value on a context without
  `WEBGL_provoking_vertex`. Draw with the indices `[0, 1, 2]`, write `[2, 1, 0]` into the index
  buffer, draw again. With `writeBuffer` the uploads are `[[1, 2, 0], [1, 0, 2]]`. With
  `copyBufferToBuffer` the uploads are `[[1, 2, 0]]`: the second draw uses the old list.
- Reach: a context without the extension, a `flat` value and a copy into an index buffer.
- Canonical owner: one method of `GlBuffer` (`src/rhi/webgl2/handles.ts:16`) that marks the three
  states, for the two callers.
- Pins: `src/rhi/rhi-conformance/cases/flat-indexed.ts` has no write after a draw.
- Public export touched: no. Effort: S. Route: a bug fix that needs no proposal.

#### OUT-D18. The WebGL2 RHI takes a pipeline that it cannot draw, where the CPU RHI refuses

- Question: C (a check on one tier that its sibling lacks). `src/rhi/AGENTS.md` asks a backend to
  refuse what it does not support. Classification: defect, reproduced on the fake context for the
  first, second, third and fifth row; the fourth row is read.

  | Edge                                                | Sites                                              | Observed                                                                                   |
  | --------------------------------------------------- | -------------------------------------------------- | ------------------------------------------------------------------------------------------ |
  | Depth bias clamp without `EXT_polygon_offset_clamp` | `src/rhi/webgl2/draw-state.ts:193-194`             | The draw throws `TypeError: null is not an object`; `end()` does not run (script `r4.ts`)  |
  | Blend and write mask of the second target           | `src/rhi/webgl2/draw-state.ts:103-107`, `:141-150` | The state of the first target applies to all, with no refusal (`r4.ts`)                    |
  | `multisample.count: 4`                              | `src/rhi/webgl2.ts` (the field is not read)        | Accepted (`r7.ts`); `src/rhi/cpu/device.ts:60` refuses                                     |
  | An unknown topology or blend factor                 | `src/rhi/webgl2/draw-state.ts:105`, `:124`         | The table gives `undefined` to the GL call                                                 |
  | `size` of a bind group entry                        | `src/rhi/webgl2/render-pass.ts:221-231`            | `bindBufferBase` binds the whole buffer (`r7.ts`); `src/rhi/cpu/binding.ts:24` uses `size` |

- The runtime refuses the first row before the RHI (`src/runtime/gl-draw/render-programs.ts:83`).
  Only a direct user of the RHI meets it. The refusal of a line with a `flat` value at
  `src/rhi/webgl2.ts:397` is the model.
- Public export touched: no (`src/rhi/` is no public subpath). Effort: S each. Route: a bug fix
  that needs no proposal.

#### OUT-S4. Two WebGL2 pipelines with the same shader text share one program, and the second sets the sampler units of the first

- Question: C (a cache key that lacks a discriminator). Classification: suspected defect: the
  shared state is reproduced on the fake context; the wrong sample needs a GPU.
- Sites: `src/rhi/webgl2.ts:401` calls `compile` of `src/core/gl-compute/program-cache.ts:12`
  (key: vertex text, fragment text, varyings; one cache for each context). `src/rhi/webgl2.ts:402`,
  `:414-454` (`#slots`) then call `uniformBlockBinding` and `uniform1i` on the shared program.
- Reproduction (script `r5.ts`): pipeline A with the layouts `[ta@0, tb@1]`, pipeline B with
  `[tb@0, ta@1]`, the same text. `A.program === B.program`; `linkProgram` ran 1 time; the calls
  are `ta=0, tb=1, tb=0, ta=1`. A still records unit 0 for `ta`.
- Reach: latent. The runtime builds the layouts from one manifest.
- Canonical owner: the pipeline sets its units at `setPipeline`, or the layouts are part of the
  key. This is the constraint on HOST-4 of the audit of `src/core/`: a shared cache of programs
  shares the uniform state.
- Public export touched: no. Effort: S to M. Route: a bug fix that needs no proposal.

#### OUT-S5. The WebGL2 vertex format table reads each 8-bit, 16-bit and half-float attribute as a 32-bit integer

- Question: B, C. Classification: suspected defect, latent: reproduced on the fake context; no
  code of `src/` gives such a format today.
- Sites: `src/rhi/webgl2/render-pass.ts:162-181` (only `float32` and `uint32` have a branch).
  The CPU table `src/rhi/cpu/vertex-fetch.ts:9-18` knows 8, 16 and 32 bits and refuses an unknown
  name.
- Reproduction (script `r1.ts`): `unorm8x4`, `uint8x4`, `sint16x2` and `float16x2` each give
  `vertexAttribIPointer(…, INT, …)`.
- Evidence of reach: `grep -rn "unorm8x\|float16x\|uint8x" src` finds no emitter outside tests.
  The conformance suite uses `float32x2`, `float32x3` and `float32x4` only.
- Canonical owner: one parser of a vertex format in `src/rhi/`, for the two backends.
- Public export touched: no. Effort: S. Route: a bug fix that needs no proposal.

#### OUT-S6. The WebGL2 RHI does not restore the GL state of the host after a pass or after a read of a depth texture

- Question: C. Classification: suspected defect: the calls are reproduced on the fake context;
  the effect on a host depends on the host.
- Sites: `src/rhi/webgl2/render-pass.ts:262-289` (`end()`),
  `src/rhi/webgl2/draw-state.ts:154-196`, `src/rhi/webgl2/texel-readback.ts:21-49`,
  `src/rhi/webgl2/data-texture.ts:20` (`UNPACK_ALIGNMENT`).
- Reproduction (script `r4.ts`): a pass enables `DEPTH_TEST`, `CULL_FACE` and `BLEND`; `end()`
  restores the scissor, the viewport, the masks and the program, and not these three, `frontFace`,
  `depthFunc` or the blend functions. A read of a depth texture leaves its program bound.
- Public export touched: no. Effort: S to M. Route: a bug fix that needs no proposal.

#### OUT-D8. The editor reports a TypeScript error for a vector expression in a place that its filters do not reach, and `compile()` takes the program

- Question: C (a wrapped form handled as the plain form; one rule in two places). Rule 12.7.
  Classification: defect, reproduced. The editor half is wrong.
- Sites: `src/language-service/diagnostics/call-sites.ts:5-31` (`assignedExpressionAt`), `:39-57`
  (`argumentAt`); `src/language-service/diagnostics/gpu-brand.ts:79-87` (`isGpuBinaryOperand`);
  `src/language-service/diagnostics/unparenthesized.ts:3-7`; the filter list
  `src/language-service/diagnostics/ts-filters.ts:29-219`.
- Cause: TypeScript reports 2322 and 2345 on the inner expression `v * 2.`, without its
  parentheses. `argumentAt` asks that the direct child of the call starts at the span
  (`call-sites.ts:48`). That child is the `ParenthesizedExpression`, which starts one character
  before. `assignedExpressionAt` has the same test for a parenthesized arrow body, and it has no
  branch for the initializer of a parameter or a property, or for an element of an array literal.
  `unparenthesized` strips parentheses only, not `!`, `as` or `satisfies`. `ts-filters.ts` has no
  rule for TS2367, TS2352, TS1360 or TS7053.
- Reproduction (scripts `ar.ts` to `ar5.ts`, `cl.ts`, `cl2.ts`, `ph.ts`; each calls `bothHalves` of
  `src/testing/both-halves.ts`). With `const v = vec3(1., 2., 3.); const q = vec3(.5, .5, .5);` in
  a `@fragment` function, `compile()` gives no diagnostic for each row, and the editor gives the
  code of the row:

  | Source                                                      | Editor |
  | ----------------------------------------------------------- | ------ |
  | `all((v * 2.) === q)`                                       | TS2367 |
  | `all(((v * 2.) < q) === (q < v))`                           | TS2365 |
  | `const a: vec3 = (v * 2.) as vec3;`                         | TS2352 |
  | `(v * 2.) satisfies vec3`                                   | TS1360 |
  | `(v * 2.)[0]`                                               | TS7053 |
  | `const f = (): vec3 => (v * 2.);`                           | TS2322 |
  | `g((v * 2.))` where `g` takes a `vec3`                      | TS2345 |
  | `max((v * 2.), q)`                                          | TS2769 |
  | `(x: vec3 = v * 2.) => …`                                   | TS2322 |
  | `const xs: array<vec3, 2> = [v * 2., q];`                   | TS2322 |
  | `class K { a: vec3 = vec3(1., 2., 3.) * 2.; }`              | TS2322 |
  | `g({ a: 1., b: 2. })` where `g` takes a class with a method | TS2345 |
  | `for (let i = 0; i < 2; _ = h(y)) { i++; }`                 | TS2304 |

  The orchestrator ran `ar2.ts` and `ar3.ts` again and read the rows for TS2322, TS2352 and TS2365.

- Behaviour that must survive: the filters stay narrow. `1 * "x"`, `dot(a * 2., b)` with a `vec2`
  `b`, and a `vec3 < vec2` are still reported
  (`src/language-service/diagnostics-operator-filters.test.ts:38-67`).
- Canonical owner: one helper of `diagnostics/call-sites.ts` that strips parentheses, `!`, `as`
  and `satisfies`, and that knows each place of a value (declaration, parameter and property
  initializer, array element, return, arrow body, assignment, argument, branch of a conditional).
- The projection has the same cause: `hasOperator` and `functionCandidates` of
  `src/language-service/projection.ts:68-77`, `:192-245` take the body of an arrow as it is.
- Pins: `diagnostics-operator-filters.test.ts`, `diagnostics-one-mistake.test.ts:188-236`,
  `diagnostics-class-literal.test.ts`. No test pins a row of the table.
- Public export touched: no. Effort: M (the test matrix with `bothTake` is the work). Route: a bug
  fix that needs no proposal (`Change: none, Rule 12.7`).
- Status (2026-12-08): fixed. An earlier change fixed the table above (`CHANGELOG.md`, Fixed). One
  place stayed open: an array literal as an argument (`h([v * 2., q])` with `h(a: array<vec3, 2>)`).
  `isGpuArithmeticArgument` read the shape of the list and not of its elements. It now reads the
  elements as `isGpuArithmeticAssignment` does. The place is a row of
  `src/language-service/diagnostics-wrapped-fixtures.ts`.

#### OUT-D9. `compile()` takes a list assignment that writes a read-only field; the editor refuses it

- Question: C (a destructuring write handled as no write). Rule 12.7. Classification: defect,
  reproduced. The compiler half is wrong; the site is in `src/compiler/`, and the audit of that
  directory did not report it.
- Sites: `src/compiler/ts/lower/statement/assign.ts:99-170` (`lowerListAssign`) calls `lowerLValue`
  only. The other writers call `refuseReadonlyWrite` of
  `src/compiler/ts/lower/class-access.ts:272-297`: `assign.ts:193`, `compound-assign.ts:100`,
  `bitwise-assign.ts:88`, `control/for-update.ts:110`. Command:
  `grep -rn "refuseReadonlyWrite" src/compiler/ts --include=*.ts | grep -v test`.
- Reproduction (script `co.ts`):

  ```ts
  class S { a: f32; readonly r: f32; }
  let s: S = { a: 1., r: 2. };
  [s.r] = [5.];
  ```

  `compile()` gives no diagnostic, and the WGSL returns the written value. The editor gives
  `typescript 2540: Cannot assign to 'r' because it is a read-only property.` Expected: TS8005
  from both halves, as for `s.r = 2.`, `s.r += 2.` and `s.r++`.

- Behaviour that must survive: a constructor writes its own `readonly` field (`class-access.ts:288`).
- Public export touched: no. Effort: S. Route: a bug fix that needs no proposal.

#### OUT-D10. `tshc check` computes the line and the column by hand, and differs from `compile()`

- Question: B, C. Classification: defect, reproduced. Severity: low.
- Sites: `src/language-service/check.ts:74-84` (`lineColumnAt` counts `\n` only), `:102-118`
  (`fromCompiler`). The owner exists: a `TsCompilerDiagnostic` carries `line`, `character`,
  `endLine` and `endCharacter` (`src/compiler/ts/diagnostic.ts:17-50`).
- Reproduction (script `chk3.ts`, a TS8015 diagnostic on the third line):

  | Line break | `compile()` | `checkDocuments` |
  | ---------- | ----------- | ---------------- |
  | `\n`       | 3:1-3:17    | 3:1-3:17         |
  | `\r`       | 3:1-3:17    | 1:11-1:27        |
  | U+2028     | 3:1-3:17    | 1:11-1:27        |

- Reach: the TS8015 rows only. Pins: `src/language-service/check.test.ts`.
- Public export touched: no. Effort: S. Route: a bug fix that needs no proposal.

#### OUT-D11. The editor shows a second TypeScript report beside a refusal, for the codes that the same-mistake table does not list

- Question: C (one rule in two places: the table pairs the codes by hand). Rule 7.10 and Rule
  12.7 ("one mistake reads as one sentence"). Classification: defect, reproduced. Severity: low
  (the refusal of the compiler is present in each row).
- Sites: `src/language-service/diagnostics/same-mistake*.ts` (the table),
  `src/language-service/diagnostics/readonly-write.ts:7-8` (`MUTATING_MEMBER_OF_READONLY` matches
  only a type that starts with `readonly `).
- Reproduction (scripts `ro.ts`, `rw.ts`, `co.ts`, `sweep.ts`, `ar.ts`). The editor shows the
  refusal and this second report:

  | Source                                    | Refusal         | Second report          |
  | ----------------------------------------- | --------------- | ---------------------- |
  | `a++` on a `vec3`                         | TS8018          | TS2356                 |
  | `xs.reverse()` on a local array           | TS8099          | TS2339                 |
  | `ys.sort()` on a `uniform<array<f32, 4>>` | TS8099          | TS2339                 |
  | `frame.time \|\|= 3`, `frame.size!.x = 3` | TS8099 / TS8018 | TS2540                 |
  | `for (n of xs)` on a `const`              | TS8008          | TS2588                 |
  | `delete o.a`, `(1., 2.)`, `with ({}) {}`  | TS8099 / TS8035 | TS2790, TS2695, TS1101 |

  The orchestrator ran `ar.ts` and `co.ts` again and read the rows for TS2356, TS2339 and TS2588.

- Fixed instance of the shape: `afe66a4` "Drop the editor's TS2540 beside the TS8005 of a write
  through a read-only resource". That fix is right for `=`, `+=`, `++`, a list assignment and an
  element write. It does not cover the rows above.
- Pins: `diagnostics-class-literal.test.ts:32-47` keeps TS2739 beside TS8010 on purpose; that row
  is not a defect.
- Public export touched: no. Effort: M. Route: a bug fix that needs no proposal.
- Status, 2026-12-08, branch `claude/halves-compiler-refusals`: the `||=` and `&&=` rows are fixed
  (`Change: none, Rule 12.5, OD-13`). A write to a read-only field, a read-only resource or a `const` with
  `||=` or `&&=` gives the `TS8005` sentence of `=` in both halves, and no TS2540 or TS2588 beside it.
  Open: the other rows of the table, and `??=` on a read-only field (the editor adds TS2540 beside TS8003).
  Status, 2026-12-08, branch `claude/halves-editor-compiler-2`: the read-only field rows are fixed
  (`Change: none, Rule 12.4, OD-13`). A write to a read-only field of an interface or a type alias, and
  `??=` on a read-only class field, gives `TS8005` in both halves with no TS2540 beside it. A write to a
  `readonly` interface field with `=` and `+=` compiled with no word before. Open: the other rows of the table.

#### OUT-S1. After `closeDocument`, the host keeps the old text of an imported file

- Question: C (a cache with no release). Classification: suspected defect; the symptom is
  reproduced, and the contract is not written.
- Sites: `src/language-service/host.ts:112-128` (`store`, `closeDocument`), `:273-301`
  (`resolveModuleNameLiterals`, the cache `imported` at `:282-285`). An entry of `imported` stays
  when no open document imports the file. The service has no call that drops a file that it read.
- Reproduction (script `stale.ts`): open `a.shade.ts`, which imports `k` from a second file `b`;
  close `a`; `readDocument` now serves a `b` with no export `k`; open `a` again. The editor gives
  no diagnostic. `compile(a, { readDocument })` gives TS8072: the file `b` has no export `k`.
- Open question: must an adapter call `updateDocument` for each imported file? If yes, the text
  of the service must say so.
- Public export touched: possibly (`createTypeshadeLanguageService`, if a call is added).
  Effort: S. Route: a bug fix that needs no proposal, or the owner if a call is added.

#### OUT-D22. The ambient library lacks overloads that `compile()` takes: `mod(vec, f32)`, `min` and `max` of an f64 vector, `vec2f64(v)`

- Question: B, C (Rule 12.7: a table of the compiler stated again by hand). Classification:
  defect, reproduced. The editor half is wrong.
- Sites: `src/language-service/ambient/math-functions.ts:47-75` (`SPECIAL_MATH_SIGNATURES`; `mod`
  has no entry and takes the general `(T, T)` of `:77-85`; `min` and `max` list the f32, i32 and
  u32 vectors only); `src/language-service/ambient/constructors.ts:39` (the copy form is left out
  for `f64`). The rule of the compiler: `MATH_ARG_SPECS` of
  `src/compiler/ts/lower/math-args.ts:136` (the role `sameOrScalar`) and `VEC_CTOR` of
  `src/compiler/ts/lower/constructors.ts:8`.
- Reproduction (scripts `mod2.ts`, `last.ts`; found by `mathfuzz.ts`, which gave 25,817 calls to
  both halves):

  ```ts
  export function g(f: f32, v2: vec2): vec2 { return mod(v2, f); }
  ```

  `compile()` gives no diagnostic and the WGSL `return (v2 - f * floor(v2 / f));`. The editor
  gives `typescript 2769: No overload matches this call.` The same holds for `min(d2, d2)` and
  `max(d2, f)` with a `vec2f64`, and for `vec2f64(d2)` (TS2345).

- Not settled: `mix(d2, f, f)` passes `compile()` with an `f32` for an f64 vector. That can be a
  loose check of the compiler and not a gap of the editor.
- Status (2026-12-08): the other rows were fixed before this date (`CHANGELOG.md`, Fixed). The
  open question is settled: `mix(d2, f, f)` was a loose check of `checkF64Args`
  (`src/compiler/ts/lower/math-args.ts`), which took any scalar beside a vector of doubles. The
  compiler refuses it now with `TS8036`, as it refuses `mix(v2, f, f)` on f32 vectors. Tint accepts
  the WGSL that the old form emitted (run 2026-12-08, Chrome 158 with SwiftShader), so the
  refusal is a language rule (Rule 5.3, surface section 10). The pin is
  `src/language-service/ambient-mix-f64-scalar.test.ts`.
- Canonical owner: the overloads come from `MATH_ARG_SPECS` and `VEC_CTOR`, which the language
  service may import.
- Pins: the hash of `SHADE_DTS` in `src/language-service/ambient-text.test.ts`;
  `ambient-vector-math.test.ts`; the rows of `ambient-parity.test.ts`.
- Public export touched: the text of `SHADE_DTS` (`typeshade/language-service`). Effort: S. Route:
  a bug fix that needs no proposal (`Change: none, Rule 12.7`).

#### OUT-D23. `compile()` takes a `textureSample` call whose sampler argument is no sampler, and emits WGSL with that call

- Question: C (a check on one path that its sibling lacks). Classification: defect, reproduced.
  The compiler half is wrong; the site is in `src/compiler/`, and the audit of that directory did
  not report it. Tint did not run: "Tint refuses the text" is an inference from the WGSL rules.
- Sites: `src/compiler/ts/lower/expression-call/texture-call.ts:154-157` checks the count and the
  coordinates only. The sibling paths check the sampler:
  `src/compiler/ts/lower/expression-call/storage-depth.ts:165` (depth) and `gather.ts:106`.
- Reproduction (script `one.ts`; found by `texfuzz2.ts`, about 100,000 texture calls): with
  `tex: texture_cube<f32>`, the call `textureSampleLevel(tex, vec2(0., 0.), vec3(0., 0., 0.), 0.)`
  gives no diagnostic from `compile()` and the WGSL
  `textureSampleLevel(tex, vec2<f32>(0.0, 0.0), vec3<f32>(0.0, 0.0, 0.0), 0.0)`. The editor gives
  TS2769. The same holds for `textureSample`, `textureSampleBias` and `textureSampleGrad`. The
  other texture functions gave no difference.
- Public export touched: no. Effort: S. Route: a bug fix that needs no proposal (Rule 12.6); it is
  measured against Tint with its valid neighbours (Rule 13.3).

#### OUT-D24. `getCompiledOutput` does not give the warning "no WebGL2 pass program" that `compile()` gives

- Question: B, C. Classification: defect, reproduced.
- Sites: `src/language-service/service.ts:302-361`. The owner is
  `src/compiler/ts/compile.ts:229-243` (the loop of `buildGlCompute`) and `:192-200`.
- Reproduction (script `co.ts`): a module with a render entry and a `@compute` entry that writes a
  `texture_storage_2d<"rgba8snorm", "write">`. `compile()` gives the warning
  `Backend emit failed: compute entry 'cs' has no WebGL2 pass program: …`. `getCompiledOutput`
  gives `diagnostics: []` for `wgsl`, `glsl-vertex` and `glsl-fragment`. The three texts equal the
  texts of `compile()`. `tshc check` gives the warning (`check.test.ts:156-159`).
- The copy behind it: the module record `{ consts, structs, bindings, funcs, overrides, vars,
enables }` is built in `service.ts:319-327`, in `compile.ts:192-200` and in
  `src/compiler/ts/source-file/wgsl-lowered.ts:26-37`.
- Canonical owner: one function of `src/compiler/ts/compile.ts` that gives the module and the
  diagnostics, for the two callers.
- Pins: `compiled-output-parity.test.ts`, `compiled-output-diagnostics.test.ts`.
- Public export touched: no signature. Effort: M. Route: a bug fix that needs no proposal.

#### OUT-D25. The completion after `@` does not offer `@workgroup_size`

- Question: B, C. Classification: defect, reproduced. Severity: low.
- Sites: `src/language-service/completions.ts:75` uses `ATTRIBUTE_NAMES`;
  `src/language-service/hover.ts:225` adds the name by hand (`[...ATTRIBUTE_NAMES,
'workgroup_size']`). `ATTRIBUTE_NAMES` of `src/compiler/ts/builtin-check.ts:20-34` does not hold
  it; `STAGE_CALLEES` of `src/compiler/ts/stage-call.ts:7` does.
- Reproduction (script `comp.ts`): the completions are `@vertex @fragment @compute @builtin
@location @interpolate @invariant @blend_src`. `compile()` takes `@workgroup_size([64])`.
- Pins: `completions-contract.test.ts`. Public export touched: no. Effort: S. Route: a bug fix
  that needs no proposal.

#### OUT-D26. `getDocumentSymbols` leaves out each member of a `namespace` and each `enum`

- Question: C (a compound form handled as the plain one). Classification: defect, reproduced.
- Sites: `src/language-service/navigation.ts:125-217`: branches for a class, an interface or
  alias, a function and a variable; no branch for a module declaration or an `enum`.
- Reproduction (script `sym.ts`): a source with `namespace Lighting { class Light; function
shade; const AMBIENT }` and `enum Mode`. `compile()` gives the functions `Lighting_shade`,
  `main`, `vs`, the struct `Lighting_Light` and the constants `Lighting_AMBIENT`, `Mode_A`,
  `Mode_B`, `K`. The outline holds `main`, `vs`, `K` and `seed` only.
- Pins: `symbols.test.ts`. Public export touched: no. Effort: M. Route: a bug fix that needs no
  proposal.

#### OUT-D27. A wrong options type on `builtin<…>` or `location<…>` draws a second TypeScript error beside the one refusal

- Question: C (the ambient type decides "this is the options argument" in another way than the
  compiler). Rule 12.4. Classification: defect, reproduced. Severity: low.
- Fixed instance of the shape: `6f0db55` "Show one line in the editor for an invariant option on
  a location".
- Sites: `src/language-service/ambient/attributes.ts:49-51`. The rule of the compiler:
  `isOptionsArgument` of `src/compiler/ts/options-object/is-options-argument.ts:16-21`.
- Reproduction (scripts `opts.ts`, `opts2.ts`; 6 places and 26 forms, 12 cells differ):
  `p: builtin<"position", { foo: true }>` gives TS8028 from `compile()`, and TS8028 with
  `typescript 2740` from the editor. `location<0, vec4, { invariant: 1 }>` adds TS2344.
- Pins: `diagnostics-one-mistake.test.ts`. Public export touched: the text of `SHADE_DTS`, if the
  ambient type changes. Effort: S to M. Route: a bug fix that needs no proposal.
- Status, 2026-12-08, branch `claude/halves-compiler-refusals`: fixed (`Change: none, Rule 12.4, OD-13`).
  The editor hides the TS2344 on the options argument of `location<…>` when the compiler refuses an option in
  it, and shows the sentence of the compiler alone. The ambient type is unchanged. The pins of the opposite
  (`attribute-options-one-mistake.test.ts`, `option-value-refusals.test.ts`,
  `option-value-namespace.test.ts`, `invariant-enum-member.test.ts`) now assert one line.

#### OUT-S11. `select(a, b, cond)` over a matrix, a struct or an array: `compile()` takes it, the editor refuses it

- Question: C. Classification: suspected defect: the difference is reproduced, and which half is
  right is not written.
- Sites: `src/language-service/ambient/hand-spellings.ts:11-15` (`T extends Numeric | bool |
BoolVec | Vec64Any | f64`); the select lowering of the compiler builds an `if`.
- Reproduction (script `last.ts`): `select(m, m, b)` over a `mat3x3` gives
  `var _sel0: mat3x3<f32>; if (b) { … }` from `compile()` and TS2769 from the editor.
- `docs/use-typeshade-surface.md` says that `select` takes a scalar or a vector, and that a `?:`
  over a struct lowers to an `if`.
- Route: needs the owner, or OD-13 (the form has one meaning, so it is read): the session that
  fixes it applies the procedure of `CLAUDE.md` for two rules that point different ways.
  Effort: S.

#### OUT-D12. `tshc check`, `sync` and `migrate` stop with a raw stack trace on a cycle of symbolic links

- Question: C. Classification: defect, reproduced by the orchestrator.
- Sites: `src/cli/run.ts:105-122` (`walk` follows a link to a directory and keeps no visited set),
  `src/cli/bin.ts:72-76` (`statSync` with `throwIfNoEntry: false` stops `ENOENT` only).
- Reproduction: a directory `a/` with `x.shade.ts` and `ln -s .. a/up`, then
  `bun src/cli/bin.ts check .` in its parent. Observed: an uncaught `ELOOP` with a stack trace,
  exit code 1. The usage text keeps 1 for "at least one error was found" and 2 for a command that
  could not run.
- Behaviour that must survive: a link to a directory is followed (`run.ts:60-63`).
- Public export touched: no. Effort: S. Route: a bug fix that needs no proposal.

#### OUT-D13. `tshc migrate` cuts the file when two rewrites cover the same text

- Question: C (two visitors write edits for one node). Classification: defect, reproduced.
- Sites: `src/cli/migrate.ts:208-221` (`rewriteMember`), `:317-320` (`writtenBuiltinTypes`),
  `:381-385` (the edits are applied from the end with no test for an overlap).
- Reproduction (script `mig.ts`): the input
  `function f(@builtin("vertex_index") i: builtin<"vertex_index", u32>) {}` gives
  `function f(i: builtin<"vertex_index">`. The end `) {}` is lost. The result says `changes: 2`
  and `skipped: []`.
- Canonical owner: `migrateSource`, with a test for an overlap after the visitors.
- Also reproduced with `mig.ts`, same file: a file with `\r\n` gets `"@vertex\n…"` (mixed line
  ends, `migrate.ts:92-102` and `:149`); a quoted key `"diagnostic"` is skipped with the wrong
  reason "hold more than the diagnostic filter" (`migrate.ts:114`).
- Pins: `src/cli/migrate*.test.ts`. Public export touched: no. Effort: S. Route: a bug fix that
  needs no proposal.

#### OUT-D14. A watch of a `bool` vector has the type of an unsigned vector

- Question: B, C (a table of type spellings beside its owner). Classification: defect, reproduced.
- Sites: `src/debug/watch.ts:40-66` (`sourceTypeName`; `:47` writes `f`, `i` or else `u`), `:64-76`
  (`zeroLiteral`). The owner is `authorTypeName` of
  `src/compiler/ts/type-map/scalar-names.ts:85`; `src/debug/` may import `src/compiler/`.
- Reproduction (script `watch.ts`): with `const b: vec2b = vec2b(uv.x > 0.5, uv.y > 0.5)`, the
  watch `b` has the type `vec2u` and the value `[true, false]`; `any(b)` throws
  "any(v) takes a bool or a vector of bools … got vec2u".
- Pins: the watch tests of `src/debug/`. Public export touched: `compileWatch` of
  `typeshade/debug` keeps its signature. Effort: S. Route: a bug fix that needs no proposal.

#### OUT-D15. The debug configuration does not refuse a storage texture before the run

- Question: C (one list of handle kinds, with 5 copies that differ). Classification: defect,
  reproduced.
- Sites: `src/debug/config/bindings.ts:54-59` lists `texture`, `sampler`, `depth-texture` and
  `sampler-comparison`. The copies with `storage-texture`:
  `src/core/passes/gl-compute/textures.ts:27`, `src/compiler/ts/sequence.ts:164`,
  `src/testing/cpu-entries.ts:61`, `src/compiler/ts/host-face/entry-tier.ts:12-18`.
- Reproduction (script `dbg.ts`): the entry `paint` of
  `examples/gallery/storage-texture/storage-texture.shade.ts` starts a session. The first step
  throws "'textureDimensions' is GPU-only". `src/debug/config.ts:44-46` promises the refusal
  "before the shader runs a single statement".
- Canonical owner: one predicate in `src/core/ir/types/`.
- Public export touched: `resolveBindings` of `typeshade/debug` refuses one more kind.
  Effort: S. Route: a bug fix that needs no proposal.

#### OUT-D16. `startDebugSessionFromConfig` takes values that its schema forbids, and loses problems that it collected

- Question: C (a schema and a check that state one rule). Classification: defect, reproduced.
- Sites: `src/debug/config/schema.ts:22-68`, `src/debug/config.ts:23-37`, `:83-117`, `:96-100`.
- Reproduction (script `dbg.ts`): `precision: 'f16'`, `derivatives: 'bogus'`,
  `stopOnEntry: 'no'` and `invocation.dispatch: [1.5, 1, 1]` each start a session.
  `breakpoints: 'x'` throws the raw `TypeError: this.breakpoints.some is not a function`.
  `{ entry: 'nope', bogusKey: 1 }` throws a `DebugConfigError` with the problem of the entry only;
  the problem of the unknown key is lost. The doc comment says "Every problem it can see is
  reported together".
- Canonical owner: one table (key, check) that gives `DEBUG_LAUNCH_SCHEMA`, `CONFIG_KEYS` and the
  check. `src/debug/config.test.ts` compares the sets of keys only.
- Public export touched: `startDebugSessionFromConfig` refuses more. Effort: M. Route: a bug fix
  that needs no proposal; the agent chooses the sentences (OD-14, change 3).

#### OUT-S2. `max` and `maxAxis` differ on `-Infinity`; `argMaxAxis` and `max` differ on `NaN`

- Question: C (one rule in sibling kernels). Classification: suspected defect: the difference is
  reproduced on the CPU tier, and the intended result is not written.
- Sites: `src/algorithms/reduce.shade.ts:21-26` (`maxAll` starts at the largest negative `f32`),
  `:67-75` (`maxAxis` starts at the first element), `:90-105` (`argMaxAxis`).
- Reproduction (script `alg.ts`, CPU tier): `max([-Infinity])` gives `-3.4028234663852886e38`,
  and `maxAxis` gives `-Infinity`. `max([NaN, 5, 7])` gives 7, and `argMaxAxis` gives index 0.
  `maxAxis` with `axis = 0` over `[1, 2]` gives `[1, 2]`, and `sumAxis` gives `[0, 0]`.
- Public export touched: yes, `max`, `min`, `maxAxis`, `argMaxAxis` of `typeshade/algorithms`.
  Effort: S. Route: needs the owner: it changes a result that an author sees.

#### OUT-S3. `scan`, `compact` and `histogram` read at computed indices with no check of the length on the CPU tier

- Question: C (a check that one path lacks). Classification: suspected defect: reproduced on the
  CPU tier; the GPU tiers were not run.
- Sites: `src/algorithms/scan.shade.ts:21-58`, `:61-71`, `:80-86`.
- Reproduction (script `alg.ts`): `inclusiveScan` with an `out` of 5 and an `x` of 3 gives
  `[1, 3, 6, 0, 0]` and no error. `compact` with an `offsets` of length 1 gives `[0, 0, 0]`.
  A direct read `a[i]` is checked ("parameter "a" holds 2 elements, and loop 1 reads it at indices
  0 to 2").
- Canonical owner: the checks of the kernel lowering in `src/core/passes/`, or a written
  precondition.
- Public export touched: yes, if a check starts to throw. Effort: M. Route: needs the owner.

### 4.2 The cross-layer questions

#### OUT-X1. HOST-4 from this side: `src/rhi/` and `src/runtime/` hold no copy of the WebGL2 compile and link code

- Question: B. Classification: measured waste (the vertex text); the owner question is settled.
- Evidence: `grep -rn "createShader\|linkProgram\|getShaderInfoLog" src/rhi | grep -v test` gives
  0 lines. `src/rhi/webgl2.ts:401` and `src/rhi/webgl2/texel-readback.ts:27` call `compile` of
  `src/core/gl-compute/program-cache.ts:3`. That function deletes its shaders, tests
  `createShader` and `createProgram` for `null`, and keeps one cache for each context.
- Owner: `compile` of `src/core/gl-compute/program-cache.ts`. `src/core/` imports nothing, and
  `src/rhi/` and `src/runtime/` may import `src/core/`, so the owner does not move. The two real
  copies are in `src/core/` (`host-kernel-gl.ts:57-76`, `compute/runner/webgl2.ts:15-45`), as
  HOST-4 says.
- Two constraints for that cleanup: OUT-S4 (a shared program shares its uniform state), and the
  pinned sentence `WebGL2 refused the program: …` of `programOf`, which differs from the sentence
  of `compile`.
- The text of the full-screen vertex shader has 2 copies in `src/rhi/`:
  `src/rhi/webgl2/texel-readback.ts:5-10` (`BLIT_VS`) and
  `src/rhi/rhi-conformance/helpers.ts:21-26` (`FULL_SCREEN_GLSL`). Script `r6.ts`: each equals
  `FULLSCREEN_VERTEX_GLSL` of `src/core/fullscreen-vertex.ts:8-13` plus one line end.
- Effort: S. Lines removed: about 12. Route: internal cleanup.

#### OUT-X2. HOST-7 from this side: the usage flags have 3 tables in `src/rhi/` and 6 in `src/core/`, with equal numbers

- Question: B. Classification: measured waste. No table differs today.
- Sites: `src/rhi/webgpu.ts:108-117` (`BUFFER`, 8 flags), `:120-126` (`TEXTURE`), `:129`
  (`MAP_READ`); `src/rhi/rhi.ts:110` (`STAGE`). In `src/core/`: `host-entry.ts:472-482`, `:693`,
  `:1155`, `compute/runner/webgpu.ts:58-65`, `subgroup-probe.ts:145-149`, `gpu-readback.ts:3-4`.
  `src/runtime/` writes no number: it uses the names of the RHI (`'storage'`, `'copy-dst'`).
  `src/rhi/` writes no WebGL number: each constant comes from `gl.NAME`.
- Owner: a module of `src/core/` (proposed), because `src/core/` cannot import `src/rhi/`.
  `src/rhi/webgpu.ts` and the 5 files of `src/core/` import it.
- Met on the way: `BUFFER`, `TEXTURE` and `MAP_READ` of `src/rhi/webgpu.ts` are exported and have
  no importer.
- Pins: `scripts/bundle-budget.json` (`typeshade/compute` holds `compute/runner/webgpu.ts`). <!-- doc-refs: skip — the budget file is gone since 2026-12-24 (OD-18) -->
- Effort: S. Lines removed: about 30. Route: internal cleanup.

#### OUT-X3. `dataTexture` of `src/core/` and `dataTextureOf` of `src/rhi/` build one kind of texture in two ways

- Question: B. Classification: measured waste; no test compares the two.
- Sites: `src/core/host-kernel-gl.ts:78-100` against `src/rhi/webgl2/data-texture.ts:5-24`.

  | Property           | `src/core/`                        | `src/rhi/`                                |
  | ------------------ | ---------------------------------- | ----------------------------------------- |
  | Width and rows     | `min(max(1, lanes), 2048)`, `ceil` | the same values                           |
  | Formats            | `R32F`, `R32I`, `R32UI`            | the same                                  |
  | Allocation         | `texImage2D`                       | `texStorage2D` and `texSubImage2D`        |
  | Filter and wrap    | `texParameteri` on the texture     | not set; the pass binds a nearest sampler |
  | `UNPACK_ALIGNMENT` | not set                            | set to 1 and left                         |

- The width 2048 is written in 4 places: `src/rhi/webgl2/data-texture.ts:3`,
  `src/core/host-kernel-gl.ts:45`, `src/core/compute/runner/webgl2.ts:8` and
  `src/core/passes/gl-compute/constants.ts:3` (`GL_COMPUTE_WIDTH`, the owner). The shader reads
  the width with `textureSize`, so the copies need not agree, and nothing says so.
- Effort: S for the constant, M for the builder. Route: internal cleanup.

#### OUT-X4. HOST-10 from this side: the two calls of a `@compute` entry are not two tiers; one entry takes one of them by the place of the call

- Question: B, C. Classification: the split is Deliberate — do not fix
  (`scripts/code-shape/layer-order.json`; change 0069; the slot `entryPrograms`). The differences
  below are Proposed.
- Two facts that HOST-10 did not have:
  - `src/core/host-compute/run-entry.ts:71-73`, `:96-98`, `:112-115` send a call to
    `entryPrograms.run` only when the call is outside a `fuse()` plan. A call in a plan runs
    through `DispatchBatch`, `onGl` or `onCpu` of `src/core/`. So one entry has two
    implementations by the place of the call.
  - Each generated host module calls `callCompute` of `src/runtime/host/entry-program.ts`
    (`src/compiler/ts/host-module.ts:135`), which fills the slot. The fall-back
    `entryPrograms.run?.gpu ?? onGpu` is not reached in a generated module.
- No test compares the two: `grep -rn entryPrograms src --include=*.test.ts` gives
  `src/core/host-entry-program-install.test.ts` only, which tests when the slot is filled.
- The comparison, step by step, for WebGPU (`DispatchBatch.flush`,
  `src/core/host-entry.ts:1425-1621`, against `onGpuProgram`,
  `src/runtime/host/entry-program.ts:138-247`; script `cmp-gpu2.ts` on a fake device):

  | Step                | `src/core/` (in a plan)                       | `src/runtime/host/` (alone)                 | A host can see it                 |
  | ------------------- | --------------------------------------------- | ------------------------------------------- | --------------------------------- |
  | Check of the call   | `checkEntryCall`, `checkEntryLimits` (shared) | the same functions                          | no                                |
  | Module and pipeline | a cache for each `GpuDevice`                  | a cache for each `RuntimeImpl`              | yes: 2 compilations (below)       |
  | Uniform buffer      | one ring of 4096 bytes, bound size 16         | a pooled buffer of 16 bytes                 | no                                |
  | Storage, staging    | made for the call, destroyed after            | pooled, rounded to 16 bytes                 | no                                |
  | Pending clear       | the block of OUT-D21                          | the same block                              | OUT-D21                           |
  | Dispatch count      | `dispatchWorkgroups` or indirect              | the same call and grid                      | no                                |
  | Error record        | `RecordedBatch` throws after `flush`          | throws before the read and the print        | OUT-S7                            |
  | Validation scope    | pushed and popped in `flush`                  | pushed before the `try`                     | OUT-D20                           |
  | Console             | a buffer of 1 MiB for each dispatch           | a pooled buffer; size of the runtime        | OUT-S9                            |
  | Refusal sentence    | `NAMES: WebGPU refused the call(s): …`        | `NAME(): WebGPU refused the call: …`        | the same text for one call        |
  | A rejected pipeline | stays in the cache (`host-entry.ts:786`)      | stays in the cache (`entry-program.ts:117`) | OUT-D3; the draw cache deletes it |
  | Time stamps         | for each group of a plan                      | none                                        | by design                         |

- Measured waste, reproduced (script `double-compile.ts`): after 2 calls of one entry outside
  `fuse()`, the fake device holds 1 shader module and 1 compute pipeline. After 2 more calls in
  `fuse()`, it holds 2 and 2. A comment at `src/core/host-entry.ts:775-777` gives 9 to 16 seconds
  for one synchronous compilation of a lowered f64 kernel on D3D12. A shared cache needs the
  runtime to put its `pipelineFor` into the slot: this is a cost of the layer order, and the owner
  decides whether to pay it.
- CPU: `onCpu` of `src/core/host-entry.ts:1637-1689` and `dispatch` of
  `src/rhi/cpu/execute.ts:26-71` are the same loop (about 55 lines). Script `cpu-paths.ts` ran
  `local_invocation_index`, `workgroup_id`, `num_workgroups` and a grid with a zero count through
  the two: the results are the same. `fresh` of `execute.ts:23-24` states `copy` of
  `host-entry.ts:368` again.
- WebGL2: `onGl` of `src/core/host-compute/gl-run.ts:13-62` and `onGlProgram`
  (`entry-program.ts:252-301`) call the same executor, `runGlCompute`, and share the program
  cache. Not run: no WebGL2 context. `src/runtime/gl/compute-pipeline.ts:172-177` packs the words
  of a uniform and does not use them.
- Draw: `src/core/` has no draw path (`grep -rn "beginRenderPass" src/core` gives no line outside
  tests). One painter serves the three tiers. Its cache
  (`src/runtime/host/draw-painters.ts:60-84`) has no `format` in the key; the format is constant
  for a runtime today.
- First step, whatever follows: a test that runs one entry alone and in `fuse()` on the CPU tier
  and on a fake WebGPU device, and compares the results. The scripts `cpu-paths.ts` and
  `cmp-gpu2.ts` are that test in draft.
- Met on the way: `src/AGENTS.md:134` says "a WebGPU call that carries an error record leaves the
  plan's batch and runs through the slot". `6d07559` removed that branch; `RecordedBatch`
  (`src/core/host-entry/recorded-batch.ts:38-70`) keeps the call in the batch. The sentence is
  false.
- Effort: S for the test; M for a shared pipeline. Route: internal cleanup for the test; the
  owner for the shared pipeline.

### 4.3 Near-duplicates and re-implementations

#### OUT-RT-1. The check of the bindings of a call is written for each tier, and the copies differ at two edges

- Question: A, C. Classification: measured waste; the two edges are suspected, not reproduced.
- Sites: WebGPU, `src/runtime/program.ts:1764-1779`, `:1817`, `:1834-1863`, `:1887-1895`; WebGL2
  render, `src/runtime/gl-draw/render-pipeline.ts:99-116`, `:121`, `:152-155` and
  `src/runtime/gl-draw/buffer-data.ts:83-91`; WebGL2 compute,
  `src/runtime/gl/compute-pipeline.ts:103-124`, `:129`, `:155-157`, `:175-182`.
- Evidence: `grep -rn 'reaches no binding' src --include=*.ts | grep -v test.ts` gives 3 lines in
  `src/runtime/` and 1 in `src/core/host-entry.ts`.
  `grep -rn "instanceof Misfit" src/runtime --include=*.ts | grep -v test.ts` gives 4.
- Edges: (1) the known names are `shape.groups` on WebGPU and the bindings of the entry on WebGL2,
  so a key `_console` can pass on one tier and be refused on the other; (2) WebGL2 tests a
  disposed `Buffer` before `decide`, and WebGPU after it, so the first sentence can differ.
- Behaviour that must survive: each refusal sentence (Rule 12.5) and the order of the checks.
- Canonical owner: `src/runtime/gl/binding-values.ts` grows into one module of the runtime for the
  three callers.
- Public export touched: no. Effort: M. Lines removed: about 60. Route: internal cleanup.

#### OUT-RT-2. The check of a geometry `Buffer` is a copy of 17 lines

- Question: A. Classification: measured waste.
- Sites: `src/runtime/program.ts:2143-2166` (`#resident`),
  `src/runtime/gl-draw/buffer-data.ts:40-65` (`bufferSource`). The clone scan gives 17 equal lines.
  Only the upload after the check differs.
- Canonical owner: `src/core/resident.ts`, beside `geometryKind`.
- Public export touched: no. Effort: S. Route: internal cleanup.

#### OUT-RT-3. Repeats inside `program.ts`

- Question: A. Classification: measured waste.
- Sites and evidence:
  - "console buffer, bind groups, set pipeline, set groups": `src/runtime/program.ts:1972-1978`,
    `:1995-2001`, `:2086-2091`. OUT-D2 is in each copy.
  - "get or make a compute pipeline": `:1542-1572` against `:1581-1601`. OUT-D3 is in each copy.
  - 11 pairs of type blocks "each key of a table is a key of its interface": `:180-269`.
    `grep -c "KeysComplete" src/runtime/program.ts` gives 22.
  - "is an object, has no unknown key, then check the values": 10 call sites.
    `grep -c "unknownKey(" src/runtime/program.ts` gives 11 (1 is the definition).
  - The rule of a blend constant: `fourNumbers` (`:614-621`) and `blendConstantOf` (`:1315-1329`).
    They accept the same values and give different sentences.
- Pins: the sentences in `src/runtime/render-state*.test.ts`;
  `src/runtime/render-state-parity.test.ts` reads `STATE_KEYS` and `PASS_KEYS`.
- Public export touched: no. Effort: M. Lines removed: about 130. Route: internal cleanup.

#### OUT-RT-4. Small rules and tables that stand beside an owner

- Question: B. Classification: safe under the frozen test suite (the sentences of `numberOf` are
  blocked by pins).
- Sites:
  - The size of a buffer, `Math.max(16, Math.ceil(size / 16) * 16)`: `src/runtime/program.ts:1750`,
    `src/runtime/program/buffer-pool.ts:13`, `src/core/host-entry.ts:1148`,
    `src/core/gl-compute/uniform-buffers.ts:17`, `src/core/gl-uniform-bytes.ts:4`. Command:
    `grep -rn "Math.ceil(.*/ 16) \* 16" src --include=*.ts | grep -v "test.ts\|coverage/"`.
    `program.ts:1750` must equal what `BufferPool.take` gives, and nothing holds the two together.
  - The default write mask `?? 15`: `src/runtime/program.ts:906`,
    `src/runtime/gl-draw/render-programs.ts:269`, `src/rhi/webgl2/draw-state.ts:107`.
  - `COMPARISONS` of `src/runtime/gl-draw/sampler.ts:5-14` copies `COMPARE_FUNCTIONS` of
    `src/runtime/program.ts:92-101`.
  - The descriptor of a sampler: `src/runtime/resources.ts:305-314` against
    `src/runtime/gl-draw/sampler.ts:36-46`.
  - `numberOf` of `src/runtime/resource.ts:79-95` states the integer ranges again. The owners are
    `checkNumber` of `src/core/host-entry/layout.ts:16-36` and `fitsInteger` of
    `src/core/resident/kind-decision.ts`. The accepted values are equal.
- Canonical owners: `src/core/` for the size of a buffer and the ranges; `src/rhi/` for the write
  mask and the sampler descriptor.
- Public export touched: no. Effort: S each. Route: internal cleanup.

#### OUT-RT-5. Small copies in `src/runtime/host/`, `src/runtime/gl-draw/` and `src/runtime/device.ts`

- Question: A, B. Classification: safe under the frozen test suite.
- Sites:
  - The guard texel of `_fp64`: `src/runtime/runtime.ts:386-397` (`guardView`) and
    `src/runtime/gl-draw/drawing.ts:15-23` (`guard`), 9 equal lines. A third is in
    `src/core/host-entry.ts:1173-1190`, which the layer order keeps apart.
  - The console binding: `src/runtime/host/draw-manifest.ts:95-108` against
    `src/runtime/host/entry-manifest.ts:88-100` (only the stage differs); the list of bindings,
    `draw-manifest.ts:62-70` against `entry-manifest.ts:45-53`. `errorSlot(t, stage)` of
    `src/runtime/host/error-slot.ts` is the model.
  - The check of `prefer`: `src/runtime/device.ts:835-842` against
    `src/runtime/runtime.ts:617-624`, with different sentences. `createDevice` calls
    `new DeviceImpl(…)` with 9 positional arguments in 5 places (`device.ts:793`, `:821`, `:855`,
    `:869`, `:881`).
  - The name `_err`: `ERROR_SLOT` of `src/core/host-entry/recorded-batch.ts:11` and
    `ERROR_NAMES.binding` of `src/core/passes/error-record/names.ts:2`. No test makes them equal.
  - The index format of a typed array: `src/runtime/program.ts:2119-2122` (`Uint16Array` gives
    `uint16`, else `uint32`) against `src/runtime/gl-draw/render-pipeline.ts` (`Uint32Array` gives
    `uint32`, else `uint16`). The two agree for the two types that TypeScript lets through.
  - Forwarding: `src/runtime/host/error-slot.ts:7` and `src/runtime/limits.ts:7-9` export again
    what `src/core/` exports.
- Correction of the request: `src/runtime/gl-compute-host-harness.ts` has 57 lines; it is a
  helper of 4 test files.
- Public export touched: no. Effort: S each. Lines removed: about 60. Route: internal cleanup.

#### OUT-RHI-1. Defaults and edges that differ between the three RHI backends

- Question: C (one rule in three places). Classification: suspected defects of low reach; no
  conformance case covers a row. Reproduced on the CPU RHI and on the fake WebGL2 context
  (scripts `r1.ts`, `r2.ts`, `r3.ts`, `r9.ts`, `r10.ts`, `r13.ts`); WebGPU by its specification.

  | Edge                                       | Sites                                                               | WebGL2                              | CPU                       |
  | ------------------------------------------ | ------------------------------------------------------------------- | ----------------------------------- | ------------------------- |
  | `clearValue` with 3 numbers                | `src/rhi/webgl2/render-pass.ts:24`, `src/rhi/cpu/texel.ts:12`       | alpha 0                             | alpha 1                   |
  | `copyBufferToBuffer` past the source       | `src/rhi/webgl2/encoder.ts:33-40`, `src/rhi/cpu/encoder.ts:66-74`   | copies 4 of 12 bytes, no error      | refuses at `submit`       |
  | `writeBuffer` past the end                 | `src/rhi/webgl2.ts:222`, `src/rhi/cpu/device.ts:98-101`             | `RangeError`, the scope stays empty | `TypeError`, in the scope |
  | `createTexture` with `dimension: '3d'`     | `src/rhi/webgl2.ts:246-247`, `src/rhi/cpu/device.ts:112-115`        | refuses                             | makes it, reads layer 0   |
  | `readTexture` with a wrong bytes-per-texel | `src/rhi/webgl2/texel-readback.ts:158`, `src/rhi/cpu/device.ts:132` | returns bytes                       | throws                    |
  | A buffer of size 3.5                       | `src/rhi/webgl2.ts:197-208`, `src/rhi/cpu/device.ts:89-92`          | accepts                             | `TypeError`               |
  | A read after `destroyBuffer`               | `src/rhi/webgl2.ts:234-241`, `src/rhi/cpu/device.ts:108-110`        | returns bytes                       | returns bytes             |
  | `fromNative('texture', hostTexture)`       | `src/rhi/webgl2.ts:491`                                             | size 0 by 0, format `""`            | -                         |

- Also: `fromNative('view' | 'sampler', anyObject)` of `src/rhi/webgpu.ts:245-246` accepts any
  object; the two other backends give `undefined`. `CpuBuffer.destroyed` and
  `CpuTexture.destroyed` are written at `src/rhi/cpu/device.ts:109`, `:141` and never read; this
  is why OUT-D4 is silent on the CPU tier.
- The first step is a conformance case for each row
  (`src/rhi/rhi-conformance/cases/validation-scope.ts` tests the case with no error only).
- Public export touched: no. Effort: S each. Route: a bug fix that needs no proposal.

#### OUT-RHI-2. Objects of the WebGL2 RHI that nothing deletes

- Question: C. Classification: measured waste; bounded by what the host makes.
- Sites: `gl.createSampler` (`src/rhi/webgl2.ts:341`), `gl.createVertexArray` (`:408`), the
  framebuffers and the sampler of `GlState` (`src/rhi/webgl2/state.ts:24-26`, `:46`), the element
  buffers of `#plain` and `#hosts` (`src/rhi/webgl2.ts:147`, `:168`). `destroy()` calls
  `loseContext` only (`:523-527`), and `src/runtime/runtime.ts:473` calls it only for a context
  that the runtime owns. `src/rhi/webgl2/texel-readback.ts:83`, `:110` and
  `src/rhi/webgpu.ts:323-341` (`readTexture`) delete their staging buffer on the normal path only.
- The open validation scope of a frame that is not submitted is OUT-D20.
- Public export touched: no. Effort: M. Route: a bug fix that needs no proposal.

#### OUT-RHI-3. The conversion of a half float exists 3 times for decode and 2 times for encode

- Question: B. Classification: safe under the frozen test suite (decode); measured waste (encode).
- Sites: decode, `src/rhi/cpu/vertex-fetch.ts:20-27` (`half`) and
  `src/runtime/resources.ts:108-114` (`small`); the owner is `f16BitsToF32` of
  `src/core/cpu-runtime/float-bits.ts:41`. Encode, `src/rhi/webgl2/texel-readback.ts:180-197`
  (`halfBits`, `smallBits`); the owner is `f32ToF16Bits` of `float-bits.ts:17`.
- Evidence (script `r11.ts`): `half` against `f16BitsToF32` over all 65,536 values: 0 differences.
  `halfBits` against `f32ToF16Bits` differs at the edges (`1e5` gives `0x7e1b` against `0x7c00`; a
  tie rounds away from even). The inputs of `halfBits` come from a half-float texture, so the
  edges are not reached.
- Behaviour that must survive: `rg11b10ufloat` needs 5 and 6 mantissa bits, which the owner does
  not have.
- Also: the regular expression for the name of a texture format is in
  `src/rhi/webgl2/format.ts:21` and in `src/runtime/resources.ts:151`. The bytes of a texel agree
  between `src/rhi/cpu/format.ts`, `layoutOf` of `resources.ts` and the WebGL2 table for the 13
  colour formats (script `r12.ts`).
- Public export touched: no. Effort: S (decode), M (encode). Route: internal cleanup.

#### OUT-RHI-4. Repeats in the conformance suite

- Question: A. Classification: measured waste. `c4fe6b5` ("one file and one test for each
  conformance case") makes one file for each case deliberate; it does not say that the setup must
  repeat.
- Sites: `src/rhi/rhi-conformance/cases/compute-dispatch.ts:7-48` against
  `cases/indirect-dispatch.ts:7-50` (about 28 equal lines of setup);
  `cases/nearest-sampling.ts:25-60` against `src/rhi/rhi-conformance/filtered-frame.ts:21-57`
  (`filteredFrame` exists for the two linear cases, and the nearest case was not folded in);
  `src/rhi/rhi-conformance/interpolation.ts:73-82` against `:126-135`. The sampler descriptor
  "all nearest, all clamp" is in `cases/nearest-sampling.ts:25-32`, `src/runtime/gl.ts:42-49` and
  `src/runtime/gl-draw/sampler.ts:39`.
- Gaps of the suite met on the way: no case for a `uint32` index format, a strip with primitive
  restart, the `repeat` address modes, a vertex format other than `float32`, a padded
  `bytesPerRow`, the state between two passes, or a validation error.
- Public export touched: no. Effort: S. Lines removed: about 70. Route: internal cleanup.

#### OUT-LS-1. `typedFromFailure` and `fromRefusedOperation` are one walker

- Question: A. Classification: measured waste.
- Sites: `src/language-service/diagnostics/failed-calls.ts:50-88`,
  `src/language-service/diagnostics/refused-uses.ts:293-318`. The normalised scan gives two pairs
  of 10 lines. The two differ in the test of a leaf and in one arm for a call.
- Canonical owner: one walker in `diagnostics/failed-calls.ts`, with the test as a parameter.
- Pins: `diagnostics-one-mistake.test.ts`, `diagnostics-refusal-repeats.test.ts`.
- Public export touched: no. Effort: S. Lines removed: about 25. Route: internal cleanup.

#### OUT-LS-2. Lists and predicates of the compiler, stated again by hand in `diagnostics/`

- Question: B (Rule 12.7). Classification: measured waste. The audit found no input where a copy
  and its owner disagree.
- Sites, each with the place of the compiler's rule:
  1. `FUNCTION_ATTRIBUTES` of `src/language-service/diagnostics/filter-predicates.ts:29-34` is
     `STAGE_DECORATORS` of `src/compiler/ts/decorated-form.ts:11-16`.
  2. `(STAGE_CALLEES as readonly string[]).includes(…)` in `src/language-service/signature.ts:34`
     and `diagnostics/refused-attributes.ts:27`. The owner `isCallee` of
     `src/compiler/ts/stage-call.ts:22-23` is not exported.
     `grep -rn "STAGE_CALLEES as readonly" src` gives 3 sites.
  3. `isTopLevelFunctionDeclaration` of `filter-predicates.ts:12-18` is `isModuleFunction` of
     `src/compiler/ts/decorated-form.ts:80-87`.
  4. `any` and `all` with more than one argument (`filter-predicates.ts:132-135`) state
     `REMOVED_FOLDS` of `src/compiler/ts/removed-names.ts:24-27` again.
  5. A regular expression over a sentence of the compiler: `readonly-write.ts:64` matches the text
     of `src/compiler/ts/lower/array-methods/value-methods.ts:123`;
     `same-mistake-spans.ts:188` matches the text of `generic-structs.ts:208`. A change of the
     sentence breaks the filter with no type error. Only a test holds the two together.
  6. `TYPESHADE_COMPILER_OPTIONS` of `src/language-service/session/compiler-options.ts` and `shaderOptions` of
     `src/cli/init.ts:189-198` are two copies of the author's `tsconfig` options.
  7. `src/language-service/check.ts:95` and `:113` state `severityOfTypeshade` of
     `diagnostics/severity.ts:17-19` again.
- Public export touched: no. Effort: M. Lines removed: about 40. Route: internal cleanup.

#### OUT-LS-3. Small helpers written many times in `diagnostics/`

- Question: A. Classification: safe under the frozen test suite.
- Sites and evidence:
  - The walk to an ancestor by hand:
    `grep -nE "while \((node|declaration) !== undefined &&" src/language-service/diagnostics/*.ts`
    gives 12 sites in 5 files. `ts.findAncestor` is used one time (`refused-uses.ts:87`).
  - The equality of two spans by hand, `a.start === b.start && a.length === b.length`: 21 matches
    in 6 files of `diagnostics/` (a multi-line `rg` for that shape).
    `src/language-service/diagnostics/spans.ts` has `spanEnd`, `within` and `spanOfNode`, and no
    `sameSpan`.
  - `calleeCallAt` (`call-sites.ts:59-77`) against `binaryExpressionSpanning`
    (`gpu-brand.ts:36-49`); `isGpuLeftOperand` against `isGpuRightOperand` (`gpu-brand.ts:57-77`).
- Public export touched: no. Effort: S. Lines removed: about 40. Route: internal cleanup.

#### OUT-LS-4. A branch for TS2454 that nothing reaches

- Question: A (dead code). Classification: measured waste.
- Sites: `src/language-service/diagnostics/ts-filters.ts:209-218` drops TS2454 for each input
  (`when: () => true`). So `diagnostics/refused-uses.ts:148-158` and
  `diagnostics/same-mistake-names.ts:67-71` are not reached.
- Evidence: `grep -rn "getTypeScriptDiagnostics\|mergeDiagnostics" src --include=*.ts | grep -v "\.test\."`
  gives `src/language-service/service.ts:172-174` as the one caller.
- Met on the way: the reason text at `ts-filters.ts:182-185` says that Rule 3.2 refuses `_` as an
  author name. `let _ = 1.;` is accepted by both halves.
- Public export touched: no. Effort: S. Lines removed: about 14. Route: internal cleanup.

#### OUT-LS-5. The hover spells a type as WGSL does; each sentence of the compiler spells it as the author does

- Question: A, B (two spellings of one type). Classification: blocked by pins.
- Sites: `src/language-service/hover/spell-type.ts:16-47` (the default arm calls `wgslType`). The
  owner is `authorTypeText` of `src/compiler/ts/written-context.ts:123-162`, over
  `authorTypeName` of `src/compiler/ts/type-map/scalar-names.ts:85-87`.
- Evidence (script `spellcmp.ts`, 27 vector and matrix types): `projection/spelling.ts` and
  `authorTypeText` agree on 27; the hover differs on 27 (`vec3<f32>` for `vec3`, `vec2<bool>` for
  `vec2b`, `vec3<f64>` for `vec3f64`). An author cannot write `vec3<bool>`: `compile()` refuses it.
- Pins: `grep -rlE 'vec[234]<(f32|i32|u32|bool)>' src/language-service/*.test.ts | wc -l` gives 21
  test files that hold the WGSL spelling.
- Public export touched: the text of a hover. Effort: M. Route: needs the owner: the text is what
  an author reads, and 21 tests pin the other spelling.

#### OUT-LS-6. Tables of the compiler, stated again by hand outside `diagnostics/`

- Question: B (Rule 12.7). Classification: safe under the frozen test suite. Each copy equals its
  owner today, and no test compares them.
- Sites, each with the place of the compiler's rule:
  1. The short name of a vector or matrix has 5 spellers:
     `src/language-service/ambient/vector-types.ts:6-31`,
     `src/language-service/projection/spelling.ts:6-17`,
     `src/language-service/projection/vector-type-arguments.ts:4-9`,
     `src/language-service/hover/spell-type.ts:36-39`, and `VEC_SUFFIX` of
     `src/compiler/ts/lower/math-args.ts:151-157`. The owner is `authorTypeName`.
  2. `BUILTINS_BY_STAGE` of `src/language-service/completions.ts:10-32` states
     `BUILTIN_STAGE_RULES` of `src/compiler/ts/builtin-check.ts:289-327` again. Script `stage.ts`
     derived the lists from the owner: equal today.
     `grep -rn BUILTINS_BY_STAGE src` gives `completions.ts` only.
  3. `StorageFormat`, `ReadWriteStorageFormat` and `WriteOnlyStorageFormat` of
     `src/language-service/ambient/texture-types.ts:51-78` state the lists of
     `src/core/ir/types/storage-texture.ts:34-101` again. `ambient/binding-types.ts:5-16` already
     builds its union from the table of the compiler.
  4. The stage of a function from the text of its decorator: `stageOf` of
     `src/language-service/navigation.ts:50-60` and `enclosingStage` of `completions.ts:158-173`
     are the same loop; the readers of the decorators of a node in `navigation.ts:40-44` and
     `completions.ts:152-156` are equal; `isEntryFunction` of `projection.ts:209-224`. The owner is `attributesOf` of
     `src/compiler/ts/attribute-types.ts:195`.
- Pins: the hash of `SHADE_DTS` (the text must stay equal byte for byte), `projection.test.ts`,
  `completions.test.ts`.
- Public export touched: no. Effort: M. Lines removed: about 140. Route: internal cleanup.

#### OUT-LS-7. Small helpers written several times outside `diagnostics/`

- Question: A. Classification: safe under the frozen test suite.
- Sites:
  - "Is this node the id of a `builtin`": `hover/syntax-kinds.ts:4-14`, `completions.ts:243-254`,
    `navigation.ts:219-230`, `semantic-tokens.ts:79-99`. The owner of the type half is
    `isBuiltinTypeLiteral` of `src/compiler/ts/attribute-types.ts:52-65`.
  - The node at a position: `hover/node-at.ts:3-38`, `positions.ts:83-93` (`nodeAtPosition`),
    `diagnostics/readonly-write.ts:16-23` (`innermostAt`). The first gives `undefined` before the
    first token, and the second gives the file.
  - `spanOfNode` has two definitions with one name: `navigation.ts:15-17` and
    `diagnostics/spans.ts:8-11`.
  - The test "this operator erases the type": `grep -rln ERASING_OPERATORS src/language-service
--include=*.ts | grep -v '\.test\.'` gives 6 files. Each one unwraps parentheses only, which
    is the cause of OUT-D8.
  - `getDocumentSymbols` builds the same record 7 times
    (`grep -c "selectionRange: rangeForSpan" src/language-service/navigation.ts` gives 7).
  - The entry `src/language-service.ts:16-40` declares `TypeshadePosition`, `TypeshadeRange` and
    `TypeshadeTextSpan` again; `src/language-service/types.ts:4-25` holds them.
- Public export touched: no (the names of the entry stay). Effort: S to M. Lines removed: about 130. Route: internal cleanup.

#### OUT-LS-8. The JSDoc of an ambient function is attached by hand 102 times

- Question: A. Classification: safe under the frozen test suite.
- Evidence: `grep -rn "renderJSDoc(FUNCTION_DOCS\." src/language-service/ambient | wc -l` gives
  102 (`texture-sampling.ts` 42, `texture-access.ts` 23, `data-packing.ts` 22). Four loops do the
  same work for a block (`math-functions.ts:89-101`, `constructors.ts:57-69`, `:89-113`).
  `withDeclarationDocs` of `ambient/declaration-docs.ts` already does it for the types, by name.
- Behaviour that must survive: the text of `SHADE_DTS`, byte for byte (`ambient-text.test.ts`
  pins its length and hash).
- Public export touched: no. Effort: M. Lines removed: about 200. Route: internal cleanup.

#### OUT-LS-9. Wrong `Why:` comments and one forwarding export

- Question: met on the way. Classification: measured waste.
- Sites: `src/language-service/docs.ts:5-7` exports `ATTRIBUTE_NAMES` and `WGSL_BUILTIN_NAMES`
  again, with a `Why:` that says `ambient.ts` imports them from `docs.ts`;
  `ambient/attributes.ts:1-8` imports them from the compiler.
  `src/language-service/ambient/constructors.ts:8-10` says that `VEC_CTOR` is private in
  `lower/expression-call.ts`; it is exported from `src/compiler/ts/lower/constructors.ts:8`.
  `ambient/attributes.ts:22-35` describes an earlier state (`align`, `size`, `ignore`).
- Pins: `docs-text.test.ts` reads the export names of `docs.ts`.
- Effort: S. Route: internal cleanup.

#### OUT-SM-1. The flags of `tshc` are checked for `init` and not for the other commands

- Question: C. Classification: measured waste with one small defect, reproduced.
- Sites: `src/cli/run.ts:172-194` (`init` refuses 4 flags), `:200-208` (the other commands refuse
  `--project` only), `:146-157`.
- Reproduction (script `cli2.ts`): `check --check` exits 0. `sync --format json` and
  `migrate --deprecations` run and do not use the flag. `init --project --check` takes `--check`
  as the path of the project.
- Canonical owner: one table (command, flags) in `run.ts`.
- Public export touched: no. Effort: S. Route: internal cleanup; a bug fix for the flag that is
  read as a path.

#### OUT-SM-2. Test support that states one thing several times

- Question: A, B. Classification: measured waste.
- Sites:
  - Three templates of a fragment entry: `src/testing/direct-form.ts:10-14`
    (`formEntry(expr, before, module)`), `src/testing/const-bind-sources.ts:1-6`
    (`entry(expr, helpers, before)`), `src/testing/gap-register-probes.ts:7-19`. The second and
    third parameters have opposite order in the first two.
  - `src/testing/option-value-fixtures.ts:7-17` against
    `src/testing/options-object-fixtures.ts:11-50`: the same three source shapes.
  - Four checks "the editor and `compile()` agree": `src/testing/both-halves.ts:100-116` (subset),
    `src/testing/builtins-halves.ts:4-12` (equal lines), `src/testing/dims.ts:4-8`,
    `src/testing/growing-load.ts:55-65` (warnings). `dims.ts` holds no code about dimensions.
  - 9 call literals with the same fields in `src/testing/fuse-chain.ts`
    (`grep -c "over: 'n'" src/testing/fuse-chain.ts` gives 9). A helper `callOf` exists only in
    `src/testing/fuse-chain-helpers.test.ts:26-30`.
  - `zeroOf` of `src/testing/fuse-chain.ts:361-362` against `zeroOf` of
    `src/core/cpu-runtime.ts:14`.
- Public export touched: no. Effort: S each. Lines removed: about 120. Route: internal cleanup.

#### OUT-SM-3. `lowerFace` of the fuse model copies `fuseRecord`, and the copy has no `declared`

- Question: B, C (a record built again by hand that omits a field). Classification: deliberate —
  do not fix, for the copy; Proposed, for the gap of the guard and two wrong comments.
- Sites: `src/testing/fuse-chain.ts:59-74` (`reachedBy`), `:75-232` (`lowerFace`; the loop
  `:166-195`), against `src/compiler/ts/host-face/kernel-fuse.ts:11-52` (`fuseRecord`) and
  `src/compiler/ts/host-face/kernel-facts.ts:49` (`reachedBy`).
- Why deliberate: `src/random-chain.test.ts:770-774` asserts that `lowerFace(…).fuse` equals
  `hostFace(…).fuse`. A model that tests a thing must not import that thing (PK-10 of the audit
  of `src/core/`).
- The gap: `kernel-fuse.ts:41` writes `declared: true` for a kernel with a declared workgroup
  size, and the copy has no such line. None of the 8 kernels of the guard declares a workgroup
  size, so the guard cannot fail on it.
- Wrong comments: the `Why:` at `fuse-chain.ts:59-60` says "written again over IR" (the owner also
  takes IR) and both `Why:` comments name `compiler/ts/host-face.ts`, where the functions are in
  `host-face/kernel-fuse.ts` and `host-face/kernel-facts.ts`.
- Effort: S (one kernel in the guard test; two comments). Route: internal cleanup.

#### OUT-SM-4. `cpuEntriesOf` is a second `noCpuTier`, and the two differ on a barrier

- Question: B, C. Classification: suspected: the difference is read, not reproduced.
- Sites: `src/testing/cpu-entries.ts:61-67` (`HANDLES`), `:87-109` (`noCpu`), against
  `src/compiler/ts/host-face/entry-tier.ts:12-41` (`CPU_HANDLES`, `noCpuTier`). The copy of
  `src/testing/` refuses a barrier that is reached (`:101`); `entry-tier.ts:34-36` lets it pass.
  The two serve different consumers (the CPU RHI and the tier of the runtime), and no test says
  why they differ.
- Public export touched: no. Effort: M. Route: internal cleanup after the reason is found.

#### OUT-SM-5. Small repeats in `src/cli/` and `src/debug/`

- Question: A, B. Classification: safe under the frozen test suite.
- Sites: `src/cli/run.ts:352` and `:387` write the plural `s` again, where `plural` of
  `src/cli/format.ts:55` exists. `src/cli/run.ts:276`, `:316`, `:374` write "cannot read" three
  times. `src/cli/vite-config.ts:91-100` against `src/cli/config-edit.ts:33-43` (the name of a
  literal property). `src/debug/session.ts:128-130` (`fillArgs`, with `zeroOf` of
  `src/core/cpu-runtime.ts`) against `src/debug/config/invocation.ts:108-120` (with `zeroValueOf`
  of `src/core/debug/value.ts`): two zero builders. `src/debug/session.ts:98-103` checks the
  binding names again after `src/debug/config/bindings.ts:46-54`.
- Wrong or broken comments met on the way: `src/cli/migrate.ts:22` (a sentence that stops),
  `:29-38`, `:45`; `src/debug/watch.ts:130` ("see the module header": the file has none).
- Public export touched: no. Effort: S. Lines removed: about 40. Route: internal cleanup.

### 4.4 Deliberate similarities: do not fix

#### OUT-DL-1. The generated host modules of `src/algorithms/` and `src/random/`

`face.ts`, `view.ts` and `index.ts` of the two directories start with "Generated by
scripts/bake-common-modules.ts … Do not edit". `src/common-modules.test.ts:30-41` fails when they
are stale. `scripts/comment-policy.ts:11` takes them out of the comment and file size policies.
Each repeated block of `src/algorithms/face.ts` (the scan pairs `:483`/`:511`, `:447`/`:465` and
the rest) is the output of `hostFace()` of `src/compiler/ts/host-face.ts`. `src/random/` builds
nothing again that `src/algorithms/` has.

#### OUT-DL-2. Repeated bodies in the `.shade.ts` kernels

`src/algorithms/scan.shade.ts:20-41` against `:43-64` (they differ in `t < i` and `t <= i`), and
the axis kernels of `src/algorithms/reduce.shade.ts:40-123`. The language does not let a kernel
call a helper with an array of no size: script `helper.ts` gives `TS8020 … an array with no size …
not supported yet`. The refusal is "not supported yet" (OD-10), so the repeat can go when TS8020
goes for that form.

#### OUT-DL-3. The three RHI backends

`src/rhi/AGENTS.md` (Conventions): each backend maps the descriptors of `src/rhi/rhi.ts`. The
parallel methods of `webgpu.ts`, `webgl2.ts` and `cpu/` are the design. The CPU RHI refuses a
texture, a sampler, depth, blend, multisample and a topology that is no list
(`src/rhi/cpu/device.ts:57-67`, `:164-170`; change 0120). One file for each conformance case is
deliberate (`c4fe6b5`).

#### OUT-DL-4. `FramePass` and `GlPass`; the public tables

`src/runtime/runtime/frame-pass.ts:21-62` and `src/runtime/gl-draw/pass.ts:19-98` are two
backends of one `RenderPass` interface, and each calls the shared `viewportOf`, `scissorOf` and
`blendConstantOf`. The tables of `src/runtime/host-types.ts` are public type declarations (Rule
8.21). `STATE_KEYS` and `PASS_KEYS` of `src/runtime/program.ts:150-224` are read by
`src/runtime/render-state-parity.test.ts`. `Leaf.set` of `src/runtime/resource.ts` uses
`arguments` so that it allocates nothing; a `Why:` comment says so. Its lane arithmetic equals
`src/core/host-entry/layout-reads.ts` at each edge that the audit compared.

#### OUT-DL-5. Models that test an implementation

`src/testing/fuse-chain/model.ts` is a model of `src/core/fuse-group.ts`, and `lowerFace` of
`src/testing/fuse-chain.ts` is a second construction of the fuse record (OUT-SM-3). A model that
tests a thing must not import that thing (PK-10 of the audit of `src/core/`).
`src/debug/session/stepped-session.ts` against the oracle is CPU-3 of that audit.

#### OUT-DL-6. Tables and text of the language service

The same-mistake tables of `src/language-service/diagnostics/same-mistake-*.ts` implement Rule
7.10 and Rule 12.7 by subject; the table is the design, and OUT-D11 is a gap of its rows. The
texture overloads of `ambient/texture-access.ts` and `ambient/texture-sampling.ts` are hand text
that `ambient-text.test.ts` pins by hash; the scripts `texfuzz2.ts` and `callfuzz.ts` found no
overload that the editor lacks or adds, apart from OUT-D23 on the side of the compiler.
`src/language-service/service/projected.ts:12-44` forwards each method on purpose: it maps the
positions. `src/cli/ignore.ts` is the one reader of `.gitignore` in `src/`.

### 4.5 Met on the way

- `src/runtime/program.ts` has 2,196 lines against the limit of 400 (`CLAUDE.md`, File size). Its
  responsibilities by line: the public types (`:57-447`), the key tables (`:148-269`), the checks
  of a manifest, an entry and the targets (`:449-524`), the render plan (`:550-933`), the pass
  plan (`:994-1218`), the viewport, scissor and blend checks (`:1220-1329`), `ProgramImpl`
  (`:1417-1911`), `ComputePipelineImpl` (`:1913-2005`), `PassState` and `RenderPipelineImpl`
  (`:2024-2196`). OUT-RT-1 and OUT-RT-3 each move a part out.
- `src/testing/fuse-chain.ts` has 683 lines: the lowering of a face, four corpora of chains and
  their call literals.
- Exports with no importer outside tests: `targetsOf`, `hasStencilAspect`, `dirtyRange`,
  `dirtyRanges`, `markClean`, `deviceCopies`, `canRecord` (`src/runtime/`); `BUFFER`, `TEXTURE`,
  `MAP_READ` of `src/rhi/webgpu.ts`; `LIMITS` of `src/rhi/cpu/device.ts:35`.
- Dead code: `void vis;` at `src/runtime/program.ts:1516`.
- Wrong comments: `src/runtime/program.ts:1969` (OUT-D2); `src/testing/fuse-chain.ts:59-60`,
  `:75-76` (OUT-SM-3); `src/language-service/docs.ts:5-7`,
  `src/language-service/ambient/constructors.ts:8-10` (OUT-LS-9); `src/cli/migrate.ts:22`,
  `src/debug/watch.ts:130` (OUT-SM-5); `src/rhi/rhi.ts:1-3` states one sentence 2 times.
- A false sentence of a guide: `src/AGENTS.md:134` (OUT-X4).
- `tshc check` shows a missing `return` 2 times, as TS2366 and as TS8015 at another position;
  `sameReport` of `src/language-service/check.ts:120-121` joins equal spans only.
  Status, 2026-12-08, branch `claude/halves-compiler-refusals`: fixed (`Change: none, Rule 12.6, OD-13`).
  The front end gives `TS8021` at the result type, and the editor hides TS2366 and TS2355 beside it.
- For the audit of `src/compiler/`: OUT-D9 and OUT-D23 are in its directory and are not in its
  report.

## 5. Not audited

Six read-only agents read the scope in one pass, and each reported what it read. About 30,500 of
the 33,300 hand-written lines were read in full.

| Area                             | Read in full                                                                                     | Not read in full                                                                                                                                                        |
| -------------------------------- | ------------------------------------------------------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `src/language-service/`          | all of `diagnostics/`, `ambient/`, `hover/`, `projection/`, `service/` and the files beside them | `docs/function-docs.ts`, `docs/type-docs.ts` (the keys were compared by script); the 10 fixture files; `types.ts` (type declarations); `src/language-service.ts:50-194` |
| `src/runtime/`                   | all files but two                                                                                | `host-types.ts:1-54`; `testing/` beyond `gl-names-fixtures.ts`                                                                                                          |
| `src/rhi/`                       | all files but the cases below                                                                    | 16 of the 26 files of `rhi-conformance/cases/` (their names and formats were read by `grep`)                                                                            |
| `src/cli/`, `src/debug/`         | all files but two                                                                                | `cli/program-refusal-location-fixtures.ts`; the doc comments of `debug/session/types.ts`                                                                                |
| `src/algorithms/`, `src/random/` | the `.shade.ts` sources, `generator.ts`, the generated `view.ts` and `index.ts`                  | `algorithms/face.ts` (generated); `maps.shade.ts:61-178`                                                                                                                |
| `src/testing/`                   | 16 files                                                                                         | `const-bind-sources.ts`, `coredef-witness.ts`, `gap-register-probes.ts` (the heads only), `source-mutation.ts`, `source-mutation-known.ts`, 6 files of `fuse-chain/`    |

Also not audited:

- The test files of the scope (194 files, 44,023 lines). They were read only as pins.
- A GPU, a browser and a real WebGL2 context. Each finding of `src/rhi/` and of the WebGL2 tier
  rests on the fake context or on reading. OUT-S4, OUT-S6, OUT-S7 and OUT-S10 need a device.
- The WebGL2 path of an entry call was compared by reading (OUT-X4).
- Question C covered the fixes `781cb24`, `85845c8`, `85937f0`, `afe66a4`, `dade310`, `ddbbe84`,
  `1ad5a75`, `6109cab`, `6f0db55`, `6d07559`. `43dbf05` is an import of a tree, so its change was
  read through `6d07559`. The fixes `51ed06f`, `3fd75d1`, `15b5342`, `23ec0fd` and `75021dc`
  were read, and no other site of their shape was found in the scope.
- The differential runs of the two halves used pools of 7 to 8 argument kinds and lists of 3 or 4
  arguments. A form outside the pools (f64 coordinates, atomics) was not tried.
- Each "safe under the frozen test suite" is a reading. No cleanup ran against the tests.
- The pin inventory of a finding lists what a search found. It is no proof that no other test
  holds the code. No finding was checked against `scripts/bundle-budget.json`: a cleanup that <!-- doc-refs: skip — the budget file is gone since 2026-12-24 (OD-18) -->
  adds a shared module to `typeshade/runtime` or `typeshade/compute` meets that budget.

## 6. Checks that did not run

| Check                                                                                                         | Status                  | Reason                                                                                                                                                                                                                                                                                                                                               |
| ------------------------------------------------------------------------------------------------------------- | ----------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `claude plugin install deep-refactor@anthropic-plugin-directory`                                              | not run, refused        | The permission check refused the command, one attempt. The audit followed the method as the request states it.                                                                                                                                                                                                                                       |
| `jscpd`, `similarity-ts`                                                                                      | not run, by instruction | The request forbids them after three refusals in earlier sessions.                                                                                                                                                                                                                                                                                   |
| A local scanner in their place                                                                                | ran                     | A script of this session, outside the repository: windows of 6 lines over the 270 non-test files, without imports and lines of brackets. Exact lines: 34 pairs, 270 lines; without the generated files, 29 pairs, 227 lines. Identifiers and literals made equal: 504 pairs; without the generated files, 64 pairs, 491 lines. It gives signal only. |
| codebase-memory-mcp                                                                                           | ran in part             | `index_repository` ran. The agents used `grep`, `diff` and Bun scripts for the evidence, because each finding needs a command that a reader can run again.                                                                                                                                                                                           |
| Tint, the compile gate, a WebGPU or WebGL2 run                                                                | not run                 | "Tint refuses this" in OUT-D23 is an inference from the WGSL rules.                                                                                                                                                                                                                                                                                  |
| `scripts/szz.ts`                                                                                              | not run                 | The fixes for question C came from `git log --since="5 weeks ago"` over the scope (96 commits that are no merge).                                                                                                                                                                                                                                    |
| Type-aware lint                                                                                               | not run, by instruction | `eslint.config.mjs` did not change.                                                                                                                                                                                                                                                                                                                  |
| The tests (`vitest`), the build, the lint                                                                     | not run                 | The pull request adds one document.                                                                                                                                                                                                                                                                                                                  |
| `bun run docs:impact`, `bun run docs:refs`, `bun run format:check`, `bun run precommit --message-file <path>` | ran on 2026-12-07       | Each passed before each commit of this pull request.                                                                                                                                                                                                                                                                                                 |

## 7. A follow-up, if the orchestrating session wants one

- Batch 1, the pooled buffers and the frame (OUT-D19, OUT-D1, OUT-D20, OUT-D21, OUT-D2, OUT-D3,
  OUT-D5): one session. They share `BufferPool`, `RuntimeImpl` and `FrameImpl`; OUT-D19 comes
  first, because a host reads wrong data.
- Batch 2, the two halves (OUT-D8, OUT-D22, OUT-D11, OUT-D27, OUT-D25, and the two compiler
  defects OUT-D9 and OUT-D23): one session. Each fix adds a `bothTake` or `bothRefuse` test. The
  fuzz scripts of this audit are the draft of a permanent differential test.
- Batch 3, the RHI (OUT-D17, OUT-D18, OUT-S5, OUT-RHI-1): one session. Each row starts with a
  conformance case.
- Batch 4, the small tools (OUT-D10, OUT-D12 to OUT-D16, OUT-D24, OUT-D26, OUT-D4, OUT-D6,
  OUT-D7): one or two sessions, by directory.
- Batch 5, the parity test of OUT-X4, then the cleanups (sections 4.2 and 4.3): one or two
  sessions. The parity test comes before any cleanup of `src/runtime/host/`.
- For the owner: OUT-S2, OUT-S3, OUT-S9, OUT-S11, OUT-LS-5, and the shared pipeline of OUT-X4.
- Expected cost, from the record in `CLAUDE.md` (Sessions and the usage budget): a session of one
  task cost 0.4 to 13 US dollars. Five to seven sessions of that kind, at most three at a time.
