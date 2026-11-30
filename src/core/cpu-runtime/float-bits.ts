import { type CpuValue, isArr } from './values.js';

export const _bitcastView = new DataView(new ArrayBuffer(4));

export const _f64View = new DataView(new ArrayBuffer(8));

export const f32BitsAsU32 = (x: number): number => {
  _bitcastView.setFloat32(0, Math.fround(x), true);
  return _bitcastView.getUint32(0, true);
};

export const u32BitsAsF32 = (x: number): number => {
  _bitcastView.setUint32(0, x >>> 0, true);
  return _bitcastView.getFloat32(0, true);
};

export const f32ToF16Bits = (x: number): number => {
  const bits = f32BitsAsU32(x);
  const sign = (bits >>> 16) & 0x8000;
  const exp = (bits >>> 23) & 0xff;
  const mant = bits & 0x7fffff;
  if (exp === 0xff) return sign | 0x7c00 | (mant !== 0 ? 0x200 : 0);
  const e = exp - 127 + 15;
  if (e >= 0x1f) return sign | 0x7c00;
  if (e <= 0) {
    if (e < -10) return sign;
    const m = mant | 0x800000;
    const shift = 14 - e;
    const half = m >>> shift;
    const rem = m & ((1 << shift) - 1);
    const halfway = 1 << (shift - 1);
    if (rem > halfway || (rem === halfway && (half & 1) !== 0)) return sign | (half + 1);
    return sign | half;
  }
  const half = sign | (e << 10) | (mant >>> 13);
  const rem = mant & 0x1fff;
  if (rem > 0x1000 || (rem === 0x1000 && (half & 1) !== 0)) return half + 1;
  return half;
};

export const f16BitsToF32 = (h: number): number => {
  const sign = (h & 0x8000) << 16;
  const exp = (h >>> 10) & 0x1f;
  const mant = h & 0x3ff;
  let bits: number;
  if (exp === 0) {
    if (mant === 0) bits = sign;
    else {
      let e = 0;
      let m = mant;
      while ((m & 0x400) === 0) {
        m <<= 1;
        e++;
      }
      bits = sign | ((127 - 15 - e + 1) << 23) | ((m & 0x3ff) << 13);
    }
  } else if (exp === 0x1f) {
    bits = sign | 0x7f800000 | (mant << 13);
  } else {
    bits = sign | ((exp - 15 + 127) << 23) | (mant << 13);
  }
  _bitcastView.setUint32(0, bits >>> 0, true);
  return _bitcastView.getFloat32(0, true);
};

export const quantizeF16 = (x: CpuValue): CpuValue =>
  isArr(x)
    ? (x as number[]).map((c) => f16BitsToF32(f32ToF16Bits(c)))
    : f16BitsToF32(f32ToF16Bits(x as number));
