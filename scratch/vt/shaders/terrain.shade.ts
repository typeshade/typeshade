"use typeshade";

interface Globals {
  viewProj: mat4;
  virtualSize: vec4;
  atlas: vec4;
  options: vec4;
}

declare const g: uniform<Globals>;
declare const pageTable: texture_2d<u32>;
declare const atlasTexture: texture_2d_array<f32>;
declare const atlasSampler: sampler;

interface VsOut {
  pos: builtin<"position">;
  uv: vec2;
}

function cornerX(vi: u32): f32 {
  return f32(vi == 1 || vi == 4 || vi == 5);
}

function cornerY(vi: u32): f32 {
  return f32(vi == 2 || vi == 3 || vi == 5);
}

@vertex
export function vs(vi: builtin<"vertex_index">): VsOut {
  const uv = vec2(cornerX(vi), cornerY(vi));
  const world = (uv - 0.5) * g.options.y;
  return { pos: g.viewProj * vec4(world.x, 0., world.y, 1.), uv };
}

function footprintLod(uv: vec2, scale: f32): f32 {
  const dx = dpdx(uv * g.virtualSize.xy) * scale;
  const dy = dpdy(uv * g.virtualSize.xy) * scale;
  const lx = dot(dx, dx);
  const ly = dot(dy, dy);
  const major = sqrt(max(lx, ly));
  const minor = sqrt(max(min(lx, ly), 1e-8));
  const ratio = min(major / minor, g.options.w);
  return log2(max(major / ratio, 1e-4));
}

function levelSize(level: i32): f32 {
  return max(g.virtualSize.x / f32(1 << u32(level)), 1.);
}

@fragment
export function fsFeedback(vo: VsOut): vec4u {
  const lod = clamp(footprintLod(vo.uv, g.options.z), 0., g.virtualSize.z - 1.);
  const level = i32(floor(lod));
  const tiles = levelSize(level) / g.atlas.w;
  const tile = vec2i(clamp(floor(vo.uv * tiles), vec2(0.), vec2(tiles - 1.)));
  return vec4u(u32(tile.x), u32(tile.y), u32(level), 1);
}

function sampleResident(uv: vec2, wanted: i32, ddx: vec2, ddy: vec2): vec4 {
  const last = i32(g.virtualSize.z) - 1;
  let level = wanted;
  let slot = textureLoad(pageTable, vec2i(0, 0), last);
  for (let l = wanted; l <= last; l++) {
    const tiles = levelSize(l) / g.atlas.w;
    const tile = vec2i(clamp(floor(uv * tiles), vec2(0.), vec2(tiles - 1.)));
    const entry = textureLoad(pageTable, tile, l);
    if (entry.w != 0) {
      slot = entry;
      level = l;
      break;
    }
  }
  const size = levelSize(level);
  const texel = uv * size;
  const tiles = size / g.atlas.w;
  const tile = clamp(floor(uv * tiles), vec2(0.), vec2(tiles - 1.));
  const local = texel - tile * g.atlas.w;
  const origin = vec2(f32(slot.x), f32(slot.y)) * g.atlas.y + g.atlas.z;
  const atlasUv = (origin + local) / g.atlas.x;
  const scale = size / g.atlas.x;
  const color = textureSampleGrad(atlasTexture, atlasSampler, atlasUv, i32(slot.z), ddx * scale, ddy * scale);
  if (g.options.x > 0.5) {
    const hue = f32(level) / max(g.virtualSize.z - 1., 1.);
    const tint = vec3(1. - hue, 0.2 + 0.6 * sin(hue * 3.1416), hue);
    const fallback = f32(level) > f32(wanted);
    return vec4(mix(tint, vec3(1., 0., 1.), f32(fallback) * 0.6) * (0.55 + 0.45 * color.r), 1.);
  }
  return vec4(color.rgb, 1.);
}

@fragment
export function fsColor(vo: VsOut): vec4 {
  const lod = clamp(footprintLod(vo.uv, 1.), 0., g.virtualSize.z - 1.);
  const base = floor(lod);
  const last = i32(g.virtualSize.z) - 1;
  const ddx = dpdx(vo.uv * g.virtualSize.xy);
  const ddy = dpdy(vo.uv * g.virtualSize.xy);
  const nearer = sampleResident(vo.uv, i32(base), ddx / g.virtualSize.x, ddy / g.virtualSize.x);
  const farther = sampleResident(vo.uv, min(i32(base) + 1, last), ddx / g.virtualSize.x, ddy / g.virtualSize.x);
  return mix(nearer, farther, lod - base);
}
