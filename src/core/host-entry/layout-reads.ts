import type { Layout, LayoutNumber } from './layout-types.js';

export function fixedSize(l: Layout): number {
  switch (l.k) {
    case 's':
      return l.t === 'f64' ? 8 : 4;
    case 'v':
      return l.t === 'f64' ? (l.lo ?? 0) + l.n * 4 : l.n * 4;
    case 'm':
      return l.c * l.cs;
    case 'a':
      return (l.n ?? 0) * l.st;
    case 'o':
      return l.sz;
  }
}

export function readNumber(dv: DataView, at: number, t: LayoutNumber): number {
  if (t === 'f64') return dv.getFloat32(at, true) + dv.getFloat32(at + 4, true);
  return t === 'f32'
    ? dv.getFloat32(at, true)
    : t === 'i32'
      ? dv.getInt32(at, true)
      : dv.getUint32(at, true);
}

export function readLane(dv: DataView, at: number, l: Layout, j: number): number {
  if (l.k === 'm') return dv.getFloat32(at + Math.floor(j / l.r) * l.cs + 4 * (j % l.r), true);
  if (l.k === 'v' && l.t === 'f64')
    return dv.getFloat32(at + 4 * j, true) + dv.getFloat32(at + (l.lo ?? 0) + 4 * j, true);
  return readNumber(dv, at + 4 * j, (l as { t: LayoutNumber }).t);
}
