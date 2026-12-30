// ═══ TypeShade compile gate — every example, both targets, compiled by the real compilers ═══
// Native opt-in: TYPESHADE_GPU_BACKEND=native TYPESHADE_CHROMIUM=<absolute executable>.
// Software CI stays the default; native hardware is verified without retry/fallback.
//
// WHAT IT PROVES. `examples/emit-goldens.test.ts` proves the emitters are byte-STABLE; it
// cannot say whether the bytes are a program. This gate can: each registered example is
// emitted here (in the same process the tests run in, from the same `examples` registry),
// and every emit is handed to the compiler that would receive it in production —
//
//   WGSL             `GPUDevice.createShaderModule` + `getCompilationInfo()` — Tint, inside
//                    Chromium's WebGPU. Every example emits WGSL, so every example is here.
//   GLSL ES 3.00     `compileShader` for the vertex AND fragment stage, then `linkProgram`,
//                    on a real WebGL2 context — ANGLE's translator. The `renderable` examples
//                    only — that registry flag is this package's single authority on "has a
//                    GLSL ES 3.00 form", and 6 of 43 clear it false today for four different
//                    reasons (a compute-only module, twice, the EDSL kernel and its source twin:
//                    its GLSL text is not supported yet (Rule 10.5), and the WebGL2 tier runs the
//                    entry as a pass program (Rule 11.8); a helper module with no entry point,
//                    twice; a host-side one; a loose scalar uniform, not supported yet in a GLSL
//                    draw (Rule 10.5)). Those
//                    print `—`, never `ok`, so the count stays honest.
//
// THE ENTRY-CALL LEG (change 0016, Rule 8.24). After the compilers, the same page calls every
// `@compute` and full-screen `@fragment` entry of the `.shade.ts` examples through the host
// module the Vite plugin generates (`scripts/entry-calls.ts`): a compute entry on WebGPU and on
// the CPU tier, a draw on WebGPU, WebGL2 and the CPU tier, each tier against WebGPU. Its own
// instrument is a comparison that must report one changed value, and a compute entry whose
// WebGPU call wrote nothing fails, since it would match any tier.
//
// THE RENDER CASE (issue #392, Rule 11.11). The leg's program tier dispatches each compute entry
// through `typeshade/runtime`; the render case makes it draw. Small programs
// (`scripts/render-case.ts`) are drawn the way a host draws them: a sky under `compare: 'always'`
// and `write: false`; indexed draws (a `Uint16Array`, a `Uint32Array`, the host's own `GPUBuffer`
// for vertices and for indices, three indices the runtime pads) under `compare: 'greater'` over a
// depth cleared to 0; a second pass that loads colour and depth; a mesh whose vertices the
// shader pulls from a storage buffer; bindings in two groups; and a mesh pulled from a table whose
// rows hold doubles, an `f32` and a `u32`. Colour and depth are read back and held to a picture
// computed in plain JavaScript. Its instrument is the same frames drawn with `compare: 'less'`,
// which must differ from that picture. `scripts/render-case.test.ts` holds the picture and the
// comparison, and both halves' reading of the programs, without a device.
//
// THE PASSES LEG (change 0026). An example drawn in several passes has a program per pass, and
// each is a job of the sweep above under `<example>.<pass>`. After the sweep, the page draws
// every such example on WebGL2 the way a host does: the passes in order into textures the
// size of the canvas, each binding named like a pass reading this frame's output of an earlier
// pass or the frame before's of itself or a later one, then the example into the canvas. It
// reads the canvas back at frame 0 and at frame 30, and both must paint. For an example with a
// pass read as the frame before, frame 30 is drawn a second time with no history, and the two
// must differ: that is what shows the previous frame was read. Its own instrument is the same
// comparison made on an example whose passes read nothing of the frame before, which must
// report no difference. Every graph is then drawn the same way on WebGPU, and its frame 30
// must match WebGL2's: a texture's rows run down on WebGPU and up on WebGL2, so a pass read
// through a coordinate that is not the pixel's own comes back mirrored on one of them. That
// comparison's instrument is itself made on the WebGL2 picture mirrored, which it must see.
//
// THE DECLARED-NAMES LEG (change 0029, Rule 9.5). A function the file declares wins over every
// builtin function of its name, and each writer emits such a declaration under a name its target
// does not predeclare (`fract_`), so a builtin call of the same module, the author's or the
// compiler's own, still reaches the builtin. Whether Tint and ANGLE accept that is theirs to say,
// so the gate asks them three ways:
//
//   1. `declared-names`, a module that declares and calls `fract`, `sqrt`, `exp2` and `f32`, is an
//      example like the others: WGSL on Tint, both GLSL stages on ANGLE, the render pipeline.
//   2. A sweep over every name a writer renames (`predeclaredFunctionNames`). Two subject modules,
//      a compute one written on what WGSL predeclares (its types, its storage and texture forms, its
//      builtin functions) and a graphics one on what both targets have, each declare one function,
//      call it, and call builtins of every family beside it. For each name the function is given
//      that name in the IR and the module is emitted: Tint must accept every WGSL text and ANGLE
//      every GLSL text. The IR is renamed, and no source rewritten, because a source that declared
//      `private` or `mod` is one TypeScript or Rule 3.3 refuses, and a writer has to be right for
//      an IR whoever built it.
//   3. The values. #403's program, and one that declares `fract`, `sqrt`, `exp2` and `f32` beside
//      `random()` and `Math.sqrt`, run on WebGPU, and each answer is the declaration's, as the CPU
//      oracle gives it. The same declaration drawn by a fragment entry over one pixel of a WebGL2
//      canvas, where the answer used to be none, is the oracle's pixel.
//
// ITS INSTRUMENT. A sweep that accepted every name would say nothing about a writer that did not
// rename, so the same modules are handed over again with the rename undone, the declaration and
// its calls under the name itself, which is what the writers emitted before the change. Tint must
// refuse them for a floor of WGSL's names, ANGLE for a floor of the 89 built-in functions of GLSL
// ES 3.00, and each sentinel (a type, an enumerant, a builtin function) must be among the refused,
// or the sweep could not have failed. The value comparison is made once on a value moved by one,
// which it must report, and the pixel comparison must tell the declaration's colour from the
// builtin's.
//
// THE CONSTANT-EXPRESSION LEG (#368, #578, Rule 13.3). WGSL evaluates a constant expression when
// it creates the shader, and Tint refuses some that have an answer at run time: a zero divisor, a
// shift amount past 31. A float converted to an integer saturates, so `u32(-1.0)` is a constant 0
// and `x / u32(V.x)` over a module `const V = vec4(-1., …)` divides by it. The writers settle
// each such operand (`src/core/passes/const-expr.ts`), and Tint says whether they were right:
//
//   1. The values leg below has a compute program, `const-exprs`, whose divisors and shift
//      amounts are those conversions, with the neighbours Tint accepts beside them. Tint
//      compiles it, WebGPU runs it, and the CPU oracle and WGSL's answers hold its values.
//   2. Its WGSL must hold no conversion that is still a divisor or a shift amount. The optimizer
//      hoists an expression used twice into a `let`, which Tint does not evaluate, so a program
//      that did could pass whether or not the writer settled it.
//   3. Its instrument: the operations as a writer must not emit them (`REFUSED_SPELLINGS`) go to
//      Tint, which must refuse each with the message recorded at the head of `const-expr.ts`.
//
// THE ENTRY-WRAPPER LEG (#612, Rule 3.5). An entry whose body returns early keeps a GLSL wrapper
// function that `main()` calls, and its name is one the writer generates. ANGLE refuses a name
// that holds `__`, which `main` (renamed `main_`) and every entry name that ends in `_` gave. The
// programs of `ENTRY_WRAPPER_SOURCES` are judged as examples are, on both compilers, and the
// leg's instrument is the old spelling `main__impl`, which ANGLE must refuse.
//
// THE MOVED-LOCAL LEG (change 0199, Rule 8.28). On GLSL ES 3.00 a struct or array local that a
// call takes as a place is a module-scope variable under a compiler name, and the callees read it
// by that name. The programs of `MOVED_LOCAL_SOURCES` are the proposal's representative program
// and three whose moved name would have met a varying, a writer's global or a callee's copy; they
// are judged as examples are, on both compilers.
//
// THE SHADOWED-CALL LEG (#1010, Rule 3.2). The module emits `Voice.shift(3)` as the call
// `Voice_shift(3u)`, and a parameter or a local may have that name. Both writers print a call by
// the bare name of its function, so Tint said `cannot use parameter 'Voice_shift' as call target`
// and ANGLE `'Voice_shift' : function name expected`, and an entry parameter of that name was
// `'Voice_shift' : redefinition` in GLSL, where it is a global `in`. The writers respell the
// parameter or the local (`src/core/passes/variable-names.ts`) and the entry parameter
// (`src/core/spelling-plan.ts`). The programs of `SHADOWED_CALL_SOURCES` are judged as examples
// are, on both compilers and on both tiers that draw, with the varying that shares an entry
// parameter's name linked across the two stages. Their instrument is the unfixed text, which
// Tint and ANGLE refused when it was measured (the pull request of #1010), and the cut arm.
// Two programs of the same list hold declarations of two kinds that get one emitted name (#2577):
// Tint said `redeclaration of 'A_K'` and ANGLE `'A_K' : redefinition` before the plan respelled one.
//
// THE OPEN-LOOP LEG (change 0136, Rules 7.5, 8.19, 13.3). A `for` that is not counted is an open
// loop, and an entry that writes no return type returns what its body says. The examples hold
// every loop counted and every return type written, so `OPEN_LOOP_SOURCE` holds the new shapes:
// one helper for each `for` header the change accepts (an empty header with a `break`, an `f32`
// counter, two declarations and comma updates with a `continue`, an assignment as the
// initializer, no initializer, no update, a bound the body writes, a condition that is not a
// comparison, an exit joined with another test, `!=` against a runtime bound, an update that is
// not a constant step, a shift, a member as the update), and entries with no return type, a
// struct literal and a bare result. They are judged as examples are, on Tint and on ANGLE.
//
// THE CONST-CALL LEG (#613, Rule 13.3). WGSL evaluates a builtin call whose arguments are all
// constant when it creates the shader, and Tint refuses one outside the builtin's domain or past
// the range of f32. The compiler must emit no such call (the bind of change 0156 in a function, the
// lift of change 0169 at module scope) and must pass their neighbours, so
// `CONST_CALL_NEIGHBOURS_SOURCE` is judged as an example is, on Tint and on ANGLE. The leg's instrument is the WGSL the writer emitted for the issue's programs before
// the fix (`CONST_CALL_REFUSED`), which Tint must refuse, each with its recorded message.
//
// THE CONST-BIND LEG (change 0156, Rule 11.27 and Rule 13.3). The pass that settles constant
// expressions binds one constant operand of an operation Tint would evaluate when it creates the
// shader and refuse to a `let`, and the operation is evaluated when the shader runs. Two programs
// are judged as an example is, on Tint and on ANGLE: one holds a helper form of each class of the
// proposal's scope table (D, R1, R2, M, B and the calls with no proof), the other the twelve
// directly written forms of #1876. `smoothstep` with equal edges is left out of both until its
// value is settled (change 0156, step 3), since Tint still refuses it. The leg's instrument is the
// WGSL the writer emitted for each class before the pass (`CONST_BIND_REFUSED`), which Tint must
// refuse, each with its recorded message.
//
// BOTH CORPORA. The sweep is `examples` (the curated `fn()` EDSL registry) followed by
// `shadeExamples` (the `"use typeshade"` `.shade.ts` files, compiled by `_shade.ts`). They
// are two authoring surfaces over ONE IR, so they are one list here: what this gate asks —
// does the emitted text compile — has the same answer shape for both, and a `.shade.ts`
// example that Tint rejects is exactly as broken as an EDSL one that does.
//
// Both run headless on SwiftShader, which is a real Vulkan / GL implementation in software:
// what it cannot stand in for is a GPU's rasterization and speed, and neither is measured
// here. Compile / validate / link is exactly the class SwiftShader is good for.
//
// WHY IT CANNOT BE VACUOUSLY GREEN (AGENTS.md#gate-discipline — validate the instrument against a
// known positive before believing a zero):
//
//   1. WebGPU MUST be reachable. `navigator.gpu` absent, no adapter, or no device is a
//      FAILURE of the gate, never a silent WGSL-less pass — the flags below are the four
//      that make WebGPU exist on SwiftShader, and the page is served from loopback because
//      `about:blank` is not a secure context and has no `navigator.gpu` at all.
//   2. Before any example is judged, each compiler is fed a shader that is NOT a program
//      (`fn broken( {`) and must REPORT it. A compiler that accepts garbage is a blind
//      instrument; the gate fails on it rather than trusting the 36 greens that follow.
//   3. A cut arm for the gate's own verification: `TYPESHADE_GATE_CUT=<example id>` corrupts
//      that example's emits before they reach the compilers, and the gate must then fail
//      NAMING that example and the backend. Never set in CI.
//
// Usage:  bun run gate:compile             (from the package root)
//         TYPESHADE_CHROMIUM=/path/to/headless_shell bun run gate:compile
//         — the executable is playwright's installed chromium-headless-shell unless named.
//
// Verifies: Rule 1.1, Rule 9.5, Rule 11.3, Rule 11.8, Rule 13.3 (docs/language-design.md; traced in reqs/).
import { emitModuleAt } from '../src/core/backends/wgsl.js';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { chromium } from 'playwright';
import { examples } from '../examples/index.js';
import { shadeExamples } from '../examples/_shade.js';
import { renderPairOf, type PipelineSpec } from './gate-render-pipeline.js';
import { proveKernels } from '../src/core/passes/parallel-loop.js';
import { lowerKernel, lowerKernelGl } from '../src/core/passes/kernel-lower.js';
import { buildGlCompute } from '../src/core/passes/gl-compute.js';
import { consoleBuffer, hasConsoleCall } from '../src/core/passes/console-buffer.js';
import { entryBundle } from './entry-calls.js';
import { ON_WEBGL2, PROGRAM_CASES } from './compute-case.js';
import type { EntryReport } from './entry-calls-page.js';
import { colours, differences, expectedFrame, FRAMES, type FrameName } from './render-case.js';
import { samplerPairFailures } from './sampler-pair-cases.js';
import {
  KERNEL_COLLECTION_CLOSURES,
  kernelClosureModule,
  kernelCollectionClosureModule,
} from './kernel-closure-cases.js';
import { kernelLengthFailures } from './kernel-length-cases.js';
import { bareUniformFailures } from './bare-uniform-cases.js';
import {
  uniformStructBlockFailures,
  uniformStructBlockInput,
  uniformStructBlocksInPage,
  type UniformStructBlockReport,
} from './uniform-struct-block-cases.js';
import { glslLibraryCases } from './glsl-library-cases.js';
import { hostSymbolCases } from './host-symbol-cases.js';
import {
  compile,
  compileModuleJs,
  emitGlslModule,
  emitModule,
  hostFeaturesFor,
  reflect,
  wgslBackend,
  type Capability,
} from '../src/index.js';
import type { ModuleDecl } from '../src/index.js';
import type { Expr } from '../src/core/ir/index.js';
import { mapChildren, mapStmtExpr } from '../src/core/ir/visit.js';
import { compileModule } from '../src/core/oracle.js';
import { predeclaredFunctionNames } from '../src/core/passes/rename-predeclared.js';
import {
  GLSL_ES300_BUILTIN_FUNCTIONS,
  GLSL_ES300_RESERVED,
  GLSL_WRITER_RESERVED,
  WGSL_PREDECLARED,
  WGSL_RESERVED,
} from '../src/core/reserved-words.js';
import { allKindsModule, type AllKindsNames } from '../src/core/testing/all-kinds-module.js';
import { spellingsOf, type TargetSpellings } from '../src/core/spelling-plan.js';

import { gateBrowserSettings, verifyGateGpu } from './gate-browser.js';
import { RECURSION_SOURCE } from './compile-gate-recursion.js';
import { CASE_SCOPE_SOURCES } from './compile-gate-case-scope.js';
import { DROPPED_VALUE_SOURCES } from './compile-gate-dropped-values.js';
import { LOOP_HEADER_SOURCES } from './compile-gate-loop-headers.js';
import { TEMPORARY_NAME_SOURCES } from './compile-gate-temporary-names.js';
import { HELPER_NAME_SOURCES, OVERRIDE_NAME_SOURCES } from './compile-gate-helper-names.js';
import { STORAGE_COPY_SOURCES } from './compile-gate-storage-copies.js';
import { WRITTEN_COUNTER_SOURCES } from './compile-gate-written-counter.js';
import { KERNEL_CALLBACK_WRITE_SOURCE } from './compile-gate-kernel-callback-writes.js';
import { KERNEL_HOST_LOCAL_SOURCE } from './compile-gate-kernel-host-locals.js';
import { mutantCorpus, mutantJobs, mutantVerdicts, type MutantInfo } from './mutant-arm.js';
import {
  CLASS_D_FORMS,
  CLASS_D_NEIGHBOURS,
  DIRECT_FORMS,
  HELPER_FORMS,
  NESTED_FORMS,
  type BoundForm,
} from '../src/testing/const-bind-sources.js';
import { compactJobs } from './compile-gate-compact.js';
import { hostLinkJobs } from './compile-gate-host-link.js';
import { MODULE_OBJECT_NAME_SOURCES } from './compile-gate-module-object-names.js';
import { rhiConformanceBundle, rhiConformanceVerdicts } from './rhi-conformance-arm.js';
import { hostCanvasBundle, hostCanvasVerdicts } from './host-canvas-arm.js';
import type { HostCanvasReport } from './host-canvas-cases.js';
import { hostLimitsBundle, hostLimitsVerdicts } from './host-limits-arm.js';
import { volumeBundle, volumeInput, volumeVerdicts } from './volume-arm.js';
import type { VolumeInput, VolumeReport } from './volume-cases.js';
import type { HostLimitsReport } from './host-limits-cases.js';
import type { RhiConformanceReport } from './rhi-conformance-page.js';
import {
  sharedLayoutInPage,
  sharedLayoutInput,
  sharedLayoutVerdicts,
  type SharedLayoutReport,
} from './shared-layout-arm.js';

interface Job {
  readonly id: string;
  readonly wgsl: string;
  /** Both stages, or `null` for a compute-only example: no GLSL text is emitted yet (Rule 10.5). */
  readonly glsl: { readonly vertex: string; readonly fragment: string } | null;
  /** The render pipeline to create from `wgsl`, or `null` with the reason in `pipelineSkip`. */
  readonly pipeline: PipelineSpec | null;
  readonly pipelineSkip: string;
  /** The WGSL the pipeline is made from, when it is not `wgsl`: a module with no vertex entry,
   *  drawn with the runtime's fullscreen vertex appended. */
  readonly pipelineWgsl?: string;
  /** Set for a job of the declared-names sweep, which is judged apart from the examples. */
  readonly sweep?: Sweep;
  /** Set for a spelling no writer emits, the instrument of the constant-expression leg: Tint must
   *  refuse it, and its message must contain this text. It is judged apart from the examples. */
  readonly refused?: string;
  /** Set for a GLSL spelling no writer emits, the instrument of the entry-wrapper leg: WebGL2 must
   *  refuse it, and its message must contain this text. It is judged apart from the examples. */
  readonly refusedGlsl?: string;
  /** Set for WGSL the writer emitted before #613, the instrument of the const-call leg: Tint must
   *  refuse it, and its message must contain this text. It is judged apart from the examples. */
  readonly refusedConst?: string;
  /** Set for WGSL the writer emitted before change 0156 for a constant operation, the instrument of
   *  the const-bind leg: Tint must refuse it, and its message must contain this text. It is judged
   *  apart from the examples. */
  readonly refusedBind?: string;
  /** Set for WGSL the writer emitted before change 0135 for a compute entry's user-defined input,
   *  the instrument of the entry-I/O leg: Tint must refuse it, and its message must contain this
   *  text. It is judged apart from the examples. */
  readonly refusedEntryIo?: string;
  /** Set for a job of the reserved-names leg (Proposal 0070, C10), judged apart from the examples. */
  readonly reserved?: Reserved;
  /** Set for a measurement of Proposal 0070's question Q1b: printed with its result, never judged. */
  readonly probe?: string;
  /** Set for a mutant of an example that `compile()` accepts (`scripts/mutant-arm.ts`), judged
   *  apart from the examples: Tint and WebGL2 must accept it, or `KNOWN_REFUSALS` lists it. */
  readonly mutant?: MutantInfo;
}

/** What a job of the declared-names sweep is: a function given `name`, in a subject module, emitted
 *  as the writer emits it (`renamed`, which the compilers must accept) or with its rename undone
 *  (`own-name`, the instrument, which they must refuse for a name they predeclare). */
interface Sweep {
  readonly name: string;
  readonly subject: 'compute' | 'graphics';
  readonly form: 'renamed' | 'own-name';
}

interface Verdict {
  readonly id: string;
  /** Compiler messages of type `error`; empty means the compiler accepted the program. */
  readonly wgslErrors: readonly string[];
  /** `null` when the example has no GLSL text yet; else the compile + link errors. */
  readonly glslErrors: readonly string[] | null;
  /** `null` when there is no render pair to build; else the pipeline-creation errors. */
  readonly pipelineErrors: readonly string[] | null;
}

interface PageReport {
  readonly adapter: string;
  /** The optional device features the corpus asked for and this adapter granted. */
  readonly granted: readonly string[];
  /** The ones it asked for and this adapter does not have — printed, never silently dropped. */
  readonly missing: readonly string[];
  /** The instrument check: did each compiler REPORT the deliberately broken shader? */
  readonly brokenWgslReported: boolean;
  readonly brokenGlslReported: boolean;
  /** The pipeline leg's own instrument: a pipeline that is invalid for a reason
   *  `createShaderModule` cannot see must be REPORTED, or the leg is blind. */
  readonly brokenPipelineReported: boolean;
  readonly verdicts: readonly Verdict[];
}

const CUT = process.env['TYPESHADE_GATE_CUT'] ?? '';

/** The cut arm: an emit that is no longer a program. Applied AFTER emission so the emitter
 *  itself is untouched — this severs the wire between "emitted" and "compiled", which is
 *  the wire the gate exists to watch. */
const corrupt = (text: string): string => `${text}\n/* cut */ fn broken( {`;

/** Everything the gate compiles: the EDSL registry, then the `"use typeshade"` corpus. */
const ALL_EXAMPLES = [...examples, ...shadeExamples];

// ── The render-pipeline leg (#155) ──
//
// WHAT IT ADDS, measured rather than assumed. The audit expected the stage rules to surface
// only at `createRenderPipeline`; on THIS SwiftShader build (2026-09-21) they do not — a vertex
// entry calling `textureSample` is reported by `createShaderModule` itself ("built-in cannot be
// used by vertex pipeline stage"), and so are all eight of the storage-texture stage gaps. The
// existing WGSL leg already sees that class, and the note is left here because the opposite
// claim is easy to re-derive from the spec and wrong.
//
// What the pipeline leg demonstrably adds is everything validated ABOUT a module rather than
// INSIDE it: the vertex state against the entry's `@location` inputs, and the colour targets
// against its outputs. That is a real class — a shader whose attributes no buffer supplies
// compiles and cannot draw — and it is the class the instrument check below exercises. A
// future driver that does defer the stage or uniformity errors to pipeline creation is then
// already covered, at no extra cost.
//
// WHAT IT NEEDS. A pipeline is more than a module: WebGPU validates the vertex state against
// the entry's `@location` inputs and the fragment targets against its outputs. Both are
// derived from the IR below rather than authored, so an example gains its pipeline arm by
// existing. An IO type with no format here yields `null` and a printed reason — never a
// silent skip, which would make the leg look bigger than it is.

/** Each example whose module makes a console call, as the WGSL `compile(src, { console: 'gpu' })`
 *  writes it (surface §66): a second program, with the `_console` buffer and its stores, that Tint
 *  reads on its own (Rule 11.9, Rule 13.3). */
const CONSOLE_EXAMPLES = ALL_EXAMPLES.filter((ex) => hasConsoleCall(ex.module)).map((ex) => ({
  ...ex,
  id: `${ex.id}+console`,
  module: consoleBuffer(ex.module).module,
  renderable: false,
}));

/** The vertex stage the runtime draws a kernel's WebGL2 program with (`core/host-kernel-gl.ts`). */
const KERNEL_VS = `#version 300 es
void main() {
  vec2 p = vec2(float((gl_VertexID << 1) & 2), float(gl_VertexID & 2));
  gl_Position = vec4(p * 2.0 - 1.0, 0.0, 1.0);
}
`;

