"use typeshade";

import { V, viewDir, unproject, gridCorner } from "./frame.shade.ts";
import { terrainSample, terrainTex } from "./terrain.shade.ts";
import { cellHash, hash32, unitOf, gnoise } from "./noise.shade.ts";
import { skyRadiance, aerial } from "./sky.shade.ts";
import { shoreLevel, waveFactor, surfBreaking } from "./shore.shade.ts";
import { O, fresnel, glint, inScatter, deepReflectance, transmittance, display } from "./optics.shade.ts";

const PI: f32 = 3.14159265358979;
const SURF_ACTIVE_DECAY: f32 = 0.6;
const SURF_RESIDUAL_DECAY: f32 = 3.53;
const SURF_DRIFT: f32 = 0.2;

declare const disp: texture_2d_array<f32>;
declare const slope: texture_2d_array<f32>;
declare const foam: texture_2d<f32>;
declare const surfHist: texture_2d<f32>;
declare const surfPrev: texture_2d<f32>;
declare const surfNext: texture_storage_2d<"rgba16float", "write">;
declare const smp: sampler;
declare const sceneColor: texture_2d<f32>;
declare const sceneDepth: texture_2d<f32>;

interface WaterVarying {
  pos: builtin<"position">;
  ground: vec2;
  world: vec3;
  amplitude: f32;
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

function gridNdc(cell: vec2): vec2 {
  const uv = cell / V.grid;
  return vec2(uv.x * 2.6 - 1.3, mix(-2.2, V.horizon, uv.y));
}

function keep(c: u32, spacing: f32): f32 {
  const k = 1 - smoothstep(0.5 * V.cascades[c].shortWave, 0.5 * V.cascades[c].longWave, spacing);
  return max(k, V.fadeOff);
}

@vertex
export function vs(vi: builtin<"vertex_index">): WaterVarying {
  const cell = gridCorner(vi, u32(V.grid.x));
  const g = groundPoint(gridNdc(cell));
  const gu = groundPoint(gridNdc(cell + vec2(1, 0)));
  const gv = groundPoint(gridNdc(cell + vec2(0, 1)));
  const spacing = max(distance(g, gu), distance(g, gv));
  let offset = vec3(0, 0, 0);
  for (let c: u32 = 0; c < 3; c++) {
    const s = textureSampleLevel(disp, smp, g.xz / V.cascades[c].length, c, 0);
    offset += s.xyz * keep(c, spacing);
  }
  const t = terrainSample(g.xz);
  const a = waveFactor(-t.x);
  const world = vec3(g.x + offset.x * a, offset.y * a + shoreLevel(g.xz, max(-t.z, 0)), g.z + offset.z * a);
  return { pos: V.viewProj * vec4(world, 1), ground: g.xz, world, amplitude: a };
}

@vertex
export function screenVs(vi: builtin<"vertex_index">): vec4 {
  return vec4(f32(vi & 1) * 4 - 1, f32(vi >> 1) * 4 - 1, 1, 1);
}

@fragment
export function blitFs(p: builtin<"position">): vec4 {
  const linear = textureLoad(sceneColor, vec2i(p.xy), 0).rgb;
  return vec4(select(display(linear, V.exposure), linear, V.debug > 19.5), 1);
}

function cellular(p: vec2): vec2 {
  const base = floor(p);
  const f = p - base;
  let nearest = 8.0;
  let second = 8.0;
  for (let j = -1; j <= 1; j++) {
    for (let i = -1; i <= 1; i++) {
      const h = cellHash(vec2i(base) + vec2i(i, j));
      const site = vec2(f32(i), f32(j)) + vec2(unitOf(h), unitOf(hash32(h ^ 0x68bc21eb)));
      const d = distance(site, f);
      second = select(second, select(d, nearest, d < nearest), d < second);
      nearest = min(nearest, d);
    }
  }
  return vec2(nearest, second);
}

function foamCover(label: vec2, active: f32, residual: f32, footprint: f32): f32 {
  const age = clamp(1 - active / max(residual, 1e-3), 0, 1);
  const wind = vec2(cos(V.windAngle), sin(V.windAngle));
  const straight = vec2(dot(label, wind) / (1 + 2.5 * age), dot(label, vec2(-wind.y, wind.x)));
  const q = straight + 0.35 * vec2(gnoise(straight / 0.9), gnoise(straight / 0.9 + vec2(5.3, 1.9))) + 1.2 * vec2(gnoise(straight / 4.1 + vec2(2.2, 7.7)), gnoise(straight / 4.1));
  const large = cellular(q / 0.42);
  const small = cellular(q / 0.11 + vec2(7.3, 2.9));
  const fine = cellular(q / 0.03 + vec2(1.7, 5.1));
  const seeLarge = 1 - smoothstep(0.2, 0.8, footprint / 0.42);
  const seeSmall = 1 - smoothstep(0.2, 0.8, footprint / 0.11);
  const seeFine = 1 - smoothstep(0.2, 0.8, footprint / 0.03);
  const wallLarge = mix(0.45, 1 - smoothstep(0.01, 0.13, large.y - large.x), seeLarge);
  const wallSmall = mix(0.45, 1 - smoothstep(0.02, 0.22, small.y - small.x), seeSmall);
  const bubbles = mix(0.85, 0.7 + 0.3 * (1 - smoothstep(0.1, 0.5, fine.x)), seeFine);
  const lace = max(wallLarge, 0.75 * wallSmall);
  const clump = cellular(q / 1.7 + vec2(3.3, 8.1));
  const drift = cellular(q / 6.5 + vec2(9.2, 4.4));
  const seeClump = 1 - smoothstep(0.3, 1.2, footprint / 1.7);
  const seeDrift = 1 - smoothstep(0.3, 1.2, footprint / 6.5);
  const ragged = mix(0.5, clump.x, seeClump) * 0.6 + mix(0.5, drift.x, seeDrift) * 0.5;
  const body = smoothstep(ragged * 0.9, ragged * 0.9 + 0.25, residual * 1.4);
  const dense = body * bubbles * (0.7 + 0.3 * wallSmall) * (0.75 + 0.25 * mix(1, 1 - clump.x, seeClump));
  const near = smoothstep(1 - residual, 1.3 - residual, lace) * clamp(residual * 4, 0, 1);
  const lacy = mix(0.7 * residual * residual, near, seeLarge) * smoothstep(ragged * 0.2, ragged * 0.2 + 0.3, residual * 1.6);
  return mix(dense, lacy, age);
}

function crestOf(height: f32, level: f32, amplitude: f32): f32 {
  return smoothstep(0.22, 0.5, (height - level) / max(V.hs * amplitude, 0.3)) * smoothstep(0.03, 0.12, amplitude);
}

function frontOf(slopes: vec2): f32 {
  const heading = vec2(cos(V.windAngle), sin(V.windAngle));
  return smoothstep(0.02, 0.14, -dot(slopes, heading));
}

@compute([8, 8, 1])
export function surfStep(gid: builtin<"global_invocation_id">): void {
  const at = gid.xy + vec2u(V.tile);
  const p = ((vec2(f32(at.x), f32(at.y)) + 0.5) / V.terrainGrid - 0.5) * V.terrainSize;
  const t = textureLoad(terrainTex, at, 0);
  const a = waveFactor(-t.x);
  let height = 0.0;
  let labelSlope = vec2(0, 0);
  for (let c: u32 = 0; c < 3; c++) {
    const uv = p / V.cascades[c].length;
    height += textureSampleLevel(disp, smp, uv, c, 0).y;
    labelSlope += textureSampleLevel(slope, smp, uv, c, 0).xy;
  }
  const level = shoreLevel(p, max(-t.z, 0));
  const breaking = surfBreaking(-t.x) * crestOf(height * a + level, level, a) * frontOf(labelSlope * a);
  const heading = vec2(cos(V.windAngle), sin(V.windAngle));
  const drift = heading * SURF_DRIFT * sqrt(9.81 * max(-t.x, 0.3)) * V.dt;
  const prev = textureSampleLevel(surfPrev, smp, (p - drift) / V.terrainSize + 0.5, 0);
  const active = max(prev.x * exp(-V.dt / SURF_ACTIVE_DECAY), breaking);
  const residual = max(prev.y * exp(-V.dt / SURF_RESIDUAL_DECAY), breaking);
  textureStore(surfNext, at, vec4(active, residual, breaking, 0));
}

function onScreen(world: vec3): bool {
  const clip = V.viewProj * vec4(world, 1);
  return clip.w > 0 && abs(clip.x) <= clip.w && abs(clip.y) <= clip.w;
}

function pixelOf(world: vec3): vec2i {
  const clip = V.viewProj * vec4(world, 1);
  const uv = (clip.xy / clip.w) * vec2(0.5, -0.5) + 0.5;
  return clamp(vec2i(uv * V.screen), vec2i(0, 0), vec2i(V.screen) - 1);
}

@fragment
export function fs(w: WaterVarying): vec4 {
  const footprint = max(length(dpdx(w.ground)), length(dpdy(w.ground)));
  let labelSlope = vec2(0, 0);
  let stretch = vec3(0, 0, 0);
  let hidden = O.subgridSlope;
  for (let c: u32 = 0; c < 3; c++) {
    const texel = V.cascades[c].length / 256;
    const seen = max(1 - smoothstep(0.6, 1.6, footprint / texel), V.fadeOff);
    const uv = w.ground / V.cascades[c].length;
    const sl = textureSample(slope, smp, uv, c);
    labelSlope += sl.xy * seen;
    stretch += vec3(sl.z, sl.w, textureSample(disp, smp, uv, c).w) * seen;
    hidden += (1 - seen) * V.cascades[c].variance * w.amplitude * w.amplitude;
  }
  labelSlope *= w.amplitude;
  stretch *= w.amplitude;
  const area = max((1 + stretch.x) * (1 + stretch.y) - stretch.z * stretch.z, 0.25);
  const slopes = vec2((1 + stretch.y) * labelSlope.x - stretch.z * labelSlope.y, (1 + stretch.x) * labelSlope.y - stretch.z * labelSlope.x) / area;
  const foamAt = textureSample(foam, smp, w.ground / V.cascades[0].length);
  const n = normalize(vec3(-slopes.x, 1, -slopes.y));
  const toEye = normalize(V.camera - w.world);
  const range = distance(V.camera, w.world);
  const nv = max(dot(n, toEye), sqrt(hidden) * 0.5);
  const reflectance = fresnel(nv, O.index);
  const mirror = reflect(-toEye, n);
  const sky = skyRadiance(vec3(mirror.x, abs(mirror.y) + sqrt(hidden) * 0.5, mirror.z));
  const sun = V.sunDir;
  const half = normalize(sun + toEye);
  const facet = vec2(-half.x / half.y, -half.z / half.y) - slopes;
  const sparkleOn = select(1.0, select(0.0, 1.0, V.debug > 20.5), V.debug > 19.5);
  const sparkle = V.sunIrradiance * fresnel(dot(half, toEye), O.index) * glint(half.y, facet, toEye.y) * step(0, sun.y) * sparkleOn;

  const px = vec2i(w.pos.xy);
  const straight = textureLoad(sceneColor, px, 0).rgb;
  const straightDepth = textureLoad(sceneDepth, px, 0).x;
  const straightBed = unproject(px, straightDepth);
  const straightSky = straightDepth > 0.99999;
  if (V.waterOff > 0 || (!straightSky && distance(straightBed, V.camera) < range)) {
    return vec4(select(display(straight, V.exposure), straight, V.debug > 19.5), 1);
  }
  const inWater = refract(-toEye, n, 1 / O.index);
  const guess = select(min(distance(straightBed, w.world), 40), 40, straightSky);
  const bent = pixelOf(w.world + inWater * guess);
  const bentDepth = textureLoad(sceneDepth, bent, 0).x;
  const bentBed = unproject(bent, bentDepth);
  const bentSky = bentDepth > 0.99999;
  const usable = onScreen(w.world + inWater * guess) && !bentSky && distance(bentBed, V.camera) > range && bentBed.y < w.world.y;
  const bed = select(straightBed, bentBed, usable);
  const bedRadiance = select(straight, textureLoad(sceneColor, bent, 0).rgb, usable);
  const open = select(straightSky, false, usable);
  const path = select(distance(bed, w.world), 1000, open);
  const through = select(bedRadiance * transmittance(path), vec3(0, 0, 0), open);

  const sunInWater = refract(-sun, vec3(0, 1, 0), 1 / O.index);
  const sunDown = max(-sunInWater.y, 0.05);
  const beam = V.sunIrradiance * (1 - fresnel(sun.y, O.index)) * (max(sun.y, 0) / sunDown);
  const sunScatter = beam * inScatter(dot(sunInWater, -inWater), path, -inWater.y, sunDown);
  const skyEnter = V.skyIrradiance * (1 - fresnel(0.5, O.index));
  const skyScatter = (skyEnter * deepReflectance() / PI) * (vec3(1, 1, 1) - transmittance(2 * path));
  const leaving = (through + sunScatter + skyScatter) * ((1 - reflectance) / (O.index * O.index));

  let color = leaving + sky * reflectance + sparkle;

  const still = terrainSample(w.ground);
  const level = shoreLevel(w.ground, max(-still.z, 0));
  const crest = crestOf(w.world.y, level, w.amplitude);
  const patches = smoothstep(0.05, 0.45, gnoise(w.ground / 11 + vec2(V.time * 0.05, 0)));
  const surf = surfBreaking(-still.x);
  const thickness = w.world.y - terrainSample(w.world.xz).x;
  const lip = (1 - smoothstep(0.015, 0.07, thickness)) * step(-0.5, still.z);
  const front = frontOf(slopes);
  const trail = textureSample(surfHist, smp, w.ground / V.terrainSize + 0.5);
  const active = max(foamAt.x, max(max(surf * crest * front, trail.x), lip));
  const residual = max(foamAt.y, max(max(surf * max(crest * max(front, 0.55), 0.3 * patches), trail.y), lip * 0.8));
  const cover = foamCover(w.ground, active, residual, footprint);
  const foamNormal = normalize(n + vec3(0, 1, 0));
  const foamLight = V.sunIrradiance * max(dot(foamNormal, sun), 0) + V.skyIrradiance;
  const foamOn = select(1.0, select(0.0, 1.0, V.debug > 21.5), V.debug > 19.5);
  color = mix(color, (foamLight * O.foamAlbedo) / PI, cover * foamOn);
  if (V.debug == 4) {
    color = through;
  }
  if (V.debug == 5) {
    color = sunScatter;
  }
  if (V.debug == 6) {
    color = skyScatter;
  }
  if (V.debug == 7) {
    color = sky * reflectance + sparkle;
  }
  if (V.debug == 3) {
    color = V.sunIrradiance * vec3(foamAt.w, clamp(1 - foamAt.z, 0, 1) * 0.5, foamAt.y) * 0.2;
  }
  if (V.debug == 8) {
    color = V.sunIrradiance * vec3(cover, cover, cover) * 0.2;
  }
  if (V.debug == 24) {
    color = sky * reflectance;
  }
  if (V.debug == 25) {
    color = leaving;
  }
  if (V.debug == 26) {
    color = skyRadiance(vec3(mirror.x, abs(mirror.y), mirror.z)) * reflectance;
  }
  if (V.debug == 27) {
    color = skyRadiance(vec3(mirror.x, abs(mirror.y), mirror.z)) * fresnel(max(dot(n, toEye), 0), O.index);
  }
  color = aerial(color, -toEye, range);
  const edge = smoothstep(0.0, 0.03, path);
  color = mix(straight, color, edge);
  return vec4(select(display(color, V.exposure), color, V.debug > 19.5), 1);
}
