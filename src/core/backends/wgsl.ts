import type {
  ShaderType,
  Expr,
  ConstDecl,
  StructDecl,
  BindingDecl,
  FuncDecl,
  ModuleDecl,
} from '../ir/index.js';
import { UnsupportedFeatureError, type Backend, type CapProfile } from '../backend.js';
import {
  emitExpr as emitExprNeutral,
  emitBody,
  withPointerParams,
  emitModule as emitModuleDriver,
  emitModuleAt as emitModuleAtDriver,
  emitModuleFragment as emitFragmentDriver,
  lowerForBackend,
  type EmitOptions,
} from '../emit.js';
import type { EmitFragment } from '../fragment.js';
import { lowerModule } from '../passes/match-lower.js';
import { fixpoint, autoVars, type OptLevel } from '../passes/opt/index.js';
import { spellIntrinsic } from '../intrinsics.js';
import { fp64Lower } from '../passes/fp64-lower.js';
import { pointerSpaces, ptrTypeOf } from './wgsl-ptr.js';
import { readLocalsInPlace } from '../passes/local-places.js';
import { aggregateLetsAsVars } from './wgsl-let-places.js';
import { returnInto } from './wgsl-return-into.js';
import { modOperandsOnce } from './wgsl-mod.js';
import { selectComposite } from '../passes/select-composite.js';
import { settleConstExprs } from '../passes/const-expr.js';
import {
  REQUIRES_DIRECTIVE,
  requiredCaps,
  requiredLanguageFeatures,
} from '../passes/required-caps.js';
import { padUniformArrays } from '../passes/uniform-layout.js';
import { renamePredeclaredFunctions } from '../passes/rename-predeclared.js';
import { flatIntegerVaryings } from '../passes/varying-interpolate.js';
import { sanitizeVariableNames } from '../passes/variable-names.js';
import { plannedNames, spellingsOf } from '../spelling-plan.js';
import { WGSL_PREDECLARED, WGSL_RESERVED } from '../reserved-words.js';
import { dslError } from '../diagnostics/error.js';

/** Spell a {@link ShaderType} as WGSL type syntax (`f32`, `vec2<f32>`, `array<u32, 4>`, …).
 *
 *  @internal Exported for the backend's own use. The public entry point for producing WGSL
 *  is {@link emitModule}.
 *
 *  @throws `SD0040` if `t` is an `f64` or `vec64` type, or a matrix of `f64`. Those types
 *  exist only before the double-precision lowering pass ({@link fp64Lower}, which every emit
 *  runs) rewrites them to `vec2<f32>` and the `DF64` struct types. Reaching one here means
 *  that pass did not run, and the error is raised so a shader never ships with its double
 *  precision quietly reduced to single precision. */
export function wgslType(t: ShaderType): string {
  switch (t.kind) {
    case 'scalar':
      return t.scalar;
    case 'f64':
      throw dslError('SD0040', 'wgslType(f64)');
    case 'vec64':
      throw dslError('SD0040', `wgslType(vec${t.n}<f64>)`);
    case 'vec':
      return `vec${t.n}<${t.elem}>`;
    case 'mat':
      if (t.elem === 'f64') throw dslError('SD0040', `wgslType(mat${t.cols}x${t.rows}<f64>)`);
      return `mat${t.cols}x${t.rows}<${t.elem}>`;
    case 'struct':
      return t.name;
    case 'array':
      return t.size !== undefined
        ? `array<${wgslType(t.elem)}, ${t.sizeOverride ?? t.size}>`
        : `array<${wgslType(t.elem)}>`;
    case 'atomic':
      return `atomic<${t.elem}>`;
    case 'texture':
      switch (t.dim) {
        case '2d-ms':
          return `texture_multisampled_2d<${t.elem}>`;
        case '2d-array':
          return `texture_2d_array<${t.elem}>`;
        case '2d':
          return `texture_2d<${t.elem}>`;
        case 'cube':
          return `texture_cube<${t.elem}>`;
        case '3d':
          return `texture_3d<${t.elem}>`;
        case '1d':
          return `texture_1d<${t.elem}>`;
        case 'cube-array':
          return `texture_cube_array<${t.elem}>`;
        default:
          return t satisfies never;
      }
    case 'storage-texture':
      return t.dim === '2d-array'
        ? `texture_storage_2d_array<${t.format}, ${t.access}>`
        : `texture_storage_2d<${t.format}, ${t.access}>`;
    case 'depth-texture':
      switch (t.dim) {
        case '2d':
          return 'texture_depth_2d';
        case '2d-array':
          return 'texture_depth_2d_array';
        case 'cube':
          return 'texture_depth_cube';
        case 'cube-array':
          return 'texture_depth_cube_array';
        case '2d-ms':
          return 'texture_depth_multisampled_2d';
      }
    case 'sampler':
      return 'sampler';
    case 'sampler-comparison':
      return 'sampler_comparison';
    case 'collection':
      throw new Error(`wgsl: a Map or a Set is a kernel function's parameter, not a WGSL type`);
    case 'void':
      return 'void';
  }
}

