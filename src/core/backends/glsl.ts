import type { ModuleDecl } from '../ir/index.js';
import { stageOf } from '../ir/index.js';
import { type EmitFragment } from '../fragment.js';
import { applyTextPlugins } from '../emit/plugins.js';
import { glslEs300Backend } from './glsl/backend.js';
import type { GlslEmitOptions } from './glsl/options.js';
import { glslEntryNames, type GlslEntryNames } from './glsl/entry-names.js';
import { UnsupportedFeatureError } from '../backend.js';
import { ValidationError, validate } from '../passes/validate.js';
import { assertTextureSamplerPairs, assembleGlsl, joinGlsl } from './glsl/assembly.js';
import {
  glslEntryName,
  glslBindingNames,
  lowerForGlsl,
  withPortableLowering,
} from './glsl/lowering.js';

export type { GlslEmitOptions } from './glsl/options.js';

export { glslEs300Backend } from './glsl/backend.js';

export { lowerComputeToFragment } from './glsl/compute-lowering.js';

export { UnsupportedFeatureError } from '../backend.js';

export interface GlslEntryRun {
  readonly lowered: boolean;
  readonly programs: readonly (string | Error)[];
  readonly texts: readonly (string | Error)[];
  readonly names: readonly (GlslEntryNames | undefined)[];
}

function passesValidate(m: ModuleDecl): boolean {
  try {
    validate(m);
    return true;
  } catch (err) {
    if (err instanceof ValidationError) return false;
    throw err;
  }
}

function refusal(err: unknown, authored: ModuleDecl): Error {
  if (err instanceof UnsupportedFeatureError) return err;
  if (err instanceof ValidationError && !passesValidate(authored)) return err;
  throw err;
}

function assembleEntries(
  m: ModuleDecl,
  entries: readonly { readonly stage: 'vertex' | 'fragment'; readonly name?: string }[],
  opts: GlslEmitOptions | undefined,
  withNames: boolean,
): Pick<GlslEntryRun, 'lowered' | 'programs' | 'names'> {
  let lowered: ModuleDecl;
  let o: GlslEmitOptions | undefined;
  try {
    o = withPortableLowering(m, opts);
    lowered = lowerForGlsl(m, o);
  } catch (err) {
    const error = refusal(err, m);
    return {
      lowered: false,
      programs: entries.map(() => error),
      names: entries.map(() => undefined),
    };
  }
  const extHeader = glslEs300Backend.modulePreamble?.(m) ?? '';
  const bindings = glslBindingNames(m);
  const assembled = entries.map((x) => {
    try {
      const program = joinGlsl(
        assembleGlsl(extHeader, lowered, bindings, x.stage, o, glslEntryName(m, x.name)),
        o,
      );
      const authored = m.funcs.find((f) => f.name === x.name);
      const written = lowered.funcs.find((f) => f.name === glslEntryName(m, x.name));
      const named =
        withNames && authored !== undefined && written !== undefined
          ? glslEntryNames(m, lowered, authored, x.stage, written)
          : undefined;
      return { program, named };
    } catch (err) {
      return { program: refusal(err, m), named: undefined };
    }
  });
  return {
    lowered: true,
    programs: assembled.map((x) => x.program),
    names: assembled.map((x) => x.named),
  };
}

export function emitGlslEntries(
  m: ModuleDecl,
  entries: readonly { readonly stage: 'vertex' | 'fragment'; readonly name?: string }[],
  opts?: GlslEmitOptions,
): GlslEntryRun {
  const plugged = opts?.plugins !== undefined && opts.plugins.length > 0;
  const shipped = assembleEntries(m, entries, opts, !plugged);
  if (!plugged) return { ...shipped, texts: shipped.programs };
  const plain = assembleEntries(m, entries, { ...opts, plugins: undefined }, true);
  return {
    lowered: shipped.lowered,
    programs: shipped.programs,
    texts: plain.programs,
    names: plain.names.map((n, i) => (typeof shipped.programs[i] === 'string' ? n : undefined)),
  };
}

/** Emit a module as GLSL ES 3.00 source. Pass `'vertex'` or `'fragment'` to get one
 *  compilable stage, the string `gl.shaderSource` takes: that stage's entry becomes
 *  `void main()`, and only the structs, bindings and helper functions the entry reaches are
 *  declared. Omit the stage for a whole-module string; a module with entries for both
 *  stages then contains two `main()` functions, which no GLSL compiler accepts, so the
 *  whole-module form is for modules without entries and for inspecting output.
 *
 *  The source is assembled in this order: `#version 300 es`, any `#extension` directive a
 *  declared capability needs, the precision lines, a `#define` per override with the constant
 *  that holds its value and an `#undef`, plain structs,
 *  consts and module variables, `layout(std140) uniform` blocks and sampler uniforms, helper functions, then the
 *  entry: its `in`/`out` varyings, a `<name>_impl` function where the body cannot be
 *  inlined into `main()`, and `main()` itself. A `uniform` struct binding becomes a std140
 *  block whose byte offsets are the ones {@link wgslLayout} reports, so a host packs one
 *  buffer for both backends. A `storage` binding, which WebGL2 cannot express, is read from
 *  a data texture instead: arrays of a number, of an `f64`, of a vector of either and of a
 *  struct with fields of `f32`, `u32`, `i32`, `f64` and vectors of floats work, and `data[i]`
 *  becomes a `texelFetch` at `(i % width, i / width)` in a `highp sampler2D` (`R32F`),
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
 *  An override stays a `#define` for the rest of the host's program, so that several fragments
 *  share one override. Its name must then be no other name of that program.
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
    lowerForGlsl(m, o, 'host'),
    glslBindingNames(m),
    stage,
    o,
    undefined,
    { omitEntries: o?.entryPoints !== true },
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
