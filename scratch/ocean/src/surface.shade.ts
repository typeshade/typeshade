"use typeshade";

import { terrainHeight, rockHeight } from "./terrain.shade.ts";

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
  screen: vec2;
  terrainRect: vec4;
  terrainGrid: vec2;
  cascades: array<Cascade, 3>;
}

declare const V: uniform<View>;
declare const disp: texture_2d_array<f32>;
declare const slope: texture_2d_array<f32>;
declare const foam: texture_2d_array<f32>;
declare const smp: sampler;
declare const sceneColor: texture_2d<f32>;
declare const sceneDepth: texture_2d<f32>;

interface SceneOut {
  color: vec4;
  depth: f32;
}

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

function waveScale(depth: f32): f32 {
  return sqrt(smoothstep(0, 6, depth));
}

function swashLevel(depth: f32): f32 {
  const d = max(depth, 0);
  const phase = d / 20 + V.time / 6.5;
  return 0.55 * exp(-d / 5) * (0.5 + 0.5 * sin(2 * PI * phase));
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
  const depth = -terrainHeight(g.xz);
  const a = waveScale(depth);
  const world = vec3(g.x + offset.x * a, offset.y * a + swashLevel(depth), g.z + offset.z * a);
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
  const ndc = vec2(p.x / V.screen.x * 2 - 1, 1 - p.y / V.screen.y * 2);
  const near = V.invViewProj * vec4(ndc.x, ndc.y, 0, 1);
  const far = V.invViewProj * vec4(ndc.x, ndc.y, 1, 1);
  return normalize(far.xyz / far.w - near.xyz / near.w);
}