/** Spell `v` as an `f32` literal, in the form WGSL and GLSL share: an integer-looking value
 *  gets a `.0` suffix so a float context never sees an integer literal.
 *
 *  @throws `SD0017` if `v` is not finite. Neither WGSL nor GLSL has a NaN or Infinity
 *  literal, so `String(v)` would place an unparseable token in the module. */
export function f32Lit(v: number): string {
  if (!Number.isFinite(v)) throw dslError('SD0017', `f32 literal ${v}`);
  const s = String(v);
  return /[.eE]/.test(s) ? s : `${s}.0`;
}

/** Spell `v` as the body of an `i32` or `u32` literal (no suffix), in the form WGSL and GLSL
 *  share.
 *
 *  @throws `SD0017` if `v` is not an integer or lies outside the 32-bit range of `scalar`.
 *  WGSL rejects `2147483648` as an `i32` literal, and a fractional or out-of-range value
 *  printed verbatim is a compile error on both targets. */
export function intLit(v: number, scalar: 'i32' | 'u32'): string {
  const lo = scalar === 'i32' ? -2147483648 : 0;
  const hi = scalar === 'i32' ? 2147483647 : 4294967295;
  if (!Number.isInteger(v) || v < lo || v > hi) throw dslError('SD0017', `${scalar} literal ${v}`);
  return `${v}`;
}

function lit(value: number | boolean, t: ShaderType): string {
  if (typeof value === 'boolean') return value ? 'true' : 'false';
  if (t.kind === 'scalar' && t.scalar === 'bool') {
    if (value !== 0 && value !== 1) throw dslError('SD0017', `bool literal ${value}`);
    return value === 0 ? 'false' : 'true';
  }
  if (t.kind === 'scalar' && t.scalar === 'u32') return `${intLit(value, 'u32')}u`;
  if (t.kind === 'scalar' && t.scalar === 'i32') return intLit(value, 'i32');
  if (t.kind !== 'scalar') throw dslError('SD0017', `${t.kind} constant with no valueExpr`);
  return f32Lit(value);
}

function paramAttr(p: { builtin?: string; location?: number; attr?: string }): string {
  if (p.attr) return `${p.attr} `;
  if (p.builtin) return `@builtin(${p.builtin}) `;
  if (p.location !== undefined) return `@location(${p.location}) `;
  return '';
}

const WGSL_CAP_PROFILE = {
  storageBuffer: {},
  compute: {},
  msaaTextureLoad: {},
  storageTexture: {},
  bgra8unormStorage: { hostFeature: 'bgra8unorm-storage' },
  // Why: Tint refuses `enable packed_4x8_integer_dot_product;` as not an extension. It is a WGSL
  // language feature, so the row carries no directive and no device feature.
  packed4x8Dot: {},
  texture1d: {},
  textureCubeArray: {},
  textureGather: {},
  f16: { directive: 'f16', hostFeature: 'shader-f16' },
  subgroups: { directive: 'subgroups', hostFeature: 'subgroups' },
  clipDistances: { directive: 'clip_distances', hostFeature: 'clip-distances' },
  primitiveIndex: { directive: 'primitive_index', hostFeature: 'primitive-index' },
  dualSourceBlending: { directive: 'dual_source_blending', hostFeature: 'dual-source-blending' },
  floatRenderTarget: {}, // core in WebGPU: an rgba32float render target needs no feature
  float32Blend: { hostFeature: 'float32-blendable' },
  float32Filterable: { hostFeature: 'float32-filterable' },
} satisfies CapProfile;

