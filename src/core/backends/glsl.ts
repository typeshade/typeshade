import { glslSelect, selectAsMix } from './glsl-select.js';
import type {
  ShaderType,
  ModuleDecl,
  ModuleVarDecl,
  StructDecl,
  BindingDecl,
  FuncDecl,
  Expr,
  Stmt,
} from '../ir/index.js';
import {
  texture2dfT,
  texture2duT,
  texture2diT,
  u32T,
  i32T,
  f32T,
  vec4fT,
  stageOf,
  typeKey,
} from '../ir/index.js';
import { collectFnRefs, emptyRefSet, typeStructNames } from '../ir/collect-refs.js';
import { eachExpr, eachStmtExpr, mapChildren, mapStmtExpr } from '../ir/visit.js';
import { ioAttrOf, retIoAttrOf } from '../ir/entry-io.js';
import { UnsupportedFeatureError, type Backend, type CapProfile } from '../backend.js';
import { spellIntrinsic, INTRINSIC_HELPERS } from '../intrinsics.js';
import { BIT_HELPER_OF, bitHelperDefs } from './glsl-bits.js';
import {
  floatToIntHelper,
  glslIntBinop,
  intDivHelper,
  intHelperDefs,
  intHelperUses,
  type IntHelperUse,
} from './glsl-int.js';
import { fragmentRequires, type EmitFragment, type FragmentDeclares } from '../fragment.js';
import { bodyHasRaw } from '../passes/opt/dce.js';
import { collectLocals, collectMutatedRoots } from '../passes/opt/expr-utils.js';
import { singleExitBody } from '../passes/single-exit.js';
import { isIntegerVarying } from '../passes/varying-interpolate.js';
import { mapExpr, mapStmt } from '../passes/opt/ir-transform.js';
import { analyzePortableKernel, isPortableComputeEntry } from '../passes/portable-kernel.js';
import { reachFrom } from '../passes/stage-bindings.js';
import { texturePairs } from '../passes/texture-pairs.js';
import { dslError } from '../diagnostics/error.js';
import { f32Lit, intLit } from './wgsl.js';
import {
  emitBody,
  emitExpr as emitExprNeutral,
  lowerForBackend,
  applyIRPlugins,
  applyTextPlugins,
  withDeclaredFns,
  type EmitOptions,
  type ParenMode,
} from '../emit.js';
import { autoVars } from '../passes/opt/index.js';
import { lowerSubgroupsToOneLane } from '../passes/subgroups-one-lane.js';
import { requiredCaps } from '../passes/required-caps.js';
import { wgslLayout } from '../reflect.js';
import { structHasIntegerLane } from '../glsl-data-texture.js';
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
import { fixpoint } from '../passes/opt/index.js';

export { UnsupportedFeatureError } from '../backend.js';

const glslDepthSampler = (t: Extract<ShaderType, { kind: 'depth-texture' }>): string => {
  switch (t.dim) {
    case '2d':
      return 'sampler2DShadow';
    case '2d-array':
      return 'sampler2DArrayShadow';
    case 'cube':
      return 'samplerCubeShadow';
    case 'cube-array':
      throw new UnsupportedFeatureError(
        'glsl-es300: texture_depth_cube_array is not supported yet by the GLSL backend (Rule 10.5); GLSL ES 3.00 has no cube-array samplers',
      );
    case '2d-ms':
      throw new UnsupportedFeatureError(
        'glsl-es300: texture_depth_multisampled_2d is not supported yet by the GLSL backend (Rule 10.5); GLSL ES 3.00 has no sampler2DMS (it is ES 3.10)',
      );
  }
};

const qualified = (b: BindingDecl): string => (b.precision ? `${b.precision} ` : '');

function glslType(t: ShaderType): string {
  switch (t.kind) {
    case 'scalar':
      return ({ f32: 'float', i32: 'int', u32: 'uint', bool: 'bool' } as const)[t.scalar];
    case 'f64':
      throw dslError('SD0040', 'glslType(f64)');
    case 'vec64':
      throw dslError('SD0040', `glslType(vec${t.n}<f64>)`);
    case 'vec':
      return `${({ f32: 'vec', i32: 'ivec', u32: 'uvec', bool: 'bvec' } as const)[t.elem]}${t.n}`;
    case 'mat':
      if (t.elem === 'f64') throw dslError('SD0040', `glslType(mat${t.cols}x${t.rows}<f64>)`);
      return t.cols === t.rows ? `mat${t.cols}` : `mat${t.cols}x${t.rows}`;
    case 'struct':
      return t.name;
    case 'array': {
      if (t.size === undefined)
        throw new UnsupportedFeatureError(
          'glsl-es300: runtime-sized array (storage buffer) — needs a data-texture (later step)',
        );
      return `${glslType(t.elem)}[${t.size}]`;
    }
    case 'atomic':
      throw new UnsupportedFeatureError(
        `glsl-es300: atomic<${t.elem}> is not supported yet in a GLSL ES 3.00 stage (Rule 10.5); a @compute entry that reaches no texture runs it on WebGL2 as its pass program (Rule 11.8)`,
      );
    // Why: image load/store is ES 3.10; a WebGL2 driver refuses `layout(rgba8) uniform writeonly image2D` as an invalid layout qualifier, measured.
    case 'storage-texture':
      throw new UnsupportedFeatureError(
        `glsl-es300: ${typeKey(t)} is not supported yet by the GLSL backend (Rule 10.5); GLSL ES 3.00 has no image load/store (it is ES 3.10)`,
      );
    case 'texture': {
      const p = ({ f32: '', u32: 'u', i32: 'i' } as const)[t.elem];
      switch (t.dim) {
        case '2d-ms':
          throw new UnsupportedFeatureError(
            'glsl-es300: multisampled texture load — sampler2DMS is ES 3.10 (msaaTextureLoad fails the module closed first)',
          );
        case '2d-array':
          return `${p}sampler2DArray`;
        case '2d':
          return `${p}sampler2D`;
        case 'cube':
          return `${p}samplerCube`;
        case '3d':
          return `${p}sampler3D`;
        // Why: sampler1D is a reserved word in ES 3.00 and samplerCubeArray needs an extension that a WebGL2 driver refuses, measured.
        case '1d':
        case 'cube-array':
          throw new UnsupportedFeatureError(
            `glsl-es300: ${typeKey(t)} is not supported yet by the GLSL backend (Rule 10.5); GLSL ES 3.00 has no 1d or cube-array samplers`,
          );
        default:
          return t satisfies never;
      }
    }
    case 'sampler':
      throw new UnsupportedFeatureError(
        'glsl-es300: standalone sampler — fused into the combined sampler2D',
      );
    case 'sampler-comparison':
      throw new UnsupportedFeatureError(
        'glsl-es300: standalone comparison sampler — fused into the combined sampler2DShadow',
      );
    case 'collection':
      throw new UnsupportedFeatureError('glsl-es300: a Map or a Set (change 0080)');
    case 'depth-texture':
      throw new UnsupportedFeatureError(
        `glsl-es300: ${typeKey(t)}'s combined sampler depends on how the module uses it; ` +
          `the binding emit resolves it`,
      );
    case 'void':
      return 'void';
  }
}

const isIntType = isIntegerVarying;

