"use typeshade";

const N: u32 = 256;
const HALF: u32 = 128;
const PI: f32 = 3.14159265358979;
const GRAVITY: f32 = 9.81;
const CASCADES: u32 = 3;

class Cascade {
  length: f32;
  kLow: f32;
  kHigh: f32;
  choppy: f32;
}

class Params {
  time: f32;
  dt: f32;
  wind: f32;
  windAngle: f32;
  fetch: f32;
  foamDecay: f32;
  foamBias: f32;
  foamGain: f32;
  cascades: array<Cascade, 3>;
}

declare const P: uniform<Params>;
declare const h0: storage<array<vec4>, "read_write">;
declare const spec: storage<array<vec2>, "read_write">;
declare const disp: texture_storage_2d_array<"rgba16float", "write">;
declare const slope: texture_storage_2d_array<"rgba16float", "write">;
declare const foamPrev: texture_2d_array<f32>;
declare const foamNext: texture_storage_2d_array<"rgba16float", "write">;
declare const dispIn: texture_2d_array<f32>;

let tile: workgroup<array<vec2, 256>>;

function cmul(a: vec2, b: vec2): vec2 {
  return vec2(a.x * b.x - a.y * b.y, a.x * b.y + a.y * b.x);
}

function hash32(x: u32): u32 {
  const a = (x ^ (x >> 16)) * 0x85ebca77;
  const b = (a ^ (a >> 13)) * 0xc2b2ae3d;
  return b ^ (b >> 16);
}

function unit(h: u32): f32 {
  return (f32(h >> 8) + 0.5) * 5.9604644775390625e-8;
}

function gaussianPair(seed: u32): vec2 {
  const u1 = unit(hash32(seed));
  const u2 = unit(hash32(seed ^ 0x9e3779b9));
  const r = sqrt(-2 * log(u1));
  return vec2(r * cos(2 * PI * u2), r * sin(2 * PI * u2));
}

function jonswapAmplitude(k: vec2, c: u32): f32 {
  const kl = length(k);
  const len = P.cascades[c].length;
  if (kl < P.cascades[c].kLow || kl >= P.cascades[c].kHigh || kl < 1e-5) {
    return 0;
  }
  const w = sqrt(GRAVITY * kl);
  const u = P.wind;
  const alpha = 0.076 * ((u * u) / (P.fetch * GRAVITY)) ** 0.22;
  const wp = 22 * ((GRAVITY * GRAVITY) / (u * P.fetch)) ** (1 / 3);
  const sigma = select(0.09, 0.07, w <= wp);
  const r = exp(-((w - wp) * (w - wp)) / (2 * sigma * sigma * wp * wp));
  const s = ((alpha * GRAVITY * GRAVITY) / w ** 5) * exp(-1.25 * (wp / w) ** 4) * 3.3 ** r;
  const theta = atan2(k.y, k.x) - P.windAngle;
  const ct = cos(theta * 0.5);
  const spread = (4 / (3 * PI)) * ct * ct * ct * ct;
  const dwdk = (0.5 * GRAVITY) / w;
  const dk = (2 * PI) / len;
  return 0.5 * sqrt(s * spread * (dwdk / kl)) * dk;
}

function wavevector(x: u32, y: u32, c: u32): vec2 {
  const dk = (2 * PI) / P.cascades[c].length;
  return vec2((f32(x) - 128) * dk, (f32(y) - 128) * dk);
}

function h0At(x: u32, y: u32, c: u32): vec2 {
  const seed = (c * N + y) * N + x + 1;
  return gaussianPair(seed) * jonswapAmplitude(wavevector(x, y, c), c);
}

@compute([8, 8, 1])
export function initSpectrum(gid: builtin<"global_invocation_id">): void {
  const x = gid.x;
  const y = gid.y;
  const c = gid.z;
  let v = vec4(0, 0, 0, 0);
  if (x > 0 && y > 0) {
    const a = h0At(x, y, c);
    const b = h0At(N - x, N - y, c);
    v = vec4(a.x, a.y, b.x, -b.y);
  }
  h0[(c * N + y) * N + x] = v;
}

function times_i(a: vec2): vec2 {
  return vec2(-a.y, a.x);
}

