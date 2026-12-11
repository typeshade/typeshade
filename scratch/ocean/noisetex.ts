// The gradient noise of `wnoise` (src/noise.shade.ts) as a texture that tiles every NOISE_PERIOD
// cells, so that the shader reads it once and computes no hash (REPORT.md section 21).

export const NOISE_PERIOD = 128;
export const NOISE_SIZE = 1024;

function hash32(x: number) {
  const a = Math.imul(x ^ (x >>> 16), 0x85ebca77) >>> 0;
  const b = Math.imul(a ^ (a >>> 13), 0xc2b2ae3d) >>> 0;
  return (b ^ (b >>> 16)) >>> 0;
}

/** One value per texel, at the centres of the texels, in row order. */
export function noiseTexels(): Float32Array {
  const gradients = new Float64Array(NOISE_PERIOD * NOISE_PERIOD * 2);
  for (let y = 0; y < NOISE_PERIOD; y++) for (let x = 0; x < NOISE_PERIOD; x++) {
    const h = hash32((Math.imul(x, 0x9e3779b1) + Math.imul(y, 0x7f4a7c15)) >>> 0);
    gradients[(y * NOISE_PERIOD + x) * 2] = (h & 0xffff) * (2.4494897 / 65535) - 1.2247449;
    gradients[(y * NOISE_PERIOD + x) * 2 + 1] = (h >>> 16) * (2.4494897 / 65535) - 1.2247449;
  }
  const dot = (cx: number, cy: number, fx: number, fy: number) => {
    const k = ((cy % NOISE_PERIOD) * NOISE_PERIOD + (cx % NOISE_PERIOD)) * 2;
    return gradients[k]! * fx + gradients[k + 1]! * fy;
  };
  const fade = (f: number) => f * f * f * (f * (f * 6 - 15) + 10);
  const out = new Float32Array(NOISE_SIZE * NOISE_SIZE);
  const per = NOISE_SIZE / NOISE_PERIOD;
  for (let j = 0; j < NOISE_SIZE; j++) for (let i = 0; i < NOISE_SIZE; i++) {
    const px = (i + 0.5) / per, py = (j + 0.5) / per;
    const cx = Math.floor(px), cy = Math.floor(py), fx = px - cx, fy = py - cy;
    const a = dot(cx, cy, fx, fy), b = dot(cx + 1, cy, fx - 1, fy);
    const d = dot(cx, cy + 1, fx, fy - 1), e = dot(cx + 1, cy + 1, fx - 1, fy - 1);
    const u = fade(fx), v = fade(fy);
    const top = a + (b - a) * u, low = d + (e - d) * u;
    out[j * NOISE_SIZE + i] = (top + (low - top) * v) * 1.41421356;
  }
  return out;
}
