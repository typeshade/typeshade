import { f16BitsToF32, f32ToF16Bits } from '../half-float.js';
import type { Builtin } from '../values.js';
import { maxNum, minNum } from '../../scalar-arith.js';

const clampNum = (v: number, lo: number, hi: number): number => (v < lo ? lo : v > hi ? hi : v);

export const packingBuiltins: Record<string, Builtin> = {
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
    const a = v as number[];
    const q = (x: number): number =>
      Math.round(Math.fround(Math.max(0, Math.min(1, x)) * 255)) & 0xff;
    return (q(a[0]) | (q(a[1]) << 8) | (q(a[2]) << 16) | (q(a[3]) << 24)) >>> 0;
  },
  pack4x8snorm: (v) => {
    const a = v as number[];
    const q = (x: number): number => Math.round(Math.fround(maxNum(-1, minNum(1, x)) * 127)) & 0xff;
    return (q(a[0]) | (q(a[1]) << 8) | (q(a[2]) << 16) | (q(a[3]) << 24)) >>> 0;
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
};
