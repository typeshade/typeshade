"use typeshade";

const MEAN: vec3 = vec3(0.630497, 0.558585, 0.474164);
const TINT: vec3 = vec3(1.020058, 1.015076, 0.869763);

function pcg(v: u32): u32 {
  const s = v * 747796405 + 2891336453;
  const w = ((s >> ((s >> 28) + 4)) ^ s) * 277803737;
  return (w >> 22) ^ w;
}

function lattice(ix: u32, iy: u32, octave: u32): f32 {
  const h = pcg(pcg(ix + octave * 2654435761) ^ (iy * 2246822519 + octave));
  return f32(h >> 8) * 0.00000011920928955078125 - 1.;
}

function valueNoise(x: u32, y: u32, octave: u32, scale: f32): f32 {
  const px = f32(x) * scale;
  const py = f32(y) * scale;
  const fx0 = floor(px);
  const fy0 = floor(py);
  const ix = u32(fx0);
  const iy = u32(fy0);
  const tx = px - fx0;
  const ty = py - fy0;
  const u = tx * tx * (3. - 2. * tx);
  const v = ty * ty * (3. - 2. * ty);
  const a = lattice(ix, iy, octave);
  const b = lattice(ix + 1, iy, octave);
  const c = lattice(ix, iy + 1, octave);
  const d = lattice(ix + 1, iy + 1, octave);
  return mix(mix(a, b, u), mix(c, d, u), v);
}

export function sandLuma(x: u32, y: u32): f32 {
  let s = 0.;
  s += 0.097161 * valueNoise(x, y, 0, 0.25);
  s += 0.000000 * valueNoise(x, y, 1, 0.125);
  s += 0.067343 * valueNoise(x, y, 2, 0.0625);
  s += 0.000000 * valueNoise(x, y, 3, 0.03125);
  s += 0.059110 * valueNoise(x, y, 4, 0.015625);
  s += 0.007218 * valueNoise(x, y, 5, 0.0078125);
  s += 0.070194 * valueNoise(x, y, 6, 0.00390625);
  s += 0.000000 * valueNoise(x, y, 7, 0.001953125);
  return s;
}

export function sand(x: u32, y: u32): vec3 {
  return clamp(MEAN + TINT * sandLuma(x, y), vec3(0., 0., 0.), vec3(1., 1., 1.));
}

declare const patch: uniform<vec4u>;
declare const outBuf: storage<array<f32>, "read_write">;

@compute([256, 1, 1])
export function main(gid: builtin<"global_invocation_id">): void {
  const i = gid.x;
  if (i >= patch.z * patch.w) {
    return;
  }
  const c = sand(patch.x + i % patch.z, patch.y + i / patch.z);
  outBuf[3 * i] = c.x;
  outBuf[3 * i + 1] = c.y;
  outBuf[3 * i + 2] = c.z;
}