/** The WGSL each kernel function of the corpus lowers to (change 0013): the `@compute` entries
 *  its call dispatches, which `emitModule` of the example itself leaves out. A function that
 *  runs on the CPU has none. A function that pushes has a second text too, which a call that
 *  passes a held length runs (change 0094), under `<example>#<function>+held`. A function whose
 *  loop folds inside a subgroup has the subgroup variant of each of its texts (change 0119),
 *  under `+subgroup`, which needs the `subgroups` feature: Tint reads it on a device that has
 *  the feature, and the leg records it as skipped on one that has not. */
function kernelJobs(): Job[] {
  return ALL_EXAMPLES.flatMap((ex) =>
    proveKernels(ex.module).flatMap((proof): Job[] => {
      const f = ex.module.funcs.find((x) => x.name === proof.fn)!;
      const plan = lowerKernel(f, ex.module, proof);
      if ('noGpu' in plan) return [];
      const id = `${ex.id}#${proof.fn}`;
      const wgsl = emitModule(plan.module);
      // The WebGL2 tier's program for the first loop, when the function has one (Rule 11.8):
      // the fragment lowering over the runtime's fullscreen triangle.
      const gl = lowerKernelGl(f, ex.module, proof);
      const glsl =
        'noWebgl2' in gl
          ? null
          : { vertex: KERNEL_VS, fragment: emitGlslModule(gl.loops[0]!.module, 'fragment') };
      // A function that takes a Map or a Set has no second text: its call runs a held length on
      // the CPU tier, as its face says.
      const held =
        plan.loops.some((l) => l.push !== undefined) &&
        plan.collections === undefined &&
        plan.lookups === undefined
          ? lowerKernel(f, ex.module, proof, { held: true })
          : undefined;
      const subgroup = (text: ModuleDecl | undefined, suffix: string, what: string): Job[] =>
        text === undefined
          ? []
          : [
              {
                id: `${id}${suffix}+subgroup`,
                wgsl: emitModule(text),
                glsl: null,
                pipeline: null,
                pipelineSkip: `the subgroup variant of ${what}, dispatched as compute`,
              },
            ];
      return [
        {
          id,
          wgsl: id === CUT ? corrupt(wgsl) : wgsl,
          glsl,
          pipeline: null,
          pipelineSkip: "a kernel function's loops, dispatched as compute",
        },
        ...subgroup(plan.subgroupModule, '', "a kernel function's loops"),
        ...(held !== undefined && !('noGpu' in held)
          ? [
              {
                id: `${id}+held`,
                wgsl: emitModule(held.module),
                glsl: null,
                pipeline: null,
                pipelineSkip:
                  "a kernel function's loops after a held length, dispatched as compute",
              },
              ...subgroup(
                held.subgroupModule,
                '+held',
                "a kernel function's loops after a held length",
              ),
            ]
          : []),
      ];
    }),
  );
}

/** Kernel functions whose loops run over a trip count the device holds (change 0094, part 1):
 *  the range entry of one invocation, the loop's entry that reads its start and trip count from
 *  the trip buffer's read-only binding, its writes guarded by the array's length, a range that
 *  reads a pushed array's length word, and an `i32` counter whose start the buffer holds as bits.
 *  No example has one until the example of the change's last stage, so the leg compiles these. */
const DEVICE_RANGE_SOURCE = `"use typeshade";
export function gather(count: array<u32>, list: array<u32>, xs: array<f32>, out: array<f32>): void {
  const n: u32 = count[0];
  for (let j: u32 = 0; j < n; j++) {
    out[j] = xs[list[j]];
  }
}
export function down(count: array<u32>, out: array<i32>, k: i32): void {
  for (let j: i32 = i32(count[0]) + k; j >= 0; j -= 3) {
    out[j] = j * 7;
  }
}
export function compact(xs: array<f32>, list: array<u32>, out: array<f32>): void {
  for (let i: u32 = 0; i < xs.length; i++) {
    if (xs[i] > 0.) {
      list.push(i);
    }
  }
  const m = list.length;
  for (let j: u32 = 0; j < m; j++) {
    out[j] = xs[list[j]] * 2.;
  }
}
export function chain(count: array<u32>, out: array<u32>, more: array<u32>, sums: array<u32>): void {
  for (let j: u32 = 0; j < count[0]; j++) {
    out[j] = j + 1;
  }
  for (let j: u32 = 0; j < out[0] + 2; j++) {
    more[j] = out[0] * 10 + j;
  }
  sums[0] = count[0];
}
`;

/** The WGSL of each function of {@link DEVICE_RANGE_SOURCE}, its second text when it pushes, and
 *  the WebGL2 program of each loop, under `device-range/<function>`. */
function deviceRangeJobs(): Job[] {
  const r = compile(DEVICE_RANGE_SOURCE, { fileName: 'device-range.shade.ts' });
  if (r.diagnostics.some((d) => d.category === 'error'))
    throw new Error(
      `compile-gate: the device-range source does not compile: ${r.diagnostics[0]!.message}`,
    );
  return proveKernels(r.module).flatMap((proof): Job[] => {
    const f = r.module.funcs.find((x) => x.name === proof.fn)!;
    const plan = lowerKernel(f, r.module, proof);
    if ('noGpu' in plan)
      throw new Error(`compile-gate: device-range/${proof.fn} runs on the CPU: ${plan.noGpu}`);
    if (plan.trips === undefined)
      throw new Error(`compile-gate: device-range/${proof.fn} has no range the device holds`);
    const id = `device-range/${proof.fn}`;
    const gl = lowerKernelGl(f, r.module, proof);
    const held = plan.loops.some((l) => l.push !== undefined)
      ? lowerKernel(f, r.module, proof, { held: true })
      : undefined;
    const skip = "a kernel function's loops over a device range, dispatched as compute";
    return [
      {
        id,
        wgsl: emitModule(plan.module),
        glsl:
          'noWebgl2' in gl
            ? null
            : { vertex: KERNEL_VS, fragment: emitGlslModule(gl.loops[0]!.module, 'fragment') },
        pipeline: null,
        pipelineSkip: skip,
      },
      ...('noWebgl2' in gl ? [] : gl.loops.slice(1)).map((l, j) => ({
        id: `${id}.gl${String(j + 1)}`,
        wgsl: emitModule(plan.module),
        glsl: { vertex: KERNEL_VS, fragment: emitGlslModule(l.module, 'fragment') },
        pipeline: null,
        pipelineSkip: skip,
      })),
      ...(held !== undefined && !('noGpu' in held)
        ? [
            {
              id: `${id}+held`,
              wgsl: emitModule(held.module),
              glsl: null,
              pipeline: null,
              pipelineSkip: skip,
            },
          ]
        : []),
    ];
  });
}

/** Kernel functions whose parameters are named like what the emitted text uses (#2052): a GLSL
 *  built-in function that a lifted constant or the data-texture reader calls, a constant of the
 *  module, and a helper of the writer. Each is a kernel of its own, so the leg judges its WGSL and
 *  the WebGL2 program of its loop, under `kernel-names/<function>`. */
const KERNEL_NAMES_SOURCE = `"use typeshade";
const K: f32 = sqrt(-1.);
const MC: f32 = 2.;
const _dispatch: f32 = 3.;
export function sqrtArray(out: array<f32>, sqrt: array<f32>): void {
  for (let i: u32 = 0; i < out.length; i++) { out[i] = sqrt[i] + K; }
}
export function mixArray(out: array<f32>, mix: array<f32>): void {
  for (let i: u32 = 0; i < out.length; i++) { out[i] = mix[i] + K; }
}
export function fetchArray(out: array<f32>, texelFetch: array<f32>): void {
  for (let i: u32 = 0; i < out.length; i++) { out[i] = texelFetch[i] + K; }
}
export function mixScalar(out: array<f32>, mix: f32): void {
  for (let i: u32 = 0; i < out.length; i++) { out[i] = mix + K; }
}
export function constArray(out: array<f32>, MC: array<f32>): void {
  for (let i: u32 = 0; i < out.length; i++) { out[i] = MC[i] + K; }
}
export function writerArray(out: array<f32>, _sfetch: array<f32>): void {
  for (let i: u32 = 0; i < out.length; i++) { out[i] = _sfetch[i] + K; }
}
export function underscoreArray(out: array<f32>, _x: array<f32>): void {
  for (let i: u32 = 0; i < out.length; i++) { out[i] = _x[i] + K; }
}
export function underscoreScalar(out: array<f32>, _k: f32): void {
  for (let i: u32 = 0; i < out.length; i++) { out[i] = _k + K; }
}
export function dispatchConstant(out: array<f32>, a: array<f32>): void {
  for (let i: u32 = 0; i < out.length; i++) { out[i] = a[i] * _dispatch; }
}
export function localEntryName(out: array<f32>, a: array<f32>): void {
  let _live: f32 = 2.;
  for (let i: u32 = 0; i < out.length; i++) { let _k = a[i] * _live; out[i] = _k + 1.; }
}
export function pushLocalName(a: array<f32>, out: array<f32>): void {
  for (let i: u32 = 0; i < a.length; i++) { let _p = a[i] * 2.; if (_p > 4.) { out.push(_p); } }
}
`;
const KERNEL_NAMES_WGSL_ONLY: ReadonlySet<string> = new Set([
  'foldedByWriter',
  'testedByWriter',
  'foundByWriter',
  'pushLocalName',
  ...KERNEL_COLLECTION_CLOSURES,
]);

/** The WGSL of each function of a kernel source, and the WebGL2 program of its loop for each
 *  function but those of `KERNEL_NAMES_WGSL_ONLY`: {@link KERNEL_NAMES_SOURCE} under
 *  `kernel-names/`, and {@link KERNEL_HOST_LOCAL_SOURCE} under `kernel-host-locals/`. */
function kernelSourceJobs(group: string, source: string): Job[] {
  const r = compile(source, { fileName: `${group}.shade.ts` });
  if (r.diagnostics.some((d) => d.category === 'error'))
    throw new Error(
      `compile-gate: the ${group} source does not compile: ${r.diagnostics[0]!.message}`,
    );
  return kernelTextJobs(group, r.module);
}

/** The WGSL and the WebGL2 program of each kernel function of `m`, under `<group>/<function>`. */
function kernelTextJobs(group: string, m: ModuleDecl): Job[] {
  return proveKernels(m).map((proof): Job => {
    const f = m.funcs.find((x) => x.name === proof.fn)!;
    const plan = lowerKernel(f, m, proof);
    const gl = lowerKernelGl(f, m, proof);
    const wgslOnly = KERNEL_NAMES_WGSL_ONLY.has(proof.fn);
    if ('noGpu' in plan || ('noWebgl2' in gl && !wgslOnly))
      throw new Error(`compile-gate: ${group}/${proof.fn} has no GPU or WebGL2 text`);
    return {
      id: `${group}/${proof.fn}`,
      wgsl: emitModule(plan.module),
      glsl:
        'noWebgl2' in gl
          ? null
          : { vertex: KERNEL_VS, fragment: emitGlslModule(gl.loops[0]!.module, 'fragment') },
      pipeline: null,
      pipelineSkip: "a kernel function's loops, dispatched as compute",
    };
  });
}

const PASS_PROGRAM_SOURCES: readonly { readonly id: string; readonly source: string }[] = [
  {
    id: 'pass-program/bare uniform with a leading underscore',
    source: `"use typeshade";
declare const _scale: uniform<f32>;
declare const __bias: uniform<f32>;
declare const out: storage<array<f32>, "read_write">;
@compute([8, 1, 1]) export function cs(gid: builtin<"global_invocation_id">): void {
  out[gid.x] = f32(gid.x) * _scale + __bias;
}
`,
  },
  {
    id: 'pass-program/workgroup size that names a respelled constant and override',
    source: `"use typeshade";
const as: u32 = 8;
const active: override<u32> = 4;
declare const out: storage<array<f32>, "read_write">;
@compute([as, active]) export function cs(gid: builtin<"global_invocation_id">): void {
  out[gid.x] = f32(gid.x);
}
`,
  },
];

const OVERRIDE_LENGTH_SOURCE = `"use typeshade";
const n: override<u32> = 2;
declare const out: storage<array<f32>, "read_write">;
let w: workgroup<array<f32, n>>;
@compute([1]) export function cs(): void {
  w.fill(4.);
  let k: u32 = 1;
  k += w.length;
  for (let i = 0; i < w.length; i++) { out[0] += w[i]; }
  for (const x of w) { out[1] += x; }
  out[2] = w.reduce((a, b) => a + b, 0.) + max(w) + w[w.length - 1];
  out[3] = f32(w.length) + f32(w.indexOf(4.)) + f32(k);
}
`;

function overrideLengthJobs(): Job[] {
  const c = compile(OVERRIDE_LENGTH_SOURCE, { fileName: 'override-length.shade.ts' });
  const errors = c.diagnostics.filter((d) => d.category === 'error');
  if (errors.length > 0)
    throw new Error(`compile-gate: override-length does not compile: ${errors[0]!.message}`);
  return (['O0', 'O2'] as const).map((level): Job => ({
    id: `override-length/${level}`,
    wgsl: emitModuleAt(c.module, level),
    glsl: null,
    pipeline: null,
    pipelineSkip: 'a compute entry with workgroup memory',
  }));
}

/** The WGSL of each compute entry of {@link PASS_PROGRAM_SOURCES} and the vertex stage of its
 *  WebGL2 pass program (#2103). Its block names are what the host passes to
 *  `getUniformBlockIndex`, so ANGLE judges each one. */
function passProgramJobs(): Job[] {
  return PASS_PROGRAM_SOURCES.map(({ id, source }): Job => {
    const c = compile(source, { fileName: 'pass-program.shade.ts' });
    const errors = c.diagnostics.filter((d) => d.category === 'error');
    if (errors.length > 0)
      throw new Error(`compile-gate: ${id} does not compile: ${errors[0]!.message}`);
    const program = buildGlCompute(c.module, 'cs');
    return {
      id,
      wgsl: emitModule(c.module),
      glsl: { vertex: program.vertex, fragment: PASS_PROGRAM_FS },
      pipeline: null,
      pipelineSkip: "a compute entry's WebGL2 pass program",
    };
  });
}

function glslLibraryJobs(): Job[] {
  return glslLibraryCases().map((c): Job => ({
    id: c.id,
    wgsl: c.wgsl,
    glsl: { vertex: c.vertex, fragment: c.fragment },
    pipeline: null,
    pipelineSkip: 'a helper module pasted into a host shader (change 0176)',
  }));
}

function hostSymbolJobs(): Job[] {
  return hostSymbolCases().map((c): Job => ({
    id: c.id,
    wgsl: c.wgsl,
    glsl: { vertex: c.vertex, fragment: c.fragment },
    pipeline: null,
    pipelineSkip: "a module joined with the host's own shader text (change 0209)",
  }));
}

const PASS_PROGRAM_FS = `#version 300 es
precision highp float;
out vec4 c;
void main() { c = vec4(0.0); }
`;

/** Every pass of an example drawn in several (change 0026), as an example of its own under
 *  `<example>.<pass>`. A pass is drawn, so it has a GLSL ES 3.00 form. */
const PASS_EXAMPLES = ALL_EXAMPLES.flatMap((ex) =>
  (ex.passes ?? []).map((pass) => ({
    id: `${ex.id}.${pass.name}`,
    module: pass.module,
    renderable: true,
  })),
);

// ── The declared-names leg (change 0029, Rule 9.5) ──

/** A module that declares and calls `fract`, `sqrt`, `exp2` and `f32`, beside the builtins of the
 *  same names: `random()` expands to a call of the builtin `fract`, `Math.sqrt` is the builtin `sqrt`,
 *  and `Math.fround` of an integer is the builtin conversion `f32`, which a call of `f32` is not
 *  beside the declaration (Rule 9.5, change 0206). */
const DECLARED_NAMES_SOURCE = `"use typeshade";
function fract(x: f32): f32 { return x - floor(x) + 0.5; }
function sqrt(x: f32): f32 { return x * x; }
function exp2(x: f32): f32 { return x * 3.; }
function f32(x: f32): f32 { return x * 0.5; }
interface VsOut {
  pos: builtin<"position">;
  uv: location<0, vec2>;
}
interface Color {
  color: location<0, vec4>;
}
@vertex export function vs(i: builtin<"vertex_index">): VsOut {
  const x = Math.fround(i) * 0.25;
  return { pos: vec4(fract(x), sqrt(x), 0., 1.), uv: vec2(exp2(x), x) };
}
@fragment export function fs(v: VsOut): Color {
  const a = fract(v.uv.x) + sqrt(v.uv.y) + exp2(v.uv.x);
  const h = random(v.uv.x) + Math.sqrt(v.uv.y);
  return { color: vec4(a, h, f32(3), 1.) };
}
`;

/** `declared-names`, judged as an example is. */
const DECLARED_NAMES_EXAMPLES = ((): { id: string; module: ModuleDecl; renderable: boolean }[] => {
  const c = compile(DECLARED_NAMES_SOURCE);
  const errors = c.diagnostics.filter((d) => d.category === 'error');
  if (errors.length > 0) {
    throw new Error(`the declared-names example does not compile: ${errors[0]!.message}`);
  }
  return [{ id: 'declared-names', module: c.module, renderable: true }];
})();

/** The function each subject module declares and calls, which the sweep gives every name. */
const SUBJECT_FN = 'subject';

/** Calls of builtins over two floats `x` and `y`, one for each name of a family a declared function
 *  could hide. Both subjects make them, and each is a name the emitted text spells. */
const FLOAT_CALLS: readonly string[] = [
  ...[
    'abs',
    'acos',
    'asin',
    'atan',
    'ceil',
    'cos',
    'cosh',
    'degrees',
    'exp',
    'exp2',
    'floor',
    'fract',
    'inverseSqrt',
    'log',
    'log2',
    'radians',
    'round',
    'saturate',
    'sign',
    'sin',
    'sinh',
    'sqrt',
    'tan',
    'tanh',
    'trunc',
  ].map((n) => `${n}(x)`),
  ...['atan2', 'max', 'min', 'step'].map((n) => `${n}(x, y)`),
  'x ** y',
  ...['clamp', 'fma', 'mix', 'smoothstep'].map((n) => `${n}(x, y, 0.5)`),
  'length(vec2(x, y))',
  'normalize(vec2(x, y)).x',
  'dot(vec2(x, y), vec2(y, x))',
  'distance(vec2(x, y), vec2(y, x))',
  'reflect(vec2(x, y), vec2(0., 1.)).x',
  'cross(vec3(x, y, 1.), vec3(y, x, 1.)).x',
  'random(x)',
];

/** The compute subject's own calls: the bit, packing, integer, matrix and selection builtins,
 *  which read `bits`, `i` and `m` of its body. */
const COMPUTE_CALLS: readonly string[] = [
  'f32(countOneBits(bits))',
  'f32(countLeadingZeros(bits))',
  'f32(countTrailingZeros(bits))',
  'f32(firstLeadingBit(bits))',
  'f32(firstTrailingBit(bits))',
  'f32(reverseBits(bits) & 1)',
  'f32(extractBits(bits, 2, 3))',
  'f32(insertBits(bits, 5, 1, 3))',
  'f32(pack4x8unorm(vec4(x, y, x, y)))',
  'unpack4x8unorm(bits).x',
  'f32(pack2x16float(vec2(x, y)))',
  'unpack2x16float(bits).x',
  'f32(abs(i))',
  'f32(min(i, 3))',
  'f32(max(i, 3))',
  'f32(clamp(i, 0, 3))',
  'determinant(m)',
  'select(x, y, x > y)',
  'ldexp(x, 2)',
  'quantizeToF16(x)',
  'faceForward(vec2(x, y), vec2(y, x), vec2(x, x)).x',
  'refract(vec2(x, y), vec2(0., 1.), 0.5).x',
];

/** The graphics subject's own calls: the derivatives and the implicit-level texture reads, which
 *  only a fragment entry may make. */
const GRAPHICS_CALLS: readonly string[] = [
  'dpdx(x)',
  'dpdy(x)',
  'fwidth(x)',
  'textureSample(image, smp, vec2(x, y)).x',
  'textureSampleLevel(image, smp, vec2(x, y), 0.).x',
  'textureLoad(image, vec2i(1, 1), 0).x',
  'f32(textureDimensions(image).x)',
];

/** `total = total + …;` lines of six calls each. One long sum is a compile-time cliff of the
 *  front end, which grows with the length of the chain. */
const sumLines = (calls: readonly string[]): string =>
  Array.from(
    { length: Math.ceil(calls.length / 6) },
    (_, k) => `  total = total + ${calls.slice(k * 6, k * 6 + 6).join(' + ')};`,
  ).join('\n');

/** A compute entry written on what WGSL predeclares: its types, its address spaces and access
 *  modes, its texel formats, its atomics, textures and builtin functions. */
const COMPUTE_SUBJECT = `"use typeshade";
class Body {
  at: vec2;
  vel: vec2;
  step(dt: f32): void {
    this.at = this.at + this.vel * dt;
  }
}
class Summary {
  count: atomic<u32>;
}
class Params {
  world: mat4;
  tint: vec4;
  scale: f32;
  steps: i32;
  flags: u32;
}
declare const params: uniform<Params>;
declare const src: storage<array<f32>>;
declare const dst: storage<array<f32>, "read_write">;
declare const bins: storage<array<atomic<u32>>, "read_write">;
declare const summary: storage<Summary, "read_write">;
declare const image: texture_2d<f32>;
declare const smp: sampler;
declare const shot: texture_storage_2d<"rgba8unorm", "write">;
declare const acc: texture_storage_2d<"r32float", "read_write">;
declare const vol: texture_storage_3d<"rgba16float", "write">;
declare const heat: texture_storage_3d<"r32float", "read_write">;
let tile: workgroup<array<f32, 64>>;
let calls: u32;
function ${SUBJECT_FN}(x: f32): f32 {
  let s = x;
  for (let k = 0; k < 2; k++) {
    s = s + 0.25;
  }
  return s + 0.5;
}
@compute([64, 1, 1]) export function main(
  gid: builtin<"global_invocation_id">,
  lid: builtin<"local_invocation_id">,
): void {
  if (gid.x >= src.length) {
    return;
  }
  let body: Body = { at: vec2(0., 0.), vel: vec2(1., 2.) };
  body.step(params.scale);
  calls = calls + 1;
  tile[lid.x] = src[gid.x];
  const flag: bool = params.flags > 1 && params.steps > 0;
  const world = params.world * params.tint;
  const uv = vec2(f32(gid.x) / 64., 0.5);
  const c = textureSampleLevel(image, smp, uv, 0.);
  textureStore(shot, vec2i(i32(gid.x), 0), c);
  const r = textureLoad(acc, vec2i(0, 0));
  const depth = textureDimensions(vol).z;
  textureStore(vol, gid, c);
  textureStore(heat, vec3i(gid), textureLoad(heat, gid) + vec4(f32(depth)));
  const x = tile[lid.x] + body.at.x;
  const y = world.x + r.x;
  const bits = gid.x;
  const i = i32(gid.x);
  const m = mat2(x, y, y, x);
  let total = ${SUBJECT_FN}(0.25) + f32(atomicAdd(bins[0], 1)) + f32(atomicAdd(summary.count, 1));
  total = total + f32(calls) + (flag ? 1. : 0.);
${sumLines([...FLOAT_CALLS, ...COMPUTE_CALLS])}
  dst[gid.x] = total;
}
`;

/** A vertex and a fragment entry written on what both targets have, so GLSL ES 3.00 has a program
 *  for it. */
const GRAPHICS_SUBJECT = `"use typeshade";
declare const image: texture_2d<f32>;
declare const smp: sampler;
function ${SUBJECT_FN}(x: f32): f32 {
  let s = x;
  for (let k = 0; k < 2; k++) {
    s = s + 0.25;
  }
  return s + 0.5;
}
interface VsOut {
  pos: builtin<"position">;
  uv: location<0, vec2>;
}
interface Color {
  color: location<0, vec4>;
}
@vertex export function vs(i: builtin<"vertex_index">): VsOut {
  const x = f32(i) * 0.25;
  let s = ${SUBJECT_FN}(x);
  s = s + abs(x) + sin(x) + fract(x) + mix(x, 1., 0.5);
  return { pos: vec4(s, 0., 0., 1.), uv: vec2(x, x) };
}
@fragment export function fs(v: VsOut): Color {
  const x = v.uv.x;
  const y = v.uv.y;
  let total = ${SUBJECT_FN}(0.25);
${sumLines([...FLOAT_CALLS, ...GRAPHICS_CALLS])}
  return { color: vec4(total, total, total, 1.) };
}
`;

/** `m` with its function `from` named `to`, and every call through it (`declRef`) with it. A call
 *  of the builtin `to` that the module already makes has no `declRef` and is left as it is, which
 *  is the state the front end leaves a module in when a function is declared under a builtin's
 *  name (Rule 9.5). */
