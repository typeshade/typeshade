"use typeshade";

import { V, viewDir, unproject, gridCorner } from "./frame.shade.ts";
import { terrainSample } from "./terrain.shade.ts";
import { skyRadiance, aerial } from "./sky.shade.ts";
import { shoreLevel, waveFactor, surfBreaking } from "./shore.shade.ts";
import { O, fresnel, glint, inScatter, deepReflectance, transmittance, display } from "./optics.shade.ts";

const PI: f32 = 3.14159265358979;

declare const disp: texture_2d_array<f32>;
declare const slope: texture_2d_array<f32>;
declare const foam: texture_2d<f32>;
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
  return vec4(display(textureLoad(sceneColor, vec2i(p.xy), 0).rgb, V.exposure), 1);
}

function pixelOf(world: vec3): vec2i {
  const clip = V.viewProj * vec4(world, 1);
  const uv = (clip.xy / clip.w) * vec2(0.5, -0.5) + 0.5;
  return clamp(vec2i(uv * V.screen), vec2i(0, 0), vec2i(V.screen) - 1);
}

@fragment
export function fs(w: WaterVarying): vec4 {
  const footprint = max(length(dpdx(w.ground)), length(dpdy(w.ground)));
  let slopes = vec2(0, 0);
  let hidden = O.subgridSlope;
  for (let c: u32 = 0; c < 3; c++) {
    const texel = V.cascades[c].length / 256;
    const seen = max(1 - smoothstep(0.6, 1.6, footprint / texel), V.fadeOff);
    slopes += textureSample(slope, smp, w.ground / V.cascades[c].length, c).xy * seen;
    hidden += (1 - seen) * V.cascades[c].variance * w.amplitude * w.amplitude;
  }
  slopes *= w.amplitude;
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
  const sparkle = V.sunIrradiance * fresnel(dot(half, toEye), O.index) * glint(half.y, facet, toEye.y) * step(0, sun.y);

  const px = vec2i(w.pos.xy);
  const straight = textureLoad(sceneColor, px, 0).rgb;
  const straightDepth = textureLoad(sceneDepth, px, 0).x;
  const straightBed = unproject(px, straightDepth);
  const straightSky = straightDepth > 0.99999;
  if (V.waterOff > 0 || (!straightSky && distance(straightBed, V.camera) < range)) {
    return vec4(display(straight, V.exposure), 1);
  }
  const inWater = refract(-toEye, n, 1 / O.index);
  const guess = select(min(distance(straightBed, w.world), 40), 40, straightSky);
  const bent = pixelOf(w.world + inWater * guess);
  const bentDepth = textureLoad(sceneDepth, bent, 0).x;
  const bentBed = unproject(bent, bentDepth);
  const bentSky = bentDepth > 0.99999;
  const usable = !bentSky && distance(bentBed, V.camera) > range && bentBed.y < w.world.y;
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
    color = V.sunIrradiance * vec3(foamAt.w, clamp(0.5 - 0.5 * foamAt.z, 0, 1), foamAt.y) * 0.2;
  }
  color = aerial(color, -toEye, range);
  const edge = smoothstep(0.0, 0.03, path);
  color = mix(straight, color, edge);
  return vec4(display(color, V.exposure), 1);
}
