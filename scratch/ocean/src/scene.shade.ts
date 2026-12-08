"use typeshade";

import { V, viewDir, gridCorner } from "./frame.shade.ts";
import { terrainSample, terrainNormal, terrainUv, bedHeight, clampSmp } from "./terrain.shade.ts";
import { skyRadiance } from "./sky.shade.ts";
import { fbm, gnoise } from "./noise.shade.ts";
import { shoreLevel } from "./shore.shade.ts";

const PI: f32 = 3.14159265358979;
const WATER_N: f32 = 1.33;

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
declare const wetTex: texture_2d<f32>;

interface SceneOut {
  color: vec4;
  depth: f32;
}

interface TerrainVarying {
  pos: builtin<"position">;
  world: vec3;
}

@vertex
export function skyVs(vi: builtin<"vertex_index">): vec4 {
  const x = f32(vi & 1) * 4 - 1;
  const y = f32(vi >> 1) * 4 - 1;
  return vec4(x, y, 1, 1);
}

@fragment
export function skyFs(p: builtin<"position">): SceneOut {
  return { color: vec4(skyRadiance(viewDir(p.xy)), 1), depth: 1 };
}

@vertex
export function terrainVs(vi: builtin<"vertex_index">): TerrainVarying {
  const c = gridCorner(vi, u32(V.terrainMesh.x)) / V.terrainMesh;
  const p = (c - 0.5) * V.terrainSize;
  const world = vec3(p.x, bedHeight(p), p.y);
  return { pos: V.viewProj * vec4(world, 1), world };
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

function schlickWater(cosine: f32): f32 {
  const f0 = ((WATER_N - 1) / (WATER_N + 1)) ** 2;
  return f0 + (1 - f0) * (1 - cosine) ** 5;
}

@fragment
export function terrainFs(t: TerrainVarying): SceneOut {
  const p = t.world.xz;
  const s = terrainSample(p);
  const h = t.world.y;
  const coarse = terrainNormal(p, M.cell);
  const tangent = sqrt(max(1 - coarse.y * coarse.y, 0)) / max(coarse.y, 0.05);
  const patch = fbm(p / 23, 4);
  const grain = fbm(p / 1.7, 3) * (1 - smoothstep(60, 300, distance(V.camera, t.world)));
  const rockW = smoothstep(M.rockSlope * 0.72, M.rockSlope, tangent + 0.25 * patch);
  const sandW = clamp(max(s.y, f32(h < 0.3)) * (1 - rockW), 0, 1);
  const grassW = (1 - sandW) * (1 - rockW) * smoothstep(M.grassLine, M.grassLine + 3, h + 3 * patch);
  const soilW = max(1 - sandW - rockW - grassW, 0);
  const near = 1 - smoothstep(150, 600, distance(V.camera, t.world));
  const strata = 0.9 + 0.25 * near * gnoise(vec2(h * 0.11 + patch * 1.5, 0.5));
  let albedo =
    M.sand * (1 + 0.12 * grain) * sandW +
    M.rock * strata * (1 + 0.3 * grain) * rockW +
    M.grass * (1 + 0.5 * patch + 0.2 * grain) * grassW +
    M.soil * (1 + 0.3 * grain) * soilW;

  const bumpiness = (1 - smoothstep(60, 300, distance(V.camera, t.world))) * 0.5 * rockW + 0.08 * sandW + 0.25 * grassW + 0.2 * soilW;
  const e = 0.35;
  const bump = vec2(fbm((p + vec2(e, 0)) / 1.3, 3) - fbm((p - vec2(e, 0)) / 1.3, 3), fbm((p + vec2(0, e)) / 1.3, 3) - fbm((p - vec2(0, e)) / 1.3, 3));
  const n = normalize(coarse + vec3(-bump.x, 0, -bump.y) * (bumpiness / (2 * e)) * 1.3);

  const wet = textureSampleLevel(wetTex, clampSmp, terrainUv(p), 0);
  const level = shoreLevel(p, max(-s.z, 0));
  const under = h < level;
  const damp = max(smoothstep(-0.02, 0.1, wet.x - h), f32(under));
  const film = max(smoothstep(0.0, 0.05, wet.y - h), 0) * f32(!under) * sandW;
  albedo *= mix(1, M.wetFactor, damp * (1 - grassW));

  const sun = V.sunDir;
  const nl = clamp(dot(n, sun), 0, 1);
  const shadow = sunShadow(t.world);
  const skyVis = 0.5 + 0.5 * n.y;
  const irradiance = V.sunIrradiance * nl * shadow + V.skyIrradiance * skyVis;
  let radiance = (albedo / PI) * irradiance;

  const toEye = normalize(V.camera - t.world);
  const mirror = reflect(-toEye, coarse);
  const fresnel = schlickWater(clamp(dot(coarse, toEye), 0, 1));
  const reflected = skyRadiance(vec3(mirror.x, abs(mirror.y), mirror.z));
  radiance = mix(radiance, radiance * (1 - fresnel) + reflected * fresnel, film);

  if (V.debug == 1) {
    radiance = vec3(sandW, grassW, rockW);
  }
  if (V.debug == 2) {
    radiance = vec3(damp, film, f32(under));
  }
  return { color: vec4(radiance, 1), depth: t.pos.z };
}