function withFunctionNamed(m: ModuleDecl, from: string, to: string): ModuleDecl {
  const rename = (e: Expr): Expr =>
    mapChildren(
      e.op === 'call' && e.declRef !== undefined && e.fn === from ? { ...e, fn: to } : e,
      rename,
    );
  return {
    ...m,
    funcs: m.funcs.map((f) => ({
      ...f,
      name: f.name === from ? to : f.name,
      body: f.body.map((st) => mapStmtExpr(st, rename)),
    })),
  };
}

/** `text` with a writer's rename undone: the declaration and its calls under `name` itself. */
const ownName = (text: string, name: string): string =>
  text.replace(new RegExp(`\\b${name}_(?=\\()`, 'g'), name);

/** The two subject modules, compiled. */
function subjectModules(): Record<Sweep['subject'], ModuleDecl> {
  const build = (source: string, what: string): ModuleDecl => {
    const c = compile(source);
    const errors = c.diagnostics.filter((d) => d.category === 'error');
    if (errors.length > 0) {
      throw new Error(
        `the ${what} subject of the declared-names leg does not compile: ${errors[0]!.message}`,
      );
    }
    return c.module;
  };
  return {
    compute: build(COMPUTE_SUBJECT, 'compute'),
    graphics: build(GRAPHICS_SUBJECT, 'graphics'),
  };
}

/** Every name a writer renames a function away from: what its target predeclares, and the id of
 *  each builtin the IR carries. */
const renamedNames = (): string[] =>
  [...new Set([...predeclaredFunctionNames('wgsl'), ...predeclaredFunctionNames('glsl')])].sort();

/** Whether `name` could be a function's name at all: the registry holds ids that are operators
 *  (`~`), which no function is named. */
const isIdentifier = (name: string): boolean => /^[A-Za-z_][A-Za-z0-9_]*$/.test(name);

/** The sweep: each subject with its function given each name, as the writers emit it, and again,
 *  for the names a target predeclares, with the rename undone. */
function declaredNamesJobs(): Job[] {
  const subjects = subjectModules();
  const out: Job[] = [];
  for (const name of renamedNames().filter(isIdentifier)) {
    for (const subject of ['compute', 'graphics'] as const) {
      const m = withFunctionNamed(subjects[subject], SUBJECT_FN, name);
      const wgsl = emitModule(m);
      const glsl =
        subject === 'graphics'
          ? { vertex: emitGlslModule(m, 'vertex'), fragment: emitGlslModule(m, 'fragment') }
          : null;
      const add = (id: string, form: Sweep['form'], w: string, g: typeof glsl): void => {
        out.push({
          id,
          wgsl: id === CUT ? corrupt(w) : w,
          glsl:
            g !== null && id === CUT
              ? { vertex: corrupt(g.vertex), fragment: corrupt(g.fragment) }
              : g,
          pipeline: null,
          pipelineSkip: 'a name of the declared-names sweep',
          sweep: { name, subject, form },
        });
      };
      add(`declared-names/${subject}/${name}`, 'renamed', wgsl, glsl);
      if (WGSL_PREDECLARED.has(name) || GLSL_ES300_BUILTIN_FUNCTIONS.has(name)) {
        add(
          `declared-names/${subject}/${name}/own-name`,
          'own-name',
          ownName(wgsl, name),
          glsl === null
            ? null
            : { vertex: ownName(glsl.vertex, name), fragment: ownName(glsl.fragment, name) },
        );
      }
    }
  }
  return out;
}

// ── The entry-wrapper leg (#612, Rule 3.5) ──

/** A render pair whose entry `name` (of `stage`) returns early, so its GLSL keeps the wrapper. A
 *  `helper` of the wrapper's own name is the neighbour that the wrapper must keep clear of. */
const wrapperSource = (stage: 'vertex' | 'fragment', name: string, helper = false): string => {
  const vs = stage === 'vertex' ? name : 'vs';
  const fs = stage === 'fragment' ? name : 'fs';
  return `"use typeshade";
${helper ? 'function fs_impl(uv: vec2): vec4 { return vec4(uv, 0., 1.); }' : ''}
interface VsOut {
  pos: builtin<"position">;
  uv: location<0, vec2>;
}
@vertex export function ${vs}(i: builtin<"vertex_index">): VsOut {
  const x = f32(i) * 0.5;
${stage === 'vertex' ? '  if (i > u32(2)) {\n    return { pos: vec4(0., 0., 0., 1.), uv: vec2(0., 0.) };\n  }' : ''}
  return { pos: vec4(x, x, 0., 1.), uv: vec2(x, x) };
}
@fragment export function ${fs}(uv: location<0, vec2>): vec4 {
${stage === 'fragment' ? '  if (uv.x > 0.5) {\n    return vec4(1., 0., 0., 1.);\n  }' : ''}
  return ${helper ? 'fs_impl(uv)' : 'vec4(0., 0., 1., 1.)'};
}
`;
};

/** A render pair whose fragment ends every path in a `return` or a `discard`, the one-sided forms
 *  that a program has one meaning for: the editor takes them, and the lowering ends each function
 *  with the return of a zero value, since Tint reads a `discard` as a statement that falls
 *  through (`missing return at end of function`). */
const DISCARD_ENDED_BODIES: readonly { readonly id: string; readonly body: string }[] = [
  {
    id: 'discard in else',
    body: 'if (uv.x > 0.5) { discard; } else { return vec4(1., 0., 0., 1.); }',
  },
  { id: 'discard last', body: 'if (uv.x > 0.5) { return vec4(1., 0., 0., 1.); } discard;' },
  {
    id: 'discard in a switch default',
    body: 'switch (i32(uv.x * 4.)) { case 0: { return vec4(1., 0., 0., 1.); } default: { discard; } }',
  },
];

const discardEndedSource = (body: string): string => `"use typeshade";
interface VsOut {
  pos: builtin<"position">;
  uv: location<0, vec2>;
}
@vertex export function vs(i: builtin<"vertex_index">): VsOut {
  const x = f32(i) * 0.5;
  return { pos: vec4(x, x, 0., 1.), uv: vec2(x, x) };
}
@fragment export function fs(uv: location<0, vec2>): vec4 {
  ${body}
}
`;

/** Functions that end in a loop that never exits (change 0136, Rule 12.6, OD-13). Tint refuses
 *  `for (…; true; …)` at the end of a function with no return after it, and WebGL2 refuses a loop
 *  that nothing leaves, so the lowering closes such a function with a return of the zero value.
 *  `renderable` is false for a loop that a constant leaves with no exit: ANGLE says "Infinite loop
 *  detected" (the same on `main`), and Tint takes the emit. */
const ENDLESS_LOOP_BODIES: readonly {
  readonly id: string;
  readonly body: string;
  readonly renderable: boolean;
}[] = [
  { id: 'while-true return', body: 'while (true) { return x; }', renderable: true },
  { id: 'for-empty return', body: 'for (;;) { return x; }', renderable: true },
  {
    id: 'while-true return on a path',
    body: 'while (true) { if (x > 1.) { return x; } }',
    renderable: true,
  },
  {
    id: 'while-true break then return',
    body: 'let i = 0; while (true) { i++; if (i > 3) { break; } } return x;',
    renderable: true,
  },
  {
    id: 'counted for, trailing return',
    body: 'for (let i = 0; i < 4; i++) { if (x > 1.) { return x; } } return 0.;',
    renderable: true,
  },
  {
    id: 'inner break only',
    body: 'while (true) { for (let i = 0; i < 2; i++) { if (x > 1.) { break; } } return x; }',
    renderable: true,
  },
  {
    id: 'folded: return under if (false), return after',
    body: 'while (true) { if (false) { return x; } } return 0.;',
    renderable: false,
  },
  {
    id: 'folded: break under a false constant, return after',
    body: 'const c = false; while (true) { if (c) { break; } } return 0.;',
    renderable: false,
  },
  {
    id: 'folded: return under if (false), none after',
    body: 'while (true) { if (false) { return x; } }',
    renderable: false,
  },
  {
    id: 'folded: return under a false comparison, none after',
    body: 'while (true) { if (1. > 2.) { return x; } }',
    renderable: false,
  },
];

const ENDLESS_LOOP_EXAMPLES = ENDLESS_LOOP_BODIES.map(({ id, body, renderable }) => {
  const c = compile(`"use typeshade";
function f(x: f32): f32 { ${body} }
${discardEndedSource('return vec4(f(uv.x), 0., 0., 1.);').split('\n').slice(1).join('\n')}`);
  const errors = c.diagnostics.filter((d) => d.category === 'error');
  if (errors.length > 0)
    throw new Error(`endless-loop/${id} does not compile: ${errors[0]!.message}`);
  return { id: `endless-loop/${id}`, module: c.module, renderable };
});

/** The programs of #612 and their neighbours: `main` and `fs_` gave `main__impl` and `fs__impl`,
 *  `fs` is the name that always worked, and `fs` beside a helper `fs_impl` gave two definitions. */
const ENTRY_WRAPPER_SOURCES: readonly { readonly id: string; readonly source: string }[] = [
  { id: 'entry-wrapper/fragment main', source: wrapperSource('fragment', 'main') },
  { id: 'entry-wrapper/fragment fs_', source: wrapperSource('fragment', 'fs_') },
  { id: 'entry-wrapper/fragment fs', source: wrapperSource('fragment', 'fs') },
  {
    id: 'entry-wrapper/fragment fs, helper fs_impl',
    source: wrapperSource('fragment', 'fs', true),
  },
  { id: 'entry-wrapper/vertex main', source: wrapperSource('vertex', 'main') },
  ...DISCARD_ENDED_BODIES.map(({ id, body }) => ({
    id: `entry-wrapper/fragment ${id}`,
    source: discardEndedSource(body),
  })),
];

const MOVED_LOCAL_ACC = `class Acc {
  v: array<f32, 16>;
  add(i: u32, x: f32) { this.v[i] = this.v[i] + x; }
  sum(): f32 { let s = 0.; for (let i: u32 = 0; i < 16; i++) s += this.v[i]; return s; }
}`;

const MOVED_LOCAL_SOURCES: readonly { readonly id: string; readonly source: string }[] = [
  {
    id: 'moved-local/the program of change 0199',
    source: `"use typeshade";
${MOVED_LOCAL_ACC}
interface VsOut { pos: builtin<"position">; uv: location<0, vec2>; }
@vertex export function vs(vi: builtin<"vertex_index">): VsOut {
  return { pos: vec4(0., 0., 0., 1.), uv: vec2(0., 0.) };
}
@fragment export function fs(p: builtin<"position">): location<0, vec4> {
  const acc = new Acc();
  for (let i: u32 = 0; i < 32; i++) acc.add(i % 16, f32(i) * p.x);
  return vec4(acc.sum(), 0., 0., 1.);
}`,
  },
  {
    id: 'moved-local/a varying of the moved name',
    source: `"use typeshade";
${MOVED_LOCAL_ACC}
function run(x: f32): f32 { const a = new Acc(); a.add(1, x); a.add(2, x); return a.sum(); }
interface VsOut { pos: builtin<"position">; run_a: location<0, f32>; }
@vertex export function vs(vi: builtin<"vertex_index">): VsOut {
  return { pos: vec4(0., 0., 0., 1.), run_a: run(f32(vi)) };
}
@fragment export function fs(v: VsOut): location<0, vec4> { return vec4(run(v.run_a), 0., 0., 1.); }`,
  },
  {
    id: 'moved-local/a writer global of the moved name',
    source: `"use typeshade";
${MOVED_LOCAL_ACC}
function typeshade(x: f32): f32 { const first_instance = new Acc(); first_instance.add(1, x); return first_instance.sum(); }
interface VsOut { pos: builtin<"position">; w: location<0, f32>; }
@vertex export function vs(ii: builtin<"instance_index">): VsOut {
  return { pos: vec4(0., 0., 0., 1.), w: typeshade(f32(ii)) };
}
@fragment export function fs(v: VsOut): location<0, vec4> { return vec4(v.w, 0., 0., 1.); }`,
  },
  {
    id: 'moved-local/a copy of the moved name',
    source: `"use typeshade";
${MOVED_LOCAL_ACC}
function foo_bar(q: Acc, n: u32): f32 { let s = 0.; for (let k: u32 = 0; k < n; k++) s += q.v[k % 16] * f32(k); return s; }
function foo(x: f32): f32 { const bar_run_a = new Acc(); bar_run_a.add(0, x); bar_run_a.add(1, x); return foo_bar(bar_run_a, u32(x * 8.)); }
function run(x: f32): f32 { const a = new Acc(); a.add(0, x); a.add(2, x); return foo_bar(a, u32(x * 8.)) + foo(x); }
interface VsOut { pos: builtin<"position">; uv: location<0, vec2>; }
@vertex export function vs(vi: builtin<"vertex_index">): VsOut {
  return { pos: vec4(0., 0., 0., 1.), uv: vec2(0., 0.) };
}
@fragment export function fs(v: VsOut): location<0, vec4> { return vec4(run(v.uv.x), 0., 0., 1.); }`,
  },
];

/** The moved-local programs, judged as examples are. */
const MOVED_LOCAL_EXAMPLES = MOVED_LOCAL_SOURCES.map(({ id, source }) => {
  const c = compile(source);
  const errors = c.diagnostics.filter((d) => d.category === 'error');
  if (errors.length > 0) throw new Error(`${id} does not compile: ${errors[0]!.message}`);
  return { id, module: c.module, renderable: true };
});

/** The entry-wrapper programs, judged as examples are. */
const ENTRY_WRAPPER_EXAMPLES = ENTRY_WRAPPER_SOURCES.map(({ id, source }) => {
  const c = compile(source);
  const errors = c.diagnostics.filter((d) => d.category === 'error');
  if (errors.length > 0) throw new Error(`${id} does not compile: ${errors[0]!.message}`);
  return { id, module: c.module, renderable: true };
});

/** The leg's instrument: the fragment `main` as the writer spelled it before #612, which ANGLE
 *  must refuse with the message of GLSL ES 3.00 §3.8. */
function wrapperSpellingJobs(): Job[] {
  const ex = ENTRY_WRAPPER_EXAMPLES[0]!;
  const fragment = emitGlslModule(ex.module, 'fragment');
  return [
    {
      id: 'entry-wrapper/refused: main__impl',
      wgsl: emitModule(ex.module),
      glsl: {
        vertex: emitGlslModule(ex.module, 'vertex'),
        fragment: fragment.replaceAll('main_impl', 'main__impl'),
      },
      pipeline: null,
      pipelineSkip: 'a spelling the entry-wrapper leg hands WebGL2 to refuse',
      refusedGlsl: 'identifiers containing two consecutive underscores (__) are reserved',
    },
  ];
}

/** Print the entry-wrapper leg's instrument; the number of failures. */
function entryWrapperVerdicts(all: readonly Job[], verdicts: readonly Verdict[]): number {
  const byId = new Map(verdicts.map((v) => [v.id, v] as const));
  const spellings = all.filter((j) => j.refusedGlsl !== undefined);
  let failures = 0;
  for (const job of spellings) {
    const errors = byId.get(job.id)?.glslErrors ?? [];
    if (!job.glsl?.fragment.includes('main__impl')) {
      failures += 1;
      console.error(`FAIL instrument: ${job.id}  the text holds no main__impl to refuse`);
    } else if (errors.some((e) => e.includes(job.refusedGlsl!))) {
      console.log(
        `instrument: WebGL2 refused main__impl ("${job.refusedGlsl!}") — the entry-wrapper leg can fail`,
      );
    } else {
      failures += 1;
      console.error(
        `FAIL instrument: ${job.id}  WebGL2 ${errors.length === 0 ? 'accepted it' : `said ${errors[0]!}`}, ` +
          `not "${job.refusedGlsl!}" — the entry-wrapper leg could not have failed`,
      );
    }
  }
  if (spellings.length === 0) {
    failures += 1;
    console.error('FAIL instrument: the entry-wrapper leg has no spelling to hand WebGL2');
  }
  return failures;
}

// ── The shadowed-call leg (#1010, Rule 3.2) ──

/** A render pair for each place a name may hide a function the program calls: a helper's
 *  parameter, a helper's local the optimizer cannot fold, a function a namespace declares as a
 *  constant, an entry parameter that its entry calls the function beside, and one that a helper
 *  calls the function beside. The class function is emitted as `Voice_shift`, the namespace
 *  function as `Ns_f`. */
const shadowedCallSource = (parts: {
  readonly declarations: string;
  readonly varying?: string;
  readonly fragment: string;
}): string => `"use typeshade";
${parts.declarations}
interface VsOut {
  pos: builtin<"position">;
${parts.varying ?? '  uv: location<0, vec2>;'}
}
@vertex export function vs(i: builtin<"vertex_index">): VsOut {
  const x = f32(i) * 0.5;
  return { pos: vec4(x, x, 0., 1.), ${parts.varying === undefined ? 'uv: vec2(x, x)' : 'Voice_shift: x'} };
}
${parts.fragment}
`;

const SHADOWED_CALL_CLASS = `class Voice {
  static shift(k: f32): f32 {
    return k + 1.;
  }
}`;

const SHADOWED_CALL_SOURCES: readonly { readonly id: string; readonly source: string }[] = [
  {
    id: 'shared-name/a function beside a constant of a namespace and one beside a static field',
    source: shadowedCallSource({
      declarations: `namespace A {
  export const K: f32 = 2.;
}
class B {
  static t: f32 = 3.;
}
function A_K(y: f32): f32 {
  let s = 0.;
  for (let i = 0; i < 3; i++) { s += y * f32(i); }
  return s;
}
function B_t(y: f32): f32 {
  let s = 1.;
  for (let i = 0; i < 3; i++) { s *= y + f32(i); }
  return s;
}`,
      fragment: `@fragment export function fs(uv: location<0, vec2>): vec4 {
  B.t = B.t + uv.x;
  return vec4(A.K + A_K(uv.x), B.t + B_t(uv.y), 0., 1.);
}`,
    }),
  },
  {
    id: 'shared-name/a class beside a function and a class beside a constant',
    source: shadowedCallSource({
      declarations: `class A_K {
  v: f32 = 9.;
}
namespace A {
  export function K(y: f32): f32 {
    let s = 0.;
    for (let i = 0; i < 3; i++) { s += y * f32(i); }
    return s;
  }
}
namespace B {
  export class K {
    v: f32 = 4.;
  }
}
const B_K: f32 = 5.;`,
      fragment: `@fragment export function fs(uv: location<0, vec2>): vec4 {
  const a = new A_K();
  const b = new B.K();
  a.v += uv.x;
  b.v += uv.y;
  return vec4(a.v + A.K(uv.x), b.v + B_K, 0., 1.);
}`,
    }),
  },
  {
    id: 'shadowed-call/helper parameter',
    source: shadowedCallSource({
      declarations: `${SHADOWED_CALL_CLASS}
function g(Voice_shift: f32): f32 {
  return Voice.shift(3.) + Voice_shift;
}`,
      fragment: `@fragment export function fs(uv: location<0, vec2>): vec4 {
  return vec4(g(uv.x), 0., 0., 1.);
}`,
    }),
  },
  {
    id: 'shadowed-call/helper local',
    source: shadowedCallSource({
      declarations: `${SHADOWED_CALL_CLASS}
function g(a: f32): f32 {
  const Voice_shift: f32 = a + 5.;
  return Voice.shift(3.) + Voice_shift;
}`,
      fragment: `@fragment export function fs(uv: location<0, vec2>): vec4 {
  return vec4(g(uv.x), 0., 0., 1.);
}`,
    }),
  },
  {
    id: 'shadowed-call/namespace constant function',
    source: shadowedCallSource({
      declarations: `namespace Ns {
  export const f = (k: f32): f32 => k + 1.;
}
function g(Ns_f: f32): f32 {
  return Ns.f(3.) + Ns_f;
}`,
      fragment: `@fragment export function fs(uv: location<0, vec2>): vec4 {
  return vec4(g(uv.x), 0., 0., 1.);
}`,
    }),
  },
  {
    id: 'shadowed-call/entry parameter, the entry calls the function',
    source: shadowedCallSource({
      declarations: SHADOWED_CALL_CLASS,
      varying: '  Voice_shift: location<0, f32>;',
      fragment: `@fragment export function fs(Voice_shift: location<0, f32>): vec4 {
  return vec4(Voice.shift(3.) + Voice_shift, 0., 0., 1.);
}`,
    }),
  },
  {
    id: 'shadowed-call/entry parameter, a helper calls the function',
    source: shadowedCallSource({
      declarations: `${SHADOWED_CALL_CLASS}
function h(): f32 {
  return Voice.shift(3.);
}`,
      varying: '  Voice_shift: location<0, f32>;',
      fragment: `@fragment export function fs(Voice_shift: location<0, f32>): vec4 {
  return vec4(h() + Voice_shift, 0., 0., 1.);
}`,
    }),
  },
  {
    id: 'shadowed-call/fragment parameter named like a struct the entry builds',
    source: shadowedCallSource({
      declarations: `interface uv { a: f32; b: f32; }
const O: uv = { a: sqrt(-1.), b: 3. };`,
      fragment: `@fragment export function fs(uv: location<0, vec2>): vec4 {
  return vec4(uv.x + O.a, O.b, 0., 1.);
}`,
    }),
  },
  {
    id: 'shadowed-call/vertex parameter named like a struct the entry builds',
    source: `"use typeshade";
interface P { a: f32; b: f32; }
const O: P = { a: sqrt(-1.), b: 3. };
interface VO { pos: builtin<"position">; uv: location<0, f32>; }
@vertex export function vs(P: builtin<"vertex_index">): VO {
  return { pos: vec4(f32(P) + O.a, O.b, 0., 1.), uv: f32(P) };
}
@fragment export function fs(uv: location<0, f32>): vec4 {
  return vec4(uv, 0., 0., 1.);
}
`,
  },
  {
    id: 'interface-names/vertex input beside an output field',
    source: `"use typeshade";
interface VO { pos: builtin<"position">; a_x: location<0, f32>; a0_y: location<1, f32>; }
@vertex export function vs(x: location<0, f32>, _y: location<1, f32>): VO {
  return { pos: vec4(x, _y, 0., 1.), a_x: x, a0_y: _y };
}
@fragment export function fs(a_x: location<0, f32>, a0_y: location<1, f32>): vec4 {
  return vec4(a_x, a0_y, 0., 1.);
}
`,
  },
  {
    id: 'interface-names/two vertex inputs of one name',
    source: `"use typeshade";
interface S { x: location<1, f32>; }
interface VO { pos: builtin<"position">; a_x: location<0, f32>; }
@vertex export function vs(x: location<0, f32>, s: S): VO {
  return { pos: vec4(x + s.x, 0., 0., 1.), a_x: x };
}
@fragment export function fs(a_x: location<0, f32>): vec4 {
  return vec4(a_x, 0., 0., 1.);
}
`,
  },
];

/** The programs where an authored name has the spelling of a compiler temporary (#2140, Rule 3.2),
 *  judged as examples are. */
const TEMPORARY_NAME_EXAMPLES = TEMPORARY_NAME_SOURCES.map(({ id, source }) => {
  const c = compile(source);
  const errors = c.diagnostics.filter((d) => d.category === 'error');
  if (errors.length > 0) throw new Error(`${id} does not compile: ${errors[0]!.message}`);
  return { id, module: c.module, renderable: true };
});

/** The programs where a case clause declares a name with no braces (#3305, Rule 3.2), judged as
 *  examples are. */
const CASE_SCOPE_EXAMPLES = CASE_SCOPE_SOURCES.map(({ id, source }) => {
  const c = compile(source);
  const errors = c.diagnostics.filter((d) => d.category === 'error');
  if (errors.length > 0) throw new Error(`${id} does not compile: ${errors[0]!.message}`);
  return { id, module: c.module, renderable: true };
});

/** The programs that drop the value of a call (#2855, #2973, Rule 7.9), judged as examples are. */
const DROPPED_VALUE_EXAMPLES = DROPPED_VALUE_SOURCES.map(({ id, source }) => {
  const c = compile(source);
  const errors = c.diagnostics.filter((d) => d.category === 'error');
  if (errors.length > 0) throw new Error(`${id} does not compile: ${errors[0]!.message}`);
  return { id, module: c.module, renderable: true };
});

/** The programs whose loop header chooses a composite (#3144, #3165, Rule 7.9), judged as
 *  examples are. */
const LOOP_HEADER_EXAMPLES = LOOP_HEADER_SOURCES.map(({ id, source }) => {
  const c = compile(source);
  const errors = c.diagnostics.filter((d) => d.category === 'error');
  if (errors.length > 0) throw new Error(`${id} does not compile: ${errors[0]!.message}`);
  return { id, module: c.module, renderable: true };
});

