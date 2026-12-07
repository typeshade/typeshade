# Audit of the outer directories of `src/`: duplication, re-implementation and repeated defect patterns

Status: in progress. This file is a report. It changes no code and no test.

- Date: 2026-12-07.
- Audited commit: `b65e6a27d911267c0d6793707554523097d9dcb8` (`origin/main`).
- Scope: `src/language-service/`, `src/runtime/`, `src/rhi/`, `src/testing/`, `src/algorithms/`,
  `src/cli/`, `src/debug/` and `src/random/`. `src/core/` and `src/compiler/` are the subjects of
  two other audits and are read here only to name an existing owner.

## 1. Verdict

To be written.

## 2. Size

To be written.

## 3. Ledger

To be written.

## 4. Findings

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
  `destroyTexture`. The doc comment of `Runtime.destroy` says "Release what the runtime made".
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
- Pins: `diagnostics-operator-filters.test.ts`, `diagnostics-one-mistake.test.ts:188-236`,
  `diagnostics-class-literal.test.ts`. No test pins a row of the table.
- Public export touched: no. Effort: M (the test matrix with `bothTake` is the work). Route: a bug
  fix that needs no proposal (`Change: none, Rule 12.7`).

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
- Pins: `scripts/bundle-budget.json` (`typeshade/compute` holds `compute/runner/webgpu.ts`).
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
- Suspected, not reproduced (needs WebGPU): `src/runtime/runtime.ts:483` pushes an error scope
  when a frame is made, and only `submit()` pops it (`:540`). A frame that is not submitted leaves
  the scope; two open frames pop in the wrong order.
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
  6. `typeshadeCompilerOptions` of `src/language-service/host.ts:52-65` and `shaderOptions` of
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
