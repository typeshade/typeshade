import { type Builtin, type CpuValue, cloneValue, isArr, zeroLike } from './values.js';
import { PUSHED_BUILTINS, pushOnto } from '../pushed-index.js';
import { maxNum, minNum } from '../scalar-arith.js';
import { matDeterminant, matTranspose } from './matrix.js';
import {
  _f64View,
  f16BitsToF32,
  f32BitsAsU32,
  f32ToF16Bits,
  quantizeF16,
  u32BitsAsF32,
} from './float-bits.js';
import { bitBuiltin } from './bit-builtins.js';
import { map1, zip2 } from './lanes.js';

const clampNum = (v: number, lo: number, hi: number): number => (v < lo ? lo : v > hi ? hi : v);

const scale = (v: CpuValue, k: number): CpuValue =>
  isArr(v) ? (v as number[]).map((x) => x * k) : (v as number) * k;

const dotOf = (a: CpuValue, b: CpuValue): number =>
  isArr(a)
    ? (a as number[]).reduce((s, v, i) => s + v * ((b as number[])[i] as number), 0)
    : (a as number) * (b as number);

const sub = zip2((a, b) => a - b);

export const nonMathBuiltins: Record<string, Builtin> = {
  reflect: (i, nrm) => sub(i, scale(nrm, 2 * dotOf(nrm, i))),
  refract: (i, nrm, eta) => {
    const e = eta as number;
    const d = dotOf(nrm, i);
    const k = 1 - e * e * (1 - d * d);
    if (k < 0) return zeroLike(i);
    return sub(scale(i, e), scale(nrm, e * d + Math.sqrt(k)));
  },
  faceForward: (nrm, i, nref) => (dotOf(nref, i) < 0 ? nrm : scale(nrm, -1)),
  determinant: (m) => matDeterminant(m as number[]),
  transpose: (m) => matTranspose(m as number[]),
  length: (v) => (isArr(v) ? Math.sqrt(dotOf(v, v)) : Math.abs(v as number)),
  dot: (a, b) =>
    (a as number[]).reduce((s, c, i) => s + (c as number) * ((b as number[])[i] as number), 0),
  distance: (a, b) =>
    isArr(a)
      ? Math.sqrt(
          (a as number[]).reduce((s, c, i) => {
            const d = (c as number) - ((b as number[])[i] as number);
            return s + d * d;
          }, 0),
        )
      : Math.abs((a as number) - (b as number)),
  normalize: (v) => {
    const a = v as number[];
    const l = Math.sqrt(dotOf(a, a));
    return a.map((c) => (c as number) / l);
  },
  cross: (a, b) => {
    const u = a as number[],
      w = b as number[];
    return [
      u[1]! * w[2]! - u[2]! * w[1]!,
      u[2]! * w[0]! - u[0]! * w[2]!,
      u[0]! * w[1]! - u[1]! * w[0]!,
    ];
  },
  any: (v) => (v as boolean[]).some((x) => x === true),
  all: (v) => (v as boolean[]).every((x) => x === true),
  countOneBits: map1((x) => {
    let u = x >>> 0;
    let c = 0;
    while (u !== 0) {
      u &= u - 1;
      c++;
    }
    return c;
  }),
  countLeadingZeros: map1((x) => Math.clz32(x >>> 0)),
  countTrailingZeros: map1((x) => {
    const u = x >>> 0;
    return u === 0 ? 32 : 31 - Math.clz32(u & -u);
  }),
  '~': (x) => bitBuiltin('~', [x], 'u32'),
  reverseBits: (x) => bitBuiltin('reverseBits', [x], 'u32'),
  firstLeadingBit: (x) => bitBuiltin('firstLeadingBit', [x], 'u32'),
  firstTrailingBit: (x) => bitBuiltin('firstTrailingBit', [x], 'u32'),
  extractBits: (e, o, c) => bitBuiltin('extractBits', [e, o, c], 'u32'),
  insertBits: (e, nb, o, c) => bitBuiltin('insertBits', [e, nb, o, c], 'u32'),
  absU: (x) => x,
  // Why: GLSL ES 3.00 leaves int overflow undefined (§4.1.3), so dotI follows WGSL and the
  // measured driver, not a GLSL guarantee.
  dotI: (a, b) => {
    const xs = a as number[];
    const ys = b as number[];
    return xs.reduce((acc, v, i) => (acc + Math.imul(v, ys[i] as number)) | 0, 0);
  },
  dotU: (a, b) => {
    const xs = a as number[];
    const ys = b as number[];
    return xs.reduce((acc, v, i) => (acc + Math.imul(v, ys[i] as number)) >>> 0, 0) >>> 0;
  },
  dot4U8Packed: (a, b) => {
    const x = (a as number) >>> 0;
    const y = (b as number) >>> 0;
    let acc = 0;
    for (const sh of [0, 8, 16, 24]) acc = (acc + ((x >>> sh) & 0xff) * ((y >>> sh) & 0xff)) >>> 0;
    return acc >>> 0;
  },
  dot4I8Packed: (a, b) => {
    const x = (a as number) >>> 0;
    const y = (b as number) >>> 0;
    let acc = 0;
    for (const sh of [0, 8, 16, 24]) {
      const p = Math.imul((((x >>> sh) & 0xff) << 24) >> 24, (((y >>> sh) & 0xff) << 24) >> 24);
      acc = (acc + p) | 0;
    }
    return acc | 0;
  },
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
  bitcastU32: (x) => f32BitsAsU32(x as number),
  bitcastF32: (x) => u32BitsAsF32(x as number),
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
  unpack4x8unorm: (u) => {
    const n = (u as number) >>> 0;
    return [n & 0xff, (n >>> 8) & 0xff, (n >>> 16) & 0xff, (n >>> 24) & 0xff].map((b) => b / 255);
  },
  unpack4xU8: (e) => {
    const n = (e as number) >>> 0;
    return [n & 0xff, (n >>> 8) & 0xff, (n >>> 16) & 0xff, (n >>> 24) & 0xff];
  },
  unpack4xI8: (e) => {
    const n = (e as number) >>> 0;
    return [0, 8, 16, 24].map((sh) => (((n >>> sh) & 0xff) << 24) >> 24);
  },
  pack4xU8: (v) => (v as number[]).reduce((acc, x, i) => acc | ((x & 0xff) << (8 * i)), 0) >>> 0,
  pack4xI8: (v) => (v as number[]).reduce((acc, x, i) => acc | ((x & 0xff) << (8 * i)), 0) >>> 0,
  pack4xU8Clamp: (v) =>
    (v as number[]).reduce((acc, x, i) => acc | (clampNum(x, 0, 255) << (8 * i)), 0) >>> 0,
  pack4xI8Clamp: (v) =>
    (v as number[]).reduce((acc, x, i) => acc | ((clampNum(x, -128, 127) & 0xff) << (8 * i)), 0) >>>
    0,
  pack4x8unorm: (v) => {
    const [a0, a1, a2, a3] = v as [number, number, number, number];
    const q = (x: number): number =>
      Math.round(Math.fround(Math.max(0, Math.min(1, x)) * 255)) & 0xff;
    return (q(a0) | (q(a1) << 8) | (q(a2) << 16) | (q(a3) << 24)) >>> 0;
  },
  pack4x8snorm: (v) => {
    const [a0, a1, a2, a3] = v as [number, number, number, number];
    const q = (x: number): number => Math.round(Math.fround(maxNum(-1, minNum(1, x)) * 127)) & 0xff;
    return (q(a0) | (q(a1) << 8) | (q(a2) << 16) | (q(a3) << 24)) >>> 0;
  },
  unpack4x8snorm: (u) => {
    const n = (u as number) >>> 0;
    return [n & 0xff, (n >>> 8) & 0xff, (n >>> 16) & 0xff, (n >>> 24) & 0xff].map((b) =>
      Math.max(((b << 24) >> 24) / 127, -1),
    );
  },
  pack2x16float: (v) => {
    const a = v as number[];
    return (f32ToF16Bits(a[0] as number) | (f32ToF16Bits(a[1] as number) << 16)) >>> 0;
  },
  unpack2x16float: (u) => {
    const n = (u as number) >>> 0;
    return [f16BitsToF32(n & 0xffff), f16BitsToF32(n >>> 16)];
  },
  pack2x16unorm: (v) => {
    const a = v as number[];
    const q = (x: number): number =>
      Math.round(Math.fround(Math.max(0, Math.min(1, x)) * 65535)) & 0xffff;
    return (q(a[0] as number) | (q(a[1] as number) << 16)) >>> 0;
  },
  unpack2x16unorm: (u) => {
    const n = (u as number) >>> 0;
    return [(n & 0xffff) / 65535, (n >>> 16) / 65535];
  },
  pack2x16snorm: (v) => {
    const a = v as number[];
    const q = (x: number): number =>
      Math.round(Math.fround(Math.max(-1, Math.min(1, x)) * 32767)) & 0xffff;
    return (q(a[0] as number) | (q(a[1] as number) << 16)) >>> 0;
  },
  unpack2x16snorm: (u) => {
    const n = (u as number) >>> 0;
    const s = (bits: number): number => Math.max(((bits << 16) >> 16) / 32767, -1);
    return [s(n & 0xffff), s(n >>> 16)];
  },
  // Why: the oracle runs this read without its two barriers, so a value another invocation is
  // still writing differs from a device's.
  workgroupUniformLoad: (x) => x,
  subgroupAdd: (x) => x,
  subgroupMul: (x) => x,
  subgroupMin: (x) => x,
  subgroupMax: (x) => x,
  subgroupAnd: (x) => x,
  subgroupOr: (x) => x,
  subgroupXor: (x) => x,
  subgroupInclusiveAdd: (x) => x,
  subgroupInclusiveMul: (x) => x,
  subgroupExclusiveAdd: zeroLike,
  subgroupExclusiveMul: (x) => (isArr(x) ? (x as number[]).map(() => 1) : 1),
  subgroupAll: (p) => p,
  subgroupAny: (p) => p,
  subgroupBallot: (p) => [p ? 1 : 0, 0, 0, 0],
  subgroupElect: () => true,
  subgroupBroadcast: (x) => x,
  subgroupBroadcastFirst: (x) => x,
  subgroupShuffle: (x) => x,
  subgroupShuffleDown: (x) => x,
  subgroupShuffleUp: (x) => x,
  subgroupShuffleXor: (x) => x,
  arrayLength: (xs) => (xs as readonly CpuValue[]).length,
  push: (xs, v) => pushOnto(xs as CpuValue[], v),
  ...PUSHED_BUILTINS,
  collectionAdd: (s, k) => {
    (s as unknown as Set<number>).add(k as number);
    return undefined as unknown as CpuValue;
  },
  collectionSet: (m, k, v) => {
    (m as unknown as Map<number, CpuValue>).set(k as number, cloneValue(v));
    return undefined as unknown as CpuValue;
  },
  collectionHas: (c, k) => (c as unknown as Set<number>).has(k as number),
  collectionGet: (m, k) => cloneValue((m as unknown as Map<number, CpuValue>).get(k as number)!),
  collectionSize: (c) => (c as unknown as Set<number>).size,
};