/** The programs that read a storage array whole (#2483), judged as examples are. */
const STORAGE_COPY_EXAMPLES = STORAGE_COPY_SOURCES.map(({ id, source }) => {
  const c = compile(source);
  const errors = c.diagnostics.filter((d) => d.category === 'error');
  if (errors.length > 0) throw new Error(`${id} does not compile: ${errors[0]!.message}`);
  return { id, module: c.module, renderable: true };
});

/** The programs where an authored name has the spelling of a helper the compiler adds (#2141,
 *  Rule 3.2), or an override has a name that the GLSL text also holds (#3192), judged as examples
 *  are. */
const HELPER_NAME_EXAMPLES = [...HELPER_NAME_SOURCES, ...OVERRIDE_NAME_SOURCES].map(
  ({ id, source }) => {
    const c = compile(source);
    const errors = c.diagnostics.filter((d) => d.category === 'error');
    if (errors.length > 0) throw new Error(`${id} does not compile: ${errors[0]!.message}`);
    return { id, module: c.module, renderable: true };
  },
);

/** The programs where a parameter has the name of a module object (#2628), judged as examples are. */
const MODULE_OBJECT_NAME_EXAMPLES = MODULE_OBJECT_NAME_SOURCES.map(({ id, source }) => {
  const c = compile(source);
  const errors = c.diagnostics.filter((d) => d.category === 'error');
  if (errors.length > 0) throw new Error(`${id} does not compile: ${errors[0]!.message}`);
  return { id, module: c.module, renderable: true };
});

/** The programs whose loop counter a call takes by reference (#2692), judged as examples are. */
const WRITTEN_COUNTER_EXAMPLES = WRITTEN_COUNTER_SOURCES.map(({ id, source }) => {
  const c = compile(source);
  const errors = c.diagnostics.filter((d) => d.category === 'error');
  if (errors.length > 0) throw new Error(`${id} does not compile: ${errors[0]!.message}`);
  return { id, module: c.module, renderable: true };
});

/** The shadowed-call programs, judged as examples are. */
const SHADOWED_CALL_EXAMPLES = SHADOWED_CALL_SOURCES.map(({ id, source }) => {
  const c = compile(source);
  const errors = c.diagnostics.filter((d) => d.category === 'error');
  if (errors.length > 0) throw new Error(`${id} does not compile: ${errors[0]!.message}`);
  return { id, module: c.module, renderable: true };
});

// ── The open-loop leg (change 0136, Rules 7.5, 8.19, 13.3) ──

/** A render pair whose fragment entry calls one helper per open `for` header, both entries with
 *  no return type. */
const OPEN_LOOP_SOURCE = `"use typeshade";
interface VsOut {
  pos: builtin<"position">;
  uv: location<0, vec2>;
}
interface Frame { n: i32; m: u32 }
declare const frame: uniform<Frame>;
@vertex export function vs(i: builtin<"vertex_index">) {
  const x = f32(i) * 0.5;
  return { pos: vec4(x, x, 0., 1.), uv: vec2(x, x) };
}
function empty(r0: f32): f32 {
  let r = r0;
  for (;;) { r = r * 0.5; if (r < 0.01) { break; } }
  return r;
}
function floats(): f32 {
  let a = 0.;
  for (let x = 0.; x < 1.; x += 0.25) { a += x; }
  return a;
}
function two(): f32 {
  let a = 0.;
  for (let i = 0, j = 10; i < j; i++, j--) { if (i == 2) { continue; } a += f32(j); }
  return a;
}
function assigned(): f32 {
  let a = 0.;
  let k: i32 = 0;
  for (k = 2; k < 6; k++) { a += f32(k); }
  for (; k < 9; k++) { a += 1.; }
  return a;
}
function noUpdate(): f32 {
  let a = 0.;
  for (let i = 0; i < 6;) { i += 2; a += 1.; }
  return a;
}
function moved(n0: i32): f32 {
  let a = 0.;
  let n = n0;
  for (let i = 0; i < n; i++) { n -= 1; a += 1.; }
  return a;
}
function flag(): f32 {
  let a = 0.;
  let done = false;
  for (let i = 0; !done; i++) { a += 1.; if (i > 4) { done = true; } }
  return a;
}
function joined(): f32 {
  let a = 0.;
  for (let i = 0; i < frame.n && a < 3.; i++) { a += 1.; }
  for (let i = 0; i != frame.n; i++) { a += 1.; }
  return a;
}
function steps(): f32 {
  let a = 0.;
  for (let i = 1; i < 100; i = i * 3 + 1) { if (i == 4) { continue; } a += f32(i); }
  for (let i = frame.m; i !== 0; i >>= 1) { a += 1.; }
  let v = vec2(0., 0.);
  for (let i = 0; i < 4; v.x += 1.) { a += v.x; if (v.x > 2.) { break; } }
  return a;
}
@fragment export function fs(uv: location<0, vec2>) {
  const s = empty(uv.x) + floats() + two() + assigned() + noUpdate() + moved(frame.n);
  return vec4(s + flag() + joined() + steps(), uv.y, 0., 1.);
}
`;

/** `open-loop/shapes`, judged as an example is. */
const OPEN_LOOP_EXAMPLES = ((): { id: string; module: ModuleDecl; renderable: boolean }[] => {
  const c = compile(OPEN_LOOP_SOURCE);
  const errors = c.diagnostics.filter((d) => d.category === 'error');
  if (errors.length > 0) {
    throw new Error(`the open-loop shapes do not compile: ${errors[0]!.message}`);
  }
  return [{ id: 'open-loop/shapes', module: c.module, renderable: true }];
})();

/** A render pair whose fragment entry uses a scalar cast of a written number as a value of its
 *  type: an integer division, a wrap and an index. Before the fix the writer emitted `3.5` for
 *  `u32(7) / 2` and failed with `SD0017 u32 literal 3.5` for `xs[u32(7) / 2]`. */
const SCALAR_CAST_SOURCE = `"use typeshade";
interface VsOut {
  pos: builtin<"position">;
  uv: location<0, vec2>;
}
@vertex export function vs(i: builtin<"vertex_index">): VsOut {
  const x = f32(i) * 0.5;
  return { pos: vec4(x, x, 0., 1.), uv: vec2(x, x) };
}
@fragment export function fs(uv: location<0, vec2>): vec4 {
  const xs = array<f32, 4>(uv.x, uv.y, 1., 0.);
  const q = f32(u32(7) / 2) + f32(i32(-7) / 2) + f32(u32(7) - 8) + f32(i32(2147483647) + 1);
  return vec4(q, xs[u32(7) / 2], f32(u32(uv.x) + u32(7) / 2), 1.);
}
`;

/** `scalar-cast/typed`, judged as an example is. */
const SCALAR_CAST_EXAMPLES = ((): { id: string; module: ModuleDecl; renderable: boolean }[] => {
  const c = compile(SCALAR_CAST_SOURCE);
  const errors = c.diagnostics.filter((d) => d.category === 'error');
  if (errors.length > 0) {
    throw new Error(`the scalar-cast program does not compile: ${errors[0]!.message}`);
  }
  return [{ id: 'scalar-cast/typed', module: c.module, renderable: true }];
})();

/** `recursion/cycles`, judged as an example is: direct and mutual call cycles in a fragment entry
 *  (change 0163). Tint and ANGLE must accept the state machine and its stack. */
const RECURSION_EXAMPLES = ((): { id: string; module: ModuleDecl; renderable: boolean }[] => {
  const c = compile(RECURSION_SOURCE);
  const errors = c.diagnostics.filter((d) => d.category === 'error');
  if (errors.length > 0) {
    throw new Error(`the recursion program does not compile: ${errors[0]!.message}`);
  }
  return [{ id: 'recursion/cycles', module: c.module, renderable: true }];
})();

// ── The const-call leg (#613, Rule 13.3) ──

/** A render pair whose fragment entry makes the calls Tint accepts beside the ones it refuses:
 *  constants inside the domain, a zero base with a positive exponent, a negative zero, a run-time
 *  argument beside a constant one outside the domain, a `let`, crossed `smoothstep` edges, values
 *  just inside the range of f32, and a run-time value divided by `sqrt(0.)`. */
const CONST_CALL_NEIGHBOURS_SOURCE = `"use typeshade";
interface VsOut {
  pos: builtin<"position">;
  uv: location<0, vec2>;
}
@vertex export function vs(i: builtin<"vertex_index">): VsOut {
  const x = f32(i) * 0.5;
  return { pos: vec4(x, x, 0., 1.), uv: vec2(x, x) };
}
@fragment export function fs(uv: location<0, vec2>): vec4 {
  let y: f32 = uv.x;
  y = y + 2. ** 0.5 + 10. ** 2. + y ** 2. + 10. ** 2.;
  y = y + (-0.) ** 2. + 0. ** 2. + sqrt(-0.) + sqrt(0.);
  y = y + (-2.) ** y + y ** -1. + sqrt(-1. * y);
  let k = -2.;
  y = y + k ** 0.5;
  y = y + log(1.) + log2(8.) + acos(-1.) + asin(1.) + acosh(1.) + atanh(0.5) + inverseSqrt(4.);
  y = y + smoothstep(2., 1., y) + smoothstep(0., 1., y);
  y = y + exp(88.);
  y = y + exp2(127.);
  y = y + 2. ** 127.;
  y = y / sqrt(0.);
  return vec4(y, 0., 0., 1.);
}
`;

/** `const-call/neighbours`, judged as an example is. */
const CONST_CALL_EXAMPLES = ((): { id: string; module: ModuleDecl; renderable: boolean }[] => {
  const c = compile(CONST_CALL_NEIGHBOURS_SOURCE);
  const errors = c.diagnostics.filter((d) => d.category === 'error');
  if (errors.length > 0) {
    throw new Error(`the const-call neighbours do not compile: ${errors[0]!.message}`);
  }
  return [{ id: 'const-call/neighbours', module: c.module, renderable: true }];
})();

/** The WGSL the writer emitted for #613's programs, and what Tint said of each (measured on
 *  Chromium 141.0.7390.37, SwiftShader). Each is an instrument that Tint must refuse. The front
 *  end refuses the range sources and the module const, and the pass binds the others (change 0156).
 *  `K` is the issue's module const, `pow((-2.0), 2.0)`, and `x` a run-time value. */
const CONST_CALL_REFUSED: readonly { readonly rhs: string; readonly message: string }[] = [
  { rhs: 'pow(-2.0, 0.5)', message: "'-2.0 ^ 0.5' cannot be represented as 'abstract-float'" },
  { rhs: 'pow(-2.0, 2.0)', message: "'-2.0 ^ 2.0' cannot be represented as 'abstract-float'" },
  { rhs: 'pow(0.0, -1.0)', message: "'0.0 ^ -1.0' cannot be represented as 'abstract-float'" },
  { rhs: 'pow(10.0, 40.0)', message: "cannot be represented as 'f32'" },
  { rhs: 'sqrt(-1.0)', message: 'sqrt must be called with a value >= 0' },
  { rhs: 'K', message: "'-2.0 ^ 2.0' cannot be represented as 'abstract-float'" },
  { rhs: 'smoothstep(1.0, 1.0, x)', message: "smoothstep called with 'low' (1.0) equal to 'high'" },
];

/** The refused spellings as jobs: a compute entry over `out`. */
function constCallJobs(): Job[] {
  return CONST_CALL_REFUSED.map(({ rhs, message }) => ({
    id: `const-call/refused: ${rhs}`,
    wgsl: `${rhs === 'K' ? 'const K: f32 = pow((-2.0), 2.0);\n' : ''}@group(0) @binding(0) var<storage, read_write> out: array<f32>;
@compute @workgroup_size(1)
fn main() {
  let x = out[0];
  out[1] = ${rhs};
}
`,
    glsl: null,
    pipeline: null,
    pipelineSkip: 'a spelling the const-call leg hands Tint to refuse',
    refusedConst: message,
  }));
}

/** Print the const-call leg's instrument; the number of failures. */
function constCallVerdicts(all: readonly Job[], verdicts: readonly Verdict[]): number {
  const byId = new Map(verdicts.map((v) => [v.id, v] as const));
  const spellings = all.filter((j) => j.refusedConst !== undefined);
  let failures = 0;
  for (const job of spellings) {
    const errors = byId.get(job.id)?.wgslErrors ?? [];
    if (errors.some((e) => e.includes(job.refusedConst!))) continue;
    failures += 1;
    console.error(
      `FAIL instrument: ${job.id}  Tint ${errors.length === 0 ? 'accepted it' : `said ${errors[0]!}`}, ` +
        `not "${job.refusedConst!}" — the const-call leg could not have failed`,
    );
  }
  if (spellings.length === 0) {
    failures += 1;
    console.error('FAIL instrument: the const-call leg has no spelling to hand Tint');
  } else if (failures === 0) {
    console.log(
      `instrument: Tint refused each of the ${String(spellings.length)} spellings #613 recorded, ` +
        'with its message — the const-call leg can fail',
    );
  }
  return failures;
}

// ── The const-bind leg (change 0156, Rule 11.27 and Rule 13.3) ──

const CONST_BIND_HEAD = `"use typeshade";
interface VsOut {
  pos: builtin<"position">;
  uv: location<0, vec2>;
}
@vertex export function vs(i: builtin<"vertex_index">): VsOut {
  const x = f32(i) * 0.5;
  return { pos: vec4(x, x, 0., 1.), uv: vec2(x, x) };
}
`;

/** A render pair whose fragment entry adds each form's call to `y`, after the helpers they need. */
const constBindSource = (forms: readonly BoundForm[]): string => {
  const helpers = forms.map((f) => f.helpers).filter((h) => h !== '');
  const calls = forms.map((f) => `${f.before ?? ''}  y = y + ${f.call};`);
  return `${CONST_BIND_HEAD}${helpers.join('\n')}
@fragment export function fs(uv: location<0, vec2>): vec4 {
  let y: f32 = uv.x;
${calls.join('\n')}
  return vec4(y, 0., 0., 1.);
}
`;
};

const neighbour = (call: string): BoundForm => ({
  name: call,
  helpers: '',
  call,
  bound: '',
  read: '',
  refused: /^$/,
});

/** The forms written directly in a function that change 0168 lets compile. Each is a statement or
 *  an expression with a constant operand, which Tint evaluates when it creates the shader if it
 *  stays as written. */
const INPLACE_FORMS: readonly BoundForm[] = [
  'clamp(uv.x, 2., 1.)',
  'clamp(0.5, 2., 1.)',
  'f32(clamp(i32(uv.x), 2, 1))',
  'f32(clamp(5, 2, 1))',
  '(1. / 0.)',
  '(1. % 0.)',
  '(uv.x / 0.)',
  'f32(i32(uv.x) / 0)',
  'f32(i32(uv.x) % 0)',
  'f32(u32(uv.x) << 32)',
  'f32(u32(uv.x) >> 32)',
  'f32(1 << 40)',
  'f32(u32(uv.x) << -1)',
  'f32(1 << -1)',
  'exp(100.)',
  '(10. ** 40.)',
  '(3e38 * 10.)',
  '(3e38 + 3e38)',
]
  .map(neighbour)
  .concat([
    { ...neighbour('f32(ls)'), before: '  let ls: u32 = u32(uv.x);\n  ls <<= 32;\n' },
    { ...neighbour('f32(rs)'), before: '  let rs: i32 = i32(uv.x);\n  rs >>= -1;\n' },
  ]);

/** The module constants and module variables that change 0168 lets compile at module scope, and
 *  the compound assignments by a zero. The module forms hand Tint a folded value or the
 *  `min(max(e, low), high)` spelling of a crossed float clamp. */
const MODULE_AND_COMPOUND_FORMS: readonly BoundForm[] = [
  ['f32', 'clamp(0.5, 2., 1.)', ''],
  ['i32', '1 << 40', 'f32'],
  ['u32', 'u32(3) >> 32', 'f32'],
  ['i32', '1 << -1', 'f32'],
  ['i32', 'i32(7) / 0', 'f32'],
  ['i32', 'i32(7) % 0', 'f32'],
]
  .flatMap(([type, init, wrap], i) =>
    (['const', 'let'] as const).map((declare): BoundForm => {
      const name = `${declare === 'const' ? 'MK' : 'MV'}${String(i)}`;
      return {
        ...neighbour(wrap === '' ? name : `${wrap}(${name})`),
        helpers: `${declare} ${name}: ${type} = ${init};`,
      };
    }),
  )
  .concat(
    (
      [
        ['i32', 'i32(uv.x)', '/= 0'],
        ['i32', 'i32(uv.x)', '%= 0'],
        ['u32', 'u32(uv.x)', '/= 0'],
        ['u32', 'u32(uv.x)', '%= 0'],
        ['f32', 'uv.x', '/= 0.'],
        ['f32', 'uv.x', '%= 0.'],
      ] as const
    ).map(([type, init, op], i) => ({
      ...neighbour(type === 'f32' ? `cf${String(i)}` : `f32(cf${String(i)})`),
      before: `  let cf${String(i)}: ${type} = ${init};\n  cf${String(i)} ${op};\n`,
    })),
  );

/** The six float forms of `CONST_BIND_MODULE_REFUSED`, written in the source at module scope as a
 *  constant and as a variable, and read in an entry. Change 0169 lets each compile, so Tint and
 *  WebGL2 must accept the emitted text. */
const MODULE_RUN_TIME_FORMS: readonly BoundForm[] = [
  '1. / 0.',
  '1. % 0.',
  'exp(100.)',
  '10. ** 40.',
  '3e38 * 10.',
  '3e38 + 3e38',
].flatMap((init, i) =>
  (['const', 'let'] as const).map((declare): BoundForm => {
    const name = `${declare === 'const' ? 'RK' : 'RV'}${String(i)}`;
    return { ...neighbour(name), helpers: `${declare} ${name}: f32 = ${init};` };
  }),
);

/** `const-bind/helpers`, `const-bind/direct`, `const-bind/nested` and `const-bind/domain` (the
 *  class D forms of decision D8, each with a neighbour inside the domain), judged as an example
 *  is. */
const CONST_BIND_EXAMPLES = ((): { id: string; module: ModuleDecl; renderable: boolean }[] =>
  (
    [
      ['const-bind/helpers', HELPER_FORMS],
      ['const-bind/direct', DIRECT_FORMS],
      ['const-bind/nested', NESTED_FORMS],
      ['const-bind/domain', CLASS_D_FORMS.concat(CLASS_D_NEIGHBOURS.map(neighbour))],
      ['const-bind/in-place', INPLACE_FORMS],
      ['const-bind/module-scope', MODULE_AND_COMPOUND_FORMS],
      ['const-bind/module-run-time', MODULE_RUN_TIME_FORMS],
    ] as const
  ).map(([id, forms]) => {
    const c = compile(constBindSource(forms));
    const errors = c.diagnostics.filter((d) => d.category === 'error');
    if (errors.length > 0) throw new Error(`${id} does not compile: ${errors[0]!.message}`);
    return { id, module: c.module, renderable: true };
  }))();

/** The WGSL the writer emitted for each class before the pass, and what Tint said of each
 *  (measured on Chrome for Testing 158.0.8127.36, SwiftShader). `x` is a run-time `f32` and `u` a
 *  run-time `u32`. Tint evaluates each right-hand side when it creates the shader. */
const CONST_BIND_REFUSED: readonly { readonly rhs: string; readonly message: string }[] = [
  { rhs: 'sqrt(-1.0)', message: 'sqrt must be called with a value >= 0' },
  { rhs: 'acos(1.5)', message: 'acos must be called with a value in the range [-1 .. 1]' },
  { rhs: 'log2(-1.0)', message: 'log2 must be called with a value > 0' },
  { rhs: 'normalize(vec2<f32>(0.0, 0.0)).x', message: 'zero length vector can not be normalized' },
  { rhs: 'pow(-2.0, 2.0)', message: "'-2.0 ^ 2.0' cannot be represented as 'abstract-float'" },
  { rhs: 'exp(100.0)', message: "cannot be represented as 'f32'" },
  { rhs: 'ldexp(1.0, 200)', message: "cannot be represented as 'f32'" },
  { rhs: '3e+39', message: "cannot be represented as 'f32'" },
  { rhs: '(1.0 / 0.0)', message: "'1.0 / 0.0' cannot be represented as 'abstract-float'" },
  { rhs: 'length(vec2<f32>(3e+38, 3e+38))', message: "cannot be represented as 'f32'" },
  { rhs: 'mix(0.0, 3e+38, 3.0)', message: "cannot be represented as 'f32'" },
  { rhs: 'ldexp(x, 200)', message: 'e2 must be less than or equal to 128' },
  {
    rhs: 'f32(extractBits(u, 30u, 5u))',
    message: "'offset' + 'count' must be less than or equal to the bit width of 'e'",
  },
  { rhs: 'vec2<f32>(1.0, x)[2]', message: 'index 2 out of bounds [0..1]' },
  { rhs: 'clamp(x, 2.0, 1.0)', message: "clamp called with 'low' (2.0) greater than 'high' (1.0)" },
  {
    rhs: 'clamp(0.5, 2.0, 1.0)',
    message: "clamp called with 'low' (2.0) greater than 'high' (1.0)",
  },
  {
    rhs: 'f32(clamp(i32(x), 2, 1))',
    message: "clamp called with 'low' (2) greater than 'high' (1)",
  },
  { rhs: '(1.0 % 0.0)', message: "'1.0 % 0.0' cannot be represented as 'abstract-float'" },
  { rhs: 'f32(i32(x) / 0)', message: 'integer division by zero is invalid' },
  { rhs: 'f32(i32(x) % 0)', message: 'integer division by zero is invalid' },
  {
    rhs: 'f32(u << 32u)',
    message: 'shift left value must be less than the bit width of the lhs, which is 32',
  },
  {
    rhs: 'f32(u >> 32u)',
    message: 'shift right value must be less than the bit width of the lhs, which is 32',
  },
  {
    rhs: 'f32(1i << 40u)',
    message: 'shift left value must be less than the bit width of the lhs, which is 32',
  },
  { rhs: 'f32(u << -1)', message: "value -1 cannot be represented as 'u32'" },
  { rhs: 'f32(1 << -1)', message: "value -1 cannot be represented as 'u32'" },
  { rhs: 'pow(10.0, 40.0)', message: "cannot be represented as 'f32'" },
  { rhs: '(3e+38 * 10.0)', message: "cannot be represented as 'f32'" },
  { rhs: '(3e+38 + 3e+38)', message: "cannot be represented as 'f32'" },
  { rhs: 'quantizeToF16(10000000000.0)', message: "cannot be represented as 'f16'" },
  { rhs: 'unpack2x16float(31744u).x', message: "value inf cannot be represented as 'f32'" },
  { rhs: 'bitcast<f32>(2139095040u)', message: "value inf cannot be represented as 'f32'" },
  { rhs: 'bitcast<f32>(2143289344u)', message: "value nan cannot be represented as 'f32'" },
  { rhs: 'sqrt((sin(0.0) - 2.0))', message: 'sqrt must be called with a value >= 0' },
  {
    rhs: 'acos(sqrt(4.0))',
    message: 'acos must be called with a value in the range [-1 .. 1]',
  },
  {
    rhs: '(1.0 / (inverseSqrt(1.0) - 1.0))',
    message: "'1.0 / 0.0' cannot be represented as 'abstract-float'",
  },
  {
    rhs: '(1.0 / (radians(1.0) * 0.0))',
    message: "'1.0 / 0.0' cannot be represented as 'abstract-float'",
  },
  { rhs: '(1.0 / sin(0.0))', message: "'1.0 / 0.0' cannot be represented as 'abstract-float'" },
  {
    rhs: '(((cos(1.0) + 3.0) * 3e+38) * 10.0)',
    message: "cannot be represented as 'f32'",
  },
  {
    rhs: 'bitcast<vec2<f32>>(vec2<u32>(2139095040u, 0u)).x',
    message: "value inf cannot be represented as 'f32'",
  },
  {
    rhs: 'bitcast<vec2<f32>>(vec2<u32>(0u, 2143289344u)).y',
    message: "value nan cannot be represented as 'f32'",
  },
];

/** The spellings that Tint refuses and that the lift of change 0169 replaces. Each is the
 *  hand-written `const K: f32 = …;` at module scope, which Tint must refuse. */
const CONST_BIND_MODULE_REFUSED: readonly { readonly rhs: string; readonly message: string }[] = [
  { rhs: '(1.0 / 0.0)', message: "'1.0 / 0.0' cannot be represented as 'abstract-float'" },
  { rhs: '(1.0 % 0.0)', message: "'1.0 % 0.0' cannot be represented as 'abstract-float'" },
  { rhs: 'exp(100.0)', message: "cannot be represented as 'f32'" },
  { rhs: 'pow(10.0, 40.0)', message: "cannot be represented as 'f32'" },
  { rhs: '(3e+38 * 10.0)', message: "cannot be represented as 'f32'" },
  { rhs: '(3e+38 + 3e+38)', message: "cannot be represented as 'f32'" },
];

