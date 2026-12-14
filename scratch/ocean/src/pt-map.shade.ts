"use typeshade";

export class MapInfo {
  origin: vec2;
  texel: f32;
  size: u32;
  levels: u32;
}

export declare const Q: uniform<MapInfo>;
export declare const mapTex: texture_2d_array<f32>;
export declare const pyrTex: texture_2d<f32>;

export function inMap(x: vec2): bool {
  const u = (x - Q.origin) / Q.texel;
  const edge = f32(Q.size) - 1;
  return Q.size > 0 && u.x >= 1 && u.y >= 1 && u.x < edge && u.y < edge;
}

function mapTexel(i: u32, j: u32): vec4 {
  const rows = Q.size / 8;
  return textureLoad(mapTex, vec2u(i, j % rows), j / rows, 0);
}

export function mapSample(x: vec2): vec4 {
  const u = (x - Q.origin) / Q.texel - 0.5;
  const f = floor(u);
  const w = u - f;
  const i = u32(f.x);
  const j = u32(f.y);
  const a = mapTexel(i, j);
  const b = mapTexel(i + 1, j);
  const c = mapTexel(i, j + 1);
  const d = mapTexel(i + 1, j + 1);
  return mix(mix(a, b, w.x), mix(c, d, w.x), w.y);
}

export function pyramidRange(level: u32, cell: vec2u): vec2 {
  const offset = Q.size - (Q.size >> (level - 1));
  return textureLoad(pyrTex, vec2u(offset + cell.x, cell.y), 0).xy;
}

const EPS: f32 = 0.02;

function exitAlong(u: f32, rate: f32, cell: f32, span: f32): f32 {
  const edge = (cell + step(0, rate)) * span;
  return select(1e9, (edge - u) / rate, abs(rate) > 1e-9);
}

export function leapOver(o: vec3, d: vec3, t: f32, fromWater: bool): f32 {
  const p = o + d * t;
  if (!inMap(p.xz)) {
    return 0.0;
  }
  const u = (p.xz - Q.origin) / Q.texel;
  const rate = d.xz / Q.texel;
  let best = 0.0;
  for (let k: u32 = 1; k <= Q.levels; k++) {
    const span = 2.0 ** f32(k);
    const cell = floor(u / span);
    const exit = min(exitAlong(u.x, rate.x, cell.x, span), exitAlong(u.y, rate.y, cell.y, span));
    const end = p.y + d.y * exit;
    const range = pyramidRange(k, vec2u(u32(cell.x), u32(cell.y)));
    const clear = select(min(p.y, end) > range.y + EPS, max(p.y, end) < range.x - EPS, fromWater);
    if (!clear) {
      break;
    }
    best = exit + 0.001 * Q.texel;
  }
  return best;
}
