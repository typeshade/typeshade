"use typeshade";

const NT: u32 = 512;
const NI: i32 = 512;
const PI: f32 = 3.14159265358979;
const NO_SEED: f32 = -1e6;

class Gen {
  cell: f32;
  seed: f32;
  dt: f32;
  rain: f32;
  pipeArea: f32;
  gravity: f32;
  capacity: f32;
  dissolve: f32;
  deposit: f32;
  evaporation: f32;
  minSin: f32;
  maxErodeDepth: f32;
  talus: f32;
  thermalRate: f32;
  deanA: f32;
  closureDepth: f32;
  foreshoreSlope: f32;
  bermHeight: f32;
  beachWidth: f32;
  jump: f32;
  tick: f32;
  ridgeH: f32;
  ridgeOffset: f32;
  ridgeGain: f32;
  lacunarity: f32;
  islandRadius: f32;
  peak: f32;
  shelfDepth: f32;
}

declare const G: uniform<Gen>;
declare const bed: storage<array<f32>, "read_write">;
declare const water: storage<array<f32>, "read_write">;
declare const sed: storage<array<f32>, "read_write">;
declare const sedNext: storage<array<f32>, "read_write">;
declare const pipes: storage<array<vec4>, "read_write">;
declare const vel: storage<array<vec4>, "read_write">;
declare const slide: storage<array<vec4>, "read_write">;
declare const mat: storage<array<vec4>, "read_write">;
declare const jfaIn: storage<array<vec2>, "read_write">;
declare const jfaOut: storage<array<vec2>, "read_write">;
declare const terrainOut: texture_storage_2d<"rgba16float", "write">;

function at(x: i32, y: i32): u32 {
  return u32(clamp(y, 0, NI - 1)) * NT + u32(clamp(x, 0, NI - 1));
}

function inside(x: i32, y: i32): bool {
  return x >= 0 && y >= 0 && x < NI && y < NI;
}

function hash32(x: u32): u32 {
  const a = (x ^ (x >> 16)) * 0x85ebca77;
  const b = (a ^ (a >> 13)) * 0xc2b2ae3d;
  return b ^ (b >> 16);
}

function gradient(p: vec2i): vec2 {
  const h = hash32(u32(p.x) * 0x9e3779b1 + hash32(u32(p.y) + u32(G.seed)));
  const a = (f32(h >> 8) + 0.5) * 5.9604644775390625e-8 * 2 * PI;
  return vec2(cos(a), sin(a));
}

