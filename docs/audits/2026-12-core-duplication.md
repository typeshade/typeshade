# Audit of `src/core/` for duplication, 2026-12

Status: complete, one pass. This file is a report. It changes no code and no test.

- Audited commit: `c0f2e472a520184cf99aa97c43905418fc69ed73` (`main`).
- Scope: `src/core/`, one pass.
- The owner's question (2026-12-07): which code has nearly the same form in more than one place,
  which code builds again a thing that already exists, and which defect patterns repeat.

## 1. Verdict

- The shape of `src/core/` is sound. The one IR, the one emit walk and the `Backend` contract
  hold: the audit found no logic that the WGSL backend and the GLSL backend each write in full.
- The duplication is small and it has one cause. The findings name about 2,000 lines that a
  cleanup removes, of 104,789 (about 2%; a sum of the estimates in section 4). Most of them exist
  because `src/core/ir/visit.ts` lacks two walkers (PO-3) and because no file owns the generated
  names (PO-6, PO-7) or the small predicates (PK-1, PO-9, IB-4).
- The defects matter more than the lines. The audit found 9 defects; the orchestrator reproduced
  8 of them, and 1 is latent. Each one is a copy that went a different way from its sibling:
  - D-1 gives invalid WGSL with no diagnostic, from a `"use typeshade"` source.
  - D-2 refuses a valid program.
  - D-3 and D-4 make `compileModule(m).dispatch` differ from `fns` and from the JS twin.
  - D-5 to D-9 are in passes and at the level of the IR.
- Question C gave the best return. Three shapes of defects that were fixed in the last weeks
  have other sites with the same defect: a generated name with no test against authored names
  (4 sites), a compound assignment handled as a plain one (2 sites), a qualifier lost on a copied
  declaration (2 sites).
- The parallel shapes across the backends and the CPU walks are the design. Section 3 lists 4 of
  them as "Deliberate — do not fix", each with its source.

Counts, of 43 ledger rows:

| By question (first letter of the row) | Rows |
| ------------------------------------- | ---: |
| A, near-duplicate                     |   25 |
| B, re-implementation                  |   12 |
| C, repeated defect pattern            |    6 |

| By classification                | Rows |
| -------------------------------- | ---: |
| Defect                           |    9 |
| Safe under the frozen test suite |   18 |
| Measured waste                   |    8 |
| Blocked by pins                  |    3 |
| Deliberate — do not fix          |    4 |
| Rejected                         |    1 |

## 2. Size

The counts are of `*.ts` files at the audited commit. A test file is a file with `.test.` or
`.spec.` in its name. The command is a walk of `src/core/` that counts the files and their lines
for each first-level directory.

| Directory           | Files, non-test | Lines, non-test | Files, test | Lines, test |
| ------------------- | --------------: | --------------: | ----------: | ----------: |
| `passes/`           |             221 |          32,939 |         125 |      31,384 |
| (root files)        |              90 |          24,971 |         113 |      26,465 |
| `coverage/`         |              83 |          14,016 |           0 |           0 |
| `ir/`               |              33 |           7,426 |          52 |       5,352 |
| `testing/`          |              42 |           6,940 |          12 |       2,468 |
| `backends/`         |              31 |           4,975 |          55 |       7,667 |
| `libm/`             |               7 |           3,194 |           5 |       3,106 |
| `debug/`            |               9 |           1,865 |          15 |       2,914 |
| `fp64/`             |               4 |           1,320 |           8 |       2,089 |
| `builtins/`         |               5 |           1,233 |           0 |           0 |
| `gl-compute/`       |              19 |             996 |           0 |           0 |
| `cpu-runtime/`      |              11 |             972 |           0 |           0 |
| `diagnostics/`      |               4 |             717 |           5 |         378 |
| `reflect/`          |               4 |             709 |           0 |           0 |
| `compute/`          |               7 |             696 |           8 |       1,250 |
| `host-kernel-made/` |               6 |             488 |           0 |           0 |
| `host-compute/`     |               5 |             393 |           0 |           0 |
| `host-entry/`       |               5 |             388 |           1 |         150 |
| `host-kernel/`      |               1 |             193 |           0 |           0 |
| `manifest/`         |               2 |             121 |           0 |           0 |
| `resident/`         |               2 |             116 |           1 |         154 |
| `cpu-codegen/`      |               2 |              88 |           1 |          35 |
| `spec-conformance/` |               1 |              24 |           8 |       4,217 |
| `oracle/`           |               1 |               9 |           0 |           0 |
| Total               |             595 |         104,789 |         409 |      87,629 |

The audit read the non-test files. It read a test file only to find a pin.

## 3. Ledger

Effort: S is under 1 hour, M is half a day, L is more. Route: "Bug fix" is a bug fix that needs no
proposal; "Internal cleanup" is the internal cleanup of `CLAUDE.md`, Merging. No finding needs a
change proposal: none changes a rule, a public export, a surface section, a diagnostic code or an
example. A defect comes before a cleanup.

| ID      | Question | Finding                                                                                  | Classification                                  | Effort | Route            | Status                  |
| ------- | -------- | ---------------------------------------------------------------------------------------- | ----------------------------------------------- | ------ | ---------------- | ----------------------- |
| D-1     | C        | `if-convert` temporary `_ifc<n>` hides a module variable: invalid WGSL, no diagnostic    | Defect                                          | S      | Bug fix          | Proposed                |
| D-2     | C        | `select-composite` slot `_sel<n>` collides with an authored local: valid program refused | Defect                                          | S      | Bug fix          | Proposed                |
| D-3     | A, C     | `compileModule(m).dispatch` shares a private initializer between invocations             | Defect                                          | S      | Bug fix          | Proposed                |
| D-4     | A        | `compileModule(m).dispatch` refuses a bound CPU texture                                  | Defect                                          | S      | Bug fix          | Proposed                |
| D-5     | C        | Forward-mode `grad` drops `inout` of a copied parameter                                  | Defect                                          | S      | Bug fix          | Proposed                |
| D-6     | C        | `lowerComputeToFragment` does not read a compound output write                           | Defect                                          | S      | Bug fix          | Proposed                |
| D-7     | C        | `match-lower`: compound `for` update passes the guard; slot `_mr_<n>` untested           | Defect (IR builder level)                       | S      | Bug fix          | Proposed                |
| D-8     | A, C     | Two of three rename helpers drop `span`                                                  | Defect                                          | S      | Bug fix          | Proposed                |
| D-9     | A, B     | `bodyHasRaw` has two definitions with two meanings                                       | Defect (latent)                                 | S      | Internal cleanup | Proposed                |
| PO-3    | A, B     | `ir/visit.ts` lacks two walkers; 60 sites write them by hand                             | Safe under the frozen test suite (part blocked) | L      | Internal cleanup | Proposed                |
| PO-2    | B        | The lint engine copies the walkers of `ir/visit.ts`                                      | Safe under the frozen test suite                | S      | Internal cleanup | Proposed                |
| PO-4    | B        | `mapExpr` writes `mapChildren` again                                                     | Safe under the frozen test suite                | S      | Internal cleanup | Proposed                |
| PO-6    | A, B     | A fresh-name generator in 9 passes                                                       | Blocked by pins                                 | M      | Internal cleanup | Proposed                |
| PO-7    | C        | The set of declared module names built 12 times with different members                   | Measured waste                                  | M      | Internal cleanup | Proposed                |
| PO-8    | A        | Equal functions in sibling passes                                                        | Safe under the frozen test suite                | S      | Internal cleanup | Proposed                |
| PO-9    | B        | The lane type computed inline in 8 places                                                | Safe under the frozen test suite                | S      | Internal cleanup | Proposed                |
| PK-1    | B        | The root name of a place: 13 definitions                                                 | Safe under the frozen test suite                | M      | Internal cleanup | Proposed                |
| PK-3    | B        | `mapStmt` of `kernel-lower-ir/walk.ts` builds `mapStmtExpr` again                        | Blocked by pins                                 | S      | Internal cleanup | Proposed                |
| PK-4    | A        | `entryRewrite` written again inline                                                      | Safe under the frozen test suite                | S      | Internal cleanup | Proposed                |
| PK-5    | A, B     | `fuse-entry.ts` writes `laneScaffold` again                                              | Safe under the frozen test suite                | S      | Internal cleanup | Proposed                |
| PK-6    | A        | `KernelLoop` and `KernelLoopPlan` declare the same fields                                | Measured waste                                  | S      | Internal cleanup | Proposed                |
| PK-8    | B        | Each pass writes its own `Expr` node helpers                                             | Measured waste                                  | S to M | Internal cleanup | Proposed                |
| PK-9    | A        | Two branches of one function handled by copied blocks (2 files)                          | Safe under the frozen test suite                | S      | Internal cleanup | Proposed                |
| PK-10   | B        | A test model repeats the stride formula                                                  | Rejected                                        | -      | -                | Rejected                |
| IB-4    | A        | The test for a lowered fp64 struct name written 8 times                                  | Safe under the frozen test suite                | S      | Internal cleanup | Proposed                |
| IB-5    | A        | Two WGSL backend files hold the same two helpers                                         | Safe under the frozen test suite                | S      | Internal cleanup | Proposed                |
| IB-6    | A        | `glslLit` is `lit` of the WGSL backend                                                   | Measured waste                                  | S      | Internal cleanup | Proposed                |
| IB-7    | A        | `typeKey` and `wgslType` share the texture block                                         | Safe under the frozen test suite                | S      | Internal cleanup | Proposed                |
| IB-8    | B        | The storage layout of a host value computed apart from `typeLayout`                      | Blocked by pins                                 | M      | Internal cleanup | Proposed                |
| IB-9    | A        | `sot.ts` builds the same field proxy twice                                               | Safe under the frozen test suite                | M      | Internal cleanup | Proposed                |
| IB-12   | A        | Overload ladders of `ir/node.ts`; rows of `intrinsics.ts` and `coredef.ts`               | Deliberate — do not fix                         | -      | -                | Deliberate — do not fix |
| CPU-3   | A        | `oracle.ts` and `debug/interp.ts` walk the IR twice                                      | Deliberate — do not fix (pure pieces: Proposed) | M      | Internal cleanup | Proposed                |
| CPU-4   | A        | The loop over workgroups and invocations written three times                             | Measured waste                                  | M      | Internal cleanup | Proposed                |
| CPU-5   | B        | Small helpers of the CPU tier that exist elsewhere                                       | Safe under the frozen test suite                | S      | Internal cleanup | Proposed                |
| CPU-8   | A        | The lane helpers of the df64 library written three times                                 | Measured waste                                  | M      | Internal cleanup | Proposed                |
| CPU-9   | A        | `emitScalarBin` states `scalarBin` again                                                 | Deliberate — do not fix                         | -      | -                | Deliberate — do not fix |
| HOST-1  | A        | The list of owners of a call built at each call site                                     | Safe under the frozen test suite                | S      | Internal cleanup | Proposed                |
| HOST-2  | A        | `onDevice` builds its values 3 times                                                     | Safe under the frozen test suite                | S      | Internal cleanup | Proposed                |
| HOST-3  | A, B     | The choice of a tier written for each kind of call                                       | Safe under the frozen test suite                | S      | Internal cleanup | Proposed                |
| HOST-4  | B        | A WebGL2 program compiled by 4 implementations; one cache key lacks the context          | Measured waste (one latent defect)              | M      | Internal cleanup | Proposed                |
| HOST-5  | A        | The read of a written binding has 3 copies                                               | Safe under the frozen test suite                | S      | Internal cleanup | Proposed                |
| HOST-7  | B        | `GPUBufferUsage` flags as numbers in 4 files                                             | Measured waste                                  | S      | Internal cleanup | Proposed                |
| HOST-10 | B        | An entry call exists in `src/core/` and in `src/runtime/host/`                           | Deliberate — do not fix (parity test: Proposed) | -      | -                | Proposed                |

