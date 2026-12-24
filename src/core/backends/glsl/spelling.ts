// Implements: Rule 5.6 (docs/language-design.md; traced in reqs/).
import type { ShaderType, StructDecl, BindingDecl } from '../../ir/index.js';
import { typeKey } from '../../ir/index.js';
import { UnsupportedFeatureError } from '../../backend.js';
import { isIntegerVarying } from '../../passes/varying-interpolate.js';
import { dslError } from '../../diagnostics/error.js';
import { f32Lit, intLit } from '../wgsl.js';

export const glslDepthSampler = (t: Extract<ShaderType, { kind: 'depth-texture' }>): string => {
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

export const qualified = (b: BindingDecl): string => (b.precision ? `${b.precision} ` : '');

export function glslType(t: ShaderType): string {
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

export const isIntType = isIntegerVarying;

export function glslLit(value: number | boolean, t: ShaderType): string {
  if (typeof value === 'boolean') return value ? 'true' : 'false';
  if (t.kind === 'scalar' && t.scalar === 'bool') {
    if (value !== 0 && value !== 1) throw dslError('SD0017', `bool literal ${value}`);
    return value === 0 ? 'false' : 'true';
  }
  if (t.kind === 'scalar' && t.scalar === 'u32') return `${intLit(value, 'u32')}u`;
  if (t.kind === 'scalar' && t.scalar === 'i32') return intLit(value, 'i32');
  if (t.kind !== 'scalar') throw dslError('SD0017', `${t.kind} constant with no valueExpr`);
  return f32Lit(readFromNineDigits(value) === Math.fround(value) ? value : Math.fround(value));
}

function readFromNineDigits(value: number): number {
  const [mantissa, exponent] = Math.abs(value).toExponential().split('e');
  return Math.sign(value) * Math.fround(Number(`${mantissa!.slice(0, 10)}e${exponent}`));
}

export function glslZero(t: ShaderType, structs?: ReadonlyMap<string, StructDecl>): string {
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
