export interface PyramidLayout {
  size: number;
  levels: number;
  width: number;
  height: number;
}

export function pyramidLayout(size: number, levels: number): PyramidLayout {
  if (!Number.isInteger(levels) || levels < 1) throw new Error(`levels ${levels} must be an integer of at least 1`);
  if (size % 2 ** levels !== 0) throw new Error(`size ${size} is not a multiple of 2^${levels}`);
  return { size, levels, width: size - size / 2 ** levels, height: size / 2 };
}

export const levelOffset = (size: number, level: number) => size - size / 2 ** (level - 1);

export function levelRange(size: number, level: number, i: number, j: number) {
  const span = 2 ** level;
  return { x0: Math.max(i * span - 1, 0), x1: Math.min((i + 1) * span, size - 1), y0: Math.max(j * span - 1, 0), y1: Math.min((j + 1) * span, size - 1) };
}

export function buildPyramid(heights: ArrayLike<number>, size: number, levels: number): Float64Array {
  const layout = pyramidLayout(size, levels);
  const out = new Float64Array(layout.width * layout.height * 2);
  for (let level = 1; level <= levels; level++) {
    const cells = size / 2 ** level;
    const offset = levelOffset(size, level);
    for (let j = 0; j < cells; j++) for (let i = 0; i < cells; i++) {
      const r = levelRange(size, level, i, j);
      let lo = Infinity, hi = -Infinity;
      for (let y = r.y0; y <= r.y1; y++) for (let x = r.x0; x <= r.x1; x++) {
        const h = heights[y * size + x]!;
        if (h < lo) lo = h;
        if (h > hi) hi = h;
      }
      const at = (j * layout.width + offset + i) * 2;
      out[at] = lo;
      out[at + 1] = hi;
    }
  }
  return out;
}

export function bilinear(heights: ArrayLike<number>, size: number, ux: number, uy: number): number {
  const fx = Math.floor(ux - 0.5), fy = Math.floor(uy - 0.5);
  const wx = ux - 0.5 - fx, wy = uy - 0.5 - fy;
  const at = (x: number, y: number) => heights[y * size + x]!;
  return (at(fx, fy) * (1 - wx) + at(fx + 1, fy) * wx) * (1 - wy) + (at(fx, fy + 1) * (1 - wx) + at(fx + 1, fy + 1) * wx) * wy;
}
