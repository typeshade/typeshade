import { type CpuValue, type ElemKind, isArr } from './values.js';
import type { ShaderType } from '../ir/index.js';
import { type BinKind, type NumKind, wrapInt } from '../scalar-arith.js';

export const numKindOf = (t: ShaderType): NumKind => {
  if (t.kind === 'scalar') return t.scalar === 'i32' || t.scalar === 'u32' ? t.scalar : 'f32';
  if (t.kind === 'vec') return t.elem === 'i32' || t.elem === 'u32' ? t.elem : 'f32';
  if (t.kind === 'atomic') return t.elem === 'vec2u' ? 'u32' : t.elem;
  return 'f32';
};

export const binKindOf = (t: ShaderType): BinKind =>
  (t.kind === 'scalar' && t.scalar === 'bool') || (t.kind === 'vec' && t.elem === 'bool')
    ? 'bool'
    : numKindOf(t);

export const wrapValue = (v: CpuValue, kind: NumKind): CpuValue =>
  kind === 'f32'
    ? v
    : isArr(v)
      ? (v as number[]).map((x) => wrapInt(x, kind))
      : wrapInt(v as number, kind);

// Why: WGSL leaves a NaN source indeterminate (SwiftShader gives i32 the least i32); 0 matches
// the GLSL writer's helpers.

// Why: Tint's polyfill clamps to the largest f32-representable value; 2^32-1 and 2^31-1 are
// not f32 values (measured, _dsl-builtin-gate).
export const f32ToU32Sat = (v: number): number =>
  Number.isNaN(v) ? 0 : Math.min(4294967040, Math.max(0, Math.trunc(v)));

export const f32ToI32Sat = (v: number): number =>
  Number.isNaN(v) ? 0 : Math.min(2147483520, Math.max(-2147483648, Math.trunc(v)));

const f64ToIntSat = (v: number, least: number, largest: number): number =>
  Number.isNaN(v) ? 0 : Math.min(largest, Math.max(least, Math.trunc(v)));

export const convertComponent = (v: number, from: ElemKind, to: ElemKind): number => {
  if (from === to) return v;
  if (to === 'bool') return (v !== 0) as unknown as number;
  if (from === 'f64' && to === 'u32') return f64ToIntSat(v, 0, 4294967295);
  if (from === 'f64' && to === 'i32') return f64ToIntSat(v, -2147483648, 2147483647);
  if (to === 'u32') return from === 'f32' ? f32ToU32Sat(v) : v >>> 0;
  if (to === 'i32') return from === 'f32' ? f32ToI32Sat(v) : v | 0;
  return Number(v);
};

export const convertComponents = (v: number[], from: ElemKind, to: ElemKind): number[] =>
  from === to ? v : v.map((c) => convertComponent(c, from, to));

export function elemKindOf(t: ShaderType): ElemKind | undefined {
  if (t.kind === 'vec') return t.elem;
  if (t.kind === 'scalar') return t.scalar;
  if (t.kind === 'f64' || t.kind === 'vec64') return 'f64';
  return undefined;
}