function glslLit(value: number | boolean, t: ShaderType): string {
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

function glslModuleVar(v: ModuleVarDecl, structs?: ReadonlyMap<string, StructDecl>): string {
  if (v.space === 'workgroup')
    throw new UnsupportedFeatureError(
      `glsl-es300: var<workgroup> ${v.name} is not supported yet in a GLSL ES 3.00 stage (Rule 10.5); a @compute entry that uses it runs on WebGL2 as its pass program (Rule 11.8)`,
    );
  const type = glslType(v.type);
  const init = v.init ? emitExprNeutral(v.init, glslEs300Backend) : glslZero(v.type, structs);
  return `${type} ${v.name} = ${init};`;
}

const localLegalizationState: {
  zeroStructs: ReadonlyMap<string, StructDecl> | undefined;
  writtenFirst: ReadonlySet<string>;
} = { zeroStructs: undefined, writtenFirst: new Set() };

function writtenFirst(funcs: readonly FuncDecl[]): Set<string> {
  const covered = new Set<string>();
  const bare = new Set<string>();
  const reads = (s: Stmt, name: string): boolean => {
    let hit = false;
    const seen = (e: Expr): void =>
      eachExpr(e, (x) => {
        if (x.op === 'varref' && x.name === name) hit = true;
      });
    if (s.s === 'assign' && s.target.op === 'varref' && s.target.name === name) seen(s.expr);
    else eachStmtExpr(s, seen);
    return hit;
  };
  const writesFirst = (body: readonly Stmt[], name: string): boolean => {
    for (const st of body) {
      if (reads(st, name)) return false;
      if (st.s === 'assign' && st.target.op === 'varref' && st.target.name === name) return true;
    }
    return false;
  };
  const walk = (body: readonly Stmt[]): void => {
    body.forEach((st, i) => {
      if (st.s === 'var' && st.init === undefined) {
        const next = body[i + 1];
        const first =
          next?.s === 'if' &&
          next.elseBody !== undefined &&
          next.arms.every((a) => {
            let inCond = false;
            eachExpr(a.cond, (x) => {
              if (x.op === 'varref' && x.name === st.name) inCond = true;
            });
            return !inCond && writesFirst(a.body, st.name);
          }) &&
          writesFirst(next.elseBody, st.name);
        (first ? covered : bare).add(st.name);
      }
      if (st.s === 'if') {
        for (const a of st.arms) walk(a.body);
        if (st.elseBody) walk(st.elseBody);
      } else if (st.s === 'for') {
        walk([st.init]);
        walk(st.body);
      } else if (st.s === 'switch') {
        for (const c of st.cases) walk(c.body);
        if (st.defaultBody) walk(st.defaultBody);
      }
    });
  };
  for (const f of funcs) walk(f.body);
  for (const name of bare) covered.delete(name);
  return covered;
}

function localZero(t: ShaderType): string {
  try {
    return glslZero(t, localLegalizationState.zeroStructs);
  } catch (e) {
    if (e instanceof UnsupportedFeatureError) return '';
    throw e;
  }
}

function glslZero(t: ShaderType, structs?: ReadonlyMap<string, StructDecl>): string {
  switch (t.kind) {
    case 'scalar':
      return glslLit(t.scalar === 'bool' ? false : 0, t);
    case 'vec':
      return `${glslType(t)}(${glslZero({ kind: 'scalar', scalar: t.elem }, structs)})`;
    case 'mat':
      return `${glslType(t)}(0.0)`;
    case 'array': {
      const type = glslType(t);
      const elem = glslZero(t.elem, structs);
      return `${type}(${Array.from({ length: t.size! }, () => elem).join(', ')})`;
    }
    case 'struct': {
      const decl = structs?.get(t.name);
      if (decl === undefined)
        throw new UnsupportedFeatureError(
          `glsl-es300: the zero of struct ${t.name} lists its fields, which only emitGlslModule has`,
        );
      return `${glslType(t)}(${decl.fields.map((f) => glslZero(f.type, structs)).join(', ')})`;
    }
    default:
      throw new UnsupportedFeatureError(
        `glsl-es300: a module variable of type ${typeKey(t)} has no zero to start from`,
      );
  }
}

const isEntry = (f: FuncDecl): boolean => {
  const s = stageOf(f);
  return s === 'vertex' || s === 'fragment';
};

function topoSortStructs(structs: readonly StructDecl[]): StructDecl[] {
  const byName = new Map(structs.map((s) => [s.name, s]));
  const out: StructDecl[] = [];
  const done = new Set<string>();
  const visit = (s: StructDecl): void => {
    if (done.has(s.name)) return;
    done.add(s.name);
    for (const f of s.fields) {
      const t = f.type.kind === 'array' ? f.type.elem : f.type;
      if (t.kind === 'struct') {
        const dep = byName.get(t.name);
        if (dep) visit(dep);
      }
    }
    out.push(s);
  };
  for (const s of structs) visit(s);
  return out;
}

function topoSortFuncs(
  funcs: readonly FuncDecl[],
): { ordered: FuncDecl[]; needsProto: Set<string> } | null {
  if (funcs.some((f) => bodyHasRaw(f.body))) return null;

  const byName = new Map(funcs.map((f) => [f.name, f]));
  const callees = new Map<string, string[]>();
  for (const f of funcs) {
    const refs = emptyRefSet();
    collectFnRefs(f, refs);
    callees.set(
      f.name,
      [...refs.calls].filter((n) => n !== f.name && byName.has(n)),
    );
  }

  const ordered: FuncDecl[] = [];
  const needsProto = new Set<string>();
  const done = new Set<string>();
  const onStack = new Set<string>();
  const visit = (f: FuncDecl): void => {
    if (done.has(f.name)) return;
    if (onStack.has(f.name)) {
      needsProto.add(f.name);
      return;
    }
    onStack.add(f.name);
    for (const n of callees.get(f.name) ?? []) {
      const dep = byName.get(n);
      if (dep) visit(dep);
    }
    onStack.delete(f.name);
    done.add(f.name);
    ordered.push(f);
  };
  for (const f of funcs) visit(f);
  return { ordered, needsProto };
}

const BUILTIN_IN: Readonly<Record<string, string>> = {
  // Why: gl_FragCoord's origin is bottom-left and WGSL's fragment position is top-left, so a read of `.y` differs between the targets.
  position: 'gl_FragCoord', // a readable @builtin(position) is a fragment input → gl_FragCoord
  vertex_index: 'gl_VertexID',
  instance_index: 'gl_InstanceID',
  front_facing: 'gl_FrontFacing',
  subgroup_invocation_id: '0u',
  subgroup_size: '1u',
};
const BUILTIN_IN_REMEDY: Readonly<Record<string, string>> = {
  frag_coord:
    "spell it @builtin(position) on the fragment input — the builtin vocabulary is WGSL's, and this writer reads that as gl_FragCoord",
};
const BUILTIN_OUT: Readonly<Record<string, string>> = {
  position: 'gl_Position',
  frag_depth: 'gl_FragDepth',
};

function builtinIn(b: string): string {
  const g = BUILTIN_IN[b];
  if (!g) {
    const remedy = BUILTIN_IN_REMEDY[b];
    throw new UnsupportedFeatureError(
      remedy !== undefined
        ? `glsl-es300: @builtin(${b}) ${remedy}`
        : `glsl-es300: unsupported input @builtin(${b}) — no readable gl_* mapping`,
    );
  }
  return g;
}
function builtinOut(b: string): string {
  const g = BUILTIN_OUT[b];
  if (!g)
    throw new UnsupportedFeatureError(
      `glsl-es300: unsupported output @builtin(${b}) — no writable gl_* mapping`,
    );
  return g;
}

const INT_INPUT_BUILTINS: ReadonlySet<string> = new Set(['vertex_index', 'instance_index']);
function builtinInRead(b: string, target: ShaderType): string {
  const g = builtinIn(b);
  if (INT_INPUT_BUILTINS.has(b) && target.kind === 'scalar' && target.scalar !== 'i32') {
    return `${glslType(target)}(${g})`;
  }
  return g;
}

function structByName(structs: ReadonlyMap<string, StructDecl>, name: string): StructDecl {
  const s = structs.get(name);
  if (!s) throw new UnsupportedFeatureError(`glsl-es300: struct '${name}' not found in module`);
  return s;
}

const GLSL_CAP_PROFILE: CapProfile = {
  floatRenderTarget: { hostFeature: 'EXT_color_buffer_float' },
  subgroups: {},
  float32Blend: { hostFeature: 'EXT_float_blend' },
  float32Filterable: { hostFeature: 'OES_texture_float_linear' },
  multiview: { directive: 'GL_OVR_multiview2', hostFeature: 'OVR_multiview2' },
};

/** The GLSL ES 3.00 (WebGL2) {@link Backend}. It supplies the GLSL spelling of types,
 *  literals, intrinsics and declarations to the shared emitter, which walks a module's
 *  control flow the same way for every target. {@link emitGlslModule},
 *  {@link emitGlslStages} and {@link emitGlslFragment} drive it; pass it to a function
 *  that takes a `Backend` when you need GLSL spelling for a single construct.
 *
 *  Everything GLSL ES 3.00 cannot express throws {@link UnsupportedFeatureError}
 *  (`SD0030`) before any source is produced: a `@compute` entry that is not declared
 *  `portable`, a multisampled (`2d-ms`) texture load, `f16`, a standalone
 *  `sampler` binding (GLSL has only the combined `sampler2D`), and a vertex entry that
 *  returns a bare non-struct output (GLSL links inter-stage varyings by field name, so
 *  the output must be a struct whose field the fragment input shares). A `storage`
 *  binding does not throw: {@link emitGlslModule} rewrites it to a data-texture read
 *  first, and only the shapes that rewrite cannot cover throw, such as a `read_write`
 *  storage binding or an unsupported element type.
 *
 *  Exported from `typeshade`.
 */
export const glslEs300Backend: Backend = {
  id: 'glsl-es300',
  capProfile: GLSL_CAP_PROFILE,
  typeName: glslType,
  literal: glslLit,
  intrinsic: (name, args) => spellIntrinsic('glsl', name, args),
  vectorCompare: (cop, a, b) =>
    `${
      (
        {
          '<': 'lessThan',
          '<=': 'lessThanEqual',
          '>': 'greaterThan',
          '>=': 'greaterThanEqual',
          '==': 'equal',
          '!=': 'notEqual',
        } as const
      )[cop]
    }(${a}, ${b})`,
  vectorSelect: glslSelect(glslType),
  localLet: (name, type, init) => `${glslType(type)} ${name} = ${init}`,
  // Implements: Rule 7.6
  localVar: (name, type, init) =>
    `${glslType(type)} ${name} = ${init ?? (localLegalizationState.writtenFirst.has(name) ? '' : localZero(type))}`.replace(
      / = $/,
      '',
    ),
  constDecl: (name, type, value) => `const ${glslType(type)} ${name} = ${value};`,
  caseLabel: (value, scrutType) =>
    scrutType.kind === 'scalar' && scrutType.scalar === 'u32' ? `${value}u` : `${value}`,
  switchHead: (scrut) => `switch (${scrut}) {`,
  // Why: GLSL `mod()` is floor-mod and disagrees with WGSL's truncating `%` on a negative operand; ES 3.00's `%` is integer-only.
  floatMod: (a, b) => `(${a} - ${b} * trunc(${a} / ${b}))`,
  intBinop: glslIntBinop,
  floatToInt: (to, from, arg) => {
    const helper = floatToIntHelper(to, from);
    return helper === undefined ? undefined : `${helper}(${arg})`;
  },
  caseLabels: (labels) => labels.map((l) => `case ${l}:`).join(' '),
  caseBreak: 'break;',
  rawStmt: (s) => {
    if (s.glsl !== undefined) return s.glsl;
    const wgsl = s.wgsl ?? '';
    throw new UnsupportedFeatureError(
      `glsl-es300: raw Stmt carries no glsl payload (wgsl-only raw: '${wgsl.slice(0, 40)}') — supply a glsl spelling for this statement`,
    );
  },
  placeholderStmt: () => {
    throw new UnsupportedFeatureError(
      'glsl-es300: un-swapped placeholder Stmt — composer must run first',
    );
  },
  emitConst: (c) =>
    glslEs300Backend.constDecl(
      c.name,
      c.type,
      c.valueExpr ? emitExprNeutral(c.valueExpr, glslEs300Backend) : glslLit(c.wgslValue, c.type),
    ),
  emitStruct: (s) => {
    const fields = s.fields.map((f) => `  ${glslType(f.type)} ${f.name};`).join('\n');
    return `struct ${s.name} {\n${fields}\n};`;
  },
  emitModuleVar: (v) => glslModuleVar(v),
  emitBinding: (b) => {
    if (b.type.kind === 'texture' || b.type.kind === 'sampler')
      return `uniform ${qualified(b)}${glslType(b.type)} ${b.name};`;
    if (b.space === 'storage')
      throw new UnsupportedFeatureError(
        'glsl-es300: storage buffer (SSBO) — not supported yet by the GLSL backend (Rule 10.5); fail-closed',
      );
    throw new UnsupportedFeatureError(
      `glsl-es300: uniform struct binding '${b.name}' — std140 UBO is assembled by emitGlslModule (needs the struct map)`,
    );
  },
  // Why: ES 3.00 takes any l-value as an `inout` argument, an array element included (measured on ANGLE), and has no pointer.
  paramDecl: (p) => `${p.mode === 'inout' ? 'inout ' : ''}${glslType(p.type)} ${p.name}`,
  emitFunc: (f, parens) => {
    if (isEntry(f))
      throw new UnsupportedFeatureError(
        `glsl-es300: entry func '${f.name}' must lower via emitGlslModule's entry path`,
      );
    if (f.attrs?.length)
      throw new UnsupportedFeatureError(
        `glsl-es300: non-entry func '${f.name}' carries stage attrs (${f.attrs.join(' ')})`,
      );
    const params = f.params.map((p) => glslEs300Backend.paramDecl!(p)).join(', ');
    return `${glslType(f.ret)} ${f.name}(${params}) {\n${emitBody(f.body, 1, glslEs300Backend, parens)}\n}`;
  },
  optimize: (m) => fixpoint(m),
  modulePreamble: (m) => {
    const dirs = requiredCaps(m)
      .map((c) => GLSL_CAP_PROFILE[c]?.directive)
      .filter((d): d is string => d !== undefined);
    if (dirs.length === 0) return '';
    return [...new Set(dirs)]
      .sort()
      .map((d) => `#extension ${d} : require`)
      .join('\n');
  },
};

function glslInterpolation(interpolate: string | undefined, isInt: boolean): string {
  if (isInt) return 'flat ';
  if (interpolate === undefined) return '';
  const [type, sampling] = interpolate.split(/\s*,\s*/);
  if (type === 'linear') {
    throw new UnsupportedFeatureError(
      'glsl-es300: @interpolate("linear") is not supported yet by the GLSL backend (Rule 10.3) — GLSL ES 3.00 has smooth, ' +
        'flat and centroid, and linear (desktop `noperspective`) is none of them. Use ' +
        '"perspective", or keep the shader WGSL-only.',
    );
  }
  if (sampling === 'sample') {
    throw new UnsupportedFeatureError(
      'glsl-es300: @interpolate(..., "sample") is not supported yet by the GLSL backend (Rule 10.3). ' +
        'GLSL ES 3.00 has no per-sample interpolation; it is in ES 3.2. Use "center" or "centroid".',
    );
  }
  const head = type === 'flat' ? 'flat ' : 'smooth ';
  return sampling === 'centroid' ? `${head}centroid ` : head;
}

function emitGlslUbo(
  b: BindingDecl,
  struct: StructDecl,
  structs: ReadonlyMap<string, StructDecl>,
): string {
  wgslLayout(struct, 'std140', structs);
  const fields = struct.fields.map((f) => `  ${glslType(f.type)} ${f.name};`).join('\n');
  return `layout(std140) uniform ${struct.name} {\n${fields}\n} ${b.name};`;
}

function scatterTargets(f: FuncDecl, structs: ReadonlyMap<string, StructDecl>): Set<string> {
  const out = new Set<string>();
  if (f.ret.kind === 'struct') {
    for (const sf of structByName(structs, f.ret.name).fields) {
      const { builtin, location } = ioAttrOf(sf);
      if (builtin) out.add(builtinOut(builtin));
      else if (location !== undefined) out.add(sf.name);
    }
  } else if (f.ret.kind !== 'void') {
    const { builtin } = retIoAttrOf(f);
    out.add(builtin ? builtinOut(builtin) : '_ret');
  }
  return out;
}

function bareParamSource(p: FuncDecl['params'][number], inName: (n: string) => string): string {
  const bi = ioAttrOf(p).builtin;
  return bi ? builtinInRead(bi, p.type) : inName(p.name);
}

function structFieldSources(
  p: FuncDecl['params'][number],
  structs: ReadonlyMap<string, StructDecl>,
  inName: (n: string) => string,
): Map<string, string> {
  const out = new Map<string, string>();
  if (p.type.kind !== 'struct') return out;
  for (const sf of structByName(structs, p.type.name).fields) {
    const { builtin } = ioAttrOf(sf);
    out.set(sf.name, builtin ? builtinInRead(builtin, sf.type) : inName(sf.name));
  }
  return out;
}

function onlyFieldReads(shape: { prelude: readonly Stmt[]; ret?: Expr }, name: string): boolean {
  const mutated = new Set<string>();
  collectMutatedRoots(shape.prelude, mutated);
  if (mutated.has(name)) return false;
  let refs = 0;
  let asBase = 0;
  const count = (e: Expr): Expr => {
    if ((e.op === 'param' || e.op === 'varref') && e.name === name) refs++;
    if (
      e.op === 'member' &&
      (e.base.op === 'param' || e.base.op === 'varref') &&
      e.base.name === name
    )
      asBase++;
    return e;
  };
  for (const st of shape.prelude) mapStmt(st, count);
  if (shape.ret !== undefined) mapExpr(shape.ret, count);
  return refs > 0 && refs === asBase;
}

function substituteFields(
  shape: { prelude: readonly Stmt[]; ret?: Expr },
  inlined: ReadonlyMap<string, ReadonlyMap<string, string>>,
): { prelude: readonly Stmt[]; ret?: Expr } {
  if (inlined.size === 0) return shape;
  const rx = (e: Expr): Expr => {
    if (e.op !== 'member') return e;
    const base = e.base;
    if (base.op !== 'param' && base.op !== 'varref') return e;
    const src = inlined.get(base.name)?.get(e.field);
    return src === undefined ? e : { op: 'varref', name: src, type: e.type };
  };
  return {
    prelude: shape.prelude.map((st) => mapStmt(st, rx)),
    ...(shape.ret !== undefined ? { ret: mapExpr(shape.ret, rx) } : {}),
  };
}

function directCtorArgs(
  ret: Expr | undefined,
  retName: string,
  fields: readonly StructDecl['fields'][number][],
  outNames: ReadonlySet<string>,
): readonly Expr[] | undefined {
  if (ret?.op !== 'construct') return undefined;
  if (ret.type.kind !== 'struct' || ret.type.name !== retName) return undefined;
  if (ret.args.length !== fields.length) return undefined;
  let touchesTarget = false;
  for (const a of ret.args)
    mapExpr(a, (e) => {
      if ((e.op === 'param' || e.op === 'varref') && outNames.has(e.name)) touchesTarget = true;
      return e;
    });
  return touchesTarget ? undefined : ret.args;
}

function renameParams(
  shape: { prelude: readonly Stmt[]; ret?: Expr },
  renames: ReadonlyMap<string, string>,
): { prelude: readonly Stmt[]; ret?: Expr } {
  const active = [...renames].filter(([from, to]) => from !== to);
  if (active.length === 0) return shape;
  const map = new Map(active);
  const rx = (e: Expr): Expr =>
    (e.op === 'param' || e.op === 'varref') && map.has(e.name)
      ? { ...e, name: map.get(e.name)! }
      : e;
  return {
    prelude: shape.prelude.map((st) => mapStmt(st, rx)),
    ...(shape.ret !== undefined ? { ret: mapExpr(shape.ret, rx) } : {}),
  };
}

function topLevelLocals(body: readonly Stmt[]): string[] {
  const out: string[] = [];
  for (const s of body) if (s.s === 'let' || s.s === 'var') out.push(s.name);
  return out;
}

function freshLocal(base: string, taken: readonly string[]): string {
  if (!taken.includes(base)) return base;
  for (let i = 0; ; i++) if (!taken.includes(`${base}${i}`)) return `${base}${i}`;
}

function emitGlslEntry(
  f: FuncDecl,
  structs: ReadonlyMap<string, StructDecl>,
  parens?: ParenMode,
  globals: ReadonlySet<string> = new Set(),
): string {
  const stage: 'vertex' | 'fragment' = stageOf(f) === 'fragment' ? 'fragment' : 'vertex';
  const lines: string[] = [];

  const inName = (n: string) => (stage === 'vertex' ? `a_${n}` : n);

  const inNames = new Set<string>();
  for (const p of f.params) {
    const fields =
      p.type.kind === 'struct'
        ? structByName(structs, p.type.name).fields.map((sf) => ({
            name: sf.name,
            type: sf.type,
            ...ioAttrOf(sf),
          }))
        : [{ name: p.name, type: p.type, ...ioAttrOf(p) }];
    for (const s of fields) {
      if (s.builtin) continue;
      if (s.location === undefined)
        throw new UnsupportedFeatureError(
          `glsl-es300: entry '${f.name}' input '${s.name}' has neither @location nor @builtin`,
        );
      const qual = stage === 'vertex' ? `layout(location = ${s.location}) ` : '';
      const flat = stage === 'fragment' ? glslInterpolation(s.interpolate, isIntType(s.type)) : '';
      lines.push(`${qual}${flat}in ${glslType(s.type)} ${inName(s.name)};`);
      inNames.add(inName(s.name));
    }
  }
  if (stage === 'vertex') {
    const io = f.ret.kind === 'struct' ? structs.get(f.ret.name)?.fields : undefined;
    const steady =
      io?.some((x) => x.builtin === 'position' && /@invariant\b/.test(x.attr ?? '')) ??
      /@invariant\b/.test(f.retAttr ?? '');
    if (steady) lines.push('invariant gl_Position;');
  }
  if (
    f.ret.kind !== 'struct' &&
    f.ret.kind !== 'void' &&
    stage === 'vertex' &&
    retIoAttrOf(f).builtin === undefined
  ) {
    throw new UnsupportedFeatureError(
      `glsl-es300: entry '${f.name}' returns a bare non-struct vertex output — GLSL links varyings by NAME; use an ioStruct so both stages share the field name`,
    );
  }
  const retFields =
    f.ret.kind === 'struct'
      ? structByName(structs, f.ret.name).fields.map((sf) => ({
          name: sf.name,
          type: sf.type,
          ...ioAttrOf(sf),
        }))
      : f.ret.kind === 'void'
        ? []
        : [{ name: '_ret', type: f.ret, ...retIoAttrOf(f) }];
  for (const s of retFields) {
    if (s.builtin) continue;
    if (s.location === undefined)
      throw new UnsupportedFeatureError(
        `glsl-es300: entry '${f.name}' output '${s.name}' has neither @location nor @builtin`,
      );
    const qual = stage === 'fragment' ? `layout(location = ${s.location}) ` : '';
    const flat = stage === 'vertex' ? glslInterpolation(s.interpolate, isIntType(s.type)) : '';
    lines.push(`${qual}${flat}out ${glslType(s.type)} ${s.name};`);
  }

  const outNames = scatterTargets(f, structs);
  const shape = singleExitBody(f.body);
  const usable =
    shape !== undefined &&
    (shape.ret !== undefined) === (f.ret.kind !== 'void') &&
    !topLevelLocals(f.body).some((n) => outNames.has(n));
  const taken = new Set([...outNames, ...inNames, ...topLevelLocals(f.body)]);
  const unavailable = [...taken, ...globals];

  const bodyLocals = new Set<string>();
  collectLocals(f.body, bodyLocals);
  const inlinedFields = new Map<string, ReadonlyMap<string, string>>();
  if (usable && shape !== undefined)
    for (const prm of f.params) {
      if (prm.type.kind !== 'struct') continue;
      const src = structFieldSources(prm, structs, inName);
      if ([...src.values()].some((t) => bodyLocals.has(t))) continue;
      if (!onlyFieldReads(shape, prm.name)) continue;
      inlinedFields.set(prm.name, src);
    }

  const gatherLocal = new Map<string, string>();
  if (usable)
    for (const prm of f.params) {
      if (inlinedFields.has(prm.name)) continue;
      if (prm.type.kind !== 'struct' && bareParamSource(prm, inName) === prm.name) continue;
      const local = taken.has(prm.name) ? freshLocal(`${prm.name}_in`, unavailable) : prm.name;
      taken.add(local);
      unavailable.push(local);
      gatherLocal.set(prm.name, local);
    }
  const direct = usable
    ? substituteFields(renameParams(shape, gatherLocal), inlinedFields)
    : undefined;

  const impl = freshLocal(`${f.name.replace(/_+$/u, '')}_impl`, [
    ...unavailable,
    ...f.params.map((p) => p.name),
    ...bodyLocals,
  ]);
  if (direct === undefined) {
    const params = f.params.map((p) => `${glslType(p.type)} ${p.name}`).join(', ');
    const retTy = f.ret.kind === 'void' ? 'void' : glslType(f.ret);
    lines.push('');
    lines.push(
      `${retTy} ${impl}(${params}) {\n${emitBody(f.body, 1, glslEs300Backend, parens)}\n}`,
    );
  }

  const body: string[] = [];
  const args: string[] = [];
  for (const p of f.params) {
    const local = gatherLocal.get(p.name) ?? p.name;
    if (inlinedFields.has(p.name)) continue;
    if (p.type.kind === 'struct') {
      const s = structByName(structs, p.type.name);
      body.push(`  ${glslType(p.type)} ${local};`);
      for (const sf of s.fields) {
        const { builtin } = ioAttrOf(sf);
        body.push(
          `  ${local}.${sf.name} = ${builtin ? builtinInRead(builtin, sf.type) : inName(sf.name)};`,
        );
      }
      args.push(local);
    } else {
      const src = bareParamSource(p, inName);
      args.push(src);
      if (direct !== undefined && src !== p.name)
        body.push(`  ${glslType(p.type)} ${local} = ${src};`);
    }
  }
  if (direct !== undefined && direct.prelude.length)
    body.push(emitBody(direct.prelude, 1, glslEs300Backend, parens));

  const value =
    direct === undefined
      ? `${impl}(${args.join(', ')})`
      : direct.ret !== undefined
        ? emitExprNeutral(direct.ret, glslEs300Backend, parens)
        : undefined;
  if (f.ret.kind === 'struct') {
    const s = structByName(structs, f.ret.name);
    const ctor = directCtorArgs(direct?.ret, f.ret.name, s.fields, outNames);
    if (ctor !== undefined) {
      s.fields.forEach((sf, i) => {
        const { builtin, location } = ioAttrOf(sf);
        const arg = emitExprNeutral(ctor[i]!, glslEs300Backend, parens);
        if (builtin) body.push(`  ${builtinOut(builtin)} = ${arg};`);
        else if (location !== undefined) body.push(`  ${sf.name} = ${arg};`);
      });
      lines.push('');
      lines.push(`void main() {\n${body.join('\n')}\n}`);
      return lines.join('\n');
    }
    const exit = direct?.ret;
    const alias = exit?.op === 'varref' && !outNames.has(exit.name) ? exit.name : undefined;
    const tmp = alias ?? (direct === undefined ? '_out' : freshLocal('_out', unavailable));
    if (alias === undefined) body.push(`  ${glslType(f.ret)} ${tmp} = ${value};`);
    for (const sf of s.fields) {
      const { builtin, location } = ioAttrOf(sf);
      if (builtin) body.push(`  ${builtinOut(builtin)} = ${tmp}.${sf.name};`);
      else if (location !== undefined) body.push(`  ${sf.name} = ${tmp}.${sf.name};`);
    }
  } else if (f.ret.kind === 'void') {
    if (value !== undefined) body.push(`  ${value};`);
  } else {
    const { builtin } = retIoAttrOf(f);
    body.push(builtin ? `  ${builtinOut(builtin)} = ${value};` : `  _ret = ${value};`);
  }
  lines.push('');
  lines.push(`void main() {\n${body.join('\n')}\n}`);

  return lines.join('\n');
}

type StructField =
  | { lane: number; kind: 'scalar'; elem: 'f32' | 'u32' | 'i32' }
  | { lane: number; kind: 'vec'; n: number };
interface StructStorage {
  stride: number;
  fields: Map<string, StructField>;
  integer: boolean;
}

const SUPPORTED_STORAGE_SHAPES =
  'supported: array<f32>, array<u32>, array<i32>, array<vecN<f32>>, array<vecN<u32>>, array<vecN<i32>>, array<Struct of f32 / u32 / i32 / vecN<f32> fields>';

function lowerHostLooseBlocks(m: ModuleDecl): ModuleDecl {
  const loose = m.bindings.filter(
    (b) => b.type.kind === 'struct' && b.owner === 'host' && b.glsl === 'loose',
  );
  if (loose.length === 0) return m;

  const structsMap = new Map(m.structs.map((s) => [s.name, s]));
  const flat = new Map<string, Map<string, ShaderType>>();
  const flatBindings: BindingDecl[] = [];
  const claimed = new Map<string, string>();

  for (const b of loose) {
    const decl = structsMap.get((b.type as { name: string }).name);
    if (!decl)
      throw new UnsupportedFeatureError(
        `glsl-es300: hostBlock '${b.name}' declares struct '${(b.type as { name: string }).name}', which the module does not carry — pass it in \`structs\``,
      );
    const fields = new Map<string, ShaderType>();
    for (const f of decl.fields) {
      const prior = claimed.get(f.name);
      if (prior !== undefined)
        throw new UnsupportedFeatureError(
          `glsl-es300: loose hostBlock member '${f.name}' is declared by both '${prior}' and '${b.name}' — flattened members share the default block, so their names must be unique`,
        );
      claimed.set(f.name, b.name);
      fields.set(f.name, f.type);
      flatBindings.push({
        group: b.group,
        binding: b.binding,
        name: f.name,
        space: 'uniform',
        type: f.type,
        owner: 'host',
        ...(b.precision ? { precision: b.precision } : {}),
      });
    }
    flat.set(b.name, fields);
  }

  const looseNames = new Set(loose.map((b) => b.name));
  const rewrite = (e: Expr): Expr =>
    mapExpr(e, (x) => {
      if (x.op !== 'member') return x;
      const base = x.base;
      if (base.op !== 'varref' || !looseNames.has(base.name)) return x;
      const t = flat.get(base.name)!.get(x.field);
      if (t === undefined)
        throw new UnsupportedFeatureError(
          `glsl-es300: loose hostBlock '${base.name}' has no member '${x.field}'`,
        );
      return { op: 'varref', type: t, name: x.field };
    });

  return {
    ...m,
    structs: m.structs.filter(
      (s) => !loose.some((b) => (b.type as { name: string }).name === s.name),
    ),
    bindings: [...m.bindings.filter((b) => !looseNames.has(b.name)), ...flatBindings],
    funcs: m.funcs.map((f) => ({ ...f, body: f.body.map((s) => mapStmt(s, rewrite)) })),
  };
}

function lowerStorageToDataTexture(m: ModuleDecl): ModuleDecl {
  const structsMap = new Map(m.structs.map((s) => [s.name, s]));
  const f32Names = new Set<string>();
  const vecStorage = new Map<string, { n: number; stride: number; elem: 'f32' | 'u32' | 'i32' }>();
  const structStorage = new Map<string, StructStorage>();
  const intStorage = new Map<string, 'u32' | 'i32'>();
  for (const b of m.bindings) {
    if (b.space !== 'storage') continue;
    if (b.access === 'read_write')
      throw new UnsupportedFeatureError(
        `glsl-es300 storage-emul: storage binding '${b.name}' is read_write — the data-texture emulation is read-only (gather); a compute kernel's output lowers via the compute→fragment path instead (declare the kernel { stage: 'compute', portable: true } — X-GIS #1812 — or pass the legacy emitGlslModule({ emulateCompute: true }) opt-in); a storage write here is not supported yet on the WebGL2 tier (Rule 10.5)`,
      );
    if (b.type.kind !== 'array')
      throw new UnsupportedFeatureError(
        `glsl-es300 storage-emul: storage binding '${b.name}' is not an array — ${SUPPORTED_STORAGE_SHAPES}`,
      );
    const elem = b.type.elem;
    if (elem.kind === 'scalar' && elem.scalar === 'f32') {
      f32Names.add(b.name);
      continue;
    }
    // Why: ES 3.00 §2.1.1 lets an implementation flush any denormal to zero, and small integers are denormal f32 bit patterns, so integer lanes do not go through the R32F texture.
    if (elem.kind === 'scalar' && (elem.scalar === 'u32' || elem.scalar === 'i32')) {
      intStorage.set(b.name, elem.scalar);
      continue;
    }
    if (
      elem.kind === 'vec' &&
      (elem.elem === 'f32' || elem.elem === 'u32' || elem.elem === 'i32')
    ) {
      vecStorage.set(b.name, { n: elem.n, stride: elem.n === 2 ? 2 : 4, elem: elem.elem });
      if (elem.elem !== 'f32') intStorage.set(b.name, elem.elem);
      continue;
    }
    if (elem.kind === 'struct') {
      const sd = structsMap.get(elem.name);
      if (!sd)
        throw new UnsupportedFeatureError(
          `glsl-es300 storage-emul: struct '${elem.name}' for binding '${b.name}' not in module`,
        );
      const layout = wgslLayout(sd, 'std430', structsMap);
      const fields = new Map<string, StructField>();
      for (const f of sd.fields) {
        const fl = layout.fields.find((x) => x.name === f.name)!;
        if (fl.offset % 4 !== 0) continue;
        const lane = fl.offset / 4;
        if (
          f.type.kind === 'scalar' &&
          (f.type.scalar === 'f32' || f.type.scalar === 'u32' || f.type.scalar === 'i32')
        ) {
          fields.set(f.name, { lane, kind: 'scalar', elem: f.type.scalar });
        } else if (f.type.kind === 'vec' && f.type.elem === 'f32') {
          fields.set(f.name, { lane, kind: 'vec', n: f.type.n });
        }
      }
      structStorage.set(b.name, {
        stride: layout.size / 4,
        fields,
        integer: structHasIntegerLane(sd),
      });
      continue;
    }
    throw new UnsupportedFeatureError(
      `glsl-es300 storage-emul: storage binding '${b.name}' has an unsupported element type — ${SUPPORTED_STORAGE_SHAPES}`,
    );
  }
  if (
    f32Names.size === 0 &&
    vecStorage.size === 0 &&
    structStorage.size === 0 &&
    intStorage.size === 0
  )
    return m;
  const allNames = new Set<string>([
    ...f32Names,
    ...vecStorage.keys(),
    ...structStorage.keys(),
    ...intStorage.keys(),
  ]);
  // Why: a data texture whose internal format does not match its sampler type (R32F, R32UI, R32I) is incomplete, and every texelFetch returns 0 with no error.
  const dataTexT = (name: string): ShaderType => {
    if (structStorage.get(name)?.integer) return texture2duT;
    const e = intStorage.get(name);
    return e === 'u32' ? texture2duT : e === 'i32' ? texture2diT : texture2dfT;
  };
  const bindings = m.bindings.map((b): BindingDecl =>
    allNames.has(b.name) ? { ...b, space: 'uniform', type: dataTexT(b.name) } : b,
  );
  const u32lit = (value: number): Expr => ({ op: 'lit', type: u32T, value });
  const laneIndex = (idx: Expr): Expr => {
    const i = rE(idx);
    if (i.type.kind === 'scalar' && i.type.scalar === 'u32') return i;
    if (i.op === 'lit' && typeof i.value === 'number') return u32lit(i.value);
    return { op: 'construct', type: u32T, args: [i] };
  };
  const fetch = (name: string, lane: Expr): Expr => ({
    op: 'call',
    type: f32T,
    fn: 'storageFetchF32',
    args: [{ op: 'varref', type: texture2dfT, name }, lane],
  });
  const fetchInt = (name: string, lane: Expr): Expr => {
    const u = intStorage.get(name) === 'u32';
    return {
      op: 'call',
      type: u ? u32T : i32T,
      fn: u ? 'storageFetchU32' : 'storageFetchI32',
      args: [{ op: 'varref', type: u ? texture2duT : texture2diT, name }, lane],
    };
  };
  const rE = (e: Expr): Expr => {
    switch (e.op) {
      case 'member': {
        const b = e.base;
        if (b.op === 'index' && b.base.op === 'varref' && structStorage.has(b.base.name)) {
          const ss = structStorage.get(b.base.name)!;
          const fl = ss.fields.get(e.field);
          if (!fl)
            throw new UnsupportedFeatureError(
              `glsl-es300 storage-emul: field '${e.field}' of storage binding '${b.base.name}' — mat / vec<u32> / nested-struct fields not supported (only scalar + vecN<f32> lanes); ${SUPPORTED_STORAGE_SHAPES}`,
            );
          const baseLane: Expr = {
            op: 'binop',
            type: u32T,
            bop: '+',
            a: { op: 'binop', type: u32T, bop: '*', a: laneIndex(b.idx), b: u32lit(ss.stride) },
            b: u32lit(fl.lane),
          };
          const name = b.base.name;
          const floatLane = (lane: Expr): Expr =>
            ss.integer
              ? {
                  op: 'call',
                  type: f32T,
                  fn: 'bitcastF32',
                  args: [
                    {
                      op: 'call',
                      type: u32T,
                      fn: 'storageFetchU32',
                      args: [{ op: 'varref', type: texture2duT, name }, lane],
                    },
                  ],
                }
              : fetch(name, lane);
          if (fl.kind === 'scalar') {
            if (fl.elem === 'f32') return floatLane(baseLane);
            const u: Expr = {
              op: 'call',
              type: u32T,
              fn: 'storageFetchU32',
              args: [{ op: 'varref', type: texture2duT, name }, baseLane],
            };
            return fl.elem === 'u32' ? u : { op: 'construct', type: i32T, args: [u] };
          }
          const comps: Expr[] = [];
          for (let k = 0; k < fl.n; k++) {
            const lane: Expr =
              k === 0 ? baseLane : { op: 'binop', type: u32T, bop: '+', a: baseLane, b: u32lit(k) };
            comps.push(floatLane(lane));
          }
          return { op: 'construct', type: e.type, args: comps };
        }
        break;
      }
      case 'index':
        if (e.base.op === 'varref' && f32Names.has(e.base.name))
          return fetch(e.base.name, rE(e.idx));
        if (e.base.op === 'varref' && intStorage.has(e.base.name) && !vecStorage.has(e.base.name))
          return fetchInt(e.base.name, rE(e.idx));
        if (e.base.op === 'varref' && vecStorage.has(e.base.name)) {
          const vs = vecStorage.get(e.base.name)!;
          const baseLane: Expr = {
            op: 'binop',
            type: u32T,
            bop: '*',
            a: laneIndex(e.idx),
            b: u32lit(vs.stride),
          };
          const comps: Expr[] = [];
          for (let k = 0; k < vs.n; k++) {
            const lane: Expr =
              k === 0 ? baseLane : { op: 'binop', type: u32T, bop: '+', a: baseLane, b: u32lit(k) };
            comps.push(vs.elem === 'f32' ? fetch(e.base.name, lane) : fetchInt(e.base.name, lane));
          }
          return { op: 'construct', type: e.type, args: comps };
        }
        if (e.base.op === 'varref' && structStorage.has(e.base.name))
          throw new UnsupportedFeatureError(
            `glsl-es300 storage-emul: storage struct element '${e.base.name}[i]' used without a .field access — a whole-struct element read has no lane; read one field at a time (e.g. ${e.base.name}[i].someField)`,
          );
        break;
      default:
        break;
    }
    return mapChildren(e, rE);
  };
  const rS = (s: Stmt): Stmt => mapStmtExpr(s, rE);
  return { ...m, bindings, funcs: m.funcs.map((f) => ({ ...f, body: f.body.map(rS) })) };
}

/** Rewrite a gather-only `@compute` module into a `@fragment` one that WebGL2 runs as a
 *  fullscreen draw into an `R32UI` target, one texel per invocation.
 *
 *  The rewrite:
 *  - turns the `@compute` entry into a `@fragment` entry and drops its workgroup size;
 *  - removes the `@builtin(global_invocation_id)` parameter and adds a `@builtin(position)`
 *    one, so `gid.x` becomes `u32(floor(position.x)) + u32(floor(position.y)) * width`,
 *    where `width` is the `.y` component of the module's first `uniform` binding;
 *  - turns the single `out[gid.x] = e` write to the `read_write` storage binding into
 *    `return e`, typed `u32` at `@location(0)`, and removes that binding;
 *  - turns an expression-less `return;` (the bounds guard) into `discard;`.
 *
 *  Read-only storage bindings are left in place; a full emit goes on to rewrite them as
 *  data textures, so a module this function returns is not yet ready to emit on its own.
 *
 *  @internal Exported, but not part of the supported surface. This pass runs inside
 *  {@link emitGlslModule}, {@link emitGlslStages} and {@link emitGlslFragment} whenever the
 *  compute entry is declared `portable: true` (or under the deprecated
 *  {@link GlslEmitOptions.emulateCompute} option); use that path.
 *
 *  @param m - a module with one `@compute` entry.
 *  @returns the rewritten module, with a `@fragment` entry and no `read_write` binding.
 *  @throws {@link UnsupportedFeatureError} (`SD0030`) when the module has no `@compute`
 *    entry, no `global_invocation_id` parameter, no `read_write` storage binding or no
 *    `uniform` binding, and when the kernel is not gather-only: a write at an index other
 *    than `gid.x`, more than one write to the output, or a use of `global_invocation_id`
 *    other than `.x`.
 *  @throws {@link TypeShadeError} `SD0111` instead of the above when the entry is declared
 *    `portable`: the portable-kernel check then reports every violation with its remedy at
 *    once, the same report both backends give. */
export function lowerComputeToFragment(m: ModuleDecl): ModuleDecl {
  const entry = m.funcs.find(
    (f) => f.stage === 'compute' || f.attrs?.some((a) => a.startsWith('@compute')),
  );
  if (!entry)
    throw new UnsupportedFeatureError('glsl-es300 compute-emul: no @compute entry in module');
  if (isPortableComputeEntry(entry)) {
    const tier = analyzePortableKernel(m, entry);
    if (!tier.ok) throw dslError('SD0111', tier.violations.join('; '));
  }
  const gid = entry.params.find((p) => ioAttrOf(p).builtin === 'global_invocation_id');
  if (!gid)
    throw new UnsupportedFeatureError(
      'glsl-es300 compute-emul: @compute entry has no @builtin(global_invocation_id) param',
    );
  const outBinding = m.bindings.find((b) => b.space === 'storage' && b.access === 'read_write');
  if (!outBinding)
    throw new UnsupportedFeatureError(
      'glsl-es300 compute-emul: no read_write storage output binding to map to the fragment colour output',
    );
  const uCount = m.bindings.find((b) => b.space === 'uniform');
  if (!uCount)
    throw new UnsupportedFeatureError(
      'glsl-es300 compute-emul: no uniform binding (u_count) to source the output-row width from',
    );

  const isGidX = (e: Expr): boolean =>
    e.op === 'member' && e.field === 'x' && e.base.op === 'param' && e.base.name === gid.name;

  const fragPos: Expr = { op: 'param', type: vec4fT, name: 'typeshade_frag_pos' };
  const u32floor = (f: 'x' | 'y'): Expr => ({
    op: 'call',
    type: u32T,
    fn: 'u32',
    args: [
      {
        op: 'call',
        type: f32T,
        fn: 'floor',
        args: [{ op: 'member', type: f32T, base: fragPos, field: f }],
      },
    ],
  });
  const width: Expr = {
    op: 'member',
    type: u32T,
    base: { op: 'varref', type: uCount.type, name: uCount.name },
    field: 'y',
  };
  const fidExpr: Expr = {
    op: 'binop',
    type: u32T,
    bop: '+',
    a: u32floor('x'),
    b: { op: 'binop', type: u32T, bop: '*', a: u32floor('y'), b: width },
  };

  const rE = (e: Expr): Expr => {
    if (isGidX(e)) return fidExpr;
    if (e.op === 'param' && e.name === gid.name)
      throw new UnsupportedFeatureError(
        `glsl-es300 compute-emul: global_invocation_id used other than '.x' — only a 1-D linear invocation index is supported`,
      );
    return mapChildren(e, rE);
  };

  let writes = 0;
  const rS = (s: Stmt): Stmt => {
    if (
      s.s === 'assign' &&
      s.target.op === 'index' &&
      s.target.base.op === 'varref' &&
      s.target.base.name === outBinding.name
    ) {
      writes++;
      if (!isGidX(s.target.idx))
        throw new UnsupportedFeatureError(
          `glsl-es300 compute-emul: output write '${outBinding.name}[…]' is not at the invocation index (scatter / non-gather kernel unsupported)`,
        );
      return { s: 'return', expr: rE(s.expr) };
    }
    if (s.s === 'return' && s.expr === undefined) return { s: 'discard' };
    return mapStmtExpr(s, rE, rS);
  };

  const newBody = entry.body.map(rS);
  if (writes !== 1)
    throw new UnsupportedFeatureError(
      `glsl-es300 compute-emul: expected exactly ONE output write to '${outBinding.name}', found ${writes} (only a gather-only single-output kernel maps to fragment-GPGPU)`,
    );

  const rewritten: FuncDecl = {
    ...entry,
    attrs: ['@fragment'],
    stage: 'fragment',
    workgroupSize: undefined,
    workgroupShape: undefined,
    portable: undefined,
    params: [
      { name: 'typeshade_frag_pos', type: vec4fT, builtin: 'position' },
      ...entry.params.filter((p) => p !== gid),
    ],
    ret: u32T,
    retAttr: '@location(0)',
    body: newBody,
  };
  return {
    ...m,
    bindings: m.bindings.filter((b) => b !== outBinding),
    funcs: m.funcs.map((f) => (f === entry ? rewritten : f)),
  };
}

function stageScope(
  m: ModuleDecl,
  entries: readonly FuncDecl[],
): { fns: Set<string>; bindings: Set<string>; structs: Set<string> } | null {
  if (entries.length === 0) return null;
  if (m.funcs.some((f) => bodyHasRaw(f.body))) return null;

  const { fns, bindings, refs } = reachFrom(m, entries);

  const structs = new Set(refs.structs);
  for (const b of m.bindings) if (bindings.has(b.name)) typeStructNames(b.type, structs);
  for (const c of m.consts) typeStructNames(c.type, structs);
  for (const v of m.vars ?? []) typeStructNames(v.type, structs);
  const structByNameMap = new Map(m.structs.map((s) => [s.name, s]));
  const work = [...structs];
  while (work.length > 0) {
    const s = structByNameMap.get(work.pop()!);
    if (!s) continue;
    const fieldStructs = new Set<string>();
    for (const f of s.fields) typeStructNames(f.type, fieldStructs);
    for (const n of fieldStructs)
      if (!structs.has(n)) {
        structs.add(n);
        work.push(n);
      }
  }

  return { fns, bindings, structs };
}

/** The options accepted by {@link emitGlslModule}, {@link emitGlslStages} and
 *  {@link emitGlslFragment}: the shared {@link EmitOptions} plus three that exist only for
 *  GLSL ES 3.00. WebGL2 has no compute stage (`emulateCompute`) or pipeline-time
 *  specialization constants (`overrideValues`). Fragment shaders have no default float
 *  precision (`floatPrecision`). All three are decided when the source is
 *  emitted, never probed from the device, so emitted source can be cached under a key
 *  derived from the options. Omitting them all leaves the emitted bytes unchanged. */
export interface GlslEmitOptions extends EmitOptions {
  /** Lower a gather-only `@compute` kernel to a fragment pass, as
   *  {@link lowerComputeToFragment} describes. The host then runs the kernel as a fullscreen
   *  draw into an `R32UI` target instead of a compute dispatch, which is why this is opt-in
   *  where the storage lowering is automatic: it changes what the host has to do. Implies
   *  the data-texture lowering for the read-only storage bindings that remain.
   *
   *  @deprecated Declare the kernel `fn(…, { stage: 'compute', portable: true })` instead.
   *  The same lowering then runs with no emit option, and the declaration lets both backends
   *  check the kernel's gather-only shape (`SD0111`) at every emit, at the place where the
   *  kernel is written. This option remains as the equivalent for an undeclared kernel, on
   *  the same code path with the same output. */
  emulateCompute?: boolean;
  /** Pin `override` values for this emit. GLSL ES 3.00 has no pipeline-time specialization
   *  constants, so each specialization is its own emit: every override named here becomes a
   *  hard `#define NAME <value>` after the `#version` and precision lines, spelled as a GLSL
   *  literal (a `u` suffix for `u32`, a `.0` for `f32`). An override not named here keeps
   *  its `#ifndef` default. {@link reflect} lists the module's overrides under `overrides`;
   *  the WGSL equivalent is `createRenderPipeline({ constants })`. */
  overrideValues?: Readonly<Record<string, number | boolean>>;
  /** The default float precision qualifier for the emitted stage, the
   *  `precision <p> float;` line. `'highp'` is the default and leaves the emitted bytes
   *  unchanged. It applies to floating-point declarations without an explicit precision
   *  qualifier; explicit qualifiers and the expression precision rules still apply.
   *
   *  GLSL ES 3.00 predeclares highp float precision in vertex shaders. Fragment shaders
   *  have no default float precision. This option sets an explicit default in either stage.
   *  It is decided at emit time, never probed from the device, so a cache of emitted source
   *  must include it in its key.
   *
   *  It spells the float line and nothing else. `precision highp int;` and the
   *  `precision highp <sampler type>;` lines stay highp. Index math and integer bit patterns
   *  in the storage-to-data-texture lowering need the full integer range.
   *
   *  Mediump specifies minimum range and precision requirements, not an IEEE 754 binary16
   *  format. An implementation may use higher precision, including f32. Unqualified
   *  positions, coordinates and intermediate variables can be affected; a bounded final
   *  colour alone does not establish that the calculations meet their error budget.
   *  Keep highp for calculations that require its range or precision, including the f32
   *  components of the emulation behind {@link f64T}.
   *
   *  Measure numeric errors and performance on the target implementations. Reduced precision
   *  can improve performance or power use on some devices; this option guarantees neither.
   *  Numeric differences are not restricted to mobile hardware. */
  floatPrecision?: 'highp' | 'mediump';
}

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

function assertTextureSamplerPairs(
  m: ModuleDecl,
  functions: readonly FuncDecl[],
  writtenNames: ReadonlyMap<string, string>,
): void {
  const byName = new Map(m.funcs.map((f) => [f.name, f]));
  const pairs = texturePairs(
    new Set(functions.map((f) => f.name)),
    byName,
    new Set(byName.keys()),
    new Set(m.bindings.map((b) => b.name)),
    true,
  );
  const written = (name: string): string => writtenNames.get(name) ?? name;
  for (const [texture, samplers] of pairs) {
    if (samplers.size < 2) continue;
    throw new UnsupportedFeatureError(
      `glsl-es300: it samples "${written(texture)}" with ${[...samplers].map((n) => `"${written(n)}"`).join(' and ')}, and a texture with more than one sampler is not supported yet on the WebGL2 tier. Declare the texture twice, one binding per sampler.`,
    );
  }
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

function assembleGlsl(
  extHeader: string,
  lowered: ModuleDecl,
  writtenBindings: ReadonlyMap<string, string>,
  stage: 'vertex' | 'fragment' | undefined,
  opts?: GlslEmitOptions,
  keepEntry?: string,
  omitEntries?: boolean,
): GlslAssembly {
  return withDeclaredFns(lowered, () =>
    assembleGlslParts(extHeader, lowered, writtenBindings, stage, opts, keepEntry, omitEntries),
  );
}

function assembleGlslParts(
  extHeader: string,
  lowered: ModuleDecl,
  writtenBindings: ReadonlyMap<string, string>,
  stage: 'vertex' | 'fragment' | undefined,
  opts?: GlslEmitOptions,
  keepEntry?: string,
  omitEntries?: boolean,
): GlslAssembly {
  const structs = new Map(lowered.structs.map((s) => [s.name, s]));
  localLegalizationState.zeroStructs = structs;
  localLegalizationState.writtenFirst = writtenFirst(lowered.funcs);

  const entries = lowered.funcs.filter(
    (f) =>
      isEntry(f) &&
      (stage === undefined || stageOf(f) === stage) &&
      (keepEntry === undefined || f.name === keepEntry),
  );
  if (stage !== undefined && omitEntries !== true && entries.length > 1) {
    throw new UnsupportedFeatureError(
      `glsl-es300: the ${stage} stage has ${String(entries.length)} entries ` +
        `(${entries.map((f) => f.name).join(', ')}) and a GLSL ES 3.00 shader has one main(); ` +
        `name the one to emit with emitGlslStages's ${stage}Entry option`,
    );
  }
  const scope = stage === undefined ? null : stageScope(lowered, entries);
  const helpers = lowered.funcs.filter(
    (f) => !isEntry(f) && (scope === null || scope.fns.has(f.name)),
  );

  const pairRoots =
    stage === undefined || !lowered.funcs.some(isEntry) ? [...helpers, ...entries] : entries;
  assertTextureSamplerPairs(lowered, pairRoots, writtenBindings);

  const bindingStructNames = new Set<string>();
  for (const b of lowered.bindings)
    if (b.type.kind === 'struct') bindingStructNames.add(b.type.name);

  const samplerPrecisions = [
    ...new Set(
      lowered.bindings
        .filter((b) => scope === null || scope.bindings.has(b.name))
        .flatMap((b) =>
          b.type.kind === 'texture' && b.type.dim !== '2d-ms'
            ? [glslType(b.type)]
            : b.type.kind === 'depth-texture'
              ? [glslDepthSampler(b.type)]
              : [],
        ),
    ),
  ]
    .filter((s) => s !== 'sampler2D' && s !== 'samplerCube')
    .sort();
  const preamble: string[] = [
    '#version 300 es',
    ...(extHeader ? [extHeader] : []),
    `precision ${opts?.floatPrecision ?? 'highp'} float;`,
    'precision highp int;',
    ...samplerPrecisions.map((s) => `precision highp ${s};`),
  ];
  const parts: string[] = [];

  // Why: the GLSL preprocessor's `#if` evaluates integer constant expressions only, so an override is a `#define` that a runtime `if` reads and the compiler folds.
  if (lowered.overrides?.length)
    parts.push(
      lowered.overrides
        .map((o) => {
          const pinned = opts?.overrideValues?.[o.name];
          return pinned !== undefined
            ? `#define ${o.name} ${glslEs300Backend.literal(pinned, o.type)}`
            : `#ifndef ${o.name}\n#define ${o.name} ${glslEs300Backend.literal(o.default, o.type)}\n#endif`;
        })
        .join('\n'),
    );

  const structSlot = parts.length;
  parts.push('');

  if (lowered.consts.length)
    parts.push(lowered.consts.map((c) => glslEs300Backend.emitConst(c)).join('\n'));
  if (lowered.vars?.length)
    parts.push(lowered.vars.map((v) => glslModuleVar(v, structs)).join('\n'));

  const structCandidates = lowered.structs.filter(
    (s) => !bindingStructNames.has(s.name) && (scope === null || scope.structs.has(s.name)),
  );

  const bindingLines: string[] = [];
  for (const b of lowered.bindings) {
    if (scope !== null && !scope.bindings.has(b.name)) continue;
    if (b.type.kind === 'texture')
      bindingLines.push(`uniform ${qualified(b)}${glslType(b.type)} ${b.name};`);
    // A depth texture is the shadow sampler its comparison sampler fuses into (item 11).
    else if (b.type.kind === 'depth-texture')
      bindingLines.push(`uniform ${qualified(b)}${glslDepthSampler(b.type)} ${b.name};`);
    // A standalone WGSL sampler binding is FUSED into the texture's combined
    // sampler2D (textureSample(tex,samp,uv) → texture(tex,uv)), so it emits no
    // separate GLSL uniform. The host reflection maps the texture binding to a
    // texture unit and drops the sampler binding to match. A comparison sampler
    // fuses the same way, into the shadow form.
    else if (b.type.kind === 'sampler' || b.type.kind === 'sampler-comparison') {
      /* fused into the texture's sampler2D / sampler2DShadow — skip */
    } else if (b.space === 'storage')
      throw new UnsupportedFeatureError(
        'glsl-es300: storage buffer (SSBO) — not supported yet by the GLSL backend (Rule 10.5); fail-closed',
      );
    else if (b.type.kind === 'struct')
      bindingLines.push(emitGlslUbo(b, structByName(structs, b.type.name), structs));
    // A LOOSE default-block uniform (set via glUniform*), rather than a std140 block.
    // Two ways in, and they are the same lowering reached for different reasons:
    //
    //   • `owner: 'host'` (X-GIS #1710) — a HOST-OWNED uniform, which is what a GLSL host
    //     prelude actually provides. Declared per-value by `hostUniform`, so the choice
    //     is a property of the DECLARATION rather than of the whole emit. Before this,
    //     the only way to reach this spelling was to emit the block and cut it back open
    //     with string surgery — bypassing reflect(), and breaking outright under
    //     `minify()`, which collapses the whitespace such a parse depends on.
    //   • `emulateCompute` — the compute-GPGPU path's bare `u_count: uvec4`, unchanged.
    //
    // `precision` is emitted only when the declaration asked for one: a fragment composed
    // into a host program does not get our precision preamble, so the qualifier has to be
    // able to ride on the declaration itself (X-GIS #1711).
    else if (
      b.space === 'uniform' &&
      // eslint-disable-next-line @typescript-eslint/no-deprecated -- see lowerForGlsl: the deprecated flag's own implementation.
      (b.owner === 'host' || opts?.emulateCompute) &&
      (b.type.kind === 'scalar' || b.type.kind === 'vec' || b.type.kind === 'mat')
    )
      bindingLines.push(`uniform ${qualified(b)}${glslType(b.type)} ${b.name};`);
    else
      throw new UnsupportedFeatureError(
        `glsl-es300: uniform binding '${b.name}' must be a struct (a std140 UBO block)`,
      );
  }
  if (bindingLines.length) parts.push(bindingLines.join('\n\n'));

  const helperRefs = emptyRefSet();
  for (const f of [...helpers, ...entries]) collectFnRefs(f, helperRefs);
  const helperDefs = Object.entries(INTRINSIC_HELPERS)
    .filter(([id]) => helperRefs.calls.has(id))
    .map(([, h]) => h.def);
  if (helperDefs.length) parts.push(helperDefs.join('\n\n'));
  const declared = new Set(lowered.funcs.map((f) => f.name));
  const bitCalls: { fn: string; argType: ShaderType }[] = [];
  const seeBitCall = (e: Expr): void => {
    if (e.op !== 'call' || !(e.fn in BIT_HELPER_OF) || declared.has(e.fn)) return;
    if (e.args[0] !== undefined) bitCalls.push({ fn: e.fn, argType: e.args[0].type });
  };
  for (const f of [...helpers, ...entries]) {
    for (const st of f.body) eachStmtExpr(st, (e) => eachExpr(e, seeBitCall));
  }
  const bitDefs = bitHelperDefs(bitCalls);
  if (bitDefs.length) parts.push(bitDefs.join('\n\n'));
  const intUses: IntHelperUse[] = [];
  const seeIntUse = (e: Expr): void => intHelperUses(e, intUses);
  const seeIntStmt = (st: Stmt): void => {
    if (st.s === 'assignOp') {
      const helper = intDivHelper(st.bop, st.expr, st.target.type);
      if (helper !== undefined) intUses.push({ helper, type: st.target.type });
    }
    eachStmtExpr(st, (e) => eachExpr(e, seeIntUse), seeIntStmt);
  };
  for (const f of [...helpers, ...entries]) for (const st of f.body) seeIntStmt(st);
  const intDefs = intHelperDefs(intUses);
  if (intDefs.length) parts.push(intDefs.join('\n\n'));

  const topo = topoSortFuncs(helpers);
  const ordered = topo?.ordered ?? helpers;
  const protos = helpers.filter((f) => topo === null || topo.needsProto.has(f.name));
  if (protos.length) {
    parts.push(
      protos
        .map(
          (f) =>
            `${glslType(f.ret)} ${f.name}(${f.params.map((p) => glslEs300Backend.paramDecl!(p)).join(', ')});`,
        )
        .join('\n'),
    );
  }
  if (ordered.length)
    parts.push(ordered.map((f) => glslEs300Backend.emitFunc(f, opts?.parens)).join('\n\n'));
  if (entries.length && omitEntries !== true) {
    const globals = new Set<string>([
      ...lowered.bindings.map((b) => b.name),
      ...lowered.consts.map((c) => c.name),
      ...(lowered.overrides ?? []).map((o) => o.name),
      ...(lowered.vars ?? []).map((v) => v.name),
      ...lowered.funcs.map((fn) => fn.name),
    ]);
    parts.push(entries.map((f) => emitGlslEntry(f, structs, opts?.parens, globals)).join('\n\n'));
  }

  const spelled = parts.join('\n');
  const wanted = new Set<string>(
    omitEntries === true
      ? structCandidates.map((s) => s.name)
      : structCandidates
          .filter((s) => new RegExp(`\\b${s.name}\\b`).test(spelled))
          .map((s) => s.name),
  );
  const byName = new Map(structCandidates.map((s) => [s.name, s]));
  const work = [...wanted];
  while (work.length > 0) {
    const st = byName.get(work.pop()!);
    if (!st) continue;
    const nested = new Set<string>();
    for (const fld of st.fields) typeStructNames(fld.type, nested);
    for (const n of nested)
      if (!wanted.has(n)) {
        wanted.add(n);
        work.push(n);
      }
  }
  const plainStructs = topoSortStructs(structCandidates.filter((s) => wanted.has(s.name)));
  parts[structSlot] = plainStructs.map((s) => glslEs300Backend.emitStruct(s)).join('\n\n');

  return {
    preamble,
    sections: parts.filter((p) => p !== ''),
    declares: {
      functions: helpers.map((f) => f.name),
      structs: [...structs.keys()].filter((n) => !bindingStructNames.has(n)),
      bindings: lowered.bindings
        .filter((b) => scope === null || scope.bindings.has(b.name))
        .map((b) => b.name),
      consts: lowered.consts.map((c) => c.name),
      overrides: (lowered.overrides ?? []).map((o) => o.name),
      entryPoints: entries.map((f) => f.name),
    },
    requires: fragmentRequires(lowered, helpers.concat(entries), 'glsl'),
  };
}

interface GlslAssembly {
  readonly preamble: readonly string[];
  readonly sections: readonly string[];
  readonly declares: FragmentDeclares;
  readonly requires: readonly string[];
}

const joinGlsl = (a: GlslAssembly, opts?: GlslEmitOptions): string =>
  applyTextPlugins([...a.preamble, '', ...a.sections].join('\n') + '\n', opts);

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
