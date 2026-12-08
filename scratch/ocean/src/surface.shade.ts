"use typeshade";

const PI: f32 = 3.14159265358979;

class Cascade {
  length: f32;
  fade: f32;
  slopeFade: f32;
  foamWeight: f32;
}

class View {
  viewProj: mat4;
  invViewProj: mat4;
  camera: vec3;
  time: f32;
  sunDir: vec3;
  horizon: f32;
  grid: vec2;
  turbidity: f32;
  exposure: f32;
  cascades: array<Cascade, 3>;
}

declare const V: uniform<View>;
declare const disp: texture_2d_array<f32>;
declare const slope: texture_2d_array<f32>;
declare const foam: texture_2d_array<f32>;
declare const smp: sampler;

interface WaterVarying {
  pos: builtin<"position">;
  ground: vec2;
  world: vec3;
  distance: f32;
}

function groundPoint(ndc: vec2): vec3 {
  const near = V.invViewProj * vec4(ndc.x, ndc.y, 0, 1);
  const far = V.invViewProj * vec4(ndc.x, ndc.y, 1, 1);
  const a = near.xyz / near.w;
  const b = far.xyz / far.w;
  const dir = b - a;
  const t = -a.y / min(dir.y, -1e-4);
  return a + dir * t;
}

function cascadeWeight(c: u32, d: f32): f32 {
  return 1 - smoothstep(V.cascades[c].fade * 0.5, V.cascades[c].fade, d);
}

@vertex
export function vs(vi: builtin<"vertex_index">): WaterVarying {
  const quad = vi / 6;
  const corner = vi % 6;
  const cx = f32(quad % u32(V.grid.x) + u32(corner == 1 || corner == 3 || corner == 4));
  const cy = f32(quad / u32(V.grid.x) + u32(corner == 2 || corner == 4 || corner == 5));
  const u = cx / V.grid.x;
  const v = cy / V.grid.y;
  const ndc = vec2(u * 2.6 - 1.3, mix(-2.2, V.horizon, v));
  const g = groundPoint(ndc);
  const d = distance(g, V.camera);
  let offset = vec3(0, 0, 0);
  for (let c: u32 = 0; c < 3; c++) {
    const s = textureSampleLevel(disp, smp, g.xz / V.cascades[c].length, c, 0);
    offset += s.xyz * cascadeWeight(c, d);
  }
  const world = vec3(g.x + offset.x, offset.y, g.z + offset.z);
  return { pos: V.viewProj * vec4(world, 1), ground: g.xz, world, distance: d };
}

function skyColor(dir: vec3): vec3 {
  const sun = V.sunDir;
  const cosGamma = dot(dir, sun);
  const up = max(dir.y, 0.0);
  const zenith = vec3(0.05, 0.14, 0.42) * (1.4 - 0.05 * V.turbidity);
  const horizon = vec3(0.42, 0.58, 0.82) + vec3(0.18, 0.08, -0.05) * (V.turbidity * 0.05);
  const base = mix(horizon, zenith, up ** 0.4);
  const sunHeight = clamp(sun.y, 0, 1);
  const warm = vec3(1.0, 0.55, 0.28);
  const dusk = 1 - smoothstep(0.0, 0.35, sunHeight);
  const glow = (1 + cosGamma) * 0.5;
  const tint = mix(vec3(1, 1, 1), warm, dusk * glow ** 4);
  const mie = vec3(1.0, 0.85, 0.65) * (0.25 * glow ** 24 + 1.4 * glow ** 256);
  const disc = smoothstep(0.99985, 0.99995, cosGamma) * 30;
  const day = 0.15 + 0.85 * smoothstep(-0.12, 0.25, sun.y);
  return (base * tint + mie + vec3(1, 0.95, 0.85) * disc) * day;
}

@vertex
export function skyVs(vi: builtin<"vertex_index">): vec4 {
  const x = f32(vi & 1) * 4 - 1;
  const y = f32(vi >> 1) * 4 - 1;
  return vec4(x, y, 1, 1);
}