const WGSL_ABSENT_BUILTINS: ReadonlyMap<string, string> = new Map([
  [
    'point_size',
    'does not exist in WGSL — WebGPU point-list primitives are always 1px. Expand an instanced quad in the vertex stage instead (see map/src/shaders/dsl/point.ts).',
  ],
  [
    'point_coord',
    'does not exist in WGSL — there is no point-sprite coordinate. Interpolate a @location(n) corner uv from the expanded quad instead (see map/src/shaders/dsl/point.ts).',
  ],
  [
    'frag_coord',
    'does not exist in WGSL — the fragment-stage framebuffer coordinate (GLSL gl_FragCoord) is @builtin(position) on a fragment entry parameter.',
  ],
]);

/** The WGSL target: a {@link Backend} that spells types, literals, intrinsics and module
 *  declarations for `device.createShaderModule`. Pass it to any API that takes a backend,
 *  such as {@link hostFeaturesFor} or {@link capabilityMatrix}. The WGSL emitters in this
 *  module ({@link emitModule}, {@link emitFragment}, {@link emitFuncs}, …) are already
 *  bound to it. */
export const wgslBackend: Backend = {
  id: 'wgsl',
  capProfile: WGSL_CAP_PROFILE,
  absentBuiltins: WGSL_ABSENT_BUILTINS,
  typeName: wgslType,
  literal: lit,
  intrinsic: (name, args) => spellIntrinsic('wgsl', name, args),
  localLet: (name, _type, init) => `let ${name} = ${init}`,
  localVar: (name, type, init) =>
    init !== undefined
      ? `var ${name}: ${wgslType(type)} = ${init}`
      : `var ${name}: ${wgslType(type)}`,
  constDecl: (name, type, value) => `const ${name}: ${wgslType(type)} = ${value};`,
  caseLabel: (value, scrutType) =>
    scrutType.kind === 'scalar' && scrutType.scalar === 'u32' ? `${value}u` : `${value}`,
  switchHead: (scrut) => `switch ${scrut} {`,
  rawStmt: (s) => {
    if (s.wgsl !== undefined) return s.wgsl;
    const glsl = s.glsl ?? '';
    throw new UnsupportedFeatureError(
      `wgsl: raw Stmt carries no wgsl payload (glsl-only raw: '${glsl.slice(0, 40)}') — supply a wgsl spelling for this statement`,
    );
  },
  placeholderStmt: (tag) => `// __placeholder: ${tag}`,
  phonyAssign: '_ = ',
  emitConst: (c) =>
    wgslBackend.constDecl(
      c.name,
      c.type,
      c.valueExpr ? emitExprNeutral(c.valueExpr, wgslBackend) : lit(c.wgslValue, c.type),
    ),
  emitOverride: (o) => `override ${o.name}: ${wgslType(o.type)} = ${lit(o.default, o.type)};`,
  emitStruct: (s) => {
    const fields = s.fields
      .map(
        (f) =>
          `  ${f.align !== undefined ? `@align(${String(f.align)}) ` : ''}` +
          `${f.size !== undefined ? `@size(${String(f.size)}) ` : ''}` +
          `${f.attr ? `${f.attr} ` : ''}${f.name}: ${wgslType(f.type)},`,
      )
      .join('\n');
    return `struct ${s.name} {\n${fields}\n}`;
  },
  emitBinding: (b) => {
    if (
      b.type.kind === 'texture' ||
      b.type.kind === 'storage-texture' ||
      b.type.kind === 'depth-texture' ||
      b.type.kind === 'sampler' ||
      b.type.kind === 'sampler-comparison'
    ) {
      return `@group(${b.group}) @binding(${b.binding}) var ${b.name}: ${wgslType(b.type)};`;
    }
    const space = b.space === 'storage' ? `storage, ${b.access ?? 'read'}` : 'uniform';
    return `@group(${b.group}) @binding(${b.binding}) var<${space}> ${b.name}: ${wgslType(b.type)};`;
  },
  emitModuleVar: (v) =>
    `var<${v.space}> ${v.name}: ${wgslType(v.type)}${v.init ? ` = ${emitExprNeutral(v.init, wgslBackend)}` : ''};`,
  paramDecl: (p) =>
    p.mode === 'inout'
      ? `${p.name}: ${ptrTypeOf(p, wgslType(p.type))}`
      : `${paramAttr(p)}${p.name}: ${wgslType(p.type)}`,
  reference: (lvalue) => `&${lvalue}`,
  dereference: (name) => `(*${name})`,
  emitFunc: (f, parens) => {
    const params = f.params.map((p) => wgslBackend.paramDecl!(p)).join(', ');
    const ret =
      f.ret.kind === 'void' ? '' : ` -> ${f.retAttr ? `${f.retAttr} ` : ''}${wgslType(f.ret)}`;
    const attrs = f.attrs && f.attrs.length ? `${f.attrs.join(' ')}\n` : '';
    const body = withPointerParams(wgslBackend, f, () => emitBody(f.body, 1, wgslBackend, parens));
    return `${attrs}fn ${f.name}(${params})${ret} {\n${body}\n}`;
  },
  preOptimize: (m) =>
    flatIntegerVaryings(
      padUniformArrays(
        sanitizeVariableNames(
          m,
          (name) =>
            WGSL_RESERVED.has(name) || name.includes('$') || name.startsWith('__') || name === '_',
          plannedNames(spellingsOf(m).wgsl),
          WGSL_PREDECLARED,
        ),
      ),
    ),
  optimize: (m) => fixpoint(m),
  postLower: (m) =>
    pointerSpaces(returnInto(aggregateLetsAsVars(readLocalsInPlace(modOperandsOnce(m))))),
  modulePreamble: (m) => {
    const dirs = requiredCaps(m)
      .map((c) => wgslBackend.capProfile[c]?.directive)
      .filter((d): d is string => d !== undefined);
    const requires = requiredLanguageFeatures(m)
      .filter((f) => REQUIRES_DIRECTIVE.has(f))
      .map((f) => `requires ${f};`);
    const rules = (m.diagnostics ?? []).map((d) => `diagnostic(${d.severity}, ${d.rule});`);
    const lines = [...rules, ...[...new Set(dirs)].sort().map((d) => `enable ${d};`), ...requires];
    return lines.join('\n');
  },
};

