import { lowWordOf } from './df64-lib/split.js';

export function setDouble(dv: DataView, at: number, lowAt: number, x: number): void {
  const hi = Math.fround(x);
  dv.setFloat32(at, hi, true);
  dv.setFloat32(lowAt, lowWordOf(x, hi), true);
}

export function putDouble(
  words: Float32Array | Int32Array | Uint32Array,
  at: number,
  lowAt: number,
  x: number,
): boolean {
  const hi = Math.fround(x);
  const lo = lowWordOf(x, hi);
  if (Object.is(words[at], hi) && Object.is(words[lowAt], lo)) return false;
  words[at] = hi;
  words[lowAt] = lo;
  return true;
}
