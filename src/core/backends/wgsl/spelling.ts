// Implements: Rule 5.6 (docs/language-design.md; traced in reqs/).
import type { ShaderType } from '../../ir/index.js';
import { dslError } from '../../diagnostics/error.js';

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

const LARGEST_F32 = 3.4028234663852886e38;

const roundsToLargest = (v: number): boolean =>
  Math.abs(v) > LARGEST_F32 && Math.abs(Math.fround(v)) === LARGEST_F32;

/** Spell `v` as an `f32` literal, in the form WGSL and GLSL share: an integer-looking value
 *  gets a `.0` suffix so a float context never sees an integer literal.
 *
 *  @throws `SD0017` if `v` is not finite. Neither WGSL nor GLSL has a NaN or Infinity
 *  literal, so `String(v)` would place an unparseable token in the module. */
export function f32Lit(v: number): string {
  if (!Number.isFinite(v)) throw dslError('SD0017', `f32 literal ${v}`);
  const s = Object.is(v, -0) ? '-0' : String(roundsToLargest(v) ? Math.fround(v) : v);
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

export function lit(value: number | boolean, t: ShaderType): string {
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

export function paramAttr(p: {
  builtin?: string | undefined;
  location?: number | undefined;
  attr?: string | undefined;
}): string {
  if (p.attr) return `${p.attr} `;
  if (p.builtin) return `@builtin(${p.builtin}) `;
  if (p.location !== undefined) return `@location(${p.location}) `;
  return '';
}