/** Emit one {@link Expr} as WGSL source text, using {@link wgslBackend} with the default
 *  `'full'` parenthesisation. The expression is written as given; the lowering and
 *  optimization passes that {@link emitModule} runs do not run here. */
export const emitExpr = (e: Expr): string => emitExprNeutral(e, wgslBackend);

/** Emit one {@link ConstDecl} as a WGSL `const` line, without the surrounding module.
 *
 *  Use it to compose a shader out of separately authored pieces: emit the constants once,
 *  keep the string, and concatenate it with the rest of the source. The line is identical to
 *  the one {@link emitModule} writes for the same declaration, so a piece emitted here and a
 *  module emitted there agree, which is what makes concatenation safe.
 *
 *  The declaration is written as given: the passes {@link emitModule} runs before writing a
 *  module do not run here, so pass a declaration that needs none of them. The caveat on
 *  {@link emitFuncs} applies equally. */
export const emitConst = (c: ConstDecl): string => wgslBackend.emitConst(c);

/** Emit one {@link StructDecl} as a WGSL `struct` block.
 *
 *  @internal Exported for the backend's own use. A struct is meaningful only alongside the
 *  bindings and functions that use it, which {@link emitModule} emits together. */
export const emitStruct = (s: StructDecl): string => wgslBackend.emitStruct(s);

/** Emit one {@link BindingDecl} as a WGSL `@group(…) @binding(…) var` line.
 *
 *  @internal Exported for the backend's own use. Group and binding indices are assigned
 *  across the whole module, so a line emitted alone can disagree with the layout
 *  {@link reflect} reports for that module. Use {@link emitModule}. */
export const emitBinding = (b: BindingDecl): string => wgslBackend.emitBinding(b);

/** Emit one {@link FuncDecl} as a WGSL function, exactly as given.
 *
 *  Prefer {@link emitFuncs} for authored functions. This function skips every pass
 *  {@link emitModule} runs before writing: {@link autoVars}, `match` lowering
 *  ({@link lowerModule}), double-precision lowering ({@link fp64Lower}) and the optimizer.
 *  A function that still contains a `match` expression or an `f64` type therefore throws,
 *  because those constructs exist only before lowering, and a function the optimizer would
 *  have simplified is written as authored. Use it only when the declaration needs none of
 *  those passes, such as a hand-written helper built from plain `f32` arithmetic.
 *
 *  Parenthesisation is always `'full'`. {@link emitModule} passes its `parens` option down
 *  to the same speller, so a module emitted with `parens: 'minimal'` spells the same function
 *  with fewer parentheses. A function emitted here matches its text inside a module emitted
 *  with the default option, and may differ from its text inside a `'minimal'` one. */
