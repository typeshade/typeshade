// A two-dimensional workgroup: each 8x8 tile loads into workgroup memory and blurs inside the tile.
import { blur } from './workgroup-tile-2d.shade.ts';

export async function run(width = 20, height = 12): Promise<{ dst: Float32Array }> {
  const src = Float32Array.from({ length: width * height }, (_, i) => (i * 3) % 11);
  const dst = new Float32Array(width * height);
  await blur({ size: [width, height], src, dst }, [Math.ceil(width / 8), Math.ceil(height / 8)]);
  return { dst };
}
