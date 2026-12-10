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

// Gradient noise as gnoise, with the gradient from the bits of one hash, so that
// it needs no sine and cosine (REPORT.md section 20.0). The gradients fill a square that has the
// mean square length of the unit circle.
function squareGradient(p: vec2i): vec2 {
  const h = hash32(u32(p.x) * 0x9e3779b1 + u32(p.y) * 0x7f4a7c15);
  return vec2(f32(h & 0xffff), f32(h >> 16)) * (2.4494897 / 65535.0) - vec2(1.2247449, 1.2247449);
}

export function wnoise(p: vec2): f32 {
  const i = floor(p);
  const f = p - i;
  const u = f * f * f * (f * (f * 6 - 15) + 10);
  const c = vec2i(i);
  const a = dot(squareGradient(c), f);
  const b = dot(squareGradient(c + vec2i(1, 0)), f - vec2(1, 0));
  const d = dot(squareGradient(c + vec2i(0, 1)), f - vec2(0, 1));
  const e = dot(squareGradient(c + vec2i(1, 1)), f - vec2(1, 1));
  return mix(mix(a, b, u.x), mix(d, e, u.x), u.y) * 1.41421356;
}