function constBindModuleJobs(): Job[] {
  return CONST_BIND_MODULE_REFUSED.map(({ rhs, message }) => ({
    id: `const-bind/module-refused: ${rhs}`,
    wgsl: `const K: f32 = ${rhs};
@group(0) @binding(0) var<storage, read_write> out: array<f32>;
@compute @workgroup_size(1)
fn main() {
  out[0] = K;
}
`,
    glsl: null,
    pipeline: null,
    pipelineSkip: 'a spelling the const-bind leg hands Tint to refuse',
    refusedBind: message,
  }));
}

/** The refused spellings as jobs: a compute entry over `out`. */
function constBindJobs(): Job[] {
  return CONST_BIND_REFUSED.map(({ rhs, message }) => ({
    id: `const-bind/refused: ${rhs}`,
    wgsl: `@group(0) @binding(0) var<storage, read_write> out: array<f32>;
@compute @workgroup_size(1)
fn main() {
  let x = out[0];
  let u = u32(x);
  out[1] = ${rhs};
}
`,
    glsl: null,
    pipeline: null,
    pipelineSkip: 'a spelling the const-bind leg hands Tint to refuse',
    refusedBind: message,
  }));
}

/** Print the const-bind leg's instrument; the number of failures. */
function constBindVerdicts(all: readonly Job[], verdicts: readonly Verdict[]): number {
  const byId = new Map(verdicts.map((v) => [v.id, v] as const));
  const spellings = all.filter((j) => j.refusedBind !== undefined);
  let failures = 0;
  for (const job of spellings) {
    const errors = byId.get(job.id)?.wgslErrors ?? [];
    if (errors.some((e) => e.includes(job.refusedBind!))) continue;
    failures += 1;
    console.error(
      `FAIL instrument: ${job.id}  Tint ${errors.length === 0 ? 'accepted it' : `said ${errors[0]!}`}, ` +
        `not "${job.refusedBind!}" — the const-bind leg could not have failed`,
    );
  }
  if (spellings.length === 0) {
    failures += 1;
    console.error('FAIL instrument: the const-bind leg has no spelling to hand Tint');
  } else if (failures === 0) {
    console.log(
      `instrument: Tint refused each of the ${String(spellings.length)} spellings the baseline ` +
        'emitted, with its message — the const-bind leg can fail',
    );
  }
  return failures;
}

// ── The entry-I/O leg (change 0135; Rules 6.6, 12.6 and 13.3) ──
//
// A user-defined input or output that writes no location takes it from the compiler, and a
// compute entry has no user-defined input, which the front end refuses (`TS8029`). The refusal
// stands in for Tint's, so it is measured against Tint once, with its valid neighbours:
// `ENTRY_IO_NEIGHBOURS` are the programs the front end accepts, judged as an example is, on Tint
// and on WebGL2, and `ENTRY_IO_REFUSED` is the WGSL the writer emitted for each refused source
// before the refusal, which Tint must refuse, each with its recorded message.

/** The programs the front end accepts beside the ones it refuses: a vertex attribute as a bare
 *  parameter and as a field, a vertex result and a fragment result with no location, a fragment
 *  input that takes its location by name, a written location beside given ones, and a compute
 *  entry whose parameters are built-in values, bare and in a struct. */
const ENTRY_IO_NEIGHBOURS: readonly { id: string; source: string; renderable: boolean }[] = [
  {
    id: 'entry-io/neighbours: render',
    renderable: true,
    source: `"use typeshade";
interface VsIn {
  position: vec3;
  uv: vec2;
}
interface VsOut {
  pos: builtin<"position">;
  tint: location<1, vec3>;
  uv: vec2;
  id: u32;
}
interface Targets {
  color: vec4;
}
@vertex export function vs(v: VsIn, scale: f32, i: builtin<"vertex_index">): VsOut {
  return { pos: vec4(v.position * scale, 1.), tint: vec3(1.), uv: v.uv, id: i };
}
@fragment export function fs(uv: vec2, id: u32, ff: builtin<"front_facing">): Targets {
  return { color: vec4(uv, f32(id), ff ? 1. : 0.) };
}
`,
  },
  {
    id: 'entry-io/neighbours: compute',
    renderable: false,
    source: `"use typeshade";
declare const out: storage<array<u32>, "read_write">;
interface Ids {
  gid: builtin<"global_invocation_id">;
  li: builtin<"local_invocation_index">;
}
@compute([4]) export function main(ids: Ids, wg: builtin<"workgroup_id">) {
  out[ids.gid.x] = ids.li + wg.x;
}
`,
  },
];

/** The entry-I/O neighbours, judged as an example is. */
const ENTRY_IO_EXAMPLES = ENTRY_IO_NEIGHBOURS.map(({ id, source, renderable }) => {
  const c = compile(source);
  if (c.diagnostics.length > 0) {
    throw new Error(`${id} does not compile clean: ${c.diagnostics[0]!.message}`);
  }
  return { id, module: c.module, renderable };
});

/** The WGSL the writer emitted for a compute entry's user-defined input, and what Tint said of
 *  each (measured on Chromium's headless shell, SwiftShader, on 2026-11-10). The front end now
 *  refuses each source with `TS8029`. */
const ENTRY_IO_REFUSED: readonly {
  readonly what: string;
  readonly wgsl: string;
  readonly message: string;
}[] = [
  {
    what: 'a bare parameter with no attribute',
    wgsl: '@compute @workgroup_size(64)\nfn c(x: u32) {\n}\n',
    message: 'missing entry point IO attribute on parameter',
  },
  {
    what: 'a struct field with no attribute',
    wgsl:
      'struct In {\n  @builtin(global_invocation_id) id: vec3<u32>,\n  x: u32,\n}\n\n' +
      '@compute @workgroup_size(64)\nfn c(v: In) {\n}\n',
    message: 'missing entry point IO attribute',
  },
  {
    what: 'a parameter at a location',
    wgsl: '@compute @workgroup_size(64)\nfn c(@location(0) x: u32) {\n}\n',
    message: "'@location' cannot be used by compute shaders",
  },
];

/** The refused spellings as jobs. */
function entryIoJobs(): Job[] {
  return ENTRY_IO_REFUSED.map(({ what, wgsl, message }) => ({
    id: `entry-io/refused: ${what}`,
    wgsl,
    glsl: null,
    pipeline: null,
    pipelineSkip: 'a spelling the entry-I/O leg hands Tint to refuse',
    refusedEntryIo: message,
  }));
}

/** Print the entry-I/O leg's instrument; the number of failures. */
function entryIoVerdicts(all: readonly Job[], verdicts: readonly Verdict[]): number {
  const byId = new Map(verdicts.map((v) => [v.id, v] as const));
  const spellings = all.filter((j) => j.refusedEntryIo !== undefined);
  let failures = 0;
  for (const job of spellings) {
    const errors = byId.get(job.id)?.wgslErrors ?? [];
    if (errors.some((e) => e.includes(job.refusedEntryIo!))) continue;
    failures += 1;
    console.error(
      `FAIL instrument: ${job.id}  Tint ${errors.length === 0 ? 'accepted it' : `said ${errors[0]!}`}, ` +
        `not "${job.refusedEntryIo!}" — the front end's TS8029 stands in for no Tint error`,
    );
  }
  if (spellings.length === 0) {
    failures += 1;
    console.error('FAIL instrument: the entry-I/O leg has no spelling to hand Tint');
  } else if (failures === 0) {
    console.log(
      `instrument: Tint refused each of the ${String(spellings.length)} compute inputs the front ` +
        'end refuses (TS8029), with its message — the entry-I/O leg can fail',
    );
  }
  return failures;
}

// ── The reserved-names leg (Proposal 0070, step 2, C10; Rule 3.4) ──
//
// Every name a target reserves, in each declaration kind a writer spells, is emitted through the
// factory module (`allKindsModule`) on both shapes and handed to the compiler of each target:
// WGSL to Tint, and each GLSL stage to ANGLE. Each name is judged twice. Its renamed form must be
// accepted (T2). Its instrument is the same module with the writer's spelling undone, so the name
// is back in the text as the author wrote it: the target that reserves the name must refuse it, for
// each name, in at least one kind (T2's instrument). The sentinels below must be among the refused.

/** One declaration kind of the factory module, as the reserved-names leg names it. */
type ReservedKind =
  | 'const'
  | 'var'
  | 'helper'
  | 'entry'
  | 'fragment'
  | 'binding'
  | 'texture'
  | 'override'
  | 'struct'
  | 'field'
  | 'param';

/** The kinds each shape of the factory module declares. */
const RESERVED_KINDS: Record<'compute' | 'graphics', readonly ReservedKind[]> = {
  compute: ['const', 'var', 'helper', 'entry', 'binding', 'override', 'struct', 'field', 'param'],
  graphics: [
    'const',
    'helper',
    'entry',
    'fragment',
    'binding',
    'texture',
    'override',
    'struct',
    'field',
    'param',
  ],
};

/** What a job of the reserved-names leg is: one name in one kind of one shape, emitted as the
 *  writers emit it (`renamed`, which the compilers must accept) or with the spelling undone
 *  (`own-name`, the instrument, which the target that reserves the name must refuse). */
interface Reserved {
  readonly name: string;
  readonly kind: ReservedKind;
  readonly shape: 'compute' | 'graphics';
  readonly form: 'renamed' | 'own-name';
}

/** The names of the leg: every word a target reserves, that is an identifier. */
const RESERVED_NAMES: readonly string[] = [
  ...new Set([...WGSL_RESERVED, ...GLSL_ES300_RESERVED, ...GLSL_WRITER_RESERVED]),
]
  .filter(isIdentifier)
  .sort();

/** The GLSL ES 3.00 reserved names ANGLE accepts as identifiers in every kind the factory declares
 *  (Proposal 0070, C10, measured with this gate): the instrument cannot refuse them. The renamed
 *  form is still checked, so a rename that ANGLE refused would still fail the leg. */
const ANGLE_ACCEPTS_UNDONE: ReadonlySet<string> = new Set([
  'iimageCubeArray',
  'imageCubeArray',
  'isamplerCubeArray',
  'precise',
  'samplerCubeArray',
  'samplerCubeArrayShadow',
  'uimageCubeArray',
  'usamplerCubeArray',
]);

/** The sentinels the instrument must refuse: a WGSL keyword and a GLSL word that is not a WGSL one. */
const RESERVED_SENTINELS = { wgsl: 'struct', glsl: 'half' } as const;

/** `text` with the spelling `map` gives `name` undone: the emitted name back to `name`. */
function undoneSpelling(text: string, map: TargetSpellings, name: string): string {
  const spelt = [
    map.funcs,
    map.entries,
    map.consts,
    map.vars,
    map.bindings,
    map.overrides,
    map.structs,
    map.members,
  ]
    .map((m) => m.get(name))
    .filter((x): x is string => x !== undefined);
  let out = text;
  for (const e of new Set(spelt))
    out = out.replace(new RegExp(`\\b${e.replace(/[$]/gu, '\\$')}\\b`, 'gu'), name);
  return out;
}

/** The jobs of the reserved-names leg: each name, each kind, each shape, renamed and undone. */
function reservedNamesJobs(): Job[] {
  const out: Job[] = [];
  for (const name of RESERVED_NAMES) {
    for (const shape of ['compute', 'graphics'] as const) {
      for (const kind of RESERVED_KINDS[shape]) {
        const m = allKindsModule({ [kind]: name } as AllKindsNames, shape);
        const wgsl = emitModule(m);
        const glsl =
          shape === 'graphics'
            ? { vertex: emitGlslModule(m, 'vertex'), fragment: emitGlslModule(m, 'fragment') }
            : null;
        const id = `reserved/${shape}/${kind}/${name}`;
        const plan = spellingsOf(m);
        out.push({
          id,
          wgsl,
          glsl,
          pipeline: null,
          pipelineSkip: 'a name of the reserved-names leg',
          reserved: { name, kind, shape, form: 'renamed' },
        });
        // The instrument: the same module with the writer's spelling of `name` undone. A name no
        // plan spells (a parameter's, which the local-name pass spells) comes back unchanged, and
        // the instrument then says nothing for that kind.
        const undone = (t: TargetSpellings, text: string): string => undoneSpelling(text, t, name);
        const ownWgsl = undone(plan.wgsl, wgsl);
        const ownGlsl =
          glsl === null
            ? null
            : {
                vertex: undone(plan.glsl, glsl.vertex),
                fragment: undone(plan.glsl, glsl.fragment),
              };
        out.push({
          id: `${id}/own-name`,
          wgsl: ownWgsl,
          glsl: ownGlsl,
          pipeline: null,
          pipelineSkip: 'a name of the reserved-names leg',
          reserved: { name, kind, shape, form: 'own-name' },
        });
      }
    }
  }
  return out;
}

/** Measurements of Proposal 0070's question Q1b: a module-scope declaration named like a WGSL
 *  predeclared name, with and without a call of that name. Tint decides; nothing here fails the
 *  gate. Each `accept` or `refuse` is what the probe is expected to record for the writers' plan. */
const Q1B_PROBES: readonly { readonly id: string; readonly wgsl: string }[] = [
  {
    id: 'Q1b/const-max-called',
    wgsl: `const max: f32 = 2.0;
@compute @workgroup_size(1) fn main() { let x = max(1.0, 3.0); _ = x; }`,
  },
  {
    id: 'Q1b/const-max-value',
    wgsl: `const max: f32 = 2.0;
@compute @workgroup_size(1) fn main() { let x = max + 1.0; _ = x; }`,
  },
  {
    id: 'Q1b/override-min-called',
    wgsl: `override min: f32 = 2.0;
@compute @workgroup_size(1) fn main() { let x = min(1.0, 3.0); _ = x; }`,
  },
  {
    id: 'Q1b/var-length-called',
    wgsl: `var<private> length: f32 = 1.0;
@compute @workgroup_size(1) fn main() { let x = length(vec2f(1.0, 2.0)); _ = x; }`,
  },
  {
    id: 'Q1b/binding-clamp-called',
    wgsl: `@group(0) @binding(0) var<storage, read_write> clamp: array<f32>;
@compute @workgroup_size(1) fn main() { let x = clamp(1.0, 0.0, 2.0); _ = x; }`,
  },
  {
    id: 'Q1b/struct-max-constructed',
    wgsl: `struct max { x: f32 }
@compute @workgroup_size(1) fn main() { let x = max(1.0); _ = x; }`,
  },
  {
    id: 'Q1b/const-sampler-value',
    wgsl: `const sampler: f32 = 2.0;
@compute @workgroup_size(1) fn main() { let x = sampler + 1.0; _ = x; }`,
  },
  {
    id: 'Q1b/param-max-called',
    wgsl: `fn f(max: f32) -> f32 { return max(1.0, 3.0); }
@compute @workgroup_size(1) fn main() { _ = f(1.0); }`,
  },
  // D-C10-1, decided by use: the writer's emit of the test in
  // `src/compiler/ts/declared-builtin-names.test.ts`, a helper parameter and a local respelled
  // where their function calls the builtin, and a parameter `sign` kept where it does not.
  {
    id: 'Q1b/param-and-local-respelled-by-use',
    wgsl: `@group(0) @binding(0) var<storage, read_write> out: array<f32>;
fn clampTo(max_: f32, x: f32) -> f32 { return max(max_, x); }
fn twice(sign: f32) -> f32 { return (sign * 2.0); }
@compute @workgroup_size(1) fn main() {
  let fract_ = fract((sin(out[1]) * 43758.5453123));
  let _gv0 = out[2];
  let sign = twice(_gv0);
  out[0] = (clampTo(fract_, _gv0) + sign);
}`,
  },
];

/** The measurement jobs of Q1b. */
const q1bJobs = (): Job[] =>
  Q1B_PROBES.map(({ id, wgsl }) => ({
    id,
    wgsl,
    glsl: null,
    pipeline: null,
    pipelineSkip: 'a measurement of Q1b',
    probe: id,
  }));

/** Print the reserved-names leg's verdicts; the number of failures. */
function reservedNamesVerdicts(all: readonly Job[], verdicts: readonly Verdict[]): number {
  const byId = new Map(verdicts.map((v) => [v.id, v] as const));
  let failures = 0;
  let renamed = 0;
  const refusedWgsl = new Set<string>();
  const refusedGlsl = new Set<string>();
  const sentinelsRefused = { wgsl: false, glsl: false };
  for (const job of all) {
    if (job.reserved === undefined) continue;
    const { name, kind, shape, form } = job.reserved;
    const v = byId.get(job.id);
    if (v === undefined) {
      failures += 1;
      console.error(`FAIL  ${job.id}  no verdict`);
      continue;
    }
    if (form === 'renamed') {
      renamed += 1;
      const glslFailed = (v.glslErrors?.length ?? 0) > 0;
      if (v.wgslErrors.length === 0 && !glslFailed) continue;
      failures += 1;
      console.log(`FAIL  ${job.id}  a ${kind} named ${name} (${shape}), as the writers emit it`);
      for (const e of v.wgslErrors) console.log(`        wgsl: ${e}`);
      for (const e of v.glslErrors ?? []) console.log(`        glsl: ${e}`);
      continue;
    }
    if (v.wgslErrors.length > 0 && WGSL_RESERVED.has(name)) {
      refusedWgsl.add(name);
      if (name === RESERVED_SENTINELS.wgsl) sentinelsRefused.wgsl = true;
    }
    if ((v.glslErrors?.length ?? 0) > 0 && GLSL_ES300_RESERVED.has(name)) {
      refusedGlsl.add(name);
      if (name === RESERVED_SENTINELS.glsl) sentinelsRefused.glsl = true;
    }
  }
  const wgslFloor = RESERVED_NAMES.filter((n) => WGSL_RESERVED.has(n));
  const glslFloor = RESERVED_NAMES.filter((n) => GLSL_ES300_RESERVED.has(n));
  const missWgsl = wgslFloor.filter((n) => !refusedWgsl.has(n));
  // The GLSL names ANGLE takes as identifiers in every kind (measured on this gate, 2026-10-13):
  // their renamed form is still emitted, and the instrument cannot see them, so they are listed.
  const missGlsl = glslFloor.filter((n) => !refusedGlsl.has(n) && !ANGLE_ACCEPTS_UNDONE.has(n));
  const accepted = glslFloor.filter((n) => ANGLE_ACCEPTS_UNDONE.has(n) && !refusedGlsl.has(n));
  if (accepted.length > 0)
    console.log(
      `reserved names ANGLE accepts undone in every kind (measured): ${accepted.join(', ')}`,
    );
  if (renamed === 0) {
    failures += 1;
    console.error('FAIL instrument: the reserved-names leg has no renamed job');
  }
  if (!sentinelsRefused.wgsl || !sentinelsRefused.glsl) {
    failures += 1;
    console.error(
      `FAIL instrument: the reserved-names leg did not refuse its sentinels (WGSL "${RESERVED_SENTINELS.wgsl}", GLSL "${RESERVED_SENTINELS.glsl}")`,
    );
  }
  for (const n of missWgsl) {
    failures += 1;
    console.error(
      `FAIL instrument: Tint accepted every undone kind of the WGSL-reserved name "${n}"`,
    );
  }
  for (const n of missGlsl) {
    failures += 1;
    console.error(
      `FAIL instrument: ANGLE accepted every undone kind of the GLSL-reserved name "${n}"`,
    );
  }
  console.log(
    `reserved names: ${String(RESERVED_NAMES.length)} names x ${String(renamed)} renamed jobs in ${String(
      RESERVED_KINDS.compute.length + RESERVED_KINDS.graphics.length,
    )} kind-shape pairs; Tint refused the undone form of ${String(refusedWgsl.size)} of ${String(
      wgslFloor.length,
    )} WGSL-reserved names, ANGLE of ${String(refusedGlsl.size)} of ${String(glslFloor.length)} GLSL-reserved names` +
      (failures === 0 ? ' — the leg can fail' : ''),
  );
  return failures;
}

/** Print the Q1b measurements, which the gate does not judge. */
function q1bReport(verdicts: readonly Verdict[]): void {
  for (const { id, wgsl } of Q1B_PROBES) {
    const v = verdicts.find((x) => x.id === id);
    if (v === undefined) continue;
    const result =
      v.wgslErrors.length === 0 ? 'accepted by Tint' : `refused by Tint: ${v.wgslErrors[0]!}`;
    console.log(`measure ${id}: ${result}`);
    void wgsl;
  }
}

// ── The constant-expression leg (#368, #578, Rule 13.3) ──

/** Operations as a writer must not emit them, each of which Tint refuses: the instrument of the
 *  leg. They are the conversions that `settleConstExprs` replaces, in the `const-exprs` program's
 *  own shape, and the messages are the ones recorded at the head of `const-expr.ts`. `x` is read
 *  from a buffer, so only the divisor and the amount are constant. */
const REFUSED_SPELLINGS: readonly { readonly rhs: string; readonly message: string }[] = [
  { rhs: 'x / u32(-1.0)', message: 'integer division by zero is invalid' },
  { rhs: 'x % u32(-3.0)', message: 'integer division by zero is invalid' },
  { rhs: 'x / u32(V.x)', message: 'integer division by zero is invalid' },
  { rhs: 'x % u32(V.z)', message: 'integer division by zero is invalid' },
  { rhs: 'x / vec2<u32>(V.xz).x', message: 'integer division by zero is invalid' },
  {
    rhs: '(vec2<u32>(x, x + 1u) / vec2<u32>(V.xy)).y',
    message: 'integer division by zero is invalid',
  },
  { rhs: 'x << u32(4294967296.0)', message: 'shift left value must be less than the bit width' },
  { rhs: 'x << u32(V.w)', message: 'shift left value must be less than the bit width' },
  { rhs: 'u32(i32(x) / sign(i32(T.x)))', message: 'integer division by zero is invalid' },
];

/** What the WGSL of the `const-exprs` value case must not hold: a conversion of a constant that
 *  is still a divisor or a shift amount. The names are that case's own. */
const CONVERSIONS_SETTLED = [
  'u32(V.x)',
  'u32(V.z)',
  'u32(V.w)',
  'vec2<u32>(V.xz)',
  'vec2<u32>(V.xy)',
  'sign(i32(T.x))',
];

/** The refused spellings as jobs: a compute entry over `out`, with the module constants `V` and
 *  `T` the `const-exprs` program has. */
function refusedSpellingJobs(): Job[] {
  return REFUSED_SPELLINGS.map(({ rhs, message }) => ({
    id: `const-exprs/refused: ${rhs}`,
    wgsl: `const V: vec4<f32> = vec4<f32>(-1.0, 3.0, -3.0, 4294967296.0);
const T: vec2<f32> = vec2<f32>(0.5, -2.0);
@group(0) @binding(0) var<storage, read_write> out: array<u32>;
@compute @workgroup_size(1)
fn main() {
  let x = out[0];
  out[1] = ${rhs};
}
`,
    glsl: null,
    pipeline: null,
    pipelineSkip: 'a spelling the constant-expression leg hands Tint to refuse',
    refused: message,
  }));
}

function jobs(): Job[] {
  const readable = readableJobs();
  return [...readable, ...compactJobs(readable, CUT)];
}