function gnoise(p: vec2): f32 {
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

function fbm(p: vec2, octaves: i32): f32 {
  let sum = 0.0;
  let amp = 0.5;
  let q = p;
  for (let o = 0; o < octaves; o++) {
    sum += amp * gnoise(q);
    q = q * G.lacunarity + vec2(17.3, 9.1);
    amp *= 0.5;
  }
  return sum;
}

function ridged(p: vec2, octaves: i32): f32 {
  let q = p;
  let signal = G.ridgeOffset - abs(gnoise(q));
  signal *= signal;
  let result = signal;
  let weight = 1.0;
  let freq = 1.0;
  for (let o = 1; o < octaves; o++) {
    q = q * G.lacunarity + vec2(5.2, 1.3);
    freq *= G.lacunarity;
    weight = clamp(signal * G.ridgeGain, 0, 1);
    signal = G.ridgeOffset - abs(gnoise(q));
    signal *= signal * weight;
    result += signal * freq ** -G.ridgeH;
  }
  return result;
}

function worldOf(x: i32, y: i32): vec2 {
  return (vec2(f32(x), f32(y)) + 0.5 - f32(NI) * 0.5) * G.cell;
}

@compute([8, 8, 1])
export function baseTerrain(gid: builtin<"global_invocation_id">): void {
  const x = i32(gid.x);
  const y = i32(gid.y);
  const p = worldOf(x, y);
  const warp = vec2(fbm(p / 600 + vec2(3.1, 7.7), 4), fbm(p / 600 + vec2(11.9, 2.3), 4));
  const q = p + warp * 520;
  const r = length(q) / G.islandRadius;
  const land = 1 - smoothstep(0.25, 1.0, r);
  const ridge = ridged(q / 520 + vec2(40, 40), 7);
  const rough = fbm(q / 160, 5);
  const above = G.peak * land ** 1.6 * (0.18 + 0.55 * ridge) + 16 * rough * land;
  const shore = smoothstep(1.0, 1.9, r);
  const below = -G.shelfDepth * shore ** 0.8 + 3 * rough * shore;
  const i = at(x, y);
  bed[i] = above + below - 1.2 * smoothstep(0.9, 1.05, r);
  water[i] = 0;
  sed[i] = 0;
  sedNext[i] = 0;
  pipes[i] = vec4(0, 0, 0, 0);
  vel[i] = vec4(0, 0, 0, 0);
  slide[i] = vec4(0, 0, 0, 0);
  mat[i] = vec4(0, 0, 0, 0);
}

function rainAt(x: i32, y: i32): f32 {
  const p = worldOf(x, y) / 220 + vec2(G.tick * 0.37, G.tick * -0.21);
  return G.dt * G.rain * max(0.5 + 1.6 * gnoise(p), 0);
}

function surfaceAt(x: i32, y: i32): f32 {
  const i = at(x, y);
  const b = bed[i];
  return max(b + water[i] + rainAt(x, y), 0);
}

@compute([8, 8, 1])
export function flux(gid: builtin<"global_invocation_id">): void {
  const x = i32(gid.x);
  const y = i32(gid.y);
  const i = at(x, y);
  const depth = water[i] + rainAt(x, y);
  const h = surfaceAt(x, y);
  const k = (G.dt * G.pipeArea * G.gravity) / G.cell;
  const drop = vec4(h - surfaceAt(x - 1, y), h - surfaceAt(x + 1, y), h - surfaceAt(x, y - 1), h - surfaceAt(x, y + 1));
  const open = vec4(f32(x > 0), f32(x < NI - 1), f32(y > 0), f32(y < NI - 1));
  const f = max(pipes[i] + drop * k, vec4(0, 0, 0, 0)) * open;
  const total = f.x + f.y + f.z + f.w;
  const scale = min(1, (depth * G.cell * G.cell) / (max(total, 1e-9) * G.dt));
  pipes[i] = f * scale;
}

function pipeOr0(x: i32, y: i32): vec4 {
  return pipes[at(x, y)] * f32(inside(x, y));
}

@compute([8, 8, 1])
export function flow(gid: builtin<"global_invocation_id">): void {
  const x = i32(gid.x);
  const y = i32(gid.y);
  const i = at(x, y);
  const f = pipes[i];
  const l = pipeOr0(x - 1, y);
  const r = pipeOr0(x + 1, y);
  const t = pipeOr0(x, y - 1);
  const b = pipeOr0(x, y + 1);
  const d1 = water[i] + rainAt(x, y);
  const volume = G.dt * (l.y + r.x + t.w + b.z - (f.x + f.y + f.z + f.w));
  const d2 = max(d1 + volume / (G.cell * G.cell), 0);
  const mean = max(0.5 * (d1 + d2), 0.01);
  const wx = 0.5 * (l.y - f.x + f.y - r.x);
  const wy = 0.5 * (t.w - f.z + f.w - b.z);
  let v = vec2(wx, wy) / (G.cell * mean);
  const limit = (0.5 * G.cell) / G.dt;
  const speed = length(v);
  v = v * (min(speed, limit) / max(speed, 1e-6));
  const gx = (bed[at(x + 1, y)] - bed[at(x - 1, y)]) / (2 * G.cell);
  const gy = (bed[at(x, y + 1)] - bed[at(x, y - 1)]) / (2 * G.cell);
  const tan2 = gx * gx + gy * gy;
  const sinA = sqrt(tan2 / (1 + tan2));
  const sea = bed[i] < 0;
  vel[i] = vec4(v.x, v.y, sinA, mean);
  water[i] = select(d2, 0, sea);
}

@compute([8, 8, 1])
export function erode(gid: builtin<"global_invocation_id">): void {
  const i = at(i32(gid.x), i32(gid.y));
  const v = vel[i];
  const b = bed[i];
  const s = sed[i];
  const shallow = 1 - smoothstep(0, G.maxErodeDepth, v.w);
  const wetLand = select(1.0, 0.0, b < 0);
  const wet = smoothstep(0.01, 0.05, v.w);
  const cap = G.capacity * max(v.z, G.minSin) * length(v.xy) * max(shallow, 0.05) * wetLand * wet;
  const change = G.dt * select(-G.deposit * (s - cap), G.dissolve * (cap - s), cap > s);
  bed[i] = select(b - change, min(b - change, -0.3), b < 0);
  sed[i] = s + change;
  water[i] = water[i] * (1 - G.evaporation * G.dt);
  const m = mat[i];
  mat[i] = vec4(m.x, m.y + change, m.z, m.w + length(v.xy) * v.w);
}

@compute([8, 8, 1])
export function advect(gid: builtin<"global_invocation_id">): void {
  const x = i32(gid.x);
  const y = i32(gid.y);
  const i = at(x, y);
  const v = vel[i];
  const from = vec2(f32(x), f32(y)) - (v.xy * G.dt) / G.cell;
  const c = floor(from);
  const f = from - c;
  const cx = i32(c.x);
  const cy = i32(c.y);
  const a = mix(sed[at(cx, cy)], sed[at(cx + 1, cy)], f.x);
  const b = mix(sed[at(cx, cy + 1)], sed[at(cx + 1, cy + 1)], f.x);
  sedNext[i] = mix(a, b, f.y);
}

function slideTo(h: f32, x: i32, y: i32): f32 {
  const excess = h - bed[at(x, y)] - G.cell * G.talus;
  return max(excess, 0) * G.thermalRate * 0.125;
}

@compute([8, 8, 1])
export function thermalFlux(gid: builtin<"global_invocation_id">): void {
  const x = i32(gid.x);
  const y = i32(gid.y);
  const i = at(x, y);
  const h = bed[i];
  slide[i] = vec4(slideTo(h, x - 1, y), slideTo(h, x + 1, y), slideTo(h, x, y - 1), slideTo(h, x, y + 1));
}

function slideOr0(x: i32, y: i32): vec4 {
  return slide[at(x, y)] * f32(inside(x, y));
}

@compute([8, 8, 1])
export function thermalApply(gid: builtin<"global_invocation_id">): void {
  const x = i32(gid.x);
  const y = i32(gid.y);
  const i = at(x, y);
  const f = slide[i];
  const incoming = slideOr0(x - 1, y).y + slideOr0(x + 1, y).x + slideOr0(x, y - 1).w + slideOr0(x, y + 1).z;
  const outgoing = f.x + f.y + f.z + f.w;
  bed[i] = bed[i] + incoming - outgoing;
  const m = mat[i];
  mat[i] = vec4(m.x, m.y, m.z + incoming + outgoing, m.w);
}

function crossing(h: f32, x: i32, y: i32, dx: i32, dy: i32, best: vec2): vec2 {
  const hn = bed[at(x + dx, y + dy)];
  const centre = vec2(f32(x), f32(y));
  if (!inside(x + dx, y + dy) || (h < 0) == (hn < 0)) {
    return best;
  }
  const t = h / (h - hn);
  const p = centre + vec2(f32(dx), f32(dy)) * t;
  if (best.x == NO_SEED || distance(p, centre) < distance(best, centre)) {
    return p;
  }
  return best;
}

@compute([8, 8, 1])
export function shoreSeed(gid: builtin<"global_invocation_id">): void {
  const x = i32(gid.x);
  const y = i32(gid.y);
  const h = bed[at(x, y)];
  let best = vec2(NO_SEED, NO_SEED);
  best = crossing(h, x, y, 1, 0, best);
  best = crossing(h, x, y, -1, 0, best);
  best = crossing(h, x, y, 0, 1, best);
  best = crossing(h, x, y, 0, -1, best);
  jfaIn[at(x, y)] = best;
}

@compute([8, 8, 1])
export function shoreJump(gid: builtin<"global_invocation_id">): void {
  const x = i32(gid.x);
  const y = i32(gid.y);
  const centre = vec2(f32(x), f32(y));
  const step = i32(G.jump);
  let best = jfaIn[at(x, y)];
  let bestDistance = select(distance(best, centre), 1e9, best.x == NO_SEED);
  for (let j = -1; j <= 1; j++) {
    for (let i = -1; i <= 1; i++) {
      const nx = x + i * step;
      const ny = y + j * step;
      const candidate = jfaIn[at(nx, ny)];
      const d = distance(candidate, centre);
      if (inside(nx, ny) && candidate.x != NO_SEED && d < bestDistance) {
        best = candidate;
        bestDistance = d;
      }
    }
  }
  jfaOut[at(x, y)] = best;
}

function shoreDistance(x: i32, y: i32): f32 {
  const s = jfaIn[at(x, y)];
  return select(distance(s, vec2(f32(x), f32(y))) * G.cell, 1e5, s.x == NO_SEED);
}

@compute([8, 8, 1])
export function coast(gid: builtin<"global_invocation_id">): void {
  const x = i32(gid.x);
  const y = i32(gid.y);
  const i = at(x, y);
  const h = bed[i];
  const d = shoreDistance(x, y);
  const closure = (G.closureDepth / G.deanA) ** 1.5;
  const dean = -G.deanA * d ** (2.0 / 3.0);
  const seaWeight = 1 - smoothstep(0.55 * closure, closure, d);
  const beach = min(G.foreshoreSlope * d, G.bermHeight + 0.015 * d);
  const lowLand = 1 - smoothstep(2 * G.bermHeight, 5 * G.bermHeight, h);
  const landWeight = (1 - smoothstep(0.5 * G.beachWidth, G.beachWidth, d)) * lowLand;
  const sea = h < 0;
  const weight = select(landWeight, seaWeight, sea);
  const target = select(beach, dean, sea);
  bed[i] = mix(h, target, weight);
  const m = mat[i];
  mat[i] = vec4(weight, m.y, m.z, m.w);
}

@compute([8, 8, 1])
export function bake(gid: builtin<"global_invocation_id">): void {
  const x = i32(gid.x);
  const y = i32(gid.y);
  const i = at(x, y);
  const h = bed[i];
  const d = shoreDistance(x, y) * select(1.0, -1.0, h < 0);
  const m = mat[i];
  const loose = clamp(m.z * 0.5 + max(-m.y, 0) * 0.5, 0, 1);
  textureStore(terrainOut, vec2u(gid.xy), vec4(h, max(m.x, loose), d, m.w));
}
