"use typeshade";

// The shading of the ground, shared by the terrain pass and by the water pass: the water pass
// shades the bed that its refracted ray hits, whether or not the screen shows that point.

import { V } from "./frame.shade.ts";
import { terrainSample, terrainNormal, terrainUv, bedHeight, clampSmp } from "./terrain.shade.ts";
import { skyRadiance } from "./sky.shade.ts";
import { O, fresnel, transmittance } from "./optics.shade.ts";
import { fbm, gnoise } from "./noise.shade.ts";
import { shoreLevel, waveFactor } from "./shore.shade.ts";
import { slopeFrame, sunGlitter } from "./glitter.shade.ts";

const PI: f32 = 3.14159265358979;
const DETAIL_FADE: f32 = 5.0;
const DETAIL_GONE: f32 = 9.0;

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

export declare const M: uniform<Materials>;
export declare const wetTex: texture_2d<f32>;
export declare const slope: texture_2d_array<f32>;
export declare const smp: sampler;

export class Ground {
  radiance: vec3;
  sandW: f32;
  grassW: f32;
  rockW: f32;
  damp: f32;
  film: f32;
  under: f32;
}

// `steps` and `growth` set the march: the bed seen through the water takes a coarser one.
function sunShadow(world: vec3, steps: i32, growth: f32): f32 {
  const sun = V.sunDir;
  const flat = length(sun.xz);
  const dir = sun.xz / max(flat, 1e-4);
  const rise = sun.y / max(flat, 1e-4);
  let lit = 1.0;
  let reach = M.cell * 1.5;
  for (let i = 0; i < steps; i++) {
    const h = bedHeight(world.xz + dir * reach);
    const ray = world.y + rise * reach;
    lit = min(lit, clamp(((ray - h) / reach) * 12 + 0.5, 0, 1));
    reach *= growth;
  }
  return lit;
}

function slopeAt(p: vec2, amplitude: f32, depth: f32): vec2 {
  let sum = vec2(0, 0);
  for (let c: u32 = 0; c < 3; c++) {
    const sharp = exp(-depth / (0.15 * V.cascades[c].length));
    sum += textureSampleLevel(slope, smp, p / V.cascades[c].length, c, 0).xy * sharp;
  }
  return sum * amplitude;
}

function bedOffset(surface: vec2, depth: f32, amplitude: f32): vec2 {
  const s = slopeAt(surface, amplitude, depth);
  const r = refract(-V.sunDir, normalize(vec3(-s.x, 1, -s.y)), 1 / O.index);
  return surface + (r.xz / max(-r.y, 0.05)) * depth;
}

function caustic(bed: vec2, depth: f32, amplitude: f32): f32 {
  const flat = refract(-V.sunDir, vec3(0, 1, 0), 1 / O.index);
  const surface = bed - (flat.xz / max(-flat.y, 0.05)) * depth;
  const e = max(0.1, 0.04 * depth);
  const px = bedOffset(surface + vec2(e, 0), depth, amplitude);
  const mx = bedOffset(surface - vec2(e, 0), depth, amplitude);
  const pz = bedOffset(surface + vec2(0, e), depth, amplitude);
  const mz = bedOffset(surface - vec2(0, e), depth, amplitude);
  const dx = (px - mx) / (2 * e);
  const dz = (pz - mz) / (2 * e);
  const area = abs(dx.x * dz.y - dx.y * dz.x);
  return min(1 / max(area, 0.15), 5);
}

