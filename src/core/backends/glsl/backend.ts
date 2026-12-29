// Implements: Rule 7.6
import { glslSelect } from '../glsl-select.js';
import type { ModuleVarDecl, StructDecl } from '../../ir/index.js';
import { UnsupportedFeatureError, type Backend, type CapProfile } from '../../backend.js';
import { spellIntrinsic } from '../../intrinsics.js';
import { constantSpelling } from '../../intrinsics/bit-formats.js';
import { floatToIntHelper, glslIntBinop } from '../glsl-int.js';
import { integerPowers } from '../integer-power.js';
import { emitBody, emitExpr as emitExprNeutral } from '../../emit.js';
import { requiredCaps } from '../../passes/required-caps.js';
import { fixpoint } from '../../passes/opt/index.js';
import { GLSL_PASSES } from '../../passes/opt/optimize.js';
import { qualified, glslType, glslLit, glslZero } from './spelling.js';
import { localLegalizationState, localZero } from './local-zero.js';
import { isEntry } from './stage-scope.js';
import { isMovedLocal } from './moved-locals.js';

export function glslModuleVar(v: ModuleVarDecl, structs?: ReadonlyMap<string, StructDecl>): string {
  if (v.space === 'workgroup')
    throw new UnsupportedFeatureError(
      `glsl-es300: var<workgroup> ${v.name} is not supported yet in a GLSL ES 3.00 stage (Rule 10.5); a @compute entry that uses it runs on WebGL2 as its pass program (Rule 11.8)`,
    );
  const type = glslType(v.type);
  if (isMovedLocal(v)) return `${type} ${v.name};`;
  const init = v.init ? emitExprNeutral(v.init, CONSTANT_BACKEND) : glslZero(v.type, structs);
  return `${type} ${v.name} = ${init};`;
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
      c.valueExpr ? emitExprNeutral(c.valueExpr, CONSTANT_BACKEND) : glslLit(c.wgslValue, c.type),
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
  optimize: (m) => fixpoint(m, GLSL_PASSES),
  postLower: (m) => integerPowers(m),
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

const CONSTANT_BACKEND: Backend = {
  ...glslEs300Backend,
  intrinsic: (name, args) => constantSpelling(name, args) ?? glslEs300Backend.intrinsic(name, args),
};