PK-10 is rejected because a model that tests a thing must not import that thing.

## 4. Findings

Conventions:

- Each path is at the audited commit. A command runs from `src/core/` unless it names `src`.
- "The sub-agent's run" marks a count that a sub-agent measured and the orchestrator did not run
  again. Every other count, and every reproduction, the orchestrator ran on 2026-12-07 with
  Bun on the audited commit.
- The reproductions are one-off scripts outside the repository. They import the modules of
  `src/` directly and add no file.
- The clone scan is a local script that the orchestrator wrote: a window of tokens with the
  identifiers made equal (100 tokens, 1,703 pairs) or kept (70 tokens, 96 pairs), over the
  non-test files of `src/core/` without `coverage/`. It gives signal, not verdicts.

### D-1. `if-convert` names its temporary `_ifc<n>` against too few names: invalid WGSL with no diagnostic

- Question: C. Classification: defect, reproduced by the orchestrator on 2026-12-07 at the
  audited commit, from a `"use typeshade"` source.
- Fixed instance of the shape: `8a0b603` "Keep a lifted module variable apart from an entry
  parameter of its name".
- Site: `src/core/passes/opt/if-convert.ts:34-47` (`namer`). Its set of taken names lacks
  `m.vars`, `m.structs`, `m.overrides` and `m.externs`. The siblings
  `src/core/passes/storage-load-reuse.ts:40-47` and `src/core/passes/specialize-calls.ts:100-108`
  hold them.
- Reproduction:

  ```ts
  "use typeshade";
  let _ifc0: f32 = 5.;
  @fragment export function fs(p: builtin<"position">): vec4 {
    let a: f32 = 0.;
    let b: f32 = 0.;
    if (sin(p.x) > cos(p.y) * 0.3) { a = p.x; b = p.y; } else { a = p.y; b = p.x; }
    _ifc0 = _ifc0 + 1.; return vec4(a, b, _ifc0, 1.);
  }
  ```

  `compile()` gives no diagnostic, and this WGSL:

  ```wgsl
  var<private> _ifc0: f32 = 5.0;
  fn fs(@builtin(position) p: vec4<f32>) -> @location(0) vec4<f32> {
    let _ifc0 = (sin(p.x) > (cos(p.y) * 0.3));
    let a = select(p.y, p.x, _ifc0);
    let b = select(p.x, p.y, _ifc0);
    _ifc0 = (_ifc0 + 1.0);
    return vec4<f32>(a, b, _ifc0, 1.0);
  }
  ```

  The `let` of type `bool` hides the module variable, and the next line assigns to that `let`.
  The same source with the variable named `q` gives correct WGSL. The audit did not run Tint on
  the text.

- Rule: Rule 3.2 of `docs/language-design.md` asks that a generated name avoids the authored
  names.
- Which half the tests read: the tests of `if-convert` do not declare a module variable with the
  name of the temporary.
- Canonical owner: the one set of declared names that PO-7 proposes.
- Pins: `src/core/passes/opt/if-convert.test.ts`; goldens hold `_ifc0` where no collision exists,
  and they do not change.
- Effort: under 1 hour, with a test that reads both halves.
- Route: a bug fix that needs no proposal.

### D-2. `select-composite` names its slot `_sel<n>` with no test against the authored names: a valid program is refused

- Question: C. Classification: defect, reproduced by the orchestrator on 2026-12-07.
- Fixed instance of the shape: `8a0b603`.
- Site: `src/core/passes/select-composite.ts:239`. The context of the pass holds the names of the
  functions only.
- Reproduction:

  ```ts
  "use typeshade";
  class Ray { o: vec3; d: vec3; constructor(o: vec3) { this.o = o; } }
  @fragment export function fs(p: builtin<"position">): vec4 {
    const r1 = new Ray(vec3(1., 0., 0.));
    const r2 = new Ray(vec3(0., 1., 0.));
    const _sel0 = vec3(0.25, 0.5, 0.75);
    const r = p.x > 0.5 ? r1 : r2;
    return vec4(r.o + _sel0, 1.);
  }
  ```

  `compile()` gives `TS8015 Backend emit failed: typeshade [SD0112]: a local name is declared
twice in one function — fn 'fs' declares '_sel0' more than once`, with the hint "rename one of
  the two bindings". The author wrote the name once. The same source with `q` compiles.

- Canonical owner, pins, effort and route: as D-1 (`src/core/passes/select-composite.test.ts`).

### D-3. `compileModule(m).dispatch` shares the initializer of a private variable between invocations

- Question: A and C. Classification: defect, reproduced by the orchestrator on 2026-12-07 at the
  audited commit.
- Sites: `src/core/debug/interp.ts:642-647` (`makeCtx`), `src/core/debug/dispatch.ts:272-281`
  (`privatesOf`), `src/core/debug/phased.ts:105-114` (`privatesOf`). The correct copy is
  `src/core/oracle.ts:822-828` (`initPrivates`): it passes the value through `bindValue`, which
  copies an aggregate.
- Reproduction. The source:

  ```ts
  "use typeshade";
  const C = vec2(1., 2.);
  let p: vec2 = C;
  declare const out: storage<array<f32>, "read_write">;
  @compute([4, 1, 1]) export function k(gid: builtin<"global_invocation_id">): void {
    out[gid.x] = p.x;
    p.x = p.x + 10.;
  }
  ```

  A one-off script (`bun run`, not in the repository) calls `compile(src)`, then for each of
  `compileModule` (`src/core/oracle.ts`) and `compileModuleJs` (`src/core/cpu-codegen.ts`) binds
  `out`, calls `dispatch('k', 1)`, binds a new `out` and calls `fns.k([g, 0, 0])` for `g` 0 to 3.
  The output:

  ```text
  oracle dispatch [ 1, 11, 21, 31 ] fns [ 1, 1, 1, 1 ]
  js dispatch [ 1, 1, 1, 1 ] fns [ 1, 1, 1, 1 ]
  ```

  A private variable belongs to one invocation, so each invocation must read `1`. The `dispatch`
  of the oracle runs on `src/core/debug/interp.ts` (`src/core/oracle.ts:862`), where the
  initializer is the array of the constant itself. Each invocation writes that array.

- Evidence of the copies: `diff <(sed -n 267,282p debug/dispatch.ts) <(sed -n 100,115p debug/phased.ts) | grep -c '^[<>]'`
  gives 4 (names only). The three sites have the same omission.
- Which half the tests read: `src/compiler/ts/module-vars.test.ts` reads `fns`, not `dispatch`.
  `src/core/debug/step-differential.test.ts` compares the two walks on 16 seeds of random IR, and
  that IR has no private aggregate that an entry writes.
- Behaviour that must survive: a scalar initializer; the order of the invocations.
- Canonical owner: one function that builds the table of private values, with `bindValue`.
  `bindValue` itself has two definitions (`src/core/oracle.ts:527`, `src/core/debug/interp.ts:446`);
  its owner is `src/core/cpu-runtime/values.ts`, next to `cloneValue`.
- Pins: `src/core/debug/step-differential.test.ts`, `src/core/debug/phased.test.ts`; 11 test files
  name `dispatchCompute`, `runPlan` or `dispatchEach`. `scripts/file-size-baseline.json` lists
  `interp.ts` (658) and `oracle.ts` (864).
- Effort: under 1 hour for the fix and its test.
- Route: a bug fix that needs no proposal (`CLAUDE.md`, Merging). The fix adds the test for the
  half that was not read (`CLAUDE.md`, A test reads both halves).

### D-4. `compileModule(m).dispatch` refuses a bound CPU texture that `fns` and the JS twin take

- Question: A. Classification: defect, reproduced by the orchestrator on 2026-12-07 at the
  audited commit.
- Sites: `src/core/oracle.ts:283-293` and `src/core/cpu-codegen-runtime.ts:203` call
  `cpuTextureCall`. The call case of `src/core/debug/interp.ts` does not: it goes to the error of
  the GPU stubs.
