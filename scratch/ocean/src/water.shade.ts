"use typeshade";

import { V, viewDir, unproject, gridCorner } from "./frame.shade.ts";
import { terrainSample } from "./terrain.shade.ts";
import { skyRadiance } from "./sky.shade.ts";
import { shoreLevel } from "./shore.shade.ts";

const PI: f32 = 3.14159265358979;

declare const disp: texture_2d_array<f32>;
declare const slope: texture_2d_array<f32>;
declare const foam: texture_2d_array<f32>;
declare const smp: sampler;
declare const sceneColor: texture_2d<f32>;
declare const sceneDepth: texture_2d<f32>;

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

function cascadeWeight(c: u32, d: f32): f32 {
  return 1 - smoothstep(V.cascades[c].fade * 0.5, V.cascades[c].fade, d);
}

@vertex
export function vs(vi: builtin<"vertex_index">): WaterVarying {
  const uv = gridCorner(vi, u32(V.grid.x)) / V.grid;
  const ndc = vec2(uv.x * 2.6 - 1.3, mix(-2.2, V.horizon, uv.y));
  const g = groundPoint(ndc);
  const d = distance(g, V.camera);
  let offset = vec3(0, 0, 0);
  for (let c: u32 = 0; c < 3; c++) {
    const s = textureSampleLevel(disp, smp, g.xz / V.cascades[c].length, c, 0);
    offset += s.xyz * cascadeWeight(c, d);
  }
  const t = terrainSample(g.xz);
  const a = waveScale(-t.x);
  const world = vec3(g.x + offset.x * a, offset.y * a + shoreLevel(g.xz, max(-t.z, 0)), g.z + offset.z * a);
  return { pos: V.viewProj * vec4(world, 1), ground: g.xz, world, distance: d };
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

@vertex
export function skyVsW(vi: builtin<"vertex_index">): vec4 {
  return vec4(f32(vi & 1) * 4 - 1, f32(vi >> 1) * 4 - 1, 1, 1);
}

@fragment
export function blitFs(p: builtin<"position">): vec4 {
  return vec4(tonemap(textureLoad(sceneColor, vec2i(p.xy), 0).rgb * V.exposure), 1);
}

@fragment
export function fs(w: WaterVarying): vec4 {
  const dist = w.distance;
  let sx = 0.0;
  let sz = 0.0;
  let foamAmount = 0.0;
  const groundDepth = -terrainSample(w.ground).x;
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
  const sky = skyRadiance(refl);
  const sun = V.sunDir;
  const sunVis = clamp(sun.y * 3, 0, 1);
  const half = normalize(sun + toEye);
  const rough = clamp(0.04 + sqrt((sx * sx + sz * sz) * 0.5) * 0.5 + dist * 0.00004, 0.04, 0.6);
  const specular = ggx(clamp(dot(n, half), 0, 1), rough) * fresnel * clamp(dot(n, sun), 0, 1) * 8 * sunVis;

  const px = vec2i(w.pos.xy);
  const sceneAt = textureLoad(sceneColor, px, 0).rgb;
  const bedDepth = textureLoad(sceneDepth, px, 0).x;
  const waterDistance = distance(w.world, V.camera);
  const isSky = bedDepth > 0.99999;
  const bedWorld = unproject(px, bedDepth);
  if (V.waterOff > 0 || (!isSky && distance(bedWorld, V.camera) < waterDistance)) {
    return vec4(tonemap(sceneAt * V.exposure), 1);
  }
  const thickness = select(distance(bedWorld, w.world), 60, isSky);
  const body = vec3(0.004, 0.03, 0.055) * (0.35 + 0.65 * sunVis);
  const absorb = exp(-thickness * vec3(0.55, 0.11, 0.06));
  const through = sceneAt * absorb + body * (vec3(1, 1, 1) - absorb);
  let color = through * (1 - fresnel) + sky * fresnel + vec3(specular);
  color = mix(color, vec3(0.9, 0.93, 0.95) * (0.4 + 0.6 * sunVis), clamp(foamAmount, 0, 1) * 0.9);
  const edge = smoothstep(0.0, 0.06, thickness);
  color = mix(sceneAt, color, edge);
  return vec4(tonemap(color * V.exposure), 1);
}