@compute([8, 8, 1])
export function evolve(gid: builtin<"global_invocation_id">): void {
  const x = gid.x;
  const y = gid.y;
  const c = gid.z;
  const idx = (c * N + y) * N + x;
  const k = wavevector(x, y, c);
  const kl = max(length(k), 1e-5);
  const phase = sqrt(GRAVITY * kl) * P.time;
  const e = vec2(cos(phase), sin(phase));
  const seed = h0[idx];
  const hk = cmul(seed.xy, e) + cmul(seed.zw, vec2(e.x, -e.y));
  const nx = k.x / kl;
  const nz = k.y / kl;
  const sDx = times_i(hk) * -nx;
  const sDz = times_i(hk) * -nz;
  const sSx = times_i(hk) * k.x;
  const sSz = times_i(hk) * k.y;
  const sDxx = hk * (k.x * nx);
  const sDzz = hk * (k.y * nz);
  const sDxz = hk * (k.x * nz);
  const plane = N * N;
  spec[(c * 4 + 0) * plane + y * N + x] = hk + times_i(sDx);
  spec[(c * 4 + 1) * plane + y * N + x] = sDz + times_i(sSx);
  spec[(c * 4 + 2) * plane + y * N + x] = sSz + times_i(sDxx);
  spec[(c * 4 + 3) * plane + y * N + x] = sDzz + times_i(sDxz);
}

function fftLine(base: u32, stride: u32, t: u32): void {
  for (let r: u32 = 0; r < 2; r++) {
    const i = t + r * HALF;
    tile[reverseBits(i) >> 24] = spec[base + i * stride];
  }
  workgroupBarrier();
  for (let s: u32 = 0; s < 8; s++) {
    const half = u32(1) << s;
    const pos = t & (half - 1);
    const i0 = ((t >> s) << (s + 1)) + pos;
    const i1 = i0 + half;
    const ang = (PI * f32(pos)) / f32(half);
    const w = vec2(cos(ang), sin(ang));
    const a = tile[i0];
    const b = cmul(tile[i1], w);
    tile[i0] = a + b;
    tile[i1] = a - b;
    workgroupBarrier();
  }
  for (let r: u32 = 0; r < 2; r++) {
    const i = t + r * HALF;
    spec[base + i * stride] = tile[i];
  }
}

@compute([128, 1, 1])
export function fftRows(
  lid: builtin<"local_invocation_id">,
  wid: builtin<"workgroup_id">,
): void {
  fftLine(((wid.z * 4 + wid.y) * N + wid.x) * N, 1, lid.x);
}

@compute([128, 1, 1])
export function fftColumns(
  lid: builtin<"local_invocation_id">,
  wid: builtin<"workgroup_id">,
): void {
  fftLine((wid.z * 4 + wid.y) * N * N + wid.x, N, lid.x);
}

@compute([8, 8, 1])
export function resolve(gid: builtin<"global_invocation_id">): void {
  const x = gid.x;
  const y = gid.y;
  const c = gid.z;
  const plane = N * N;
  const at = y * N + x;
  const f0 = spec[(c * 4 + 0) * plane + at];
  const f1 = spec[(c * 4 + 1) * plane + at];
  const f2 = spec[(c * 4 + 2) * plane + at];
  const f3 = spec[(c * 4 + 3) * plane + at];
  const sgn = select(1, -1, ((x + y) & 1) == 1);
  const lam = P.cascades[c].choppy;
  const height = f0.x * sgn;
  const dx = f0.y * sgn * lam;
  const dz = f1.x * sgn * lam;
  const sx = f1.y * sgn;
  const sz = f2.x * sgn;
  const dxx = f2.y * sgn * lam;
  const dzz = f3.x * sgn * lam;
  const dxz = f3.y * sgn * lam;
  const jacobian = (1 + dxx) * (1 + dzz) - dxz * dxz;
  textureStore(disp, vec2u(x, y), c, vec4(dx, height, dz, jacobian));
  textureStore(slope, vec2u(x, y), c, vec4(sx, sz, 0, 0));
}

@compute([8, 8, 1])
export function foam(gid: builtin<"global_invocation_id">): void {
  const c = gid.z;
  const at = vec2u(gid.x, gid.y);
  const j = textureLoad(dispIn, at, c, 0).w;
  const prev = textureLoad(foamPrev, at, c, 0).x;
  const fresh = P.foamGain * clamp(P.foamBias - j, 0, 1);
  const next = min(prev * exp(-P.dt * P.foamDecay) + fresh, 4);
  textureStore(foamNext, at, c, vec4(next, 0, 0, 0));
}