function readableJobs(): Job[] {
  return [
    ...ALL_EXAMPLES,
    ...PASS_EXAMPLES,
    ...CONSOLE_EXAMPLES,
    ...DECLARED_NAMES_EXAMPLES,
    ...ENTRY_WRAPPER_EXAMPLES,
    ...MOVED_LOCAL_EXAMPLES,
    ...ENDLESS_LOOP_EXAMPLES,
    ...MODULE_OBJECT_NAME_EXAMPLES,
    ...SHADOWED_CALL_EXAMPLES,
    ...TEMPORARY_NAME_EXAMPLES,
    ...CASE_SCOPE_EXAMPLES,
    ...LOOP_HEADER_EXAMPLES,
    ...DROPPED_VALUE_EXAMPLES,
    ...HELPER_NAME_EXAMPLES,
    ...STORAGE_COPY_EXAMPLES,
    ...WRITTEN_COUNTER_EXAMPLES,
    ...CONST_CALL_EXAMPLES,
    ...CONST_BIND_EXAMPLES,
    ...ENTRY_IO_EXAMPLES,
    ...OPEN_LOOP_EXAMPLES,
    ...SCALAR_CAST_EXAMPLES,
    ...RECURSION_EXAMPLES,
  ]
    .map((ex) => {
      const cut = ex.id === CUT;
      const wgsl = emitModule(ex.module);
      const emittedWgsl = cut ? corrupt(wgsl) : wgsl;
      const { glsl, ...pair } = renderPairOf(ex.module, ex.renderable, emittedWgsl);
      return {
        id: ex.id,
        wgsl: emittedWgsl,
        glsl:
          glsl && cut ? { vertex: corrupt(glsl.vertex), fragment: corrupt(glsl.fragment) } : glsl,
        ...pair,
      };
    })
    .concat(
      kernelJobs(),
      hostLinkJobs(),
      deviceRangeJobs(),
      kernelSourceJobs('kernel-names', KERNEL_NAMES_SOURCE),
      kernelSourceJobs('kernel-host-locals', KERNEL_HOST_LOCAL_SOURCE),
      kernelSourceJobs('kernel-callback-writes', KERNEL_CALLBACK_WRITE_SOURCE),
      kernelTextJobs('kernel-closures', kernelClosureModule()),
      kernelTextJobs('kernel-closures', kernelCollectionClosureModule()),
      passProgramJobs(),
      overrideLengthJobs(),
      glslLibraryJobs(),
      hostSymbolJobs(),
      declaredNamesJobs(),
      refusedSpellingJobs(),
      wrapperSpellingJobs(),
      constCallJobs(),
      constBindJobs(),
      constBindModuleJobs(),
      entryIoJobs(),
      reservedNamesJobs(),
      q1bJobs(),
      mutantJobs(),
    );
}

/** The optional WebGPU features the corpus needs, derived from the modules themselves rather
 *  than listed by hand: a capability an example requires translates into the `requiredFeatures`
 *  string the WGSL target wants, which is exactly what a host would pass `requestDevice`. An
 *  example that opts into nothing contributes nothing, so this is empty for most corpora. */
function wantedFeatures(): string[] {
  const caps = new Set<Capability>();
  for (const ex of [...ALL_EXAMPLES, ...PASS_EXAMPLES])
    for (const c of reflect(ex.module).requiredFeatures) caps.add(c);
  // The subgroup variant of a kernel function (change 0119) is a text the example's own
  // reflection does not require: the corpus asks for the feature where one exists.
  if (kernelJobs().some((j) => j.id.endsWith('+subgroup'))) caps.add('subgroups');
  return [...new Set(hostFeaturesFor(wgslBackend, [...caps]))].sort();
}

/** A page on loopback — a secure context, so `navigator.gpu` exists. Serves one empty document. */
function serve(
  entries: string,
  rhi: string,
  hostCanvas: string,
  hostLimits: string,
  volume: string,
): Promise<Server> {
  const scripts = new Map([
    ['/entries.js', entries],
    ['/rhi.js', rhi],
    ['/host-canvas.js', hostCanvas],
    ['/host-limits.js', hostLimits],
    ['/volume.js', volume],
  ]);
  return new Promise((resolveServer) => {
    const server = createServer((req, res) => {
      const script = scripts.get(req.url ?? '');
      if (script !== undefined) {
        res.setHeader('content-type', 'text/javascript; charset=utf-8');
        res.end(script);
        return;
      }
      res.setHeader('content-type', 'text/html; charset=utf-8');
      res.end('<!doctype html><title>typeshade compile gate</title>');
    });
    server.listen(0, '127.0.0.1', () => resolveServer(server));
  });
}

/** Runs INSIDE the browser. Plain DOM + WebGPU + WebGL2 — nothing from this package. */
async function compileInPage(input: {
  jobs: Job[];
  broken: string;
  brokenPipeline: { code: string; vertexEntry: string; fragmentEntry: string };
  wanted: string[];
}): Promise<PageReport> {
  if (!('gpu' in navigator) || navigator.gpu === undefined) {
    throw new Error('navigator.gpu is absent — WebGPU is not reachable in this browser');
  }
  const adapter = await navigator.gpu.requestAdapter();
  if (adapter === null) throw new Error('requestAdapter() returned null — no WebGPU adapter');
  // The OPTIONAL features the corpus asks for, intersected with what this adapter has.
  // `requestDevice()` with no list gives a device with none of them, and Tint then refuses
  // `enable clip_distances;` with `extension 'clip_distances' is not allowed in the current
  // environment` — which reads like a bad emit and is not one. An example that needs a
  // feature the adapter genuinely lacks is reported below rather than silently compiled
  // against a device that cannot honour it.
  const granted = input.wanted.filter((f) => adapter.features.has(f as GPUFeatureName));
  const missing = input.wanted.filter((f) => !adapter.features.has(f as GPUFeatureName));
  const device = await adapter.requestDevice({ requiredFeatures: granted as GPUFeatureName[] });
  const info = adapter.info;
  const adapterLabel = `${info.vendor || '?'} / ${info.architecture || '?'} / ${info.description || info.device || '?'}`;

  async function wgslErrors(code: string): Promise<string[]> {
    device.pushErrorScope('validation');
    const module = device.createShaderModule({ code });
    const compilation = await module.getCompilationInfo();
    const scope = await device.popErrorScope();
    const errors = compilation.messages
      .filter((m) => m.type === 'error')
      .map((m) => `${String(m.lineNum)}:${String(m.linePos)} ${m.message}`);
    if (scope !== null) errors.push(`validation: ${scope.message}`);
    return errors;
  }

  /** Create the render pipeline and return the validation errors. A stage rule and the
   *  uniformity analysis are reported HERE, not at `createShaderModule`. */
  async function pipelineErrors(
    code: string,
    spec: { vertexEntry: string; fragmentEntry: string; buffers: unknown[]; targets: unknown[] },
  ): Promise<string[]> {
    device.pushErrorScope('validation');
    const errors: string[] = [];
    try {
      const module = device.createShaderModule({ code });
      device.createRenderPipeline({
        layout: 'auto',
        vertex: {
          module,
          entryPoint: spec.vertexEntry,
          buffers: spec.buffers as GPUVertexBufferLayout[],
        },
        fragment: {
          module,
          entryPoint: spec.fragmentEntry,
          targets: spec.targets as GPUColorTargetState[],
        },
      });
    } catch (e) {
      errors.push(`threw: ${e instanceof Error ? e.message : String(e)}`);
    }
    const scope = await device.popErrorScope();
    if (scope !== null) errors.push(scope.message);
    return errors;
  }

  const gl = document.createElement('canvas').getContext('webgl2');
  if (gl === null) throw new Error('getContext("webgl2") returned null — WebGL2 is not reachable');

  // An arrow, not a `function` declaration: a declaration is hoisted, so TS analyses its body
  // with `gl`'s DECLARED type and the null-check above never reaches it (TS18047 on every use).
  const glslErrors = (vertex: string, fragment: string): string[] => {
    const errors: string[] = [];
    const stage = (type: number, source: string, label: string): WebGLShader | null => {
      const shader = gl.createShader(type);
      if (shader === null) {
        errors.push(`${label}: createShader returned null`);
        return null;
      }
      gl.shaderSource(shader, source);
      gl.compileShader(shader);
      if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
        errors.push(`${label}: ${gl.getShaderInfoLog(shader) ?? 'compile failed with no log'}`);
        gl.deleteShader(shader);
        return null;
      }
      return shader;
    };
    const vs = stage(gl.VERTEX_SHADER, vertex, 'vertex');
    const fs = stage(gl.FRAGMENT_SHADER, fragment, 'fragment');
    if (vs !== null && fs !== null) {
      const program = gl.createProgram();
      if (program === null) {
        errors.push('link: createProgram returned null');
      } else {
        gl.attachShader(program, vs);
        gl.attachShader(program, fs);
        gl.linkProgram(program);
        if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
          errors.push(`link: ${gl.getProgramInfoLog(program) ?? 'link failed with no log'}`);
        }
        gl.deleteProgram(program);
      }
    }
    if (vs !== null) gl.deleteShader(vs);
    if (fs !== null) gl.deleteShader(fs);
    return errors;
  };

  // The instrument check, FIRST: each compiler must report a non-program.
  const brokenWgslReported = (await wgslErrors(input.broken)).length > 0;
  const brokenGlslReported = glslErrors(input.broken, input.broken).length > 0;
  // The pipeline leg's own instrument, and it must be a shader `createShaderModule` ACCEPTS:
  // a module-level error would be caught by the WGSL leg above and would say nothing about
  // whether pipeline creation is watched. A `@location` vertex input with no vertex buffer
  // is invalid for the pipeline alone.
  const brokenPipelineReported =
    (await wgslErrors(input.brokenPipeline.code)).length === 0 &&
    (
      await pipelineErrors(input.brokenPipeline.code, {
        vertexEntry: input.brokenPipeline.vertexEntry,
        fragmentEntry: input.brokenPipeline.fragmentEntry,
        buffers: [],
        targets: [{ format: 'rgba8unorm' }],
      })
    ).length > 0;

  const verdicts: Verdict[] = [];
  for (const job of input.jobs) {
    verdicts.push({
      id: job.id,
      wgslErrors: await wgslErrors(job.wgsl),
      glslErrors: job.glsl === null ? null : glslErrors(job.glsl.vertex, job.glsl.fragment),
      pipelineErrors:
        job.pipeline === null
          ? null
          : await pipelineErrors(job.pipelineWgsl ?? job.wgsl, job.pipeline),
    });
  }
  return {
    adapter: adapterLabel,
    granted,
    missing,
    brokenWgslReported,
    brokenGlslReported,
    brokenPipelineReported,
    verdicts,
  };
}

/** One program of a pass graph as the page draws it: '' names the example's own file, drawn
 *  last into the canvas. */
interface GraphProgram {
  readonly name: string;
  readonly vertex: string;
  readonly fragment: string;
  /** The WGSL half, which the WebGPU draw of the graph runs, with its entries and bindings. */
  readonly wgsl: string;
  readonly vertexEntry: string;
  readonly fragmentEntry: string;
  readonly bindings: readonly {
    readonly name: string;
    readonly group: number;
    readonly binding: number;
    readonly kind: string;
    readonly glslBlock?: string;
    readonly emittedGlsl?: string;
  }[];
  /** The uniform block's size and the WGSL offsets of its fields, or null for none. */
  readonly uniform: { readonly size: number; readonly offsets: Record<string, number> } | null;
}

/** An example drawn in several passes, for the passes leg. */
interface Graph {
  readonly id: string;
  readonly programs: readonly GraphProgram[];
  /** Whether some pass is read as the frame before: by itself, or by a pass drawn before it. */
  readonly history: boolean;
}

interface GraphVerdict {
  readonly id: string;
  readonly errors: readonly string[];
  /** Distinct colours in the canvas at frame 0 and at frame 30. */
  readonly colours: readonly [number, number];
  /** Pixels that differ at frame 30 between the draw with history and the one without. */
  readonly historyDiffers: number;
  /** The float render target, or `RGBA8` where `EXT_color_buffer_float` is absent. */
  readonly target: string;
  /** The canvas at frame 30, drawn with history, as WebGL2 reads it back: RGBA, the bottom row
   *  first. Empty where a program did not link. */
  readonly frame30: readonly number[];
}

/** The same graph drawn on WebGPU: the canvas at frame 30, RGBA, the top row first. */
interface GpuGraphVerdict {
  readonly id: string;
  readonly errors: readonly string[];
  readonly pixels: readonly number[];
}

/** The pass graphs of the corpus, with what each program reads. */
function graphs(): Graph[] {
  return ALL_EXAMPLES.filter((ex) => ex.passes !== undefined).map((ex) => {
    const passes = ex.passes ?? [];
    const modules = [...passes.map((p) => p.module), ex.module];
    // A pass is read as the frame before by itself or by a pass drawn before it.
    const history = passes.some((p, i) =>
      modules.slice(0, i + 1).some((m) => m.bindings.some((b) => b.name === p.name)),
    );
    const cut = (text: string, name: string): string =>
      `${ex.id}.${name}` === CUT ? corrupt(text) : text;
    return {
      id: ex.id,
      history,
      programs: [
        ...passes.map((p) => ({ name: p.name, module: p.module })),
        { name: '', module: ex.module },
      ].map(({ name, module }) => {
        const r = reflect(module);
        const block = r.uniforms[0];
        const entry = (stage: string): string =>
          r.entries.find((e) => e.stage === stage)?.name ?? '';
        return {
          name,
          vertex: emitGlslModule(module, 'vertex'),
          fragment: cut(emitGlslModule(module, 'fragment'), name),
          wgsl: emitModule(module),
          vertexEntry: entry('vertex'),
          fragmentEntry: entry('fragment'),
          bindings: r.bindGroups.flatMap((g) =>
            g.entries.map((e) => ({
              name: e.name,
              group: g.group,
              binding: e.binding,
              kind: e.resourceKind,
              ...(e.glslBlock !== undefined ? { glslBlock: e.glslBlock } : {}),
              ...(e.emittedGlsl !== undefined ? { emittedGlsl: e.emittedGlsl } : {}),
            })),
          ),
          uniform: block
            ? {
                size: block.size,
                offsets: Object.fromEntries(block.fields.map((f) => [f.name, f.offset])),
              }
            : null,
        };
      }),
    };
  });
}

/** The canvas the passes leg draws each graph at. */
const GRAPH_SIZE: [number, number] = [96, 72];

/** Runs INSIDE the browser. Draws each pass graph on WebGL2 as a host does (change 0026). */
function drawGraphsInPage(input: { graphs: Graph[]; size: [number, number] }): GraphVerdict[] {
  const [W, H] = input.size;
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const gl = canvas.getContext('webgl2', { preserveDrawingBuffer: true });
  if (gl === null) throw new Error('getContext("webgl2") returned null — WebGL2 is not reachable');
  const float = gl.getExtension('EXT_color_buffer_float') !== null;
  const verdicts: GraphVerdict[] = [];

  for (const graph of input.graphs) {
    const errors: string[] = [];
    const passNames = graph.programs.filter((p) => p.name !== '').map((p) => p.name);
    const link = (program: GraphProgram): WebGLProgram | null => {
      const shader = (type: number, source: string): WebGLShader | null => {
        const sh = gl.createShader(type);
        if (sh === null) return null;
        gl.shaderSource(sh, source);
        gl.compileShader(sh);
        if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) {
          errors.push(
            `${program.name || 'example'}: ${gl.getShaderInfoLog(sh) ?? 'compile failed'}`,
          );
          return null;
        }
        return sh;
      };
      const vs = shader(gl.VERTEX_SHADER, program.vertex);
      const fs = shader(gl.FRAGMENT_SHADER, program.fragment);
      if (vs === null || fs === null) return null;
      const p = gl.createProgram();
      if (p === null) {
        errors.push(`${program.name || 'example'}: createProgram returned null`);
        return null;
      }
      gl.attachShader(p, vs);
      gl.attachShader(p, fs);
      gl.linkProgram(p);
      if (!gl.getProgramParameter(p, gl.LINK_STATUS)) {
        errors.push(`${program.name || 'example'}: ${gl.getProgramInfoLog(p) ?? 'link failed'}`);
        return null;
      }
      return p;
    };
    const programs = graph.programs.map(link);
    if (programs.some((p) => p === null)) {
      verdicts.push({
        id: graph.id,
        errors,
        colours: [0, 0],
        historyDiffers: 0,
        target: '',
        frame30: [],
      });
      continue;
    }

    // Two textures a pass, written in turn: this frame's, and the frame before's.
    const target = (): WebGLTexture => {
      const t = gl.createTexture();
      if (t === null) throw new Error('createTexture returned null');
      gl.bindTexture(gl.TEXTURE_2D, t);
      gl.texImage2D(
        gl.TEXTURE_2D,
        0,
        float ? gl.RGBA16F : gl.RGBA8,
        W,
        H,
        0,
        gl.RGBA,
        float ? gl.HALF_FLOAT : gl.UNSIGNED_BYTE,
        null,
      );
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      return t;
    };
    const fbo = gl.createFramebuffer();
    const fresh = () => passNames.map(() => [target(), target()] as [WebGLTexture, WebGLTexture]);
    const clear = (textures: [WebGLTexture, WebGLTexture][]) => {
      for (const pair of textures)
        for (const t of pair) {
          gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
          gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, t, 0);
          gl.clearColor(0, 0, 0, 0);
          gl.clear(gl.COLOR_BUFFER_BIT);
        }
    };

    // The uniform block, laid out as the driver reports it, and the three fields a host fills.
    const blocks = programs.map((p, i) => {
      const program = p as WebGLProgram;
      const ub = graph.programs[i]!.bindings.find(
        (b) => b.kind === 'uniform-buffer' && b.glslBlock !== undefined,
      );
      const expected = graph.programs[i]!.uniform !== null;
      if (ub === undefined) {
        if (expected)
          errors.push(
            `${graph.programs[i]!.name || 'example'}: no glslBlock for its uniform block`,
          );
        return null;
      }
      const index = gl.getUniformBlockIndex(program, ub.glslBlock!);
      if (index === gl.INVALID_INDEX) return null;
      const size = gl.getActiveUniformBlockParameter(
        program,
        index,
        gl.UNIFORM_BLOCK_DATA_SIZE,
      ) as number;
      const fields = ['time', 'resolution', 'frame'];
      const found =
        gl.getUniformIndices(
          program,
          fields.map((f) => `${ub.emittedGlsl ?? ub.name}.${f}`),
        ) ?? [];
      const indices = [...found];
      const offsets = new Map<string, number>();
      fields.forEach((f, i) => {
        const at = indices[i];
        if (at === undefined || at === gl.INVALID_INDEX) return;
        offsets.set(f, (gl.getActiveUniforms(program, [at], gl.UNIFORM_OFFSET) as number[])[0]!);
      });
      const buffer = gl.createBuffer();
      gl.bindBuffer(gl.UNIFORM_BUFFER, buffer);
      gl.bufferData(gl.UNIFORM_BUFFER, size, gl.DYNAMIC_DRAW);
      gl.uniformBlockBinding(program, index, 0);
      return { size, offsets, buffer };
    });

    const drawFrame = (frame: number, textures: [WebGLTexture, WebGLTexture][]): void => {
      programs.forEach((p, i) => {
        const program = p as WebGLProgram;
        gl.useProgram(program);
        const block = blocks[i];
        if (block) {
          const bytes = new DataView(new ArrayBuffer(block.size));
          const at = (f: string) => block.offsets.get(f);
          if (at('time') !== undefined) bytes.setFloat32(at('time')!, frame / 60, true);
          if (at('resolution') !== undefined) {
            bytes.setFloat32(at('resolution')!, W, true);
            bytes.setFloat32(at('resolution')! + 4, H, true);
          }
          if (at('frame') !== undefined) bytes.setUint32(at('frame')!, frame, true);
          gl.bindBuffer(gl.UNIFORM_BUFFER, block.buffer);
          gl.bufferSubData(gl.UNIFORM_BUFFER, 0, bytes);
          gl.bindBufferBase(gl.UNIFORM_BUFFER, 0, block.buffer);
        }
        // Rule 3 of change 0026: an earlier pass is read as this frame's output, the pass
        // itself or a later one as the frame before's.
        passNames.forEach((name, j) => {
          const location = gl.getUniformLocation(program, name);
          if (location === null) return;
          const pair = textures[j]!;
          const written = pair[frame % 2]!;
          const before = pair[(frame + 1) % 2]!;
          gl.activeTexture(gl.TEXTURE0 + j);
          gl.bindTexture(gl.TEXTURE_2D, j < i ? written : before);
          gl.uniform1i(location, j);
        });
        const last = i === programs.length - 1;
        gl.bindFramebuffer(gl.FRAMEBUFFER, last ? null : fbo);
        if (!last)
          gl.framebufferTexture2D(
            gl.FRAMEBUFFER,
            gl.COLOR_ATTACHMENT0,
            gl.TEXTURE_2D,
            textures[i]![frame % 2]!,
            0,
          );
        gl.viewport(0, 0, W, H);
        gl.drawArrays(gl.TRIANGLES, 0, 3);
      });
    };
    const read = (): Uint8Array => {
      const pixels = new Uint8Array(W * H * 4);
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      gl.readPixels(0, 0, W, H, gl.RGBA, gl.UNSIGNED_BYTE, pixels);
      return pixels;
    };
    const colours = (pixels: Uint8Array): number => {
      const seen = new Set<number>();
      for (let k = 0; k < pixels.length; k += 4)
        seen.add((pixels[k]! << 16) | (pixels[k + 1]! << 8) | pixels[k + 2]!);
      return seen.size;
    };

    const textures = fresh();
    clear(textures);
    drawFrame(0, textures);
    const first = read();
    for (let frame = 1; frame <= 30; frame += 1) drawFrame(frame, textures);
    const withHistory = read();
    // Frame 30 again with no frame before it: every pass output starts from zeroes.
    const blank = fresh();
    clear(blank);
    drawFrame(30, blank);
    const without = read();
    let differs = 0;
    for (let k = 0; k < withHistory.length; k += 4)
      if (
        Math.abs(withHistory[k]! - without[k]!) > 2 ||
        Math.abs(withHistory[k + 1]! - without[k + 1]!) > 2 ||
        Math.abs(withHistory[k + 2]! - without[k + 2]!) > 2
      )
        differs += 1;
    const glError = gl.getError();
    if (glError !== gl.NO_ERROR) errors.push(`gl error 0x${glError.toString(16)}`);
    verdicts.push({
      id: graph.id,
      errors,
      colours: [colours(first), colours(withHistory)],
      historyDiffers: differs,
      target: float ? 'RGBA16F' : 'RGBA8',
      frame30: Array.from(withHistory),
    });
  }
  return verdicts;
}

/** Runs INSIDE the browser. Draws each pass graph on WebGPU the way the WebGL2 leg does: the
 *  passes in order into `rgba16float` textures the size of the canvas, two a pass written in
 *  turn, then the example into an `rgba8unorm` target, and reads that target back at frame 30. */