function viewDir(p: vec2): vec3 {
  const ndc = vec2(p.x / V.grid.x * 2 - 1, 1 - p.y / V.grid.y * 2);
  const near = V.invViewProj * vec4(ndc.x, ndc.y, 0, 1);
  const far = V.invViewProj * vec4(ndc.x, ndc.y, 1, 1);
  return normalize(far.xyz / far.w - near.xyz / near.w);
}

@fragment
export function skyFs(p: builtin<"position">): vec4 {
  return vec4(tonemap(skyColor(viewDir(p.xy)) * V.exposure), 1);
}

function tonemap(c: vec3): vec3 {
  const a = c * (c * 2.51 + 0.03);
  const b = c * (c * 2.43 + 0.59) + 0.14;
  return clamp(a / b, vec3(0), vec3(1)) ** vec3(1 / 2.2);
}

function ggx(nh: f32, rough: f32): f32 {
  const a2 = rough * rough * rough * rough;
  const d = nh * nh * (a2 - 1) + 1;
  return a2 / (PI * d * d);
}

@fragment
export function fs(w: WaterVarying): vec4 {
  const dist = w.distance;
  if (V.turbidity < 0) {
    return vec4(fract(w.ground / 10), fract(dist / 100), 1);
  }
  let sx = 0.0;
  let sz = 0.0;
  let foamAmount = 0.0;
  for (let c: u32 = 0; c < 3; c++) {
    const uv = w.ground / V.cascades[c].length;
    const wt = cascadeWeight(c, dist);
    const sl = textureSample(slope, smp, uv, c);
    const slopeW = 1 - smoothstep(V.cascades[c].slopeFade * 0.4, V.cascades[c].slopeFade, dist);
    sx += sl.x * slopeW;
    sz += sl.y * slopeW;
    foamAmount += textureSample(foam, smp, uv, c).x * wt * V.cascades[c].foamWeight;
  }
  const n = normalize(vec3(-sx, 1, -sz));
  const toEye = normalize(V.camera - w.world);
  const nv = clamp(dot(n, toEye), 0.001, 1);
  const fresnel = 0.02 + 0.98 * (1 - nv) ** 5;
  let refl = reflect(-toEye, n);
  refl = vec3(refl.x, abs(refl.y), refl.z);
  const sky = skyColor(refl);
  const sun = V.sunDir;
  const sunTint = vec3(1.0, 0.92, 0.78) * smoothstep(-0.05, 0.2, sun.y) * 8;
  const slopeVariance = (sx * sx + sz * sz) * 0.5;
  const rough = clamp(0.04 + sqrt(slopeVariance) * 0.5 + dist * 0.00004, 0.04, 0.6);
  const half = normalize(sun + toEye);
  const nh = clamp(dot(n, half), 0, 1);
  const nl = clamp(dot(n, sun), 0, 1);
  const specular = ggx(nh, rough) * fresnel * nl * sunTint;
  const deep = vec3(0.004, 0.03, 0.055);
  const shallow = vec3(0.02, 0.11, 0.13);
  const crest = clamp(w.world.y * 0.45 + 0.35, 0, 1);
  const body = mix(deep, shallow, crest * 0.6 + (1 - nv) * 0.25);
  const sunVis = clamp(sun.y * 3, 0, 1);
  const sssAngle = clamp(dot(toEye, -(sun + n * 0.4)), 0, 1);
  const sss = (sssAngle ** 4) * crest * crest * vec3(0.04, 0.35, 0.25) * sunVis;
  let color = body * (0.35 + 0.65 * sunVis) + sss + sky * fresnel + vec3(specular);
  const foamLit = vec3(0.9, 0.93, 0.95) * (0.25 + 0.75 * nl * clamp(sun.y * 3, 0, 1) + 0.15);
  const foamMix = clamp(foamAmount, 0, 1);
  color = mix(color, foamLit, foamMix * 0.9);
  const fog = 1 - exp(-dist * 0.00045);
  const horizonSky = skyColor(normalize(vec3(toEye.x * -1, 0.02, toEye.z * -1)));
  color = mix(color, horizonSky, fog);
  return vec4(tonemap(color * V.exposure), 1);
}
