import { _bitcastView, _f64View, f32BitsAsU32, u32BitsAsF32 } from '../bitcast.js';
import { quantizeF16 } from '../half-float.js';
import { map1 } from '../lanes.js';
import type { Builtin } from '../values.js';

export const conversionBuiltins: Record<string, Builtin> = {
  f32: (x) => Number(x),
  f64: (x) => Number(x),
  f64Guard: () => 1,
  f64FromParts: (hi, lo) => (hi as number) + (lo as number),
  f64Parts: (x) => {
    const hi = Math.fround(x as number);
    return [hi, Math.fround((x as number) - hi)];
  },
  i32: (x) => Math.trunc(x as number) | 0,
  u32: (x) => Math.trunc(x as number) >>> 0,
  bitcastVec2U32: map1(f32BitsAsU32),
  bitcastVec3U32: map1(f32BitsAsU32),
  bitcastVec4U32: map1(f32BitsAsU32),
  bitcastVec2F32: map1(u32BitsAsF32),
  bitcastVec3F32: map1(u32BitsAsF32),
  bitcastVec4F32: map1(u32BitsAsF32),
  bitcastU32: (x) => {
    _bitcastView.setFloat32(0, Math.fround(x as number), true);
    return _bitcastView.getUint32(0, true);
  },
  bitcastF32: (x) => {
    _bitcastView.setUint32(0, (x as number) >>> 0, true);
    return _bitcastView.getFloat32(0, true);
  },
  __f64Hi: (x) => {
    _f64View.setFloat64(0, x as number, true);
    return _f64View.getUint32(4, true);
  },
  __f64Lo: (x) => {
    _f64View.setFloat64(0, x as number, true);
    return _f64View.getUint32(0, true);
  },
  __f64FromWords: (hi, lo) => {
    _f64View.setUint32(4, (hi as number) >>> 0, true);
    _f64View.setUint32(0, (lo as number) >>> 0, true);
    return _f64View.getFloat64(0, true);
  },
  __f64ToI32: (x) => {
    const v = x as number;
    return Number.isNaN(v) ? 0 : Math.min(2147483647, Math.max(-2147483648, Math.trunc(v)));
  },
  quantizeToF16: quantizeF16,
  quantizeToF16Vec2: quantizeF16,
  quantizeToF16Vec3: quantizeF16,
  quantizeToF16Vec4: quantizeF16,
};