async function drawGraphsOnWebGpu(input: {
  graphs: Graph[];
  size: [number, number];
}): Promise<GpuGraphVerdict[]> {
  const [W, H] = input.size;
  const adapter = await navigator.gpu.requestAdapter();
  if (adapter === null) throw new Error('requestAdapter() returned null — no WebGPU adapter');
  const device = await adapter.requestDevice();
  const verdicts: GpuGraphVerdict[] = [];
  for (const graph of input.graphs) {
    const errors: string[] = [];
    const pixels: number[] = [];
    const passNames = graph.programs.filter((p) => p.name !== '').map((p) => p.name);
    device.pushErrorScope('validation');
    try {
      const output = (): GPUTexture =>
        device.createTexture({
          size: [W, H],
          format: 'rgba16float',
          usage: GPUTextureUsage.RENDER_ATTACHMENT | GPUTextureUsage.TEXTURE_BINDING,
        });
      const pairs = passNames.map(() => [output(), output()]);
      const canvas = device.createTexture({
        size: [W, H],
        format: 'rgba8unorm',
        usage: GPUTextureUsage.RENDER_ATTACHMENT | GPUTextureUsage.COPY_SRC,
      });
      const sampler = device.createSampler({ magFilter: 'linear', minFilter: 'linear' });
      // The fp64 guard reads a white texel, as every host gives it.
      const white = device.createTexture({
        size: [1, 1],
        format: 'rgba8unorm',
        usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_DST,
      });
      device.queue.writeTexture(
        { texture: white },
        new Uint8Array([255, 255, 255, 255]),
        {},
        [1, 1],
      );
      const visibility = GPUShaderStage.VERTEX | GPUShaderStage.FRAGMENT;
      const programs = graph.programs.map((program, i) => {
        const last = i === graph.programs.length - 1;
        const groups = new Map<number, GPUBindGroupLayoutEntry[]>();
        for (const b of program.bindings) {
          const list = groups.get(b.group) ?? [];
          groups.set(b.group, list);
          if (b.kind === 'uniform-buffer')
            list.push({ binding: b.binding, visibility, buffer: { type: 'uniform' } });
          else if (b.kind === 'texture')
            list.push({ binding: b.binding, visibility, texture: { sampleType: 'float' } });
          else if (b.kind === 'sampler')
            list.push({ binding: b.binding, visibility, sampler: { type: 'filtering' } });
          else
            throw new Error(
              `${program.name || 'example'}: binds a ${b.kind}, which the passes leg does not fill`,
            );
        }
        const top = Math.max(-1, ...groups.keys());
        const layouts = Array.from({ length: top + 1 }, (_, g) =>
          device.createBindGroupLayout({ entries: groups.get(g) ?? [] }),
        );
        const module = device.createShaderModule({ code: program.wgsl });
        const pipeline = device.createRenderPipeline({
          layout: device.createPipelineLayout({ bindGroupLayouts: layouts }),
          vertex: { module, entryPoint: program.vertexEntry },
          fragment: {
            module,
            entryPoint: program.fragmentEntry,
            targets: [{ format: last ? 'rgba8unorm' : 'rgba16float' }],
          },
          primitive: { topology: 'triangle-list' },
        });
        const uniform = program.uniform
          ? device.createBuffer({
              size: Math.max(16, program.uniform.size),
              usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST,
            })
          : null;
        return { program, pipeline, layouts, uniform };
      });
      const drawFrame = (frame: number): void => {
        const encoder = device.createCommandEncoder();
        programs.forEach(({ program, pipeline, layouts, uniform }, i) => {
          const block = program.uniform;
          if (uniform !== null && block !== null) {
            // The three fields the WebGL2 leg fills, with the same values.
            const bytes = new DataView(new ArrayBuffer(block.size));
            const time = block.offsets['time'];
            const resolution = block.offsets['resolution'];
            const count = block.offsets['frame'];
            if (time !== undefined) bytes.setFloat32(time, frame / 60, true);
            if (resolution !== undefined) {
              bytes.setFloat32(resolution, W, true);
              bytes.setFloat32(resolution + 4, H, true);
            }
            if (count !== undefined) bytes.setUint32(count, frame, true);
            device.queue.writeBuffer(uniform, 0, bytes.buffer);
          }
          // Rule 3 of change 0026: an earlier pass is read as this frame's output, the pass
          // itself or a later one as the frame before's.
          const passView = (name: string): GPUTextureView => {
            const j = passNames.indexOf(name);
            const pair = pairs[j];
            if (pair === undefined)
              throw new Error(`${program.name || 'example'}: no pass '${name}' to read`);
            return pair[j < i ? frame % 2 : (frame + 1) % 2]!.createView();
          };
          const groups = layouts.map((layout, g) =>
            device.createBindGroup({
              layout,
              entries: program.bindings
                .filter((b) => b.group === g)
                .map((b) => ({
                  binding: b.binding,
                  resource:
                    b.kind === 'uniform-buffer'
                      ? { buffer: uniform! }
                      : b.kind === 'sampler'
                        ? sampler
                        : b.name === '_fp64'
                          ? white.createView()
                          : passView(b.name),
                })),
            }),
          );
          const last = i === programs.length - 1;
          const pass = encoder.beginRenderPass({
            colorAttachments: [
              {
                view: (last ? canvas : pairs[i]![frame % 2]!).createView(),
                clearValue: { r: 0, g: 0, b: 0, a: 0 },
                loadOp: 'clear',
                storeOp: 'store',
              },
            ],
          });
          pass.setPipeline(pipeline);
          groups.forEach((group, g) => pass.setBindGroup(g, group));
          pass.draw(3);
          pass.end();
        });
        device.queue.submit([encoder.finish()]);
      };
      for (let frame = 0; frame <= 30; frame += 1) drawFrame(frame);
      const stride = Math.ceil((W * 4) / 256) * 256;
      const readback = device.createBuffer({
        size: stride * H,
        usage: GPUBufferUsage.COPY_DST | GPUBufferUsage.MAP_READ,
      });
      const encoder = device.createCommandEncoder();
      encoder.copyTextureToBuffer({ texture: canvas }, { buffer: readback, bytesPerRow: stride }, [
        W,
        H,
      ]);
      device.queue.submit([encoder.finish()]);
      await readback.mapAsync(GPUMapMode.READ);
      const mapped = new Uint8Array(readback.getMappedRange());
      for (let y = 0; y < H; y += 1)
        for (let x = 0; x < W * 4; x += 1) pixels.push(mapped[y * stride + x]!);
      readback.unmap();
    } catch (error) {
      errors.push(error instanceof Error ? error.message : String(error));
    }
    const scoped = await device.popErrorScope();
    if (scoped !== null) errors.push(scoped.message);
    verdicts.push({ id: graph.id, errors, pixels });
  }
  device.destroy();
  return verdicts;
}

/** Channels further apart than this, in 8-bit steps, make two pixels of the passes leg differ. */
const PASS_AGREE = 4;

/** The pixels at which two RGBA images of one size, rows in one order, differ. */
function differingPixels(a: readonly number[], b: readonly number[]): number {
  let differs = 0;
  for (let k = 0; k + 3 < a.length; k += 4)
    if (
      Math.abs(a[k]! - (b[k] ?? -255)) > PASS_AGREE ||
      Math.abs(a[k + 1]! - (b[k + 1] ?? -255)) > PASS_AGREE ||
      Math.abs(a[k + 2]! - (b[k + 2] ?? -255)) > PASS_AGREE
    )
      differs += 1;
  return differs;
}

/** An RGBA image of `width` pixels a row with its rows in the other order. */
function otherRowOrder(pixels: readonly number[], width: number): number[] {
  const rows: number[][] = [];
  for (let k = 0; k < pixels.length; k += width * 4) rows.push(pixels.slice(k, k + width * 4));
  return rows.reverse().flat();
}

/** Print the passes leg's verdicts; the number of failures. */
function graphVerdicts(
  all: readonly Graph[],
  verdicts: readonly GraphVerdict[],
  gpu: readonly GpuGraphVerdict[],
  size: readonly [number, number],
): number {
  let failures = 0;
  const history = new Map(all.map((g) => [g.id, g.history]));
  // WebGPU against WebGL2 at frame 30. WebGL2 reads its canvas back from the bottom row and
  // WebGPU from the top, so the WebGL2 rows are put in the other order first. The bound is one
  // pixel in a hundred.
  const bound = Math.floor((size[0] * size[1]) / 100);
  const onGpu = new Map(gpu.map((v) => [v.id, v]));
  const across = new Map<string, { differs: number; mirrored: number } | null>();
  for (const v of verdicts) {
    const g = onGpu.get(v.id);
    across.set(
      v.id,
      g && g.errors.length === 0 && g.pixels.length > 0 && v.frame30.length === g.pixels.length
        ? {
            differs: differingPixels(g.pixels, otherRowOrder(v.frame30, size[0])),
            mirrored: differingPixels(g.pixels, v.frame30),
          }
        : null,
    );
  }
  // Its instrument: the same comparison, made with the WebGL2 rows left in their own order,
  // which mirrors the picture, must see the mirror in some graph, or it could not see a pass
  // read upside down on one backend.
  const sees = [...across].filter(([, c]) => c !== null && c.mirrored > bound).map(([id]) => id);
  if (sees.length === 0) {
    console.error(
      'FAIL instrument: the WebGPU comparison sees no graph mirrored top to bottom — its ' +
        'verdicts could not tell a pass read upside down on one backend',
    );
    failures += 1;
  } else {
    console.log(
      `instrument: ${sees.join(', ')} drawn on WebGPU differs from itself on WebGL2 mirrored ` +
        'top to bottom — the WebGPU verdicts can fail',
    );
  }
  // The instrument: a graph with no pass read as the frame before must show no difference
  // between frame 30 with history and without, or the comparison cannot tell them apart.
  const control = verdicts.filter((v) => history.get(v.id) === false);
  const blind = control.length === 0 || control.some((v) => v.historyDiffers !== 0);
  if (blind) {
    console.error(
      'FAIL instrument: the passes leg has no graph without history, or one of them differs ' +
        'from itself drawn with no frame before — its history verdicts would be blind',
    );
    failures += 1;
  } else {
    console.log(
      `instrument: ${control.map((v) => v.id).join(', ')} reads no frame before and draws frame 30 ` +
        'the same with history and without — the history verdicts can fail',
    );
  }
  for (const v of verdicts) {
    const painted = v.colours[0] > 1 && v.colours[1] > 1;
    const needsHistory = history.get(v.id) === true;
    const compared = across.get(v.id) ?? null;
    const gpuErrors = onGpu.get(v.id)?.errors ?? ['not drawn on WebGPU'];
    const bad =
      v.errors.length > 0 ||
      !painted ||
      (needsHistory && v.historyDiffers === 0) ||
      compared === null ||
      compared.differs > bound;
    if (bad) failures += 1;
    console.log(
      `${bad ? 'FAIL' : 'ok  '}  ${v.id}  passes on WebGL2 into ${v.target || '—'}: ` +
        `${String(v.colours[0])} colours at frame 0, ${String(v.colours[1])} at frame 30` +
        (needsHistory
          ? `, ${String(v.historyDiffers)} pixels differ from frame 30 drawn with no frame before`
          : ', reads no frame before') +
        (compared === null
          ? '; not compared with WebGPU'
          : `; on WebGPU, ${String(compared.differs)} pixels differ at frame 30 (bound ${String(bound)})`),
    );
    for (const e of v.errors) console.log(`        ${e}`);
    if (compared === null) for (const e of gpuErrors) console.log(`        webgpu: ${e}`);
  }
  return failures;
}

/** How far a tier may land from WebGPU: a compute entry's values relative to 1 or their own
 *  size, and a draw's channels in 8-bit steps. */
const ENTRY_TOLERANCE = { compute: 1e-5, fragment: 2 } as const;

/** The render case (`scripts/render-case.ts`, #392): each frame drawn through the program runtime,
 *  colour and depth held to the picture the scene must hold. The instrument first
 *  (AGENTS.md#gate-discipline): the same frames drawn with a depth test the scene does not want
 *  must differ from that picture, or a frame that ignored its depth state would pass. Then a floor
 *  on what a frame holds, so a blank one cannot. */
function renderVerdicts(render: EntryReport['render'], tier: string): number {
  let failures = 0;
  const names = Object.keys(FRAMES) as FrameName[];
  // A frame that did not draw as it should has its own verdict below, which says why; the
  // instrument judges the frames that did.
  const judged = names.filter((name) => !('error' in render.right[name]));
  const blind: string[] = [];
  for (const name of judged) {
    const got = render.wrong[name];
    if ('error' in got) {
      blind.push(`frame ${name} did not draw (${got.error})`);
      continue;
    }
    const d = differences(got, expectedFrame(name));
    if (d.color + d.depth === 0) blind.push(`frame ${name} matched its picture`);
  }
  if (blind.length > 0) {
    console.error(
      `FAIL instrument: the render case on ${tier} drawn with depth 'less' where the scene needs 'greater' must differ from its picture, and ${blind.join('; ')} — its verdicts would be blind`,
    );
    failures += 1;
  } else if (judged.length > 0) {
    console.log(
      `instrument: the render case on ${tier} drawn with depth 'less' where the scene needs 'greater' DIFFERS from its picture — its verdicts can fail`,
    );
  } else {
    console.log(
      'instrument: not shown, since no frame of the render case drew as it should; its verdicts say why',
    );
  }
  for (const name of names) {
    const { what, colours: floor } = FRAMES[name];
    const got = render.right[name];
    if ('error' in got) {
      failures += 1;
      console.log(`FAIL  program render frame ${name} on ${tier}  ${what}: ${got.error}`);
      continue;
    }
    const d = differences(got, expectedFrame(name));
    const distinct = colours(got.color);
    const bad = d.color + d.depth > 0 || distinct < floor;
    if (bad) failures += 1;
    console.log(
      `${bad ? 'FAIL' : 'ok  '}  program render frame ${name} on ${tier}  ${what} (${String(distinct)} colours; ` +
        `${String(d.color)} colour and ${String(d.depth)} depth pixels differ from its picture)`,
    );
  }
  return failures;
}

/** Print the entry-call leg's verdicts; the number of failures. */
function entryVerdicts(r: EntryReport, b: { compute: number; fragment: number }): number {
  let failures = 0;
  if (r.perturbedReported) {
    console.log(
      'instrument: the entry comparison REPORTED a changed value — its verdicts can fail',
    );
  } else {
    console.error('FAIL instrument: the entry comparison missed a changed value');
    failures += 1;
  }
  const width = Math.max(...r.verdicts.map((v) => `${v.id}#${v.name}`.length));
  for (const v of r.verdicts) {
    const label = `${v.id}#${v.name}`.padEnd(width);
    if (v.error !== undefined) {
      failures += 1;
      console.log(`FAIL  ${label}  ${v.kind} on webgpu: ${v.error}`);
      continue;
    }
    const cells = v.tiers.map((t) => {
      if (t.skipped !== undefined) return `${t.tier} — (${t.skipped})`;
      if (t.error !== undefined) return `${t.tier} FAIL (${t.error})`;
      const ok = (t.worst ?? Infinity) <= ENTRY_TOLERANCE[v.kind];
      return `${t.tier} ${ok ? 'ok' : 'FAIL'} (worst ${String(t.worst)} over ${String(t.values)})`;
    });
    // A compute reference that wrote nothing would match any tier. A draw's reference is held
    // to WebGPU by its canvas's context in the page, and one flat colour is a frame like any.
    const blind = v.kind === 'compute' && (v.changed ?? 0) === 0;
    const produced =
      v.kind === 'compute' ? `${String(v.changed)} values written` : `${String(v.changed)} colours`;
    const bad = blind || cells.some((c) => c.includes(' FAIL'));
    if (bad) failures += 1;
    console.log(
      `${bad ? 'FAIL' : 'ok  '}  ${label}  ${v.kind} on webgpu (${produced}${blind ? ', which compares nothing' : ''}) against: ${cells.join(' · ')}`,
    );
  }
  // A compute case no example has (`scripts/compute-case.ts`) is there for a WebGL2 tier: one
  // that tier skipped, or never reached, has shown nothing.
  for (const name of ON_WEBGL2) {
    const v = r.verdicts.find((x) => x.id === `case:${name}`);
    const missing = ['webgl2', 'program webgl2'].filter(
      (tier) => v?.tiers.find((t) => t.tier === tier)?.worst === undefined,
    );
    if (missing.length > 0) {
      failures += 1;
      console.log(
        `FAIL  the compute case ${name} was not compared on ${missing.join(' and ')}: ${v === undefined ? 'it was not called' : 'that tier skipped it or failed'}`,
      );
    }
  }
  // A program case (`PROGRAM_CASES`) is there for the program runtime's WebGL2 tier alone.
  for (const name of Object.keys(PROGRAM_CASES)) {
    const v = r.verdicts.find((x) => x.id === `program:${name}`);
    if (v?.tiers.find((t) => t.tier === 'program webgl2')?.worst === undefined) {
      failures += 1;
      console.log(
        `FAIL  the program case ${name} was not compared on program webgl2: ${v === undefined ? 'it was not dispatched' : 'that tier skipped it or failed'}`,
      );
    }
  }
  failures += renderVerdicts(r.render, 'webgpu');
  failures += renderVerdicts(r.glRender, 'webgl2');
  const samplerFailures = samplerPairFailures(r.samplers);
  const lengthFailures = kernelLengthFailures(r.kernelLengths);
  const uniformFailures = bareUniformFailures(r.bareUniforms);
  for (const failure of uniformFailures) console.error(`FAIL bare uniforms: ${failure}`);
  failures += uniformFailures.length;
  console.log(
    `bare uniforms: ${r.bareUniforms.rows.length} host/manifest calls, ${r.bareUniforms.blocks.length} native block probes, independent pixels and changed-value/guard instruments · failures: ${uniformFailures.length}`,
  );
  for (const failure of lengthFailures) console.error(`FAIL kernel lengths: ${failure}`);
  failures += lengthFailures.length;
  console.log(
    `kernel lengths: ${String(r.kernelLengths.rows.length)} calls on WebGPU/WebGL2/CPU, independent element counts and changed-length instruments · failures: ${String(lengthFailures.length)}`,
  );
  for (const failure of samplerFailures) console.error(`FAIL sampler pairs: ${failure}`);
  failures += samplerFailures.length;
  console.log(
    `sampler pairs: ${String(r.samplers.rows.length)} sources on WebGPU/WebGL2, independent pixels and wrong-sampler instruments · failures: ${String(samplerFailures.length)}`,
  );
  // The canvas: the same picture as the `passes` frame, turned over onto the screen and back.
  {
    const got = r.glCanvas;
    if ('error' in got) {
      failures += 1;
      console.log(`FAIL  program render frame passes into a WebGL2 canvas: ${got.error}`);
    } else {
      const d = differences(got, expectedFrame('passes'));
      const bad = d.color + d.depth > 0;
      if (bad) failures += 1;
      console.log(
        `${bad ? 'FAIL' : 'ok  '}  program render frame passes into a WebGL2 canvas (${String(d.color)} colour and ${String(d.depth)} depth pixels differ from its picture)`,
      );
    }
  }
  console.log(
    `entry calls: ${String(b.compute)} compute entries and ${String(b.fragment)} fragment entries of the examples, ` +
      `called through their host modules · failures: ${String(failures)}`,
  );
  return failures;
}

// ── The declared-names leg: the sweep's verdicts, and the values ──

/** How many of the names a target predeclares its compiler must refuse when a function is declared
 *  under the name itself, and which it must refuse whatever the count: a type, an enumerant, a
 *  builtin function. Measured on Tint and on ANGLE when the leg was written (the floors sit under
 *  what they reported) and printed on every run, so a compiler that came to accept more is seen. */
const OWN_NAME_INSTRUMENT = {
  // Tint refused 64 of the 268: a name is refused where the subject modules use what it hides,
  // which is every type, enumerant and builtin function they write.
  wgsl: {
    floor: 60,
    sentinels: ['f32', 'read', 'select', 'textureLoad', 'rgba8unorm'],
    names: WGSL_PREDECLARED,
  },
  // ANGLE refused 83 of the 89 whatever the module uses. The other six (`mix`, `texture`,
  // `textureLod`, `textureGrad`, `texelFetch`, `textureSize`) it accepts for a function of a
  // signature the built-in does not have, so none of them is a sentinel.
  glsl: {
    floor: 80,
    sentinels: ['fract', 'sin', 'abs', 'dFdx'],
    names: GLSL_ES300_BUILTIN_FUNCTIONS,
  },
} as const;

/** Print the sweep's verdicts; the number of failures. */
function declaredNamesVerdicts(all: readonly Job[], verdicts: readonly Verdict[]): number {
  const sweepOf = new Map(
    all.flatMap((j) => (j.sweep === undefined ? [] : [[j.id, j.sweep] as const])),
  );
  let failures = 0;
  const refused = { wgsl: new Set<string>(), glsl: new Set<string>() };
  const named = new Set<string>();
  let modules = 0;
  let programs = 0;
  let shown = 0;
  for (const v of verdicts) {
    const sweep = sweepOf.get(v.id);
    if (sweep === undefined) continue;
    if (sweep.form === 'own-name') {
      if (v.wgslErrors.length > 0) refused.wgsl.add(sweep.name);
      if ((v.glslErrors?.length ?? 0) > 0) refused.glsl.add(sweep.name);
      continue;
    }
    named.add(sweep.name);
    modules += 1;
    if (v.glslErrors !== null) programs += 1;
    const errors = [
      ...v.wgslErrors.map((e) => `wgsl: ${e}`),
      ...(v.glslErrors ?? []).map((e) => `glsl: ${e}`),
    ];
    if (errors.length === 0) continue;
    failures += 1;
    if (shown++ < 12) {
      console.log(`FAIL  ${v.id}  a function named ${sweep.name}, as the writers emit it`);
      for (const e of errors.slice(0, 3)) console.log(`        ${e}`);
    }
  }
  if (failures > shown) console.log(`FAIL  … and ${String(failures - shown)} more names`);
  for (const target of ['wgsl', 'glsl'] as const) {
    const { floor, sentinels, names } = OWN_NAME_INSTRUMENT[target];
    const seen = [...names].filter((n) => refused[target].has(n));
    const missing = sentinels.filter((n) => !refused[target].has(n));
    const compiler = target === 'wgsl' ? 'Tint' : 'ANGLE';
    if (seen.length < floor || missing.length > 0) {
      failures += 1;
      console.error(
        `FAIL instrument: with the rename undone ${compiler} refuses ${String(seen.length)} of the ` +
          `${String(names.size)} names ${target === 'wgsl' ? 'WGSL predeclares' : 'GLSL ES 3.00 has as built-in functions'} ` +
          `(floor ${String(floor)})` +
          (missing.length > 0 ? `, and accepts the sentinels ${missing.join(', ')}` : '') +
          ' — the sweep above could not have failed',
      );
    } else {
      const accepted = [...names].filter((n) => !refused[target].has(n));
      console.log(
        `instrument: a function declared under its own name is refused by ${compiler} for ` +
          `${String(seen.length)} of the ${String(names.size)} names ${target === 'wgsl' ? 'WGSL predeclares' : 'GLSL ES 3.00 has as built-in functions'}, ` +
          `sentinels ${sentinels.join(', ')} among them` +
          (accepted.length > 0 && accepted.length <= 12
            ? `; accepted: ${accepted.join(', ')}`
            : '') +
          ' — the sweep can fail',
      );
    }
  }
  const notNames = renamedNames().filter((n) => !isIdentifier(n));
  console.log(
    `${failures === 0 ? 'ok  ' : 'FAIL'}  declared names: ${String(named.size)} names a writer renames, ` +
      `each on a compute and a graphics module: ${String(modules)} WGSL modules on Tint, ` +
      `${String(programs)} GLSL ES 3.00 programs on WebGL2 (vertex + fragment + link)` +
      (notNames.length > 0 ? `; ${notNames.join(', ')} is no function's name` : ''),
  );
  return failures;
}

/** Print the constant-expression leg's instrument and guard; the number of failures. */
function constantExpressionVerdicts(all: readonly Job[], verdicts: readonly Verdict[]): number {
  let failures = 0;
  // The instrument: Tint must refuse each spelling a writer must not emit, with its message, or
  // the program below could be accepted for a reason that has nothing to do with the settling.
  const spellings = all.flatMap((j) =>
    j.refused === undefined ? [] : [{ job: j, text: j.refused }],
  );
  const byId = new Map(verdicts.map((v) => [v.id, v] as const));
  let refused = 0;
  for (const { job, text } of spellings) {
    const errors = byId.get(job.id)?.wgslErrors ?? [];
    if (errors.some((e) => e.includes(text))) {
      refused += 1;
      continue;
    }
    failures += 1;
    console.error(
      `FAIL instrument: ${job.id}  Tint ${errors.length === 0 ? 'accepted it' : `said ${errors[0]!}`}, ` +
        `not "${text}" — the constant-expression leg could not have failed`,
    );
  }
  if (spellings.length === 0) {
    failures += 1;
    console.error('FAIL instrument: the constant-expression leg has no spelling to hand Tint');
  } else if (refused === spellings.length) {
    console.log(
      `instrument: Tint refused each of the ${String(refused)} spellings the writers settle, with the ` +
        'message recorded in const-expr.ts — the constant-expression leg can fail',
    );
  }
  // The guard: a conversion that is still a divisor or an amount, or that the optimizer hoisted
  // into a `let`, reaches Tint as a value it does not evaluate.
  const program = VALUE_CASES.find((c) => c.id === 'const-exprs');
  const wgsl = program === undefined ? '' : (compile(program.source).wgsl ?? '');
  const left = CONVERSIONS_SETTLED.filter((s) => wgsl.includes(s));
  if (wgsl === '' || left.length > 0) {
    failures += 1;
    console.error(
      `FAIL  const-exprs  the WGSL ${wgsl === '' ? 'is missing' : `still holds ${left.join(', ')}`}: ` +
        'Tint would accept the program whether or not the writer settled the conversions',
    );
  } else {
    console.log(
      'ok    const-exprs  the WGSL holds no conversion of a constant as a divisor or a shift amount',
    );
  }
  return failures;
}

/** What a program of the values leg means at one element of its `out` buffer: the number the
 *  declaration gives, or the range of a value no two implementations of `sin` share bit for bit. */
type Means = number | readonly [number, number];

interface ValueCase {
  readonly id: string;
  readonly source: string;
  /** The `out` buffer before the entry runs. */
  readonly initial: readonly number[];
  readonly means: readonly Means[];
}

/** #403's program (`out[1]` holds 1.25), then one that declares `fract`, `sqrt`, `exp2` and `f32`
 *  and calls each beside the builtins of those names, then #578's: the divisors and shift amounts
 *  that are a float constant converted to an integer, with the neighbours Tint accepts, then
 *  #614's cube roots of negative and positive run-time values. */