@fragment
export function skyFs(p: builtin<"position">): SceneOut {
  return { color: vec4(skyColor(viewDir(p.xy)), 1), depth: 1 };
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


function slopeAt(p: vec2, depth: f32): vec2 {
  let sum = vec2(0, 0);
  for (let c: u32 = 0; c < 3; c++) {
    const sl = textureSample(slope, smp, p / V.cascades[c].length, c);
    sum += sl.xy;
  }
  return sum * waveScale(depth);
}

function causticAt(bed: vec3, depth: f32): f32 {
  const sun = V.sunDir;
  const h = sun.xz / 1.33;
  const ry = sqrt(max(1 - dot(h, h), 0.05));
  const surface = bed.xz + h * (depth / ry);
  const e = 0.2;
  const sxp = slopeAt(surface + vec2(e, 0), depth);
  const sxm = slopeAt(surface - vec2(e, 0), depth);
  const szp = slopeAt(surface + vec2(0, e), depth);
  const szm = slopeAt(surface - vec2(0, e), depth);
  const k = 0.55 * depth;
  const dsxdx = (sxp.x - sxm.x) / (2 * e);
  const dsxdz = (szp.x - szm.x) / (2 * e);
  const dszdx = (sxp.y - sxm.y) / (2 * e);
  const dszdz = (szp.y - szm.y) / (2 * e);
  const det = (1 - k * dsxdx) * (1 - k * dszdz) - k * k * dsxdz * dszdx;
  const focus = clamp(1 / max(abs(det), 0.15), 0, 5);
  return focus * exp(-depth * 0.16);
}

interface TerrainVarying {
  pos: builtin<"position">;
  world: vec3;
}

@vertex
export function terrainVs(vi: builtin<"vertex_index">): TerrainVarying {
  const quad = vi / 6;
  const corner = vi % 6;
  const gx = u32(V.terrainGrid.x);
  const ix = f32(quad % gx + u32(corner == 1 || corner == 3 || corner == 4));
  const iz = f32(quad / gx + u32(corner == 2 || corner == 4 || corner == 5));
  const x = mix(V.terrainRect.x, V.terrainRect.z, ix / V.terrainGrid.x);
  const z = mix(V.terrainRect.y, V.terrainRect.w, iz / V.terrainGrid.y);
  const world = vec3(x, terrainHeight(vec2(x, z)), z);
  return { pos: V.viewProj * vec4(world, 1), world };
}

@fragment
export function terrainFs(t: TerrainVarying): SceneOut {
  const p = t.world.xz;
  const e = 0.4;
  const hx = terrainHeight(p + vec2(e, 0)) - terrainHeight(p - vec2(e, 0));
  const hz = terrainHeight(p + vec2(0, e)) - terrainHeight(p - vec2(0, e));
  const n = normalize(vec3(-hx, 2 * e, -hz));
  const sun = V.sunDir;
  const sunVis = clamp(sun.y * 3, 0, 1);
  const rock = clamp(rockHeight(p) * 0.9 - 0.25, 0, 1);
  const grain = 0.5 + 0.5 * sin(p.x * 3.1 + sin(p.y * 2.3) * 2) * sin(p.y * 2.7);
  const sand = mix(vec3(0.72, 0.62, 0.43), vec3(0.8, 0.7, 0.5), grain);
  const stone = mix(vec3(0.16, 0.15, 0.14), vec3(0.3, 0.28, 0.25), grain);
  const wet = 1 - smoothstep(0.0, 0.7, t.world.y);
  const albedo = mix(sand * (1 - 0.45 * wet), stone, rock);
  const nl = clamp(dot(n, sun), 0, 1);
  let light = vec3(1.0, 0.92, 0.78) * nl * sunVis * 0.8 + vec3(0.28, 0.38, 0.55) * (0.35 + 0.65 * sunVis) * 0.5;
  const depth = swashLevel(-t.world.y) - t.world.y;
  const caustic = causticAt(t.world, max(depth, 0.05));
  light += vec3(1.0, 0.95, 0.85) * (caustic ** 1.6) * nl * sunVis * 0.9 * select(0.0, 1.0, depth > 0);
  return { color: vec4(albedo * light, 1), depth: t.pos.z };
}

@fragment
export function blitFs(p: builtin<"position">): vec4 {
  return vec4(tonemap(textureLoad(sceneColor, vec2i(p.xy), 0).rgb * V.exposure), 1);
}

function unproject(px: vec2i, depth: f32): vec3 {
  const ndc = vec2((f32(px.x) + 0.5) / V.screen.x * 2 - 1, 1 - (f32(px.y) + 0.5) / V.screen.y * 2);
  const q = V.invViewProj * vec4(ndc.x, ndc.y, depth, 1);
  return q.xyz / q.w;
}

@fragment
export function fs(w: WaterVarying): vec4 {
  const dist = w.distance;
  let sx = 0.0;
  let sz = 0.0;
  let foamAmount = 0.0;
  const groundDepth = -terrainHeight(w.ground);
  const atten = waveScale(groundDepth);
  for (let c: u32 = 0; c < 3; c++) {
    const uv = w.ground / V.cascades[c].length;
    const wt = cascadeWeight(c, dist);
    const sl = textureSample(slope, smp, uv, c);
    const slopeW = 1 - smoothstep(V.cascades[c].slopeFade * 0.4, V.cascades[c].slopeFade, dist);
    sx += sl.x * slopeW * atten;
    sz += sl.y * slopeW * atten;
    foamAmount += textureSample(foam, smp, uv, c).x * wt * V.cascades[c].foamWeight * atten;
  }
  const n = normalize(vec3(-sx, 1, -sz));
  const toEye = normalize(V.camera - w.world);
  const nv = clamp(dot(n, toEye), 0.001, 1);
  const fresnel = 0.02 + 0.98 * (1 - nv) ** 5;
  let refl = reflect(-toEye, n);
  refl = vec3(refl.x, abs(refl.y), refl.z);
  const sky = skyColor(refl);
  const sun = V.sunDir;
  const sunVis = clamp(sun.y * 3, 0, 1);
  const sunTint = vec3(1.0, 0.92, 0.78) * smoothstep(-0.05, 0.2, sun.y) * 8;
  const slopeVariance = (sx * sx + sz * sz) * 0.5;
  const rough = clamp(0.04 + sqrt(slopeVariance) * 0.5 + dist * 0.00004, 0.04, 0.6);
  const half = normalize(sun + toEye);
  const nh = clamp(dot(n, half), 0, 1);
  const nl = clamp(dot(n, sun), 0, 1);
  const specular = ggx(nh, rough) * fresnel * nl * sunTint;

  const px = vec2i(w.pos.xy);
  const sceneAt = textureLoad(sceneColor, px, 0).rgb;
  const bedDepth = textureLoad(sceneDepth, px, 0).x;
  if (V.turbidity < 0) {
    return vec4(tonemap(sceneAt * V.exposure), 1);
  }
  const waterDistance = distance(w.world, V.camera);
  const isSky = bedDepth > 0.99999;
  const bedWorld = unproject(px, bedDepth);
  if (!isSky && distance(bedWorld, V.camera) < waterDistance) {
    return vec4(tonemap(sceneAt * V.exposure), 1);
  }

  const rawThickness = select(distance(bedWorld, w.world), 60, isSky);
  const lens = n.xz * 36 * clamp(rawThickness / 3, 0, 1);
  const shifted = clamp(px + vec2i(i32(lens.x), i32(lens.y)), vec2i(0, 0), vec2i(i32(V.screen.x) - 1, i32(V.screen.y) - 1));
  const shiftedDepth = textureLoad(sceneDepth, shifted, 0).x;
  const shiftedSky = shiftedDepth > 0.99999;
  const shiftedWorld = unproject(shifted, shiftedDepth);
  const useShift = shiftedSky || distance(shiftedWorld, V.camera) >= waterDistance;
  const seen = select(sceneAt, textureLoad(sceneColor, shifted, 0).rgb, useShift);
  const seenWorld = select(bedWorld, shiftedWorld, useShift);
  const seenSky = select(isSky, shiftedSky, useShift);
  const thickness = select(distance(seenWorld, w.world), 60, seenSky);

  const crest = clamp(w.world.y * 0.45 + 0.35, 0, 1);
  const deep = vec3(0.004, 0.03, 0.055);
  const shallow = vec3(0.02, 0.11, 0.13);
  const body = mix(deep, shallow, crest * 0.6 + (1 - nv) * 0.25);
  const sssAngle = clamp(dot(toEye, -(sun + n * 0.4)), 0, 1);
  const sss = (sssAngle ** 4) * crest * crest * vec3(0.04, 0.35, 0.25) * sunVis;
  const inScatter = body * (0.35 + 0.65 * sunVis) + sss;
  const absorb = exp(-thickness * vec3(0.55, 0.11, 0.06));
  const through = seen * absorb + inScatter * (vec3(1, 1, 1) - absorb);
  let color = through * (1 - fresnel) + sky * fresnel + vec3(specular);

  const waterlineFoam = exp(-thickness / 0.3) * select(0.0, 1.0, !seenSky);
  const breakerFoam = exp(-max(groundDepth, 0) / 0.45) * smoothstep(-0.2, 0.3, groundDepth) * 0.9;
  const noise = textureSample(foam, smp, w.ground / 15, 2).x + textureSample(foam, smp, w.ground / 100, 1).x;
  foamAmount += (waterlineFoam + breakerFoam) * (0.5 + noise);
  const foamLit = vec3(0.9, 0.93, 0.95) * (0.25 + 0.75 * nl * sunVis + 0.15);
  color = mix(color, foamLit, clamp(foamAmount, 0, 1) * 0.9);
  const fog = 1 - exp(-dist * 0.00045);
  const horizonSky = skyColor(normalize(vec3(toEye.x * -1, 0.02, toEye.z * -1)));
  color = mix(color, horizonSky, fog);
  const edge = smoothstep(0.0, 0.12, select(rawThickness, 60, isSky));
  color = mix(sceneAt, color, edge);
  return vec4(tonemap(color * V.exposure), 1);
}