export const emitFunc = (f: FuncDecl): string => wgslBackend.emitFunc(f);

/** Emit a list of functions as WGSL, joined by blank lines, through the same lowering and
 *  optimization passes {@link emitModule} runs. Constant folding, dead-code removal and reuse
 *  binding apply exactly as they would inside a full module, so the text matches the function
 *  section {@link emitModule} would write for the same declarations.
 *
 *  A bare list of functions is not a complete module, so validation and the capability check
 *  are skipped; only the passes the spelling needs run. {@link emitFragment} runs the full
 *  set when the declarations form a module. */
export function emitFuncs(funcs: readonly FuncDecl[]): string {
  funcs = funcs.filter((f) => f.kernel !== true);
  const renamed = renamePredeclaredFunctions(
    { consts: [], structs: [], bindings: [], funcs: [...funcs] },
    'wgsl',
  );
  const lowered = pointerSpaces(
    returnInto(
      aggregateLetsAsVars(
        readLocalsInPlace(
          modOperandsOnce(
            selectComposite(settleConstExprs(fixpoint(fp64Lower(lowerModule(autoVars(renamed)))))),
          ),
        ),
      ),
    ),
  );
  return lowered.funcs.map((f) => wgslBackend.emitFunc(f)).join('\n\n');
}

/** Alias of {@link emitFuncs}.
 *
 *  @deprecated Use {@link emitFuncs}. Its name describes what the function does, which is to
 *  run the full optimization pipeline; the `Csed` suffix names only one of its passes. */
export const emitFuncsCsed = emitFuncs;

/** Emit a {@link ModuleDecl} as a complete WGSL module string, ready for
 *  `device.createShaderModule`. Runs validation, the capability check, the lowering passes and
 *  the optimizer, then assembles the `enable` directives, structs, bindings, constants and
 *  functions.
 *
 *  `opts` is an optional {@link EmitOptions}: `plugins` for emit-time transforms such as the
 *  production ones on the `typeshade/emit-prod` subpath, and `parens` to choose how
 *  many parentheses the expressions carry. */
export const emitModule = (m: ModuleDecl, opts?: EmitOptions): string =>
  emitModuleDriver(m, wgslBackend, opts);

/** Emit a {@link ModuleDecl} as a WGSL fragment for a host that assembles the final module
 *  itself: the declarations and helper functions without the `enable` directive header and,
 *  unless `opts.entryPoints` is `true`, without the stage entry points. Where GLSL would use
 *  `#include`, a WGSL host composes by concatenating fragments, so the directives it must
 *  place at the top of the module come back in the result's `preamble` field, and what the
 *  fragment declares and requires comes back alongside (see {@link EmitFragment}).
 *
 *  Prefer this over concatenating {@link emitFuncs} and {@link emitConst} output. This
 *  function runs the same validation and capability check as {@link emitModule}, so it never
 *  writes a module that {@link validate} or the capability check would have rejected. */
export const emitFragment = (
  m: ModuleDecl,
  opts?: EmitOptions & { entryPoints?: boolean },
): EmitFragment => emitFragmentDriver(m, wgslBackend, opts);

/** Emit a {@link ModuleDecl} as WGSL at an explicit optimization level. `emitModuleAt(m, 'O2')`
 *  produces the same string as `emitModule(m)`; `'O0'` skips the optimizer and writes the
 *  lowered module as authored; `'O1'` runs only the passes that cannot change a computed
 *  value. Useful for debug builds and for comparing emitted size across levels. See
 *  {@link OptLevel}. */
export const emitModuleAt = (m: ModuleDecl, level: OptLevel): string =>
  emitModuleAtDriver(m, wgslBackend, level);

/** Run the passes {@link emitModule} runs before writing text (validation, the capability
 *  check, {@link autoVars}, {@link lowerModule} and the optimizer at `level`) and return the
 *  resulting {@link ModuleDecl}. The string emit and this function share one recipe, so a tool
 *  that inspects the lowered module (an instruction count, for example) sees exactly the
 *  module {@link emitModuleAt} would write at the same level. */
export const lowerWgsl = (m: ModuleDecl, level: OptLevel): ModuleDecl =>
  lowerForBackend(m, wgslBackend, level);