- Reproduction. The source:

  ```ts
  "use typeshade";
  declare const acc: texture_storage_2d<"r32float", "read_write">;
  declare const out: storage<array<f32>, "read_write">;
  @compute([2]) export function cs(g: builtin<"global_invocation_id">): void {
    const p = vec2i(i32(g.x), 0);
    textureStore(acc, p, vec4(textureLoad(acc, p).x + 1.));
    out[g.x] = textureLoad(acc, p).x;
  }
  ```

  With `new CpuTexture(2, 1, 'r32float')` bound to `acc`, the output of the one-off script is:

  ```text
  oracle dispatch THROWS typeshade/debug: 'textureLoad' is GPU-only and not computable here; …
  oracle fns [ 1, 0 ]
  js dispatch [ 1, 1 ]
  js fns [ 1, 0 ]
  ```

- Documents that the behaviour contradicts: `docs/debugging.md:201` says of the stepping walk
  "Fidelity: identical to the oracle's, because it is the oracle". `docs/debugging.md:126-127`
  says that a bound CPU texture is read and written.
- Behaviour that must survive: the error text for a call that is GPU-only with no CPU texture
  (`src/core/debug/stub-marking.test.ts` pins it).
- Canonical owner: one helper "CPU texture, or GPU stub" next to `src/core/cpu-texture.ts`, which
  the three walks call.
- Pins: `src/core/cpu-texture.test.ts`, `src/core/debug/stub-marking.test.ts`,
  `src/core/debug/stub-marking-f64.test.ts`.
- Effort: under 1 hour. The fix adds about 6 lines and a test of `dispatch`.
- Route: a bug fix that needs no proposal. `docs/debugging.md` section 6 says that the debugger
  takes no texture value yet; the fix states whether that sentence still holds.

### D-5. Forward-mode `grad` drops `mode: 'inout'` of the parameters that it copies

- Question: C. Classification: defect, reproduced by the orchestrator on 2026-12-07.
- Fixed instance of the shape: `20dddcb` "Fix: a GLSL prototype keeps the inout qualifier of its
  definition" (a qualifier is lost when a declaration is written a second time).
- Sites: `src/core/passes/grad.ts:153`; `src/core/passes/grad/tangent-transform.ts:51` has the
  same copy `({ name, type })` (read, not run).
