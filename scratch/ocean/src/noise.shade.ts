"use typeshade";

const TAU: f32 = 6.28318530717959;

export function hash32(x: u32): u32 {
  const a = (x ^ (x >> 16)) * 0x85ebca77;
  const b = (a ^ (a >> 13)) * 0xc2b2ae3d;
  return b ^ (b >> 16);
}

export function unitOf(h: u32): f32 {
  return (f32(h >> 8) + 0.5) * 5.9604644775390625e-8;
}

export function cellHash(p: vec2i): u32 {
  return hash32(u32(p.x) * 0x9e3779b1 + hash32(u32(p.y)));
}

function gradient(p: vec2i): vec2 {
  const a = unitOf(cellHash(p)) * TAU;
  return vec2(cos(a), sin(a));
}

export function gnoise(p: vec2): f32 {
  const i = floor(p);
  const f = p - i;
  const u = f * f * f * (f * (f * 6 - 15) + 10);
  const c = vec2i(i);
  const a = dot(gradient(c), f);
  const b = dot(gradient(c + vec2i(1, 0)), f - vec2(1, 0));
  const d = dot(gradient(c + vec2i(0, 1)), f - vec2(0, 1));
  const e = dot(gradient(c + vec2i(1, 1)), f - vec2(1, 1));
  return mix(mix(a, b, u.x), mix(d, e, u.x), u.y) * 1.41421356;
}

export function fbm(p: vec2, octaves: i32): f32 {
  let sum = 0.0;
  let amp = 0.5;
  let q = p;
  for (let o = 0; o < octaves; o++) {
    sum += amp * gnoise(q);
    q = q * 2 + vec2(17.3, 9.1);
    amp *= 0.5;
  }
  return sum;
}

// Gradient noise as gnoise, with other gradients, read from a texture that noisetex.ts bakes and
// that tiles every 128 cells (REPORT.md section 21).
declare const noiseTex: texture_2d<f32>;
declare const noiseSmp: sampler;

export function wnoise(p: vec2): f32 {
  return textureSampleLevel(noiseTex, noiseSmp, p / 128.0, 0).x;
}
