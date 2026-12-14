"use typeshade";

export class Cascade {
  length: f32;
  shortWave: f32;
  longWave: f32;
  variance: f32;
}

export class View {
  viewProj: mat4;
  invViewProj: mat4;
  camera: vec3;
  time: f32;
  sunDir: vec3;
  horizon: f32;
  sunIrradiance: vec3;
  exposure: f32;
  skyIrradiance: vec3;
  debug: f32;
  grid: vec2;
  screen: vec2;
  terrainGrid: vec2;
  terrainMesh: vec2;
  terrainSize: f32;
  dt: f32;
  setup: f32;
  swash: f32;
  swashPeriod: f32;
  surfWidth: f32;
  deanA: f32;
  filmRate: f32;
  dampRate: f32;
  waterOff: f32;
  shoalDepth: f32;
  hs: f32;
  fadeOff: f32;
  windAngle: f32;
  foamScale: f32;
  windSpeed: f32;
  cascades: array<Cascade, 3>;
  shoal: array<f32, 32>;
  breaking: array<f32, 32>;
  tile: vec2;
  skip: f32;
  surfSediment: f32;
  viewProj0: mat4;
  prevViewProj0: mat4;
  // 0 off. 1 the water carries its own motion (sea and camera). 2 the camera only (REPORT.md section 31).
  motion: f32;
  // Factor on the pixel footprint of the water: the internal pixel is larger than the output pixel when the frame is upscaled.
  footprintScale: f32;
  foamAa: f32;
}

export declare const V: uniform<View>;
export function viewDir(px: vec2): vec3 {
  const ndc = vec2((px.x / V.screen.x) * 2 - 1, 1 - (px.y / V.screen.y) * 2);
  const near = V.invViewProj * vec4(ndc.x, ndc.y, 0, 1);
  const far = V.invViewProj * vec4(ndc.x, ndc.y, 1, 1);
  return normalize(far.xyz / far.w - near.xyz / near.w);
}

export function unproject(px: vec2i, depth: f32): vec3 {
  const ndc = vec2(((f32(px.x) + 0.5) / V.screen.x) * 2 - 1, 1 - ((f32(px.y) + 0.5) / V.screen.y) * 2);
  const q = V.invViewProj * vec4(ndc.x, ndc.y, depth, 1);
  return q.xyz / q.w;
}

export function gridCorner(vi: u32, columns: u32): vec2 {
  const quad = vi / 6;
  const corner = vi % 6;
  const cx = f32((quad % columns) + u32(corner == 1 || corner == 3 || corner == 4));
  const cy = f32(quad / columns + u32(corner == 2 || corner == 4 || corner == 5));
  return vec2(cx, cy);
}