- Reproduction: `compile()` of

  ```ts
  "use typeshade"
  class P { a: f32; constructor(a: f32) { this.a = a; } }
  export function f(p: P, k: f32): f32 {
    p.a = p.a + 1.
    return p.a * k
  }
  ```

  gives a module where `f` has `p: inout`. `grad(module, 'f', 'k')` returns a function whose
  parameters are `p: undefined, k: undefined`. The derivative does not write the caller's object
  (OD-5: a function that writes its parameter changes the caller's object).
  `gradReverse` refuses the same function with `SD0118`; the forward mode says nothing.

- Canonical owner: one helper that copies a parameter with its qualifiers. The copy
  `({ name, type })` is also at `src/core/passes/grad-reverse.ts:154` and `:217`.
- Pins: `src/core/passes/grad.test.ts`, `src/core/passes/grad.invariants.test.ts`.
- Effort: under 1 hour for the qualifier. Whether the forward mode must refuse the function as
  the reverse mode does is a choice of meaning: OD-13 answers it (one meaning: read; none:
  refuse with the reason).
- Route: a bug fix that needs no proposal.

### D-6. `lowerComputeToFragment` reads a plain assignment as the output write, and not a compound one

- Question: C. Classification: defect, reproduced at the IR by the orchestrator on 2026-12-07.
- Fixed instance of the shape: `9d9f9dc` "Lower a compound assignment to the loop element on the
  WebGL2 tier" (`assignOp` handled in the path of `assign` only).
- Site: `src/core/backends/glsl/compute-lowering.ts:106-119` and the count at `:124`.
- Reproduction (a one-off script on an IR module with one `@compute` function `k` and a storage
  binding `out`):
  - The body `out[gid.x] += 1`: the refusal says "expected exactly ONE output write to 'out',
    found 0". The count is wrong.
  - The body `out[gid.x] = 1; out[gid.x] += 1`: no error. The result has the bindings
    `["u_count"]` and a body that still holds `assignOp` to `out`. The module names a binding
    that it no longer declares.
- Reach: the path of a `@compute` entry that is not `portable` (the option `emulateCompute`) and
  the export `lowerComputeToFragment`. A `portable` kernel is guarded:
  `src/core/passes/portable-kernel.ts:116` reads the two forms.
- Count for the shape: of 17 readers of `assign` that the sub-agent read, 2 have the defect
  (D-6, D-7), 9 are guarded, 6 do not apply. 4 files were not read:
  `src/core/passes/opt/struct-ctor.ts`, `src/core/passes/opt/sink-aggregate-init.ts`,
  `src/core/passes/console-buffer.ts`, `src/core/passes/kernel-lower/reductions.ts`.
- Pins: the tests of `src/core/backends/glsl/`.
- Effort: under 1 hour.
- Route: a bug fix that needs no proposal.

### D-7. `match-lower`: a compound update passes the guard of the `for` header, and the slot `_mr_<n>` takes no test against other names

- Question: C. Classification: defect at the level of the IR builder (`matchExpr` of
  `src/core/ir/node.ts` is not part of the `"use typeshade"` surface). Reproduced at the IR by the
  orchestrator on 2026-12-07.
- Fixed instances of the shapes: `9d9f9dc` and `8a0b603`.
- Site 1: `src/core/passes/match-lower.ts:250` tests `s.update.s === 'assign'`. With the update
  `i += matchExpr(…)`, `lowerModule` passes, and `emitModule` then throws "matchExpr Expr leaked
  into emitExpr — lowerModule should have hoisted it". With a plain `assign`, `lowerModule`
  refuses with the intended text.
- Site 2: `src/core/passes/match-lower.ts:116`. With a module variable `_mr_0`, the emitted
  function declares `var _mr_0: i32;` and returns `(_mr_0 + _mr_0)`: the read of the module
  variable reads the slot.
- Site 3, not reproduced: `src/core/passes/opt/auto-vars.ts:42` names `_av<n>` with no set of
  taken names.
- Count for the shape "a generated name with no test": 15 generators; 4 with the defect (D-1,
  D-2, and sites 2 and 3 here; site 3 unproven); 7 guarded (the orchestrator ran `_cse0` and
  `_licm0` as module variables: the passes chose other names); 4 not read (`_gv`, `_i`, `_sg*`,
  `_phv`).
- Effort: under 1 hour.
- Route: a bug fix that needs no proposal.

### D-8. Two of three rename helpers drop the `span` of a `let` or `var`

- Question: A and C. Classification: defect, reproduced at the IR by the orchestrator on
  2026-12-07 at the audited commit. The effect that an author or the debugger sees was not
  measured.
- Sites: `src/core/passes/inline-linear.ts:295-340` (`renameStmt`) and
  `src/core/passes/opt/unroll/copies.ts:9-60` (`renameLocals`) build a `let` or `var` again from
  named fields. `src/core/passes/inline-small-rename.ts:12-45` (`renameLocals`) spreads `...s` and
  keeps every field. `Stmt` gives `let` and `var` an optional `span`
  (`src/core/ir/nodes.ts:177-195`).
- Reproduction: a one-off script builds a module with a helper `h` whose body is
  `{ s: 'let', name: 't', expr: lit, span }` and a `return`, and a `main` that returns `h()`. It
  calls `inlineLinearFn(m, 'h', { n: 0 })`. The first statement of `main` is then
  `{"s":"let","name":"_inl0_t","expr":{…}}`: no `span`. The copy of `opt/unroll/copies.ts` was
  read, not run.
- Behaviour that must survive: the renamed locals and parameters; the name schemes `_inl<N>_`,
  `_i<N>_` and the suffix of the unroll.
- Canonical owner: the shape of `inline-small-rename.ts` (`mapStmtExpr` with a statement hook).
- Pins: `src/core/passes/inline-linear.test.ts` (in `scripts/file-size-baseline.json`),
  `src/core/passes/opt/unroll.test.ts`. A golden that pins the missing `span` changes.
- Effort: under 1 hour. Lines removed: about 70.
- Route: a bug fix that needs no proposal; first measure what reads the `span` (a diagnostic, the
  debugger's line table).

### D-9. `bodyHasRaw` has two definitions with two meanings; 5 more functions repeat its recursion

- Question: A and B. Classification: defect (latent): one name, two owners, two results. The
  orchestrator ran a one-off script on a `for` whose `init` and `update` are `raw`: the copy of
  `dce.ts` gives `true`, the copy of `statements.ts` gives `false`.
- Sites: `src/core/passes/opt/dce.ts:188-203` and
  `src/core/passes/opt/expr-utils/statements.ts:24-39` (both export `bodyHasRaw`). The same
  recursion over `if`, `for` and `switch` with another leaf test:
  `src/core/passes/lint/rules/uses-declared.ts:33` (`hasRaw`),
  `src/core/passes/portable-kernel.ts:94` (`bodyHasCallStmt`),
  `src/core/backends/glsl-legalize.ts:88` (`bodyHasDiscard`),
  `src/core/passes/opt/unroll/body.ts:5`,
  `src/core/passes/kernel-lower/loop-eligibility.ts:82` (`hasOwnContinue`).
- Evidence:
  `diff <(sed -n 188,203p passes/opt/dce.ts) <(sed -n 24,39p passes/opt/expr-utils/statements.ts)`
  prints one changed line: `bodyHasRaw([s.init, s.update, ...s.body])` in `dce.ts` against
  `bodyHasRaw(s.body)` in `statements.ts`.
  `grep -rn "bodyHasRaw" --include=*.ts src | grep -v test | grep import` gives 35 importers:
  14 import the copy of `dce.ts`, 21 import the copy of `expr-utils`.
- Behaviour difference: a `raw` statement in the `init` or the `update` of a `for` is seen by the
  copy of `dce.ts` only. The audit found no producer of such a `for` today, so there is no
  reproduction. A pass that skips a body with `raw` text gives another answer with each copy.
- Behaviour that must survive: the wider meaning (the copy of `dce.ts`), unless a test shows that
  a caller needs the narrow one.
- Canonical owner: one `bodyHasRaw`. For the family, one `someStmt(body, predicate)` in
  `src/core/ir/visit.ts`, which has `eachStmtExpr` only.
- Pins: `src/core/passes/opt/expr-utils/statements.test.ts`,
  `src/core/passes/opt/pass-skeleton-differential.test.ts`; 3 test files name `bodyHasRaw`.
- Cleanup: safe under the frozen test suite for the two copies, after a test pins the `for`
  header. The family is blocked until each caller's choice for the `for` header is written
  down.
- Effort: under 1 hour for the two copies; half a day for the family. Lines removed: 16, then
  about 80.
- Route: internal cleanup (the test first, in a commit of its own).

### Shapes that the search found guarded

- A bound tested at one site and not at its sibling (fixes `7fbde87`, `c9e02e8`): 6 sites of the
  WebGL2 write log, 6 guarded. Not tested: the word count of a storage texture against `wordsIn`.
- The spelling of a GLSL prototype against its definition (fix `20dddcb`): 4 sites, 4 guarded
  (each uses `paramDecl`).
- A pass adds a builtin call after the rename of the parameters: 4 sites, 3 guarded (parameters
  named `max` and `mix` become `max_` and `mix_` on the two targets; run), 1 not run (`floor`).

### PO-3. `ir/visit.ts` lacks two walkers, and 60 sites write them by hand

- Question: A and B (the owner is missing).
- Missing walker 1, "each nested statement":
  - `grep -rn "eachStmtExpr(\w*, () => {}, " src --include=*.ts | grep -v test | wc -l` gives 21.
  - The collector of the declared local names exists in 15 forms:
    `passes/grad/tangent-types.ts:11`, `passes/mangle.ts:106`, `semantic-diff.ts:125`,
    `passes/opt/expr-utils/statements.ts:53` (`collectLocals`), `passes/inline-linear.ts:273`,
    `passes/kernel-stores.ts:86`, `passes/derivative-rewrite/slice.ts:171`,
    `passes/kernel-lower-ir/names.ts:4`, `passes/variable-names.ts:60`,
    `passes/local-places.ts:109`, `passes/opt/guard-producers/names.ts:10`,
    `passes/lint/rules/uses-declared.ts:7`, `passes/lint/rules/no-shadowed-local.ts:6` (all under
    `src/core/`), `src/compiler/ts/large-zero/names.ts:4`,
    `src/compiler/ts/lower/made-array/length.ts:14`.
  - `eachBodyExpr` has two equal definitions: `passes/local-places.ts:84`,
    `passes/opt/sroa/blocks.ts:4`.
- Missing walker 2, "rebuild the nested blocks of a statement":
  - `grep -rnE "defaultBody: (s|st|cur|stmt)\.defaultBody (\?|&&)" src --include=*.ts | grep -v '\.test\.' | wc -l`
    gives 24, in 23 files (`match-lower`, `select-composite`, `opt/var-to-let` twice,
    `opt/sink-aggregate-init`, `opt/struct-ctor`, `connect-local-calls`, `storage-load-reuse`,
    `compose`, `opt/unroll`, `opt/unroll/copies`, `opt/auto-vars`, `opt/cse`, `opt/gvn/block`,
    `opt/dce`, `opt/dead-branch`, `opt/guard-producers`, `opt/loop-load-reuse`, `inline-linear`,
    `inline-small`, `local-places`, `specialize-calls`, `lint/engine`, `backends/glsl-legalize`,
    `backends/wgsl-return-into`).
  - `backends/wgsl-return-into.ts:68-87` (`eachBlock`) and `passes/local-places.ts:356-375`
    (`blockStmt`) are equal: with the indentation removed, the diff of the two ranges gives 4
    lines.
- Differences between the sites: whether the `init` and `update` of a `for` are visited
  (`opt/sroa/blocks.ts:9` skips them); whether an absent `elseBody` stays an absent key;
  `lint/engine.ts:339` drops other fields of an arm; `storage-load-reuse` wraps the `for`.
- Behaviour that must survive: the identity of a subtree that did not change; the `elseBody` key
  where a test is strict; each caller's choice for the `for` header.
- Canonical owner: `eachStmt(body, visit)` and `mapStmtBlocks(s, block)` in
  `src/core/ir/visit.ts`. `src/core/ir/AGENTS.md` names `visit.ts` as the owner of the tree
  walks. `src/core/passes/opt/pass-skeleton-differential.test.ts` shows that an earlier cleanup
  (S14) merged three pass skeletons; these sites are what it did not reach.
- Pins: `src/core/ir/visit.test.ts`; 3 test files name `collectLocals`; the tests of each pass.
- Classification: safe under the frozen test suite for the collectors and the equal pair. The
  block rebuilders are blocked until the `elseBody` key and the `for` header are decided once.
- Effort: more than half a day (one session). Lines removed: about 500 (estimate).
- Route: internal cleanup, in steps: the two walkers with their tests first, then the callers by
  directory.

### PO-2. The lint engine holds copies of the walkers of `ir/visit.ts`

- Question: B.
- Sites: `src/core/passes/lint/engine.ts:124-203` (`walkExpr`, `walkStmt`) and
  `src/core/passes/lint/rules/no-dead-binding.ts:5-86` (`eachExpr`, `eachStmt`). Owner:
  `src/core/ir/visit.ts:43-79` (`eachExpr`) and `:123-165` (`eachStmtExpr`).
- Evidence: the clone scan pairs `lint/engine.ts:124-203` with `no-dead-binding.ts:5-86` at 544
  tokens, and `ir/visit.ts:43-79` with each of them at 216 tokens.
- Behaviour that must survive: the order in which a rule sees the nodes (the statement, then its
  slots in source order).
- Pins: `src/core/passes/lint/engine.test.ts`, `src/core/passes/lint/rules.test.ts`,
  `no-dead-binding.test.ts`. The functions are private to their files.
- Classification: safe under the frozen test suite.
- Effort: under 1 hour. Lines removed: about 150.
- Route: internal cleanup.

### PO-4. `mapExpr` of `opt/ir-transform.ts` writes `mapChildren` again

- Question: B.
- Sites: `src/core/passes/opt/ir-transform.ts:15-72`. Owner: `mapChildren` of
  `src/core/ir/visit.ts:82-120`.
- Evidence: `mapExpr(e, f)` equals `f(mapChildren(e, (c) => mapExpr(c, f)))`, case by case (read,
  not run). 32 non-test files import `mapExpr`.
- Behaviour that must survive: the bottom-up order; `f` runs on the rebuilt node; a leaf returns
  the same object.
- Pins: `src/core/passes/inline-linear.test.ts`, `src/core/passes/opt/dce.test.ts`.
- Classification: safe under the frozen test suite. A new kind of `Expr` must reach two switches
  today.
- Effort: under 1 hour. Lines removed: about 50.
- Route: internal cleanup.

### PO-6. A fresh-name generator is written in 9 passes

- Question: A and B.
- Sites: `passes/restructure-calls.ts:54`, `passes/specialize-calls.ts:122`,
  `passes/storage-load-reuse.ts:60`, `passes/local-places.ts:246`, `passes/kernel-stores.ts:196`,
  `passes/opt/if-convert.ts:34`, `passes/opt/promote-vars.ts:39`, `passes/recursion.ts:46`,
  `passes/kernel-lower/collections.ts:61` (all under `src/core/`).
- Evidence: `grep -rn "const fresh = \|function fresh" src/core --include=*.ts | grep -v test | wc -l`
  gives 14 (the sub-agent's run).
  `diff <(sed -n 42,53p passes/restructure-calls.ts) <(sed -n 108,119p passes/specialize-calls.ts) | grep -c '^[<>]'`
  gives 4.
- Behaviour that must survive: each generated name, byte for byte (goldens).
- Canonical owner: none exists. `FreshNames` of `src/compiler/ts/large-zero/names.ts:20` and
  `freshSpelling` of `src/core/spelling-plan.ts` have other shapes.
- Classification: blocked by pins, unless each caller keeps its prefix and its counter.
- Effort: half a day. Lines removed: about 60.
- Route: internal cleanup.

### PO-7. The set of the names that a module declares is built 12 times with different members

- Question: C (the shape of fix `8a0b603`). It is the cause of D-1, D-2 and D-7.
- Sites: `passes/fp64-lower/guard.ts:112` (no struct names), `passes/error-record.ts:38` and
  `passes/console-buffer.ts:125` (no externs, no overrides), `passes/spell-names.ts:303` (all
  kinds), `passes/specialize-calls.ts:97`, `passes/restructure-calls.ts:32`,
  `passes/storage-load-reuse.ts:36`, `passes/kernel-lower-ir/names.ts:4` and
  `passes/variable-names.ts:70` (with field names), `passes/kernel-lower.ts:171` and `:187`,
  `passes/mangle.ts:195`, `passes/derivative-rewrite/slice.ts:171`,
  `passes/lint/rules/uses-declared.ts:43`, `backends/glsl/storage-emulation.ts:97`.
- Evidence: `grep -rnE "\.consts\.map\(\((\w+)\) => \1\.name\)" src --include=*.ts | grep -v test | wc -l`
  gives 16 (the sub-agent's run).
- Risk: a generated name is tested against a set that lacks a kind. `fp64-lower/guard.ts` does not
  test its guard name against the struct names. No failure was shown. No test compares the sets,
  and no document says that they differ by design.
- Behaviour that must survive: each caller's present answers, where a golden holds a name.
- Canonical owner: one `moduleDeclaredNames(m, kinds)` under `src/core/ir/`.
- Classification: measured waste; each missing kind is an untested gap.
- Effort: half a day. Lines removed: about 90.
- Route: internal cleanup. A set that gains a kind changes a spelling only on a collision.

### PO-8. Equal functions in sibling passes

- Question: A.
- Sites: `countCalls` in `src/core/passes/auto-inline.ts:70-79` and
  `src/core/passes/force-inline.ts:114-123`; `valueExprs` of `src/core/passes/opt/cse-local.ts:140-156`
  and `exprsRunOncePerBlockRun` of `src/core/passes/opt/gvn/positions.ts:4-20`; four counters of
  nodes (`auto-inline.ts:40`, `opt/unroll/body.ts:29`, `force-inline.ts:130`,
  `inline-small-cost.ts:15`).
- Evidence: the diff of the two `countCalls` prints nothing.
  `diff <(sed -n 140,156p passes/opt/cse-local.ts) <(sed -n 4,20p passes/opt/gvn/positions.ts) | grep -c '^[<>]'`
  gives 4 (the name and one comment).
- Behaviour that must survive: the cost thresholds of the inliners (`bodyCost` also counts
  statements).
- Pins: `src/core/passes/opt/cse-local.test.ts` imports `valueExprs`.
- Classification: safe under the frozen test suite.
- Effort: under 1 hour. Lines removed: about 60.
- Route: internal cleanup.

### PO-9. The lane type of a scalar or a vector is computed inline in 8 places

- Question: B.
- Sites: `src/core/passes/const-value.ts:44` (`elemOf`),
  `src/core/passes/opt/expr-utils/int-fold.ts:3` (`intElemOf`) and its copy
  `src/core/backends/glsl-int.ts:28-32`, `src/core/passes/opt/if-convert/pure.ts:28`,
  `src/core/ir/divergent-int.ts:19`, `src/core/passes/kernel-lower/loop-eligibility.ts:10`,
  `src/core/passes/kernel-lower-gl.ts:86`, `src/core/kernel-tree.ts:107`,
  `src/compiler/ts/abstract-const.ts:1320`.
- Evidence: `grep -rnE "\.kind === 'scalar' \? \w+\.scalar : \w+\.kind === 'vec' \? \w+\.elem" src --include=*.ts | grep -v test | wc -l`
  gives 8.
  `diff <(sed -n 28,32p backends/glsl-int.ts) <(sed -n 3,7p passes/opt/expr-utils/int-fold.ts) | grep -c '^[<>]'`
  gives 2 (the `export` word).
- Canonical owner: one predicate next to `isVec` in `src/core/ir/types/predicates.ts`.
- Classification: safe under the frozen test suite.
- Effort: under 1 hour. Lines removed: about 35.
- Route: internal cleanup.

### PK-1. The root name of a place has 13 definitions and 11 inline loops

- Question: B.
- Sites (each maps an `index`/`member`/`swizzle` chain to the name at its root):
  `src/core/debug/interp/stub-marks.ts:4`, `src/core/cpu-codegen.ts:572`,
  `src/core/passes/kernel-lower/loop-eligibility.ts:147`,
  `src/core/passes/parallel-loop/statement-walk.ts:5`, `src/core/passes/grad/tangent-types.ts:27`,
  `src/core/passes/local-places.ts:49`, `src/core/passes/phase-split.ts:101`,
  `src/core/passes/opt/guard-producers/names.ts:20`, `src/core/passes/derivative-rewrite/site.ts:51`,
  `src/core/backends/wgsl-return-into.ts:28`, `src/core/backends/glsl-global-places.ts:58`,
  `src/core/backends/wgsl-ptr.ts:70`, `src/core/passes/storage-load-reuse.ts:18`; the form that returns the node is
  `src/core/passes/kernel-lower-ir/walk.ts:77` (`placeRoot`). One more definition outside
  `src/core/`: `src/compiler/ts/lower/references.ts:203`.
- Evidence:
  `grep -rnE "^(export )?(function|const) (rootOf|rootName)\b" --include=*.ts src/core | grep -v "\.test\." | wc -l`
  gives 13 (one of them, `passes/opt/expr-utils/roots.ts:5`, is a different function: it does not
  walk). The sub-agent's grep for a hand-written `while` over `index`/`member` gave 11 more sites;
  the orchestrator did not re-run that count.
- Differences: the body style. One real difference:
  `passes/opt/guard-producers/names.ts:20` and `backends/glsl-global-places.ts:58` take `varref`
  only, not `param`. No test or document
  says that this is deliberate.
- Behaviour that must survive: the `varref`-only form of `guard-producers`; `placeRoot` returns
  the node.
- Canonical owner: one `placeRoot` and one `rootName` in `src/core/ir/visit.ts`.
- Pins: `src/core/passes/opt/gvn.test.ts` names `rootOf`;
  `src/core/passes/kernel-lower-ir-analysis.test.ts` names `placeRoot`.
- Classification: safe under the frozen test suite.
- Effort: half a day. Lines removed: about 90.
- Route: internal cleanup.

### PK-3. `mapStmt` of `kernel-lower-ir/walk.ts` builds `mapStmtExpr` again

- Question: B.
- Sites: `src/core/passes/kernel-lower-ir/walk.ts:5-43` against `src/core/ir/visit.ts:173-206`
  (`mapStmtExpr`). `src/core/passes/opt/ir-transform.ts:78` (`mapStmt`) wraps `mapStmtExpr`
  already.
- Evidence:
  `diff <(sed -n 174,206p ir/visit.ts) <(sed -n 5,43p passes/kernel-lower-ir/walk.ts) | grep -c '^[<>]'`
  gives 44; the two have the same eight cases.
- Differences: `visit.ts` writes `elseBody: s.elseBody?.map(S)`, so the key can be present with
  `undefined`; `walk.ts` leaves the key out. `walk.ts` keeps other fields of a `case`
  (`{...c, body}`).
- Also in this file: `walk.ts:45` exports a `typeKey` that returns another string than
  `typeKey` of `src/core/ir/types.ts:87`. Two functions with one name and two results are a trap.
- Behaviour that must survive: an absent `elseBody` key, if an IR equality test reads it.
- Canonical owner: `mapStmtExpr`.
- Pins: the `kernel-lower-ir-*.test.ts` and `kernel-lower-*.test.ts` files of `src/core/passes/`.
- Classification: blocked by pins until one run shows whether a test sees `elseBody: undefined`.
- Effort: under 1 hour. Lines removed: about 38.
- Route: internal cleanup.

### PK-4. `entryRewrite` is written again inline in `passes/kernel-lower.ts`

- Question: A.
- Sites: `src/core/passes/kernel-lower-ir.ts:43-67` (`entryRewrite`, exported) and
  `src/core/passes/kernel-lower.ts:572-587` (the closure `rewrite`).
- Evidence:
  `diff <(sed -n 570,592p passes/kernel-lower.ts | sed 's/^  //') <(sed -n 47,66p passes/kernel-lower-ir.ts) | grep -c '^[<>]'`
  gives 19. The differing lines are names (`bindingNames` against `c.bindingNames`, `wordOf`
  against `c.words`) and one behaviour.
- Behaviour difference: for `pushCount(p)` with no word for `p`, the inline copy reads
  `wordOf.get(pushed.name)!` and then fails on `word.binding`. `entryRewrite` leaves the call as
  it is. The audit found no test that reaches the difference (search by name only).
- Behaviour that must survive: the three rewrites (a scalar parameter to a field of the argument
  struct, an array parameter to its binding, `pushCount` to the word of the count).
- Canonical owner: `entryRewrite` of `src/core/passes/kernel-lower-ir.ts`.
- Pins: `src/core/passes/kernel-lower-ir-spelling.test.ts` names `entryRewrite`.
  `scripts/file-size-baseline.json` lists `src/core/passes/kernel-lower.ts` (767); the cleanup
  shrinks it.
- Classification: safe under the frozen test suite. Decide first which behaviour holds for a
  missing word, and pin it with a test.
- Effort: under 1 hour. Lines removed: about 20.
- Route: internal cleanup.

### PK-5. `fuse-entry.ts` writes the body of `laneScaffold` again

- Question: A and B.
- Sites: `src/core/fuse-entry.ts:731-752` and `src/core/passes/kernel-push/entry.ts:9-29`
  (`laneScaffold(wg, n)`).
- Evidence:
  `diff <(sed -n 737,752p fuse-entry.ts) <(sed -n 16,29p passes/kernel-push/entry.ts) | grep -c '^[<>]'`
  gives 28: layout only (`u(1)` against the literal node). Three callers use `laneScaffold`
  already: `passes/kernel-lower/reductions.ts:237`, `passes/kernel-lower/range-entries.ts:174`,
  `passes/kernel-push/push-entries.ts:119`.
- Behaviour that must survive: the four statements in their order (`invocationIndex`, the early
  `return`, `_live`, `_kc`).
- Canonical owner: `laneScaffold`.
- Pins: `src/core/fuse-entry.test.ts`; `scripts/file-size-baseline.json` lists `fuse-entry.ts`
  (889), which shrinks. Check `scripts/code-shape/layer-policy.test.ts` for the new import.
- Classification: safe under the frozen test suite.
- Effort: under 1 hour. Lines removed: about 16.
- Route: internal cleanup.

### PK-6. `KernelLoop` and `KernelLoopPlan` declare the same fields

- Question: A.
- Sites: `src/core/host-kernel.ts:173-215` and `src/core/passes/kernel-lower-ir/types.ts:7-30`.
- Evidence:
  `diff <(sed -n 178,215p host-kernel.ts) <(sed -n 8,30p passes/kernel-lower-ir/types.ts) | grep -c '^[<>]'`
  gives 23 (doc comments and three binding types). `src/compiler/ts/host-face/kernel-facts.ts:15`
  converts one to the other with `Omit<KernelLoopPlan, …>`.
- Behaviour that must survive: `KernelLoop` is the shape the generated host module carries.
- Canonical owner: a design choice (`KernelLoop` as a `Pick` of the plan, or the reverse).
- Pins: no test names either type. `src/__api__/surface.md` does not list `KernelLoop`.
- Classification: measured waste. No document says that the two are independent by design.
- Effort: under 1 hour. Lines removed: about 18.
- Route: internal cleanup.

### PK-8. Each pass writes its own `lit`, `call`, `member` and `index` node helpers

- Question: B.
- Sites: `src/core/passes/console-buffer/words.ts:5-25` and
  `src/core/passes/gl-compute/expr.ts:5-45` (equal bodies); also
  `passes/grad/expr-constructors.ts:8-30`, `passes/grad-reverse.ts:15-33`,
  `passes/recursion/blocks.ts:5`, `passes/recursion/machine.ts:14`, `passes/memory-words.ts:35`,
  `passes/phase-split.ts:223`, `passes/derivative-rewrite/plan.ts:58`,
  `passes/console-buffer.ts:46`, `kernel-workgroup.ts:26`.
- Evidence:
  `grep -rnE "^\s*(export )?const lit = \(.*\): Expr => \(\{ op: 'lit'" --include=*.ts src | grep -v "\.test\." | wc -l`
  gives 25.
- Differences: the order of the arguments (`call(fn, type, args)` against `call(fn, args, type)`)
  and the default type of a literal (`u32` or `f32`).
- Canonical owner: none exists. A module of plain `Expr` constructors under `src/core/ir/` is a
  design choice. The small step: `console-buffer/words.ts` imports the three helpers of
  `gl-compute/expr.ts`.
- Pins: none by name.
- Classification: measured waste.
- Effort: under 1 hour for the pair; half a day for all. Lines removed: about 21, then about 100.
- Route: internal cleanup.

### PK-9. Two branches of one function handled by copied blocks

- Question: A.
- Sites: `src/core/passes/derivative-rewrite/slice.ts:33-55` against `:57-79` (`if` arms against
  `switch` cases); `src/core/passes/uniformity/walk.ts:187-200` against `:201-216`.
- Evidence: `diff <(sed -n 33,55p …/slice.ts) <(sed -n 57,79p …/slice.ts) | grep -c '^[<>]'` gives
  18 (field names only). `diff <(sed -n 193,201p …/walk.ts) <(sed -n 207,215p …/walk.ts) | grep -c '^[<>]'`
  gives 2.
- Canonical owner: a local helper in each file.
- Pins: the tests of `passes/derivative-rewrite/` and `passes/uniformity/`.
- Classification: safe under the frozen test suite.
- Effort: under 1 hour each. Lines removed: about 29.
- Route: internal cleanup.

### PK-10. The test model `testing/gl-model.ts` repeats the stride formula of `memory-words.ts`

- Question: B.
- Sites: `src/core/passes/memory-words.ts:145-166` and `src/core/testing/gl-model.ts:38-60`.
- Evidence: `grep -rn "Math.ceil(size / align) \* align" --include=*.ts src | grep -v "\.test\."`
  gives these 2 sites.
- Classification: Rejected as a cleanup. A model that tests `Words` must not import `Words`. No
  document says that the model is independent by design; add that sentence when the file is next
  touched.

### IB-4. The test for a lowered fp64 struct name is written 8 times

- Question: A.
- Sites: `src/core/backends/wgsl-ptr.ts:99`, `src/core/backends/glsl-global-places.ts:43`,
  `src/core/backends/wgsl-return-into.ts:47`, `src/core/backends/wgsl-let-places.ts:27`,
  `src/core/passes/local-places.ts:72`, `src/core/passes/fp64-lower.ts:119`, and 2 more.
- Evidence: `grep -rnE "DF64(Vec|Mat)" src --include=*.ts | grep -v test | grep -c startsWith`
  gives 8.
- Behaviour that must survive: the exclusion of Rule 8.28 (change 0103).
- Canonical owner: `src/core/passes/fp64-lower.ts`, which reserves the prefixes.
- Pins: no test imports `isLoweredNumber`.
- Classification: safe under the frozen test suite.
- Effort: under 1 hour. Lines removed: about 20.
- Route: internal cleanup.

### IB-5. Two files of the WGSL backend hold the same two helpers

- Question: A.
- Sites: `src/core/backends/wgsl-return-into.ts:49-65` (`varsOf`) and
  `src/core/backends/wgsl-ptr.ts:117-133` (`varNames`); `rootName` at
  `wgsl-return-into.ts:28-38` and `wgsl-ptr.ts:67-80` (PK-1).
- Evidence: `diff <(sed -n 49,65p backends/wgsl-return-into.ts) <(sed -n 117,133p backends/wgsl-ptr.ts) | grep -c '^[<>]'`
  gives 8: the name and the doc comment.
- Canonical owner: `wgsl-ptr.ts` exports the helper.
- Pins: no test imports either name.
- Classification: safe under the frozen test suite.
- Effort: under 1 hour. Lines removed: about 28.
- Route: internal cleanup.

### IB-6. `glslLit` is `lit` of the WGSL backend, line for line

- Question: A.
- Sites: `src/core/backends/glsl/spelling.ts:107-119` and
  `src/core/backends/wgsl/spelling.ts:106-118`.
- Evidence: `diff <(sed -n 107,119p backends/glsl/spelling.ts) <(sed -n 106,118p backends/wgsl/spelling.ts) | grep -c '^[<>]'`
  gives 4 (the signature). `glsl/spelling.ts:6` imports `f32Lit` and `intLit` from the WGSL
  backend already.
- Is the parallel deliberate? The `Backend` contract (`src/core/backend.ts`) gives each target its
  own literal spelling, so two functions are the design. Two equal bodies are not: the suffix `u`
  and the words `true` and `false` are the same in the two targets.
- Behaviour that must survive: the texts of `SD0017`.
- Canonical owner: one neutral scalar literal that the two backends call.
- Pins: 1 test file names `glslLit`.
- Classification: measured waste.
- Effort: under 1 hour. Lines removed: 11.
- Route: internal cleanup.

### IB-7. `typeKey` and `wgslType` share the block of the texture types

- Question: A.
- Sites: `src/core/ir/types.ts:104-128` and `src/core/backends/wgsl/spelling.ts:34-58`.
- Evidence: `diff <(sed -n 104,128p ir/types.ts) <(sed -n 34,58p backends/wgsl/spelling.ts) | grep -c '^[<>]'`
  gives 4.
- Behaviour that must survive: the text of `typeKey`, which 41 test files read.
- Canonical owner: one `textureSpelling(t)` under `src/core/ir/types/`.
- Classification: safe under the frozen test suite, when the text stays the same.
- Effort: under 1 hour. Lines removed: about 22.
- Route: internal cleanup.

### IB-8. The storage layout of a host value is computed apart from `typeLayout`

- Question: B.
- Sites: `src/core/host-kernel.ts:921-960` (`storageLayout`: size, alignment, array stride and
  field offsets over a `HostType`). Owner: `typeLayout` of `src/core/reflect/layout.ts:41`
  (std140 and std430). Consumers of the owner: `src/core/manifest/layout.ts`,
  `src/core/passes/memory-words.ts:134`, `src/core/passes/uniform-layout.ts:35`.
- Also `roundUp`: `grep -rnE "(const|function) roundUp" src --include=*.ts | grep -v test` gives
  4 (`src/core/manifest/layout.ts:6`, `src/core/reflect/layout.ts:5`,
  `src/core/passes/uniform-layout.ts:21`, `src/runtime/region.ts:29`); the sub-agent's grep found
  the inline form `Math.ceil(x / a) * a` in 9 more lines.
- Evidence: `grep -rln storageLayout src` gives `src/core/host-kernel.ts` only. No test compares
  `storageLayout` with `typeLayout`.
- Risk: the bytes that the host writes and the offsets that the shader reads come from two
  computations. A drift is a wrong offset with no error.
- Behaviour that must survive: each std430 offset and stride (a `vec3` is 12 bytes at alignment
  16; the stride of a matrix column with 2 rows is 8; `f64` aligns to 8).
- Canonical owner: `src/core/reflect/layout.ts`.
- Pins: `scripts/file-size-baseline.json` lists `host-kernel.ts` (2392).
- Classification: blocked by pins: a parity test of the two comes first. `roundUp` is safe under
  the frozen test suite.
- Effort: half a day. Lines removed: about 75.
- Route: internal cleanup (the parity test first, in a commit of its own).

### IB-9. `sot.ts` builds the same field proxy for `ioStruct` and for `structDecl`

- Question: A.
- Sites: `src/core/sot.ts:437-466` and `src/core/sot.ts:582-600`; the bodies of `var` and
  `construct` at `:471-480` and `:575-581`.
- Evidence: the clone scan pairs `sot.ts:437-454` with `582-590` at 90 tokens and `465-475` with
  `572-582` at 81 tokens.
- Differences: the type of a field (`fields[prop].type` against `fields[prop]`) and the name in
  each error text.
- Behaviour that must survive: each error text; the probes `then`, `toJSON`, `$`, `expr`, `type`.
- Canonical owner: one helper in a new file under `src/core/sot/`.
- Pins: `src/__api__/surface.md` lists `ioStruct` and `structDecl`;
  `scripts/file-size-baseline.json` lists `sot.ts` (1144); `scripts/comment-baseline.json` lists
  its comments.
- Classification: safe under the frozen test suite, when the texts stay.
- Effort: half a day. Lines removed: about 40.
- Route: internal cleanup.

### IB-12. Parallel shapes that are the design

- Classification: Deliberate — do not fix.
- The overload ladders of `src/core/ir/node.ts` (`:298-340`, `:960-1057`, `:1629-1724`,
  `:2202-2331`) and the constants of `src/core/ir/types/vector-types.ts:1-68`. Each function is a
  typed public overload set with its own doc comment, which `src/__api__/surface.md` and the
  editor's hover show.
- The rows of `src/core/intrinsics.ts` (`:449-482`, `:534-747`) and of
  `src/core/builtins/coredef.ts`. One row for each builtin, with a WGSL column and a GLSL column
  (`AGENTS.md`: "Only divergent intrinsics need an entry"). A data table is no duplicate.
- The `declares` object of `src/core/backends/glsl/assembly.ts:301-306` and of
  `src/core/emit.ts:873-878`. The GLSL side filters by stage scope.
- Also `src/core/cpu-runtime/builtin-tables.ts:21-36`: a table of componentwise builtins.

### CPU-3. `oracle.ts` and `debug/interp.ts` walk the IR twice

- Question: A.
- Sites: `src/core/debug/interp.ts:90-113`, `171-187`, `221-229`, `247-262`, `564-571`, `602-611`
  against `src/core/oracle.ts:156-188`, `243-267`, `300-310`, `330-346`, `540-547`, `584-593`.
- Evidence: `diff <(sed -n A,Bp debug/interp.ts) <(sed -n C,Dp oracle.ts) | grep -c '^[<>]'` gives
  13, 12, 6, 5, 2 and 2 for the six ranges (the sub-agent's runs). The changed lines are
  `yield*`, the journal of a write, and comments.
- Classification: Deliberate — do not fix (the two walks stay two). `docs/debugging.md` section
  2.5 chose "a second walk with a differential gate" and measured a generator walk at about 5
  times slower. `src/core/debug/step-differential.test.ts` compares the two.
- Open part, status Proposed: the gate is narrow (D-3, D-4). The pure pieces that both walks
  write can move to `src/core/cpu-runtime/`: `bindValue`, the saturating `u32`/`i32` conversion
  (`oracle.ts:268-273`), the `transpose` branch, the typed bit builtins, the loop that flattens a
  vector constructor. A third difference is dormant: a local `var` with no initializer takes
  `zeroOf(s.type, ctx.structs)` in `oracle.ts:607` and also `ctx.overrides` in `interp.ts:472`.
- Pins: `src/core/oracle-backend-parity.test.ts`, `src/core/cpu-codegen.test.ts`,
  `src/core/debug/step-differential.test.ts`, `src/core/testing/random-ir-differential.test.ts`.
- Effort: half a day. Lines removed: about 60.
- Route: internal cleanup.

### CPU-4. The loop over workgroups and invocations is written three times

- Question: A.
- Sites: `src/core/debug/dispatch.ts:180-215` (`dispatchEach`), `src/core/debug/dispatch.ts:284-330`
  (the lockstep runner), `src/core/debug/phased.ts:117-150` (`runPlan`). The zero fill of
  workgroup memory: `debug/dispatch.ts:191-197`, `debug/dispatch.ts:293-299`,
  `debug/phased.ts:127-133`, `cpu-codegen.ts:2031-2034`.
- Evidence: `diff <(sed -n 191,197p debug/dispatch.ts) <(sed -n 127,133p debug/phased.ts) | grep -c '^[<>]'`
  gives 2.
- Behaviour that must survive: the order of the invocations; the values of the builtin
  parameters; the count of `barrierPhases`.
- Canonical owner: `dispatchEach`, or one generator of invocations in `debug/dispatch.ts`.
- Pins: `src/core/debug/phased.test.ts`, `src/core/debug/step-differential.test.ts`.
- Classification: measured waste. D-3 was copied through this shape.
- Effort: half a day. Lines removed: about 45.
- Route: internal cleanup.

### CPU-5. Small helpers of the CPU tier that exist elsewhere

- Question: B.
- Sites and owners:
  - The f32 predicate: `src/core/cpu-codegen.ts:140-142`, `src/core/passes/precision.ts:21-22`,
    `src/core/passes/opt/algebraic.ts:63-64`; owner `comparesAsF32` of
    `src/core/cpu-runtime/operators.ts:19-20`.
  - `isArrayValued` of `src/core/cpu-codegen.ts:137-139` is `isAggregateType` of
    `src/core/cpu-runtime/values.ts:40-48` without `struct`.
  - `q` (`JSON.stringify`): `grep -rn "= (s: string): string => JSON.stringify(s)" src --include=*.ts`
    gives 4 (`cpu-codegen.ts:120`, `cpu-codegen/zero-literal.ts:3`,
    `src/compiler/ts/host-module.ts:33` and `:219`).
- Classification: safe under the frozen test suite.
- Effort: under 1 hour. Lines removed: about 18.
- Route: internal cleanup.

### CPU-8. The lane helpers of the df64 library are written three times

- Question: A.
- Sites: `src/core/fp64/df64-lib.ts:558-566`, `src/core/fp64/df64-lib.ts:668-680`,
  `src/core/fp64/df64-int.ts:331-340`.
- Evidence: `grep -n "const LANES" src/core/fp64/*.ts` gives 3. `grep -c "gather(LANES.map"` gives
  9 for `df64-lib.ts` and 4 for `df64-int.ts`.
- Behaviour that must survive: the emitted names `df64_v{n}_*` and their order (goldens).
- Canonical owner: one file of lane helpers under `src/core/fp64/`.
- Pins: `src/core/fp64/*.test.ts`; the goldens that hold `df64_v`;
  `scripts/file-size-baseline.json` lists `df64-lib.ts` (761).
- Also: `quickTwoSum` of `df64-int.ts:351-353` has the body of `twoSum`. No document says why.
- Classification: measured waste.
- Effort: half a day. Lines removed: about 70.
- Route: internal cleanup.

### CPU-9. `emitScalarBin` states `scalarBin` again

- Question: A.
- Sites: `src/core/cpu-codegen.ts:1307-1332`, `src/core/scalar-arith.ts:39-71`.
- Classification: Deliberate — do not fix. One side runs an operator and the other side writes
  its text. `src/core/cpu-codegen.test.ts` and `src/core/testing/random-ir-differential.test.ts` compare
  the two with `Object.is`. `intDiv` and `intRem` are shared through
  `src/core/cpu-codegen-runtime.ts:115`.

### HOST-1. The list of owners of a call is built again at each call site

- Question: A.
- Sites: `src/core/host-kernel.ts:508-526`, `src/core/host-kernel.ts:595-607`,
  `src/core/host-kernel-made/on-resource.ts:49-62`, `src/core/host-kernel.ts:1397-1412`; for an
  entry: `src/core/host-compute.ts:132`, `src/core/host-compute.ts:164-175`,
  `src/core/host-compute/run-entry.ts:36-42`.
- Evidence: `diff <(sed -n 597,607p host-kernel.ts) <(sed -n 52,62p host-kernel-made/on-resource.ts) | grep -c '^[<>]'`
  gives 2 (one line: `k.params` against `params`).
  `grep -rn "inferOwner(" src/core | grep -v test | grep -v owner.ts | wc -l` gives 7.
- Deliberate part: `callKernel` reads `resourceOwner` and `recordKernel` reads `argumentOwner`
  (change 0138, Amendment A8). That difference stays.
- Behaviour that must survive: the labels in the refusal of mixed devices (`parameter "x"`,
  `"x.length"`, `binding "x"`, `"workgroups.indirect"`).
- Canonical owner: one function for a kernel and one for an entry, in `src/core/owner.ts`.
- Pins: no test names `inferOwner`; call tests pin the refusal text;
  `scripts/file-size-baseline.json` lists `host-kernel.ts` (2392).
- Classification: safe under the frozen test suite.
- Effort: under 1 hour. Lines removed: about 35.
- Route: internal cleanup.

### HOST-2. `onDevice` of `host-kernel.ts` builds the uniform values and the bound values 3 times

- Question: A.
- Sites: `src/core/host-kernel.ts:2079-2087`, `:2120-2127`, `:2182-2190`, inside one function of
  about 260 lines (`:1959-2218`).
- Evidence: `diff <(sed -n 2120,2127p host-kernel.ts) <(sed -n 2182,2189p host-kernel.ts) | grep -c '^[<>]'`
  gives 2. The sub-agent's diff of `:2079-2086` against `:2120-2127` gave 16: the `_start` and
  `_n` line and layout.
- Behaviour that must survive: the fields `_start`, `_n`, `_in`, `_out` and the `at` values; the
  binding of `args[i]` by name.
- Canonical owner: one helper in a new file under `src/core/host-kernel/`, which also moves one
  responsibility out of the 2392-line file (`CLAUDE.md`, File size).
- Pins: tests reach `onDevice` through `callKernel`. The push path needs a real device, which no
  unit test has.
- Classification: safe under the frozen test suite, with that gap.
- Effort: under 1 hour. Lines removed: about 22.
- Route: internal cleanup.

### HOST-3. The choice of a tier is written for each kind of call

- Question: A (the type) and B (the loop).
- Sites: `TierFit` of `src/core/host-kernel.ts:1273-1277` and `EntryTierFit` of
  `src/core/host-compute/tier-fit.ts:6-10`; the loops at `src/core/host-kernel.ts:1417-1423`,
  `src/core/host-compute/run-entry.ts:43-49`, `src/core/fuse-plan.ts:130-141`.
- Evidence: `diff <(sed -n 1273,1277p host-kernel.ts) <(sed -n 6,10p host-compute/tier-fit.ts) | grep -c '^[<>]'`
  gives 2 (the name).
- Behaviour that must survive: the two refusal texts; `TypeError` against `Error` (Rule 11.8); the
  order of the reasons.
- Canonical owner: `src/core/tiers.ts`.
- Pins: 3 test files name `tierFit`.
- Classification: safe under the frozen test suite.
- Effort: under 1 hour. Lines removed: about 15.
- Route: internal cleanup.

### HOST-4. A WebGL2 program is compiled and linked by 4 implementations in `src/core/`

- Question: B.
- Sites: `src/core/host-kernel-gl.ts:57-76` (`programOf`),
  `src/core/gl-compute/program-cache.ts:3-52` (`compile`),
  `src/core/compute/runner/webgl2.ts:15-45` (`compileGlProgram`),
  `src/core/variant-link.ts:131-160` (`linkOne`, which reports and never throws: deliberate).
  The text of the full-screen vertex shader: `host-kernel-gl.ts:48-52`,
  `compute/runner/webgl2.ts:10-14`, `gl-compute/storage-textures.ts:14-18`,
  `fullscreen-vertex.ts:8-13`.
- Evidence: `grep -rn "gl.createShader(" src/core src/rhi src/runtime | grep -v test | grep -v coverage | wc -l`
  gives 4. `grep -rn "gl_VertexID << 1" src | grep -v test | grep -v coverage | wc -l` gives 6.
- A latent defect in one copy: `programOf` keeps its programs in
  `WeakMap<KernelGlLoop, WebGLProgram>`. The key has no context, and the doc comment says "once
  per context". A second context with the same loop receives the program of the first. Not
  reproduced: `glContext()` of `src/core/gl-context.ts:25` gives one context. `programOf` also
  deletes no shader and does not test `createProgram()` for `null`; `program-cache.ts` does both.
- Behaviour that must survive: the text `WebGL2 refused the program: …`, which `tierFit` returns
  as the reason (`src/core/host-kernel.ts:1355-1358`).
- Canonical owner: `compile` of `gl-compute/program-cache.ts` (a cache for each context);
  `FULLSCREEN_VERTEX_GLSL` of `fullscreen-vertex.ts`. `src/rhi/` holds two more copies, which the
  layer order forces (`scripts/code-shape/layer-order.json`: `"core": []`).
- Pins: 2 test files name `programOf`; `scripts/bundle-budget.json` for the entry <!-- doc-refs: skip — the budget file is gone since 2026-12-24 (OD-18) -->
  `typeshade/compute`, which holds `compute/runner/webgl2.ts`.
- Classification: measured waste (the vertex text); blocked by pins (the refusal text); the cache
  key is a latent defect.
- Effort: under 1 hour for the vertex text; half a day for the helper. Lines removed: about 55.
- Route: internal cleanup.

### HOST-5. The read of a written binding back into the caller's value has 3 copies

- Question: A.
- Sites: `src/core/host-compute/gl-run.ts:49-58`, `src/core/host-entry.ts:1584-1587`,
  `src/runtime/host/entry-program.ts:132-136`.
- Evidence: `grep -rn "boxed(b)" src/core src/runtime | grep -v test | wc -l` gives 9 (the
  sub-agent's run).
- Difference: `host-entry.ts` tests `b.layout.k === 's'`; the others test `boxed(b)`. By reading,
  the two agree for a written binding. Not run.
- Canonical owner: `src/core/host-entry/layout-reads.ts`.
- Pins: `src/core/host-entry-readback.test.ts`, the `host-entry-program-*` tests.
- Classification: safe under the frozen test suite.
- Effort: under 1 hour. Lines removed: about 15.
- Route: internal cleanup.

### HOST-7. The `GPUBufferUsage` flags are written as numbers in 4 files of `src/core/`

- Question: B.
- Sites: `src/core/host-entry.ts:472-482`, `src/core/gpu-readback.ts:3-4`,
  `src/core/subgroup-probe.ts:145-149`, `src/core/compute/runner/webgpu.ts:58-65`; a fifth in
  `src/rhi/webgpu.ts:115`.
- Evidence: `grep -rn "0x0080\|STORAGE: 128\|STORAGE: 0x" src/core src/runtime src/rhi | grep -v test | grep -v coverage | wc -l`
  gives 4.
- Also: `src/core/subgroup-probe.ts:193-200` maps and reads a buffer inline, where `readMapped` of
  `src/core/gpu-readback.ts:12` exists. The width 2048 of a data texture is written in
  `host-kernel-gl.ts:45`, `compute/runner/webgl2.ts:8` and `passes/gl-compute/constants.ts:3`.
- Pins: `scripts/bundle-budget.json` (`typeshade/compute`). <!-- doc-refs: skip — the budget file is gone since 2026-12-24 (OD-18) -->
- Classification: measured waste.
- Effort: under 1 hour. Lines removed: about 25.
- Route: internal cleanup.

### HOST-10. A call of a `@compute` entry exists in `src/core/` and in `src/runtime/host/`

- Question: B.
- Sites: `src/core/host-entry.ts:1358` (`DispatchBatch`), `:1623` (`onGpu`), `:1637` (`onCpu`),
  `src/core/host-compute/gl-run.ts:13` (`onGl`) against
  `src/runtime/host/entry-program.ts:138`, `:252`, `:303`.
- Classification: Deliberate — do not fix. `scripts/code-shape/layer-order.json` gives `core` no
  import of `runtime` or `rhi`. `typeshade/fuse` imports no program runtime (change 0069). The
  rows `core/host-compute.ts` and `runtime/host/entry-program.ts` of `src/AGENTS.md` describe the
  slot `entryPrograms` that joins the two.
- Open gap, status Proposed: the audit found no test that runs one entry through the two paths
  and compares the results. The same holds for `dataTexture` of `host-kernel-gl.ts:78-100`
  against `src/rhi/webgl2/data-texture.ts:5`.

### HOST-12. `host-kernel.ts` holds at least 5 responsibilities in 2392 lines

- Not a duplicate; recorded on the way. Regions: the face types (`:132-460`), the call
  (`:473-710`), the result plans and layouts (`:711-1056`), the checks (`:1057-1250`), the tier
  choice and run (`:1273-1515`), the ranges (`:1782-1950`), `onDevice` (`:1959-2218`),
  `reduceOnGpu` (`:2258-2340`). HOST-1, HOST-2, HOST-3, IB-8 and PK-6 each move a part out.

## 5. Not audited

- `src/core/coverage/` (83 files, 14,016 lines): the hand-maintained rows of the capability
  table. Data, one row for each capability.
- `src/core/testing/` (42 files, 6,940 lines): test support. The audit read `gl-model.ts` only
  (PK-10).
- `src/core/libm/`: the `.shade.ts` sources and the generated files. `libm/index.ts` was not read.
- Every test file, except to find a pin.
- Files of the audited areas that no sub-agent read, because one pass had no room and no scan
  candidate named them:
  - Host layer: `resident.ts` (1,276 lines), `fuse-group.ts`, `fuse-record.ts`, `host-values.ts`,
    `host-record.ts`, `submission.ts`, `registry.ts`, `owner.ts`, `device-*.ts`, `overrides.ts`,
    `phase-schedule.ts`, `console*.ts`, most of `host-kernel-made/`, `gl-compute/`, `host-entry/`
    and `resident/`; `reduceOnGpu` and `rangesOf` of `host-kernel.ts`.
  - IR and backends: `diagnostics/`, `manifest.ts`, `reflect.ts`, `reflect/reflection.ts`,
    `variant-*.ts`, `shader-lex.ts`, `spelling-plan.ts`, `reserved-words.ts`, `vertex-layout.ts`,
    `check-*.ts`, `builtin-*.ts`, `emit-*.ts`.
  - CPU tier: `cpu-codegen.ts` outside about 350 lines of 2,047 (the assignment and call emission
    were not compared with the oracle line by line); most of `cpu-runtime/`.
  - Passes: `passes/fp64-lower/`, `passes/recursion/`, `passes/determinism/`,
    `passes/grad-reverse.ts` outside about 150 lines of 1,753, `const-expr.ts`, `effects.ts`,
    `access.ts`, `validate.ts`, `precision.ts`, `spell-*.ts`, most of `passes/opt/sroa/`,
    `opt/cse.ts`, `opt/licm.ts`, most lint rules.
- Question C: the fixes #1808, #1840, #1838, #1798 and #1837 were not found in the history of
  this clone by their names, so their shapes were not searched. The three CPU walks were not
  searched for the shape of D-6.

## 6. Checks that did not run

- The plugin Deep Refactor: not installed, refused. The permission check refused
  `claude plugin install deep-refactor@anthropic-plugin-directory`. The audit followed the method
  as the request describes it (audit, then report), not the text of the plugin.
- `jscpd`: not run, refused. The permission check refused the `npx -y jscpd@4 …` command.
- `similarity-ts`: not attempted, after the two refusals of the same kind of command.
- In their place the orchestrator ran the local clone scan that section 4 describes.
- `scripts/szz.ts`: not run.
- The sub-agents could not write their report files (the tool refused). Each report came back as
  text, and the orchestrator checked its key facts.
- No test, no gate and no Tint run: the report changes no code. D-1 gives WGSL that the audit
  read as invalid; Tint did not judge it.
- codebase-memory-mcp: `index_repository` ran. The sub-agents and the orchestrator used grep and
  diff for the evidence, because each finding needs a command that a reader can run again.
- Before the commit of this file, on 2026-12-07: `bun run docs:impact`, `bun run docs:refs`,
  `bun run format:check` and `bun run precommit --message-file <path>`. The pull request records
  their results.

## 7. A follow-up, if the orchestrating session wants one

- Batch 1, the defects D-1 to D-8: one session. Each fix is small, and each adds the test that
  was missing. D-1, D-2 and D-7 share one cause, so they fit one pull request with PO-7 as its
  second step, or three small ones.
- Batch 2, the walkers (PO-3, PO-2, PO-4, D-9, PK-1, PK-3): one session. The two walkers and
  their tests come first; the callers follow by directory. Two decisions come before the callers:
  the `elseBody` key, and the header of a `for`.
- Batch 3, the small cleanups of the host layer and the backends (HOST-1 to HOST-7, IB-4 to
  IB-9, PK-4 to PK-9, PO-8, PO-9, CPU-4, CPU-5, CPU-8): one or two sessions, by directory. IB-8
  needs its parity test first.
- Expected cost, from the record in `CLAUDE.md` (Sessions and the usage budget): a session of one
  task cost 0.4 to 13 US dollars. Three to four sessions of that kind.
