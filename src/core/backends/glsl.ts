import { selectAsMix } from './glsl-select.js';
import type { ModuleDecl } from '../ir/index.js';
import { stageOf } from '../ir/index.js';
import { type EmitFragment } from '../fragment.js';
import { isPortableComputeEntry } from '../passes/portable-kernel.js';
import { lowerForBackend, applyIRPlugins, applyTextPlugins } from '../emit.js';
import { autoVars } from '../passes/opt/index.js';
import { lowerSubgroupsToOneLane } from '../passes/subgroups-one-lane.js';
import { sanitizeReservedIdents } from './glsl-sanitize.js';
import { renamePredeclaredFunctions } from '../passes/rename-predeclared.js';
import { spellModule } from '../passes/spell-names.js';
import { spellingsOf } from '../spelling-plan.js';
import { hoistDiscardingCtorArgs } from './glsl-legalize.js';
import { lowerSwitchContinues } from './glsl-switch-continue.js';
import { lowerUniformBlockValues } from './glsl-block-values.js';
import { lowerBareUniforms } from './glsl-bare-uniforms.js';
import { lowerGlobalPlaceArguments } from './glsl-global-places.js';
import { readLocalsInPlace } from '../passes/local-places.js';
import { lowerHostLooseBlocks } from './glsl/host-loose-blocks.js';
import { lowerComputeToFragment } from './glsl/compute-lowering.js';
import { lowerStorageToDataTexture } from './glsl/storage-emulation.js';
import { glslEs300Backend } from './glsl/backend.js';
import type { GlslEmitOptions } from './glsl/options.js';
import { assertTextureSamplerPairs, assembleGlsl, joinGlsl } from './glsl/assembly.js';

export type { GlslEmitOptions } from './glsl/options.js';

// Implements: Rule 7.6
export { glslEs300Backend } from './glsl/backend.js';

export { lowerComputeToFragment } from './glsl/compute-lowering.js';

export { UnsupportedFeatureError } from '../backend.js';

export function emitGlslEntries(
  m: ModuleDecl,
  entries: readonly { readonly stage: 'vertex' | 'fragment'; readonly name?: string }[],
  opts?: GlslEmitOptions,
): { readonly lowered: boolean; readonly programs: readonly (string | Error)[] } {
  const asError = (err: unknown): Error => (err instanceof Error ? err : new Error(String(err)));
  let lowered: ModuleDecl;
  let o: GlslEmitOptions | undefined;
  try {
    o = withPortableLowering(m, opts);
    lowered = lowerForGlsl(m, o);
  } catch (err) {
    return { lowered: false, programs: entries.map(() => asError(err)) };
  }
  const extHeader = glslEs300Backend.modulePreamble?.(m) ?? '';
  const names = glslBindingNames(m);
  return {
    lowered: true,
    programs: entries.map((x) => {
      try {
        return joinGlsl(
          assembleGlsl(extHeader, lowered, names, x.stage, o, glslEntryName(m, x.name)),
          o,
        );
      } catch (err) {
        return asError(err);
      }
    }),
  };
}

function glslEntryName(m: ModuleDecl, name: string | undefined): string | undefined {
  return name === undefined ? undefined : (spellingsOf(m).glsl.entries.get(name) ?? name);
}

function glslBindingNames(m: ModuleDecl): ReadonlyMap<string, string> {
  return new Map([...spellingsOf(m).glsl.bindings].map(([written, emitted]) => [emitted, written]));
}

function lowerForGlsl(authored: ModuleDecl, opts?: GlslEmitOptions): ModuleDecl {
  const plan = spellingsOf(authored);
  let m = lowerSubgroupsToOneLane(authored);
  m = renamePredeclaredFunctions(m, 'glsl');
  const hasStorage = m.bindings.some((b) => b.space === 'storage');
  const hasComputeEntry = m.funcs.some(
    (f) => f.stage === 'compute' || f.attrs?.some((a) => a.startsWith('@compute')),
  );
  // eslint-disable-next-line @typescript-eslint/no-deprecated -- this IS the deprecated flag's implementation; reading it here is what keeps it working as the undeclared-kernel synonym.
  const placed = (x: ModuleDecl): ModuleDecl => {
    const vars = autoVars(x);
    const out = lowerGlobalPlaceArguments(readLocalsInPlace(vars));
    return out === vars ? x : out;
  };
  const src = opts?.emulateCompute
    ? lowerStorageToDataTexture(
        lowerGlobalPlaceArguments(readLocalsInPlace(lowerComputeToFragment(autoVars(m)))),
      )
    : hasStorage && !hasComputeEntry
      ? lowerStorageToDataTexture(lowerGlobalPlaceArguments(readLocalsInPlace(autoVars(m))))
      : placed(m);
  const plugged = applyIRPlugins(
    lowerHostLooseBlocks(
      sanitizeReservedIdents(
        spellModule(
          lowerForBackend(src, glslEs300Backend, undefined, opts?.fp64Flavor),
          plan.glsl,
          'glsl',
        ),
        plan.glsl,
      ),
    ),
    opts,
  );
  // eslint-disable-next-line @typescript-eslint/no-deprecated -- preserve the deprecated option's existing loose-uniform contract.
  const blocks = opts?.emulateCompute ? plugged : lowerBareUniforms(plugged, plan.glsl);
  const legalized = hoistDiscardingCtorArgs(lowerUniformBlockValues(blocks));
  return lowerSwitchContinues(selectAsMix(legalized));
}