export function groundShade(world: vec3, submerged: bool): Ground {
  const p = world.xz;
  const s = terrainSample(p);
  const h = world.y;
  const coarse = terrainNormal(p, M.cell);
  const tangent = sqrt(max(1 - coarse.y * coarse.y, 0)) / max(coarse.y, 0.05);
  const patch = fbm(p / 23, 4);
  const level = shoreLevel(p, max(-s.z, 0));
  const under = submerged || (h < level && V.waterOff == 0);
  const depth = max(level - h, 0);
  // Under deep water the sand detail, the terrain shadow and the caustics are not visible, so
  // they fade out between DETAIL_FADE and DETAIL_GONE and are not computed below that.
  const seen = 1 - f32(under) * smoothstep(DETAIL_FADE, DETAIL_GONE, depth);
  const seeGrain = seen * (1 - smoothstep(60, 300, distance(V.camera, world)));
  let grain = 0.0;
  if (seeGrain > 0) {
    grain = fbm(p / 1.7, 3) * seeGrain;
  }
  const rockW = smoothstep(M.rockSlope * 0.72, M.rockSlope, tangent + 0.25 * patch);
  const coastal = 1 - smoothstep(4, 9, h + 2 * patch);
  const sandW = clamp(max(s.y * coastal, 1 - smoothstep(0.2, 0.8, h)) * (1 - rockW), 0, 1);
  const grassW = (1 - sandW) * (1 - rockW) * smoothstep(M.grassLine, M.grassLine + 3, h + 3 * patch);
  const soilW = max(1 - sandW - rockW - grassW, 0);
  const near = 1 - smoothstep(150, 600, distance(V.camera, world));
  const strata = 0.9 + 0.25 * near * gnoise(vec2(h * 0.11 + patch * 1.5, 0.5));
  let albedo =
    M.sand * (1 + 0.12 * grain) * sandW +
    M.rock * strata * (1 + 0.3 * grain) * rockW +
    M.grass * (1 + 0.5 * patch + 0.2 * grain) * grassW +
    M.soil * (1 + 0.3 * grain) * soilW;

  const bumpiness = (1 - smoothstep(60, 300, distance(V.camera, world))) * 0.5 * rockW + 0.08 * sandW + 0.25 * grassW + 0.2 * soilW;
  const e = 0.35;
  let bump = vec2(0, 0);
  if (seen > 0 && !submerged) {
    bump = vec2(fbm((p + vec2(e, 0)) / 1.3, 3) - fbm((p - vec2(e, 0)) / 1.3, 3), fbm((p + vec2(0, e)) / 1.3, 3) - fbm((p - vec2(0, e)) / 1.3, 3)) * seen;
  }
  const n = normalize(coarse + vec3(-bump.x, 0, -bump.y) * (bumpiness / (2 * e)) * 1.3);

  const wet = textureSampleLevel(wetTex, clampSmp, terrainUv(p), 0);
  const damp = max(smoothstep(-0.02, 0.1, wet.x - h), f32(under));
  const film = max(smoothstep(0.0, 0.05, wet.y - h), 0) * (1 - smoothstep(0.02, 0.3, h - level)) * f32(!under) * sandW;
  albedo *= mix(1, M.wetFactor, damp * (1 - grassW));

  const sun = V.sunDir;
  let shadow = 1.0;
  if (seen > 0) {
    let steps: i32 = 28;
    let growth = 1.22;
    if (submerged) {
      steps = 12;
      growth = 1.55;
    }
    shadow = mix(1, sunShadow(world, steps, growth), seen);
  }
  const skyVis = 0.5 + 0.5 * n.y;
  let sunLight = V.sunIrradiance * clamp(dot(n, sun), 0, 1) * shadow;
  const ground = (V.sunIrradiance * max(sun.y, 0) + V.skyIrradiance) * 0.2 * (1 - skyVis);
  let skyLight = V.skyIrradiance * skyVis + ground;
  if (under) {
    const inWater = refract(-sun, vec3(0, 1, 0), 1 / O.index);
    const down = max(-inWater.y, 0.05);
    const enter = (1 - fresnel(sun.y, O.index)) * max(sun.y, 0) / down;
    const sharp = seen * exp(-distance(V.camera, world) / 180);
    let focus = 1.0;
    if (sharp > 0.02) {
      focus = mix(1, caustic(p, depth, waveFactor(-s.x)), sharp);
    }
    sunLight = V.sunIrradiance * enter * clamp(dot(n, -inWater), 0, 1) * shadow * focus * transmittance(depth / down);
    skyLight = V.skyIrradiance * skyVis * (1 - fresnel(0.5, O.index)) * transmittance(depth);
  }
  let radiance = (albedo / PI) * (sunLight + skyLight);

  if (film > 0) {
    const toEye = normalize(V.camera - world);
    const mirror = reflect(-toEye, coarse);
    const shine = fresnel(clamp(dot(coarse, toEye), 0, 1), O.index);
    const reflected = skyRadiance(vec3(mirror.x, abs(mirror.y), mirror.z));
    // The film also reflects the sun, with the unresolved slopes of the water beside it. Without
    // this, a patch of wet sand in the sun's path is a dark mark in the glitter (REPORT.md section 23).
    const frame = slopeFrame(coarse, V.windAngle, O.subgridSlope, O.upwindShare);
    const glint = V.sunIrradiance * sunGlitter(frame, toEye, sun, O.index) * step(0, sun.y) * shadow;
    radiance = mix(radiance, radiance * (1 - shine) + reflected * shine + glint, film);
  }
  return { radiance, sandW, grassW, rockW, damp, film, under: f32(under) };
}