const VALUE_CASES: readonly ValueCase[] = [
  {
    id: '#403',
    source: `"use typeshade";
declare const out: storage<array<f32>, "read_write">;
function fract(x: f32): f32 { return x - floor(x) + 0.5; }
@compute([1]) export function main() { out[0] = fract(out[1]); out[2] = fract(1.25); }
`,
    initial: [0, 1.25, 0],
    // The declaration, for the run-time argument and for the literal: the builtin is 0.25.
    means: [0.75, 1.25, 0.75],
  },
  {
    id: 'declared-names',
    source: `"use typeshade";
declare const out: storage<array<f32>, "read_write">;
function fract(x: f32): f32 { return 99.; }
function sqrt(x: f32): f32 { return x + 100.; }
function exp2(x: f32): f32 { return x * 3.; }
function f32(x: f32): f32 { return 7.; }
@compute([1]) export function main() {
  const x = out[1];
  out[0] = fract(x);
  out[2] = sqrt(x) + Math.sqrt(x);
  out[3] = exp2(x);
  out[4] = random(x);
  out[5] = f32(3);
}
`,
    initial: [0, 1.25, 0, 0, 0, 0],
    // The declarations, `f32` among them, the builtin `sqrt` a `Math.sqrt` is (the root of 1.25),
    // and `random()` reaching the builtin `fract` (a declaration of it would make it 99).
    means: [99, 1.25, 101.25 + Math.sqrt(1.25), 3.75, [0, 1], 7],
  },
  {
    id: 'const-exprs',
    source: `"use typeshade";
declare const out: storage<array<f32>, "read_write">;
const V = vec4(-1., 3., -3., 4294967296.);
const U = vec4(-1., 3., 4294967296., -3.);
const T = vec2(0.5, -2.);
@compute([1]) export function main() {
  const x = u32(out[1]);
  const q = vec2u(x, x + 1) / vec2u(V.xy);
  out[0] = f32(x / u32(V.x));
  out[2] = f32(x % u32(V.z));
  out[3] = f32(x << u32(V.w));
  out[4] = f32(x / vec2u(V.xz).x);
  out[5] = f32(q.x + q.y);
  out[6] = f32(x / u32(U.y));
  out[7] = f32(x / u32(U.z));
  out[8] = f32(x << u32(U.x));
  out[9] = f32(x + u32(U.w));
  out[10] = f32(i32(x) / i32(U.z));
  out[11] = f32(i32(x) / sign(i32(T.x)));
  out[12] = f32(i32(x) / sign(i32(T.y)));
}
`,
    initial: [0, 7, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
    // For x = 7. A float constant below 0 converts to 0 (`V.x`, `V.z`, `U.x`, `U.w`). WGSL gives
    // a division by 0 the dividend (out[0], out[4], and the first lane of out[5], which adds 7 to
    // 8 / 3 = 2), a remainder by 0 the value 0 (out[2]), and a shift by 0 or a sum with 0 the
    // dividend (out[8], out[9]). A named `f32` above the range saturates at the largest `f32`
    // inside it, 4294967040 as a `u32` and 2147483520 as an `i32`: a shift by it keeps its low
    // five bits, 0 (out[3]), and 7 divided by it is 0 (out[7], out[10]). `U.y` is 3 (out[6]).
    // `i32(T.x)` is 0 and so is its sign, a divisor that leaves the dividend (out[11]); `i32(T.y)`
    // is -2 and its sign -1 (out[12]).
    means: [7, 7, 0, 7, 7, 9, 2, 0, 7, 7, 0, 7, -7],
  },
  {
    // #614: `Math.cbrt` of a run-time `x`, negatives among them. The expansion was
    // `pow(x, 1/3)`, outside the domain of `pow` for `x < 0`: NaN on the oracle, and 2 for -8 on
    // WebGPU over SwiftShader. It is `sign(x) * pow(abs(x), 1/3)`, ECMAScript's cube root.
    id: 'cbrt',
    source: `"use typeshade";
declare const out: storage<array<f32>, "read_write">;
@compute([1]) export function main() {
  out[5] = Math.cbrt(out[0]);
  out[6] = Math.cbrt(out[1]);
  out[7] = Math.cbrt(out[2]);
  out[8] = Math.cbrt(out[3]);
  out[9] = Math.cbrt(out[4]);
}
`,
    initial: [-8, -1, 0, 1, 8, 0, 0, 0, 0, 0],
    means: [-8, -1, 0, 1, 8, -2, -1, 0, 1, 2],
  },
];

/** The elements of `got` that are not what `means` says, described. */
function disagreements(means: readonly Means[], got: readonly number[]): string[] {
  return means.flatMap((m, i) => {
    const v = got[i];
    if (v === undefined) return [`out[${String(i)}] is missing`];
    const ok =
      typeof m === 'number'
        ? Math.abs(v - m) <= 1e-4 * Math.max(1, Math.abs(m))
        : v >= m[0] && v <= m[1];
    const want = typeof m === 'number' ? String(m) : `a value in ${String(m[0])}..${String(m[1])}`;
    return ok ? [] : [`out[${String(i)}] is ${String(v)}, the declaration gives ${want}`];
  });
}

/** Each case of the values leg on the CPU: the interpreter and its generated twin, run over the
 *  `out` buffer. */
function valuesOnCpu(c: ValueCase): { tier: string; out: number[] }[] {
  const compiled = compile(c.source);
  const errors = compiled.diagnostics.filter((d) => d.category === 'error');
  if (errors.length > 0)
    throw new Error(`the ${c.id} value program does not compile: ${errors[0]!.message}`);
  return (
    [
      ['oracle', compileModule],
      ['codegen', compileModuleJs],
    ] as const
  ).map(([tier, make]) => {
    const cm = make(compiled.module);
    const out = [...c.initial];
    cm.setBinding('out', out);
    cm.fns['main']!();
    return { tier, out };
  });
}

/** Runs INSIDE the browser: each program as a compute pass of one workgroup over an `out` buffer
 *  bound at group 0, binding 0, read back. */
async function valuesInPage(input: {
  cases: { id: string; wgsl: string; entry: string; initial: number[] }[];
}): Promise<{ id: string; out: number[]; errors: string[] }[]> {
  if (!('gpu' in navigator) || navigator.gpu === undefined) {
    throw new Error('navigator.gpu is absent — WebGPU is not reachable in this browser');
  }
  const adapter = await navigator.gpu.requestAdapter();
  if (adapter === null) throw new Error('requestAdapter() returned null — no WebGPU adapter');
  const device = await adapter.requestDevice();
  const results: { id: string; out: number[]; errors: string[] }[] = [];
  for (const c of input.cases) {
    const errors: string[] = [];
    device.pushErrorScope('validation');
    const module = device.createShaderModule({ code: c.wgsl });
    const pipeline = device.createComputePipeline({
      layout: 'auto',
      compute: { module, entryPoint: c.entry },
    });
    const bytes = c.initial.length * 4;
    const storage = device.createBuffer({
      size: bytes,
      usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_SRC | GPUBufferUsage.COPY_DST,
    });
    device.queue.writeBuffer(storage, 0, new Float32Array(c.initial));
    const readback = device.createBuffer({
      size: bytes,
      usage: GPUBufferUsage.MAP_READ | GPUBufferUsage.COPY_DST,
    });
    const group = device.createBindGroup({
      layout: pipeline.getBindGroupLayout(0),
      entries: [{ binding: 0, resource: { buffer: storage } }],
    });
    const encoder = device.createCommandEncoder();
    const pass = encoder.beginComputePass();
    pass.setPipeline(pipeline);
    pass.setBindGroup(0, group);
    pass.dispatchWorkgroups(1);
    pass.end();
    encoder.copyBufferToBuffer(storage, 0, readback, 0, bytes);
    device.queue.submit([encoder.finish()]);
    await readback.mapAsync(GPUMapMode.READ);
    const out = Array.from(new Float32Array(readback.getMappedRange().slice(0)));
    readback.unmap();
    const scope = await device.popErrorScope();
    if (scope !== null) errors.push(scope.message);
    results.push({ id: c.id, out, errors });
  }
  return results;
}

/** Print the values leg's verdicts; the number of failures. */
function valueVerdicts(
  cases: readonly ValueCase[],
  onGpu: readonly { id: string; out: number[]; errors: string[] }[],
): number {
  let failures = 0;
  // Its instrument: the comparison, made on a value moved by one, must report it.
  const first = cases[0]!;
  const moved = first.means.map((m, i) => (i === 0 && typeof m === 'number' ? m + 1 : m));
  if (disagreements(moved, valuesOnCpu(first)[0]!.out).length === 0) {
    console.error('FAIL instrument: the value comparison missed a value moved by one');
    failures += 1;
  } else {
    console.log('instrument: the value comparison REPORTED a moved value — its verdicts can fail');
  }
  for (const c of cases) {
    const tiers = [
      ...valuesOnCpu(c),
      { tier: 'webgpu', out: onGpu.find((g) => g.id === c.id)?.out ?? [] },
    ];
    const errors = onGpu.find((g) => g.id === c.id)?.errors ?? ['not run on WebGPU'];
    const wrong = tiers.flatMap((t) => disagreements(c.means, t.out).map((d) => `${t.tier}: ${d}`));
    const bad = wrong.length > 0 || errors.length > 0;
    if (bad) failures += 1;
    console.log(
      `${bad ? 'FAIL' : 'ok  '}  ${c.id}  values on ${tiers.map((t) => t.tier).join(', ')} are the declaration's`,
    );
    for (const w of wrong) console.log(`        ${w}`);
    for (const e of errors) console.log(`        webgpu: ${e}`);
  }
  return failures;
}

/** #403's declaration drawn by a fragment entry, the answer WebGL2 had none of: one pixel whose
 *  colour is `(fract(p.x), fract(1.25), 0, 1)` at `p.x` of 0.5, with `fract` the file's own. */
const FRAGMENT_VALUE_SOURCE = `"use typeshade";
function fract(x: f32): f32 { return x - floor(x) + 0.5; }
interface Color {
  color: location<0, vec4>;
}
@fragment export function fs(p: builtin<"position">): Color {
  const a = fract(p.x);
  const b = fract(1.25);
  return { color: vec4(a, b, 0., 1.) };
}
`;

/** The colour of the pixel at (0, 0) as the CPU oracle gives it, in bytes: `p` is the pixel's
 *  centre, (0.5, 0.5). */
function pixelOnCpu(source: string): number[] {
  const c = compile(source);
  const errors = c.diagnostics.filter((d) => d.category === 'error');
  if (errors.length > 0)
    throw new Error(`the fragment value program does not compile: ${errors[0]!.message}`);
  const { color } = c.eval('fs', [[0.5, 0.5, 0, 1]]) as { color: number[] };
  return color.map((v) => Math.round(Math.min(1, Math.max(0, v)) * 255));
}

/** Runs INSIDE the browser: a fragment program drawn over one pixel of a WebGL2 canvas, and the
 *  pixel read back. */
function drawPixelInPage(input: { vertex: string; fragment: string }): {
  pixel: number[];
  errors: string[];
} {
  const errors: string[] = [];
  const canvas = document.createElement('canvas');
  canvas.width = 1;
  canvas.height = 1;
  const gl = canvas.getContext('webgl2', { preserveDrawingBuffer: true });
  if (gl === null) throw new Error('getContext("webgl2") returned null — WebGL2 is not reachable');
  const stage = (type: number, source: string, label: string): WebGLShader | null => {
    const shader = gl.createShader(type);
    if (shader === null) return null;
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
      errors.push(`${label}: ${gl.getShaderInfoLog(shader) ?? 'compile failed with no log'}`);
      return null;
    }
    return shader;
  };
  const vs = stage(gl.VERTEX_SHADER, input.vertex, 'vertex');
  const fs = stage(gl.FRAGMENT_SHADER, input.fragment, 'fragment');
  const program = gl.createProgram();
  if (vs === null || fs === null || program === null) return { pixel: [], errors };
  gl.attachShader(program, vs);
  gl.attachShader(program, fs);
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
    errors.push(`link: ${gl.getProgramInfoLog(program) ?? 'link failed with no log'}`);
    return { pixel: [], errors };
  }
  gl.useProgram(program);
  gl.viewport(0, 0, 1, 1);
  gl.drawArrays(gl.TRIANGLES, 0, 3);
  const pixel = new Uint8Array(4);
  gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, pixel);
  return { pixel: Array.from(pixel), errors };
}

/** Print the fragment value's verdict; the number of failures. */
function pixelVerdict(drawn: { pixel: number[]; errors: string[] }): number {
  const worst = (a: readonly number[], b: readonly number[]): number =>
    a.length === b.length ? Math.max(...a.map((v, i) => Math.abs(v - b[i]!))) : Infinity;
  const declared = pixelOnCpu(FRAGMENT_VALUE_SOURCE);
  const builtin = pixelOnCpu(FRAGMENT_VALUE_SOURCE.replace(/^function fract.*\n/m, ''));
  let failures = 0;
  // Its instrument: the declaration's colour and the builtin's are told apart, or a pass could be
  // either.
  if (worst(declared, builtin) <= 1) {
    console.error(
      `FAIL instrument: the declaration's pixel ${declared.join(',')} is the builtin's ${builtin.join(',')}`,
    );
    failures += 1;
  } else {
    console.log(
      `instrument: the pixel comparison tells the declaration's colour (${declared.join(',')}) from the builtin's (${builtin.join(',')})`,
    );
  }
  const bad = drawn.errors.length > 0 || worst(declared, drawn.pixel) > 1;
  if (bad) failures += 1;
  console.log(
    `${bad ? 'FAIL' : 'ok  '}  #403 fragment  the pixel on WebGL2 (${drawn.pixel.join(',')}) is the CPU oracle's ` +
      `and the declaration's (${declared.join(',')})`,
  );
  for (const e of drawn.errors) console.log(`        webgl2: ${e}`);
  return failures;
}

async function main(): Promise<number> {
  const browserSettings = gateBrowserSettings(process.env);
  const all = jobs();
  if (all.length < 10) {
    console.error(
      `compile gate: the registry has ${String(all.length)} examples — the reader is broken, not the registry`,
    );
    return 1;
  }
  if (CUT !== '' && !all.some((j) => j.id === CUT)) {
    console.error(`compile gate: TYPESHADE_GATE_CUT='${CUT}' names no example`);
    return 1;
  }

  const bundle = await entryBundle();
  const server = await serve(
    bundle.js,
    await rhiConformanceBundle(),
    await hostCanvasBundle(),
    await hostLimitsBundle(),
    await volumeBundle(),
  );
  const port = (server.address() as AddressInfo).port;
  const browser = await chromium.launch(browserSettings.launch).catch((error: unknown) => {
    server.close();
    throw error;
  });
  let report: PageReport;
  let entryReport: EntryReport;
  let rhiReport: RhiConformanceReport;
  let hostCanvasReport: HostCanvasReport;
  let hostLimitsReport: HostLimitsReport;
  let volumeReport: VolumeReport;
  const volumeCase = volumeInput();
  let graphReport: GraphVerdict[];
  let gpuGraphReport: GpuGraphVerdict[];
  let valueReport: { id: string; out: number[]; errors: string[] }[];
  let pixelReport: { pixel: number[]; errors: string[] };
  let structBlockReport: UniformStructBlockReport;
  const structBlockInput = uniformStructBlockInput();
  let sharedReport: SharedLayoutReport;
  const sharedInput = sharedLayoutInput();
  const allGraphs = graphs();
  let primaryFailed = false;
  try {
    const url = `http://127.0.0.1:${String(port)}/`;
    await verifyGateGpu(browser, url, browserSettings, { webgpu: true, webgl: true });
    const page = await browser.newPage();
    await page.goto(url);
    report = await page.evaluate(compileInPage, {
      jobs: all,
      broken: 'fn broken( {',
      brokenPipeline: {
        // A program Tint COMPILES and a pipeline must reject: the vertex entry reads
        // `@location(0)`, and the pipeline below supplies no vertex buffer for it.
        code: `struct In { @location(0) p: vec3<f32> }
struct Out { @builtin(position) pos: vec4<f32> }
@vertex fn vs_probe(i: In) -> Out { return Out(vec4<f32>(i.p, 1.0)); }
@fragment fn fs_probe() -> @location(0) vec4<f32> { return vec4<f32>(1.0); }`,
        vertexEntry: 'vs_probe',
        fragmentEntry: 'fs_probe',
      },
      wanted: wantedFeatures(),
    });
    // The passes leg (change 0026): every example drawn in several passes, on WebGL2, and
    // again on WebGPU to compare with it.
    graphReport = await page.evaluate(drawGraphsInPage, {
      graphs: allGraphs,
      size: GRAPH_SIZE,
    });
    gpuGraphReport = await page.evaluate(drawGraphsOnWebGpu, {
      graphs: allGraphs,
      size: GRAPH_SIZE,
    });
    // The declared-names leg's values: each program as a compute pass on WebGPU.
    valueReport = await page.evaluate(valuesInPage, {
      cases: VALUE_CASES.map((c) => ({
        id: c.id,
        wgsl: compile(c.source).wgsl ?? '',
        entry: 'main',
        initial: [...c.initial],
      })),
    });
    // ... and the same declaration drawn by a fragment entry on WebGL2, whose answer was none.
    pixelReport = await page.evaluate(drawPixelInPage, {
      vertex: KERNEL_VS,
      fragment: compile(FRAGMENT_VALUE_SOURCE).glsl?.fragment ?? '',
    });
    structBlockReport = await page.evaluate(uniformStructBlocksInPage, structBlockInput);
    // The shared layout leg (change 0210): two modules of one layout file, one bind group.
    sharedReport = await page.evaluate(sharedLayoutInPage, sharedInput);
    // The entry-call leg (Rule 8.24): the examples' entries, called through their generated
    // host modules on every tier.
    await page.addScriptTag({ url: '/entries.js', type: 'module' });
    await page.waitForFunction(() => '__runEntries' in globalThis);
    entryReport = await page.evaluate(() =>
      (globalThis as unknown as { __runEntries(): Promise<EntryReport> }).__runEntries(),
    );
    // The RHI conformance leg (change 0120): one suite on the WebGPU and the WebGL2 backend.
    await page.addScriptTag({ url: '/rhi.js', type: 'module' });
    await page.waitForFunction(() => '__runRhiConformance' in globalThis);
    rhiReport = await page.evaluate(() =>
      (
        globalThis as unknown as { __runRhiConformance(): Promise<RhiConformanceReport> }
      ).__runRhiConformance(),
    );
    await page.addScriptTag({ url: '/host-canvas.js', type: 'module' });
    await page.waitForFunction(() => '__runHostCanvas' in globalThis);
    hostCanvasReport = await page.evaluate(() =>
      (globalThis as unknown as { __runHostCanvas(): Promise<HostCanvasReport> }).__runHostCanvas(),
    );
    await page.addScriptTag({ url: '/host-limits.js', type: 'module' });
    await page.waitForFunction(() => '__runHostLimits' in globalThis);
    hostLimitsReport = await page.evaluate(() =>
      (globalThis as unknown as { __runHostLimits(): Promise<HostLimitsReport> }).__runHostLimits(),
    );
    await page.addScriptTag({ url: '/volume.js', type: 'module' });
    await page.waitForFunction(() => '__runVolume' in globalThis);
    volumeReport = await page.evaluate(
      (input) =>
        (
          globalThis as unknown as { __runVolume(i: VolumeInput): Promise<VolumeReport> }
        ).__runVolume(input),
      volumeCase,
    );
  } catch (error) {
    primaryFailed = true;
    throw error;
  } finally {
    try {
      await browser.close();
    } catch (error) {
      if (!primaryFailed) throw error;
      console.error('compile gate browser cleanup also failed', error);
    } finally {
      server.close();
    }
  }

  let failures = 0;
  console.log(`compile gate — WebGPU adapter: ${report.adapter}`);
  if (report.granted.length > 0 || report.missing.length > 0) {
    console.log(
      `features: requested ${report.granted.join(', ') || '(none)'}` +
        (report.missing.length > 0 ? ` · NOT on this adapter: ${report.missing.join(', ')}` : ''),
    );
  }
  // The instrument verdict is printed on BOTH paths. A check whose success is silent cannot be
  // told apart, in a CI log, from a check that was deleted — and this one is the only reason to
  // believe the greens below (AGENTS.md#gate-discipline: validate the instrument before believing a zero).
  if (report.brokenWgslReported && report.brokenGlslReported) {
    console.log('instrument: Tint and WebGL2 both REPORTED a non-program — the verdicts can fail');
  } else {
    console.error(
      `FAIL instrument: a compiler accepted a non-program (Tint reported: ${String(report.brokenWgslReported)}, ` +
        `WebGL2 reported: ${String(report.brokenGlslReported)}) — every verdict below would be blind`,
    );
    failures += 1;
  }
  // The pipeline leg has its own instrument, because its failure mode is different: a leg
  // that silently created nothing would print `ok` for every example.
  if (report.brokenPipelineReported) {
    console.log(
      'instrument: a module Tint COMPILES was REJECTED at createRenderPipeline — the pipeline leg can fail',
    );
  } else {
    console.error(
      'FAIL instrument: createRenderPipeline accepted a pipeline with an unsupplied vertex ' +
        'attribute — the pipeline verdicts below would be blind',
    );
    failures += 1;
  }
  // The examples are judged one by one; a name of the declared-names sweep and a spelling of the
  // constant-expression leg are judged with the rest of their legs below.
  const sweepIds = new Set(
    all
      .filter(
        (j) =>
          j.sweep !== undefined ||
          j.refused !== undefined ||
          j.refusedGlsl !== undefined ||
          j.refusedConst !== undefined ||
          j.refusedBind !== undefined ||
          j.refusedEntryIo !== undefined ||
          j.reserved !== undefined ||
          j.probe !== undefined ||
          j.mutant !== undefined,
      )
      .map((j) => j.id),
  );
  const examplesOnly = report.verdicts.filter((v) => !sweepIds.has(v.id));
  const width = Math.max(...examplesOnly.map((v) => v.id.length));
  const skipReason = new Map(all.map((j) => [j.id, j.pipelineSkip]));
  for (const v of examplesOnly) {
    const wgsl = v.wgslErrors.length === 0 ? 'ok' : 'FAIL';
    const glsl = v.glslErrors === null ? '—' : v.glslErrors.length === 0 ? 'ok' : 'FAIL';
    const pipe = v.pipelineErrors === null ? '—' : v.pipelineErrors.length === 0 ? 'ok' : 'FAIL';
    const bad = wgsl === 'FAIL' || glsl === 'FAIL' || pipe === 'FAIL';
    if (bad) failures += 1;
    console.log(
      `${bad ? 'FAIL' : 'ok  '}  ${v.id.padEnd(width)}  wgsl→Tint ${wgsl.padEnd(4)}  ` +
        `glsl→WebGL2 ${glsl.padEnd(4)}  pipeline ${pipe}`,
    );
    for (const e of v.wgslErrors) console.log(`        wgsl: ${e}`);
    for (const e of v.glslErrors ?? []) console.log(`        glsl: ${e}`);
    for (const e of v.pipelineErrors ?? []) console.log(`        pipeline: ${e}`);
    // A `—` in the pipeline column is a decision, so it says which one.
    if (v.pipelineErrors === null) {
      console.log(`        pipeline: not built — ${skipReason.get(v.id) ?? 'unknown'}`);
    }
  }
  failures += declaredNamesVerdicts(all, report.verdicts);
  failures += constantExpressionVerdicts(all, report.verdicts);
  failures += entryWrapperVerdicts(all, report.verdicts);
  failures += constCallVerdicts(all, report.verdicts);
  failures += constBindVerdicts(all, report.verdicts);
  failures += entryIoVerdicts(all, report.verdicts);
  failures += reservedNamesVerdicts(all, report.verdicts);
  failures += mutantVerdicts(mutantCorpus(), report.verdicts);
  q1bReport(report.verdicts);
  failures += valueVerdicts(VALUE_CASES, valueReport);
  failures += pixelVerdict(pixelReport);
  failures += graphVerdicts(allGraphs, graphReport, gpuGraphReport, GRAPH_SIZE);
  failures += entryVerdicts(entryReport, bundle);
  const blockFailures = uniformStructBlockFailures(structBlockInput, structBlockReport);
  for (const failure of blockFailures) console.error(`FAIL uniform struct blocks: ${failure}`);
  failures += blockFailures.length;
  console.log(
    `uniform struct blocks (std140 offsets): ${String(structBlockReport.rows.length)} blocks linked on WebGL2, offsets, strides and sizes against reflect() · failures: ${String(blockFailures.length)}`,
  );
  failures += rhiConformanceVerdicts(rhiReport);
  failures += sharedLayoutVerdicts(sharedInput, sharedReport);
  failures += hostCanvasVerdicts(hostCanvasReport);
  failures += hostLimitsVerdicts(hostLimitsReport);
  failures += volumeVerdicts(volumeReport);
  const withGlsl = examplesOnly.filter((v) => v.glslErrors !== null).length;
  const withPipeline = examplesOnly.filter((v) => v.pipelineErrors !== null).length;
  console.log(
    `${String(examplesOnly.length)} examples · WGSL on Tint: ${String(examplesOnly.length)} · ` +
      `GLSL ES 3.00 on WebGL2: ${String(withGlsl)} (vertex + fragment + link) · ` +
      `render pipelines on Tint: ${String(withPipeline)} · failures: ${String(failures)}`,
  );
  return failures === 0 ? 0 : 1;
}

process.exitCode = await main();