function withPortableLowering<T extends GlslEmitOptions>(m: ModuleDecl, opts?: T): T | undefined {
  // eslint-disable-next-line @typescript-eslint/no-deprecated -- normalizing INTO the deprecated flag is the point: one code path, not two.
  if (opts?.emulateCompute === true || !m.funcs.some(isPortableComputeEntry)) return opts;
  return { ...opts, emulateCompute: true } as T;
}

/** Emit a module as GLSL ES 3.00 source. Pass `'vertex'` or `'fragment'` to get one
 *  compilable stage, the string `gl.shaderSource` takes: that stage's entry becomes
 *  `void main()`, and only the structs, bindings and helper functions the entry reaches are
 *  declared. Omit the stage for a whole-module string; a module with entries for both
 *  stages then contains two `main()` functions, which no GLSL compiler accepts, so the
 *  whole-module form is for modules without entries and for inspecting output.
 *
 *  The source is assembled in this order: `#version 300 es`, any `#extension` directive a
 *  declared capability needs, the precision lines, a `#define` per override, plain structs,
 *  consts and module variables, `layout(std140) uniform` blocks and sampler uniforms, helper functions, then the
 *  entry: its `in`/`out` varyings, a `<name>_impl` function where the body cannot be
 *  inlined into `main()`, and `main()` itself. A `uniform` struct binding becomes a std140
 *  block whose byte offsets are the ones {@link wgslLayout} reports, so a host packs one
 *  buffer for both backends. A `storage` binding, which WebGL2 cannot express, is read from
 *  a data texture instead: `array<f32>`, `array<u32>`, `array<i32>`, `array<vecN<f32>>` and
 *  arrays of structs with `f32`, `u32` and `vecN<f32>` fields are supported, and `data[i]`
 *  becomes a `texelFetch` at `(i % width, i / width)` in a `sampler2D` (`R32F`),
 *  `usampler2D` (`R32UI`) or `isampler2D` (`R32I`) of the same name. A compute entry
 *  declared `portable: true` is emitted as a fragment pass; see
 *  {@link lowerComputeToFragment}.
 *
 *  `opts.floatPrecision` sets the `precision <p> float;` line; see
 *  {@link GlslEmitOptions.floatPrecision} for when `'mediump'` is safe.
 *  `opts.overrideValues` pins specialization constants as `#define`s, since GLSL ES 3.00
 *  has no pipeline-time equivalent. The shared {@link EmitOptions} apply too: `parens`,
 *  `plugins` and `fp64Flavor`.
 *
 *  Exported from `typeshade`.
 *
 *  @param m - the module to emit.
 *  @param stage - which stage to emit, or omitted for the whole module.
 *  @param opts - the GLSL options and the shared emit options.
 *  @returns the GLSL ES 3.00 source, `#version 300 es` first.
 *  @throws {@link ValidationError} when the module fails a core rule, and
 *    {@link UnsupportedFeatureError} (`SD0030`) when this target cannot spell something the
 *    module needs: a `@compute` entry that is not declared `portable`, a multisampled
 *    texture load, `f16`, subgroups, a `read_write` storage binding, a storage element type
 *    outside the list above, a vertex entry returning a bare non-struct output, a raw
 *    statement with no `glsl` text, or a `stage` with more than one entry, which has one
 *    `main()` to give them (name it with {@link emitGlslStages}'s `vertexEntry` or
 *    `fragmentEntry`), or one texture sampled with different samplers in the emitted artifact.
 *    Bind the same texture through separate texture declarations to give each its sampler.
 *
 *  @example
 *  ```ts
 *  import { emitGlslModule } from 'typeshade'
 *
 *  const vs = emitGlslModule(MODULE, 'vertex')
 *  const fs = emitGlslModule(MODULE, 'fragment', { floatPrecision: 'mediump' })
 *  ```
 *
 *  @see {@link GlslEmitOptions} for the full option shape.
 *  @see {@link emitGlslStages} to emit both stages with one lowering.
 *  @see {@link emitModule} for the WGSL equivalent.
 */
export function emitGlslModule(
  m: ModuleDecl,
  stage?: 'vertex' | 'fragment',
  opts?: GlslEmitOptions,
): string {
  const o = withPortableLowering(m, opts);
  return joinGlsl(
    assembleGlsl(
      glslEs300Backend.modulePreamble?.(m) ?? '',
      lowerForGlsl(m, o),
      glslBindingNames(m),
      stage,
      o,
    ),
    o,
  );
}

