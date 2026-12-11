"use typeshade";

import { V, viewDir, gridCorner } from "./frame.shade.ts";
import { bedHeight } from "./terrain.shade.ts";
import { skyRadiance, sunDisc, aerial, A } from "./sky.shade.ts";
import { groundShade } from "./bed.shade.ts";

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
  const dir = viewDir(p.xy);
  return { color: vec4(skyRadiance(dir) + sunDisc(dir, V.sunIrradiance), 1), depth: 1 };
}

@vertex
export function terrainVs(vi: builtin<"vertex_index">): TerrainVarying {
  const c = gridCorner(vi, u32(V.terrainMesh.x)) / V.terrainMesh;
  const p = (c - 0.5) * V.terrainSize;
  const world = vec3(p.x, bedHeight(p), p.y);
  return { pos: V.viewProj * vec4(world, 1), world };
}

@fragment
export function terrainFs(t: TerrainVarying): SceneOut {
  const g = groundShade(t.world, false);
  const toEye = normalize(V.camera - t.world);
  let radiance = g.radiance;
  // The water pass blends this colour at the water line, so with haze the bed has it too.
  if (g.under < 0.5 || A.haze > 0) {
    radiance = aerial(radiance, -toEye, distance(V.camera, t.world));
  }
  if (V.debug == 1) {
    radiance = vec3(g.sandW, g.grassW, g.rockW);
  }
  if (V.debug == 2) {
    radiance = vec3(g.damp, g.film, g.under);
  }
  return { color: vec4(radiance, 1), depth: t.pos.z };
}
