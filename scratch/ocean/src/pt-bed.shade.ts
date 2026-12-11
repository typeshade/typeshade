"use typeshade";

import { V } from "./frame.shade.ts";
import { terrainSample, terrainNormal, bedHeight } from "./terrain.shade.ts";
import { fbm, gnoise } from "./noise.shade.ts";
import { R } from "./pt-ref.shade.ts";

const PI: f32 = 3.14159265358979;

class Materials {
  sand: vec3;
  wetFactor: f32;
  rock: vec3;
  rockSlope: f32;
  grass: vec3;
  grassLine: f32;
  soil: vec3;
  cell: f32;
}

declare const M: uniform<Materials>;

export class BedPoint {
  albedo: vec3;
  normal: vec3;
  geometric: vec3;
}

export function bedValue(p: vec3): f32 {
  if (R.bed > 1.5) {
    return p.y + R.bedDepth;
  }
  if (R.bed > 0.5) {
    return p.y - bedHeight(p.xz);
  }
  return 1e6;
}

export function bedPoint(p: vec3, under: bool): BedPoint {
  if (R.bed > 1.5) {
    return { albedo: R.bedColor, normal: vec3(0, 1, 0), geometric: vec3(0, 1, 0) };
  }
  const q = p.xz;
  const s = terrainSample(q);
  const h = p.y;
  const dist = distance(V.camera, p);
  const coarse = terrainNormal(q, M.cell);
  const tangent = sqrt(max(1 - coarse.y * coarse.y, 0)) / max(coarse.y, 0.05);
  const patch = fbm(q / 23, 4);
  const grain = fbm(q / 1.7, 3) * (1 - smoothstep(60, 300, dist));
  const rockW = smoothstep(M.rockSlope * 0.72, M.rockSlope, tangent + 0.25 * patch);
  const coastal = 1 - smoothstep(4, 9, h + 2 * patch);
  const sandW = clamp(max(s.y * coastal, 1 - smoothstep(0.2, 0.8, h)) * (1 - rockW), 0, 1);
  const grassW = (1 - sandW) * (1 - rockW) * smoothstep(M.grassLine, M.grassLine + 3, h + 3 * patch);
  const soilW = max(1 - sandW - rockW - grassW, 0);
  const near = 1 - smoothstep(150, 600, dist);
  const strata = 0.9 + 0.25 * near * gnoise(vec2(h * 0.11 + patch * 1.5, 0.5));
  let albedo =
    M.sand * (1 + 0.12 * grain) * sandW +
    M.rock * strata * (1 + 0.3 * grain) * rockW +
    M.grass * (1 + 0.5 * patch + 0.2 * grain) * grassW +
    M.soil * (1 + 0.3 * grain) * soilW;
  const bumpiness = (1 - smoothstep(60, 300, dist)) * 0.5 * rockW + 0.08 * sandW + 0.25 * grassW + 0.2 * soilW;
  const e = 0.35;
  const bump = vec2(fbm((q + vec2(e, 0)) / 1.3, 3) - fbm((q - vec2(e, 0)) / 1.3, 3), fbm((q + vec2(0, e)) / 1.3, 3) - fbm((q - vec2(0, e)) / 1.3, 3));
  const n = normalize(coarse + vec3(-bump.x, 0, -bump.y) * (bumpiness / (2 * e)) * 1.3);
  albedo *= mix(1, M.wetFactor, f32(under) * R.wet * (1 - grassW));
  return { albedo, normal: n, geometric: coarse };
}

function sunShadow(world: vec3): f32 {
  const sun = V.sunDir;
  const flat = length(sun.xz);
  const dir = sun.xz / max(flat, 1e-4);
  const rise = sun.y / max(flat, 1e-4);
  let lit = 1.0;
  let reach = M.cell * 1.5;
  for (let i = 0; i < 28; i++) {
    const h = bedHeight(world.xz + dir * reach);
    const ray = world.y + rise * reach;
    lit = min(lit, clamp(((ray - h) / reach) * 12 + 0.5, 0, 1));
    reach *= 1.22;
  }
  return lit;
}

export function landRadiance(p: vec3): vec3 {
  const b = bedPoint(p, false);
  const sun = V.sunDir;
  const skyVis = 0.5 + 0.5 * b.normal.y;
  const sunLight = V.sunIrradiance * R.sunScale * clamp(dot(b.normal, sun), 0, 1) * sunShadow(p);
  const ground = (V.sunIrradiance * R.sunScale * max(sun.y, 0) + V.skyIrradiance * R.skyScale) * 0.2 * (1 - skyVis);
  const skyLight = V.skyIrradiance * R.skyScale * skyVis + ground;
  return (b.albedo / PI) * (sunLight + skyLight);
}