/** Emit a module as a GLSL ES 3.00 fragment for a host that owns the program: the
 *  declarations and helper functions, without `#version`, without the precision lines and,
 *  by default, without the stage entry point. The host splices the returned `source` into
 *  a program it assembles itself.
 *
 *  What the header would have carried comes back as data in {@link EmitFragment.preamble}:
 *  the `#version` line, any `#extension … : require` a declared capability needs, and the
 *  precision lines, including the ones for the integer and array sampler types derived from
 *  the module's texture bindings. A host merges and de-duplicates those across the
 *  fragments it assembles.
 *
 *  Entry points are omitted unless `opts.entryPoints` is `true`. They are listed in
 *  `declares.entryPoints` either way, and they still decide the stage scope, so the
 *  fragment carries exactly the helpers, structs and bindings the stage's entry reaches.
 *
 *  Exported from `typeshade`.
 *
 *  @param m - the module to emit.
 *  @param stage - which stage's scope to emit; omit for the whole module.
 *  @param opts - the {@link GlslEmitOptions}, plus `entryPoints` to keep the entries.
 *  @returns the fragment: its `source`, `preamble`, `declares` and `requires`.
 *  @throws the same errors as {@link emitGlslModule}.
 *
 *  @example
 *  ```ts
 *  import { emitGlslFragment } from 'typeshade'
 *
 *  const frag = emitGlslFragment(MODULE, 'fragment')
 *  // frag.preamble: ['#version 300 es', 'precision highp float;', 'precision highp int;']
 *  // frag.source: the declarations and helpers, ready to splice into a host program
 *  ```
 */
export function emitGlslFragment(
  m: ModuleDecl,
  stage?: 'vertex' | 'fragment',
  opts?: GlslEmitOptions & { entryPoints?: boolean },
): EmitFragment {
  const o = withPortableLowering(m, opts);
  const a = assembleGlsl(
    glslEs300Backend.modulePreamble?.(m) ?? '',
    lowerForGlsl(m, o),
    glslBindingNames(m),
    stage,
    o,
    undefined,
    o?.entryPoints !== true,
  );
  return {
    source: applyTextPlugins(a.sections.join('\n') + '\n', o),
    preamble: a.preamble,
    declares: a.declares,
    requires: a.requires,
  };
}

/** Emit both stages of one module, lowering and optimizing it once. The result is
 *  the same stage sources as separate `emitGlslModule` calls, while the optimizer runs once.
 *  The pair also checks that one texture uses one sampler across the selected stages:
 *  a linked GLSL program shares each combined texture uniform. Use it from a host that
 *  creates a pipeline, which always needs both.
 *
 *  `opts.vertexEntry` and `opts.fragmentEntry` name the entry to emit for each stage, for
 *  a module that declares several entries of one stage. GLSL allows one `main()` per
 *  stage, so a module with two fragment entries needs `fragmentEntry` to say which one
 *  becomes `main()`; the other entries are left out of that stage's source, and with none
 *  named such a stage throws {@link UnsupportedFeatureError} (`SD0030`). The output
 *  does not depend on which other entries the module carries, because every optimizer
 *  pass works on one function at a time.
 *
 *  Exported from `typeshade`.
 *
 *  @param m - the module to emit.
 *  @param opts - the {@link GlslEmitOptions}, plus `vertexEntry` and `fragmentEntry`.
 *  @returns the vertex and fragment sources, each `#version 300 es` first.
 *  @throws the same errors as {@link emitGlslModule}.
 *
 *  @example
 *  ```ts
 *  import { emitGlslStages } from 'typeshade'
 *
 *  const { vertex, fragment } = emitGlslStages(MODULE, { fragmentEntry: 'fs_pattern' })
 *  ```
 */
export function emitGlslStages(
  m: ModuleDecl,
  opts?: GlslEmitOptions & { vertexEntry?: string; fragmentEntry?: string },
): { vertex: string; fragment: string } {
  const o = withPortableLowering(m, opts);
  const lowered = lowerForGlsl(m, o);
  const extHeader = glslEs300Backend.modulePreamble?.(m) ?? '';
  const names = glslBindingNames(m);
  const vertexEntry = glslEntryName(m, o?.vertexEntry);
  const fragmentEntry = glslEntryName(m, o?.fragmentEntry);
  const vertex = joinGlsl(assembleGlsl(extHeader, lowered, names, 'vertex', o, vertexEntry), o);
  const fragment = joinGlsl(
    assembleGlsl(extHeader, lowered, names, 'fragment', o, fragmentEntry),
    o,
  );
  const selected = lowered.funcs.filter((f) =>
    stageOf(f) === 'vertex'
      ? vertexEntry === undefined || f.name === vertexEntry
      : stageOf(f) === 'fragment' && (fragmentEntry === undefined || f.name === fragmentEntry),
  );
  assertTextureSamplerPairs(lowered, selected, names);
  return { vertex, fragment };
}
